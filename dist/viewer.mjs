import * as THREE from './vendor/three.js';
import { nearest, FURNITURE } from './geometry.mjs';
import { buildItem, setGlow } from './furniture3d.mjs';
import { blocked as walkBlocked, move as walkMove, roomSpot as walkRoomSpot } from './walk.mjs';
const CUT = 1.15; // cutaway wall height (m)
export function createViewer(container, onStatus) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#e8eeea');
  const camera = new THREE.PerspectiveCamera(42, 1, 0.03, 1500),
    renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.2;
  container.appendChild(renderer.domElement);
  const sky = new THREE.HemisphereLight(0xffffff, 0x97a48e, 2);
  scene.add(sky);
  const sun = new THREE.DirectionalLight(0xfff8ed, 3);
  sun.position.set(-7, 16, 10);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.0004;
  scene.add(sun);
  const group = new THREE.Group();
  group.name = 'Plano Vivo';
  scene.add(group);
  let model = null,
    walking = false,
    yaw = 0.65,
    pitch = 0.85,
    radius = 20,
    lookPitch = 0,
    drag = null,
    position = new THREE.Vector3(),
    keys = {},
    floorTexture = null,
    decals = [],
    ghost = false,
    // Cutaway: in the orbit view walls are cut low (with a dark cap) so the furniture shows;
    // the walk always uses the real height.
    cutaway = false,
    // Fixed camera { pos, target, fov }: the view of the picture a design was copied from.
    shot = null,
    // Interior light and polished floor (atmosphere.mjs), loaded the first time they are needed.
    atmosphere = null,
    loading = null,
    dirty = true,
    placing = null,
    onPlace = null,
    onSelect = null;
  const raycaster = new THREE.Raycaster();
  const mat = (color) => new THREE.MeshStandardMaterial({ color, roughness: 0.82 });
  function box(w, h, d, x, y, z, material, rotation = 0, name = '') {
    if (w <= 0 || h <= 0 || d <= 0) return;
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
    mesh.position.set(x, y, z);
    mesh.rotation.y = rotation;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.name = name;
    group.add(mesh);
    return mesh;
  }
  function rebuild(data) {
    model = data;
    dirty = true;
    if (data.look && !atmosphere) loadAtmosphere();
    const inside = !!(data.look && atmosphere),
      floors = [];
    light(inside);
    cutaway = !!data.cutaway && !shot;
    while (group.children.length) {
      const child = group.children[0];
      group.remove(child);
      // Furniture groups share cached materials (furniture3d.mjs): free only their geometry.
      if (child.isGroup) {
        child.traverse((o) => o.geometry?.dispose());
        continue;
      }
      child.geometry?.dispose();
      if (Array.isArray(child.material)) child.material.forEach((m) => m.dispose());
      else child.material?.dispose();
    }
    floorTexture?.dispose();
    floorTexture = null;
    decals.forEach((t) => t.dispose());
    decals = [];
    const { walls, W, D, H, T, rooms, image, material, floorColor, imageFloor, selected } = data,
      features = data.features || [];
    const base = box(W, 0.13, D, 0, -0.09, 0, mat('#d9dfd7'), 0, 'Base');
    base.castShadow = false;
    // Floors: one mesh per room, in its finish colour (interior design) or the project floor.
    const finishes = data.finishes || [];
    const insideRoom = (p, room) =>
      room.runs.some((r) => p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h);
    for (const room of rooms) {
      const positions = [];
      for (const r of room.runs) {
        const x = r.x * W - W / 2,
          z = r.y * D - D / 2,
          w = r.w * W,
          d = r.h * D;
        positions.push(
          x,
          0,
          z,
          x,
          0,
          z + d,
          x + w,
          0,
          z + d,
          x,
          0,
          z,
          x + w,
          0,
          z + d,
          x + w,
          0,
          z,
        );
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geo.computeVertexNormals();
      const f = finishes.find((f) => insideRoom(f, room));
      const paint = mat(f?.floor || floorColor);
      if (inside) atmosphere.dressFloor(paint);
      const floor = new THREE.Mesh(geo, paint);
      floors.push(floor);
      floor.receiveShadow = true;
      floor.name = 'Piso';
      group.add(floor);
    }
    /** Wall colour seen from a point (normalised): the finish of the room it falls in. */
    const wallSide = (px, pz) => {
      const p = { x: px / W + 0.5, y: pz / D + 0.5 };
      const room = rooms.find((r) => insideRoom(p, r));
      return room ? finishes.find((f) => insideRoom(f, room))?.wall : null;
    };
    if (image && imageFloor) {
      floorTexture = new THREE.Texture(image);
      floorTexture.colorSpace = THREE.SRGBColorSpace;
      floorTexture.needsUpdate = true;
      const floor = new THREE.Mesh(
        new THREE.PlaneGeometry(W, D),
        new THREE.MeshBasicMaterial({
          map: floorTexture,
          transparent: true,
          opacity: 0.7,
          side: THREE.DoubleSide,
        }),
      );
      floor.rotation.x = -Math.PI / 2;
      floor.position.y = 0.015;
      floor.name = 'Referencia del plano';
      group.add(floor);
    }
    for (const f of features) buildFeature(f, W, D, H, image);
    for (const s of walls) {
      const dx = (s.b.x - s.a.x) * W,
        dz = (s.b.y - s.a.y) * D,
        L = Math.hypot(dx, dz);
      if (L < 0.001 || behindShot(s, dx, dz)) continue;
      const x = ((s.a.x + s.b.x - 1) * W) / 2,
        z = ((s.a.y + s.b.y - 1) * D) / 2,
        rot = -Math.atan2(dz, dx),
        h = cutaway && !walking ? Math.min(s.height || H, CUT) : s.height || H,
        t = s.thickness || T,
        m = mat(s.id === selected ? '#8bbda1' : s.color || material);
      if (s.type === 'wall') {
        // Extend joined ends by half the thickness so corners close without a notch.
        const ext = jointExtension(s, walls, W, D, T),
          ux = dx / L,
          uz = dz / L,
          cx = x + ((ext.b - ext.a) / 2) * ux,
          cz = z + ((ext.b - ext.a) / 2) * uz;
        // Each long face takes the paint of the room it looks into (BoxGeometry faces: 4 = +z, 5 = -z).
        let faces = m;
        if (finishes.length && !s.color && s.id !== selected) {
          const nx = Math.sin(rot),
            nz = Math.cos(rot),
            far = t / 2 + 0.25,
            front = wallSide(x + nx * far, z + nz * far),
            back = wallSide(x - nx * far, z - nz * far);
          if (front || back) faces = [m, m, m, m, front ? mat(front) : m, back ? mat(back) : m];
        }
        const wall = box(L + ext.a + ext.b, h, t, cx, h / 2, cz, faces, rot, 'Pared ' + s.id);
        if (wall) wall.userData.wall = s.id;
        if (cutaway && !walking)
          box(
            L + ext.a + ext.b,
            0.025,
            t + 0.004,
            cx,
            h + 0.0125,
            cz,
            mat('#1e2925'),
            rot,
            'Corte',
          );
      } else {
        const sill = s.type === 'window' ? Math.min(s.sill ?? 0.9, h) : 0,
          opening = Math.min(s.openHeight || (s.type === 'window' ? 1.2 : 2.1), h - sill);
        if (sill > 0) box(L, sill, t, x, sill / 2, z, m, rot, 'Antepecho');
        box(
          L,
          h - sill - opening,
          t,
          x,
          sill + opening + (h - sill - opening) / 2,
          z,
          m.clone(),
          rot,
          'Dintel',
        );
        const frame = mat(s.type === 'door' ? '#af956e' : '#a6b5ad');
        for (const direction of [-1, 1])
          box(
            0.035,
            opening,
            t + 0.015,
            x + direction * Math.cos(rot) * (L / 2 - 0.02),
            sill + opening / 2,
            z - direction * Math.sin(rot) * (L / 2 - 0.02),
            frame.clone(),
            rot,
            'Marco',
          );
        if (s.type === 'window') {
          box(
            L,
            opening,
            0.025,
            x,
            sill + opening / 2,
            z,
            new THREE.MeshStandardMaterial({
              color: '#a1cad6',
              transparent: true,
              opacity: 0.36,
              roughness: 0.15,
            }),
            rot,
            'Vidrio',
          );
          box(L, 0.04, t + 0.02, x, sill + opening, z, frame.clone(), rot, 'Marco superior');
        } else {
          box(L, 0.04, t + 0.02, x, opening, z, frame.clone(), rot, 'Marco de puerta');
        }
      }
    }
    // Interior design: furniture items (front = +y on the sheet = +z in 3D).
    for (const it of data.items || []) {
      const g = buildItem(it);
      g.position.set((it.x - 0.5) * W, it.elev || 0, (it.y - 0.5) * D);
      g.rotation.y = (-(it.rot || 0) * Math.PI) / 180;
      g.userData.item = it.id;
      g.traverse((o) => {
        if (o.isMesh) o.userData.item = it.id;
      });
      if (it.id === data.selectedItem)
        g.traverse((o) => {
          if (o.isMesh) {
            o.material = o.material.clone();
            o.material.emissive = new THREE.Color('#1d6b50');
            o.material.emissiveIntensity = 0.35;
          }
        });
      const lamps = inside ? dressItem(g) : [];
      group.add(g);
      for (const l of lamps) {
        const h = atmosphere.halo(l);
        if (h) group.add(h);
      }
    }
    if (inside) atmosphere.configure(data.look, floors);
    // Structure: columns (full height) and an optional roof/floor slab over the walls.
    const Hc = cutaway && !walking ? Math.min(H, CUT) : H;
    for (const c of data.columns || [])
      box(c.b, Hc, c.h, (c.x - 0.5) * W, Hc / 2, (c.y - 0.5) * D, mat('#b8bcb6'), 0, 'Columna');
    if (data.slab?.show && walls.length && !(cutaway && !walking)) {
      let x0 = Infinity,
        x1 = -Infinity,
        z0 = Infinity,
        z1 = -Infinity;
      for (const s of walls)
        for (const p of [s.a, s.b]) {
          x0 = Math.min(x0, (p.x - 0.5) * W);
          x1 = Math.max(x1, (p.x - 0.5) * W);
          z0 = Math.min(z0, (p.y - 0.5) * D);
          z1 = Math.max(z1, (p.y - 0.5) * D);
        }
      const e = data.slab.thickness,
        pad = T / 2;
      const slab = box(
        x1 - x0 + 2 * pad,
        e,
        z1 - z0 + 2 * pad,
        (x0 + x1) / 2,
        H + e / 2,
        (z0 + z1) / 2,
        new THREE.MeshStandardMaterial({
          color: '#8f9a93',
          roughness: 0.9,
          transparent: true,
          opacity: 0.55,
          depthWrite: false,
        }),
        0,
        'Losa',
      );
      if (slab) slab.castShadow = false;
    }
    const extent = Math.max(W, D);
    Object.assign(sun.shadow.camera, {
      left: -extent,
      right: extent,
      top: extent,
      bottom: -extent,
      far: extent * 5,
    });
    // Indoors the main light comes from the ceiling, almost straight down.
    sun.target.position.set(0, 0, 0);
    if (inside) {
      // Shadows are only worth their detail near the camera of the picture.
      const reach = shot ? Math.min(extent, 13) : extent,
        aim = new THREE.Vector3();
      if (shot) {
        const from = new THREE.Vector3(...shot.pos),
          to = new THREE.Vector3(...shot.target).sub(from).setY(0).normalize();
        aim
          .copy(from)
          .addScaledVector(to, reach * 0.75)
          .setY(0);
      }
      Object.assign(sun.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach });
      sun.target.position.copy(aim);
      sun.position.copy(aim).add(new THREE.Vector3(-3, 30, 5));
    } else sun.position.set(-extent * 0.6, extent * 1.6, extent);
    sun.target.updateMatrixWorld();
    sun.shadow.camera.updateProjectionMatrix();
    resize();
  }
  async function loadAtmosphere() {
    loading ??= import('./atmosphere.mjs')
      .then((m) => {
        atmosphere = m.createAtmosphere(renderer, scene, camera);
        if (model) rebuild(model);
      })
      .catch(() => onStatus('No se pudo cargar la luz de interior; se usa la luz normal.'));
    return loading;
  }
  /** Daylight over a model, or the soft light of an interior. */
  function light(inside) {
    setGlow(inside ? 2.6 : 0.9);
    scene.environment = inside ? atmosphere.env : null;
    scene.background.set(inside ? '#eef3f6' : '#e8eeea');
    sky.color.set(inside ? '#fffaf4' : '#ffffff');
    sky.groundColor.set(inside ? '#d8cdc4' : '#97a48e');
    sky.intensity = inside ? 1.6 : 2;
    sun.color.set(inside ? '#fff3e2' : '#fff8ed');
    sun.intensity = inside ? 0.9 : 3;
    sun.shadow.radius = inside ? 7 : 1;
    sun.shadow.normalBias = inside ? 0.03 : 0;
    renderer.toneMappingExposure = inside ? 0.92 : 1.2;
  }
  /** Ceilings let the light through; seen from above, they are left out with all they hold. */
  function dressItem(g) {
    const open = cutaway && !walking && !shot,
      lamps = [],
      b = new THREE.Box3();
    g.updateMatrixWorld(true);
    g.traverse((o) => {
      if (!o.isMesh) return;
      const low = b.setFromObject(o).min.y;
      if (low > 2.3) o.castShadow = false;
      if (open && low > 2.3) o.visible = false;
      if (o.userData.wood) o.material = atmosphere.grain(o.material);
      if (o.material.emissiveIntensity > 1) lamps.push(o);
    });
    return lamps;
  }
  /** In the picture's view, walls standing between the camera and the room are left out. */
  function behindShot(s, dx, dz) {
    if (!shot) return false;
    const ax = (s.a.x - 0.5) * model.W,
      az = (s.a.y - 0.5) * model.D,
      side = ([x, , z]) => dx * (z - az) - dz * (x - ax);
    return side(shot.pos) * side(shot.target) < 0;
  }
  /** Extra length at each end of a wall that meets another wall there. */
  function jointExtension(s, walls, W, D, T) {
    const t = s.thickness || T,
      out = { a: 0, b: 0 };
    for (const key of ['a', 'b'])
      for (const q of walls) {
        if (q === s || q.type !== 'wall') continue;
        if (nearest(s[key], q, W, D).d <= (q.thickness || T) / 2 + 0.02) {
          out[key] = t / 2;
          break;
        }
      }
    return out;
  }

  function buildFeature(f, W, D, H, image) {
    const x0 = f.x * W - W / 2,
      z0 = f.y * D - D / 2,
      w = f.w * W,
      d = f.h * D;
    if (f.type === 'furniture') return buildFurniture(f, x0, z0, w, d);
    if (f.type === 'label') return buildLabel(f, x0, z0, w, d, image);
    if (f.type === 'terrace') {
      box(w, 0.05, d, x0 + w / 2, 0.025, z0 + d / 2, mat('#b89f78'), 0, 'Terraza');
      return;
    }
    // Stair climbing from the start of its axis to a full storey height.
    const n = f.steps,
      rise = H / n,
      along = f.axis === 'y' ? d : w,
      run = along / n,
      stepMat = mat('#d8d2c4');
    for (let i = 0; i < n; i++) {
      const top = rise * (i + 1),
        // Treads go from the far end (bottom) towards the near end (top), matching the
        // arrow drawn in plan.
        pos = along - run * (i + 0.5);
      if (f.axis === 'y') box(w, top, run, x0 + w / 2, top / 2, z0 + pos, stepMat, 0, 'Peldaño');
      else box(run, top, d, x0 + along - pos, top / 2, z0 + d / 2, stepMat, 0, 'Peldaño');
    }
  }

  /** Simple furniture blocks: recognisable silhouettes, not detailed models. */
  function buildFurniture(f, x0, z0, w, d) {
    const name = FURNITURE[f.kind]?.name || 'Mueble',
      cx = x0 + w / 2,
      cz = z0 + d / 2,
      // Inner offset towards a side ('n' = -z, 's' = +z, 'w' = -x, 'e' = +x).
      toward = (side, depth) => {
        const dx = side === 'w' ? -(w - depth) / 2 : side === 'e' ? (w - depth) / 2 : 0,
          dz = side === 'n' ? -(d - depth) / 2 : side === 's' ? (d - depth) / 2 : 0;
        return { x: cx + dx, z: cz + dz };
      },
      alongX = (side) => side === 'n' || side === 's';
    switch (f.kind) {
      case 'bed': {
        box(w, 0.3, d, cx, 0.15, cz, mat('#9c7a55'), 0, name);
        box(w - 0.06, 0.2, d - 0.06, cx, 0.4, cz, mat('#f1efe9'), 0, name);
        const back = f.back || (w < d ? 'n' : 'w'),
          head = toward(back, 0.06),
          pillow = toward(back, 0.5);
        if (alongX(back)) {
          box(w, 0.95, 0.06, head.x, 0.475, head.z, mat('#7d5f3f'), 0, name);
          box(w - 0.2, 0.12, 0.35, pillow.x, 0.56, pillow.z, mat('#ffffff'), 0, name);
        } else {
          box(0.06, 0.95, d, head.x, 0.475, head.z, mat('#7d5f3f'), 0, name);
          box(0.35, 0.12, d - 0.2, pillow.x, 0.56, pillow.z, mat('#ffffff'), 0, name);
        }
        return;
      }
      case 'sofa': {
        const fabric = mat('#6f7f8f');
        box(w, 0.42, d, cx, 0.21, cz, fabric, 0, name);
        const back = f.back || (w > d ? 'n' : 'w'),
          p = toward(back, 0.22);
        if (alongX(back)) box(w, 0.8, 0.22, p.x, 0.4, p.z, fabric, 0, name);
        else box(0.22, 0.8, d, p.x, 0.4, p.z, fabric, 0, name);
        return;
      }
      case 'table': {
        const wood = mat('#a07850'),
          leg = 0.05;
        box(w, 0.04, d, cx, 0.74, cz, wood, 0, name);
        for (const sx of [-1, 1])
          for (const sz of [-1, 1])
            box(
              leg,
              0.72,
              leg,
              cx + sx * (w / 2 - leg),
              0.36,
              cz + sz * (d / 2 - leg),
              wood,
              0,
              name,
            );
        return;
      }
      case 'counter':
        box(w, 0.86, d, cx, 0.43, cz, mat('#e8e4dc'), 0, name);
        box(w + 0.02, 0.04, d + 0.02, cx, 0.88, cz, mat('#5b5b5b'), 0, name);
        return;
      default:
        box(
          w,
          FURNITURE[f.kind]?.height || 0.75,
          d,
          cx,
          (FURNITURE[f.kind]?.height || 0.75) / 2,
          cz,
          mat(f.kind === 'bathtub' || f.kind === 'small' ? '#f4f6f8' : '#b9a48a'),
          0,
          name,
        );
    }
  }

  /**
   * Text on the floor: the label's own pixels cut from the plan (ink kept, paper made
   * transparent), or the text read by OCR when there is one.
   */
  function buildLabel(f, x0, z0, w, d, image) {
    const canvas = document.createElement('canvas'),
      g = canvas.getContext('2d');
    if (f.text) {
      canvas.width = 512;
      canvas.height = Math.max(16, Math.round((512 * d) / w));
      g.fillStyle = '#2f3a35';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      let size = canvas.height * 0.8;
      g.font = `600 ${size}px system-ui, sans-serif`;
      while (size > 8 && g.measureText(f.text).width > canvas.width * 0.95) {
        size *= 0.9;
        g.font = `600 ${size}px system-ui, sans-serif`;
      }
      g.fillText(f.text, canvas.width / 2, canvas.height / 2);
    } else {
      const iw = image?.naturalWidth || image?.width,
        ih = image?.naturalHeight || image?.height;
      if (!iw || !ih) return;
      const sx = f.x * iw,
        sy = f.y * ih,
        sw = Math.max(1, f.w * iw),
        sh = Math.max(1, f.h * ih),
        scale = Math.max(1, Math.min(8, 256 / Math.max(sw, sh)));
      canvas.width = Math.round(sw * scale);
      canvas.height = Math.round(sh * scale);
      g.imageSmoothingEnabled = true;
      g.drawImage(image, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
      const px = g.getImageData(0, 0, canvas.width, canvas.height),
        data = px.data;
      // Paper → transparent, ink → dark grey with matching opacity.
      let lightest = 0;
      for (let i = 0; i < data.length; i += 4)
        lightest = Math.max(lightest, data[i] * 0.3 + data[i + 1] * 0.59 + data[i + 2] * 0.11);
      for (let i = 0; i < data.length; i += 4) {
        const lum = data[i] * 0.3 + data[i + 1] * 0.59 + data[i + 2] * 0.11,
          ink = Math.max(0, Math.min(1, (lightest - lum) / 90));
        data[i] = data[i + 1] = data[i + 2] = 40;
        data[i + 3] = Math.round(ink * 255);
      }
      g.putImageData(px, 0, 0);
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    decals.push(texture);
    const plane = new THREE.Mesh(
      new THREE.PlaneGeometry(w, d),
      new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false }),
    );
    plane.rotation.x = -Math.PI / 2;
    plane.position.set(x0 + w / 2, 0.02, z0 + d / 2);
    plane.name = f.text ? 'Texto: ' + f.text : 'Texto del plano';
    group.add(plane);
  }

  function resize() {
    const r = container.getBoundingClientRect();
    if (r.width && r.height) {
      renderer.setSize(r.width, r.height);
      atmosphere?.setSize(r.width, r.height, renderer.getPixelRatio());
      dirty = true;
      camera.aspect = r.width / r.height;
      camera.updateProjectionMatrix();
    }
  }
  const $el = (id) => document.getElementById(id);
  function orbitHelp() {
    $el('modelhelp').textContent = placing
      ? `Haz clic en una pared para añadir una ${placing === 'door' ? 'puerta' : 'ventana'} · Esc cancela`
      : 'Arrastra para girar · Rueda para acercarte';
  }
  function reset() {
    const was = walking || shot;
    walking = false;
    shot = null;
    camera.fov = 42;
    camera.updateProjectionMatrix();
    if (was && model) rebuild(model);
    $el('movement').hidden = true;
    $el('walktools').hidden = true;
    $el('crosshair').hidden = true;
    $el('modelpane').classList.remove('walking');
    $el('modebadge').textContent = 'PERSPECTIVA';
    orbitHelp();
    radius = Math.max(model?.W || 12, model?.D || 9) * 1.65;
    yaw = 0.65;
    pitch = 0.85;
  }
  /** Look from the picture's camera; null goes back to the orbit view. */
  function setShot(s) {
    reset();
    if (!s || !model) return;
    shot = s;
    rebuild(model);
    aimShot();
    $el('modebadge').textContent = 'VISTA DE LA IMAGEN';
    $el('modelhelp').textContent = 'Misma cámara que la imagen · Arrastra para salir';
  }
  function aimShot() {
    camera.fov = shot.fov;
    camera.updateProjectionMatrix();
    if (shot.shift) {
      // Shifted lens, as in architectural photography: verticals stay parallel.
      const m = camera.projectionMatrix.elements;
      m[8] = (-2 * shot.shift[0]) / camera.aspect;
      m[9] = -2 * shot.shift[1];
      camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    }
    camera.position.set(...shot.pos);
    camera.lookAt(...shot.target);
    camera.updateMatrixWorld();
  }
  const seen = new THREE.Matrix4(),
    seenLens = new THREE.Matrix4();
  /** Draw a frame. The interior light is costly, so it is only drawn when something changes. */
  function paint(force = false) {
    if (!(model?.look && atmosphere)) return renderer.render(scene, camera);
    camera.updateMatrixWorld();
    if (
      !force &&
      !dirty &&
      seen.equals(camera.matrixWorld) &&
      seenLens.equals(camera.projectionMatrix)
    )
      return;
    dirty = false;
    seen.copy(camera.matrixWorld);
    seenLens.copy(camera.projectionMatrix);
    atmosphere.render();
  }
  /** JPEG of the picture's view at the picture's own proportions. */
  function capture(s, width, height) {
    const before = shot;
    if (before !== s) setShot(s);
    renderer.setPixelRatio(1);
    renderer.setSize(width, height, false);
    atmosphere?.setSize(width, height, 1);
    camera.aspect = width / height;
    aimShot();
    paint(true);
    const url = renderer.domElement.toDataURL('image/jpeg', 0.88);
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    resize();
    return url;
  }
  const blocked = (x, z) => walkBlocked(model, x, z, ghost),
    roomSpot = (room) => walkRoomSpot(model, room);
  function move(dx, dz) {
    const p = walkMove(model, { x: position.x, z: position.z }, dx, dz, ghost);
    position.x = p.x;
    position.z = p.z;
  }
  function startAt(p) {
    position.set((p.x - 0.5) * model.W, 1.65, (p.y - 0.5) * model.D);
    const was = walking,
      hadShot = shot;
    walking = true;
    shot = null;
    camera.fov = 42;
    camera.updateProjectionMatrix();
    if ((!was && cutaway) || hadShot) rebuild(model);
    lookPitch = 0;
    $el('movement').hidden = false;
    $el('walktools').hidden = false;
    $el('crosshair').hidden = false;
    $el('modelpane').classList.add('walking');
    if (placing) setPlacing(null);
    $el('modebadge').textContent = ghost ? 'RECORRIDO · SIN CHOQUES' : 'RECORRIDO';
    $el('modelhelp').textContent =
      'WASD o flechas · Arrastra para mirar · P puerta · V ventana · Esc para salir';
  }
  function walk() {
    if (!model?.walls.length) return false;
    const wasGhost = ghost;
    ghost = false;
    let candidates = model.rooms.map(roomSpot).filter(Boolean);
    for (let y = 0.1; y < 0.95; y += 0.1)
      for (let x = 0.1; x < 0.95; x += 0.1) candidates.push({ x, y });
    const p = candidates.find((p) => !blocked((p.x - 0.5) * model.W, (p.y - 0.5) * model.D));
    ghost = wasGhost;
    if (!p) {
      onStatus('No se encontró espacio libre para iniciar. Revisa las paredes.');
      return false;
    }
    yaw = 0;
    startAt(p);
    return true;
  }
  /** Jump into room `i` (index in model.rooms), starting the walk if needed. */
  function goTo(i) {
    const room = model?.rooms[i],
      p = room && roomSpot(room);
    if (!p) return false;
    startAt(p);
    return true;
  }
  /** First wall hit by a ray through `ndc` (−1…1 screen coordinates), or null. */
  function pick(ndc, maxDistance = Infinity) {
    if (!model) return null;
    raycaster.setFromCamera(ndc, camera);
    raycaster.far = maxDistance;
    const hit = raycaster.intersectObjects(group.children, true)[0];
    raycaster.far = Infinity;
    if (!hit) return null;
    return {
      item: hit.object.userData.item ?? null,
      id: hit.object.userData.wall ?? null,
      point: { x: hit.point.x / model.W + 0.5, y: hit.point.z / model.D + 0.5 },
    };
  }
  function place(type, target) {
    if (!target?.id) {
      onStatus(
        walking
          ? 'Mira de frente a una pared cercana (la mira debe quedar sobre ella).'
          : 'Haz clic sobre una pared.',
      );
      return false;
    }
    return onPlace?.(type, target.id, target.point) ?? false;
  }
  /** Walk mode: put an opening where the crosshair (screen centre) meets a wall. */
  function placeAhead(type) {
    return place(type, pick({ x: 0, y: 0 }, 8));
  }
  function setPlacing(type) {
    placing = type || null;
    renderer.domElement.style.cursor = placing ? 'crosshair' : '';
    document
      .querySelectorAll('[data-place]')
      .forEach((b) => b.classList.toggle('active', b.dataset.place === placing));
    if (!walking) orbitHelp();
  }
  function setGhost(on) {
    ghost = !!on;
    if (walking) $el('modebadge').textContent = ghost ? 'RECORRIDO · SIN CHOQUES' : 'RECORRIDO';
  }
  let pressed = null;
  renderer.domElement.addEventListener('pointerdown', (e) => {
    drag = { x: e.clientX, y: e.clientY };
    pressed = { x: e.clientX, y: e.clientY };
    renderer.domElement.setPointerCapture(e.pointerId);
  });
  renderer.domElement.addEventListener('click', (e) => {
    const moved = pressed && Math.hypot(e.clientX - pressed.x, e.clientY - pressed.y) > 5;
    if (walking || moved) return;
    if (!placing) {
      if (!onSelect) return;
      const r0 = renderer.domElement.getBoundingClientRect();
      const t = pick({
        x: ((e.clientX - r0.left) / r0.width) * 2 - 1,
        y: -((e.clientY - r0.top) / r0.height) * 2 + 1,
      });
      onSelect(t?.item || null);
      return;
    }
    const r = renderer.domElement.getBoundingClientRect();
    place(
      placing,
      pick({
        x: ((e.clientX - r.left) / r.width) * 2 - 1,
        y: -((e.clientY - r.top) / r.height) * 2 + 1,
      }),
    );
  });
  renderer.domElement.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const dx = e.clientX - drag.x,
      dy = e.clientY - drag.y;
    if (shot) {
      if (Math.hypot(dx, dy) < 4) return;
      reset();
    }
    yaw -= dx * 0.006;
    if (walking) lookPitch = Math.max(-1.3, Math.min(1.3, lookPitch - dy * 0.005));
    else pitch = Math.max(0.1, Math.min(1.56, pitch + dy * 0.006));
    drag = { x: e.clientX, y: e.clientY };
  });
  renderer.domElement.addEventListener('pointerup', () => (drag = null));
  renderer.domElement.addEventListener('pointercancel', () => (drag = null));
  renderer.domElement.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      if (!walking) radius = Math.max(2, Math.min(800, radius * Math.exp(e.deltaY * 0.001)));
    },
    { passive: false },
  );
  window.addEventListener('keydown', (e) => {
    if (e.target.matches('input,select,textarea') || document.querySelector('dialog[open]')) return;
    if (e.key === 'Escape') {
      if (walking) reset();
      else if (placing) setPlacing(null);
      else reset();
    }
    if (
      walking &&
      !e.ctrlKey &&
      !e.metaKey &&
      !e.repeat &&
      (e.key === 'p' || e.key === 'v' || e.key === 'P' || e.key === 'V')
    ) {
      e.preventDefault();
      placeAhead(e.key.toLowerCase() === 'p' ? 'door' : 'window');
      return;
    }
    if (walking) {
      keys[e.key.toLowerCase()] = true;
      if (e.key.startsWith('Arrow')) e.preventDefault();
    }
  });
  window.addEventListener('keyup', (e) => (keys[e.key.toLowerCase()] = false));
  window.addEventListener('blur', () => (keys = {}));
  document.querySelectorAll('[data-move]').forEach((b) => {
    b.onpointerdown = (e) => {
      keys[b.dataset.move] = true;
      b.setPointerCapture(e.pointerId);
    };
    b.onpointerup = b.onpointercancel = () => (keys[b.dataset.move] = false);
  });
  let last = performance.now();
  function animate(t) {
    requestAnimationFrame(animate);
    const dt = Math.min(0.04, (t - last) / 1000);
    last = t;
    if (walking) {
      const f = (keys.w || keys.arrowup ? 1 : 0) - (keys.s || keys.arrowdown ? 1 : 0),
        s = (keys.d || keys.arrowright ? 1 : 0) - (keys.a || keys.arrowleft ? 1 : 0),
        step = (2.2 * dt) / Math.max(1, Math.hypot(f, s)),
        dx = (-Math.sin(yaw) * f + Math.cos(yaw) * s) * step,
        dz = (-Math.cos(yaw) * f - Math.sin(yaw) * s) * step;
      move(dx, dz);
      camera.position.copy(position);
      camera.lookAt(
        position.x - Math.sin(yaw) * Math.cos(lookPitch),
        position.y + Math.sin(lookPitch),
        position.z - Math.cos(yaw) * Math.cos(lookPitch),
      );
    } else if (shot) {
      aimShot();
    } else {
      const r = radius * Math.max(1, 0.85 / camera.aspect);
      camera.position.set(
        Math.sin(yaw) * Math.cos(pitch) * r,
        Math.sin(pitch) * r,
        Math.cos(yaw) * Math.cos(pitch) * r,
      );
      camera.lookAt(0, 0.4, 0);
    }
    paint();
  }
  requestAnimationFrame(animate);
  return {
    rebuild,
    resize,
    reset,
    walk,
    goTo,
    placeAhead,
    setPlacing,
    setGhost,
    setShot,
    capture,
    /** Resolves when the interior light, if this design has one, is ready. */
    ready: async () => {
      if (model?.look) await loadAtmosphere();
    },
    setCutaway: (on) => {
      cutaway = !!on;
      if (model) rebuild(model);
    },
    isCutaway: () => cutaway,
    isWalking: () => walking,
    /** fn(type, wallId, point) → true when the opening was added. */
    setOnPlace: (fn) => (onPlace = fn),
    /** fn(itemId | null) when a piece of furniture is clicked in the orbit view. */
    setOnSelect: (fn) => (onSelect = fn),
    top: () => {
      reset();
      pitch = 1.56;
      yaw = 0;
    },
    aspect: () => camera.aspect,
    png: () => renderer.domElement.toDataURL('image/png'),
    export: async () => {
      const { GLTFExporter } = await import('./vendor/GLTFExporter.js');
      const e = new GLTFExporter();
      return await e.parseAsync(group, { binary: true });
    },
  };
}
