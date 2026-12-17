// ============================================================================
// ФАЙЛ: Роуты дедлайнов
// Здесь находятся все действия с дедлайнами текущего пользователя.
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

function createDeadlinesRouter({ pool }) {
    const router = express.Router();

    async function getFriendIdSet(userId) {
        const result = await pool.query(`
            SELECT CASE
                       WHEN f.user_id = $1 THEN f.friend_id
                       ELSE f.user_id
                   END AS friend_id
            FROM friendships f
            WHERE f.user_id = $1 OR f.friend_id = $1
        `, [userId]);

        return new Set(result.rows.map((row) => Number(row.friend_id)).filter(Boolean));
    }

    function normalizeSharedWith(rawValue, userId) {
        if (!Array.isArray(rawValue)) {
            return [];
        }

        return Array.from(
            new Set(
                rawValue
                    .map((value) => Number(value))
                    .filter((value) => Number.isInteger(value) && value > 0 && value !== userId),
            ),
        );
    }

    // БЛОК: Ограничение доступа только для авторизованных пользователей.
    router.use(requireAuth);

    // БЛОК: Получение всех личных дедлайнов пользователя.
    router.get("/", async (req, res) => {
        const userId = req.session.userId;

        try {
            const result = await pool.query(`
                SELECT d.id, d.subject, d.title, to_char(d.date, 'YYYY-MM-DD') as date, d.time, d.description, d.tag,
                       ud.completed, ud.user_id, ud.is_owner,
                       COALESCE(shared_users.shared_user_ids, ARRAY[]::int[]) AS shared_user_ids,
                       COALESCE(shared_users.shared_user_logins, ARRAY[]::text[]) AS shared_user_logins
                FROM deadlines d
                JOIN user_deadlines ud ON d.id = ud.deadline_id
                LEFT JOIN LATERAL (
                    SELECT
                        ARRAY_AGG(u.id ORDER BY COALESCE(NULLIF(u.name, ''), u.login)) AS shared_user_ids,
                        ARRAY_AGG(COALESCE(NULLIF(u.name, ''), u.login) ORDER BY COALESCE(NULLIF(u.name, ''), u.login)) AS shared_user_logins
                    FROM user_deadlines ud2
                    JOIN users u ON u.id = ud2.user_id
                    WHERE ud2.deadline_id = d.id
                ) shared_users ON TRUE
                WHERE ud.user_id = $1
                ORDER BY d.date ASC, d.time ASC
            `, [userId]);

            res.json(result.rows);
        } catch (err) {
            console.error("GET /api/deadlines error:", err);
            res.status(500).json({ error: "Server error" });
        }
    });

    // БЛОК: Создание нового дедлайна и привязка его к пользователю.
    router.post("/", async (req, res) => {
        const userId = req.session.userId;
        const { subject, title, date, time, description, tag, sharedWithUserIds } = req.body;

        if (!title || !date) {
            return res.status(400).json({ error: "Title and date are required" });
        }

        try {
            const normalizedSharedWith = normalizeSharedWith(sharedWithUserIds, userId);
            if (normalizedSharedWith.length > 0) {
                const friendIdSet = await getFriendIdSet(userId);
                const hasNonFriend = normalizedSharedWith.some((friendId) => !friendIdSet.has(friendId));
                if (hasNonFriend) {
                    return res.status(400).json({ error: "Можно делиться дедлайном только с друзьями" });
                }
            }

            const deadlineRes = await pool.query(`
                INSERT INTO deadlines (subject, title, date, time, description, tag)
                VALUES ($1, $2, $3, $4, $5, $6)
                RETURNING id
            `, [subject || "", title, date, time || "", description || "", tag || null]);

            const deadlineId = deadlineRes.rows[0].id;

            await pool.query(`
                INSERT INTO user_deadlines (user_id, deadline_id, is_owner, completed)
                VALUES ($1, $2, true, false)
            `, [userId, deadlineId]);

            if (normalizedSharedWith.length > 0) {
                await pool.query(`
                    INSERT INTO user_deadlines (user_id, deadline_id, is_owner, completed)
                    SELECT x.user_id, $1, false, false
                    FROM UNNEST($2::int[]) AS x(user_id)
                    ON CONFLICT (user_id, deadline_id) DO NOTHING
                `, [deadlineId, normalizedSharedWith]);

                const meResult = await pool.query(`
                    SELECT COALESCE(NULLIF(name, ''), login) AS display_name
                    FROM users
                    WHERE id = $1
                `, [userId]);
                const displayName = meResult.rows[0]?.display_name || "Пользователь";

                const message = `${displayName} поделился(ась) с вами дедлайном "${title}"`;
                for (const targetUserId of normalizedSharedWith) {
                    await pool.query(`
                        INSERT INTO public.notifications (user_id, deadline_id, type, message, status, send_time, created_at, dedupe_key, payload)
                        VALUES (
                            $1,
                            $2,
                            'group_deadline_shared',
                            $3,
                            'unread',
                            timezone('Europe/Moscow', now()),
                            timezone('Europe/Moscow', now()),
                            $4,
                            jsonb_build_object('deadline_id', $2::int, 'from_user_id', $5::int)
                        )
                        ON CONFLICT (dedupe_key) DO NOTHING
                    `, [
                        targetUserId,
                        deadlineId,
                        message,
                        `group_deadline_shared:${targetUserId}:${deadlineId}`,
                        userId,
                    ]);
                    emitUserNotificationChanged(targetUserId);
                }
            }

            res.status(201).json({
                id: deadlineId,
                subject: subject || "",
                title,
                date,
                time: time || "",
                description: description || "",
                tag,
                completed: false,
                is_owner: true,
                shared_user_ids: [userId, ...normalizedSharedWith]
            });
        } catch (err) {
            console.error("POST /api/deadlines error:", err);
            res.status(500).json({ error: "Server error" });
        }
    });

    // БЛОК: Редактирование уже существующего дедлайна.
    router.put("/:id", async (req, res) => {
        const userId = req.session.userId;
        const deadlineId = req.params.id;
        const { subject, title, date, time, description, tag, sharedWithUserIds } = req.body;

        try {
            const checkRes = await pool.query(`
                SELECT is_owner FROM user_deadlines
                WHERE user_id = $1 AND deadline_id = $2
            `, [userId, deadlineId]);

            if (checkRes.rowCount === 0) {
                return res.status(404).json({ error: "Deadline not found or not owned" });
            }

            const isOwner = Boolean(checkRes.rows[0].is_owner);

            if (sharedWithUserIds !== undefined) {
                if (!isOwner) {
                    return res.status(403).json({ error: "Только владелец может менять участников дедлайна" });
                }

                const normalizedSharedWith = normalizeSharedWith(sharedWithUserIds, userId);
                if (normalizedSharedWith.length > 0) {
                    const friendIdSet = await getFriendIdSet(userId);
                    const hasNonFriend = normalizedSharedWith.some((friendId) => !friendIdSet.has(friendId));
                    if (hasNonFriend) {
                        return res.status(400).json({ error: "Можно делиться дедлайном только с друзьями" });
                    }
                }

                await pool.query(`
                    DELETE FROM user_deadlines
                    WHERE deadline_id = $1 AND is_owner = false
                `, [deadlineId]);

                if (normalizedSharedWith.length > 0) {
                    await pool.query(`
                        INSERT INTO user_deadlines (user_id, deadline_id, is_owner, completed)
                        SELECT x.user_id, $1, false, false
                        FROM UNNEST($2::int[]) AS x(user_id)
                        ON CONFLICT (user_id, deadline_id) DO NOTHING
                    `, [deadlineId, normalizedSharedWith]);
                }
            }

            await pool.query(`
                UPDATE deadlines
                SET subject = $1, title = $2, date = $3, time = $4, description = $5, tag = $6
                WHERE id = $7
            `, [subject || "", title, date, time || "", description || "", tag || null, deadlineId]);

            res.json({ success: true });
        } catch (err) {
            console.error("PUT /api/deadlines/:id error:", err);
            res.status(500).json({ error: "Server error" });
        }
    });

    // БЛОК: Изменение статуса выполнения дедлайна.
    router.put("/:id/complete", async (req, res) => {
        const userId = req.session.userId;
        const deadlineId = req.params.id;
        const { completed } = req.body;

        if (typeof completed !== "boolean") {
            return res.status(400).json({ error: "completed must be boolean" });
        }

        try {
            const result = await pool.query(`
                UPDATE user_deadlines
                SET completed = $1
                WHERE user_id = $2 AND deadline_id = $3
            `, [completed, userId, deadlineId]);

            if (result.rowCount === 0) {
                return res.status(404).json({ error: "Deadline not found or not owned" });
            }

            res.json({ success: true });
        } catch (err) {
            console.error("PUT /api/deadlines/:id/complete error:", err);
            res.status(500).json({ error: "Server error" });
        }
    });

    // БЛОК: Удаление дедлайна и очистка общей записи, если она больше никому не нужна.
    router.delete("/:id", async (req, res) => {
        const userId = req.session.userId;
        const deadlineId = req.params.id;

        try {
            await pool.query(`
                DELETE FROM user_deadlines
                WHERE user_id = $1 AND deadline_id = $2
            `, [userId, deadlineId]);

            const countRes = await pool.query(`
                SELECT COUNT(*) FROM user_deadlines WHERE deadline_id = $1
            `, [deadlineId]);

            if (parseInt(countRes.rows[0].count, 10) === 0) {
                await pool.query("DELETE FROM deadlines WHERE id = $1", [deadlineId]);
            }

            res.json({ success: true });
        } catch (err) {
            console.error("DELETE /api/deadlines/:id error:", err);
            res.status(500).json({ error: "Server error" });
        }
    });

    return router;
}

module.exports = createDeadlinesRouter;
