const CANVAS_ID = "wg-transition";
const DURATION_MS = 900;
const LOAD_TIMEOUT_MS = 2500;
const MAX_TEXTURE_SIDE = 2048;
const MAX_DPR = 2;

const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");

const SHADER = /* wgsl */ `
struct Params {
    progress : f32,
    time : f32,
    resolution : vec2f,
    fromSize : vec2f,
    toSize : vec2f,
}

struct VSOut {
    @builtin(position) pos : vec4f,
    @location(0) uv : vec2f,
}

@group(0) @binding(0) var<uniform> params : Params;
@group(0) @binding(1) var samp : sampler;
@group(0) @binding(2) var texFrom : texture_2d<f32>;
@group(0) @binding(3) var texTo : texture_2d<f32>;

@vertex
fn vs(@builtin(vertex_index) index : u32) -> VSOut {
    var corners = array<vec2f, 3>(vec2f(-1.0, -1.0), vec2f(3.0, -1.0), vec2f(-1.0, 3.0));
    let xy = corners[index];
    var o : VSOut;
    o.pos = vec4f(xy, 0.0, 1.0);
    o.uv = vec2f(xy.x * 0.5 + 0.5, 0.5 - xy.y * 0.5);
    return o;
}

// Encuadre tipo object-fit: cover: recorta el exceso en lugar de deformar.
fn coverUV(uv : vec2f, imageSize : vec2f, viewSize : vec2f) -> vec2f {
    let imageAspect = imageSize.x / imageSize.y;
    let viewAspect = viewSize.x / viewSize.y;
    var fit = vec2f(1.0, 1.0);
    if (viewAspect > imageAspect) {
        fit.y = imageAspect / viewAspect;
    } else {
        fit.x = viewAspect / imageAspect;
    }
    return (uv - 0.5) * fit + 0.5;
}

fn hash21(p : vec2f) -> f32 {
    var q = fract(p * vec2f(123.34, 456.21));
    q += dot(q, q + 45.32);
    return fract(q.x * q.y);
}

fn vnoise(p : vec2f) -> f32 {
    let i = floor(p);
    let f = fract(p);
    let u = f * f * (3.0 - 2.0 * f);
    let a = hash21(i);
    let b = hash21(i + vec2f(1.0, 0.0));
    let c = hash21(i + vec2f(0.0, 1.0));
    let d = hash21(i + vec2f(1.0, 1.0));
    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

@fragment
fn fs(v : VSOut) -> @location(0) vec4f {
    let p = params.progress;
    let aspect = params.resolution.x / params.resolution.y;
    let n = vnoise(vec2f(v.uv.x * aspect, v.uv.y) * 3.0 + params.time * 0.15);
    let front = clamp(v.uv.x * 0.75 + n * 0.25, 0.0, 1.0);
    let soft = 0.18;
    let reveal = 1.0 - smoothstep(p * (1.0 + soft) - soft, p * (1.0 + soft), front);
    let warp = vec2f(n - 0.5, 0.5 - n) * (sin(p * 3.14159265) * 0.05);
    let colorA = textureSample(texFrom, samp, coverUV(v.uv + warp * p, params.fromSize, params.resolution));
    let colorB = textureSample(texTo, samp, coverUV(v.uv - warp * (1.0 - p), params.toSize, params.resolution));
    let glow = reveal * (1.0 - reveal) * 0.24;
    return vec4f(mix(colorA.rgb, colorB.rgb, reveal) + glow, 1.0);
}
`;

const easeInOutCubic = t => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

let gpuPromise = null;
let activeRun = null;

async function initGpu() {
    if (!window.isSecureContext || !navigator.gpu) return null;
    const canvas = document.getElementById(CANVAS_ID);
    if (!canvas) return null;
    if (getComputedStyle(canvas).position !== "fixed") {
        console.warn("WebGPU: falta styles/webgpu-transition.css; se omite la transición.");
        return null;
    }
    const context = canvas.getContext("webgpu");
    const adapter = context && (await navigator.gpu.requestAdapter());
    if (!adapter) return null;

    const device = await adapter.requestDevice();
    try {
        const format = navigator.gpu.getPreferredCanvasFormat();
        context.configure({ device, format, alphaMode: "opaque" });
        const shaderModule = device.createShaderModule({ code: SHADER });
        const pipeline = await device.createRenderPipelineAsync({
            layout: "auto",
            vertex: { module: shaderModule, entryPoint: "vs" },
            fragment: { module: shaderModule, entryPoint: "fs", targets: [{ format }] },
            primitive: { topology: "triangle-list" },
        });
        const sampler = device.createSampler({
            magFilter: "linear",
            minFilter: "linear",
            addressModeU: "clamp-to-edge",
            addressModeV: "clamp-to-edge",
        });
        device.addEventListener("uncapturederror", event => console.warn("WebGPU:", event.error.message));
        device.lost.then(info => {
            gpuPromise = null;
            if (info.reason !== "destroyed") console.warn("WebGPU: dispositivo perdido:", info.message);
        });
        return {
            canvas, context, device, pipeline, sampler,
            maxSide: Math.min(MAX_TEXTURE_SIDE, device.limits.maxTextureDimension2D),
        };
    } catch (error) {
        device.destroy();
        throw error;
    }
}

function getGpu() {
    gpuPromise ??= initGpu().catch(error => {
        console.warn("WebGPU no disponible:", error);
        return null;
    });
    return gpuPromise;
}

async function loadBitmap(src, signal, maxSide) {
    const response = await fetch(src, { signal });
    if (!response.ok) throw new Error(`HTTP ${response.status}: ${src}`);
    const bitmap = await createImageBitmap(await response.blob());
    const longest = Math.max(bitmap.width, bitmap.height);
    if (longest <= maxSide) return bitmap;
    const ratio = maxSide / longest;
    try {
        return await createImageBitmap(bitmap, {
            resizeWidth: Math.max(1, Math.round(bitmap.width * ratio)),
            resizeHeight: Math.max(1, Math.round(bitmap.height * ratio)),
            resizeQuality: "high",
        });
    } finally {
        bitmap.close();
    }
}

function uploadTexture(device, bitmap) {
    const size = [bitmap.width, bitmap.height];
    const texture = device.createTexture({
        size,
        format: "rgba8unorm",
        usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT,
    });
    device.queue.copyExternalImageToTexture({ source: bitmap }, { texture }, size);
    return texture;
}


function fitCanvas({ canvas, device }, params) {
    const dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
    const limit = device.limits.maxTextureDimension2D;
    const width = Math.min(limit, Math.max(1, Math.round((canvas.clientWidth || innerWidth) * dpr)));
    const height = Math.min(limit, Math.max(1, Math.round((canvas.clientHeight || innerHeight) * dpr)));
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
    params[2] = width;
    params[3] = height;
}

async function playTransition(fromSrc, toSrc) {
    if (reducedMotion.matches || document.hidden) return false;
    const gpu = await getGpu();
    if (!gpu) return false;
    const { canvas, context, device, pipeline, sampler, maxSide } = gpu;

    activeRun?.abort();
    const controller = new AbortController();
    const { signal } = controller;
    activeRun = controller;
    const loadTimer = setTimeout(() => controller.abort(), LOAD_TIMEOUT_MS);

    const bitmaps = [];
    const textures = [];
    let uniformBuffer = null;
    try {
        const loaded = await Promise.allSettled([
            loadBitmap(fromSrc, signal, maxSide),
            loadBitmap(toSrc, signal, maxSide),
        ]);
        clearTimeout(loadTimer);
        loaded.forEach(result => result.status === "fulfilled" && bitmaps.push(result.value));
        const failure = loaded.find(result => result.status === "rejected");
        if (failure || signal.aborted) {
            if (failure && !signal.aborted) console.warn("WebGPU: no se pudo cargar la imagen:", failure.reason);
            return false;
        }

        bitmaps.forEach(bitmap => textures.push(uploadTexture(device, bitmap)));
        uniformBuffer = device.createBuffer({ size: 32, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
        const params = new Float32Array([
            0, 0, 1, 1,
            bitmaps[0].width, bitmaps[0].height,
            bitmaps[1].width, bitmaps[1].height,
        ]);
        const bindGroup = device.createBindGroup({
            layout: pipeline.getBindGroupLayout(0),
            entries: [
                { binding: 0, resource: { buffer: uniformBuffer } },
                { binding: 1, resource: sampler },
                { binding: 2, resource: textures[0].createView() },
                { binding: 3, resource: textures[1].createView() },
            ],
        });

        const draw = (progress, seconds) => {
            fitCanvas(gpu, params);
            params[0] = progress;
            params[1] = seconds;
            device.queue.writeBuffer(uniformBuffer, 0, params);
            const encoder = device.createCommandEncoder();
            const pass = encoder.beginRenderPass({
                colorAttachments: [{
                    view: context.getCurrentTexture().createView(),
                    clearValue: { r: 0, g: 0, b: 0, a: 1 },
                    loadOp: "clear",
                    storeOp: "store",
                }],
            });
            pass.setPipeline(pipeline);
            pass.setBindGroup(0, bindGroup);
            pass.draw(3);
            pass.end();
            device.queue.submit([encoder.finish()]);
        };

        draw(0, 0);
        canvas.classList.add("is-active");
        await new Promise(resolve => {
            const start = performance.now();
            let frame = 0;
            const finish = () => {
                cancelAnimationFrame(frame);
                clearTimeout(guard);
                resolve();
            };
            const guard = setTimeout(finish, DURATION_MS + 500);
            const tick = now => {
                try {
                    if (signal.aborted) return finish();
                    const elapsed = Math.max(0, now - start);
                    const t = Math.min(elapsed / DURATION_MS, 1);
                    draw(easeInOutCubic(t), elapsed / 1000);
                    if (t < 1) frame = requestAnimationFrame(tick);
                    else finish();
                } catch (error) {
                    console.warn("WebGPU: error al dibujar:", error);
                    controller.abort();
                    finish();
                }
            };
            frame = requestAnimationFrame(tick);
        });
        return !signal.aborted;
    } catch (error) {
        if (!signal.aborted) console.warn("WebGPU: transición omitida:", error);
        return false;
    } finally {
        clearTimeout(loadTimer);
        uniformBuffer?.destroy();
        textures.forEach(texture => texture.destroy());
        bitmaps.forEach(bitmap => bitmap.close());
        if (activeRun === controller) {
            canvas.classList.remove("is-active");
            activeRun = null;
        }
    }
}

window.__playWebGpuCoverTransition = (fromSrc, toSrc) =>
    playTransition(fromSrc, toSrc).catch(error => {
        console.warn("WebGPU: transición omitida:", error);
        return false;
    });