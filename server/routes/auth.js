// ============================================================================
// ФАЙЛ: Роуты авторизации
// Здесь находятся регистрация, вход, выход и получение текущего пользователя.
// ============================================================================

const express = require("express");
const bcrypt = require("bcryptjs");

function createAuthRouter({ pool }) {
    const router = express.Router();

    // БЛОК: Регистрация нового пользователя.
    router.post("/register", async (req, res) => {
        const { username, email, password } = req.body;

        try {
            const salt = await bcrypt.genSalt(10);
            const hash = await bcrypt.hash(password, salt);

            const result = await pool.query(
                `INSERT INTO public.users (name, login, email, password, avatar)
                 VALUES ($1, $1, $2, $3, $4)
                 RETURNING id, name, login, email, "group", avatar`,
                [username, email, hash, "https://i.pravatar.cc/150?u=" + username]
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

    // БЛОК: Вход по логину или email.
    router.post("/login", async (req, res) => {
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

            req.session.regenerate((err) => {
                if (err) {
                    console.error("Ошибка регенерации сессии:", err);
                    return res.status(500).json({ error: "Ошибка сервера" });
                }

                req.session.userId = user.id;
                req.session.group = user.group;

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

    // БЛОК: Получение текущего пользователя по активной сессии.
    router.get("/me", async (req, res) => {
        if (!req.session.userId) {
            return res.status(401).json({ error: "Not authenticated" });
        }

        try {
            const result = await pool.query(
                `SELECT id, name, login, email, "group", avatar
                 FROM users
                 WHERE id = $1`,
                [req.session.userId]
            );

            if (result.rows.length === 0) {
                return res.status(404).json({ error: "User not found" });
            }

            res.json(result.rows[0]);
        } catch (err) {
            console.error("/api/auth/me error:", err);
            res.status(500).json({ error: "Server error" });
        }
    });

    // БЛОК: Выход из аккаунта и очистка сессии.
    router.post("/logout", (req, res) => {
        req.session.destroy((err) => {
            if (err) {
                console.error("Ошибка при выходе:", err);
                return res.status(500).json({ error: "Ошибка сервера" });
            }

            res.clearCookie("connect.sid");
            res.json({ success: true });
        });
    });

    return router;
}

module.exports = createAuthRouter;
