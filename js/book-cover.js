import { coverSections } from "../data/cover-gallery.js";
import { loadTheme } from "./storage.js";

const systemTheme = () => (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");


const COLS = [20, 50, 80];
const ROWS = [18, 50, 82];
const slotFor = index => {
    const odd = index % 2;
    return {
        x: `${COLS[index % 3] + (odd ? 3 : -3)}%`,
        y: `${ROWS[Math.floor(index / 3) % 3] + (odd ? -3 : 3)}%`,
    };
};

function initGallery() {
    const gallery = document.getElementById("cover-gallery");
    const title = document.getElementById("cover-gallery-title");
    const link = document.getElementById("cover-gallery-link");
    const grid = document.getElementById("cover-gallery-grid");
    const closeBtn = document.getElementById("cover-gallery-close");
    const cover = document.querySelector(".book-cover");
    if (!gallery || !title || !link || !grid || !closeBtn || !cover) return null;

    let trigger = null;
    let busy = false;
    gallery.tabIndex = -1;

    const render = section => {
        title.textContent = section.label;
        link.href = section.href;
        grid.replaceChildren(...section.photos.map(({ src, alt }) => {
            const img = document.createElement("img");
            img.className = "cover-gallery__photo";
            img.src = src;
            img.alt = alt;
            img.loading = "lazy";
            img.decoding = "async";
            return img;
        }));
    };

    const open = async (section, opener) => {
        if (busy) return;
        busy = true;
        trigger = opener;
        try {
            const nextPhoto = section.photos[0]?.src ?? section.cover;
            if (!reducedMotion.matches && typeof window.__playWebGpuCoverTransition === "function") {
                try {
                    await window.__playWebGpuCoverTransition(section.cover, nextPhoto);
                } catch (error) {
                    console.warn("Transición WebGPU no disponible:", error);
                }
            }
            render(section);
            gallery.hidden = false;
            cover.inert = true;
            gallery.focus({ preventScroll: true });
            gallery.scrollIntoView({ behavior: reducedMotion.matches ? "auto" : "smooth", block: "start" });
        } finally {
            busy = false;
        }
    };

    const close = () => {
        if (gallery.hidden) return;
        gallery.hidden = true;
        cover.inert = false;
        grid.replaceChildren();
        trigger?.focus({ preventScroll: true });
        trigger = null;
    };

    closeBtn.addEventListener("click", close);
    document.addEventListener("keydown", event => {
        if (event.key === "Escape") close();
    });

    return { open };
}

export function initBookCover(rootSelector = "#book-canvas", phraseSelector = "#book-phrase") {
    document.documentElement.dataset.theme = loadTheme() ?? systemTheme();
    const root = document.querySelector(rootSelector);
    const phraseEl = document.querySelector(phraseSelector);
    if (!root) return;

    const defaultPhrase = phraseEl ? phraseEl.textContent : "";
    const gallery = initGallery();
    const fragment = document.createDocumentFragment();

    coverSections.forEach((section, index) => {
        const { x, y } = slotFor(index);
        const card = document.createElement("a");
        card.className = "book-cover-card";
        card.href = section.href;
        card.style.setProperty("--x", x);
        card.style.setProperty("--y", y);
        card.style.setProperty("--delay", `${index * -1.4}s`);
        card.setAttribute("aria-label", `${section.label}: ${section.phrase}`);

        const img = document.createElement("img");
        img.className = "book-cover-card__img";
        img.src = section.cover;
        img.alt = "";
        img.decoding = "async";
        img.setAttribute("aria-hidden", "true");

        const label = document.createElement("span");
        label.className = "book-cover-card__label";
        label.textContent = section.label;

        card.append(img, label);

        const showPhrase = () => {
            if (phraseEl) phraseEl.textContent = section.phrase;
        };

        const resetPhrase = () => {
            if (phraseEl) phraseEl.textContent = defaultPhrase;
        };

        card.addEventListener("pointerenter", showPhrase);
        card.addEventListener("focus", showPhrase);
        card.addEventListener("pointerleave", resetPhrase);
        card.addEventListener("blur", resetPhrase);

        if (gallery) {
            card.addEventListener("click", event => {
                if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
                event.preventDefault();
                gallery.open(section, card);
            });
        }

        fragment.appendChild(card);
    });
    root.replaceChildren(fragment);
}

initBookCover();