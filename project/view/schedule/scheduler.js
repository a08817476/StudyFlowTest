// ============================================================================
// ФАЙЛ: Планировщик обновления расписания
// Здесь запускается cron-задача и загрузка расписания из внешнего API.
// ============================================================================

const { saveToDB } = require("./scheduleService");
const pool = require("../../server/db");
const cron = require("node-cron");

// БЛОК: Получение и сохранение расписания одной конкретной группы.
async function fetchAndSaveScheduleByGroup(groupName) {
    if (!groupName) return;

    const API_URL = `https://gg-api.ystuty.ru/s/schedule/v1/schedule/group/${encodeURIComponent(groupName)}`;

    try {
        const response = await fetch(API_URL);
        if (!response.ok) throw new Error(`API ВУЗа недоступно для группы ${groupName}`);

        const data = await response.json();

        await saveToDB(data, groupName);

        await pool.query(
            `INSERT INTO schedule_metadata (group_name, last_updated)
             VALUES ($1, CURRENT_TIMESTAMP)
             ON CONFLICT (group_name) DO UPDATE SET last_updated = CURRENT_TIMESTAMP`,
            [groupName]
        );

        console.log(`✅ [${new Date().toLocaleTimeString()}] Расписание успешно синхронизировано: ${groupName}`);
        return data;
    } catch (error) {
        console.error(`❌ ОШИБКА СИНХРОНИЗАЦИИ (${groupName}):`, error.message);
        throw error;
    }
}

// БЛОК: Плановое обновление расписания для всех активных групп.
async function updateAllSchedules() {
    console.log("🔄 [CRON] Запуск планового обновления всех расписаний...");

    try {
        const result = await pool.query('SELECT DISTINCT "group" FROM public.users WHERE "group" IS NOT NULL');
        const groups = result.rows.map(row => row.group);

        if (groups.length === 0) {
            console.log("ℹ️ В базе пока нет пользователей с выбранными группами. Пропускаем.");
            return;
        }

        for (const groupName of groups) {
            try {
                await fetchAndSaveScheduleByGroup(groupName);
                await new Promise(resolve => setTimeout(resolve, 2000));
            } catch (e) {
                console.error(`⚠️ Пропуск группы ${groupName} из-за ошибки.`);
            }
        }

        console.log("🏁 [CRON] Плановое обновление завершено успешно.");
    } catch (error) {
        console.error("❌ КРИТИЧЕСКАЯ ОШИБКА ПЛАНИРОВЩИКА:", error.message);
    }
}

// БЛОК: Инициализация cron-задачи для ежедневного обновления.
function startScheduler() {
    cron.schedule("0 4 * * *", () => {
        updateAllSchedules();
    }, {
        scheduled: true,
        timezone: "Europe/Moscow"
    });

    console.log("📆 Планировщик настроен: ежедневное обновление в 04:00.");
}

// БЛОК: Экспорт методов для сервера.
module.exports = {
    startScheduler,
    fetchAndSaveScheduleByGroup
};
