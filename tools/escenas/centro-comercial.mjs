// Shopping centre copied from a picture: writes the scene that tools/escena.mjs turns into a
// project. Positions were measured on the picture (eye at 1.65 m, horizon at 201 px of 700,
// focal length 440 px): X metres to the right of the camera, D metres away from it.
//   node tools/escenas/centro-comercial.mjs > escena.json
//   node tools/escena.mjs escena.json proyecto.json
// The bench is a piece modelled in 3D Builds: fixtures/banco-circular/*.stl, one per material.
import { fileURLToPath } from 'node:url';

const STL = new URL('../../fixtures/banco-circular/', import.meta.url);
// Room corner, placed so the tile joints fall where the picture has them.
const X0 = 6.73,
  Z0 = 47.34,
  W = 24,
  L = 48.3,
  CEIL = 4.4,
  EYE = 1.65,
  F = 440;
const objetos = [];
const r3 = (v) => Math.round(v * 1000) / 1000;
const BRONZE = '#2c2420',
  WARM = '#eaa87c',
  WHITE = '#f1f0ee',
  OAK = '#94602a',
  LEAF = '#456b16',
  LIME = '#93a81c',
  DARKLEAF = '#2b4a14',
  LED = '#ffcf96';

/** One object made of parts given in (X, height, D). Points of losa/cinta are [X, D]. */
function add(nombre, parts, center) {
  const c = center || [0, 20];
  const piezas = parts.flat(9).map((p) => ({
    forma: p.f,
    ancho: r3(p.w ?? 0.1),
    alto: r3(p.h ?? 0.1),
    fondo: r3(p.d ?? 0.1),
    x: r3(p.pts && p.f !== 'placa' ? 0 : p.x - c[0]),
    y: r3(p.y ?? 0),
    z: r3(p.pts && p.f !== 'placa' ? 0 : c[1] - p.z),
    rx: p.rx ?? 0,
    ry: r3(p.ry ?? 0),
    rz: p.rz ?? 0,
    cima: p.cima ?? 1,
    puntos: (p.pts || []).map(([a, b]) =>
      p.f === 'placa' ? { a: r3(a), b: r3(b) } : { a: r3(a - c[0]), b: r3(c[1] - b) },
    ),
    color: p.c,
    acabado: p.a ?? 'mate',
  }));
  for (let i = 0; i < piezas.length; i += 150)
    objetos.push({
      nombre: i ? `${nombre} ${i / 150 + 1}` : nombre,
      catalogo: 'a_medida',
      x: r3(c[0] + X0),
      z: r3(Z0 - c[1]),
      rot: 0,
      elevacion: 0,
      ancho: 1,
      fondo: 1,
      alto: 1,
      color: '#cccccc',
      color2: '#cccccc',
      piezas: piezas.slice(i, i + 150),
    });
}
const box = (x, y, z, w, h, d, c, a, o) => ({ f: 'caja', x, y, z, w, h, d, c, a, ...o });
const cyl = (x, y, z, w, h, c, a, o) => ({ f: 'cilindro', x, y, z, w, h, d: w, c, a, ...o });
const band = (pts, y, h, d, c, a) => ({ f: 'cinta', pts, y, h, d, c, a });
const slab = (pts, y, h, c, a) => ({ f: 'losa', pts, y, h, c, a });
const plant = (f, x, y, z, w, h, c = LEAF, d = w) => ({ f, x, y, z, w, h, d, c });

/** Smooth line through points (Catmull-Rom), n steps per stretch. */
function smooth(p, n = 5) {
  const out = [];
  for (let i = 0; i < p.length - 1; i++) {
    const [a, b, c, d] = [p[Math.max(0, i - 1)], p[i], p[i + 1], p[Math.min(p.length - 1, i + 2)]];
    for (let k = 0; k < n; k++) {
      const t = k / n;
      out.push(
        [0, 1].map(
          (j) =>
            0.5 *
            (2 * b[j] +
              (c[j] - a[j]) * t +
              (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t +
              (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t ** 3),
        ),
      );
    }
  }
  return [...out, p.at(-1)];
}
const oval = (cx, cd, rx, rd, n = 24) =>
  Array.from({ length: n + 1 }, (_, i) => {
    const t = ((i % n) / n) * 2 * Math.PI;
    return [cx + Math.cos(t) * rx, cd + Math.sin(t) * rd];
  });
/** Where the line of sight through a pixel meets the ceiling. */
const onCeiling = ([px, py]) => {
  const D = ((CEIL - EYE) * F) / (201 - py);
  return [((px - 297) * D) / F, D];
};

/** Shop front along a line: posts, rails, transom and glass. */
function front(
  line,
  posts,
  { top = CEIL, transom = 3.25, base = 0, post = 0.17, c = BRONZE } = {},
) {
  const at = (D) => {
    const i = Math.max(
        1,
        line.findIndex((p) => p[1] >= D),
      ),
      [a, b] = [line[i - 1], line[i]],
      t = (D - a[1]) / (b[1] - a[1]);
    return [a[0] + (b[0] - a[0]) * t, D];
  };
  const cut = [
    at(posts[0]),
    ...line.filter((p) => p[1] > posts[0] && p[1] < posts.at(-1)),
    at(posts.at(-1)),
  ];
  return [
    band(cut, base, 0.11, 0.16, c),
    band(cut, base + transom, 0.09, 0.1, c),
    band(cut, base + top - 0.16, 0.16, 0.18, c),
    band(cut, base + 0.1, top - 0.2, 0.012, '#dfe9ea', 'cristal'),
    posts.map((D) => box(at(D)[0], base, D, 0.2, top, post, c)),
  ];
}
const COATS = ['#efe3d3', '#1d1d20', '#d9c3a8', '#f5efe6', '#2a2a2e', '#c9b196', '#17171a'];
/** Clothes rail along the depth (axis 'd') or across (axis 'x'). */
function rail(x, D0, D1, axis = 'd', y = 0, k0 = 0, step = 0.24, height = 2.08) {
  const len = D1 - D0,
    mid = D0 + len / 2,
    out = [];
  const along = axis === 'd';
  out.push(
    box(
      along ? x : mid,
      y + height,
      along ? mid : x,
      along ? 0.03 : len,
      0.03,
      along ? len : 0.03,
      '#8f8a84',
      'metal',
    ),
  );
  for (const e of [D0, D1])
    out.push(box(along ? x : e, y, along ? e : x, 0.03, height, 0.03, '#8f8a84', 'metal'));
  for (let D = D0 + 0.2, k = k0; D < D1 - 0.1; D += step, k++) {
    const long = [0.95, 1.55, 1.2, 1.05, 1.35][k % 5];
    out.push({
      f: 'prenda',
      x: along ? x : D,
      z: along ? D : x,
      y: y + height - 0.08 - long,
      w: 0.56,
      h: long,
      d: 0.13,
      ry: along ? 8 : 82,
      c: COATS[k % COATS.length],
      a: 'tela',
    });
  }
  return out;
}

// --- Left shops -------------------------------------------------------------------------------
const left = smooth(
  [
    [-2.25, -0.9],
    [-2.37, 3.5],
    [-2.44, 6],
    [-2.57, 8.07],
    [-2.73, 10.84],
    [-2.91, 13.2],
    [-3.15, 16.5],
  ],
  3,
);
add('Vitrinas izquierda', front(left, [-0.8, 2.8, 5.95, 8.0, 10.6, 12.9, 16.2]), [-3, 8]);
add(
  'Puerta de la tienda',
  [
    box(-2.76, 0.1, 11.75, 0.07, 3.15, 0.09, BRONZE),
    box(-2.73, 0.1, 11.0, 0.07, 3.15, 0.07, BRONZE),
    box(-2.85, 0.1, 12.5, 0.07, 3.15, 0.07, BRONZE),
    box(-2.66, 0.95, 11.6, 0.04, 0.9, 0.03, '#b9b2a8', 'metal'),
    box(-2.68, 0.95, 11.9, 0.04, 0.9, 0.03, '#b9b2a8', 'metal'),
  ],
  [-2.7, 11.7],
);
const slats = [];
for (let D = 1.6; D < 6.45; D += 0.15)
  slats.push(box(-3.62, 0.12, D, 0.1, 4.2, 0.075, OAK, 'madera'));
add(
  'Tienda 1',
  [
    box(-3.76, 0, 3.9, 0.08, CEIL, 5.2, '#8a5a2c', 'madera'),
    slats,
    box(-3.52, 0.02, 4, 0.03, 0.06, 4.9, LED, 'luz'),
    box(-6.2, 0, 8.2, 0.1, CEIL, 17, WARM, 'resplandor'),
    box(-4.6, 0.004, 8.2, 3.3, 0.012, 17, '#f0d9bf'),
    box(-5.1, 0, 9.35, 2.6, CEIL, 0.12, '#e9ab84', 'resplandor'),
    box(-3.82, 0.2, 9.27, 0.05, 3.4, 0.05, LED, 'luz'),
    band(
      [
        [-3.6, 6.6],
        [-3.9, 8.4],
        [-5.8, 9.15],
      ],
      3.35,
      0.05,
      0.05,
      LED,
      'luz',
    ),
  ],
  [-4, 6],
);
const coat = (D, long, c, top = 2.0, w = 0.5) => ({
  f: 'prenda',
  x: -3.17,
  z: D,
  y: top - long,
  w,
  h: long,
  d: 0.13,
  ry: 14,
  c,
  a: 'tela',
});
add(
  'Perchero de abrigos',
  [
    box(-3.17, 2.08, 4.7, 0.035, 0.035, 2.5, '#77716b', 'metal'),
    box(-3.17, 0, 5.95, 0.035, 2.1, 0.035, '#77716b', 'metal'),
    box(-3.17, 0, 3.45, 0.035, 2.1, 0.035, '#77716b', 'metal'),
    coat(3.75, 1.5, '#1b1b1e'),
    coat(4.05, 1.05, '#efe4d6'),
    coat(4.35, 1.5, '#d8c2a6'),
    coat(4.62, 0.98, '#ead2ba', 2.0, 0.62),
    coat(4.6, 1.5, '#221f20', 1.75, 0.4),
    coat(4.9, 1.56, '#1f2024'),
    coat(5.2, 1.2, '#dcc7ae'),
    coat(5.48, 1.02, '#f4eee6'),
    coat(5.46, 1.35, '#1b1b1d', 1.8, 0.4),
    coat(5.78, 0.95, '#232327'),
    [4.05, 4.35, 4.62, 4.9, 5.2, 5.48, 5.78].map((D) =>
      box(-3.17, 1.985, D, 0.36, 0.045, 0.03, '#b9783a', 'madera', { ry: 14 }),
    ),
  ],
  [-3.2, 4.7],
);
const ring = Array.from({ length: 21 }, (_, i) => {
  const t = (i / 20) * Math.PI;
  return [Math.cos(t) * 0.085, Math.sin(t) * 0.14];
});
const handle = [...ring, ...ring.map(([a, b]) => [a * 0.8, b * 0.86]).reverse()];
add(
  'Pedestal con bolso',
  [
    box(-3.03, 0, 6.42, 0.62, 0.72, 0.6, '#e2c6ae', 'brillo'),
    {
      f: 'placa',
      x: -3.03,
      z: 6.4,
      y: 0.72,
      d: 0.15,
      c: '#a8713f',
      a: 'brillo',
      pts: [
        [-0.19, 0],
        [0.19, 0],
        [0.15, 0.24],
        [-0.15, 0.24],
      ],
    },
    box(-3.03, 0.89, 6.31, 0.32, 0.075, 0.02, '#8d5a30', 'brillo'),
    box(-3.03, 0.9, 6.295, 0.05, 0.05, 0.02, '#d9b36a', 'metal'),
    { f: 'placa', x: -3.03, z: 6.36, y: 0.95, d: 0.018, c: '#3f4a3c', a: 'brillo', pts: handle },
    { f: 'placa', x: -3.03, z: 6.46, y: 0.95, d: 0.018, c: '#3f4a3c', a: 'brillo', pts: handle },
  ],
  [-3, 6.4],
);
add(
  'Plantas de la vitrina',
  [
    box(-3.14, 0, 8.45, 0.44, 0.84, 0.44, '#f2ede6', 'brillo'),
    plant('palmera', -3.14, 0.8, 8.45, 1.15, 1.2, '#55801c'),
    box(-3.62, 0, 8.3, 0.42, 0.7, 0.42, '#efe8df', 'brillo'),
    plant('palmera', -3.62, 0.66, 8.3, 0.95, 1.25, '#5f8a20'),
  ],
  [-3.3, 8.4],
);
const spots = [];
for (let D = 3.2; D < 16; D += 0.95) {
  spots.push(cyl(-3.05 - D * 0.02, 3.62, D, 0.11, 0.3, '#a89a8b', 'metal'));
  spots.push(cyl(-3.05 - D * 0.02, 3.6, D, 0.095, 0.02, '#fff3dc', 'luz'));
  spots.push(cyl(-3.05 - D * 0.02, 3.92, D, 0.015, 0.4, '#5b524b'));
}
add(
  'Focos de riel',
  [box(-3.2, 4.28, 9.4, 0.04, 0.04, 13, '#4a423c', 'mate', { ry: 1 }), spots],
  [-3.1, 9],
);
add(
  'Tienda 2',
  [
    rail(-3.75, 9.9, 12.2),
    rail(-3.9, 13.4, 16.2, 'd', 0, 2),
    box(-3.5, 0, 12.9, 0.6, 0.75, 0.6, '#f0ebe4', 'brillo'),
    plant('palmera', -3.5, 0.75, 12.9, 0.9, 1, '#55801c'),
    box(-5, 0, 16.6, 3.6, CEIL, 0.12, '#e9ab84', 'resplandor'),
    box(-3.1, 0, 17.4, 0.16, CEIL, 1.9, '#b28d6c', 'madera'),
  ],
  [-4, 13],
);
const left2 = smooth(
  [
    [-3.3, 18.4],
    [-2.9, 24],
    [-2.8, 29],
    [-3.2, 36],
    [-3.9, 44],
  ],
  3,
);
add(
  'Vitrinas izquierda, fondo',
  [
    front(left2, [18.6, 21.4, 24, 26.6, 29.4, 32.4, 35.6, 39.6, 43.8]),
    box(-6, 0, 31, 0.1, CEIL, 26, WARM, 'resplandor'),
    rail(-4.2, 19.4, 22.6, 'd', 0, 1),
    rail(-4.1, 24.6, 28, 'd', 0, 3),
    rail(-4.1, 30, 34, 'd', 0, 2, 0.32),
    box(-3.6, 0, 23.4, 0.9, 0.8, 0.7, '#8f6238', 'madera'),
    box(-2.76, 0, 31, 0.3, CEIL, 1.1, '#a98a70', 'madera'),
  ],
  [-4, 30],
);
add(
  'Maceta de la entrada',
  [
    box(-2.7, 0, 17.95, 0.64, 0.93, 0.6, '#efebe5'),
    plant('palmera', -2.7, 0.88, 17.95, 1.55, 2.05, '#3f6d18'),
    plant('arbusto', -2.7, 0.88, 17.95, 0.75, 0.4, LIME),
  ],
  [-2.7, 17.9],
);

// --- Entrance and street ------------------------------------------------------------------------
add(
  'Entrada acristalada',
  [
    [-3.85, -3.3, -1.7, -0.32, 0.95, 1.9, 2.25].map((x, i) =>
      box(x, 0, 44, i === 3 ? 0.12 : 0.13, i === 3 ? 2.95 : CEIL, 0.12, '#1f2326'),
    ),
    box(-0.8, 2.9, 44, 6.2, 0.13, 0.12, '#1f2326'),
    box(-0.8, 4.2, 44, 6.2, 0.2, 0.14, '#1f2326'),
    box(-0.8, 0, 44, 6.2, 0.1, 0.12, '#1f2326'),
    box(-0.8, 0.05, 44.05, 6.1, 4.2, 0.012, '#dcebf0', 'cristal'),
    box(-0.8, 0, 47.1, 9, 5, 0.05, '#cfe2ea', 'resplandor'),
    box(-0.8, 0.02, 45.6, 9, 0.02, 3, '#dfe1e0', 'resplandor'),
    [-4, -2.9, -1.9, -0.8, 0.3, 1.4, 2.5].map((x, i) =>
      plant(
        'arbusto',
        x,
        0.75,
        46.5,
        1.7,
        1.5 + 0.5 * ((i * 7) % 3),
        i % 2 ? '#7fae52' : '#8fbb66',
        0.7,
      ),
    ),
    [-3, -2, -1, 0.4, 1.3].map((x) => box(x, 0, 45.7, 0.55, 0.75, 0.5, '#6f7a7e')),
    box(4.4, 0, 43.6, 4.2, CEIL, 0.3, '#b59478', 'madera'),
  ],
  [-0.8, 45],
);

// --- Ceilings, void and light lines ---------------------------------------------------------------
const edge = smooth(
  [
    [6, -0.9],
    [4.6, 2],
    [2.9, 4.2],
    [1.95, 6],
    [1.25, 8.7],
    [0.85, 11.2],
    [0.77, 13.6],
    [1.3, 17],
    [3.2, 19.2],
    [7.35, 20.1],
  ],
  5,
);
const CREAM = '#d9baa6';
add(
  'Cielo raso',
  [
    slab(
      [[-6.7, -0.9], ...edge, [11, 21.6], [17.2, 21.6], [17.2, 46.8], [-6.7, 46.8]],
      CEIL,
      0.12,
      CREAM,
    ),
    slab(
      [
        [11, -0.9],
        [17.2, -0.9],
        [17.2, 21.6],
        [11, 21.6],
      ],
      5.2,
      0.12,
      CREAM,
    ),
    box(14.1, CEIL, 21.6, 6.2, 0.9, 0.12, CREAM),
  ],
  [5, 20],
);
const line = (pts, w = 0.13) => band(pts, CEIL - 0.035, 0.04, w, LED, 'luz');
const px = (list) => list.map(onCeiling);
add(
  'Líneas de luz',
  [
    line(
      [
        [-1.45, 0],
        [-1.55, 3],
        ...px([
          [173, 0],
          [190, 40],
          [215, 90],
          [232, 122],
          [255, 140],
          [300, 151],
          [345, 156],
        ]),
        [8.9, 28.2],
      ],
      0.14,
    ),
    line(
      [
        [1.6, 2.4],
        [0.8, 4.4],
        ...px([
          [322, 0],
          [290, 50],
          [276, 90],
          [275, 115],
          [290, 136],
          [318, 145],
          [370, 146],
        ]),
        [7, 21.8],
      ],
      0.17,
    ),
    line(
      px([
        [437, 151],
        [370, 150],
        [320, 148],
        [294, 149],
        [300, 152],
        [325, 154],
      ]),
      0.12,
    ),
    line(oval(3.6, 35.5, 6.2, 5.6), 0.2),
    line(oval(6.4, 36, 3, 2.4), 0.2),
    line(
      [
        [-2.6, 19.5],
        [-1.9, 24],
        [-1.6, 30],
        [-1.9, 36],
      ],
      0.12,
    ),
    band(
      [
        [12.1, 1],
        [12.1, 12],
        [12.3, 21],
      ],
      5.165,
      0.04,
      0.13,
      LED,
      'luz',
    ),
    band(
      [
        [13.6, 1],
        [13.6, 12],
        [13.8, 21],
      ],
      5.165,
      0.04,
      0.13,
      LED,
      'luz',
    ),
  ],
  [3, 20],
);
const dots = [
  ...px([
    [250, 18],
    [250, 72],
    [253, 105],
    [257, 126],
    [267, 141],
    [357, 25],
    [330, 60],
    [246, 146],
    [262, 153],
    [298, 160],
  ]),
  [-0.6, 3.6],
  [0.8, 3],
  [8, 25],
  [10, 27],
  [11, 24],
  [13, 30],
  [2, 25],
  [5, 26],
];
add(
  'Focos empotrados',
  [
    dots.map(([x, D]) => cyl(x, CEIL - 0.012, D, 0.16, 0.014, '#fff6e6', 'luz')),
    [4, 8, 12, 16, 20].map((D) => cyl(12.9, 5.188, D, 0.14, 0.014, '#fff6e6', 'luz')),
  ],
  [3, 15],
);

// --- Upper floors -----------------------------------------------------------------------------------
const rightEdge = [
  [11, -0.9],
  [11, 6],
  [11, 14],
  [11, 21.6],
];
add(
  'Balcones',
  [
    band(edge, CEIL - 0.05, 1.75, 0.22, WHITE),
    slab(
      [[-6.7, -0.9], ...edge, [11, 21.6], [17.2, 21.6], [17.2, 46.8], [-6.7, 46.8]],
      5.9,
      0.12,
      '#e9e7e3',
    ),
    band(rightEdge, 5.12, 1.75, 0.22, WHITE),
    slab(
      [
        [11, -0.9],
        [17.2, -0.9],
        [17.2, 21.6],
        [11, 21.6],
      ],
      6.75,
      0.12,
      '#e9e7e3',
    ),
    band(edge.slice(12), 6.1, 1.0, 0.02, '#cfe0e0', 'vidrio'),
    band(edge.slice(12), 7.1, 0.05, 0.06, '#a7abad', 'metal'),
    band(rightEdge, 6.87, 1.0, 0.02, '#cfe0e0', 'vidrio'),
    band(rightEdge, 7.87, 0.05, 0.06, '#a7abad', 'metal'),
    band(
      [
        [11, 21.6],
        [11, 25],
        [10.4, 29],
      ],
      5.9,
      1.2,
      0.2,
      WHITE,
    ),
  ],
  [5, 15],
);
const ring3 = smooth(
  [
    [-1, 31.6],
    [3, 31.3],
    [7, 30.7],
    [10, 29.4],
    [11.6, 26.8],
    [12, 23.7],
    [12.1, 20],
    [12.1, 8],
    [12.1, -0.9],
  ],
  5,
);
const upper = [];
for (let D = 6; D <= 27; D += 1.9) {
  upper.push(box(13.6, 6.87, D, 0.12, 3.65, 0.1, BRONZE));
}
add(
  'Planta alta',
  [
    band(ring3, 10.5, 1.8, 0.25, WHITE),
    slab([...ring3, [17.2, -0.9], [17.2, 46.8], [-1, 46.8]], 10.5, 0.1, '#efe6da'),
    upper,
    box(13.6, 10.3, 16.5, 0.14, 0.2, 21.4, BRONZE),
    box(13.6, 6.87, 16.5, 0.012, 3.5, 21, '#dfe9ea', 'cristal'),
    box(15.9, 6.87, 14, 0.1, 3.6, 30, WARM, 'resplandor'),
    [9, 13, 17, 21, 25].map((D) => box(13.3, 6.87, D, 0.35, 3.6, 0.5, '#8f6238', 'madera')),
    rail(14.4, 9.6, 12.4, 'd', 6.87, 1, 0.3),
    rail(14.4, 13.8, 16.4, 'd', 6.87, 3, 0.3),
    rail(14.4, 17.6, 20.4, 'd', 6.87, 0, 0.3),
    [8, 11, 14, 17, 20].map((D) => cyl(12.7, 10.48, D, 0.14, 0.015, '#fff6e6', 'luz')),
  ],
  [10, 15],
);
const bars = [];
for (let x = -1; x <= 12; x += 1.75) bars.push(box(x, 6, 34, 0.09, 8.5, 0.09, '#46545b'));
add(
  'Muro cortina y lucernario',
  [
    box(5.5, 6, 34.4, 16, 8.4, 0.05, '#9fc6d6', 'resplandor'),
    bars,
    [8, 10.4, 12.6].map((y) => box(5.5, y, 34, 14, 0.09, 0.09, '#46545b')),
    box(5.5, 14.6, 16, 14, 0.06, 38, '#b4d3df', 'resplandor'),
    [0, 5, 10, 15, 20, 25, 30].map((D) => box(5.5, 14.35, D, 14, 0.2, 0.12, '#5b6a70')),
    band(
      smooth(
        [
          [-3, 27],
          [2, 26.6],
          [6, 25.6],
          [9, 23.4],
          [10.5, 20],
        ],
        4,
      ),
      12.5,
      0.45,
      0.25,
      '#5b6a70',
    ),
    slab([[-6.7, -0.9], ...edge.slice(0, 40), [-1, 30], [-6.7, 30]], 10.5, 0.1, '#efe6da'),
  ],
  [5, 20],
);
add(
  'Jardín colgante',
  [
    plant('palmera', 4.2, 6, 20.1, 3.0, 2.6, '#4c761a'),
    plant('palmera', 2.6, 6, 19.6, 1.8, 1.9, '#3b6417'),
    plant('arbusto', 2.5, 6, 19.2, 1.9, 0.9, LEAF),
    plant('arbusto', 4.6, 6, 20, 1.7, 0.9, LIME),
    plant('arbusto', 3.6, 6, 19.7, 1.7, 0.8, DARKLEAF),
    plant('colgante', 1.45, 4.5, 16.9, 0.6, 1.9, '#4a7f33', 0.25),
    plant('colgante', 2.75, 4.5, 18.65, 0.6, 1.8, '#4a7f33', 0.25),
    plant('colgante', 3.6, 3.95, 19.1, 0.8, 2.35, '#4f8a35', 0.25),
    plant('colgante', 4.8, 4.15, 19.4, 0.6, 2.2, '#4a7f33', 0.25),
    box(9.9, 6.12, 26.5, 2, 0.6, 1, WHITE),
    plant('palmera', 9.9, 6.6, 26.5, 3, 3.1, '#3f6d18'),
    plant('arbusto', 9.5, 6.6, 26, 2.4, 0.9, LIME),
  ],
  [4, 20],
);

// --- Right and far shops ------------------------------------------------------------------------------
add(
  'Vitrinas derecha',
  [
    front(
      [
        [13, 3],
        [13, 21.5],
      ],
      [3, 5.2, 7.4, 9.6, 11.8, 14, 16.2, 18.4, 20.4],
      { top: 5.2, transom: 3.5 },
    ),
    box(12.95, 0, 21.2, 0.5, 5.2, 0.9, '#a06a3c', 'madera'),
    box(16.2, 0, 12, 0.1, 5.2, 24, WARM, 'resplandor'),
    rail(14.3, 9.8, 12.8, 'd', 0, 1),
    rail(14.3, 14, 17, 'd', 0, 4),
    rail(14.4, 17.8, 20.4, 'd', 0, 2),
    box(14.2, 0, 8.6, 1, 0.8, 1, '#efe9e1', 'brillo'),
  ],
  [14, 12],
);
const across = (D, xs, { top = 3.75 } = {}) => [
  xs.map((x) => box(x, 0, D, 0.14, top, 0.14, BRONZE)),
  box((xs[0] + xs.at(-1)) / 2, top, D, xs.at(-1) - xs[0], CEIL - top, 0.16, '#d9bfa4'),
  box((xs[0] + xs.at(-1)) / 2, 2.85, D, xs.at(-1) - xs[0], 0.08, 0.1, BRONZE),
  box((xs[0] + xs.at(-1)) / 2, 0, D, xs.at(-1) - xs[0], 0.1, 0.14, BRONZE),
  box((xs[0] + xs.at(-1)) / 2, 0.1, D, xs.at(-1) - xs[0], top - 0.1, 0.012, '#dfe9ea', 'cristal'),
];
add(
  'Tiendas del fondo',
  [
    across(35, [2.6, 4.4, 6.2, 8, 9.8, 11.6, 13.4, 15.2, 17]),
    box(9.9, 0, 38.4, 14.8, CEIL, 0.1, WARM, 'resplandor'),
    box(2.5, 0, 36.6, 0.2, CEIL, 3.6, '#c9a98a', 'madera'),
    [9.1, 14.4].map((x) => box(x, 0, 34.9, 0.7, CEIL, 0.3, '#a87a52', 'madera')),
    rail(36.4, 3, 6, 'x', 0, 0, 0.27),
    rail(36.4, 6.4, 8.8, 'x', 0, 3, 0.27),
    rail(36.4, 10, 13.6, 'x', 0, 1, 0.27),
    rail(36.4, 14.8, 16.8, 'x', 0, 2, 0.27),
    box(4.5, 3.3, 38.2, 3, 0.05, 0.05, LED, 'luz'),
    box(12, 3.3, 38.2, 5, 0.05, 0.05, LED, 'luz'),
  ],
  [10, 36],
);

// --- Column and planter island ---------------------------------------------------------------------------
add(
  'Columna de acero',
  [
    cyl(6.35, 0, 24.9, 1.34, CEIL, '#e3cbb8', 'acero'),
    cyl(6.35, 0, 24.9, 1.4, 0.08, '#8d7765', 'acero'),
    cyl(6.35, 4.3, 24.9, 1.42, 0.1, '#a08672', 'acero'),
  ],
  [6.35, 24.9],
);
const IX = 3.27,
  ID = 21.5;
add(
  'Isla de plantas',
  [
    cyl(IX, 0.03, ID, 3.7, 0.1, '#d8d2ca'),
    cyl(IX, 0.09, ID, 3.95, 0.045, LED, 'luz'),
    cyl(IX, 0.14, ID, 4.1, 0.36, '#a9713a', 'madera'),
    box(IX, 0.15, ID - 1.93, 1, 0.36, 0.3, '#c9c6c2', 'brillo'),
    box(IX - 1.05, 0.5, ID - 0.6, 0.85, 0.42, 0.8, '#efeae3'),
    box(IX + 1.1, 0.5, ID - 0.6, 0.85, 0.42, 0.8, '#efeae3'),
    cyl(IX, 0.5, ID, 1.8, 0.3, '#5a4a3a'),
    plant('palmera', IX, 0.6, ID, 3.5, 3.1, '#34590f'),
    plant('arbusto', IX - 1.05, 0.85, ID - 0.6, 1.2, 0.6, LEAF),
    plant('arbusto', IX + 1.1, 0.85, ID - 0.6, 1.2, 0.6, '#6b8a1c'),
    plant('arbusto', IX, 0.48, ID - 1.1, 1.9, 0.75, '#2f4e12'),
    plant('arbusto', IX - 0.45, 0.75, ID - 0.9, 1.1, 0.7, LIME),
    plant('arbusto', IX + 0.6, 0.75, ID - 0.9, 1.1, 0.75, '#a9b41f'),
    box(2.35, 0, 26.5, 1.9, 0.75, 0.9, '#d9cbbd'),
    plant('palmera', 2.35, 0.7, 26.5, 2.3, 2.7, '#37600f'),
    plant('arbusto', 2.35, 0.7, 26.4, 1.9, 0.8, '#4b6c16'),
  ],
  [IX, ID],
);

// --- Escalators: s climbs away from the camera ---------------------------------------------------------------
const RUN = 5.5,
  RISE = 6.02;
function escalator(nombre, xb, xt) {
  const parts = [],
    at = (s) => xb + ((xt - xb) * s) / RUN,
    D = (s) => 15.6 + s,
    turn = (Math.atan2(xb - xt, RUN) * 180) / Math.PI,
    // A side drawn as [distance climbed, height], standing across the width.
    side = (dx, pts, d, c, a) => ({
      f: 'placa',
      x: xb + dx,
      z: D(0),
      y: Math.min(...pts.map((p) => p[1])),
      pts,
      d,
      c,
      a,
      ry: 90 + turn,
    });
  const n = 30;
  for (let i = 0; i < n; i++) {
    const s = (i + 0.5) * (RUN / n),
      y = ((i + 1) * RISE) / n;
    parts.push(box(at(s), y - 0.2, D(s), 1.04, 0.2, RUN / n, '#1a1b1d', 'mate', { ry: turn }));
    parts.push(
      box(at(s), y - 0.012, D(s - RUN / n / 2), 1.04, 0.014, 0.018, '#55585c', 'metal', {
        ry: turn,
      }),
    );
  }
  parts.push(box(at(-0.6), 0.005, D(-0.55), 1.04, 0.02, 1.1, '#2b2c2f', 'metal', { ry: turn }));
  parts.push(
    box(at(RUN + 0.6), RISE - 0.02, D(RUN + 0.6), 1.04, 0.02, 1.2, '#2b2c2f', 'metal', {
      ry: turn,
    }),
  );
  const k = RISE / RUN,
    slope = (off) => [
      [-0.95, off],
      [-0.1, off],
      [0.25, off + 0.12],
      [RUN - 0.1, off + 0.02 + k * (RUN - 0.35)],
      [RUN + 0.9, off + RISE],
    ];
  const strip = (lo, hi) => [...slope(lo), ...slope(hi).reverse()];
  const panel = [
    [-1, 0],
    [-1, 0.26],
    [-0.1, 0.28],
    [0.25, 0.4],
    [RUN - 0.1, 0.3 + k * (RUN - 0.35)],
    [RUN + 0.9, RISE + 0.28],
    [RUN + 0.9, 4.7],
    [5, 4.35],
    [2.9, 0],
  ];
  // Glass with its rounded foot, and the handrail that goes around it.
  const foot = (r, cx, cy) =>
    Array.from({ length: 9 }, (_, i) => {
      const t = Math.PI * 1.5 - (i / 8) * Math.PI;
      return [cx + Math.cos(t) * r, cy + Math.sin(t) * r];
    });
  const upper = slope(1.12).slice(1),
    glass = [...slope(0.28).slice(1).reverse(), ...foot(0.42, -0.95, 0.7), ...upper],
    outer = [...foot(0.47, -0.95, 0.7), ...slope(1.17).slice(1)],
    inner = [...foot(0.4, -0.95, 0.7), ...slope(1.1).slice(1)].reverse();
  for (const dx of [-0.66, 0.66]) {
    parts.push(side(dx, panel, 0.2, '#cfcac6', 'metal'));
    parts.push(side(dx, strip(0.27, 0.36), 0.24, '#f4f5f6', 'brillo'));
    parts.push(side(dx, glass, 0.016, '#a9c4c6', 'vidrio'));
    parts.push(side(dx, [...outer, ...inner], 0.075, '#16171a', 'brillo'));
  }
  add(nombre, parts, [xb, 18]);
}
escalator('Escalera mecánica 1', 8.45, 7.95);
escalator('Escalera mecánica 2', 10.3, 9.85);

// --- Bench with planter: modelled in 3D Builds -------------------------------------------------------------------
const BX = 4.15,
  BD = 5.5;
const files = [
  ['madera.stl', '#976439', 'madera'],
  ['sombra.stl', '#2a1b10', 'mate'],
  ['piedra.stl', '#e9dfd0', 'mate'],
  ['luz.stl', '#ffdca6', 'luz'],
  ['jardinera.stl', '#c8b2a2', 'mate'],
  ['tierra.stl', '#33261c', 'mate'],
];
objetos.push({
  nombre: 'Banco circular con jardinera',
  catalogo: 'a_medida',
  x: BX + X0,
  z: Z0 - BD,
  rot: 0,
  elevacion: 0,
  ancho: 2.66,
  fondo: 2.66,
  alto: 0.9,
  color: '#c08a50',
  color2: '#e6dcd0',
  piezas: [],
  malla: files.map(([f, color, acabado]) => ({
    archivo: fileURLToPath(new URL(f, STL)),
    color,
    acabado,
  })),
});
add(
  'Plantas del banco',
  [
    plant('arbol', BX + 0.36, 0.72, BD + 0.25, 3.3, 4.5, '#76921c'),
    plant('banano', BX + 0.25, 0.78, BD - 0.25, 1.6, 1.7, '#527d18'),
    plant('arbusto', 3.95, 0.8, 5.15, 1.05, 0.62, '#4b6e14'),
    plant('arbusto', 4.5, 0.8, 5.0, 1.05, 0.5, '#3a5a10'),
    plant('arbusto', 3.75, 0.8, 5.6, 0.7, 0.42, '#7f981c'),
    plant('palmera', 4.4, 0.8, 4.92, 0.8, 0.75, '#adb822'),
    plant('arbusto', 4.2, 0.8, 5.9, 1.1, 0.6, '#3f6413'),
  ],
  [4.4, 5.4],
);

console.log(
  JSON.stringify({
    nombre: 'Centro comercial con escaleras y jardín',
    tipo: 'Centro comercial',
    ancho: W,
    fondo: L,
    alto: CEIL,
    piso: '#d3d8e2',
    acabado_piso: { brillo: 0.55, losa_ancho: 0.8, losa_fondo: 1.6, junta: '#b4b4b4' },
    paredes: { fondo: '#efe2d4', frente: '#efe2d4', izquierda: '#efe2d4', derecha: '#efe2d4' },
    aberturas: [
      { pared: 'fondo', tipo: 'puerta', centro: X0 - 0.4, ancho: 3, alto: 2.95, antepecho: 0 },
    ],
    objetos,
    camara: {
      x: X0,
      y: EYE,
      z: Z0,
      mira_x: X0,
      mira_y: EYE,
      mira_z: 10,
      fov: r3((2 * Math.atan(350 / F) * 180) / Math.PI),
      desplaza_x: r3(297 / 700 - 0.5),
      desplaza_y: r3(0.5 - 201 / 700),
    },
  }),
);
