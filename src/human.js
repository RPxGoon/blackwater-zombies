// Procedural humanoid used for zombies and the player's operator.
// One SkinnedMesh per body: every part is rigidly bound to one bone, so a body costs ~4 draw calls.
import { THREE, srng } from './util.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mat, plain } from './assets.js';

// bone name, parent, rest offset from parent
export const BONES = [
  ['hips', -1, [0, 0.98, 0]], ['spine', 0, [0, 0.12, 0]], ['chest', 1, [0, 0.2, 0]], ['neck', 2, [0, 0.21, 0]], ['head', 3, [0, 0.09, 0.01]],
  ['armL', 2, [0.2, 0.16, 0]], ['foreL', 5, [0, -0.29, 0]], ['handL', 6, [0, -0.26, 0]],
  ['armR', 2, [-0.2, 0.16, 0]], ['foreR', 8, [0, -0.29, 0]], ['handR', 9, [0, -0.26, 0]],
  ['thighL', 0, [0.1, -0.05, 0]], ['shinL', 11, [0, -0.44, 0]], ['footL', 12, [0, -0.42, 0]],
  ['thighR', 0, [-0.1, -0.05, 0]], ['shinR', 14, [0, -0.44, 0]], ['footR', 15, [0, -0.42, 0]],
];
export const BI = Object.fromEntries(BONES.map((b, i) => [b[0], i]));
const REST = []; // model-space rest position of each bone
for (let i = 0; i < BONES.length; i++) { const [, p, o] = BONES[i]; const base = p < 0 ? [0, 0, 0] : REST[p]; REST[i] = [base[0] + o[0], base[1] + o[1], base[2] + o[2]]; }
export { REST };

const capsule = (r, len, sx = 1, sz = 1, seg = 10) => { const g = new THREE.CapsuleGeometry(r, Math.max(0.001, len), 4, seg); g.scale(sx, 1, sz); return g; };
const sphere = (r, sx = 1, sy = 1, sz = 1, w = 14, h = 10) => { const g = new THREE.SphereGeometry(r, w, h); g.scale(sx, sy, sz); return g; };
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d, 1, 1, 1);
const cyl = (r0, r1, h, s = 10) => new THREE.CylinderGeometry(r0, r1, h, s);

// material slots
export const SLOT = { skin: 0, cloth: 1, denim: 2, eyes: 3, gore: 4, gear: 5 };

// Body description → merged skinned geometry
// parts: {bone, slot, geo, at:[x,y,z] (bone-local), rot:[x,y,z], color:'#hex', grime}
function bake(parts, seed) {
  const rnd = srng(seed);
  const groups = {};
  const col = new THREE.Color(), dark = new THREE.Color(0x2a0a06), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler();
  for (const p of parts) {
    const g = p.geo.index ? p.geo.toNonIndexed() : p.geo;
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
    E.set(...(p.rot || [0, 0, 0])); Q.setFromEuler(E);
    const r = REST[BI[p.bone]], at = p.at || [0, 0, 0];
    M.compose(new THREE.Vector3(r[0] + at[0], r[1] + at[1], r[2] + at[2]), Q, new THREE.Vector3(1, 1, 1));
    g.applyMatrix4(M);
    const n = g.attributes.position.count, bi = BI[p.bone];
    const si = new Uint16Array(n * 4), sw = new Float32Array(n * 4), c = new Float32Array(n * 3);
    col.set(p.color || '#ffffff');
    const pos = g.attributes.position;
    for (let i = 0; i < n; i++) {
      si[i * 4] = bi; sw[i * 4] = 1;
      // grime and blood: darken by a smooth pseudo-noise of position
      let k = 1;
      if (p.grime) {
        const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
        const v = Math.sin(x * 23 + seed) * Math.sin(y * 17 + seed * 0.3) * Math.sin(z * 19 + seed * 0.7);
        k = 1 - Math.max(0, v) * p.grime;
      }
      const blood = p.blood ? Math.max(0, Math.sin(pos.getY(i) * 31 + seed * 1.7 + pos.getX(i) * 13) - 0.55) * p.blood * 2 : 0;
      c[i * 3] = (col.r * k) * (1 - blood) + dark.r * blood; c[i * 3 + 1] = (col.g * k) * (1 - blood) + dark.g * blood; c[i * 3 + 2] = (col.b * k) * (1 - blood) + dark.b * blood;
    }
    g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4));
    g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
    g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    (groups[p.slot] = groups[p.slot] || []).push(g);
  }
  const slots = Object.keys(groups).map(Number).sort((a, b) => a - b);
  const merged = mergeGeometries(slots.map(s => mergeGeometries(groups[s], false)), true);
  merged.userData.slots = slots; // group i uses material slot slots[i]
  merged.computeBoundingSphere();
  merged.boundingSphere.radius = 2.2;
  return merged;
}

// ---- body parts ----
function head(o, parts) {
  const S = o.headScale || 1;
  parts.push({ bone: 'head', slot: SLOT.skin, geo: sphere(0.112 * S, 0.88, 1.06, 1), at: [0, 0.1, 0], color: o.skin, grime: o.grime });
  parts.push({ bone: 'head', slot: SLOT.skin, geo: box(0.13 * S, 0.07, 0.1), at: [0, 0.015, 0.045], rot: [0.2, 0, 0], color: o.skin, grime: o.grime }); // jaw
  parts.push({ bone: 'head', slot: SLOT.skin, geo: box(0.032, 0.05, 0.04), at: [0, 0.085, 0.108], rot: [-0.25, 0, 0], color: o.skin }); // nose
  parts.push({ bone: 'head', slot: SLOT.skin, geo: box(0.17 * S, 0.03, 0.05), at: [0, 0.125, 0.085], color: o.skin, grime: o.grime }); // brow
  for (const s of [-1, 1]) parts.push({ bone: 'head', slot: SLOT.skin, geo: sphere(0.03, 0.4, 1, 0.75, 8, 6), at: [s * 0.1 * S, 0.09, 0], color: o.skin }); // ears
  if (o.zombie) {
    for (const s of [-1, 1]) parts.push({ bone: 'head', slot: SLOT.eyes, geo: sphere(0.016, 1, 0.8, 1, 8, 6), at: [s * 0.04, 0.1, 0.098] });
    parts.push({ bone: 'head', slot: SLOT.gore, geo: box(0.07, 0.018, 0.02), at: [0, 0.03, 0.1] }); // open mouth
    if (o.wound) parts.push({ bone: 'head', slot: SLOT.gore, geo: sphere(0.04, 1, 0.6, 0.5, 8, 6), at: [0.06, 0.16, 0.06] });
  } else {
    for (const s of [-1, 1]) parts.push({ bone: 'head', slot: SLOT.eyes, geo: sphere(0.012, 1, 0.7, 0.6, 8, 6), at: [s * 0.038, 0.1, 0.1] });
  }
  if (o.hair) parts.push({ bone: 'head', slot: SLOT.denim, geo: sphere(0.118 * S, 0.9, 0.75, 1.02, 12, 8), at: [0, 0.14, -0.01], color: o.hair, grime: 0.2 });
}
function torso(o, parts) {
  const W = o.build || 1, top = o.shirtSlot ?? SLOT.cloth;
  parts.push({ bone: 'neck', slot: SLOT.skin, geo: cyl(0.05, 0.058, 0.12), at: [0, 0.04, 0], color: o.skin, grime: o.grime });
  // chest and shoulders
  parts.push({ bone: 'chest', slot: top, geo: capsule(0.16 * W, 0.16, 1.18, 0.66), at: [0, 0.05, 0], color: o.shirt, grime: o.grime, blood: o.blood });
  for (const s of [-1, 1]) parts.push({ bone: 'chest', slot: top, geo: sphere(0.075 * W, 1.1, 0.8, 1, 10, 8), at: [s * 0.16 * W, 0.14, 0], color: o.shirt, grime: o.grime });
  // belly
  const belly = o.belly || 0;
  parts.push({ bone: 'spine', slot: top, geo: capsule(0.14 * W + belly * 0.1, 0.1, 1.1, 0.75 + belly * 0.5), at: [0, 0.06, belly * 0.06], color: o.shirt, grime: o.grime, blood: o.blood });
  if (belly) parts.push({ bone: 'spine', slot: SLOT.skin, geo: sphere(0.2 + belly * 0.08, 1.05, 0.95, 1), at: [0, 0.04, 0.1], color: o.skin2 || o.skin, grime: 0.3, blood: 0.4 });
  if (o.ribs) { parts.push({ bone: 'chest', slot: SLOT.gore, geo: box(0.12, 0.16, 0.05), at: [0.06, 0.02, 0.1] });
    for (let i = 0; i < 4; i++) parts.push({ bone: 'chest', slot: SLOT.skin, geo: box(0.13, 0.012, 0.012), at: [0.06, -0.04 + i * 0.04, 0.125], color: '#d8ccb4' }); }
  parts.push({ bone: 'hips', slot: SLOT.denim, geo: capsule(0.14 * W, 0.06, 1.15, 0.78), at: [0, 0.0, 0], color: o.pants, grime: o.grime });
  if (o.belt) parts.push({ bone: 'hips', slot: SLOT.gear, geo: cyl(0.163 * W, 0.163 * W, 0.045, 16).scale(1.12, 1, 0.78), at: [0, 0.08, 0], color: o.belt });
  if (o.jacket) { // open jacket panels over the shirt
    for (const s of [-1, 1]) parts.push({ bone: 'chest', slot: SLOT.cloth, geo: box(0.17 * W, 0.36, 0.25), at: [s * 0.1 * W, 0.0, -0.005], color: o.jacket, grime: o.grime });
    parts.push({ bone: 'spine', slot: SLOT.cloth, geo: box(0.34 * W, 0.2, 0.22), at: [0, 0.02, -0.01], color: o.jacket, grime: o.grime });
    parts.push({ bone: 'chest', slot: SLOT.cloth, geo: box(0.3 * W, 0.08, 0.2), at: [0, 0.2, -0.04], rot: [-0.3, 0, 0], color: o.jacket }); // collar
  }
  if (o.vest) for (const s of [-1, 1]) parts.push({ bone: 'chest', slot: SLOT.cloth, geo: box(0.15 * W, 0.34, 0.27), at: [s * 0.095 * W, 0.0, 0], color: o.vest, grime: 0.15 });
  if (o.armor) {
    parts.push({ bone: 'chest', slot: SLOT.gear, geo: box(0.34 * W, 0.34, 0.27), at: [0, 0.03, 0.005], color: o.armor });
    for (let i = 0; i < 3; i++) parts.push({ bone: 'chest', slot: SLOT.gear, geo: box(0.07, 0.11, 0.05), at: [-0.1 + i * 0.1, -0.06, 0.15], color: o.armor });
  }
}
function arm(s, o, parts) {
  const L = s > 0 ? 'L' : 'R', W = o.build || 1, sleeve = o.sleeves?.[L] ?? 1;
  const ua = sleeve > 0 ? (o.jacket ? SLOT.cloth : o.shirtSlot ?? SLOT.cloth) : SLOT.skin, uc = sleeve > 0 ? (o.jacket || o.shirt) : o.skin;
  if (!o.missing?.['arm' + L]) {
    parts.push({ bone: 'arm' + L, slot: ua, geo: capsule(0.058 * W, 0.2, 1, 1, 8), at: [0, -0.14, 0], color: uc, grime: o.grime });
    const fa = sleeve > 1 ? ua : SLOT.skin, fc = sleeve > 1 ? uc : o.skin;
    parts.push({ bone: 'fore' + L, slot: fa, geo: capsule(0.048 * W, 0.19, 1, 1, 8), at: [0, -0.13, 0], color: fc, grime: o.grime, blood: o.blood });
    const hs = o.gloves ? SLOT.gear : SLOT.skin;
    parts.push({ bone: 'hand' + L, slot: hs, geo: box(0.075, 0.1, 0.035), at: [0, -0.05, 0.005], color: o.gloves || o.skin });
    parts.push({ bone: 'hand' + L, slot: hs, geo: box(0.07, 0.06, 0.03), at: [0, -0.115, 0.012], rot: [0.5, 0, 0], color: o.gloves || o.skin }); // fingers
    parts.push({ bone: 'hand' + L, slot: hs, geo: box(0.025, 0.06, 0.025), at: [s * 0.04, -0.06, 0.03], rot: [0, 0, s * 0.5], color: o.gloves || o.skin }); // thumb
    if (o.zombie && o.bone?.['fore' + L]) parts.push({ bone: 'fore' + L, slot: SLOT.gore, geo: capsule(0.03, 0.1, 1, 1, 6), at: [0.02 * s, -0.12, 0.03] });
  }
}
function leg(s, o, parts) {
  const L = s > 0 ? 'L' : 'R', W = o.build || 1;
  parts.push({ bone: 'thigh' + L, slot: SLOT.denim, geo: capsule(0.082 * W, 0.28, 1, 1, 9), at: [0, -0.21, 0], color: o.pants, grime: o.grime, blood: o.blood * 0.5 });
  const torn = o.tornLeg === L;
  parts.push({ bone: 'shin' + L, slot: torn ? SLOT.skin : SLOT.denim, geo: capsule(torn ? 0.05 : 0.064 * W, 0.28, 1, 1, 9), at: [0, -0.2, 0], color: torn ? o.skin : o.pants, grime: o.grime });
  parts.push({ bone: 'foot' + L, slot: SLOT.gear, geo: box(0.1, 0.09, 0.24), at: [0, -0.03, 0.05], color: o.shoes || '#2a2420' });
  parts.push({ bone: 'foot' + L, slot: SLOT.gear, geo: box(0.105, 0.025, 0.25), at: [0, -0.07, 0.05], color: '#151311' }); // sole
}

// ---- zombie variants ----
const SKINS = ['#a3a891', '#9aa39a', '#b0a58f', '#8f9a8a', '#a8a2a0', '#7d8678', '#b8ad98', '#6f6458'];
const SHIRTS = ['#6d6a5e', '#4a5a6e', '#7a3a30', '#5a6a48', '#8c8270', '#3a3a3c', '#a08850', '#6a4a5a', '#d0ccc0', '#2a4058'];
const PANTS = ['#3c4a62', '#4a4438', '#2e3034', '#5a5048', '#3a4a3a', '#6a6050'];
const HAIR = ['#2a2420', '#4a3a2a', '#5a5048', '#1a1816', '#8a8070', null, null];

export function zombieVariant(type, seed) {
  const r = srng(seed * 977 + 13), pk = a => a[Math.floor(r() * a.length)];
  const o = {
    zombie: true, skin: pk(SKINS), shirt: pk(SHIRTS), pants: pk(PANTS), hair: pk(HAIR), grime: 0.45 + r() * 0.3, blood: 0.4 + r() * 0.6,
    build: 0.95 + r() * 0.12, sleeves: { L: r() < 0.3 ? 0 : r() < 0.5 ? 2 : 1, R: r() < 0.3 ? 0 : r() < 0.5 ? 2 : 1 },
    tornLeg: r() < 0.3 ? (r() < .5 ? 'L' : 'R') : null, ribs: r() < 0.25, wound: r() < 0.4, bone: { foreL: r() < 0.2, foreR: r() < 0.2 },
    jacket: r() < 0.25 ? pk(['#3a3028', '#2a3040', '#4a4030']) : null,
  };
  if (type === 'bloater') { o.belly = 1.4; o.build = 1.2; o.shirt = '#6a6a50'; o.skin2 = '#8a9a5a'; o.ribs = false; o.jacket = null; }
  if (type === 'brute') { o.build = 1.25; o.armor = '#2c2f33'; o.jacket = null; o.shirt = '#2a2a2a'; o.sleeves = { L: 0, R: 0 }; o.headScale = 1.08; o.skin = '#8a8478'; }
  if (type === 'screamer') { o.skin = '#c4beb0'; o.hair = '#151515'; o.shirt = '#d8d4c8'; o.build = 0.88; o.jacket = null; } // hospital gown
  if (type === 'runner') { o.build = 0.92; }
  return o;
}
export function operatorLook(outfit, gear = {}) {
  const o = { skin: '#c69a7a', shirt: outfit.shirt, pants: outfit.pants, jacket: outfit.jacket !== outfit.shirt ? outfit.jacket : null, gloves: outfit.glove,
    hair: '#2a2018', grime: 0.08, blood: 0, build: 1, belt: '#2a2520', shoes: '#1e1c1a', vest: outfit.vest, armor: outfit.armor, sleeves: { L: 2, R: 2 } };
  return o;
}

export function buildBody(o, seed = 1) {
  const parts = [];
  head(o, parts); torso(o, parts);
  for (const s of [-1, 1]) { arm(s, o, parts); leg(s, o, parts); }
  return bake(parts, seed);
}

// shared materials
let ZM = null;
export function zombieMats() {
  if (ZM) return ZM;
  ZM = [];
  ZM[SLOT.skin] = mat('skin', { vc: true, roughness: 1, env: 0.5 });
  ZM[SLOT.cloth] = mat('cloth', { vc: true, env: 0.3 });
  ZM[SLOT.denim] = mat('denim', { vc: true, env: 0.3 });
  ZM[SLOT.eyes] = plain({ color: 0xffc860, emissive: 0xffaa30, ei: 4, roughness: 0.3 });
  ZM[SLOT.gore] = plain({ color: 0x4a0905, roughness: 0.25, metalness: 0.05 });
  ZM[SLOT.gear] = mat('leather', { vc: true, env: 0.4 });
  for (const m of ZM) { m.vertexColors = true; }
  ZM[SLOT.eyes].vertexColors = false; ZM[SLOT.gore].vertexColors = false;
  return ZM;
}
let OM = null;
export function operatorMats() {
  if (OM) return OM;
  OM = zombieMats().map(m => m.clone());
  OM[SLOT.skin] = plain({ color: 0xffffff, roughness: 0.62, env: 0.5 }); OM[SLOT.skin].vertexColors = true;
  OM[SLOT.eyes] = plain({ color: 0x151515, roughness: 0.1 });
  OM[SLOT.gear] = mat('leather', { vc: true, env: 0.6, roughness: 0.8 }); OM[SLOT.gear].vertexColors = true;
  return OM;
}

// create skeleton + mesh for a baked geometry
export function instance(geo, mats, perInstanceMats = false) {
  const bones = BONES.map(([name]) => { const b = new THREE.Bone(); b.name = name; return b; });
  BONES.forEach(([, p, off], i) => { bones[i].position.set(...off); if (p >= 0) bones[p].add(bones[i]); });
  const ms = geo.userData.slots.map(s => perInstanceMats ? mats[s].clone() : mats[s]);
  const mesh = new THREE.SkinnedMesh(geo, ms);
  mesh.add(bones[0]);
  mesh.bind(new THREE.Skeleton(bones));
  mesh.castShadow = true; mesh.receiveShadow = true;
  mesh.frustumCulled = true;
  const B = Object.fromEntries(BONES.map(([n], i) => [n, bones[i]]));
  return { mesh, B, bones, mats: ms };
}

// accessories for the operator (attached to bones)
export function addGear(B, kind, id, def) {
  if (!def || id === 'none') return null;
  const c = def.color || '#333', m = plain({ color: c, roughness: 0.6, metalness: id === 'crown' ? 0.9 : 0.1 });
  const leather = mat('leather', { color: c }), canvas = mat('canvas', { color: c }), gm = mat('gunmetal', { color: c });
  const g = new THREE.Group();
  const add = (geo, mm, x, y, z, rx = 0, ry = 0, rz = 0) => { const me = new THREE.Mesh(geo, mm); me.position.set(x, y, z); me.rotation.set(rx, ry, rz); me.castShadow = true; g.add(me); return me; };
  if (kind === 'head') {
    if (id === 'beanie') { add(sphere(0.125, 0.92, 0.75, 1.03, 14, 10), canvas, 0, 0.15, -0.005); add(cyl(0.118, 0.12, 0.05, 16).scale(0.92, 1, 1.03), canvas, 0, 0.12, 0); }
    if (id === 'cap') { add(sphere(0.12, 0.92, 0.6, 1.03, 14, 8), canvas, 0, 0.15, 0); add(box(0.16, 0.012, 0.11), canvas, 0, 0.145, 0.12, 0.15); }
    if (id === 'hardhat') { add(sphere(0.135, 0.95, 0.75, 1.05, 16, 10), m, 0, 0.15, 0); add(cyl(0.16, 0.16, 0.012, 20).scale(0.95, 1, 1.1), m, 0, 0.14, 0.01); }
    if (id === 'helmet') { add(sphere(0.14, 0.95, 0.8, 1.05, 16, 10), gm, 0, 0.15, -0.005); add(box(0.08, 0.04, 0.03), mat('gunmetal'), 0, 0.2, 0.13); add(cyl(0.012, 0.012, 0.08, 6), mat('gunmetal'), 0, 0.235, 0.14, Math.PI / 2); }
    if (id === 'riot') { add(sphere(0.145, 0.95, 0.85, 1.05, 16, 10), m, 0, 0.14, 0); const v = add(sphere(0.15, 0.95, 0.65, 1.05, 16, 8, ), plain({ color: 0x5a7080, transparent: true, opacity: 0.35, roughness: 0.05, env: 2 }), 0, 0.09, 0.03); v.castShadow = false; }
    if (id === 'crown') { add(cyl(0.12, 0.11, 0.07, 10, true).scale(0.95, 1, 1.02), m, 0, 0.19, 0); for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; add(new THREE.ConeGeometry(0.018, 0.07, 4), m, Math.sin(a) * 0.11, 0.25, Math.cos(a) * 0.115); } }
  }
  if (kind === 'face') {
    if (id === 'bandana') add(sphere(0.115, 0.92, 0.55, 1.06, 14, 8), canvas, 0, 0.04, 0.012);
    if (id === 'gasmask') { add(sphere(0.09, 1, 0.9, 0.8, 12, 8), leather, 0, 0.06, 0.07); add(cyl(0.035, 0.04, 0.06, 12), gm, 0.0, 0.03, 0.14, Math.PI / 2.4); for (const s of [-1, 1]) add(cyl(0.028, 0.028, 0.02, 12), plain({ color: 0x223040, roughness: 0.05, env: 2 }), s * 0.04, 0.11, 0.135, Math.PI / 2); }
    if (id === 'balaclava') add(sphere(0.118, 0.92, 1.07, 1.03, 14, 10), canvas, 0, 0.09, 0.003);
    if (id === 'skull') { add(sphere(0.1, 0.95, 1.05, 0.6, 14, 10), m, 0, 0.09, 0.07); for (const s of [-1, 1]) add(sphere(0.022, 1, 1, 0.6, 8, 6), plain({ color: 0x050505 }), s * 0.04, 0.1, 0.125); }
    if (id === 'visor') { add(box(0.2, 0.05, 0.08), gm, 0, 0.11, 0.08); for (const s of [-1, 1]) { add(cyl(0.022, 0.026, 0.07, 10), gm, s * 0.035, 0.11, 0.14, Math.PI / 2); add(cyl(0.018, 0.018, 0.005, 10), plain({ color: 0x40ff60, emissive: 0x30ff50, ei: 2 }), s * 0.035, 0.11, 0.177, Math.PI / 2); } }
  }
  if (kind === 'back') {
    if (id === 'pack') { add(box(0.3, 0.38, 0.16), canvas, 0, 0.0, -0.19); add(box(0.26, 0.14, 0.06), canvas, 0, -0.1, -0.29); }
    if (id === 'machete') { add(box(0.05, 0.55, 0.008), plain({ color: 0xa0a4a8, metalness: 1, roughness: 0.3 }), 0.05, 0.05, -0.17, 0, 0, 0.6); add(box(0.04, 0.14, 0.03), leather, -0.1, -0.2, -0.17, 0, 0, 0.6); }
    if (id === 'radio') { add(box(0.24, 0.32, 0.13), gm, 0, 0.0, -0.18); add(cyl(0.006, 0.006, 0.5, 4), mat('gunmetal'), 0.08, 0.38, -0.18); }
    if (id === 'tank') { for (const s of [-1, 1]) add(cyl(0.075, 0.075, 0.46, 14), m, s * 0.08, 0.0, -0.19); add(cyl(0.012, 0.012, 0.3, 6), gm, 0, 0.26, -0.19, 0, 0, Math.PI / 2); }
  }
  const bone = kind === 'back' ? B.chest : B.head;
  bone.add(g);
  return g;
}
