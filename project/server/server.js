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

// БЛОК: Подключение планировщика расписания.
const { startScheduler, fetchAndSaveScheduleByGroup } = require("../view/schedule/scheduler");

// БЛОК: Создание Express-приложения.
const PORT = 3000;
const app = express();

// БЛОК: Базовые middleware для JSON, статики и сессий.
app.use(express.json());
app.use(express.static(path.join(__dirname, "../view")));
app.use(session({
    secret: "your-secret-key-change-in-production",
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

// БЛОК: Запуск HTTP-сервера и фонового планировщика.
app.listen(PORT, () => {
    console.log("=================================================");
    console.log("Сервер StudyFlow запущен!");
    console.log(`Адрес: http://localhost:${PORT}`);
    console.log("=================================================");

    try {
        startScheduler();
    } catch (e) {
        console.error("Не удалось запустить планировщик:", e.message);
    }

    console.log("Ожидание запросов и плановых задач...");
});
