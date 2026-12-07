// Mide el rectángulo visible (no transparente) de cada capa-botón y lo expone como variables CSS.
// Sirve para limitar la zona de clic y para fijar el origen del acercamiento.

const ALPHA_MIN = 16; // 0-255: por debajo de este valor un píxel se considera transparente

function measure(img) {
    const w = img.naturalWidth;
    const h = img.naturalHeight;
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    ctx.drawImage(img, 0, 0);
    const { data } = ctx.getImageData(0, 0, w, h);

    let minX = w, minY = h, maxX = -1, maxY = -1;
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            if (data[(y * w + x) * 4 + 3] <= ALPHA_MIN) continue;
            if (x < minX) minX = x;
            if (x > maxX) maxX = x;
            if (y < minY) minY = y;
            if (y > maxY) maxY = y;
        }
    }
    if (maxX < 0) return null;
    return { x: minX / w, y: minY / h, w: (maxX - minX + 1) / w, h: (maxY - minY + 1) / h };
}

function apply(button, box) {
    const pct = value => `${(value * 100).toFixed(3)}%`;
    button.style.setProperty("--bx", pct(box.x));
    button.style.setProperty("--by", pct(box.y));
    button.style.setProperty("--bw", pct(box.w));
    button.style.setProperty("--bh", pct(box.h));
}

document.querySelectorAll(".scene-btn").forEach(async button => {
    const img = button.querySelector(".scene-btn__art");
    try {
        await img.decode();
        const box = measure(img);
        if (box) apply(button, box);
    } catch {
        // Si no se puede leer la imagen (por ejemplo desde file://), quedan los valores de respaldo del CSS
    }
});