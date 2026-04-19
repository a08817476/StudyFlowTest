// ============================================================================
// ФАЙЛ: Роуты расписания
// Здесь находятся получение расписания и ручная синхронизация группы.
// ============================================================================

const express = require("express");

function createScheduleRouter({ pool, fetchAndSaveScheduleByGroup }) {
    const router = express.Router();

    // БЛОК: В памяти храним группы, которые уже обновляются прямо сейчас.
    const activeSyncs = new Set();

    // БЛОК: Ручное обновление расписания конкретной группы.
    router.post("/sync", async (req, res) => {
        const { group } = req.body;

        if (!group) {
            return res.status(400).json({ error: "Группа не указана" });
        }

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
            console.log(`Ручной запуск обновления для группы: ${group}`);

            await fetchAndSaveScheduleByGroup(group);

            res.json({ message: "Расписание успешно обновлено!" });
        } catch (err) {
            console.error("Ошибка при ручной синхронизации:", err.message);
            res.status(500).json({ error: "Не удалось обновить расписание" });
        } finally {
            activeSyncs.delete(group);
        }
    });

    // БЛОК: Получение расписания и даты последнего обновления.
    router.get("/", async (req, res) => {
        try {
            const group = req.query.group;

            if (!group) {
                return res.status(400).json({ error: "Группа обязательна" });
            }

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

    return router;
}

module.exports = createScheduleRouter;
