// ============================================================================
// ФАЙЛ: Главный запуск сервера
// Здесь подключаются middleware, роуты и запускается приложение.
// ============================================================================

const path = require("path");
const express = require("express");
const session = require("express-session");

// БЛОК: Подключение базы данных и роутов.
const pool = require("./db");
const createAuthRouter = require("./routes/auth");
const createScheduleRouter = require("./routes/schedule");
const createDeadlinesRouter = require("./routes/deadlines");
const createProfileRouter = require("./routes/profile");
const createNotificationsRouter = require("./routes/notifications");

// БЛОК: Подключение планировщика расписания.
const { startScheduler, fetchAndSaveScheduleByGroup } = require("../view/schedule/scheduler");
const { startNotificationsScheduler } = require("./notifications/scheduler");

// БЛОК: Создание Express-приложения.
const PORT = Number(process.env.PORT) || 3000;
const app = express();

// БЛОК: Базовые middleware для JSON, статики и сессий.
app.use(express.json());
app.use(express.static(path.join(__dirname, "../view")));
app.use(session({
    secret: process.env.SESSION_SECRET || "studyflow-dev-secret-change-me",
    resave: false,
    saveUninitialized: false,
    cookie: { secure: false }
}));

// БЛОК: Главная страница приложения.
app.get("/", (req, res) => {
    res.sendFile(path.join(__dirname, "../view", "mobile.html"));
});

// БЛОК: Подключение основных API-роутов.
app.use("/api/auth", createAuthRouter({ pool }));
app.use("/api/schedule", createScheduleRouter({ pool, fetchAndSaveScheduleByGroup }));
app.use("/api/deadlines", createDeadlinesRouter({ pool }));
app.use("/api", createProfileRouter({ pool }));
app.use("/api/notifications", createNotificationsRouter({ pool }));

// БЛОК: Запуск HTTP-сервера и фонового планировщика.
app.listen(PORT, () => {
    console.log("=================================================");
    console.log("Сервер StudyFlow запущен!");
    console.log(`Адрес: http://localhost:${PORT}`);
    console.log("=================================================");

    try {
        startScheduler();
        startNotificationsScheduler({ pool });
    } catch (e) {
        console.error("Не удалось запустить планировщик:", e.message);
    }

    console.log("Ожидание запросов и плановых задач...");
});
