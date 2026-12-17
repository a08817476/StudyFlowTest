// ============================================================================
// ФАЙЛ: Календарь дедлайнов
// Здесь строится календарная сетка и отображаются дедлайны по дням.
// ============================================================================

import { getCalendarOffset, escapeHtml, formatDate } from "./utils.js";
import { getDeadlines, initDeadlines } from "./deadlines.js";

// БЛОК: Текущая дата, относительно которой показывается календарь.
let currentDate = new Date();

// БЛОК: Получение только активных дедлайнов для календаря.
function getVisibleCalendarDeadlines() {
    return getDeadlines().filter(deadline => !deadline.completed);
}

// БЛОК: Первая инициализация календаря.
export async function initCalendar() {
    await initDeadlines();
    renderCalendar();
}

// БЛОК: Переключение месяцев.
export function prevMonth() {
    currentDate.setMonth(currentDate.getMonth() - 1);
    renderCalendar();
}

export function nextMonth() {
    currentDate.setMonth(currentDate.getMonth() + 1);
    renderCalendar();
}

// БЛОК: Основной рендер календарной сетки.
export function renderCalendar() {
    const grid = document.getElementById("calendar-grid");
    const monthTitle = document.getElementById("month-title");
    if (!grid || !monthTitle) return;

    grid.innerHTML = "";

    const year = currentDate.getFullYear();
    const month = currentDate.getMonth();
    const monthNames = ["Январь", "Февраль", "Март", "Апрель", "Май", "Июнь", "Июль", "Август", "Сентябрь", "Октябрь", "Ноябрь", "Декабрь"];
    monthTitle.textContent = `${monthNames[month]} ${year}`;

    const offset = getCalendarOffset(new Date(year, month, 1));
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const deadlines = getVisibleCalendarDeadlines();

    for (let i = 0; i < offset; i++) {
        grid.appendChild(Object.assign(document.createElement("div"), { className: "calendar-day empty" }));
    }

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    for (let day = 1; day <= daysInMonth; day++) {
        const date = new Date(year, month, day);
        const y = date.getFullYear();
        const m = String(date.getMonth() + 1).padStart(2, "0");
        const d = String(date.getDate()).padStart(2, "0");
        const dateStr = `${y}-${m}-${d}`;

        const dayDeadlines = deadlines.filter(dl => formatDate(dl.date) === dateStr);
        const hasDeadline = dayDeadlines.length > 0;

        const el = document.createElement("div");
        el.className = `calendar-day ${hasDeadline ? "has-event" : ""}`;
        if (date.getTime() === today.getTime()) el.classList.add("today");
        el.textContent = day;

        if (hasDeadline) {
            const badge = document.createElement("span");
            badge.className = "event-count-badge";
            badge.textContent = dayDeadlines.length;
            el.appendChild(badge);
        }

        el.onclick = () => openDayModal(date);
        grid.appendChild(el);
    }
}

// БЛОК: Открытие модального окна с дедлайнами выбранного дня.
function openDayModal(date) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, "0");
    const d = String(date.getDate()).padStart(2, "0");
    const dateStr = `${y}-${m}-${d}`;

    const dayDeadlines = getVisibleCalendarDeadlines().filter(dl => {
        const dlDate = formatDate(dl.date);
        return dlDate === dateStr && !dl.completed;
    });

    document.getElementById("modal-date").textContent = date.toLocaleDateString("ru-RU", { day: "numeric", month: "long" });

    const eventsEl = document.getElementById("modal-events");
    eventsEl.innerHTML = dayDeadlines.length
        ? dayDeadlines.map(item => `
            <div class="event-card">
                <strong>${escapeHtml(item.title)}</strong><br>
                ${escapeHtml(item.subject)}${item.time ? "<br>🕒 " + item.time : ""}
            </div>
        `).join("")
        : "Нет дедлайнов";

    document.getElementById("day-modal").classList.add("active");

    const addBtn = document.getElementById("calendar-add-deadline-btn");
    if (addBtn) {
        addBtn.onclick = () => {
            try { document.getElementById("day-modal")?.classList.remove("active"); } catch (e) {}
            window.switchTab?.("deadlines-view");
            window.openAddDeadlineModal?.(dateStr);
        };
    }
}

// БЛОК: Экспорт глобального рендера для других модулей.
window.renderCalendar = renderCalendar;
