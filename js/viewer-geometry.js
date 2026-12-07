export const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const ease = t => 1 - Math.pow(1 - t, 3);
export const rectOf = el => {
    const r = el.getBoundingClientRect();
    return { x: r.left, y: r.top, w: r.width, h: r.height };
};

export function fit(slot, aspect) {
    const r = rectOf(slot);
    if (r.w <= 0 || r.h <= 0 || !aspect) return { x: r.x, y: r.y, w: 0, h: 0 };
    let w = r.w;
    let h = r.h;
    if (aspect > w / h) h = w / aspect; else w = h * aspect;
    return { x: r.x + (r.w - w) / 2, y: r.y + (r.h - h) / 2, w, h };
}