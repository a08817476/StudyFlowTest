// ============================================================================
// ФАЙЛ: Роуты профиля, друзей и заявок
// Здесь лежат изменения профиля пользователя, друзья и заявки в друзья.
// ============================================================================

const express = require("express");
const { emitUserNotificationChanged } = require("../notifications/bus");

// БЛОК: Проверка, что пользователь вошёл в аккаунт.
function requireAuth(req, res, next) {
    if (!req.session?.userId) {
        return res.status(401).json({ error: "Unauthorized" });
    }

    next();
}

// БЛОК: Проверка, что пользователь меняет только свои данные.
function requireSelf(req, res, next) {
    const sessionUserId = req.session?.userId;
    const targetUserId = Number(req.params.id);

    if (!sessionUserId || sessionUserId !== targetUserId) {
        return res.status(403).json({ error: "Forbidden" });
    }

    next();
}

function createProfileRouter({ pool }) {
    const router = express.Router();

    // БЛОК: Изменение данных профиля пользователя.
    router.put("/user/:id/avatar", requireSelf, async (req, res) => {
        const targetUserId = Number(req.params.id);
        const { avatarUrl } = req.body;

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

    router.put("/user/:id/group", requireSelf, async (req, res) => {
        const targetUserId = Number(req.params.id);
        const { group } = req.body;

        try {
            await pool.query('UPDATE public.users SET "group" = $1 WHERE id = $2', [group, targetUserId]);
            res.sendStatus(200);
        } catch (err) {
            res.status(500).json({ error: err.message });
        }
    });

    // БЛОК: Все маршруты друзей ниже требуют авторизацию.
    router.use("/friends", requireAuth);

    // БЛОК: Получение списка друзей текущего пользователя.
    router.get("/friends", async (req, res) => {
        const userId = req.session.userId;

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

    // БЛОК: Поиск пользователей для добавления в друзья.
    router.get("/friends/search", async (req, res) => {
        const userId = req.session.userId;
        const query = String(req.query.query || "").trim();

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

    // БЛОК: Старый прямой способ добавления друга для совместимости.
    router.post("/friends", async (req, res) => {
        const userId = req.session.userId;
        const { username } = req.body;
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

    // БЛОК: Получение входящих заявок в друзья.
    router.get("/friends/requests/incoming", async (req, res) => {
        const userId = req.session.userId;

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
            console.error("GET /api/friends/requests/incoming error:", err);
            res.status(500).json({ error: "Server error" });
        }
    });

    // БЛОК: Получение отправленных заявок в друзья.
    router.get("/friends/requests/outgoing", async (req, res) => {
        const userId = req.session.userId;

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
            console.error("GET /api/friends/requests/outgoing error:", err);
            res.status(500).json({ error: "Server error" });
        }
    });

    // БЛОК: Отправка новой заявки в друзья.
    router.post("/friends/requests", async (req, res) => {
        const userId = req.session.userId;
        const { username } = req.body;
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

            try {
                const meRes = await pool.query(
                    'SELECT COALESCE(NULLIF(name, \'\'), login) AS display_name FROM public.users WHERE id = $1',
                    [userId],
                );
                const displayName = meRes.rows[0]?.display_name || "Пользователь";
                const requestRow = requestResult.rows[0];

                await pool.query(`
                    INSERT INTO public.notifications (user_id, type, message, status, send_time, created_at, dedupe_key, payload)
                    VALUES ($1, 'friend_invite', $2, 'unread', timezone('Europe/Moscow', now()), timezone('Europe/Moscow', now()), $3,
                            jsonb_build_object('from_user_id', $4::int, 'request_id', $5::int))
                    ON CONFLICT (dedupe_key) DO NOTHING
                `, [
                    targetUser.id,
                    `Вам пришло приглашение в друзья от ${displayName}`,
                    `friend_invite:${targetUser.id}:${userId}:${requestRow.id}`,
                    userId,
                    requestRow.id,
                ]);

                emitUserNotificationChanged(targetUser.id);
            } catch (e) {
                console.error("Failed to create friend invite notification:", e && e.message ? e.message : e);
            }

            res.status(201).json(requestResult.rows[0]);
        } catch (err) {
            console.error("POST /api/friends/requests error:", err);
            res.status(500).json({ error: "Server error" });
        }
    });

    // БЛОК: Принятие входящей заявки.
    router.post("/friends/requests/:id/accept", async (req, res) => {
        const userId = req.session.userId;
        const requestId = Number(req.params.id);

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
            await pool.query(`
                INSERT INTO public.notifications (user_id, type, message, status, send_time, created_at, dedupe_key, payload)
                VALUES ($1, 'friend_accept', $2, 'unread', timezone('Europe/Moscow', now()), timezone('Europe/Moscow', now()), $3,
                        jsonb_build_object('by_user_id', $4::int, 'request_id', $5::int))
                ON CONFLICT (dedupe_key) DO NOTHING
            `, [
                request.requester_id,
                "Вашу заявку в друзья приняли",
                `friend_accept:${request.requester_id}:${request.addressee_id}:${requestId}`,
                request.addressee_id,
                requestId,
            ]);
            emitUserNotificationChanged(request.requester_id);
            await pool.query("COMMIT");

            res.json({ success: true });
        } catch (err) {
            await pool.query("ROLLBACK").catch(() => {});
            console.error("POST /api/friends/requests/:id/accept error:", err);
            res.status(500).json({ error: "Server error" });
        }
    });

    // БЛОК: Отклонение входящей заявки.
    router.post("/friends/requests/:id/decline", async (req, res) => {
        const userId = req.session.userId;
        const requestId = Number(req.params.id);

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
            console.error("POST /api/friends/requests/:id/decline error:", err);
            res.status(500).json({ error: "Server error" });
        }
    });

    // БЛОК: Отмена своей отправленной заявки.
    router.delete("/friends/requests/:id", async (req, res) => {
        const userId = req.session.userId;
        const requestId = Number(req.params.id);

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
            console.error("DELETE /api/friends/requests/:id error:", err);
            res.status(500).json({ error: "Server error" });
        }
    });

    // БЛОК: Удаление пользователя из друзей.
    router.delete("/friends/:friendId", async (req, res) => {
        const userId = req.session.userId;
        const friendId = Number(req.params.friendId);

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

    return router;
}

module.exports = createProfileRouter;
