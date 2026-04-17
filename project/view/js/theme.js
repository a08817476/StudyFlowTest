(function () {
    const THEME_KEY = 'studyflow_theme';
    const DEFAULT_THEME = 'dark';

    function getSavedTheme() {
        return localStorage.getItem(THEME_KEY) || DEFAULT_THEME;
    }

    function resolveNextTheme(nextTheme) {
        if (nextTheme === 'dark' || nextTheme === 'light') {
            return nextTheme;
        }

        const checkbox = window.event?.target;
        if (checkbox && checkbox.id === 'dark-theme-toggle') {
            return checkbox.checked ? 'dark' : 'light';
        }

        return document.documentElement.dataset.theme === 'light' ? 'dark' : 'light';
    }

    function syncThemeControls(theme) {
        document.querySelectorAll('.theme-toggle-btn').forEach(button => {
            button.innerHTML = theme === 'light' ? '🌑' : '☀️';
            button.setAttribute('aria-label', theme === 'light' ? 'Включить тёмную тему' : 'Включить светлую тему');
            button.setAttribute('title', theme === 'light' ? 'Включить тёмную тему' : 'Включить светлую тему');
        });

        const themeToggle = document.getElementById('dark-theme-toggle');
        if (themeToggle) {
            themeToggle.checked = theme === 'dark';
        }
    }

    function applyTheme(theme) {
        document.documentElement.dataset.theme = theme;
        localStorage.setItem(THEME_KEY, theme);
        syncThemeControls(theme);
    }

    function initTheme() {
        applyTheme(getSavedTheme());
    }

    window.toggleTheme = function (nextTheme) {
        applyTheme(resolveNextTheme(nextTheme));
    };

    window.applyThemeFromStorage = function () {
        applyTheme(getSavedTheme());
    };

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initTheme);
    } else {
        initTheme();
    }
})();
