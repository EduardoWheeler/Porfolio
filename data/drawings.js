// Rutas resueltas contra este módulo (data/), así funcionan desde cualquier página
// y los espacios se codifican solos (%20).
const ROOT = new URL("../assets/drawings/", import.meta.url);
const asset = (folder, file) => new URL(`${folder}/${file}`, ROOT).href;

const define = (n, cover, photos) => {
    const folder = `drawing ${n}`;
    return Object.freeze({
        id: `drawing-${n}`,
        title: `Dibujo ${n}`,
        cover: asset(folder, cover),
        photos: photos.map(file => asset(folder, file)),
    });
};

export const drawings = [
    define(1, "foto 1 porfolio.png", ["portada .JPG", "SAM_4676.JPG", "SAM_4677.JPG", "SAM_4678.JPG", "SAM_4679.JPG", "SAM_4680.JPG"]),
    define(2, "foto 2 porfolio.png", ["SAM_4681.JPG", "SAM_4682.JPG", "SAM_4683.JPG", "SAM_4684.JPG", "SAM_4685.JPG", "SAM_4686.JPG"]),
    define(3, "foto 3 porfolio.png", ["SAM_4687.JPG", "SAM_4688.JPG", "SAM_4689.JPG", "SAM_4690.JPG", "SAM_4691.JPG", "SAM_4692.JPG", "SAM_4693.JPG"]),
    define(4, "foto 4 porfolio.png", ["SAM_4694.JPG", "SAM_4696.JPG", "SAM_4697.JPG", "SAM_4698.JPG", "SAM_4699.JPG", "SAM_4700.JPG"]),
    define(5, "foto 5 porfolio.png", ["SAM_4701.JPG", "SAM_4702.JPG", "SAM_4704.JPG", "SAM_4705.JPG", "SAM_4706.JPG"]),
    define(6, "foto 6 porfolio.png", ["SAM_4707.JPG", "SAM_4708.JPG", "SAM_4709.JPG", "SAM_4710.JPG", "SAM_4711.JPG", "SAM_4712.JPG", "SAM_4713.JPG"]),
    define(7, "foto 7 porfolio.png", ["SAM_4714.JPG", "SAM_4715.JPG", "SAM_4716.JPG", "SAM_4717.JPG", "SAM_4718.JPG", "SAM_4719.JPG"]),
    define(8, "foto 8 porfolio.png", ["SAM_4720.JPG", "SAM_4721.JPG", "SAM_4722.JPG", "SAM_4723.JPG", "SAM_4724.JPG", "SAM_4725.JPG"]),
    define(9, "foto 9 porfolio.png", ["SAM_4726.JPG", "SAM_4727.JPG", "SAM_4728.JPG", "SAM_4729.JPG", "SAM_4730.JPG", "SAM_4731.JPG", "SAM_4732.JPG", "SAM_4733.JPG"]),
];