import { rectOf } from "./viewer-geometry.js";

export function createDomBackend(layer, { reduced }) {
    const items = new Map();

    function box(item, r, o, animate, delay = 0) {
        const s = item.img.style;
        s.transition = animate ? "" : "none";
        s.transitionDelay = animate ? `${delay}ms` : "0ms";
        s.width = `${r.w}px`;
        s.height = `${r.h}px`;
        s.translate = `${r.x}px ${r.y}px`;
        s.opacity = String(o);
        item.rect = r;
        item.o = o;
    }

    function apply(item) {
        const w = item.want;
        if (!w || !item.loaded) return;
        const animate = !reduced && !w.instant;
        const hide = Boolean(w.hide);
        const dx = w.dx ?? 0;
        if (hide && item.o < 0.01) return;
        const target = w.slot ? rectOf(w.slot) : { ...item.rect, x: item.rect.x + dx };
        if (!hide && item.o < 0.01) {
            box(item, { ...target, x: target.x + dx }, 0, false);
            void item.img.offsetWidth;
        }
        box(item, target, hide ? 0 : 1, animate, w.delay ?? 0);
    }

    return {
        register(id, url) {
            if (items.has(id)) return;
            const img = new Image();
            img.alt = "";
            img.decoding = "async";
            img.draggable = false;
            img.src = url;
            layer.append(img);
            const item = { img, want: null, loaded: false, rect: { x: 0, y: 0, w: 0, h: 0 }, o: 0 };
            items.set(id, item);
            img.decode().then(() => { item.loaded = true; apply(item); }).catch(() => {});
        },
        place(id, slot, opts) {
            const item = items.get(id);
            if (!item) return;
            item.want = { slot, ...opts };
            apply(item);
        },
        remove(id) {
            items.get(id)?.img.remove();
            items.delete(id);
        },
        sync() {
            items.forEach(item => {
                if (!item.loaded || !item.want?.slot || item.want.hide) return;
                box(item, rectOf(item.want.slot), item.o, false);
            });
        },
        destroy() {
            items.forEach(item => item.img.remove());
            items.clear();
        },
    };
}