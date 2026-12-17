// ============================================================================
// БЛОК: Подключение к PostgreSQL
// Пул соединений создаётся один раз и используется всеми роутами.
// Настройки берутся из переменных окружения (.env), с локальными значениями
// по умолчанию для быстрого старта.
// ============================================================================

const { Pool } = require("pg");

const poolConfig = process.env.DATABASE_URL
    ? { connectionString: process.env.DATABASE_URL }
    : {
        host: process.env.PGHOST || "localhost",
        port: Number(process.env.PGPORT) || 5432,
        user: process.env.PGUSER || "postgres",
        password: process.env.PGPASSWORD || "123",
        database: process.env.PGDATABASE || "StudyFloww"
    };

// БЛОК: Экспортируем готовый пул для остальных файлов сервера.
const pool = new Pool(poolConfig);

module.exports = pool;
