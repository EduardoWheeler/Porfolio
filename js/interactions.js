import { getState, setFilter, selectProject, closeProject, toggleTheme } from "./state.js";
import { saveTheme } from "./storage.js";
import { showCopyFeedback } from "./render.js";

const $ = selector => document.querySelector(selector);

function onClickOf(root, attribute, handler) {
    if (!root) return;
    root.addEventListener("click", event => {
    const target = event.target.closest(`[${attribute}]`);
    if (target) handler(target);
    });
}

async function copyToClipboard(button) {
    try {
    await navigator.clipboard.writeText(button.dataset.copy);
    showCopyFeedback(true);
    } catch {
    showCopyFeedback(false);
    }
}

function onThemeToggle() {
    toggleTheme();
    saveTheme(getState().theme);
}

function onModalClick(event) {
    const clickedBackdrop = event.target === event.currentTarget;
    if (clickedBackdrop || event.target.closest("[data-close]")) closeProject();
}

export function bindInteractions() {
    onClickOf($("#filters"), "data-filter", button => setFilter(button.dataset.filter));
    onClickOf($("#grid"), "data-id", button => selectProject(button.dataset.id));
    onClickOf($("#contacto"), "data-copy", copyToClipboard);
    $("#theme-toggle")?.addEventListener("click", onThemeToggle);
    $("#modal")?.addEventListener("click", onModalClick);
    $("#modal")?.addEventListener("close", closeProject);
}