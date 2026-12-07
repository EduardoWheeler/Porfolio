/* Visor con transición WebGPU y fallback automático a <img>.
 *
 *   const viewer = await createViewer(stage, { fit: "contain", duration: 1100 });
 *   await viewer.show(url, { direction: 1, instant: false, alt: "..." });
 *
 * `stage` debe contener un <canvas> y un <img>. Sin dependencias externas.
 */

const MAX_DPR = 2;
const MAX_TEXTURE_SIDE = 2048;
const MIN_TEXTURE_SIDE = 1280;
const FALLBACK_FADE_MS = 280;

/* ---------- Shader ---------- */

const WGSL = /* wgsl */ `
struct Params {
    canvas: vec2f,
    fromSize: vec2f,
    toSize: vec2f,
    progress: f32,
    cover: f32,
    direction: f32,
    seed: f32,
};

@group(0) @binding(0) var<uniform> P: Params;
@group(0) @binding(1) var samp: sampler;
@group(0) @binding(2) var texFrom: texture_2d<f32>;
@group(0) @binding(3) var texTo: texture_2d<f32>;

struct VOut {
    @builtin(position) pos: vec4f,
    @location(0) uv: vec2f,
};

@vertex
fn vs(@builtin(vertex_index) i: u32) -> VOut {
    var p = array<vec2f, 3>(vec2f(-1.0, -1.0), vec2f(3.0, -1.0), vec2f(-1.0, 3.0));
    var o: VOut;
    o.pos = vec4f(p[i], 0.0, 1.0);
    o.uv = vec2f((p[i].x + 1.0) * 0.5, (1.0 - p[i].y) * 0.5);
    return o;
}

fn hash(p: vec2f) -> f32 {
    var q = fract(p * vec2f(123.34, 456.21));
    q += dot(q, q + 45.32);
    return fract(q.x * q.y);
}

fn vnoise(p: vec2f) -> f32 {
    let i = floor(p);
    let f = fract(p);
    let u = f * f * (3.0 - 2.0 * f);
    let a = hash(i);
    let b = hash(i + vec2f(1.0, 0.0));
    let c = hash(i + vec2f(0.0, 1.0));
    let d = hash(i + vec2f(1.0, 1.0));
    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

// Ruido fractal normalizado a 0..1
fn fbm(p: vec2f) -> f32 {
    var v = 0.0;
    var amp = 0.5;
    var q = p;
    for (var k = 0; k < 4; k++) {
        v += amp * vnoise(q);
        q = q * 2.03 + vec2f(17.1, 9.2);
        amp *= 0.5;
    }
    return v / 0.9375;
}

// Convierte la coordenada del canvas en coordenada de la imagen (contain o cover)
fn fitUV(uv: vec2f, canvas: vec2f, img: vec2f, cover: bool) -> vec2f {
    let ca = canvas.x / canvas.y;
    let ia = img.x / img.y;
    let wider = ca > ia;
    let scaleX = wider == (!cover);
    var r = uv;
    if (scaleX) {
        r.x = (uv.x - 0.5) * (ca / ia) + 0.5;
    } else {
        r.y = (uv.y - 0.5) * (ia / ca) + 0.5;
    }
    return r;
}

// Devuelve el color premultiplicado; fuera de la imagen es transparente
fn sampleFit(tex: texture_2d<f32>, uv: vec2f, size: vec2f) -> vec4f {
    let iuv = fitUV(uv, P.canvas, size, P.cover > 0.5);
    let inside = select(0.0, 1.0, all(iuv >= vec2f(0.0)) && all(iuv <= vec2f(1.0)));
    let c = textureSampleLevel(tex, samp, clamp(iuv, vec2f(0.0), vec2f(1.0)), 0.0);
    return vec4f(c.rgb * c.a * inside, c.a * inside);
}

@fragment
fn fs(in: VOut) -> @location(0) vec4f {
    let uv = in.uv;
    let dir = P.direction;
    let s = vec2f(P.seed, P.seed * 0.37);

    // Frente de la transición: mezcla de ruido orgánico y barrido horizontal
    let noise = fbm(uv * 2.5 + s);
    let sweep = select(uv.x, 1.0 - uv.x, dir > 0.0);
    let front = mix(noise, sweep, 0.55);

    // Progreso local por píxel (unos píxeles cambian antes que otros)
    let spread = 0.7;
    let lp = clamp(P.progress * (1.0 + spread) - front * spread, 0.0, 1.0);
    let k = lp * lp * (3.0 - 2.0 * lp);

    // Desplazamiento: empuje lateral + deformación por ruido
    let flow = vec2f(
        fbm(uv * 3.0 + s + vec2f(3.1, 0.0)),
        fbm(uv * 3.0 + s + vec2f(0.0, 7.7))
    ) - 0.5;
    let push = vec2f(dir * 0.18, 0.0) + flow * 0.35;

    let a = sampleFit(texFrom, uv + push * k, P.fromSize);
    let b = sampleFit(texTo, uv - push * (1.0 - k), P.toSize);
    return mix(a, b, smoothstep(0.25, 0.75, lp));
}
`;

/* ---------- Utilidades ---------- */

const abortError = () => new DOMException("Cancelado", "AbortError");
const assertActive = signal => { if (signal?.aborted) throw abortError(); };
const easeInOut = t => 0.5 - 0.5 * Math.cos(Math.PI * t);
const prefersReducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const canUseWebGPU = () => window.isSecureContext && "gpu" in navigator;

function wait(ms, signal) {
    return new Promise((resolve, reject) => {
        const id = setTimeout(resolve, ms);
        signal?.addEventListener("abort", () => { clearTimeout(id); reject(abortError()); }, { once: true });
    });
}

/* ---------- Renderer WebGPU ---------- */

async function createGPURenderer(canvas, { cover, duration, onLost }) {
    const adapter = await navigator.gpu.requestAdapter();
    if (!adapter) throw new Error("Sin adaptador WebGPU");
    const device = await adapter.requestDevice();

    const context = canvas.getContext("webgpu");
    if (!context) { device.destroy(); throw new Error("Sin contexto WebGPU"); }
    const format = navigator.gpu.getPreferredCanvasFormat();
    context.configure({ device, format, alphaMode: "premultiplied" });

    const module = device.createShaderModule({ code: WGSL });
    const pipeline = device.createRenderPipeline({
        layout: "auto",
        vertex: { module, entryPoint: "vs" },
        fragment: { module, entryPoint: "fs", targets: [{ format }] },
        primitive: { topology: "triangle-list" },
    });
    const sampler = device.createSampler({
        magFilter: "linear", minFilter: "linear",
        addressModeU: "clamp-to-edge", addressModeV: "clamp-to-edge",
    });
    const uniformBuffer = device.createBuffer({ size: 48, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    const uniforms = new Float32Array(12);

    const makeTexture = (width, height) => ({
        width,
        height,
        texture: device.createTexture({
            size: [width, height],
            format: "rgba8unorm",
            usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT,
        }),
    });

    const blank = makeTexture(1, 1); // transparente: origen de la primera transición
    let pair = { from: blank, to: blank };
    let bindGroup;
    let busy = Promise.resolve();
    let running = false;
    let destroyed = false;
    let direction = 1;
    let seed = 0;

    function bind() {
        bindGroup = device.createBindGroup({
            layout: pipeline.getBindGroupLayout(0),
            entries: [
                { binding: 0, resource: { buffer: uniformBuffer } },
                { binding: 1, resource: sampler },
                { binding: 2, resource: pair.from.texture.createView() },
                { binding: 3, resource: pair.to.texture.createView() },
            ],
        });
    }

    function draw(progress) {
        uniforms.set([
            canvas.width, canvas.height,
            pair.from.width, pair.from.height,
            pair.to.width, pair.to.height,
            progress, cover ? 1 : 0, direction, seed,
        ]);
        device.queue.writeBuffer(uniformBuffer, 0, uniforms);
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
        pass.setBindGroup(0, bindGroup);
        pass.draw(3);
        pass.end();
        device.queue.submit([encoder.finish()]);
    }

    function fitCanvas() {
        const dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
        const w = Math.max(1, Math.round(canvas.clientWidth * dpr));
        const h = Math.max(1, Math.round(canvas.clientHeight * dpr));
        if (canvas.width === w && canvas.height === h) return false;
        canvas.width = w;
        canvas.height = h;
        return true;
    }

    const observer = new ResizeObserver(() => {
        if (destroyed) return;
        if (fitCanvas() && !running) draw(1);
    });
    observer.observe(canvas);
    fitCanvas();
    bind();

    async function loadTexture(url, signal) {
        const response = await fetch(url, { signal });
        if (!response.ok) throw new Error(`No se pudo cargar ${url}`);
        const blob = await response.blob();
        assertActive(signal);

        let bitmap = await createImageBitmap(blob, { imageOrientation: "from-image" });
        try {
            assertActive(signal);
            // Tamaño de textura acorde al canvas: nítido sin gastar memoria de más
            fitCanvas();
            const limit = Math.min(device.limits.maxTextureDimension2D, MAX_TEXTURE_SIDE);
            const wanted = Math.max(MIN_TEXTURE_SIDE, Math.ceil(Math.max(canvas.width, canvas.height) * 1.5));
            const longest = Math.max(bitmap.width, bitmap.height);
            const target = Math.min(limit, wanted);
            if (longest > target) {
                const scale = target / longest;
                const scaled = await createImageBitmap(bitmap, {
                    resizeWidth: Math.max(1, Math.round(bitmap.width * scale)),
                    resizeHeight: Math.max(1, Math.round(bitmap.height * scale)),
                    resizeQuality: "high",
                });
                bitmap.close();
                bitmap = scaled;
            }
            assertActive(signal);
            const entry = makeTexture(bitmap.width, bitmap.height);
            device.queue.copyExternalImageToTexture({ source: bitmap }, { texture: entry.texture }, [bitmap.width, bitmap.height]);
            return entry;
        } finally {
            bitmap.close();
        }
    }

    const release = entry => { if (entry !== blank) entry.texture.destroy(); };

    function present(incoming) {
        const outgoing = pair.to;
        pair = { from: incoming, to: incoming };
        bind();
        draw(1);
        release(outgoing);
        return Promise.resolve();
    }

    function transition(incoming, dir) {
        return new Promise(resolve => {
            const outgoing = pair.to;
            pair = { from: outgoing, to: incoming };
            bind();
            direction = dir >= 0 ? 1 : -1;
            seed = Math.random() * 40;
            running = true;
            let start;
            const frame = now => {
                if (destroyed) { resolve(); return; }
                start ??= now;
                const t = Math.min(1, (now - start) / duration);
                draw(easeInOut(t));
                if (t < 1) { requestAnimationFrame(frame); return; }
                pair = { from: incoming, to: incoming };
                bind();
                running = false;
                draw(1);
                release(outgoing);
                resolve();
            };
            requestAnimationFrame(frame);
        });
    }

    device.lost.then(info => {
        if (destroyed) return;
        destroyed = true;
        observer.disconnect();
        onLost?.(info);
    });

    return {
        // Si llegan pedidos seguidos: se cancelan los anteriores y se espera a que
        // termine la transición en curso, para que nunca haya saltos visuales.
        async show(url, { signal, direction: dir = 1, instant = false }) {
            const incoming = await loadTexture(url, signal);
            try {
                assertActive(signal);
                await busy;
                assertActive(signal);
                if (destroyed) throw abortError();
            } catch (error) {
                release(incoming);
                throw error;
            }
            busy = instant ? present(incoming) : transition(incoming, dir);
            await busy;
        },
        destroy() {
            destroyed = true;
            observer.disconnect();
            device.destroy();
        },
    };
}

/* ---------- Fallback <img> ---------- */

function createImageRenderer(img, { fit, reducedMotion }) {
    img.style.objectFit = fit;

    async function preload(url, signal) {
        const probe = new Image();
        probe.src = url;
        try {
            await probe.decode();
        } catch {
            throw new Error(`No se pudo cargar ${url}`);
        }
        assertActive(signal);
    }

    return {
        async show(url, { signal, alt = "", instant = false }) {
            await preload(url, signal);
            const apply = () => { img.src = url; img.alt = alt; img.classList.remove("is-swapping"); };
            if (instant || reducedMotion || !img.hasAttribute("src")) { apply(); return; }
            img.classList.add("is-swapping");
            await wait(FALLBACK_FADE_MS, signal);
            apply();
        },
        destroy() {},
    };
}

/* ---------- API pública ---------- */

export async function createViewer(stage, { fit = "contain", duration = 1100 } = {}) {
    const canvas = stage.querySelector("canvas");
    const img = stage.querySelector("img");
    const reducedMotion = prefersReducedMotion();

    let renderer = null;
    let mode = "img";
    let controller = null;
    let last = null;

    const setMode = next => {
        mode = next;
        canvas.hidden = next !== "webgpu";
        img.hidden = next === "webgpu";
    };

    const useImageFallback = () => {
        renderer = createImageRenderer(img, { fit, reducedMotion });
        setMode("img");
    };

    if (!reducedMotion && canUseWebGPU()) {
        canvas.hidden = false; // debe estar visible para medirse
        try {
            renderer = await createGPURenderer(canvas, {
                cover: fit === "cover",
                duration,
                onLost: () => {
                    controller?.abort();
                    useImageFallback();
                    if (last) renderer.show(last.url, { alt: last.alt, instant: true }).catch(() => {});
                },
            });
            setMode("webgpu");
        } catch {
            renderer = null;
        }
    }
    if (!renderer) useImageFallback();

    return {
        get mode() { return mode; },

        async show(url, { direction = 1, instant = false, alt = "" } = {}) {
            controller?.abort();
            const own = (controller = new AbortController());
            last = { url, alt };
            canvas.setAttribute("aria-label", alt);
            try {
                await renderer.show(url, { signal: own.signal, direction, instant, alt });
            } catch (error) {
                if (error.name !== "AbortError") throw error;
            }
        },

        destroy() {
            controller?.abort();
            renderer.destroy();
        },
    };
}