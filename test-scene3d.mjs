// Faithful scenes: schema, cleaning, project from a scene, STL pieces, and Claude's endpoint
// with a fake client.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { findRooms, validateProject } from './dist/geometry.mjs';
import { validateInterior, itemList } from './dist/interior.mjs';
import { CATALOG, buildItem } from './dist/furniture3d.mjs';
import * as THREE from './dist/vendor/three.js';
import {
  sceneSchema,
  cleanScene3d,
  sceneToProject,
  meshItem,
  parseSTL,
  MAX_TRIANGLES,
  PLANTS,
} from './dist/scene3d.mjs';
import { closed, MODEL } from './worker/claude.js';
import worker from './worker/index.js';

const SITE = 'https://plano-vivo.fleremiasflemin.workers.dev',
  KINDS = Object.keys(CATALOG);
const close = (a, b, e = 0.002) => assert.ok(Math.abs(a - b) < e, `${a} ≈ ${b}`);
const boxOf = (it) => new THREE.Box3().setFromObject(buildItem(it));

/** Binary STL with one triangle per face corner set, from a list of triangles. */
function stl(tris) {
  const b = new ArrayBuffer(84 + tris.length * 50),
    v = new DataView(b);
  v.setUint32(80, tris.length, true);
  tris.forEach((t, i) => t.flat().forEach((n, k) => v.setFloat32(96 + i * 50 + k * 4, n, true)));
  return b;
}

export async function runSceneTests() {
  const raw = JSON.parse(readFileSync(new URL('./fixtures/escena-sala.json', import.meta.url)));

  // Every object of the schema is closed and lists all its keys (structured outputs).
  const walk = (s) => {
    if (!s || typeof s !== 'object') return;
    if (s.type === 'object') {
      assert.equal(s.additionalProperties, false);
      assert.deepEqual(s.required, Object.keys(s.properties));
    }
    Object.values(s).forEach(walk);
  };
  walk(sceneSchema(KINDS));
  assert.equal(closed({ type: 'object', properties: {} }).additionalProperties, false);

  // The project keeps the measurements, the openings and the exact place of each piece.
  const scene = cleanScene3d(raw, KINDS),
    p = validateInterior(validateProject(sceneToProject(scene))),
    D = p.width * p.ratio;
  assert.equal(p.items.length, raw.objetos.length);
  const rooms = findRooms(p.walls, p.width, D, p.thickness);
  assert.equal(rooms.length, 1);
  assert.ok(Math.abs(rooms[0].area - raw.ancho * raw.fondo) < 1, rooms[0].area);
  assert.equal(p.walls.filter((w) => w.type === 'window').length, 1);
  assert.equal(p.walls.filter((w) => w.type === 'door').length, 1);
  p.items.forEach((it, i) => {
    close(it.x * p.width - 1, raw.objetos[i].x);
    close(it.y * D - 1, raw.objetos[i].z);
  });
  assert.equal(itemList(p.items, rooms, p.roomTags)[1].name, 'Sofá verde');
  // The page's selects must offer these colours, or the saved project could not reopen.
  const page = readFileSync(new URL('./dist/index.html', import.meta.url), 'utf8');
  for (const c of [p.material, p.floorColor]) assert.ok(page.includes(`value="${c}"`), c);
  // Every piece builds, about the size the scene says, standing on its base.
  for (const it of p.items) {
    const b = boxOf(it),
      s = b.getSize(new THREE.Vector3());
    assert.ok(s.x < it.w + 0.15 && s.z < it.d + 0.15 && s.y < it.h + 0.15, it.name);
    assert.ok(b.min.y > -0.05, it.name);
  }

  // Nonsense from the model is dropped or limited; an unknown shape never reaches the viewer.
  const odd = cleanScene3d(
    {
      ancho: 900,
      fondo: 4,
      objetos: [
        { nombre: 'x', catalogo: 'nave', piezas: [{ forma: 'hipercubo' }] },
        { nombre: 'y', catalogo: 'sofa', x: 1e9, z: NaN, color: 'red' },
      ],
    },
    KINDS,
  );
  assert.equal(odd.ancho, 60);
  assert.equal(odd.objetos.length, 1);
  assert.equal(odd.objetos[0].x, 60);
  assert.equal(odd.objetos[0].color, '#cccccc');
  assert.equal(cleanScene3d({ fondo: 3 }, KINDS), null);
  validateInterior(validateProject(sceneToProject(odd)));

  // STL in millimetres, Z up, front -Y → metres, Y up, front +Z, standing on the floor.
  const tris = [
    [
      [100, 50, 10],
      [900, 50, 10],
      [100, 450, 10],
    ],
    [
      [100, 50, 10],
      [900, 50, 10],
      [500, 50, 710],
    ],
  ];
  const m = meshItem([{ buffer: stl(tris), color: '#c8742c', finish: 'tela' }], { name: 'Silla' });
  close(m.w, 0.8);
  close(m.d, 0.4);
  close(m.h, 0.7);
  const b = boxOf(m);
  close(b.min.y, 0);
  close(b.max.y, 0.7);
  close(b.max.x, 0.4);
  const top = buildItem(m).children[0].children[0].geometry.attributes.position;
  let k = 0;
  for (let i = 0; i < top.count; i++) if (top.getY(i) > top.getY(k)) k = i;
  close(top.getZ(k), 0.2); // the tip was on the front (-Y)
  const ascii =
    'solid a\nfacet normal 0 0 1\nouter loop\nvertex 0 0 0\nvertex 1 0 0\nvertex 0 1 1\nendloop\nendfacet\nendsolid';
  assert.equal(parseSTL(new TextEncoder().encode(ascii)).length, 9);
  assert.throws(() => parseSTL(new TextEncoder().encode('nada')), /STL/);
  assert.throws(
    () => meshItem([{ buffer: stl(Array(MAX_TRIANGLES + 1).fill(tris[0])) }]),
    /triángulos/,
  );
  const sofa = raw.objetos[1].nombre,
    withMesh = sceneToProject(scene, { [sofa]: m });
  assert.equal(withMesh.items[1].mesh.length, 1);
  validateInterior(withMesh);
  const bad = structuredClone(withMesh);
  bad.items[1].mesh[0].data = '<script>';
  assert.throws(() => validateInterior(bad));

  // Large scenes: curves, plants, shifted lens and polished floor survive the round trip.
  const pt = (a, b) => ({ a, b }),
    piece = (forma, extra) => ({
      forma,
      ancho: 1,
      alto: 2,
      fondo: 0.5,
      color: '#4b7a1c',
      ...extra,
    }),
    mall = cleanScene3d(
      {
        ancho: 24,
        fondo: 48,
        alto: 4.4,
        piso: '#d3d8e2',
        acabado_piso: { brillo: 0.5, losa_ancho: 0.8, losa_fondo: 1.6, junta: '#b4b4b4' },
        camara: {
          x: 7,
          y: 1.65,
          z: 47,
          mira_x: 7,
          mira_y: 1.65,
          mira_z: 5,
          fov: 77,
          desplaza_y: 0.2,
        },
        objetos: [
          {
            nombre: 'Curvas',
            piezas: [
              piece('losa', { alto: 0.1, puntos: [pt(-3, -3), pt(3, -3), pt(0, 3)] }),
              piece('cinta', { fondo: 0.1, puntos: [pt(-2, 0), pt(0, 1), pt(2, 0)] }),
              piece('cinta', { puntos: [pt(0, 0)] }),
            ],
          },
          ...PLANTS.concat('prenda').map((f) => ({ nombre: f, piezas: [piece(f)] })),
        ],
      },
      KINDS,
    );
  const big = JSON.parse(JSON.stringify(sceneToProject(mall)));
  validateInterior(validateProject(big));
  assert.equal(big.items[0].parts.length, 2, 'a ribbon needs two points');
  assert.deepEqual(big.look.tile, [0.8, 1.6]);
  assert.deepEqual(big.shot.shift, [0, 0.2]);
  assert.equal(p.look, undefined, 'older scenes keep their light');
  for (const it of big.items) {
    const size = boxOf(it).getSize(new THREE.Vector3());
    assert.ok(size.y > 0.8 && size.y < 3.2, `${it.name} ${size.y}`);
    buildItem(it).traverse((o) => {
      if (o.isMesh) assert.ok(o.geometry.attributes.position.array.every(Number.isFinite), it.name);
    });
  }
  for (const wrong of [{ gloss: 2 }, { tile: [1] }, { joint: 'red' }])
    assert.throws(() => validateInterior({ ...big, look: { ...big.look, ...wrong } }));

  // Endpoint: Claude gets the picture; a correction also gets the capture and the scene.
  const sent = [];
  let used = 0,
    stop = 'end_turn';
  const env = {
    CLAUDE_MAX_DIA: '3',
    ANTHROPIC_API_KEY: 'prueba',
    CLAUDE: {
      beta: {
        messages: {
          stream: (req) => {
            sent.push(req);
            return {
              finalMessage: async () => ({
                stop_reason: stop,
                content: [{ type: 'thinking' }, { type: 'text', text: JSON.stringify(raw) }],
              }),
            };
          },
        },
      },
    },
    DB: {
      prepare: () => ({ bind: () => ({ first: async () => ({ pedidos: ++used }) }) }),
    },
  };
  const post = async (body, e = env) => {
    const r = await worker.fetch(
      new Request(SITE + '/api/ia/imagen', {
        method: 'POST',
        headers: { Origin: SITE, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      }),
      e,
    );
    return JSON.parse(await r.text());
  };
  const imagen = 'data:image/jpeg;base64,aGVsbG8=';
  const first = await post({ imagen });
  assert.equal(first.escena.objetos.length, raw.objetos.length);
  assert.equal(sent[0].model, MODEL);
  assert.equal(sent[0].messages[0].content.filter((c) => c.type === 'image').length, 1);
  await post({ imagen, escena: first.escena, captura: imagen, nota: 'patas negras' });
  assert.equal(sent[1].messages[0].content.filter((c) => c.type === 'image').length, 2);
  assert.match(JSON.stringify(sent[1].messages), /patas negras/);
  stop = 'refusal';
  assert.match((await post({ imagen })).error, /No pude/);
  assert.match((await post({ imagen })).error, /límite/);
  assert.equal(sent.length, 3, 'nothing is sent past the daily limit');
  assert.match((await post({ imagen: 'http://x/y.jpg' })).error, /imagen/);
  assert.match((await post({ imagen }, { AI: {} })).error, /conectado/);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await runSceneTests();
  console.log('ok');
}
