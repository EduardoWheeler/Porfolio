import { getState, setState, subscribe } from "./state.js";
import { loadTheme } from "./storage.js";
import { initRender, render } from "./render.js";
import { bindInteractions } from "./interactions.js";

const systemTheme = () => (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");

function start() {
    setState({ theme: loadTheme() ?? systemTheme() });
    initRender();
    subscribe(render);
    render(getState());
    bindInteractions();
}

start();