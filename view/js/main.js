// ============================================================================
// ФАЙЛ: Главная инициализация страницы
// Здесь запускаются все основные модули главной страницы StudyFlow.
// ============================================================================

console.log("🚀 main.js загружается...");

import { logout } from "../auth/auth.js";
import { initSchedule, nextWeek, prevWeek } from "./schedule.js";
import { initDeadlines, saveDeadline, deleteDeadline, editDeadline, openAddDeadlineModal, closeDeadlineModal, focusDeadline } from "./deadlines.js";
import { initCalendar, prevMonth, nextMonth, renderCalendar } from "./calendar.js";
import { initNotifications } from "./notifications.js";

// БЛОК: Глобальные обработчики, которые вызываются из HTML.
window.logout = logout;
window.switchTab = (id) => {
    document.querySelectorAll(".tab-view").forEach(view => view.classList.remove("active"));
    const targetTab = document.getElementById(id);
    if (targetTab) targetTab.classList.add("active");
    document.querySelectorAll(".nav-btn").forEach(button => button.classList.toggle("active", button.dataset.tab === id));
};

window.saveDeadline = async () => {
    await saveDeadline();
    if (typeof renderCalendar === "function") renderCalendar();
};

window.deleteDeadline = async (id) => {
    await deleteDeadline(id);
    if (typeof renderCalendar === "function") renderCalendar();
};

window.editDeadline = editDeadline;
window.closeDeadlineModal = closeDeadlineModal;
window.openAddDeadlineModal = (prefillDate) => openAddDeadlineModal(prefillDate);
window.focusDeadline = focusDeadline;
window.prevMonth = prevMonth;
window.nextMonth = nextMonth;
window.nextWeek = nextWeek;
window.prevWeek = prevWeek;
window.closeDayModal = () => document.getElementById("day-modal")?.classList.remove("active");
window.closeWeekdayModal = () => document.getElementById("weekday-modal")?.classList.remove("active");

// БЛОК: Вспомогательные функции главной страницы.
function updateTodayText() {
    const el = document.getElementById("today-text");
    if (el) {
        el.textContent = new Date().toLocaleDateString("ru-RU", { weekday: "long", day: "numeric", month: "long" });
    }
}

function bind(id, fn) {
    const el = document.getElementById(id);
    if (el) el.onclick = fn;
}

// БЛОК: Основной запуск приложения после загрузки DOM.
window.addEventListener("DOMContentLoaded", async () => {
    console.log("📌 DOMContentLoaded: Начинаем инициализацию...");

    const userStr = localStorage.getItem("deadlinehub_current_user");
    if (!userStr) {
        console.warn("⚠️ Пользователь не найден, уходим на логин.");
        const pathPrefix = window.location.pathname.includes("profile/") ? "../" : "";
        window.location.href = pathPrefix + "auth/auth.html";
        return;
    }

    const currentUser = JSON.parse(userStr);
    const userNameEl = document.getElementById("user-name");
    if (userNameEl) userNameEl.textContent = currentUser.username || currentUser.name || "Студент";

    const headerAvatar = document.querySelector(".avatar img");
    if (headerAvatar && currentUser.avatar) headerAvatar.src = currentUser.avatar;

    updateTodayText();

    try {
        console.log("🕒 Шаг 1: Расписание...");
        await initSchedule();

        console.log("🕒 Шаг 2: Дедлайны...");
        await initDeadlines();

        console.log("🕒 Шаг 3: Календарь...");
        initCalendar();

        console.log("🕒 Шаг 4: Уведомления...");
        initNotifications();

        console.log("✅ StudyFlow полностью готов!");
    } catch (err) {
        console.error("❌ КРИТИЧЕСКИЙ СБОЙ ПРИ ЗАПУСКЕ:", err);
    }

    // Open a specific tab / focus item if requested (from notifications).
    try {
        const openTab = localStorage.getItem("studyflow_open_tab");
        if (openTab) {
            localStorage.removeItem("studyflow_open_tab");
            window.switchTab(openTab);
        }

        const focusDeadlineId = localStorage.getItem("studyflow_focus_deadline_id");
        if (focusDeadlineId) {
            localStorage.removeItem("studyflow_focus_deadline_id");
            setTimeout(() => {
                try { window.focusDeadline?.(focusDeadlineId); } catch (e) {}
            }, 150);
        }
    } catch (e) {
        // ignore
    }

    // БЛОК: Привязка кнопок и навигации интерфейса.
    document.querySelectorAll(".nav-btn").forEach(btn => {
        btn.onclick = () => window.switchTab(btn.dataset.tab);
    });

    bind("prev-month", prevMonth);
    bind("next-month", nextMonth);
    bind("prev-week", prevWeek);
    bind("next-week", nextWeek);
    bind("add-deadline-btn", openAddDeadlineModal);

    const logoutBtn = document.querySelector(".logout-btn");
    if (logoutBtn) {
        logoutBtn.onclick = () => {
            if (confirm("Выйти?")) logout();
        };
    }
});
