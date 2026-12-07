import { projects, categoryLabels } from "../data/projects.js";

const COPY_LABEL = "Copiar correo";
let renderedFilter;
let copyTimer;
const $ = selector => document.querySelector(selector);

function el(tag, attrs = {}, ...children) {
    const node = document.createElement(tag);
    Object.entries(attrs).forEach(([key, value]) => value != null && node.setAttribute(key, value));
    node.append(...children.flat().filter(Boolean));
    return node;
}

function safeUrl(value) {
    try {
    const url = new URL(value);
    return /^https?:$/.test(url.protocol) ? url.href : null;
    } catch {
    return null;
    }
}

const labelOf = category => (category === "all" ? "Todos" : categoryLabels[category] ?? category);
const categories = () => ["all", ...new Set(projects.map(project => project.category))];
const visibleProjects = filter => (filter === "all" ? projects : projects.filter(project => project.category === filter));
const tagList = items => el("ul", { class: "tags" }, items.map(item => el("li", {}, item)));
const filterButton = category =>
    el("button", { class: "chip", type: "button", "data-filter": category, "aria-pressed": "false" }, labelOf(category));

const card = project =>
    el("li", {},
    el("article", { class: "card" },
        el("p", { class: "tag" }, labelOf(project.category)),
        el("h3", {}, el("button", { class: "card__open", type: "button", "data-id": project.id }, project.title)),
        el("p", { class: "muted" }, project.summary),
        tagList(project.stack.slice(0, 3))
    )
    );

function linkButton(label, url, variant = "") {
    const href = safeUrl(url);
    if (!href) return null;
    return el("a", { class: `btn ${variant}`.trim(), href, target: "_blank", rel: "noopener noreferrer" }, label);
}

export function initRender() {
    renderedFilter = undefined;
    const filtersEl = $("#filters");
    if (filtersEl) filtersEl.replaceChildren(...categories().map(filterButton));
}

export function renderTheme(theme) {
    document.documentElement.dataset.theme = theme;
    const toggleBtn = $("#theme-toggle");
    if (toggleBtn) toggleBtn.setAttribute("aria-pressed", String(theme === "dark"));
}

function renderFilters(filter) {
    document.querySelectorAll("[data-filter]").forEach(button =>
    button.setAttribute("aria-pressed", String(button.dataset.filter === filter))
    );
}

function renderGrid(filter) {
    const gridEl = $("#grid");
    if (!gridEl || filter === renderedFilter) return;
    renderedFilter = filter;
    const list = visibleProjects(filter);
    gridEl.replaceChildren(...list.map(card));
    const countEl = $("#count");
    if (countEl) countEl.textContent = `${list.length} ${list.length === 1 ? "proyecto" : "proyectos"}`;
}

function fillModal(project) {
    $("#modal-category").textContent = labelOf(project.category);
    $("#modal-title").textContent = project.title;
    $("#modal-summary").textContent = project.summary;
    $("#modal-problem").textContent = project.problem;
    $("#modal-solution").textContent = project.solution;
    $("#modal-stack").replaceChildren(...project.stack.map(item => el("li", {}, item)));
    $("#modal-links").replaceChildren(
    ...[linkButton("Ver en GitHub", project.github), linkButton("Ver demo", project.demo, "btn--primary")].filter(Boolean)
    );
}

function renderModal(selectedId) {
    const dialog = $("#modal");
    if (!dialog) return;
    const project = projects.find(item => item.id === selectedId);
    document.documentElement.toggleAttribute("data-modal-open", Boolean(project));
    if (project) {
    fillModal(project);
    if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
    dialog.close();
    }
}

export function render({ filter, selectedId, theme }) {
    renderTheme(theme);
    renderFilters(filter);
    renderGrid(filter);
    renderModal(selectedId);
}

function resetCopyFeedback() {
    const button = $("#copy-email");
    if (!button) return;
    delete button.dataset.copied;
    button.textContent = COPY_LABEL;
    const statusEl = $("#copy-status");
    if (statusEl) statusEl.textContent = "";
}

export function showCopyFeedback(succeeded) {
    const button = $("#copy-email");
    if (!button) return;
    button.dataset.copied = String(succeeded);
    button.textContent = succeeded ? "Correo copiado" : "No se pudo copiar";
    const statusEl = $("#copy-status");
    if (statusEl) {
    statusEl.textContent = succeeded
        ? "Correo copiado al portapapeles"
        : "No se pudo copiar. Seleccioná el correo y copialo manualmente.";
    }
    clearTimeout(copyTimer);
    copyTimer = setTimeout(resetCopyFeedback, 2200);
}