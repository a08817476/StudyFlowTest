// ============================================================================
// ФАЙЛ: Авторизация и регистрация
// Здесь находятся формы входа, регистрации и первичная настройка группы.
// ============================================================================

// БЛОК: Временное хранение пользователя после регистрации.
let registeredUser = null;

// БЛОК: Выход из аккаунта и очистка локальных данных.
export function logout() {
    fetch("/api/auth/logout", {
        method: "POST",
        credentials: "include"
    })
        .catch(err => console.error("Ошибка выхода:", err))
        .finally(() => {
            localStorage.removeItem("deadlinehub_current_user");
            window.location.href = "../auth/auth.html";
        });
}

// БЛОК: Получение текущего пользователя из localStorage.
export function getCurrentUser() {
    const user = localStorage.getItem("deadlinehub_current_user");
    return user ? JSON.parse(user) : null;
}

// БЛОК: Показ ошибки в интерфейсе или через alert.
function showError(message) {
    const errorDiv = document.getElementById("error-message");
    if (!errorDiv) return alert(message);

    errorDiv.textContent = message;
    errorDiv.classList.add("show");
    setTimeout(() => errorDiv.classList.remove("show"), 3000);
}

// БЛОК: Переключение вкладок между входом и регистрацией.
export function switchTab(tab) {
    document.querySelectorAll(".auth-tab").forEach(t => t.classList.toggle("active", t.dataset.tab === tab));

    const loginForm = document.getElementById("login-form");
    const registerForm = document.getElementById("register-form");

    if (loginForm) {
        loginForm.classList.toggle("active", tab === "login");
        loginForm.style.display = tab === "login" ? "block" : "none";
    }

    if (registerForm) {
        registerForm.classList.toggle("active", tab === "register");
        registerForm.style.display = tab === "register" ? "block" : "none";
    }
}

// БЛОК: Регистрация нового пользователя.
export async function register() {
    const username = document.getElementById("reg-username")?.value.trim();
    const email = document.getElementById("reg-email")?.value.trim();
    const password = document.getElementById("reg-password")?.value;
    const confirm = document.getElementById("reg-confirm")?.value;

    if (!username || !email || !password) return showError("Заполните все поля");
    if (password !== confirm) return showError("Пароли не совпадают");
    if (password.length < 6) return showError("Пароль слишком короткий (мин. 6 симв.)");

    try {
        const response = await fetch("/api/auth/register", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            credentials: "include",
            body: JSON.stringify({ username, email, password })
        });

        const data = await response.json();
        if (response.ok) {
            registeredUser = data;
            showGroupModal();
        } else {
            showError(data.error || "Ошибка регистрации");
        }
    } catch (err) {
        showError("Нет связи с сервером");
    }
}

// БЛОК: Вход по логину и паролю.
export async function login() {
    const loginVal = document.getElementById("login-username")?.value.trim();
    const password = document.getElementById("login-password")?.value;

    if (!loginVal || !password) return showError("Заполните поля");

    try {
        const response = await fetch("/api/auth/login", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            credentials: "include",
            body: JSON.stringify({ login: loginVal, password })
        });

        const data = await response.json();
        if (response.ok) {
            finalizeAuth(data);
        } else {
            showError(data.error || "Неверные данные");
        }
    } catch (err) {
        showError("Ошибка сервера");
    }
}

// БЛОК: Онбординг выбора группы после регистрации.
function showGroupModal() {
    const modal = document.getElementById("setup-group-modal");
    if (modal) modal.classList.add("active");
}

async function finishSetup() {
    const groupSelect = document.getElementById("setup-group-select");
    const group = groupSelect?.value;

    if (!group) return alert("Пожалуйста, выберите группу из списка");

    try {
        const response = await fetch(`/api/user/${registeredUser.id}/group`, {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            credentials: "include",
            body: JSON.stringify({ group })
        });

        if (response.ok) {
            registeredUser.group = group;
            finalizeAuth(registeredUser);
        } else {
            alert("Не удалось сохранить группу, но аккаунт создан.");
            finalizeAuth(registeredUser);
        }
    } catch (err) {
        console.error("Ошибка синхронизации группы:", err);
        finalizeAuth(registeredUser);
    }
}

function skipSetup() {
    finalizeAuth(registeredUser);
}

// БЛОК: Завершение авторизации и переход на главную страницу.
function finalizeAuth(user) {
    localStorage.setItem("deadlinehub_current_user", JSON.stringify(user));
    window.location.href = "../mobile.html";
}

// БЛОК: Инициализация кнопок и вкладок на странице авторизации.
document.addEventListener("DOMContentLoaded", () => {
    document.querySelectorAll(".auth-tab").forEach(tabBtn => {
        tabBtn.addEventListener("click", () => switchTab(tabBtn.dataset.tab));
    });

    document.getElementById("login-btn")?.addEventListener("click", login);
    document.getElementById("register-btn")?.addEventListener("click", register);
    document.getElementById("finish-setup-btn")?.addEventListener("click", finishSetup);
    document.getElementById("skip-setup-btn")?.addEventListener("click", skipSetup);
});

// БЛОК: Проброс функций в window для совместимости со старым HTML.
window.login = login;
window.register = register;
window.switchTab = switchTab;
window.finishSetup = finishSetup;
window.skipSetup = skipSetup;
