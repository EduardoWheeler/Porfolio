const MAX_DPR = 2;
const MAX_SIDE = 1800;
const DURATION = 260;

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const lerp = (a, b, t) => a + (b - a) * t;
const ease = t => 1 - Math.pow(1 - t, 3);
const rectOf = el => { const r = el.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; };

function fit(slot, aspect) {
    const r = rectOf(slot);
    let w = r.w;
    let h = r.h;
    if (aspect > w / h) h = w / aspect; else w = h * aspect;
    return { x: r.x + (r.w - w) / 2, y: r.y + (r.h - h) / 2, w, h };
}

const WGSL = /* wgsl */ `
struct Plane {
    rect: vec4f,
    view: vec2f,
    opacity: f32,
    pad: f32,
};

@group(0) @binding(0) var<uniform> P: Plane;
@group(0) @binding(1) var samp: sampler;
@group(0) @binding(2) var tex: texture_2d<f32>;

struct VOut {
    @builtin(position) pos: vec4f,
    @location(0) uv: vec2f,
};

@vertex
fn vs(@builtin(vertex_index) i: u32) -> VOut {
    var corners = array<vec2f, 6>(
        vec2f(0.0, 0.0), vec2f(1.0, 0.0), vec2f(0.0, 1.0),
        vec2f(0.0, 1.0), vec2f(1.0, 0.0), vec2f(1.0, 1.0)
    );
    let uv = corners[i];
    let px = P.rect.xy + uv * P.rect.zw;
    var o: VOut;
    o.pos = vec4f(px.x / P.view.x * 2.0 - 1.0, 1.0 - px.y / P.view.y * 2.0, 0.0, 1.0);
    o.uv = uv;
    return o;
}

@fragment
fn fs(in: VOut) -> @location(0) vec4f {
    let c = textureSample(tex, samp, in.uv);
    return c * P.opacity;
}
`;

async function createGpuBackend(canvas, { onLost }) {
    const adapter = await navigator.gpu.requestAdapter();
    if (!adapter) throw new Error("Sin adaptador");
    const device = await adapter.requestDevice();
    const context = canvas.getContext("webgpu");
    if (!context) { device.destroy(); throw new Error("Sin contexto"); }

    const format = navigator.gpu.getPreferredCanvasFormat();
    context.configure({ device, format, alphaMode: "premultiplied" });

    const module = device.createShaderModule({ code: WGSL });
    const over = { srcFactor: "one", dstFactor: "one-minus-src-alpha", operation: "add" };
    const pipeline = device.createRenderPipeline({
        layout: "auto",
        vertex: { module, entryPoint: "vs" },
        fragment: { module, entryPoint: "fs", targets: [{ format, blend: { color: over, alpha: over } }] },
        primitive: { topology: "triangle-list" },
    });
    const sampler = device.createSampler({
        magFilter: "linear", minFilter: "linear", mipmapFilter: "linear",
        addressModeU: "clamp-to-edge", addressModeV: "clamp-to-edge",
    });

    const planes = new Map();
    const uniforms = new Float32Array(8);
    let raf = 0;
    let destroyed = false;

    async function uploadMips(bitmap, signal) {
        const levels = Math.floor(Math.log2(Math.max(bitmap.width, bitmap.height))) + 1;
        const texture = device.createTexture({
            size: [bitmap.width, bitmap.height],
            mipLevelCount: levels,
            format: "rgba8unorm",
            usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT,
        });
        let source = bitmap;
        try {
            for (let level = 0; level < levels; level++) {
                const w = Math.max(1, bitmap.width >> level);
                const h = Math.max(1, bitmap.height >> level);
                if (level > 0) {
                    const next = await createImageBitmap(source, { resizeWidth: w, resizeHeight: h, resizeQuality: "high" });
                    if (source !== bitmap) source.close();
                    source = next;
                }
                if (signal.aborted) throw new DOMException("Cancelado", "AbortError");
                device.queue.copyExternalImageToTexture({ source }, { texture, mipLevel: level, premultipliedAlpha: true }, [w, h]);
            }
        } catch (error) {
            texture.destroy();
            throw error;
        } finally {
            if (source !== bitmap) source.close();
        }
        return texture;
    }

    async function loadTexture(url, signal) {
        const response = await fetch(url, { signal });
        if (!response.ok) throw new Error("No se pudo cargar la imagen");
        let bitmap = await createImageBitmap(await response.blob(), { imageOrientation: "from-image" });
        try {
            const limit = Math.min(device.limits.maxTextureDimension2D, MAX_SIDE);
            const longest = Math.max(bitmap.width, bitmap.height);
            if (longest > limit) {
                const k = limit / longest;
                const small = await createImageBitmap(bitmap, {
                    resizeWidth: Math.max(1, Math.round(bitmap.width * k)),
                    resizeHeight: Math.max(1, Math.round(bitmap.height * k)),
                    resizeQuality: "high",
                });
                bitmap.close();
                bitmap = small;
            }
            const aspect = bitmap.width / bitmap.height;
            return { texture: await uploadMips(bitmap, signal), aspect };
        } finally {
            bitmap.close();
        }
    }

    function fitCanvas() {
        const dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
        const w = Math.max(1, Math.round(canvas.clientWidth * dpr));
        const h = Math.max(1, Math.round(canvas.clientHeight * dpr));
        if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    }

    function draw() {
        fitCanvas();
        const visible = [...planes.values()]
            .filter(p => p.ready && p.cur.o > 0.002)
            .sort((a, b) => a.cur.w * a.cur.h - b.cur.w * b.cur.h);

        const encoder = device.createCommandEncoder();
        const pass = encoder.beginRenderPass({
            colorAttachments: [{
                view: context.getCurrentTexture().createView(),
                clearValue: { r: 0, g: 0, b: 0, a: 0 },
                loadOp: "clear",
                storeOp: "store",
            }],
        });
        pass.setPipeline(pipeline);
        for (const p of visible) {
            uniforms.set([
                p.cur.x, p.cur.y, p.cur.w, p.cur.h,
                canvas.clientWidth, canvas.clientHeight,
                p.cur.o, 0,
            ]);
            device.queue.writeBuffer(p.ubo, 0, uniforms);
            pass.setBindGroup(0, p.bind);
            pass.draw(6);
        }
        pass.end();
        device.queue.submit([encoder.finish()]);
    }

    function advance(p, now) {
        const tw = p.tw;
        if (!tw) return false;
        const t = clamp((now - tw.t0) / DURATION, 0, 1);
        const e = ease(t);
        p.cur = {
            x: lerp(tw.from.x, tw.to.x, e),
            y: lerp(tw.from.y, tw.to.y, e),
            w: lerp(tw.from.w, tw.to.w, e),
            h: lerp(tw.from.h, tw.to.h, e),
            o: lerp(tw.from.o, tw.to.o, e),
        };
        if (t < 1) return true;
        p.cur = { ...tw.to };
        p.tw = null;
        return false;
    }

    function frame(now) {
        raf = 0;
        let active = false;
        for (const p of planes.values()) if (advance(p, now)) active = true;
        draw();
        if (active && !destroyed) raf = requestAnimationFrame(frame);
    }

    const kick = () => { if (!raf && !destroyed) raf = requestAnimationFrame(frame); };

    function start(p) {
        const w = p.want;
        if (!w || !p.ready) return;
        const hide = Boolean(w.hide);
        const dx = w.dx ?? 0;
        if (hide && p.cur.o < 0.01 && !p.tw) return;
        const box = w.slot ? fit(w.slot, p.aspect) : { x: p.cur.x + dx, y: p.cur.y, w: p.cur.w, h: p.cur.h };
        const to = { ...box, o: hide ? 0 : 1 };
        if (!hide && p.cur.o < 0.01) p.cur = { ...box, x: box.x + dx, o: 0 };

        const moved = Math.abs(to.x - p.cur.x) + Math.abs(to.y - p.cur.y)
            + Math.abs(to.w - p.cur.w) + Math.abs(to.h - p.cur.h) + Math.abs(to.o - p.cur.o) > 0.5;
        if (!moved || w.instant) { p.cur = to; p.tw = null; kick(); return; }

        p.tw = {
            from: { ...p.cur },
            to,
            t0: performance.now() + (w.delay ?? 0),
        };
        kick();
    }

    device.lost.then(info => { if (!destroyed) { destroyed = true; cancelAnimationFrame(raf); onLost?.(info); } });

    return {
        register(id, url) {
            if (planes.has(id)) return;
            const abort = new AbortController();
            const p = {
                id, url, abort, ready: false, aspect: 1, texture: null, bind: null,
                cur: { x: 0, y: 0, w: 0, h: 0, o: 0 }, tw: null, want: null,
                ubo: device.createBuffer({ size: 32, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }),
            };
            planes.set(id, p);
            loadTexture(url, abort.signal).then(({ texture, aspect }) => {
                if (planes.get(id) !== p) { texture.destroy(); return; }
                p.texture = texture;
                p.aspect = aspect;
                p.bind = device.createBindGroup({
                    layout: pipeline.getBindGroupLayout(0),
                    entries: [
                        { binding: 0, resource: { buffer: p.ubo } },
                        { binding: 1, resource: sampler },
                        { binding: 2, resource: texture.createView() },
                    ],
                });
                p.ready = true;
                start(p);
            }).catch(() => {});
        },
        place(id, slot, opts) {
            const p = planes.get(id);
            if (!p) return;
            p.want = { slot, ...opts };
            start(p);
        },
        remove(id) {
            const p = planes.get(id);
            if (!p) return;
            p.abort.abort();
            p.texture?.destroy();
            p.ubo.destroy();
            planes.delete(id);
            kick();
        },
        sync() {
            for (const p of planes.values()) {
                if (!p.ready || !p.want?.slot || p.want.hide) continue;
                const box = fit(p.want.slot, p.aspect);
                if (p.tw) p.tw.to = { ...box, o: p.tw.to.o };
                else p.cur = { ...box, o: p.cur.o };
            }
            kick();
        },
        destroy() {
            destroyed = true;
            cancelAnimationFrame(raf);
            planes.forEach(p => p.abort.abort());
            device.destroy();
        },
    };
}

function createDomBackend(layer, { reduced }) {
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
        destroy() { items.forEach(item => item.img.remove()); items.clear(); },
    };
}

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