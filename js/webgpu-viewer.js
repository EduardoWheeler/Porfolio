import { createGpuBackend } from "./gpu-backend.js";
import { createDomBackend } from "./dom-backend.js";

export async function createStage({ canvas, layer }) {
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const registry = new Map();
    let backend = null;
    let mode = "dom";
    let destroyed = false;
    let resizeFrame = 0;

    const useDom = () => {
        backend = createDomBackend(layer, { reduced });
        mode = "dom";
        canvas.hidden = true;
        layer.hidden = false;
    };

    const replay = () => {
        registry.forEach(({ url, want }, id) => {
            backend.register(id, url);
            if (want && !want.opts.hide) backend.place(id, want.slot, { ...want.opts, instant: true });
        });
    };

    if (!reduced && window.isSecureContext && "gpu" in navigator) {
        try {
            backend = await createGpuBackend(canvas, {
                onLost: () => { if (!destroyed) { useDom(); replay(); } },
            });
            mode = "webgpu";
            canvas.hidden = false;
            layer.hidden = true;
        } catch {
            backend = null;
        }
    }
    if (!backend) useDom();

    const onResize = () => {
        cancelAnimationFrame(resizeFrame);
        resizeFrame = requestAnimationFrame(() => backend.sync());
    };
    window.addEventListener("resize", onResize);
    window.visualViewport?.addEventListener("resize", onResize);

    return {
        get mode() { return mode; },
        register(id, url) {
            if (registry.has(id)) return;
            registry.set(id, { url, want: null });
            backend.register(id, url);
        },
        place(id, slot, opts = {}) {
            const entry = registry.get(id);
            if (!entry) return;
            entry.want = { slot, opts };
            backend.place(id, slot, opts);
        },
        remove(id) {
            registry.delete(id);
            backend.remove(id);
        },
        destroy() {
            destroyed = true;
            window.removeEventListener("resize", onResize);
            window.visualViewport?.removeEventListener("resize", onResize);
            cancelAnimationFrame(resizeFrame);
            backend.destroy();
        },
    };
}