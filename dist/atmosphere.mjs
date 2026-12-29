// Interior light for designs copied from a picture: soft light from every side, a floor with
// tile joints and blurred reflections, contact shadows and glow around the lamps. The viewer
// loads it only when the project has a `look` (scene3d.mjs).
import * as THREE from './vendor/three.js';
import {
  EffectComposer,
  RenderPass,
  GTAOPass,
  UnrealBloomPass,
  OutputPass,
  ShaderPass,
} from './vendor/postfx.js';

/** Surroundings that surfaces reflect: a bright, warm hall with light panels. */
function hall(renderer) {
  const room = new THREE.Scene(),
    add = (w, h, d, x, y, z, color, power, side = THREE.FrontSide) => {
      const m = new THREE.Mesh(
        new THREE.BoxGeometry(w, h, d),
        new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power), side }),
      );
      m.position.set(x, y, z);
      room.add(m);
    };
  add(24, 9, 24, 0, 3, 0, '#efe2d2', 0.3, THREE.BackSide);
  add(24, 0.1, 24, 0, -1.4, 0, '#e9e7e4', 0.35);
  for (const x of [-7, 0, 7]) add(1.4, 0.1, 18, x, 7.3, 0, '#fff4e2', 3.2);
  add(0.1, 5, 14, 11.8, 2.5, 0, '#ffd9ab', 0.9);
  add(0.1, 5, 14, -11.8, 2.5, 0, '#ffd9ab', 0.9);
  add(12, 5, 0.1, 0, 2.5, -11.8, '#eaf4ff', 1.3);
  const pmrem = new THREE.PMREMGenerator(renderer),
    texture = pmrem.fromScene(room, 0.03).texture;
  pmrem.dispose();
  room.traverse((o) => {
    o.geometry?.dispose();
    o.material?.dispose();
  });
  return texture;
}

export function createAtmosphere(renderer, scene, camera) {
  const env = hall(renderer),
    mirrorCamera = new THREE.PerspectiveCamera(),
    mirror = new THREE.WebGLRenderTarget(1024, 1024, {
      type: THREE.HalfFloatType,
      generateMipmaps: true,
      minFilter: THREE.LinearMipmapLinearFilter,
    }),
    composer = new EffectComposer(
      renderer,
      new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 }),
    ),
    occlusion = new GTAOPass(scene, camera, 4, 4),
    bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), 0.32, 0.6, 1.1),
    uniforms = {
      tMirror: { value: mirror.texture },
      mirrorMatrix: { value: new THREE.Matrix4() },
      gloss: { value: 0 },
      tile: { value: new THREE.Vector4() },
      joint: { value: new THREE.Color() },
    };
  occlusion.updateGtaoMaterial({ radius: 0.45, distanceExponent: 1.4, thickness: 1.2, scale: 1.1 });
  occlusion.blendIntensity = 0.85;
  // Glass, lamps and labels neither cast nor receive contact shadows.
  occlusion.overrideVisibility = function () {
    scene.traverse((o) => {
      this._visibilityCache.set(o, o.visible);
      if (o.isPoints || o.isLine || (o.isMesh && o.material.transparent)) o.visible = false;
    });
  };
  composer.addPass(new RenderPass(scene, camera));
  composer.addPass(occlusion);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  // Photographic finish: deeper shadows and a little more colour.
  composer.addPass(
    new ShaderPass({
      uniforms: { tDiffuse: { value: null } },
      vertexShader:
        'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform sampler2D tDiffuse; varying vec2 vUv;
        void main() {
          vec4 t = texture2D(tDiffuse, vUv);
          vec3 c = clamp(t.rgb, 0.0, 1.0);
          c = mix(c, c * c * (3.0 - 2.0 * c), 0.45);
          c = mix(vec3(dot(c, vec3(0.3, 0.59, 0.11))), c, 1.12);
          gl_FragColor = vec4(c, t.a);
        }`,
    }),
  );
  let floors = [];

  /** Give a floor material its joints and its reflection. */
  function dressFloor(material) {
    material.roughness = 0.5;
    material.envMapIntensity = 0.75;
    material.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, uniforms);
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vFloor;')
        .replace(
          '#include <begin_vertex>',
          '#include <begin_vertex>\nvFloor = (modelMatrix * vec4(position, 1.0)).xyz;',
        );
      s.fragmentShader = s.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          varying vec3 vFloor;
          uniform sampler2D tMirror;
          uniform mat4 mirrorMatrix;
          uniform float gloss;
          uniform vec4 tile;
          uniform vec3 joint;
          float tileHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }`,
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          float seam = 0.0;
          if (tile.x > 0.0 && tile.y > 0.0) {
            vec2 g = (vFloor.xz - tile.zw) / tile.xy;
            vec2 away = abs(fract(g - 0.5) - 0.5) * tile.xy;
            vec2 px = fwidth(vFloor.xz) * 0.75;
            vec2 line = (1.0 - smoothstep(vec2(0.002), vec2(0.002) + px, away)) * clamp(0.004 / px, 0.0, 1.0);
            seam = max(line.x, line.y);
            diffuseColor.rgb *= 0.985 + 0.03 * tileHash(floor(g));
            diffuseColor.rgb = mix(diffuseColor.rgb, joint, seam);
          }`,
        )
        .replace(
          '#include <opaque_fragment>',
          `if (gloss > 0.0) {
            vec4 q = mirrorMatrix * vec4(vFloor, 1.0);
            vec2 uv = q.xy / q.w;
            float dist = length(cameraPosition - vFloor);
            // Honed stone smears what it reflects, above all vertically.
            vec3 r = vec3(0.0);
            float sum = 0.0;
            for (int i = -4; i <= 4; i++) {
              float k = float(i) / 4.0, w = exp(-2.5 * k * k);
              r += w * textureLod(tMirror, uv + vec2(0.0, k * 0.045), 3.2).rgb;
              r += w * 0.5 * textureLod(tMirror, uv + vec2(0.012, k * 0.045), 4.0).rgb;
              r += w * 0.5 * textureLod(tMirror, uv - vec2(0.012, k * 0.045), 4.0).rgb;
              sum += 2.0 * w;
            }
            r = min(r / sum, vec3(1.25));
            float facing = clamp(normalize(cameraPosition - vFloor).y, 0.0, 1.0);
            float f = gloss * (0.1 + 0.9 * pow(1.0 - facing, 1.8)) * (1.0 - 0.6 * seam);
            outgoingLight = mix(outgoingLight, r, clamp(f, 0.0, 0.85));
          }
          #include <opaque_fragment>`,
        );
    };
  }
  const clip = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.004),
    toUv = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1),
    flip = new THREE.Matrix4().makeScale(1, -1, 1);
  /** The scene seen from under the floor, which is what the floor reflects. */
  function renderMirror() {
    // View of the camera reflected on y = 0: view · flip. It turns the winding around, so the
    // picture is flipped in x too, and the lookup matrix undoes it.
    mirrorCamera.matrixAutoUpdate = false;
    mirrorCamera.matrixWorldAutoUpdate = false;
    const flipX = new THREE.Matrix4().makeScale(-1, 1, 1);
    mirrorCamera.matrixWorld.copy(flip).multiply(camera.matrixWorld).multiply(flipX);
    mirrorCamera.matrixWorldInverse.copy(mirrorCamera.matrixWorld).invert();
    mirrorCamera.projectionMatrix.copy(camera.projectionMatrix);
    mirrorCamera.projectionMatrix.elements[8] *= -1;
    mirrorCamera.projectionMatrixInverse.copy(mirrorCamera.projectionMatrix).invert();
    uniforms.mirrorMatrix.value
      .copy(toUv)
      .multiply(mirrorCamera.projectionMatrix)
      .multiply(mirrorCamera.matrixWorldInverse);
    const shadows = renderer.shadowMap.autoUpdate,
      planes = renderer.clippingPlanes,
      tone = renderer.toneMapping;
    for (const f of floors) f.visible = false;
    renderer.shadowMap.autoUpdate = false;
    renderer.clippingPlanes = [clip];
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.setRenderTarget(mirror);
    renderer.clear();
    renderer.render(scene, mirrorCamera);
    renderer.setRenderTarget(null);
    renderer.toneMapping = tone;
    renderer.clippingPlanes = planes;
    renderer.shadowMap.autoUpdate = shadows;
    for (const f of floors) f.visible = true;
  }
  /** Wood grain without textures: fine streaks along the height of the piece. */
  function grain(material) {
    const m = material.clone();
    m.onBeforeCompile = (s) => {
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vWood;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWood = position;');
      s.fragmentShader = s.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          varying vec3 vWood;
          float wHash(vec3 p) { return fract(sin(dot(p, vec3(12.99, 78.23, 37.72))) * 43758.5453); }
          float wNoise(vec3 p) {
            vec3 i = floor(p), f = fract(p);
            f = f * f * (3.0 - 2.0 * f);
            return mix(
              mix(mix(wHash(i), wHash(i + vec3(1, 0, 0)), f.x), mix(wHash(i + vec3(0, 1, 0)), wHash(i + vec3(1, 1, 0)), f.x), f.y),
              mix(mix(wHash(i + vec3(0, 0, 1)), wHash(i + vec3(1, 0, 1)), f.x), mix(wHash(i + vec3(0, 1, 1)), wHash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
          }`,
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          float fine = wNoise(vWood * vec3(90.0, 5.0, 90.0)), wide = wNoise(vWood * vec3(14.0, 1.5, 14.0));
          diffuseColor.rgb *= 0.8 + 0.24 * fine + 0.2 * wide;`,
        );
    };
    return m;
  }
  /** Pool of light that a round lamp close to the floor leaves on it. */
  function halo(lamp) {
    const b = new THREE.Box3().setFromObject(lamp),
      s = b.getSize(new THREE.Vector3()),
      c = b.getCenter(new THREE.Vector3());
    if (b.min.y > 0.3 || Math.min(s.x, s.z) < 0.6 || Math.min(s.x, s.z) / Math.max(s.x, s.z) < 0.6)
      return null;
    const reach = 0.75,
      m = new THREE.Mesh(
        new THREE.PlaneGeometry(s.x + 2 * reach, s.z + 2 * reach),
        new THREE.ShaderMaterial({
          transparent: true,
          depthWrite: false,
          uniforms: {
            color: { value: lamp.material.color.clone() },
            half_: { value: new THREE.Vector2(s.x / 2, s.z / 2) },
          },
          vertexShader:
            'varying vec2 p; void main() { p = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
          fragmentShader: `varying vec2 p; uniform vec3 color; uniform vec2 half_;
            void main() {
              float d = (length(p / half_) - 1.0) * min(half_.x, half_.y);
              float k = d < 0.0 ? 1.0 : exp(-d * 6.5) * smoothstep(0.72, 0.3, d);
              gl_FragColor = vec4(color * vec3(1.5, 1.08, 0.7), k * 0.9);
            }`,
        }),
      );
    m.rotation.x = -Math.PI / 2;
    m.position.set(c.x, 0.006, c.z);
    m.name = 'Halo de luz';
    return m;
  }
  return {
    env,
    halo,
    dressFloor,
    grain,
    configure(look, floorMeshes) {
      floors = floorMeshes;
      uniforms.gloss.value = look.gloss;
      uniforms.tile.value.set(...look.tile, ...look.origin);
      uniforms.joint.value.set(look.joint);
    },
    setSize(w, h, ratio) {
      composer.setPixelRatio(ratio);
      composer.setSize(w, h);
    },
    render() {
      if (uniforms.gloss.value > 0) renderMirror();
      composer.render();
    },
  };
}
