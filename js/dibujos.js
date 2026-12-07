import { drawings } from "../data/drawings.js";
import { createStage } from "./webgpu-viewer.js";

const $ = id => document.getElementById(id);
const els = {
    body: document.body,
    canvas: $("gl"),
    layer: $("fallback"),
    main: $("slot-main"),
    open: $("open"),
    thumbs: $("thumbs"),
    back: $("back-to-covers"),
    prev: $("prev"),
    next: $("next"),
    counter: $("counter"),
    status: $("status"),
};

const wrap = (i, n) => (i + n) % n;
const coverId = i => `c:${i}`;
const photoId = (d, k) => `p:${d}:${k}`;
const shift = () => Math.round(Math.min(window.innerWidth * 0.14, 180));

const state = { level: "covers", drawing: 0, order: [] };
let stage;
let releasing = null;

function updateUI() {
    const covers = state.level === "covers";
    const d = drawings[state.drawing];
    const text = covers
        ? `Portada ${state.drawing + 1} de ${drawings.length}`
        : `${d.title} · foto ${state.order[0] + 1} de ${d.photos.length}`;

    els.body.dataset.level = state.level;
    els.open.hidden = !covers;
    els.back.hidden = covers;
    els.open.setAttribute("aria-label", `Abrir ${d.title}`);
    els.prev.setAttribute("aria-label", covers ? "Portada anterior" : "Foto anterior");
    els.next.setAttribute("aria-label", covers ? "Portada siguiente" : "Foto siguiente");
    els.counter.textContent = text;
    els.status.textContent = covers ? `${text}: ${d.title}` : text;
}

function buildThumbs(count) {
    els.thumbs.replaceChildren(...Array.from({ length: count }, (_, r) => {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "slot slot--thumb";
        button.dataset.rank = String(r + 1);
        return button;
    }));
}

function labelThumbs() {
    const n = state.order.length;
    [...els.thumbs.children].forEach((button, r) =>
        button.setAttribute("aria-label", `Ver foto ${state.order[r + 1] + 1} de ${n}`));
}

function flushRelease() {
    if (!releasing) return;
    clearTimeout(releasing.timer);
    drawings[releasing.drawing].photos.forEach((_, k) => stage.remove(photoId(releasing.drawing, k)));
    releasing = null;
}

function scheduleRelease(drawing) {
    flushRelease();
    releasing = { drawing, timer: setTimeout(flushRelease, 800) };
}

function keepPhotos(drawing) {
    if (releasing?.drawing === drawing) { clearTimeout(releasing.timer); releasing = null; }
    else flushRelease();
}

function stepCover(delta) {
    const from = state.drawing;
    state.drawing = wrap(from + delta, drawings.length);
    stage.place(coverId(from), null, { hide: true, dx: -delta * shift() });
    stage.place(coverId(state.drawing), els.main, { dx: delta * shift() });
    updateUI();
}

function openDrawing() {
    if (state.level !== "covers") return;
    const d = state.drawing;
    const photos = drawings[d].photos;
    keepPhotos(d);
    photos.forEach((url, k) => stage.register(photoId(d, k), url));
    state.level = "photos";
    state.order = photos.map((_, k) => k);
    buildThumbs(photos.length - 1);
    labelThumbs();
    updateUI();

    stage.place(coverId(d), null, { hide: true, instant: true });
    state.order.forEach((k, r) => {
        const slot = r === 0 ? els.main : els.thumbs.children[r - 1];
        stage.place(photoId(d, k), slot, { instant: true });
    });
    els.back.focus({ preventScroll: true });
}

function closeDrawing() {
    if (state.level !== "photos") return;
    const d = state.drawing;
    const order = state.order;
    state.level = "covers";
    updateUI();

    order.forEach(k => stage.place(photoId(d, k), null, { hide: true, instant: true }));
    stage.place(coverId(d), els.main, { instant: true });
    scheduleRelease(d);
    els.open.focus({ preventScroll: true });
}

function selectRank(r) {
    const order = state.order;
    if (state.level !== "photos" || r < 1 || r >= order.length) return;
    const d = state.drawing;
    const outgoing = order[0];
    const incoming = order[r];
    [order[0], order[r]] = [incoming, outgoing];
    stage.place(photoId(d, incoming), els.main);
    stage.place(photoId(d, outgoing), els.thumbs.children[r - 1]);
    labelThumbs();
    updateUI();
}

function stepPhoto(delta) {
    const n = state.order.length;
    if (n < 2) return;
    const d = state.drawing;
    const nextIdx = wrap(state.order[0] + delta, n);
    const r = state.order.indexOf(nextIdx);
    const outgoing = state.order[0];
    [state.order[0], state.order[r]] = [nextIdx, outgoing];

    stage.place(photoId(d, outgoing), els.thumbs.children[r - 1], { dx: -delta * shift() });
    stage.place(photoId(d, nextIdx), els.main, { dx: delta * shift() });
    labelThumbs();
    updateUI();
}

const step = delta => (state.level === "covers" ? stepCover(delta) : stepPhoto(delta));

function bindEvents() {
    els.prev.addEventListener("click", () => step(-1));
    els.next.addEventListener("click", () => step(1));
    els.back.addEventListener("click", closeDrawing);
    els.thumbs.addEventListener("click", event => {
        const button = event.target.closest("[data-rank]");
        if (button) selectRank(Number(button.dataset.rank));
    });
    document.addEventListener("keydown", event => {
        if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
        if (event.key === "ArrowRight") step(1);
        else if (event.key === "ArrowLeft") step(-1);
        else if (event.key === "Escape" && state.level === "photos") closeDrawing();
        else return;
        event.preventDefault();
    });

    let start = null;
    let swiped = false;
    document.addEventListener("pointerdown", event => {
        if (event.target.closest(".gallery__controls, .back-link")) return;
        if (event.pointerType === "mouse" && event.button !== 0) return;
        start = { x: event.clientX, y: event.clientY };
        swiped = false;
    });
    document.addEventListener("pointerup", event => {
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
    document.addEventListener("pointercancel", () => { start = null; });
    els.open.addEventListener("click", () => { if (!swiped) openDrawing(); });
    window.addEventListener("pagehide", () => stage?.destroy());
}

async function init() {
    stage = await createStage({ canvas: els.canvas, layer: els.layer });
    drawings.forEach((d, i) => stage.register(coverId(i), d.cover));
    bindEvents();
    updateUI();
    stage.place(coverId(0), els.main, { dx: shift() });
}

init();