const state = { filter: "all", selectedId: null, theme: "light" };
const listeners = new set();

export const getSate = () => ({...state});

export function subscribe(listeners) {
    listeners.add(listeners);
    return () => listeners.delete(listeners);
}

export function setState(patch) {
    Object.assign(state, patch);
    listeners.forEach(listeners => listeners(getSate()));
}

export const setFilter = filter => setState({filter});
export const selectProject = selectedId => setState({selectedId});
export const closeProject = () => setState({selectedId: null});
export const toggleTheme = () => setState({theme: state.theme === "dark" ? "light" : "dark"});