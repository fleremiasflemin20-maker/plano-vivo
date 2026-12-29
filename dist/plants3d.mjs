// Plants for custom pieces: real leaves (folded blades with their own shade), not balls. Each
// one fills its box (ancho × alto × fondo, metres), stands on y = 0 and is always the same for
// the same measurements. colgante hangs: its stems start at the top of the box.
import * as THREE from './vendor/three.js';

const random = (seed) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0);

export function plantGeometry(p) {
  const { ancho: w, alto: h, fondo: d } = p,
    rnd = random(Math.round((w * 7 + h * 131 + d * 17 + p.x * 53 + p.z * 97) * 100)),
    between = (a, b) => a + (b - a) * rnd(),
    pos = [],
    nor = [],
    col = [],
    base = new THREE.Color(p.color),
    bark = new THREE.Color('#6b4a30');
  /** The plant's green, a little lighter, yellower or darker in each leaf. */
  const shade = (light = 1) => {
    const c = base.clone(),
      hsl = c.getHSL({});
    return c.setHSL(
      hsl.h + between(-0.025, 0.02),
      Math.min(1, hsl.s * between(0.85, 1.1)),
      Math.min(0.75, hsl.l * light * between(0.72, 1.3)),
    );
  };
  const tri = (a, b, c, na, nb, nc, ca, cb, cc) => {
    for (const v of [a, b, c]) pos.push(v.x, v.y, v.z);
    for (const v of [na, nb, nc]) nor.push(v.x, v.y, v.z);
    for (const v of [ca, cb, cc]) col.push(v.r, v.g, v.b);
  };
  /** Folded blade from `from` along `dir`, bending down by `droop`; `belly`: widest point. */
  function leaf(from, dir, len, wide, { droop = 0.5, segs = 4, belly = 0.4, fold = 0.25, c }) {
    const side = V().crossVectors(dir, UP);
    if (side.lengthSq() < 1e-4) side.set(1, 0, 0);
    side.normalize().applyAxisAngle(dir, between(-0.5, 0.5));
    const at = from.clone(),
      go = dir.clone().normalize(),
      rows = [];
    for (let i = 0; i <= segs; i++) {
      const t = i / segs,
        k =
          t < belly
            ? Math.sin(((t / belly) * Math.PI) / 2)
            : Math.cos((((t - belly) / (1 - belly)) * Math.PI) / 2),
        half = (wide / 2) * Math.max(0.04, k),
        n = V().crossVectors(side, go).normalize();
      if (n.y < 0) n.negate();
      const l = at
          .clone()
          .addScaledVector(side, -half)
          .addScaledVector(n, half * fold),
        r = at
          .clone()
          .addScaledVector(side, half)
          .addScaledVector(n, half * fold);
      rows.push({
        l,
        m: at.clone(),
        r,
        nl: n.clone().addScaledVector(side, 0.35).normalize(),
        nr: n.clone().addScaledVector(side, -0.35).normalize(),
        n,
        c: c.clone().multiplyScalar(0.72 + 0.4 * t),
      });
      at.addScaledVector(go, len / segs);
      go.addScaledVector(UP, (-droop * (0.5 + t)) / segs).normalize();
    }
    for (let i = 0; i < segs; i++) {
      const a = rows[i],
        b = rows[i + 1],
        dark = a.c.clone().multiplyScalar(0.82),
        dark2 = b.c.clone().multiplyScalar(0.82);
      tri(a.l, a.m, b.m, a.nl, a.n, b.n, a.c, dark, dark2);
      tri(a.l, b.m, b.l, a.nl, b.n, b.nl, a.c, dark2, b.c);
      tri(a.m, a.r, b.r, a.n, a.nr, b.nr, dark, a.c, b.c);
      tri(a.m, b.r, b.m, a.n, b.nr, b.n, dark, b.c, dark2);
    }
    return at;
  }
  function stem(a, b, ra, rb, c, sides = 6) {
    const dir = b.clone().sub(a).normalize(),
      u = V()
        .crossVectors(dir, Math.abs(dir.y) > 0.9 ? V(1, 0, 0) : UP)
        .normalize(),
      v = V().crossVectors(dir, u);
    const ring = (i) => {
      const t = (i / sides) * 2 * Math.PI;
      return u.clone().multiplyScalar(Math.cos(t)).addScaledVector(v, Math.sin(t));
    };
    for (let i = 0; i < sides; i++) {
      const n1 = ring(i),
        n2 = ring(i + 1),
        a1 = a.clone().addScaledVector(n1, ra),
        a2 = a.clone().addScaledVector(n2, ra),
        b1 = b.clone().addScaledVector(n1, rb),
        b2 = b.clone().addScaledVector(n2, rb);
      tri(a1, b1, b2, n1, n1, n2, c, c, c);
      tri(a1, b2, a2, n1, n2, n2, c, c, c);
    }
  }
  const heading = (angle, rise) =>
    V(Math.cos(angle) * Math.cos(rise), Math.sin(rise), Math.sin(angle) * Math.cos(rise));
  const R = Math.min(w, d) / 2;
  switch (p.forma) {
    case 'palmera': {
      // Several canes, each with a crown of broad arching leaves.
      const canes = 4,
        crown = h * 0.36;
      for (let k = 0; k < canes; k++) {
        const a = (k / canes) * 2 * Math.PI + rnd(),
          foot = V(Math.cos(a) * R * 0.08, 0, Math.sin(a) * R * 0.08),
          top = V(Math.cos(a) * R * 0.22, crown * between(0.75, 1.25), Math.sin(a) * R * 0.22);
        stem(foot, top, h * 0.014, h * 0.01, bark);
        for (let i = 0; i < 22; i++) {
          const rise = between(0.1, 1.45),
            len = Math.min(R * 1.05, h * 0.62) * between(0.75, 1.05) * (0.8 + 0.3 * Math.sin(rise));
          leaf(top, heading(a + i * 2.4, rise), len, len * 0.23, {
            droop: 1.15,
            segs: 6,
            belly: 0.45,
            c: shade(0.8 + 0.35 * (rise / 1.45)),
          });
        }
      }
      break;
    }
    case 'banano': {
      for (let i = 0; i < 11; i++) {
        const a = i * 2.4 + between(-0.2, 0.2),
          rise = 1.45 - (i / 11) * 0.85,
          dir = heading(a, rise),
          petiole = h * between(0.3, 0.45),
          foot = V(Math.cos(a) * R * 0.08, 0, Math.sin(a) * R * 0.08),
          top = foot.clone().addScaledVector(dir, petiole);
        const c = shade(0.95);
        stem(foot, top, h * 0.012, h * 0.007, c.clone().multiplyScalar(0.9), 5);
        leaf(top, dir, (h - petiole) * (i < 5 ? 1.02 : 0.8), h * 0.155, {
          droop: 0.25 + i * 0.055,
          segs: 7,
          belly: 0.42,
          fold: 0.32,
          c,
        });
      }
      break;
    }
    case 'arbusto': {
      // Rosettes of leaves over a dome, denser towards the outside.
      const n = Math.min(110, Math.max(24, Math.round(w * d * 60)));
      for (let i = 0; i < n; i++) {
        const u = Math.sqrt((i + 0.5) / n),
          a = i * 2.39996,
          x = Math.cos(a) * u * (w / 2) * 0.8,
          z = Math.sin(a) * u * (d / 2) * 0.8,
          y = h * 0.62 * Math.sqrt(Math.max(0.05, 1 - u * u * 0.85)) * between(0.6, 1.05),
          at = V(x, y, z),
          tint = between(0.65, 1.3);
        stem(V(x * 0.75, 0, z * 0.75), at, 0.006, 0.004, shade(0.5), 3);
        for (let k = 0; k < 8; k++)
          leaf(at, heading(k * 0.785 + a, between(0.05, 1.1)), h * between(0.3, 0.46), h * 0.11, {
            droop: 0.9,
            segs: 3,
            c: shade(tint),
          });
      }
      break;
    }
    case 'arbol': {
      const size = Math.min(w, d) * 0.055,
        tips = [];
      const grow = (from, dir, len, r, level) => {
        const mid = from.clone().addScaledVector(dir, len / 2),
          bend = dir
            .clone()
            .add(V(between(-0.2, 0.2), 0.12, between(-0.2, 0.2)))
            .normalize(),
          to = mid.clone().addScaledVector(bend, len / 2);
        stem(from, mid, r, r * 0.85, bark, 8);
        stem(mid, to, r * 0.85, r * 0.68, bark, 8);
        if (level >= 2) tips.push(mid.clone());
        if (level === 4) return tips.push(to);
        const n = level === 0 ? 4 : 3;
        for (let i = 0; i < n; i++) {
          const a = (i / n) * 2 * Math.PI + rnd() * 1.5,
            out = heading(a, between(0.25, 0.85));
          grow(
            to,
            bend.clone().multiplyScalar(0.6).add(out).normalize(),
            len * between(0.6, 0.78),
            r * 0.6,
            level + 1,
          );
        }
      };
      grow(V(0, 0, 0), V(0.03, 1, 0.02).normalize(), h * 0.36, h * 0.016, 0);
      // Pull the crown into its box, then dress every twig with leaves.
      for (const t of tips) {
        const out = Math.max(Math.abs(t.x) / (w / 2), Math.abs(t.z) / (d / 2), 0.001);
        if (out > 0.95) t.set((t.x / out) * 0.95, t.y, (t.z / out) * 0.95);
        t.y = Math.min(t.y, h * 0.96);
        const tint = 0.6 + 0.7 * (t.y / h);
        for (let k = 0; k < 20; k++) {
          const at = t
            .clone()
            .add(V(between(-2.6, 2.6), between(-2, 2), between(-2.6, 2.6)).multiplyScalar(size));
          leaf(
            at,
            heading(rnd() * 6.3, between(-0.5, 0.8)),
            size * between(1.1, 1.8),
            size * 0.62,
            {
              droop: 0.7,
              segs: 3,
              c: shade(tint),
            },
          );
        }
      }
      break;
    }
    default: {
      // colgante
      const n = Math.max(5, Math.round(w * 16));
      for (let i = 0; i < n; i++) {
        const long = h * between(0.35, 1);
        let at = V(between(-w / 2, w / 2), h, between(-d / 2, d / 2));
        const c = shade(0.95),
          steps = Math.max(4, Math.round(long / 0.07));
        for (let k = 0; k < steps; k++) {
          const next = at
            .clone()
            .add(V(between(-0.012, 0.012), -long / steps, between(-0.012, 0.012)));
          stem(at, next, 0.004, 0.004, c, 3);
          for (const s of [0, Math.PI])
            leaf(at, heading(k * 1.7 + s, 0.1), 0.085, 0.05, {
              droop: 1.4,
              segs: 2,
              c: shade(1.05),
            });
          at = next;
        }
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return geo;
}
