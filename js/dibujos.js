import { drawings } from "../data/drawings.js";
import { createViewer } from "./webgpu-viewer.js";

const $ = id => document.getElementById(id);
const els = {
    viewer: $("viewer"),
    frame: $("frame"),
    stage: $("stage"),
    open: $("open"),
    back: $("back-to-covers"),
    prev: $("prev"),
    next: $("next"),
    counter: $("counter"),
    status: $("status"),
};

const state = { level: "covers", drawing: 0, photo: 0 };
const wrap = (index, total) => (index + total) % total;
const warmed = new Set();
let viewer;
let renderId = 0;

/* ---------- Datos del nivel actual ---------- */

const list = () => (state.level === "covers" ? drawings.map(d => d.cover) : drawings[state.drawing].photos);
const position = () => (state.level === "covers" ? state.drawing : state.photo);

function current() {
    const d = drawings[state.drawing];
    if (state.level === "covers") {
        return {
            url: d.cover,
            alt: `Portada de ${d.title}`,
            counter: `Portada ${state.drawing + 1} de ${drawings.length}`,
        };
    }
    const total = d.photos.length;
    return {
        url: d.photos[state.photo],
        alt: `${d.title}, foto ${state.photo + 1} de ${total}`,
        counter: `${d.title} · foto ${state.photo + 1} de ${total}`,
    };
}

/* ---------- UI ---------- */

function updateUI({ counter }) {
    const covers = state.level === "covers";
    const title = drawings[state.drawing].title;
    els.viewer.dataset.level = state.level;
    els.open.hidden = !covers;
    els.back.hidden = covers;
    els.open.setAttribute("aria-label", `Abrir ${title}`);
    els.open.title = `Abrir ${title}`;
    els.prev.setAttribute("aria-label", covers ? "Portada anterior" : "Foto anterior");
    els.next.setAttribute("aria-label", covers ? "Portada siguiente" : "Foto siguiente");
    els.counter.textContent = counter;
}

function warm(url) {
    if (warmed.has(url)) return;
    warmed.add(url);
    const image = new Image();
    image.decoding = "async";
    image.src = url;
}

function warmNeighbors() {
    const urls = list();
    [1, -1].forEach(delta => warm(urls[wrap(position() + delta, urls.length)]));
}

async function render({ direction = 1, instant = false } = {}) {
    const slide = current();
    const id = ++renderId;
    updateUI(slide);
    try {
        await viewer.show(slide.url, { direction, instant, alt: slide.alt });
        if (id !== renderId) return;
        els.stage.removeAttribute("data-error");
        els.status.textContent = slide.alt;
        warmNeighbors();
    } catch {
        if (id !== renderId) return;
        els.stage.setAttribute("data-error", "");
        els.status.textContent = "No se pudo cargar la imagen.";
    }
}

/* ---------- Navegación ---------- */

function step(delta) {
    const total = list().length;
    if (state.level === "covers") state.drawing = wrap(state.drawing + delta, total);
    else state.photo = wrap(state.photo + delta, total);
    render({ direction: delta });
}

function openDrawing() {
    state.level = "photos";
    state.photo = 0;
    render({ direction: 1 });
    els.back.focus();
}

function closeDrawing() {
    state.level = "covers";
    render({ direction: -1 });
    els.open.focus();
}

/* ---------- Eventos ---------- */

function bindEvents() {
    els.prev.addEventListener("click", () => step(-1));
    els.next.addEventListener("click", () => step(1));
    els.back.addEventListener("click", closeDrawing);

    document.addEventListener("keydown", event => {
        if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
        if (event.key === "ArrowRight") step(1);
        else if (event.key === "ArrowLeft") step(-1);
        else if (event.key === "Escape" && state.level === "photos") closeDrawing();
        else return;
        event.preventDefault();
    });

    // Swipe horizontal (táctil y mouse); el click posterior a un swipe no abre la carpeta
    let start = null;
    let swiped = false;
    els.frame.addEventListener("pointerdown", event => {
        if (event.pointerType === "mouse" && event.button !== 0) return;
        start = { x: event.clientX, y: event.clientY };
        swiped = false;
    });
    els.frame.addEventListener("pointerup", event => {
        if (!start) return;
        const dx = event.clientX - start.x;
        const dy = event.clientY - start.y;
        start = null;
        if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.5) {
            swiped = true;
            setTimeout(() => { swiped = false; }, 60);
            step(dx < 0 ? 1 : -1);
        }
    });
    els.frame.addEventListener("pointercancel", () => { start = null; });

    els.open.addEventListener("click", () => { if (!swiped) openDrawing(); });
    window.addEventListener("pagehide", () => viewer?.destroy());
}

async function init() {
    viewer = await createViewer(els.stage, { fit: els.stage.dataset.fit ?? "contain" });
    bindEvents();
    render({ instant: true });
}

init();