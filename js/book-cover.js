import { bookSymbols } from "../data/book-symbols.js";
import { loadTheme } from "./storage.js";

const systemTheme = () => (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");

export function initBookCover(rootSelector = "#book-canvas", phraseSelector = "#book-phrase") {
    document.documentElement.dataset.theme = loadTheme() ?? systemTheme();
    const root = document.querySelector(rootSelector);
    const phraseEl = document.querySelector(phraseSelector);
    if (!root) return;

    const defaultPhrase = phraseEl ? phraseEl.textContent : "";
    const fragment = document.createDocumentFragment();

    bookSymbols.forEach((item, index) => {
    const link = document.createElement("a");
    link.className = "book-item";
    link.href = item.href;
    link.style.setProperty("--x", item.x);
    link.style.setProperty("--y", item.y);
    link.style.setProperty("--delay", `${index * -1.4}s`);
    link.setAttribute("aria-label", `${item.label}: ${item.phrase}`);

    const img = document.createElement("img");
    img.className = "book-item__drawing";
    img.src = item.drawing;
    img.alt = "";
    img.decoding = "async";
    img.setAttribute("aria-hidden", "true");

    const glyph = document.createElement("span");
    glyph.className = "book-item__glyph";
    glyph.setAttribute("aria-hidden", "true");
    glyph.textContent = item.symbol;

    const label = document.createElement("span");
    label.className = "book-item__label";
    label.textContent = item.label;

    link.append(img, glyph, label);

    const showPhrase = () => {
        if (phraseEl) phraseEl.textContent = item.phrase;
    };

    const resetPhrase = () => {
        if (phraseEl) phraseEl.textContent = defaultPhrase;
    };

    link.addEventListener("pointerenter", showPhrase);
    link.addEventListener("focus", showPhrase);
    link.addEventListener("pointerleave", resetPhrase);
    link.addEventListener("blur", resetPhrase);

    fragment.appendChild(link);
    });

    root.replaceChildren(fragment);
}

initBookCover();