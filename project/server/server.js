// ==========================================================================
// 🚀 ОСНОВНОЙ СЕРВЕР ПРИЛОЖЕНИЯ (server.js)
// ==========================================================================

const path = require("path");
const express = require("express");
const pool = require("./db"); // Подключение к PostgreSQL
const bcrypt = require("bcryptjs");
const session = require('express-session');
// Импортируем функции расписания и планировщик
const { fetchAndSaveScheduleByGroup, startScheduler } = require("../view/schedule/scheduler");

const app = express();
const PORT = 3000;

// Переменная для предотвращения одновременного парсинга одной и той же группы
const activeSyncs = new Set();

// --------------------------------------------------------------------------
// 🛠️ МИДДЛВЕРЫ
// --------------------------------------------------------------------------

app.use(express.json());
app.use(express.static(path.join(__dirname, "../view")));
app.use(session({
    secret: 'your-secret-key-change-in-production',
    resave: false,
    saveUninitialized: false,
    cookie: { secure: false } // для разработки на http
}));

// --------------------------------------------------------------------------
// 🏠 МАРШРУТЫ (ROUTES)
// --------------------------------------------------------------------------

app.get("/", (req, res) => {
    res.sendFile(path.join(__dirname, "../view", "mobile.html"));
});

// --------------------------------------------------------------------------
// 📊 API АВТОРИЗАЦИИ
// --------------------------------------------------------------------------

app.post("/api/auth/register", async (req, res) => {
    const { username, email, password } = req.body;
    try {
        const salt = await bcrypt.genSalt(10);
        const hash = await bcrypt.hash(password, salt);

        const result = await pool.query(
            `INSERT INTO public.users (name, login, email, password, avatar)
             VALUES ($1, $1, $2, $3, $4)
             RETURNING id, name, login, email, "group", avatar`,
            [username, email, hash, 'https://i.pravatar.cc/150?u=' + username]
        );

        const user = result.rows[0];

        req.session.regenerate((sessionErr) => {
            if (sessionErr) {
                console.error("Ошибка создания сессии после регистрации:", sessionErr);
                return res.status(500).json({ error: "Аккаунт создан, но не удалось открыть сессию" });
            }

            req.session.userId = user.id;
            req.session.group = user.group || null;

            res.status(201).json(user);
        });
    } catch (err) {
        console.error("Ошибка регистрации:", err);

        if (err.code === "23505") {
            return res.status(400).json({ error: "Логин или Email уже заняты" });
        }

        res.status(500).json({ error: "Ошибка подключения к базе данных или сервера" });
    }
});

// ЕДИНЫЙ ЭНДПОИНТ ВХОДА (с сохранением группы)
app.post("/api/auth/login", async (req, res) => {
    const { login, email, password } = req.body;
    const identifier = login || email;
    if (!identifier || !password) {
        return res.status(400).json({ error: "Логин/email и пароль обязательны" });
    }

    try {
        const result = await pool.query(
            `SELECT id, name, login, email, password, "group", avatar 
             FROM public.users 
             WHERE login = $1 OR email = $1`,
            [identifier]
        );
        if (result.rows.length === 0) {
            return res.status(401).json({ error: "Пользователь не найден" });
        }

        const user = result.rows[0];
        const isMatch = await bcrypt.compare(password, user.password);
        if (!isMatch) {
            return res.status(401).json({ error: "Неверный пароль" });
        }

        // Регенерируем сессию, чтобы сбросить предыдущие данные
        req.session.regenerate((err) => {
            if (err) {
                console.error('Ошибка регенерации сессии:', err);
                return res.status(500).json({ error: "Ошибка сервера" });
            }

            // Сохраняем userId и group в новой сессии
            req.session.userId = user.id;
            req.session.group = user.group;

            // Логирование для отладки
            console.log(`Пользователь ${user.login} (ID: ${user.id}) вошёл, сессия: ${req.session.id}`);

            res.json({
                id: user.id,
                userId: user.id,
                name: user.name,
                login: user.login,
                email: user.email,
                group: user.group,
                avatar: user.avatar
            });
        });
    } catch (err) {
        console.error("Ошибка входа:", err);
        res.status(500).json({ error: "Ошибка сервера" });
    }
});

// Получение профиля текущего пользователя (с группой и остальным)
app.get('/api/auth/me', async (req, res) => {
    if (!req.session.userId) {
        return res.status(401).json({ error: 'Not authenticated' });
    }
    try {
        const result = await pool.query(
            `SELECT id, name, login, email, "group", avatar 
             FROM users 
             WHERE id = $1`,
            [req.session.userId]
        );
        if (result.rows.length === 0) {
            return res.status(404).json({ error: 'User not found' });
        }
        res.json(result.rows[0]);
    } catch (err) {
        console.error('/api/auth/me error:', err);
        res.status(500).json({ error: 'Server error' });
    }
});

// Выход
app.post('/api/auth/logout', (req, res) => {
    req.session.destroy((err) => {
        if (err) {
            console.error('Ошибка при выходе:', err);
            return res.status(500).json({ error: 'Ошибка сервера' });
        }
        res.clearCookie('connect.sid'); // стандартное имя куки для express-session
        res.json({ success: true });
    });
});

// --------------------------------------------------------------------------
// 📅 API РАСПИСАНИЯ И СИНХРОНИЗАЦИИ
// --------------------------------------------------------------------------

/**
 * Ручное обновление расписания с защитой от спама
 */
app.post("/api/schedule/sync", async (req, res) => {
    const { group } = req.body;
    if (!group) return res.status(400).json({ error: "Группа не указана" });

    if (activeSyncs.has(group)) {
        return res.status(429).json({ error: "Расписание этой группы уже обновляется. Подождите..." });
    }

    try {
        const meta = await pool.query(
            "SELECT last_updated FROM schedule_metadata WHERE group_name = $1",
            [group]
        );

        if (meta.rows.length > 0) {
            const lastUpdate = new Date(meta.rows[0].last_updated);
            const diffMin = (new Date() - lastUpdate) / 1000 / 60;

            if (diffMin < 15) {
                const waitMin = Math.ceil(15 - diffMin);
                return res.status(429).json({
                    error: `Слишком часто! Обновить можно будет через ${waitMin} мин.`
                });
            }
        }

        activeSyncs.add(group);
        console.log(`🔄 Ручной запуск обновления для группы: ${group}`);

        await fetchAndSaveScheduleByGroup(group);

        res.json({ message: "Расписание успешно обновлено!" });
    } catch (err) {
        console.error("❌ Ошибка при ручной синхронизации:", err.message);
        res.status(500).json({ error: "Не удалось обновить расписание" });
    } finally {
        activeSyncs.delete(group);
    }
});

app.get("/api/schedule", async (req, res) => {
    try {
        const group = req.query.group;
        if (!group) return res.status(400).json({ error: "Группа обязательна" });

        const scheduleResult = await pool.query(
            "SELECT * FROM schedule WHERE group_name = $1 ORDER BY day_date ASC, start_at ASC",
            [group]
        );

        const metaResult = await pool.query(
            "SELECT last_updated FROM schedule_metadata WHERE group_name = $1",
            [group]
        );

        res.json({
            items: scheduleResult.rows,
            lastUpdated: metaResult.rows[0]?.last_updated || null
        });
    } catch (err) {
        res.status(500).json({ error: "Ошибка получения расписания" });
    }
});

// --------------------------------------------------------------------------
// 📝 API ДЕДЛАЙНОВ (личные, с полями subject, date, time, description)
// --------------------------------------------------------------------------

app.get('/api/deadlines', async (req, res) => {
    const userId = req.session?.userId;
    if (!userId) {
        return res.status(401).json({ error: 'Unauthorized' });
    }

    try {
        const result = await pool.query(`
            SELECT d.id, d.subject, d.title, to_char(d.date, 'YYYY-MM-DD') as date, d.time, d.description, d.tag,
                   ud.completed, ud.user_id
            FROM deadlines d
            JOIN user_deadlines ud ON d.id = ud.deadline_id
            WHERE ud.user_id = $1
            ORDER BY d.date ASC, d.time ASC
        `, [userId]);

        res.json(result.rows);
    } catch (err) {
        console.error('GET /api/deadlines error:', err);
        res.status(500).json({ error: 'Server error' });
    }
});

app.post('/api/deadlines', async (req, res) => {
    const userId = req.session?.userId;
    if (!userId) {
        return res.status(401).json({ error: 'Unauthorized' });
    }

    const { subject, title, date, time, description, tag } = req.body;
    if (!title || !date) {
        return res.status(400).json({ error: 'Title and date are required' });
    }

    try {
        const deadlineRes = await pool.query(`
            INSERT INTO deadlines (subject, title, date, time, description, tag)
            VALUES ($1, $2, $3, $4, $5, $6)
            RETURNING id
        `, [subject || '', title, date, time || '', description || '', tag || null]);

        const deadlineId = deadlineRes.rows[0].id;

        await pool.query(`
            INSERT INTO user_deadlines (user_id, deadline_id, is_owner, completed)
            VALUES ($1, $2, true, false)
        `, [userId, deadlineId]);

        res.status(201).json({
            id: deadlineId,
            subject: subject || '',
            title,
            date,
            time: time || '',
            description: description || '',
            tag,
            completed: false
        });
    } catch (err) {
        console.error('POST /api/deadlines error:', err);
        res.status(500).json({ error: 'Server error' });
    }
});

app.put('/api/deadlines/:id', async (req, res) => {
    const userId = req.session?.userId;
    if (!userId) {
        return res.status(401).json({ error: 'Unauthorized' });
    }

    const deadlineId = req.params.id;
    const { subject, title, date, time, description, tag } = req.body;

    try {
        const checkRes = await pool.query(`
            SELECT 1 FROM user_deadlines
            WHERE user_id = $1 AND deadline_id = $2
        `, [userId, deadlineId]);

        if (checkRes.rowCount === 0) {
            return res.status(404).json({ error: 'Deadline not found or not owned' });
        }

        await pool.query(`
            UPDATE deadlines
            SET subject = $1, title = $2, date = $3, time = $4, description = $5, tag = $6
            WHERE id = $7
        `, [subject || '', title, date, time || '', description || '', tag || null, deadlineId]);

        res.json({ success: true });
    } catch (err) {
        console.error('PUT /api/deadlines/:id error:', err);
        res.status(500).json({ error: 'Server error' });
    }
});

app.put('/api/deadlines/:id/complete', async (req, res) => {
    const userId = req.session?.userId;
    if (!userId) {
        return res.status(401).json({ error: 'Unauthorized' });
    }

    const deadlineId = req.params.id;
    const { completed } = req.body;

    if (typeof completed !== 'boolean') {
        return res.status(400).json({ error: 'completed must be boolean' });
    }

    try {
        const result = await pool.query(`
            UPDATE user_deadlines
            SET completed = $1
            WHERE user_id = $2 AND deadline_id = $3
        `, [completed, userId, deadlineId]);

        if (result.rowCount === 0) {
            return res.status(404).json({ error: 'Deadline not found or not owned' });
        }

        res.json({ success: true });
    } catch (err) {
        console.error('PUT /api/deadlines/:id/complete error:', err);
        res.status(500).json({ error: 'Server error' });
    }
});

app.delete('/api/deadlines/:id', async (req, res) => {
    const userId = req.session?.userId;
    if (!userId) {
        return res.status(401).json({ error: 'Unauthorized' });
    }

    const deadlineId = req.params.id;

    try {
        await pool.query(`
            DELETE FROM user_deadlines
            WHERE user_id = $1 AND deadline_id = $2
        `, [userId, deadlineId]);

        const countRes = await pool.query(`
            SELECT COUNT(*) FROM user_deadlines WHERE deadline_id = $1
        `, [deadlineId]);

        if (parseInt(countRes.rows[0].count) === 0) {
            await pool.query(`DELETE FROM deadlines WHERE id = $1`, [deadlineId]);
        }

        res.json({ success: true });
    } catch (err) {
        console.error('DELETE /api/deadlines/:id error:', err);
        res.status(500).json({ error: 'Server error' });
    }
});

// --------------------------------------------------------------------------
// 👤 API ПОЛЬЗОВАТЕЛЯ
// --------------------------------------------------------------------------

app.put("/api/user/:id/avatar", async (req, res) => {
    const sessionUserId = req.session?.userId;
    const targetUserId = Number(req.params.id);
    const { avatarUrl } = req.body;

    if (!sessionUserId || sessionUserId !== targetUserId) {
        return res.status(403).json({ error: "Forbidden" });
    }

    if (!avatarUrl) {
        return res.status(400).json({ error: "avatarUrl is required" });
    }

    try {
        await pool.query('UPDATE public.users SET avatar = $1 WHERE id = $2', [avatarUrl, targetUserId]);
        res.sendStatus(200);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.put("/api/user/:id/group", async (req, res) => {
    const sessionUserId = req.session?.userId;
    const targetUserId = Number(req.params.id);
    const { group } = req.body;

    if (!sessionUserId || sessionUserId !== targetUserId) {
        return res.status(403).json({ error: "Forbidden" });
    }

    try {
        await pool.query('UPDATE public.users SET "group" = $1 WHERE id = $2', [group, targetUserId]);
        res.sendStatus(200);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// --------------------------------------------------------------------------
// 👥 API ДРУЗЕЙ
// --------------------------------------------------------------------------

app.get("/api/friends", async (req, res) => {
    const userId = req.session?.userId;
    if (!userId) {
        return res.status(401).json({ error: "Unauthorized" });
    }

    try {
        const result = await pool.query(`
            SELECT u.id, u.name, u.login, u.email, u."group", u.avatar, f.created_at
            FROM friendships f
            JOIN users u ON u.id = CASE
                WHEN f.user_id = $1 THEN f.friend_id
                ELSE f.user_id
            END
            WHERE f.user_id = $1 OR f.friend_id = $1
            ORDER BY COALESCE(u.name, u.login) ASC
        `, [userId]);

        res.json(result.rows);
    } catch (err) {
        console.error("GET /api/friends error:", err);
        res.status(500).json({ error: "Server error" });
    }
});

app.get("/api/friends/search", async (req, res) => {
    const userId = req.session?.userId;
    const query = String(req.query.query || "").trim();

    if (!userId) {
        return res.status(401).json({ error: "Unauthorized" });
    }

    if (query.length < 2) {
        return res.json([]);
    }

    try {
        const result = await pool.query(`
            SELECT u.id, u.name, u.login, u.email, u."group", u.avatar,
                   EXISTS (
                       SELECT 1
                       FROM friendships f
                       WHERE (f.user_id = $1 AND f.friend_id = u.id)
                          OR (f.friend_id = $1 AND f.user_id = u.id)
                   ) AS is_friend
            FROM users u
            WHERE u.id <> $1
              AND (u.login ILIKE $2 OR u.name ILIKE $2 OR u.email ILIKE $2)
            ORDER BY
              CASE WHEN u.login ILIKE $3 THEN 0 ELSE 1 END,
              COALESCE(u.name, u.login) ASC
            LIMIT 10
        `, [userId, `%${query}%`, `${query}%`]);

        res.json(result.rows);
    } catch (err) {
        console.error("GET /api/friends/search error:", err);
        res.status(500).json({ error: "Server error" });
    }
});

app.post("/api/friends", async (req, res) => {
    const userId = req.session?.userId;
    const { username } = req.body;

    if (!userId) {
        return res.status(401).json({ error: "Unauthorized" });
    }

    const normalizedUsername = String(username || "").trim();
    if (!normalizedUsername) {
        return res.status(400).json({ error: "Username is required" });
    }

    try {
        const userResult = await pool.query(`
            SELECT id, name, login, email, "group", avatar
            FROM users
            WHERE login = $1
        `, [normalizedUsername]);

        if (userResult.rowCount === 0) {
            return res.status(404).json({ error: "Пользователь не найден" });
        }

        const friend = userResult.rows[0];
        if (friend.id === userId) {
            return res.status(400).json({ error: "Нельзя добавить самого себя" });
        }

        const firstUserId = Math.min(userId, friend.id);
        const secondUserId = Math.max(userId, friend.id);

        const existingFriendship = await pool.query(`
            SELECT 1
            FROM friendships
            WHERE user_id = $1 AND friend_id = $2
        `, [firstUserId, secondUserId]);

        if (existingFriendship.rowCount > 0) {
            return res.status(409).json({ error: "Этот пользователь уже в списке друзей" });
        }

        await pool.query(`
            INSERT INTO friendships (user_id, friend_id)
            VALUES ($1, $2)
        `, [firstUserId, secondUserId]);

        const friendshipResult = await pool.query(`
            SELECT created_at
            FROM friendships
            WHERE user_id = $1 AND friend_id = $2
        `, [firstUserId, secondUserId]);

        res.status(201).json({
            ...friend,
            created_at: friendshipResult.rows[0]?.created_at || null
        });
    } catch (err) {
        console.error("POST /api/friends error:", err);
        res.status(500).json({ error: "Server error" });
    }
});

app.get("/api/friend-requests", async (req, res) => {
    const userId = req.session?.userId;
    if (!userId) {
        return res.status(401).json({ error: "Unauthorized" });
    }

    try {
        const result = await pool.query(`
            SELECT fr.id, fr.requester_id, fr.addressee_id, fr.status, fr.created_at,
                   u.name, u.login, u.email, u."group", u.avatar
            FROM friend_requests fr
            JOIN users u ON u.id = fr.requester_id
            WHERE fr.addressee_id = $1 AND fr.status = 'pending'
            ORDER BY fr.created_at DESC
        `, [userId]);

        res.json(result.rows);
    } catch (err) {
        console.error("GET /api/friend-requests error:", err);
        res.status(500).json({ error: "Server error" });
    }
});

app.get("/api/friend-requests/outgoing", async (req, res) => {
    const userId = req.session?.userId;
    if (!userId) {
        return res.status(401).json({ error: "Unauthorized" });
    }

    try {
        const result = await pool.query(`
            SELECT fr.id, fr.requester_id, fr.addressee_id, fr.status, fr.created_at,
                   u.name, u.login, u.email, u."group", u.avatar
            FROM friend_requests fr
            JOIN users u ON u.id = fr.addressee_id
            WHERE fr.requester_id = $1 AND fr.status = 'pending'
            ORDER BY fr.created_at DESC
        `, [userId]);

        res.json(result.rows);
    } catch (err) {
        console.error("GET /api/friend-requests/outgoing error:", err);
        res.status(500).json({ error: "Server error" });
    }
});

app.post("/api/friend-requests", async (req, res) => {
    const userId = req.session?.userId;
    const { username } = req.body;

    if (!userId) {
        return res.status(401).json({ error: "Unauthorized" });
    }

    const normalizedUsername = String(username || "").trim();
    if (!normalizedUsername) {
        return res.status(400).json({ error: "Username is required" });
    }

    try {
        const userResult = await pool.query(`
            SELECT id, name, login, email, "group", avatar
            FROM users
            WHERE login = $1
        `, [normalizedUsername]);

        if (userResult.rowCount === 0) {
            return res.status(404).json({ error: "Пользователь не найден" });
        }

        const targetUser = userResult.rows[0];
        if (targetUser.id === userId) {
            return res.status(400).json({ error: "Нельзя отправить заявку самому себе" });
        }

        const firstUserId = Math.min(userId, targetUser.id);
        const secondUserId = Math.max(userId, targetUser.id);

        const existingFriendship = await pool.query(`
            SELECT 1
            FROM friendships
            WHERE user_id = $1 AND friend_id = $2
        `, [firstUserId, secondUserId]);

        if (existingFriendship.rowCount > 0) {
            return res.status(409).json({ error: "Этот пользователь уже у вас в друзьях" });
        }

        const existingOutgoingRequest = await pool.query(`
            SELECT 1
            FROM friend_requests
            WHERE requester_id = $1 AND addressee_id = $2 AND status = 'pending'
        `, [userId, targetUser.id]);

        if (existingOutgoingRequest.rowCount > 0) {
            return res.status(409).json({ error: "Заявка уже отправлена" });
        }

        const existingIncomingRequest = await pool.query(`
            SELECT 1
            FROM friend_requests
            WHERE requester_id = $1 AND addressee_id = $2 AND status = 'pending'
        `, [targetUser.id, userId]);

        if (existingIncomingRequest.rowCount > 0) {
            return res.status(409).json({ error: "У вас уже есть входящая заявка от этого пользователя" });
        }

        const requestResult = await pool.query(`
            INSERT INTO friend_requests (requester_id, addressee_id, status)
            VALUES ($1, $2, 'pending')
            ON CONFLICT (requester_id, addressee_id)
            DO UPDATE SET status = 'pending', updated_at = NOW()
            RETURNING id, requester_id, addressee_id, status, created_at
        `, [userId, targetUser.id]);

        res.status(201).json(requestResult.rows[0]);
    } catch (err) {
        console.error("POST /api/friend-requests error:", err);
        res.status(500).json({ error: "Server error" });
    }
});

app.post("/api/friend-requests/:id/accept", async (req, res) => {
    const userId = req.session?.userId;
    const requestId = Number(req.params.id);

    if (!userId) {
        return res.status(401).json({ error: "Unauthorized" });
    }

    if (!requestId) {
        return res.status(400).json({ error: "Invalid request id" });
    }

    try {
        const requestResult = await pool.query(`
            SELECT id, requester_id, addressee_id, status
            FROM friend_requests
            WHERE id = $1
        `, [requestId]);

        if (requestResult.rowCount === 0) {
            return res.status(404).json({ error: "Request not found" });
        }

        const request = requestResult.rows[0];
        if (request.addressee_id !== userId) {
            return res.status(403).json({ error: "Forbidden" });
        }

        if (request.status !== "pending") {
            return res.status(409).json({ error: "Request already processed" });
        }

        const firstUserId = Math.min(request.requester_id, request.addressee_id);
        const secondUserId = Math.max(request.requester_id, request.addressee_id);

        await pool.query("BEGIN");
        await pool.query(`
            INSERT INTO friendships (user_id, friend_id)
            VALUES ($1, $2)
            ON CONFLICT (user_id, friend_id) DO NOTHING
        `, [firstUserId, secondUserId]);
        await pool.query(`
            UPDATE friend_requests
            SET status = 'accepted', updated_at = NOW()
            WHERE id = $1
        `, [requestId]);
        await pool.query("COMMIT");

        res.json({ success: true });
    } catch (err) {
        await pool.query("ROLLBACK").catch(() => {});
        console.error("POST /api/friend-requests/:id/accept error:", err);
        res.status(500).json({ error: "Server error" });
    }
});

app.post("/api/friend-requests/:id/decline", async (req, res) => {
    const userId = req.session?.userId;
    const requestId = Number(req.params.id);

    if (!userId) {
        return res.status(401).json({ error: "Unauthorized" });
    }

    if (!requestId) {
        return res.status(400).json({ error: "Invalid request id" });
    }

    try {
        const result = await pool.query(`
            UPDATE friend_requests
            SET status = 'declined', updated_at = NOW()
            WHERE id = $1 AND addressee_id = $2 AND status = 'pending'
        `, [requestId, userId]);

        if (result.rowCount === 0) {
            return res.status(404).json({ error: "Request not found" });
        }

        res.json({ success: true });
    } catch (err) {
        console.error("POST /api/friend-requests/:id/decline error:", err);
        res.status(500).json({ error: "Server error" });
    }
});

app.delete("/api/friend-requests/:id", async (req, res) => {
    const userId = req.session?.userId;
    const requestId = Number(req.params.id);

    if (!userId) {
        return res.status(401).json({ error: "Unauthorized" });
    }

    if (!requestId) {
        return res.status(400).json({ error: "Invalid request id" });
    }

    try {
        const result = await pool.query(`
            DELETE FROM friend_requests
            WHERE id = $1 AND requester_id = $2 AND status = 'pending'
        `, [requestId, userId]);

        if (result.rowCount === 0) {
            return res.status(404).json({ error: "Request not found" });
        }

        res.json({ success: true });
    } catch (err) {
        console.error("DELETE /api/friend-requests/:id error:", err);
        res.status(500).json({ error: "Server error" });
    }
});

app.delete("/api/friends/:friendId", async (req, res) => {
    const userId = req.session?.userId;
    const friendId = Number(req.params.friendId);

    if (!userId) {
        return res.status(401).json({ error: "Unauthorized" });
    }

    if (!friendId) {
        return res.status(400).json({ error: "Invalid friend id" });
    }

    try {
        const firstUserId = Math.min(userId, friendId);
        const secondUserId = Math.max(userId, friendId);

        const result = await pool.query(`
            DELETE FROM friendships
            WHERE user_id = $1 AND friend_id = $2
        `, [firstUserId, secondUserId]);

        if (result.rowCount === 0) {
            return res.status(404).json({ error: "Friendship not found" });
        }

        res.json({ success: true });
    } catch (err) {
        console.error("DELETE /api/friends/:friendId error:", err);
        res.status(500).json({ error: "Server error" });
    }
});

// --------------------------------------------------------------------------
// 🏁 ЗАПУСК СЕРВЕРА
// --------------------------------------------------------------------------

app.listen(PORT, () => {
    console.log(`=================================================`);
    console.log(`🚀 Сервер StudyFlow запущен!`);
    console.log(`🔗 Адрес: http://localhost:${PORT}`);
    console.log(`=================================================`);

    try {
        startScheduler();
    } catch (e) {
        console.error("❌ Не удалось запустить планировщик:", e.message);
    }

    console.log(`🕒 Ожидание запросов и плановых задач...`);
});
