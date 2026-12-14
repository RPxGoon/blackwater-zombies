// Reusable set dressing. Everything goes into the world's static batches, so a prop costs no extra draw calls.
import { THREE, TAU } from './util.js';
import { mat, plain, SPR } from './assets.js';

const cyl = (r0, r1, h, s = 14, open = false) => new THREE.CylinderGeometry(r0, r1, h, s, 1, open);
const BOX = (w, h, d) => new THREE.BoxGeometry(w, h, d);

export const M = {
  get concrete() { return mat('concrete'); }, get asphalt() { return mat('asphalt'); }, get brick() { return mat('brick'); },
  get plaster() { return mat('plaster'); }, get wood() { return mat('woodrough'); }, get floorWood() { return mat('woodfloor'); },
  get rust() { return mat('rustpaint'); }, get metal() { return mat('corrugated'); }, get tiles() { return mat('tiles'); },
  get dirt() { return mat('dirt'); }, get grass() { return mat('grass'); }, get gravel() { return mat('gravel'); },
  get gun() { return mat('gunmetal'); }, get canvas() { return mat('canvas'); }, get leather() { return mat('leather'); },
  get rubber() { return plain({ color: 0x141414, roughness: 0.9 }); }, get glass() { return plain({ color: 0x0b1116, roughness: 0.08, metalness: 0.2, env: 1.6 }); },
  get chrome() { return plain({ color: 0x9aa0a6, roughness: 0.25, metalness: 1, env: 1.2 }); },
  get black() { return plain({ color: 0x101010, roughness: 0.7 }); },
};

export function glow(W, x, y, z, color, size = 1.2, op = 0.55) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: SPR.glow || null, color, transparent: true, opacity: op, depthWrite: false, blending: THREE.AdditiveBlending, fog: true }));
  s.position.set(x, y, z); s.scale.set(size, size, 1); s.renderOrder = 2; W.root.add(s); return s;
}

export function crate(W, x, z, s = 1, ry = 0, y = 0) {
  const h = 0.9 * s, m = mat('woodrough', { color: '#c4ad8e' }), dark = mat('woodrough', { color: '#7a6450' });
  W.box(x, y + h / 2, z, h * 0.96, h * 0.96, h * 0.96, m, { ry });
  const c = Math.cos(ry), sn = Math.sin(ry), e = h / 2;
  for (const [a, b] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
    const lx = a * e * 0.96, lz = b * e * 0.96;
    W.box(x + lx * c + lz * sn, y + h / 2, z - lx * sn + lz * c, 0.08 * s, h, 0.08 * s, dark, { ry, col: false });
  }
  for (const yy of [0.04, h - 0.04]) W.box(x, y + yy, z, h, 0.08 * s, h, dark, { ry, col: false });
  return y + h;
}
export function barrel(W, x, z, color = '#3d5a6b', y = 0, tipped = false) {
  const m = mat('rustpaint', { color }), r = 0.29, h = 0.88;
  if (tipped) { W.add(cyl(r, r, h, 16), m, x, y + r, z, { rz: Math.PI / 2, ry: tipped }); W.col(x - 0.45, x + 0.45, z - 0.45, z + 0.45, y, y + 0.58); return; }
  W.add(cyl(r, r, h, 16), m, x, y + h / 2, z);
  for (const yy of [0.18, 0.7]) W.add(new THREE.TorusGeometry(r + 0.005, 0.018, 6, 20), m, x, y + yy, z, { rx: Math.PI / 2 });
  W.add(cyl(r * 0.96, r * 0.96, 0.02, 16), mat('rustpaint', { color: '#555' }), x, y + h, z, {});
  W.col(x - r, x + r, z - r, z + r, y, y + h);
}
export function pallet(W, x, z, ry = 0, y = 0, stack = 1) {
  const m = mat('woodrough', { color: '#bfa78a' });
  for (let k = 0; k < stack; k++) {
    const yy = y + k * 0.15;
    for (let i = -2; i <= 2; i++) W.box(x + Math.cos(ry) * i * 0.27, yy + 0.13, z - Math.sin(ry) * i * 0.27, 0.12, 0.025, 1.2, m, { ry, col: false });
    for (const j of [-1, 0, 1]) W.box(x + Math.sin(ry) * j * 0.5, yy + 0.06, z + Math.cos(ry) * j * 0.5, 1.2, 0.1, 0.1, m, { ry, col: false });
  }
  W.col(x - 0.62, x + 0.62, z - 0.62, z + 0.62, y, y + 0.15 * stack);
}
export function container(W, x, z, alongX, color = '#7a3426', len = 6.1) {
  const m = mat('corrugated', { color }), w = 2.44, h = 2.6;
  const sx = alongX ? len : w, sz = alongX ? w : len;
  W.box(x, h / 2, z, sx, h, sz, m);
  const fr = mat('rustpaint', { color: '#3b3a37' });
  for (const yy of [0.06, h - 0.06]) W.box(x, yy, z, sx + 0.06, 0.12, sz + 0.06, fr, { col: false });
  // door end with locking bars
  const ex = alongX ? x + len / 2 + 0.02 : x, ez = alongX ? z : z + len / 2 + 0.02;
  for (const o of [-0.8, -0.35, 0.35, 0.8]) W.box(ex + (alongX ? 0 : o), h / 2, ez + (alongX ? o : 0), alongX ? 0.05 : 0.04, h - 0.25, alongX ? 0.04 : 0.05, fr, { col: false });
}
export function car(W, x, z, ry, color = '#59636b', burnt = false) {
  const body = burnt ? mat('rustpaint', { color: '#3a2a22' }) : plain({ color, roughness: 0.35, metalness: 0.6, env: 1.1 });
  const g = M.glass, rub = M.rubber, ch = M.chrome;
  const parts = [];
  const P = (geo, m, lx, ly, lz, o = {}) => parts.push([geo, m, lx, ly, lz, o]);
  P(BOX(1.78, 0.55, 4.4), body, 0, 0.62, 0);
  P(BOX(1.62, 0.5, 2.1), body, 0, 1.12, -0.2);
  P(BOX(1.64, 0.42, 1.95), g, 0, 1.13, -0.2);         // windows band
  P(BOX(1.8, 0.12, 4.44), ch, 0, 0.42, 0);              // trim
  P(BOX(1.7, 0.18, 0.12), ch, 0, 0.55, 2.22);           // bumper front
  P(BOX(1.7, 0.18, 0.12), ch, 0, 0.55, -2.22);
  P(BOX(0.36, 0.12, 0.04), plain({ color: 0xfff2d0, emissive: burnt ? 0 : 0x332a18, roughness: 0.2 }), 0.58, 0.72, 2.22);
  P(BOX(0.36, 0.12, 0.04), plain({ color: 0xfff2d0, emissive: burnt ? 0 : 0x332a18, roughness: 0.2 }), -0.58, 0.72, 2.22);
  P(BOX(0.4, 0.1, 0.04), plain({ color: 0x5a0d0a, roughness: 0.3 }), 0.6, 0.75, -2.22);
  P(BOX(0.4, 0.1, 0.04), plain({ color: 0x5a0d0a, roughness: 0.3 }), -0.6, 0.75, -2.22);
  for (const [wx, wz] of [[0.82, 1.35], [-0.82, 1.35], [0.82, -1.4], [-0.82, -1.4]]) {
    if (burnt && wx < 0 && wz < 0) continue;
    P(cyl(0.33, 0.33, 0.24, 16), rub, wx, 0.33, wz, { rz: Math.PI / 2 });
    P(cyl(0.18, 0.18, 0.25, 10), ch, wx, 0.33, wz, { rz: Math.PI / 2 });
  }
  const c = Math.cos(ry), s = Math.sin(ry);
  for (const [geo, m, lx, ly, lz, o] of parts) W.add(geo, m, x + lx * c + lz * s, ly - (burnt ? 0.06 : 0), z - lx * s + lz * c, { ry, rz: o.rz, rx: o.rx });
  // collider: two boxes approximating the rotated car
  const hl = 2.2, hw = 0.9;
  for (const k of [-1, 0, 1]) { const cx = x + s * k * 1.4, cz = z + c * k * 1.4; W.col(cx - hw * 1.05, cx + hw * 1.05, cz - hw * 1.05, cz + hw * 1.05, 0, 1.35); }
}
export function dumpster(W, x, z, ry = 0, color = '#2f4a37') {
  const m = mat('rustpaint', { color });
  W.box(x, 0.65, z, 1.9, 1.2, 1.1, m, { ry });
  W.box(x, 1.29, z, 1.94, 0.08, 1.16, M.black, { ry, rx: 0, col: false });
}
export function sandbags(W, x, z, len, alongX, rows = 3) {
  const m = mat('canvas', { color: '#9a8a6a' });
  const geo = new THREE.SphereGeometry(0.5, 10, 6); geo.scale(0.55, 0.22, 0.32);
  for (let r = 0; r < rows; r++) {
    const n = Math.floor(len / 0.55);
    for (let i = 0; i < n; i++) {
      const o = -len / 2 + (i + 0.5 + (r % 2) * 0.5) * (len / n); if (o > len / 2) continue;
      W.add(geo, m, x + (alongX ? o : 0), 0.11 + r * 0.2, z + (alongX ? 0 : o), { ry: alongX ? 0 : Math.PI / 2 + (Math.random() - .5) * .2 });
    }
  }
  W.col(x - (alongX ? len / 2 : 0.25), x + (alongX ? len / 2 : 0.25), z - (alongX ? 0.25 : len / 2), z + (alongX ? 0.25 : len / 2), 0, rows * 0.2 + 0.05);
}
// sodium street lamp; returns light
export function streetLamp(W, x, z, ax, az, color = 0xffa04a, intensity = 60, o = {}) {
  const pole = mat('rustpaint', { color: '#3f4440' }), h = o.h || 5.4;
  W.add(cyl(0.07, 0.1, h, 10), pole, x, h / 2, z);
  W.col(x - 0.12, x + 0.12, z - 0.12, z + 0.12, 0, h);
  const lx = x + ax * 1.2, lz = z + az * 1.2;
  W.add(BOX(Math.abs(ax) > 0 ? 1.3 : 0.08, 0.08, Math.abs(az) > 0 ? 1.3 : 0.08), pole, x + ax * 0.6, h - 0.05, z + az * 0.6);
  W.add(BOX(0.42, 0.12, 0.26), pole, lx, h - 0.12, lz, { ry: Math.atan2(ax, az) });
  W.add(BOX(0.34, 0.03, 0.2), plain({ color: 0xffe0b0, emissive: color, ei: 3 }), lx, h - 0.19, lz, { cast: false, ry: Math.atan2(ax, az) });
  const L = W.lamp('spot', lx, h - 0.25, lz, color, intensity, 22, { angle: 1.0, pen: 0.7, tx: lx, ty: 0, tz: lz, shadow: o.shadow, prio: o.prio ?? 2, flicker: o.flicker });
  const gl = glow(W, lx, h - 0.24, lz, color, 1.4, 0.7);
  if (o.flicker) W.flicker[W.flicker.length - 1].glow = gl;
  return L;
}
export function hangingLight(W, x, y, z, color = 0xe8f0ff, intensity = 14, o = {}) {
  const tube = plain({ color: 0xffffff, emissive: color, ei: 2.2, roughness: 0.3 });
  const hous = mat('rustpaint', { color: '#4a4d50' });
  W.add(BOX(1.3, 0.06, 0.22), hous, x, y + 0.03, z, { ry: o.ry || 0, cast: false });
  W.add(cyl(0.025, 0.025, 1.18, 8), tube, x, y - 0.02, z, { rz: Math.PI / 2, ry: o.ry || 0, cast: false });
  if (o.cord) for (const s of [-0.5, 0.5]) W.add(cyl(0.006, 0.006, o.cord, 4), M.black, x + Math.cos(o.ry || 0) * s, y + o.cord / 2, z - Math.sin(o.ry || 0) * s, { cast: false });
  const L = W.lamp('point', x, y - 0.25, z, color, intensity, o.dist || 14, { flicker: o.flicker, shadow: o.shadow, prio: o.prio ?? 1 });
  const gl = glow(W, x, y - 0.03, z, color, 1.5, 0.35);
  if (o.flicker) W.flicker[W.flicker.length - 1].glow = gl;
  return L;
}
export function shelf(W, x, z, alongX, len = 2.4, h = 2.2) {
  const m = mat('rustpaint', { color: '#5a6a72' }), wood = mat('woodrough', { color: '#a89070' }), box = mat('canvas', { color: '#a08460' });
  const d = 0.6, sx = alongX ? len : d, sz = alongX ? d : len;
  for (const a of [-1, 1]) for (const b of [-1, 1]) W.box(x + (alongX ? a * len / 2 : b * d / 2), h / 2, z + (alongX ? b * d / 2 : a * len / 2), 0.05, h, 0.05, m, { col: false });
  for (let i = 0; i < 4; i++) {
    const yy = 0.15 + i * (h - 0.2) / 3;
    W.box(x, yy, z, sx, 0.04, sz, wood, { col: false });
    if (i < 3) for (let k = 0; k < 3; k++) if (W.rng() < 0.7) {
      const bw = 0.3 + W.rng() * 0.25, bh = 0.2 + W.rng() * 0.3, o = (k - 1) * len / 3 + (W.rng() - 0.5) * 0.2;
      W.box(x + (alongX ? o : 0), yy + 0.02 + bh / 2, z + (alongX ? 0 : o), bw, bh, Math.min(d - 0.06, bw), box, { col: false, ry: (W.rng() - .5) * .3 });
    }
  }
  W.col(x - sx / 2, x + sx / 2, z - sz / 2, z + sz / 2, 0, h);
}
export function table(W, x, z, w = 1.6, d = 0.9, ry = 0, m) {
  m = m || mat('woodrough', { color: '#8a6a4c' });
  W.box(x, 0.76, z, w, 0.05, d, m, { ry, col: false });
  const c = Math.cos(ry), s = Math.sin(ry);
  for (const [a, b] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) { const lx = a * (w / 2 - 0.06), lz = b * (d / 2 - 0.06); W.box(x + lx * c + lz * s, 0.37, z - lx * s + lz * c, 0.05, 0.74, 0.05, mat('rustpaint', { color: '#333' }), { col: false }); }
  const hw = Math.abs(w * c) / 2 + Math.abs(d * s) / 2, hd = Math.abs(w * s) / 2 + Math.abs(d * c) / 2;
  W.col(x - hw, x + hw, z - hd, z + hd, 0, 0.78);
}
export function chair(W, x, z, ry = 0, tipped = false) {
  const m = mat('woodrough', { color: '#6a5040' });
  if (tipped) { W.add(BOX(0.42, 0.04, 0.42), m, x, 0.22, z, { rz: 1.4, ry }); W.add(BOX(0.42, 0.5, 0.04), m, x + 0.2, 0.05, z, { rx: Math.PI / 2, ry }); return; }
  W.add(BOX(0.42, 0.04, 0.42), m, x, 0.46, z, { ry });
  const c = Math.cos(ry), s = Math.sin(ry);
  W.add(BOX(0.42, 0.5, 0.04), m, x - s * 0.19, 0.72, z - c * 0.19, { ry });
  for (const [a, b] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) W.add(BOX(0.035, 0.46, 0.035), m, x + (a * c + b * s) * 0.18, 0.23, z + (-a * s + b * c) * 0.18, { ry });
}
export function bed(W, x, z, alongX) {
  const frame = mat('rustpaint', { color: '#6e7570' }), sheet = mat('canvas', { color: '#b8b4a6' });
  const L = 2, w = 0.95, sx = alongX ? L : w, sz = alongX ? w : L;
  W.box(x, 0.45, z, sx, 0.16, sz, sheet);
  for (const a of [-1, 1]) for (const b of [-1, 1]) W.box(x + (alongX ? a * L / 2 : b * w / 2), 0.35, z + (alongX ? b * w / 2 : a * L / 2), 0.04, 0.7, 0.04, frame, { col: false });
  W.box(x + (alongX ? -L / 2 : 0), 0.75, z + (alongX ? 0 : -L / 2), alongX ? 0.04 : w, 0.4, alongX ? w : 0.04, frame, { col: false });
  W.add(new THREE.SphereGeometry(0.3, 10, 6).scale(1, 0.3, 0.6), sheet, x + (alongX ? -L / 2 + 0.3 : 0), 0.58, z + (alongX ? 0 : -L / 2 + 0.3));
}
export function tree(W, x, z, s = 1) {
  const bark = mat('woodrough', { color: '#5a4a3a', scale: 0.8 }), needle = plain({ color: 0x1a241a, roughness: 1 });
  W.add(cyl(0.08 * s, 0.22 * s, 7 * s, 8), bark, x, 3.5 * s, z);
  for (let i = 0; i < 4; i++) {
    const r = (1.9 - i * 0.38) * s, h = 2.2 * s, y = 2.2 * s + i * 1.25 * s;
    W.add(new THREE.ConeGeometry(r, h, 9), needle, x, y + h / 2, z, { ry: i * 0.7 });
  }
  W.col(x - 0.25 * s, x + 0.25 * s, z - 0.25 * s, z + 0.25 * s, 0, 7);
}
export function deadTree(W, x, z, s = 1) {
  const bark = mat('woodrough', { color: '#4a3e34', scale: 0.8 });
  W.add(cyl(0.07 * s, 0.2 * s, 6 * s, 7), bark, x, 3 * s, z, { rz: (W.rng() - .5) * .15 });
  for (let i = 0; i < 5; i++) {
    const a = W.rng() * TAU, l = (1.2 + W.rng()) * s, y = (2.5 + W.rng() * 3) * s;
    W.add(cyl(0.02 * s, 0.06 * s, l, 5), bark, x + Math.sin(a) * l * 0.4, y, z + Math.cos(a) * l * 0.4, { rx: Math.cos(a) * 0.9, rz: -Math.sin(a) * 0.9 });
  }
  W.col(x - 0.22 * s, x + 0.22 * s, z - 0.22 * s, z + 0.22 * s, 0, 6);
}
let chainTex = null;
function chainLink() {
  if (chainTex) return chainTex;
  const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d');
  x.strokeStyle = '#c8ccd0'; x.lineWidth = 3;
  x.beginPath(); x.moveTo(0, 32); x.lineTo(32, 0); x.lineTo(64, 32); x.lineTo(32, 64); x.closePath(); x.stroke();
  x.beginPath(); x.moveTo(-32, 32); x.lineTo(0, 0); x.moveTo(64, 0); x.lineTo(96, 32); x.stroke();
  chainTex = new THREE.CanvasTexture(c); chainTex.wrapS = chainTex.wrapT = THREE.RepeatWrapping; chainTex.anisotropy = 4;
  return chainTex;
}
export function fence(W, x0, z0, x1, z1, h = 2.6) {
  const L = Math.hypot(x1 - x0, z1 - z0), ry = Math.atan2(x1 - x0, z1 - z0) - Math.PI / 2;
  const t = chainLink().clone(); t.needsUpdate = true; t.repeat.set(L / 0.12, h / 0.12);
  const m = new THREE.MeshStandardMaterial({ map: t, alphaMap: t, alphaTest: 0.5, color: 0x8c9196, metalness: 0.8, roughness: 0.45, side: THREE.DoubleSide, transparent: false });
  m.userData.ts = 1;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(L, h), m); mesh.position.set((x0 + x1) / 2, h / 2, (z0 + z1) / 2); mesh.rotation.y = ry; mesh.castShadow = true; mesh.receiveShadow = true;
  W.root.add(mesh);
  const post = mat('rustpaint', { color: '#6a6f72' }), n = Math.ceil(L / 3);
  for (let i = 0; i <= n; i++) { const f = i / n; W.add(cyl(0.035, 0.035, h + 0.1, 6), post, x0 + (x1 - x0) * f, h / 2, z0 + (z1 - z0) * f); }
  W.add(cyl(0.025, 0.025, L, 6), post, (x0 + x1) / 2, h, (z0 + z1) / 2, { rz: Math.PI / 2, ry });
  W.col(Math.min(x0, x1) - 0.08, Math.max(x0, x1) + 0.08, Math.min(z0, z1) - 0.08, Math.max(z0, z1) + 0.08, 0, h);
}
export function tires(W, x, z, n = 3) {
  const g = new THREE.TorusGeometry(0.3, 0.12, 8, 16);
  for (let i = 0; i < n; i++) W.add(g, M.rubber, x + (W.rng() - .5) * 0.06, 0.12 + i * 0.22, z, { rx: Math.PI / 2 });
  W.col(x - 0.42, x + 0.42, z - 0.42, z + 0.42, 0, n * 0.22 + 0.05);
}
export function debris(W, x, z, r = 2, n = 8) {
  const wood = mat('woodrough', { color: '#8a7058' }), conc = mat('concrete');
  for (let i = 0; i < n; i++) {
    const a = W.rng() * TAU, d = W.rng() * r, px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d;
    if (W.rng() < 0.5) W.add(BOX(0.8 + W.rng(), 0.04, 0.14), wood, px, 0.03, pz, { ry: W.rng() * TAU, rz: (W.rng() - .5) * 0.2, cast: false });
    else { const s = 0.1 + W.rng() * 0.2; W.add(new THREE.DodecahedronGeometry(s, 0), conc, px, s * 0.6, pz, { ry: W.rng() * TAU, rx: W.rng() * 3, wuv: true }); }
  }
}
export function papers(W, x, z, r = 2, n = 10) {
  const m = plain({ color: 0xc8c0aa, roughness: 0.95, side: THREE.DoubleSide });
  const g = new THREE.PlaneGeometry(0.22, 0.3); g.rotateX(-Math.PI / 2);
  for (let i = 0; i < n; i++) { const a = W.rng() * TAU, d = W.rng() * r; W.add(g, m, x + Math.cos(a) * d, 0.006 + i * 0.0005, z + Math.sin(a) * d, { ry: W.rng() * TAU, cast: false }); }
}
export function pipe(W, x0, y, z0, x1, z1, r = 0.12, color = '#5d6a5a') {
  const L = Math.hypot(x1 - x0, z1 - z0), ry = Math.atan2(x1 - x0, z1 - z0);
  const g = cyl(r, r, L, 10); g.rotateX(Math.PI / 2);
  W.add(g, mat('rustpaint', { color }), (x0 + x1) / 2, y, (z0 + z1) / 2, { ry });
}
export function bodyBag(W, x, z, ry) {
  const g = new THREE.CapsuleGeometry(0.25, 1.3, 4, 10); g.rotateZ(Math.PI / 2); g.scale(1, 0.6, 1);
  W.add(g, plain({ color: 0x16181a, roughness: 0.35, metalness: 0.1 }), x, 0.15, z, { ry });
}
export function forklift(W, x, z, ry) {
  const y = mat('rustpaint', { color: '#c9a227' }), k = M.black, c = Math.cos(ry), s = Math.sin(ry);
  const P = (geo, m, lx, ly, lz, o = {}) => W.add(geo, m, x + lx * c + lz * s, ly, z - lx * s + lz * c, { ry, ...o });
  P(BOX(1.1, 0.8, 1.9), y, 0, 0.75, 0); P(BOX(1.0, 0.05, 1.0), k, 0, 2.15, -0.1);
  for (const sx of [-0.45, 0.45]) for (const sz of [0.35, -0.55]) P(BOX(0.05, 1.4, 0.05), k, sx, 1.45, sz);
  P(BOX(0.9, 2.4, 0.1), k, 0, 1.2, 1.0); P(BOX(0.12, 0.05, 1.1), mat('gunmetal'), 0.3, 0.12, 1.55); P(BOX(0.12, 0.05, 1.1), mat('gunmetal'), -0.3, 0.12, 1.55);
  for (const [wx, wz] of [[0.55, 0.6], [-0.55, 0.6], [0.55, -0.65], [-0.55, -0.65]]) P(cyl(0.28, 0.28, 0.22, 14), M.rubber, wx, 0.28, wz, { rz: Math.PI / 2 });
  W.col(x - 1.1, x + 1.1, z - 1.1, z + 1.1, 0, 2.2);
}
export function counter(W, x0, z0, x1, z1, h = 1.0, top) {
  const m = mat('woodrough', { color: '#5a4030' }); top = top || plain({ color: 0xa09a90, roughness: 0.4, metalness: 0.1 });
  W.box((x0 + x1) / 2, h / 2, (z0 + z1) / 2, Math.abs(x1 - x0), h, Math.abs(z1 - z0), m);
  W.box((x0 + x1) / 2, h + 0.03, (z0 + z1) / 2, Math.abs(x1 - x0) + 0.06, 0.06, Math.abs(z1 - z0) + 0.06, top, { col: false });
}
export function bloodPool(W, x, z, s = 1) {
  const sp = SPR['blood' + Math.floor(W.rng() * 4)];
  if (!sp) return;
  const m = new THREE.MeshStandardMaterial({ map: sp, transparent: true, depthWrite: false, roughness: 0.15, metalness: 0, color: 0x5a0b06, polygonOffset: true, polygonOffsetFactor: -2 });
  const g = new THREE.PlaneGeometry(1.6 * s, 1.6 * s); g.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(g, m); mesh.position.set(x, 0.008, z); mesh.rotation.y = W.rng() * TAU; mesh.receiveShadow = true; mesh.renderOrder = 1;
  W.root.add(mesh);
}
// neon tube text (motel sign): small emissive boxes along a polyline per letter
export function neonSign(W, x, y, z, ry, text, color) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 128; const g = c.getContext('2d');
  g.fillStyle = '#000'; g.fillRect(0, 0, 512, 128);
  g.font = 'bold 92px "Arial Narrow", Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.shadowColor = color; g.shadowBlur = 18; g.strokeStyle = color; g.lineWidth = 7; g.strokeText(text, 256, 68);
  g.shadowBlur = 0; g.lineWidth = 3; g.strokeStyle = '#fff'; g.strokeText(text, 256, 68);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.MeshBasicMaterial({ map: t, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, color: 0xffffff, fog: true });
  m.toneMapped = false;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(4, 1), m); mesh.position.set(x, y, z); mesh.rotation.y = ry;
  W.root.add(mesh);
  return mesh;
}
