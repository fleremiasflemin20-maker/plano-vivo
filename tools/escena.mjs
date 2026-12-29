// Turns a scene written by Claude Code into a project that Plano Vivo opens with «Abrir».
//   node tools/escena.mjs escena.json [proyecto.json]
// Scene format: dist/scene3d.mjs (sceneSchema); example: fixtures/escena-sala.json.
// A piece modelled in 3D Builds goes in its object as
//   "malla": [{ "archivo": "sillon-tela.stl", "color": "#c8742c", "acabado": "tela" }, …]
// with one STL per material, all exported with the same origin (paths relative to the scene).
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { CATALOG } from '../dist/furniture3d.mjs';
import { validateProject } from '../dist/geometry.mjs';
import { validateInterior } from '../dist/interior.mjs';
import { cleanScene3d, sceneToProject, meshItem } from '../dist/scene3d.mjs';

const [input, output = input?.replace(/\.json$/i, '') + '.plano-vivo.json'] = process.argv.slice(2);
if (!input) {
  console.error('Uso: node tools/escena.mjs escena.json [proyecto.json]');
  process.exit(1);
}
const raw = JSON.parse(readFileSync(input, 'utf8')),
  scene = cleanScene3d(raw, Object.keys(CATALOG));
if (!scene) throw Error('La escena necesita ancho y fondo en metros.');
const meshes = {};
for (const o of raw.objetos || []) {
  if (!o.malla?.length || Object.hasOwn(meshes, o.nombre)) continue;
  const m = (meshes[o.nombre] = meshItem(
    o.malla.map((b) => ({
      buffer: readFileSync(resolve(dirname(input), b.archivo)),
      color: b.color,
      finish: b.acabado,
    })),
    { name: o.nombre, unit: o.unidad },
  ));
  const cm = (v) => Math.round(v * 100);
  console.log(`${o.nombre}: ${cm(m.w)} × ${cm(m.d)} × ${cm(m.h)} cm (malla)`);
  if ([m.w - o.ancho, m.d - o.fondo, m.h - o.alto].some((v) => Math.abs(v) > 0.05))
    console.warn(`  Aviso: la escena pide ${cm(o.ancho)} × ${cm(o.fondo)} × ${cm(o.alto)} cm.`);
}
const project = validateInterior(validateProject(sceneToProject(scene, meshes)));
const lost = (raw.objetos || []).length - project.items.length;
if (lost) console.warn(`Aviso: ${lost} objetos sin catálogo, piezas ni malla se omitieron.`);
writeFileSync(output, JSON.stringify(project));
console.log(`${output}: ${project.items.length} objetos. Ábrelo en Plano Vivo con «Abrir».`);
