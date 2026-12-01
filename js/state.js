const state = { filter: "all", selectedId: null, theme: "light" };
const listeners = new Set();

export const getState = () => ({ ...state });

export function subscribe(listener) {
    listeners.add(listener);
    return () => listeners.delete(listener);
}

export function setState(patch) {
    Object.assign(state, patch);
    listeners.forEach((listener) => listener(getState()));
}

export const setFilter = (filter) => setState({ filter });
export const selectProject = (selectedId) => setState({ selectedId });
export const closeProject = () => setState({ selectedId: null });
export const toggleTheme = () =>
    setState({ theme: state.theme === "dark" ? "light" : "dark" });