// Faithful scenes (pure logic, no DOM): the format in which Claude describes one room exactly
// as a picture shows it, custom pieces made of simple solids, and meshes modelled in
// 3D Builds (STL). Shared by the browser, the Worker and the command-line tools (tools/).
//
// Room axes, in metres, seen from the camera: x from the left wall to the right, z from the
// back wall towards the camera, y up from the floor. rot turns a piece clockwise in plan:
// 0 faces the camera, 90 the left wall, 180 the back wall, 270 the right wall.

/** Plants fill their box (ancho × alto × fondo); colgante hangs from its top edge. */
export const PLANTS = ['palmera', 'banano', 'arbusto', 'arbol', 'colgante'];
export const SHAPES = [
  'caja',
  'suave',
  'cilindro',
  'esfera',
  'torno',
  'placa',
  'losa',
  'cinta',
  'prenda',
  ...PLANTS,
];
export const FINISHES = [
  'mate',
  'tela',
  'madera',
  'brillo',
  'metal',
  'acero',
  'vidrio',
  'cristal',
  'resplandor',
  'luz',
];
// Shapes drawn with points, and how many they need at least.
const POINTS = { torno: 2, placa: 3, losa: 3, cinta: 2 };
export const SIDES = ['fondo', 'frente', 'izquierda', 'derecha'];
const MAX_OBJECTS = 60,
  MAX_PARTS = 160,
  MAX_POINTS = 90;
/** Largest room side and largest custom piece (m): from a bedroom to a shopping centre. */
export const MAX_ROOM = 60,
  MAX_TALL = 20;
/** Triangles of one imported piece (18 bytes each in the project file). */
export const MAX_TRIANGLES = 20000;
const HEX = /^#[0-9a-f]{6}$/i;

const n = (description) => ({ type: 'number', description });
const obj = (properties) => ({
  type: 'object',
  properties,
  required: Object.keys(properties),
  additionalProperties: false,
});
const hex = (description) => ({ type: 'string', description: description + ' (#rrggbb)' });

/** JSON schema of a scene. `kinds`: catalogue ids Claude may reuse. */
export function sceneSchema(kinds) {
  return obj({
    nombre: { type: 'string', description: 'Nombre breve del diseño' },
    tipo: { type: 'string', description: 'Ambiente: Sala, Cocina, Dormitorio…' },
    ancho: n('Ancho interior, m'),
    fondo: n('Fondo interior, m'),
    alto: n('Altura libre, m'),
    piso: hex('Color del piso'),
    acabado_piso: obj({
      brillo: n('Reflejo del piso: 0 mate, 0.3 porcelanato, 0.6 mármol pulido'),
      losa_ancho: n('Ancho de cada baldosa, m; 0 si no se ven juntas'),
      losa_fondo: n('Fondo de cada baldosa, m; 0 si no se ven juntas'),
      junta: hex('Color de la junta'),
    }),
    paredes: obj({
      fondo: hex('Pared del fondo'),
      frente: hex('Pared detrás de la cámara'),
      izquierda: hex('Pared izquierda'),
      derecha: hex('Pared derecha'),
    }),
    aberturas: {
      type: 'array',
      items: obj({
        pared: { type: 'string', enum: SIDES },
        tipo: { type: 'string', enum: ['puerta', 'ventana'] },
        centro: n('Centro: x en fondo/frente, z en izquierda/derecha, m'),
        ancho: n('m'),
        alto: n('m'),
        antepecho: n('Altura del borde inferior; 0 en puertas, m'),
      }),
    },
    objetos: {
      type: 'array',
      items: obj({
        nombre: { type: 'string' },
        catalogo: {
          type: 'string',
          enum: ['a_medida', ...kinds],
          description: 'a_medida si hay que construirlo con piezas',
        },
        x: n('Centro en planta, m'),
        z: n('Centro en planta, m'),
        rot: n('Grados'),
        elevacion: n('Altura de su base sobre el piso, m'),
        ancho: n('m'),
        fondo: n('m'),
        alto: n('m'),
        color: hex('Color principal'),
        color2: hex('Patas, marco o segundo color'),
        piezas: {
          type: 'array',
          description: 'Vacío si se usa el catálogo',
          items: obj({
            forma: { type: 'string', enum: SHAPES },
            ancho: n('m'),
            alto: n('m'),
            fondo: n('m'),
            x: n('Centro, desde el centro del objeto, m'),
            y: n('Borde inferior, desde la base del objeto, m'),
            z: n('Centro, desde el centro del objeto; + es su frente, m'),
            rx: n('Inclinación, grados'),
            ry: n('Giro, grados'),
            rz: n('Ladeo, grados'),
            cima: n('Solo cilindro: diámetro superior ÷ inferior; 1 si es recto'),
            puntos: {
              type: 'array',
              description:
                'torno: perfil [radio, altura]; placa: contorno [x, y]; losa: contorno en planta [x, z]; cinta: recorrido en planta [x, z]; vacío en las demás',
              items: obj({ a: n('m'), b: n('m') }),
            },
            color: hex('Color'),
            acabado: { type: 'string', enum: FINISHES },
          }),
        },
      }),
    },
    camara: obj({
      x: n('m'),
      y: n('m'),
      z: n('m; puede ser mayor que el fondo'),
      mira_x: n('m'),
      mira_y: n('m'),
      mira_z: n('m'),
      fov: n('Ángulo de visión vertical, grados'),
      desplaza_x: n(
        'Lente desplazada: dónde cae el punto de mira respecto al centro, en alturas de imagen; derecha +. Normalmente 0',
      ),
      desplaza_y: n(
        'Igual en vertical; arriba +. Úsalo si las verticales son paralelas y el horizonte no está centrado',
      ),
    }),
  });
}

const num = (v, lo, hi, def) => (Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : def);
const col = (v, def) => (HEX.test(v || '') ? v.toLowerCase() : def);
const text = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

function cleanPart(p) {
  if (!SHAPES.includes(p?.forma)) return null;
  const puntos = (Array.isArray(p.puntos) ? p.puntos : [])
    .filter((q) => Number.isFinite(q?.a) && Number.isFinite(q?.b))
    .slice(0, MAX_POINTS)
    .map((q) => ({
      a: num(q.a, p.forma === 'torno' ? 0 : -MAX_ROOM, MAX_ROOM),
      b: num(q.b, -MAX_ROOM, MAX_ROOM),
    }));
  if (puntos.length < (POINTS[p.forma] || 0)) return null;
  return {
    forma: p.forma,
    ancho: num(p.ancho, 0.002, MAX_ROOM, 0.1),
    alto: num(p.alto, 0.002, MAX_TALL, 0.1),
    fondo: num(p.fondo, 0.002, MAX_ROOM, 0.1),
    x: num(p.x, -MAX_ROOM, MAX_ROOM, 0),
    y: num(p.y, -4, MAX_TALL, 0),
    z: num(p.z, -MAX_ROOM, MAX_ROOM, 0),
    rx: num(p.rx, -360, 360, 0),
    ry: num(p.ry, -360, 360, 0),
    rz: num(p.rz, -360, 360, 0),
    cima: num(p.cima, 0, 20, 1),
    puntos: POINTS[p.forma] ? puntos : [],
    color: col(p.color, '#cccccc'),
    acabado: FINISHES.includes(p.acabado) ? p.acabado : 'mate',
  };
}
export const cleanParts = (list) =>
  (Array.isArray(list) ? list : []).slice(0, MAX_PARTS).map(cleanPart).filter(Boolean);

/** Keep only what the app understands, inside sane limits; null when there is no room. */
export function cleanScene3d(s, kinds) {
  if (!s || typeof s !== 'object') return null;
  if (![s.ancho, s.fondo].every((v) => Number.isFinite(v) && v > 0)) return null;
  const ancho = num(s.ancho, 1, MAX_ROOM),
    fondo = num(s.fondo, 1, MAX_ROOM),
    alto = num(s.alto, 2, 12, 2.6),
    objetos = [];
  for (const o of (Array.isArray(s.objetos) ? s.objetos : []).slice(0, MAX_OBJECTS)) {
    const piezas = cleanParts(o?.piezas),
      known = kinds.includes(o?.catalogo);
    if (!known && !piezas.length && !o?.malla) continue;
    objetos.push({
      nombre: text(o.nombre, 60) || 'Pieza',
      catalogo: known && !piezas.length ? o.catalogo : 'a_medida',
      x: num(o.x, 0, ancho, ancho / 2),
      z: num(o.z, 0, fondo, fondo / 2),
      rot: num(o.rot, -360, 360, 0),
      elevacion: num(o.elevacion, 0, MAX_TALL, 0),
      ancho: num(o.ancho, 0.05, piezas.length ? MAX_ROOM : 12, 0.5),
      fondo: num(o.fondo, 0.05, piezas.length ? MAX_ROOM : 12, 0.5),
      alto: num(o.alto, 0.005, piezas.length ? MAX_TALL : 8, 0.5),
      color: col(o.color, '#cccccc'),
      color2: col(o.color2, '#8a6a48'),
      piezas,
    });
  }
  const p = s.paredes || {},
    c = s.camara || {},
    f = s.acabado_piso;
  return {
    nombre: text(s.nombre, 60) || 'Diseño desde imagen',
    tipo: text(s.tipo, 40) || 'Sala',
    ancho,
    fondo,
    alto,
    piso: col(s.piso, '#c49a6c'),
    acabado_piso: f
      ? {
          brillo: num(f.brillo, 0, 1, 0),
          losa_ancho: num(f.losa_ancho, 0, 10, 0),
          losa_fondo: num(f.losa_fondo, 0, 10, 0),
          junta: col(f.junta, '#b9b9b6'),
        }
      : null,
    paredes: Object.fromEntries(SIDES.map((k) => [k, col(p[k], '#f1ebe1')])),
    aberturas: (Array.isArray(s.aberturas) ? s.aberturas : [])
      .filter((a) => SIDES.includes(a?.pared) && ['puerta', 'ventana'].includes(a.tipo))
      .slice(0, 20)
      .map((a) => {
        const antepecho = a.tipo === 'puerta' ? 0 : num(a.antepecho, 0, alto - 0.2, 0.9);
        return {
          pared: a.pared,
          tipo: a.tipo,
          centro: num(a.centro, 0, MAX_ROOM, 1),
          ancho: num(a.ancho, 0.3, MAX_ROOM, 1),
          antepecho,
          alto: num(a.alto, 0.1, alto - antepecho, Math.min(1.2, alto - antepecho)),
        };
      }),
    objetos,
    camara: {
      x: num(c.x, -10, MAX_ROOM + 10, ancho / 2),
      y: num(c.y, 0.2, 10, 1.5),
      z: num(c.z, -10, MAX_ROOM + 15, fondo + 1),
      mira_x: num(c.mira_x, 0, ancho, ancho / 2),
      mira_y: num(c.mira_y, 0, alto, 1),
      mira_z: num(c.mira_z, 0, fondo, 0),
      fov: num(c.fov, 15, 100, 50),
      desplaza_x: num(c.desplaza_x, -1, 1, 0),
      desplaza_y: num(c.desplaza_y, -1, 1, 0),
    },
  };
}

/** Colour that covers the most volume of a custom piece: the one the user can change. */
function mainColor(parts) {
  const sum = {};
  for (const p of parts) sum[p.color] = (sum[p.color] || 0) + p.ancho * p.alto * p.fondo;
  return Object.entries(sum).sort((a, b) => b[1] - a[1])[0]?.[0] || '#cccccc';
}

const MARGIN = 1,
  WALL = 0.12;
/**
 * A whole project (saved-file format) from a clean scene. Pieces stay exactly where the
 * picture has them: no furnishing rules here. `meshes`: { name: item } from meshItem(),
 * which replace the objects with that name (pieces modelled in 3D Builds).
 */
export function sceneToProject(s, meshes = {}) {
  const W = s.ancho + 2 * MARGIN,
    D = s.fondo + 2 * MARGIN,
    P = (x, z) => ({ x: (x + MARGIN) / W, y: (z + MARGIN) / D }),
    h = WALL / 2,
    walls = [];
  const ends = {
    fondo: [(t) => P(t, -h), s.ancho],
    frente: [(t) => P(t, s.fondo + h), s.ancho],
    izquierda: [(t) => P(-h, t), s.fondo],
    derecha: [(t) => P(s.ancho + h, t), s.fondo],
  };
  for (const side of SIDES) {
    const [at, L] = ends[side],
      color = s.paredes[side];
    let t = -h;
    const add = (t1, type, extra = {}) => {
      if (t1 - t > 0.02) walls.push({ a: at(t), b: at(t1), type, color, ...extra });
      t = Math.max(t, t1);
    };
    for (const o of s.aberturas
      .filter((a) => a.pared === side)
      .sort((a, b) => a.centro - b.centro)) {
      const from = Math.max(t, o.centro - o.ancho / 2, 0),
        to = Math.min(L, o.centro + o.ancho / 2);
      if (to - from < 0.2) continue;
      add(from, 'wall');
      add(to, o.tipo === 'puerta' ? 'door' : 'window', {
        openHeight: o.alto,
        ...(o.tipo === 'ventana' ? { sill: o.antepecho } : {}),
      });
    }
    add(L + h, 'wall');
  }
  const has = (o) => Object.hasOwn(meshes, o.nombre),
    built = s.objetos.filter((o) => o.catalogo !== 'a_medida' || o.piezas.length || has(o));
  const items = built.map((o, i) => {
    const base = {
      id: 'e' + i,
      ...P(o.x, o.z),
      rot: o.rot,
      w: o.ancho,
      d: o.fondo,
      h: o.alto,
      name: o.nombre,
      ...(o.elevacion ? { elev: o.elevacion } : {}),
    };
    const m = has(o) ? meshes[o.nombre] : null;
    if (m) return { ...base, kind: 'custom', w: m.w, d: m.d, h: m.h, base: m.base, mesh: m.mesh };
    if (o.catalogo !== 'a_medida')
      return { ...base, kind: o.catalogo, color: o.color, color2: o.color2 };
    return {
      ...base,
      kind: 'custom',
      base: [o.ancho, o.fondo, o.alto],
      main: mainColor(o.piezas),
      parts: o.piezas,
    };
  });
  const c = s.camara,
    mid = P(s.ancho / 2, s.fondo / 2);
  return {
    version: 2,
    name: s.nombre,
    width: W,
    ratio: D / W,
    height: s.alto,
    thickness: WALL,
    material: '#e5e7df',
    floorColor: '#cfb792',
    walls,
    features: [],
    image: null,
    filename: s.nombre,
    roomTags: [{ ...mid, name: s.tipo }],
    items,
    finishes: [{ ...mid, floor: s.piso, wall: s.paredes.fondo }],
    interiorStyle: 'calido',
    // Interior lighting and floor finish (viewer.mjs): only in designs copied from a picture.
    ...(s.acabado_piso
      ? {
          look: {
            gloss: s.acabado_piso.brillo,
            tile: [s.acabado_piso.losa_ancho, s.acabado_piso.losa_fondo],
            // The joints are counted from the back left corner of the room.
            origin: [MARGIN - W / 2, MARGIN - D / 2],
            joint: s.acabado_piso.junta,
          },
        }
      : {}),
    // Camera of the picture, in the axes of the 3D view (metres from the sheet's centre).
    shot: {
      pos: [c.x + MARGIN - W / 2, c.y, c.z + MARGIN - D / 2],
      target: [c.mira_x + MARGIN - W / 2, c.mira_y, c.mira_z + MARGIN - D / 2],
      fov: c.fov,
      ...(c.desplaza_x || c.desplaza_y ? { shift: [c.desplaza_x, c.desplaza_y] } : {}),
    },
  };
}
export const validLook = (k) =>
  !!k &&
  Number.isFinite(k.gloss) &&
  k.gloss >= 0 &&
  k.gloss <= 1 &&
  [k.tile, k.origin].every(
    (a) => Array.isArray(a) && a.length === 2 && a.every((v) => Number.isFinite(v)),
  ) &&
  k.tile.every((v) => v >= 0 && v <= 10) &&
  HEX.test(k.joint);

// --- Meshes (STL from 3D Builds or any CAD) ---------------------------------------------------

/** Triangles of an STL (binary or text) as a Float32Array, 9 numbers each. */
export function parseSTL(buffer) {
  const bytes = new Uint8Array(buffer),
    view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length >= 84) {
    const count = view.getUint32(80, true);
    if (count && bytes.length === 84 + count * 50) {
      const out = new Float32Array(count * 9);
      for (let t = 0; t < count; t++)
        for (let k = 0; k < 9; k++) out[t * 9 + k] = view.getFloat32(96 + t * 50 + k * 4, true);
      return out;
    }
  }
  const out = [],
    re = /vertex\s+(\S+)\s+(\S+)\s+(\S+)/g,
    txt = new TextDecoder().decode(bytes);
  for (let m; (m = re.exec(txt));) out.push(+m[1], +m[2], +m[3]);
  if (!out.length || out.length % 9) throw Error('El archivo STL no es válido.');
  return new Float32Array(out);
}

const toBase64 = (bytes) => {
  let s = '';
  for (let i = 0; i < bytes.length; i += 8192)
    s += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(s);
};
const fromBase64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

/**
 * One piece from STL bodies that share their axes: [{ buffer, color, finish }]. CAD axes
 * (Z up, front towards -Y) become ours (Y up, front +Z); the piece is centred on its
 * footprint and stands on the floor. `unit`: metres per STL unit; by default millimetres,
 * unless the piece would be smaller than a few centimetres (then it was in metres).
 */
export function meshItem(bodies, { name = 'Pieza 3D', unit } = {}) {
  const parsed = bodies.map((b) => ({ ...b, tris: parseSTL(b.buffer) }));
  const total = parsed.reduce((k, b) => k + b.tris.length / 9, 0);
  if (total > MAX_TRIANGLES)
    throw Error(
      `La pieza tiene ${total} triángulos y el máximo es ${MAX_TRIANGLES}. Expórtala con menos detalle.`,
    );
  const lo = [Infinity, Infinity, Infinity],
    hi = [-Infinity, -Infinity, -Infinity];
  for (const { tris } of parsed)
    for (let i = 0; i < tris.length; i++) {
      if (!Number.isFinite(tris[i])) throw Error('El archivo STL no es válido.');
      lo[i % 3] = Math.min(lo[i % 3], tris[i]);
      hi[i % 3] = Math.max(hi[i % 3], tris[i]);
    }
  const span = lo.map((v, i) => hi[i] - v),
    biggest = Math.max(...span),
    k = unit || (biggest < 12 ? 1 : 0.001),
    w = span[0] * k,
    d = span[1] * k,
    h = span[2] * k;
  if (!(w >= 0.01 && d >= 0.005 && h >= 0.005) || Math.max(w, d) > 12 || h > 8)
    throw Error('El tamaño de la pieza no es razonable. Revisa sus unidades (milímetros).');
  // 16-bit coordinates over the bounding box: a third of the size, precise to 0.1 mm.
  const q = (v, i) => Math.round(((v - lo[i]) / (span[i] || 1)) * 65535);
  const mesh = parsed.map(({ tris, color, finish }) => {
    const out = new Uint8Array(tris.length * 2),
      dv = new DataView(out.buffer);
    for (let i = 0; i < tris.length; i += 3) {
      dv.setUint16(i * 2, q(tris[i], 0), true);
      dv.setUint16(i * 2 + 2, q(tris[i + 2], 2), true);
      dv.setUint16(i * 2 + 4, 65535 - q(tris[i + 1], 1), true);
    }
    return {
      data: toBase64(out),
      color: col(color, '#cccccc'),
      finish: FINISHES.includes(finish) ? finish : 'mate',
    };
  });
  return { kind: 'custom', name: text(name, 60) || 'Pieza 3D', w, d, h, base: [w, d, h], mesh };
}

/** Vertex positions (metres) of one stored mesh body. */
export function meshPositions(body, [w, d, h]) {
  const b = fromBase64(body.data),
    dv = new DataView(b.buffer),
    out = new Float32Array(b.length / 2),
    size = [w, h, d],
    off = [-w / 2, 0, -d / 2];
  for (let i = 0; i < out.length; i++)
    out[i] = off[i % 3] + (dv.getUint16(i * 2, true) / 65535) * size[i % 3];
  return out;
}

/** True when the custom part of a saved item is well formed. */
export function validCustom(it) {
  const dims = (a) =>
    Array.isArray(a) &&
    a.length === 3 &&
    a.every((v) => Number.isFinite(v) && v >= 0.005 && v <= MAX_ROOM);
  if (!dims(it.base) || (it.main != null && !HEX.test(it.main))) return false;
  if (it.mesh != null) {
    if (!Array.isArray(it.mesh) || !it.mesh.length || it.mesh.length > 60) return false;
    let chars = 0;
    for (const b of it.mesh) {
      if (
        typeof b?.data !== 'string' ||
        b.data.length % 24 ||
        !/^[A-Za-z0-9+/]+$/.test(b.data) ||
        !HEX.test(b.color) ||
        !FINISHES.includes(b.finish)
      )
        return false;
      chars += b.data.length;
    }
    return chars <= MAX_TRIANGLES * 24;
  }
  return (
    Array.isArray(it.parts) &&
    it.parts.length > 0 &&
    it.parts.length <= MAX_PARTS &&
    cleanParts(it.parts).length === it.parts.length
  );
}
export function validShot(s) {
  const v = (a) =>
    Array.isArray(a) && a.length === 3 && a.every((x) => Number.isFinite(x) && Math.abs(x) < 300);
  const shift =
    s?.shift == null ||
    (Array.isArray(s.shift) &&
      s.shift.length === 2 &&
      s.shift.every((x) => Number.isFinite(x) && Math.abs(x) <= 1));
  return (
    !!s && v(s.pos) && v(s.target) && Number.isFinite(s.fov) && s.fov >= 10 && s.fov <= 120 && shift
  );
}
