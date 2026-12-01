const THEME_KEY = "porfolio:theme";
const isTheme = value => value === "light" || value === "dark";

export function loadTheme() {
    try {
        const value = localStorage.getItem(THEME_KEY);
        return isTheme(value) ? value : null;
    } catch {
        return null;
    }
}

export function saveTheme(theme) {
    if (!isTheme(theme)) return false;
    try {
        localStorage.setItem(THEME_KEY, theme);
        return true;
    } catch {
        return false;
    }
}