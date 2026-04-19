// ============================================================================
// ФАЙЛ: Переключение темы
// Здесь хранится логика светлой и тёмной темы и синхронизация кнопок.
// ============================================================================

(function () {
    // БЛОК: Базовые настройки темы.
    const THEME_KEY = "studyflow_theme";
    const DEFAULT_THEME = "dark";

    // БЛОК: Получение сохранённой темы из localStorage.
    function getSavedTheme() {
        return localStorage.getItem(THEME_KEY) || DEFAULT_THEME;
    }

    // БЛОК: Определение следующей темы при клике по кнопке или переключателю.
    function resolveNextTheme(nextTheme) {
        if (nextTheme === "dark" || nextTheme === "light") {
            return nextTheme;
        }

        const checkbox = window.event?.target;
        if (checkbox && checkbox.id === "dark-theme-toggle") {
            return checkbox.checked ? "dark" : "light";
        }

        return document.documentElement.dataset.theme === "light" ? "dark" : "light";
    }

    // БЛОК: Обновление всех кнопок и переключателей темы на странице.
    function syncThemeControls(theme) {
        document.querySelectorAll(".theme-toggle-btn").forEach(button => {
            button.innerHTML = theme === "light" ? "🌑" : "☀️";
            button.setAttribute("aria-label", theme === "light" ? "Включить тёмную тему" : "Включить светлую тему");
            button.setAttribute("title", theme === "light" ? "Включить тёмную тему" : "Включить светлую тему");
        });

        const themeToggle = document.getElementById("dark-theme-toggle");
        if (themeToggle) {
            themeToggle.checked = theme === "dark";
        }
    }

    // БЛОК: Применение темы к документу и сохранение выбора.
    function applyTheme(theme) {
        document.documentElement.dataset.theme = theme;
        localStorage.setItem(THEME_KEY, theme);
        syncThemeControls(theme);
    }

    // БЛОК: Инициализация темы при загрузке страницы.
    function initTheme() {
        applyTheme(getSavedTheme());
    }

    // БЛОК: Глобальные методы для HTML и других скриптов.
    window.toggleTheme = function (nextTheme) {
        applyTheme(resolveNextTheme(nextTheme));
    };

    window.applyThemeFromStorage = function () {
        applyTheme(getSavedTheme());
    };

    // БЛОК: Автоматический запуск инициализации.
    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", initTheme);
    } else {
        initTheme();
    }
})();
