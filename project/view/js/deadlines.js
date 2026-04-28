// ============================================================================
// ФАЙЛ: Дедлайны
// Здесь находятся загрузка, сохранение, фильтры и отрисовка дедлайнов.
// ============================================================================

import { escapeHtml } from './utils.js';
import { getScheduleData } from './schedule.js';

// БЛОК: Глобальное состояние дедлайнов и фильтров.
let deadlines = [];
let editingDeadlineId = null;
let activeTagFilter = 'all';
let hideCompletedDeadlines = false;

function formatDate(dateStr) {
    if (!dateStr) return '';
    // Если это ISO строка (содержит 'T'), берём только дату
    const match = dateStr.match(/^(\d{4}-\d{2}-\d{2})/);
    if (match) return match[1];
    // Если пришло что-то другое, пробуем распарсить
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return dateStr; // fallback
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
}
// Загрузка дедлайнов из БД через API
export async function initDeadlines() {
    try {
        const response = await fetch('/api/deadlines', {
            credentials: 'include'   // ← отправляем куки сессии
        });
        if (!response.ok) {
            if (response.status === 401) {
                window.location.href = '/auth/auth.html';
                return;
            }
            throw new Error('Ошибка сети');
        }
        const currentUser = JSON.parse(localStorage.getItem('deadlinehub_current_user') || 'null');
        const currentUserId = currentUser?.userId ?? currentUser?.id ?? null;
        const data = await response.json();
        deadlines = currentUserId
            ? data.filter(deadline => deadline.user_id === currentUserId)
            : data;
        updateSubjectSelect();
        renderDeadlines();
        window.renderCalendar?.();
    } catch (err) {
        console.error("Ошибка при загрузке дедлайнов:", err);
        deadlines = [];
        renderDeadlines();
        window.renderCalendar?.();
    }
}

export function getDeadlines() { return deadlines; }

function normalizeTag(tag) {
    return String(tag || '').trim();
}

function getAvailableTags() {
    return Array.from(
        new Set(
            deadlines
                .map(deadline => normalizeTag(deadline.tag))
                .filter(Boolean)
        )
    ).sort((a, b) => a.localeCompare(b, 'ru'));
}

export function updateSubjectSelect() {
    const select = document.getElementById('deadline-subject');
    if (!select) return;
    const subjects = new Set();

    const schedule = typeof getScheduleData === 'function' ? getScheduleData() : [];
    schedule.forEach(item => { if (item.Предмет) subjects.add(item.Предмет); });

    deadlines.forEach(d => { if (d.subject) subjects.add(d.subject); });
    if (subjects.size === 0) ['Математика', 'Программирование'].forEach(s => subjects.add(s));

    select.innerHTML = Array.from(subjects).map(s =>
        `<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`
    ).join('');
}

function updateTagOptions() {
    const datalist = document.getElementById('deadline-tag-options');
    if (!datalist) return;

    datalist.innerHTML = getAvailableTags().map(tag =>
        `<option value="${escapeHtml(tag)}"></option>`
    ).join('');
}

function renderTagFilters() {
    const container = document.getElementById('deadline-tag-filters');
    if (!container) return;

    const tags = getAvailableTags();
    const buttons = [
        { key: 'all', label: 'Все' },
        ...tags.map(tag => ({ key: tag, label: tag }))
    ];

    container.innerHTML = buttons.map(button => `
        <button
            class="deadline-tag-filter ${button.key === activeTagFilter ? 'active' : ''}"
            type="button"
            data-tag="${escapeHtml(button.key)}"
        >
            ${escapeHtml(button.label)}
        </button>
    `).join('');

    container.querySelectorAll('.deadline-tag-filter').forEach(button => {
        button.addEventListener('click', () => {
            activeTagFilter = button.dataset.tag || 'all';
            renderDeadlines();
        });
    });
}

function updateCompletedToggleButton() {
    const button = document.getElementById('toggle-completed-visibility');
    if (!button) return;

    button.textContent = hideCompletedDeadlines ? 'Показывать выполненные' : 'Скрывать выполненные';
    button.classList.toggle('active', hideCompletedDeadlines);
}

function bindCompletedToggleButton() {
    const button = document.getElementById('toggle-completed-visibility');
    if (!button || button.dataset.bound === 'true') return;

    button.addEventListener('click', () => {
        hideCompletedDeadlines = !hideCompletedDeadlines;
        renderDeadlines();
    });
    button.dataset.bound = 'true';
}

export async function saveDeadline() {
    const subject = document.getElementById('deadline-subject').value;
    const tag = normalizeTag(document.getElementById('deadline-tag')?.value);
    const title = document.getElementById('deadline-title').value;
    const date = document.getElementById('deadline-date').value;
    const time = document.getElementById('deadline-time').value;
    const description = document.getElementById('deadline-description').value;

    if (!title || !date) return alert('Заполните название и дату');

    const deadlineData = { subject, title, date, time, description, tag: tag || null };

    try {
        let response;
        const options = {
            method: editingDeadlineId ? 'PUT' : 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',   // ← важно
            body: JSON.stringify(deadlineData)
        };
        const url = editingDeadlineId ? `/api/deadlines/${editingDeadlineId}` : '/api/deadlines';
        response = await fetch(url, options);

        if (response.ok) {
            closeDeadlineModal();
            await initDeadlines();
        } else {
            const err = await response.json();
            alert(err.error || 'Ошибка сохранения');
        }
    } catch (err) {
        console.error("Ошибка при сохранении:", err);
        alert("Не удалось сохранить дедлайн");
    }
}

export async function deleteDeadline(id) {
    if (confirm('Удалить дедлайн?')) {
        try {
            const response = await fetch(`/api/deadlines/${id}`, {
                method: 'DELETE',
                credentials: 'include'   // ← важно
            });
            if (response.ok) {
                await initDeadlines();
            } else {
                alert('Ошибка удаления');
            }
        } catch (err) {
            console.error("Ошибка при удалении:", err);
        }
    }
}

// Новая функция – отметить выполнение
export async function toggleDeadlineCompletion(id, completed) {
    try {
        const response = await fetch(`/api/deadlines/${id}/complete`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify({ completed })
        });
        if (response.ok) {
            const deadline = deadlines.find(d => d.id === id);
            if (deadline) deadline.completed = completed;
            renderDeadlines();  // перерисовываем для обновления стиля
            window.renderCalendar?.();
        } else {
            alert('Ошибка обновления статуса');
        }
    } catch (err) {
        console.error("Ошибка обновления статуса:", err);
        alert('Не удалось обновить статус');
    }
}

export function editDeadline(d) {
    editingDeadlineId = d.id;
    document.getElementById('deadline-modal-title').textContent = '✏️ Редактировать';
    document.getElementById('deadline-subject').value = d.subject || '';
    document.getElementById('deadline-tag').value = d.tag || '';
    document.getElementById('deadline-title').value = d.title;
    document.getElementById('deadline-date').value = d.date;
    document.getElementById('deadline-time').value = d.time || '';
    document.getElementById('deadline-description').value = d.description || '';
    document.getElementById('deadline-modal').classList.add('active');
}

export function openAddDeadlineModal(prefillDate) {
    editingDeadlineId = null;
    document.getElementById('deadline-modal-title').textContent = '➕ Добавить дедлайн';
    document.querySelectorAll('#deadline-modal input, #deadline-modal textarea').forEach(i => i.value = '');

    const dateEl = document.getElementById('deadline-date');
    const timeEl = document.getElementById('deadline-time');
    if (dateEl && prefillDate) dateEl.value = String(prefillDate);
    if (timeEl) timeEl.value = timeEl.value || '23:59';
    updateTagOptions();
    document.getElementById('deadline-modal').classList.add('active');
}

export function closeDeadlineModal() {
    document.getElementById('deadline-modal').classList.remove('active');
}

export function renderDeadlines() {
    const container = document.getElementById('deadlines-list');
    if (!container) return;

    const availableTags = getAvailableTags();
    if (activeTagFilter !== 'all' && !availableTags.includes(activeTagFilter)) {
        activeTagFilter = 'all';
    }

    updateTagOptions();
    renderTagFilters();
    bindCompletedToggleButton();
    updateCompletedToggleButton();

    if (!deadlines || deadlines.length === 0) {
        container.innerHTML = '<div style="text-align: center; padding: 40px; color: #aaa;">🎉 Нет дедлайнов!</div>';
        return;
    }

    const filtered = deadlines.filter(deadline => {
        const matchesTag = activeTagFilter === 'all' || normalizeTag(deadline.tag) === activeTagFilter;
        const matchesCompletedVisibility = !hideCompletedDeadlines || !deadline.completed;
        return matchesTag && matchesCompletedVisibility;
    });

    if (filtered.length === 0) {
        container.innerHTML = '<div style="text-align: center; padding: 40px; color: #aaa;">Нет дедлайнов по текущим фильтрам.</div>';
        return;
    }

    const sorted = [...filtered].sort((a, b) => new Date(a.date) - new Date(b.date));

    container.innerHTML = sorted.map(d => {
        const diff = Math.ceil((new Date(d.date) - new Date()) / (1000 * 60 * 60 * 24));
        const daysText = d.completed
            ? 'Выполнено'
            : diff === 0
                ? 'Сегодня'
                : diff === 1
                    ? 'Завтра'
                    : diff < 0
                        ? 'Просрочено'
                        : `Через ${diff} дн.`;

        const completedClass = d.completed ? 'deadline-completed' : '';
        const checkedAttr = d.completed ? 'checked' : '';
        const statusClass = d.completed ? 'status-completed' : diff < 0 ? 'status-overdue' : 'status-active';
        const descriptionHtml = d.description
            ? `<p class="deadline-description">${escapeHtml(d.description)}</p>`
            : '';
        const completedBadge = d.completed
            ? '<span class="deadline-state-badge">Готово</span>'
            : '';
        const tagBadge = normalizeTag(d.tag)
            ? `<span class="deadline-tag-badge">${escapeHtml(d.tag)}</span>`
            : '';

        return `
            <div class="deadline-card ${completedClass}" data-deadline-id="${d.id}">
                <button class="delete-deadline" onclick="window.deleteDeadline(${d.id})">×</button>
                <div class="deadline-header">
                    <div class="deadline-info">
                        <div class="deadline-title-row">
                            <input type="checkbox" 
                                   class="deadline-checkbox" 
                                   onchange="window.toggleDeadlineCompletion(${d.id}, this.checked)" 
                                   ${checkedAttr}>
                            <h3 class="deadline-title">${escapeHtml(d.title)}</h3>
                            ${completedBadge}
                        </div>
                        <span class="subject-tag">${escapeHtml(d.subject)}</span>
                        ${tagBadge}
                    </div>
                    <div class="deadline-time">
                        <div class="time-left ${statusClass}">${daysText}</div>
                        <div class="deadline-date">${formatDate(d.date)} ${d.time ? d.time : ''}</div>
                    </div>
                </div>
                ${descriptionHtml}
                <button class="edit-deadline-btn" onclick='window.editDeadline(${JSON.stringify(d)})'>✏️ Редактировать</button>
            </div>`;
    }).join('');
}

export function focusDeadline(deadlineId) {
    const id = Number(deadlineId);
    if (!id) return;

    const card = document.querySelector(`.deadline-card[data-deadline-id="${id}"]`);
    if (!card) return;

    card.scrollIntoView({ behavior: 'smooth', block: 'center' });
    card.classList.add('deadline-focus');
    setTimeout(() => card.classList.remove('deadline-focus'), 1500);
}

// Экспортируем функции в глобальную область для onclick-обработчиков
window.deleteDeadline = deleteDeadline;
window.editDeadline = editDeadline;
window.toggleDeadlineCompletion = toggleDeadlineCompletion;
