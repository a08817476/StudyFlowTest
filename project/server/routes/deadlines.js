// ============================================================================
// ФАЙЛ: Роуты дедлайнов
// Здесь находятся все действия с дедлайнами текущего пользователя.
// ============================================================================

const express = require("express");

// БЛОК: Проверка, что пользователь вошёл в аккаунт.
function requireAuth(req, res, next) {
    if (!req.session?.userId) {
        return res.status(401).json({ error: "Unauthorized" });
    }

    next();
}

function createDeadlinesRouter({ pool }) {
    const router = express.Router();

    // БЛОК: Ограничение доступа только для авторизованных пользователей.
    router.use(requireAuth);

    // БЛОК: Получение всех личных дедлайнов пользователя.
    router.get("/", async (req, res) => {
        const userId = req.session.userId;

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
            console.error("GET /api/deadlines error:", err);
            res.status(500).json({ error: "Server error" });
        }
    });

    // БЛОК: Создание нового дедлайна и привязка его к пользователю.
    router.post("/", async (req, res) => {
        const userId = req.session.userId;
        const { subject, title, date, time, description, tag } = req.body;

        if (!title || !date) {
            return res.status(400).json({ error: "Title and date are required" });
        }

        try {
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

            res.status(201).json({
                id: deadlineId,
                subject: subject || "",
                title,
                date,
                time: time || "",
                description: description || "",
                tag,
                completed: false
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
        const { subject, title, date, time, description, tag } = req.body;

        try {
            const checkRes = await pool.query(`
                SELECT 1 FROM user_deadlines
                WHERE user_id = $1 AND deadline_id = $2
            `, [userId, deadlineId]);

            if (checkRes.rowCount === 0) {
                return res.status(404).json({ error: "Deadline not found or not owned" });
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
