// The three maps. Each builds its geometry into a World and describes its sky, fog and weather.
import { THREE, TAU } from './util.js';
import { mat, plain } from './assets.js';
import { WEAPONS, PERKS } from './config.js';
import { worldGun } from './guns.js';
import * as P from './props.js';

const PI = Math.PI, HP = PI / 2;
const winHole = (at, w = 1.5) => ({ at, w, y0: 0.8, y1: 2.15 });
const doorHole = (at, w = 2.4, h = 2.6) => ({ at, w, y0: 0, y1: h });

// walls around a rectangle; sides: n (z0 edge), s (z1), w (x0), e (x1) -> holes array, or false to skip
function walls(W, [x0, z0, x1, z1], h, m, sides, o = {}) {
  if (sides.n !== false) W.wall(x0, z0, x1, z0, h, 0.3, m, sides.n || [], o);
  if (sides.s !== false) W.wall(x0, z1, x1, z1, h, 0.3, m, sides.s || [], o);
  if (sides.w !== false) W.wall(x0, z0, x0, z1, h, 0.3, m, sides.w || [], o);
  if (sides.e !== false) W.wall(x1, z0, x1, z1, h, 0.3, m, sides.e || [], o);
}
// skirting and a cap on top of an outdoor wall, for detail
function capWall(W, x0, z0, x1, z1, h, m) {
  const alongX = Math.abs(z1 - z0) < 1e-3, L = alongX ? Math.abs(x1 - x0) : Math.abs(z1 - z0);
  W.box((x0 + x1) / 2, h + 0.06, (z0 + z1) / 2, alongX ? L + 0.1 : 0.42, 0.12, alongX ? 0.42 : L + 0.1, m, { col: false });
}

function canvasTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); draw(g, w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

// gun mounted on a wall, with a plate showing the price. ry: direction the wall faces (normal = sin ry, cos ry)
export function wallBuy(W, id, x, z, ry, y = 1.45) {
  const def = WEAPONS[id], nx = Math.sin(ry), nz = Math.cos(ry);
  const tex = canvasTex(512, 256, (g, w, h) => {
    g.fillStyle = '#1b1712'; g.fillRect(0, 0, w, h);
    g.strokeStyle = 'rgba(230,220,200,.55)'; g.lineWidth = 6; g.setLineDash([18, 10]); g.strokeRect(14, 14, w - 28, h - 28);
    g.setLineDash([]); g.fillStyle = 'rgba(240,230,210,.85)'; g.font = 'bold 38px Arial'; g.textAlign = 'center';
    g.fillText(def.name.toUpperCase(), w / 2, h - 56); g.font = 'bold 34px Arial'; g.fillStyle = '#e8c36a'; g.fillText('$' + def.cost, w / 2, h - 18);
  });
  const plate = new THREE.Mesh(new THREE.PlaneGeometry(1.25, 0.62), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9 }));
  plate.position.set(x + nx * 0.17, y, z + nz * 0.17); plate.rotation.y = ry; plate.receiveShadow = true; W.root.add(plate);
  const gun = worldGun(def); gun.rotation.y = ry + HP; gun.position.set(x + nx * 0.24, y + 0.08, z + nz * 0.24);
  const sc = def.cls === 'pistol' ? 1.3 : 1; gun.scale.setScalar(sc); W.root.add(gun);
  P.glow(W, x + nx * 0.5, y + 0.1, z + nz * 0.5, 0xffd9a0, 1.4, 0.16);
  const it = { type: 'wall', id, pos: new THREE.Vector3(x + nx * 0.9, 1.2, z + nz * 0.9), r: 1.6 };
  W.interact.push(it); W.wallBuys.push(it);
  return it;
}

// drink machine for a perk
export function perkMachine(W, id, x, z, ry) {
  const d = PERKS[id], nx = Math.sin(ry), nz = Math.cos(ry);
  const col = new THREE.Color(d.color);
  const body = mat('rustpaint', { color: '#' + col.clone().multiplyScalar(0.75).getHexString() });
  W.box(x, 1.05, z, 1.0, 2.1, 0.8, body, { ry });
  W.box(x, 2.17, z, 1.06, 0.14, 0.86, mat('rustpaint', { color: '#2a2a2a' }), { ry, col: false });
  const sign = canvasTex(512, 160, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, d.color); gr.addColorStop(1, '#000'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
    g.fillStyle = '#fff'; g.font = 'bold 46px Arial'; g.textAlign = 'center'; g.shadowColor = d.color; g.shadowBlur = 18;
    g.fillText(d.name.toUpperCase(), w / 2, 70); g.font = 'bold 34px Arial'; g.fillText('$' + d.cost, w / 2, 128);
  });
  const sm = new THREE.MeshStandardMaterial({ map: sign, emissive: 0xffffff, emissiveMap: sign, emissiveIntensity: 1.6, roughness: 0.3 });
  const s = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.28), sm); s.position.set(x + nx * 0.41, 1.82, z + nz * 0.41); s.rotation.y = ry; W.root.add(s);
  // glass front with bottles
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(0.78, 0.9), plain({ color: 0x223038, roughness: 0.05, metalness: 0.2, env: 2, transparent: true, opacity: 0.55 }));
  glass.position.set(x + nx * 0.405, 1.12, z + nz * 0.405); glass.rotation.y = ry; W.root.add(glass);
  const bottle = new THREE.CylinderGeometry(0.035, 0.04, 0.2, 10), bm = plain({ color: d.color, roughness: 0.15, emissive: d.color, ei: 0.6, env: 1.5 });
  const tx = Math.cos(ry), tz = -Math.sin(ry);
  for (let r = 0; r < 3; r++) for (let i = -2; i <= 2; i++) W.add(bottle, bm, x + nx * 0.3 + tx * i * 0.14, 0.82 + r * 0.27, z + nz * 0.3 + tz * i * 0.14, { cast: false });
  W.add(new THREE.BoxGeometry(0.7, 0.02, 0.45), plain({ color: 0xffffff, emissive: d.color, ei: 2 }), x + nx * 0.18, 1.6, z + nz * 0.18, { ry, cast: false });
  P.glow(W, x + nx * 0.7, 1.4, z + nz * 0.7, d.color, 2.6, 0.32);
  const it = { type: 'perk', id, pos: new THREE.Vector3(x + nx * 1.0, 1.2, z + nz * 1.0), r: 1.7 };
  W.interact.push(it); W.perks.push(it);
  return it;
}

// the Forge: a furnace that upgrades the gun in your hands
export function forge(W, x, z, ry) {
  const nx = Math.sin(ry), nz = Math.cos(ry), tx = Math.cos(ry), tz = -Math.sin(ry);
  const brick = mat('brick', { color: '#8a7a70' }), iron = mat('rustpaint', { color: '#3a3330' });
  W.box(x, 0.75, z, 2.0, 1.5, 1.3, brick, { ry });
  W.box(x, 1.55, z, 2.1, 0.12, 1.4, iron, { ry, col: false });
  W.add(new THREE.CylinderGeometry(0.28, 0.36, 2.6, 12), brick, x - nx * 0.25, 2.9, z - nz * 0.25);
  W.box(x - nx * 0.25, 4.25, z - nz * 0.25, 0.8, 0.12, 0.8, iron, { col: false });
  const mouth = plain({ color: 0xffa040, emissive: 0xff6010, ei: 4, roughness: 1 });
  W.add(new THREE.BoxGeometry(1.1, 0.55, 0.05), mouth, x + nx * 0.66, 0.75, z + nz * 0.66, { ry, cast: false });
  // anvil on a stump beside it
  const ax = x + tx * 1.6 + nx * 0.4, az = z + tz * 1.6 + nz * 0.4;
  W.add(new THREE.CylinderGeometry(0.32, 0.36, 0.6, 12), mat('woodrough', { color: '#6a5040' }), ax, 0.3, az);
  W.box(ax, 0.72, az, 0.7, 0.22, 0.3, mat('gunmetal'), { ry: ry + HP, col: false });
  W.box(ax, 0.58, az, 0.3, 0.12, 0.22, mat('gunmetal'), { ry: ry + HP, col: false });
  W.col(ax - 0.4, ax + 0.4, az - 0.4, az + 0.4, 0, 0.85);
  const L = W.lamp('point', x + nx * 1.1, 0.9, z + nz * 1.1, 0xff7020, 18, 9, { flicker: 'fire', prio: 2 });
  W.flicker[W.flicker.length - 1].glow = P.glow(W, x + nx * 0.8, 0.8, z + nz * 0.8, 0xff6a20, 2.8, 0.6);
  const it = { type: 'forge', pos: new THREE.Vector3(x + nx * 1.3, 1.2, z + nz * 1.3), r: 1.8, light: L };
  W.interact.push(it); W.forge = it;
  return it;
}

const lampPost = (W, x, z, color = 0xffb070, i = 30, o = {}) => {
  const iron = plain({ color: 0x1a1a1a, roughness: 0.6, metalness: 0.6 });
  W.add(new THREE.CylinderGeometry(0.06, 0.1, 3.4, 8), iron, x, 1.7, z); W.col(x - 0.12, x + 0.12, z - 0.12, z + 0.12, 0, 3.4);
  W.add(new THREE.CylinderGeometry(0.2, 0.12, 0.45, 6), plain({ color: 0xffe0a0, emissive: color, ei: 2.5, roughness: 0.3 }), x, 3.55, z, { cast: false });
  W.add(new THREE.ConeGeometry(0.3, 0.25, 6), iron, x, 3.9, z);
  const L = W.lamp('point', x, 3.4, z, color, i, 14, { prio: o.prio ?? 1, flicker: o.flicker, shadow: false });
  const g = P.glow(W, x, 3.55, z, color, 1.6, 0.6); if (o.flicker) W.flicker[W.flicker.length - 1].glow = g;
  return L;
};

// ================= BLACKWATER DOCKS =================
function buildDocks(W) {
  const conc = mat('concrete'), conc2 = mat('concrete', { color: '#9a958c' }), brick = mat('brick'), corr = mat('corrugated', { color: '#7d8a86' });
  const plaster = mat('plaster', { color: '#b8c2bc' }), tiles = mat('tiles', { color: '#d8dcd8' }), wood = mat('woodfloor', { color: '#8a7a68' });
  // ground
  W.floor(-80, -80, 30, 80, mat('asphalt'), -0.04);
  W.floor(-12, -10, 12, 10, mat('asphalt', { color: '#8e8c88' }), 0, { surf: 'stone' });
  W.floor(-12, -28, 12, -10, conc2, 0, { surf: 'stone' });
  W.floor(-26, -28, -12, -14, tiles, 0, { surf: 'stone' });
  W.floor(12, -28, 30, 10, wood, 0.0, { surf: 'wood' });
  W.floor(30, -30, 34, 12, mat('woodrough', { color: '#6a5a4a' }), 0, { surf: 'wood' });
  for (let z = -28; z <= 10; z += 3) for (const x of [30.4, 33.6]) W.add(new THREE.CylinderGeometry(0.16, 0.16, 2, 8), mat('woodrough', { color: '#4a3a2a' }), x, -0.9, z);
  W.box(30, -0.45, 0, 0.3, 0.9, 120, conc, { col: false });
  const water = mat('concrete').clone(); water.map = null; water.aoMap = null; water.roughnessMap = null; water.metalnessMap = null;
  water.color.set(0x0a1418); water.roughness = 0.06; water.metalness = 0.1; water.envMapIntensity = 1.4;
  if (water.normalMap) { water.normalMap = water.normalMap.clone(); water.normalMap.needsUpdate = true; water.normalScale.set(0.35, 0.35); }
  const wg = new THREE.PlaneGeometry(140, 200, 1, 1); wg.rotateX(-HP);
  const uv = wg.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 30, uv.getY(i) * 40);
  const wm = new THREE.Mesh(wg, water); wm.position.set(100, -0.7, 0); wm.receiveShadow = true; W.root.add(wm);
  W.water = water;

  W.area('yard', [[-12, -10, 12, 10]], { open: true, name: 'Container Yard' });
  W.area('warehouse', [[-12, -28, 12, -10]], { name: 'Warehouse', indoor: true });
  W.area('lab', [[-26, -28, -12, -14]], { name: 'Cold Storage', indoor: true });
  W.area('pier', [[12, -28, 30, 10]], { name: 'Pier' });

  // yard walls
  W.wall(-12, 10, 12, 10, 3, 0.3, conc, [winHole(6), winHole(18)]); capWall(W, -12, 10, 12, 10, 3, conc2);
  W.wall(-12, -10, -12, 10, 3, 0.3, conc, [winHole(12)]); capWall(W, -12, -10, -12, 10, 3, conc2);
  W.wall(12, -10, 12, 10, 3, 0.3, conc, []); capWall(W, 12, -10, 12, 10, 3, conc2);
  W.window(-6, 10, [0, 1], 'yard'); W.window(6, 10, [0, 1], 'yard'); W.window(-12, 2, [-1, 0], 'yard');
  // warehouse
  W.wall(-12, -10, 12, -10, 6, 0.35, brick, [doorHole(12, 3, 2.7)]);
  W.wall(-12, -28, 12, -28, 6, 0.35, brick, [winHole(6), winHole(18)]);
  W.wall(-12, -28, -12, -10, 6, 0.35, brick, [doorHole(7)]);
  W.wall(12, -28, 12, -10, 6, 0.35, brick, [doorHole(8)]);
  W.ceiling(-12, -28, 12, -10, 6, corr);
  for (const x of [-6, 0, 6]) W.box(x, 5.75, -19, 0.25, 0.4, 18, mat('rustpaint', { color: '#4a4f52' }), { col: false });
  W.window(-6, -28, [0, -1], 'warehouse'); W.window(6, -28, [0, -1], 'warehouse');
  // lab
  W.wall(-26, -28, -12, -28, 3.4, 0.3, plaster, [winHole(7)]);
  W.wall(-26, -14, -12, -14, 3.4, 0.3, plaster, []);
  W.wall(-26, -28, -26, -14, 3.4, 0.3, plaster, [winHole(7)]);
  W.ceiling(-26, -28, -12, -14, 3.4, mat('plaster', { color: '#9aa29e' }));
  W.window(-19, -28, [0, -1], 'lab'); W.window(-26, -21, [-1, 0], 'lab');
  // lab outer brick shell so it reads as part of the warehouse block from outside
  W.box(-19, 3.9, -21, 14.6, 1.0, 14.6, brick, { col: false });
  // pier fence
  const fenceM = mat('corrugated', { color: '#6f6a5e' });
  W.wall(30, -28, 30, 10, 2.4, 0.2, fenceM, [winHole(8), winHole(28)]);
  W.wall(12, -28, 30, -28, 2.4, 0.2, fenceM, []);
  W.wall(12, 10, 30, 10, 2.4, 0.2, fenceM, [winHole(9)]);
  W.window(30, -20, [1, 0], 'pier', { out: 3.4 }); W.window(30, 0, [1, 0], 'pier', { out: 3.4 }); W.window(21, 10, [0, 1], 'pier');

  W.door(-1.5, -10, 1.5, -10, 750, ['warehouse'], { kind: 'shutter', name: 'Warehouse', h: 2.7 });
  W.door(-12, -22.2, -12, -19.8, 1000, ['lab'], { name: 'Cold Storage' });
  W.door(12, -21.2, 12, -18.8, 1250, ['pier'], { kind: 'shutter', name: 'Pier' });

  // ---- yard dressing ----
  P.container(W, 9.5, 2, false, '#7a3426'); P.container(W, 9.5, -5, false, '#2d4a5e', 4.6);
  W.box(9.5, 3.9, 2.5, 2.44, 2.6, 6.1, mat('corrugated', { color: '#5e6a3a' }), { col: false });
  P.car(W, -7.5, -2, 0.3, '#5a6570'); P.forklift(W, 4, -7, 2.4);
  P.crate(W, -10.4, 8.2, 1.1, 0.2); P.crate(W, -9.3, 8.4, 0.9, -0.3); P.crate(W, -10.2, 8.2, 0.8, 0.5, 1.05);
  P.pallet(W, -3, 7.5, 0.4, 0, 3); P.barrel(W, 9.6, 8.9); P.barrel(W, 10.4, 8.7, '#6b3a2a'); P.barrel(W, 8.6, 8.3, '#3d5a6b', 0, true);
  P.sandbags(W, -1, 3, 3.2, true, 3); P.tires(W, -10.6, -8.5, 4); P.debris(W, 0, 0, 7, 16); P.papers(W, 0, 0, 9, 14);
  P.dumpster(W, -10.8, -6, HP); P.bloodPool(W, -5, 4, 1.1); P.bloodPool(W, 6, -2, 0.8);
  P.streetLamp(W, -11.6, -2, 1, 0, 0xffa04a, 70, { shadow: true, prio: 3 });
  P.streetLamp(W, 11.6, 7.5, -1, 0, 0xffa04a, 60, { shadow: true, prio: 2 });
  P.streetLamp(W, -2.6, 9.6, 0, -1, 0xffb060, 50, { prio: 1, flicker: 'buzz' });
  // ---- warehouse ----
  for (const x of [-8, -3]) for (const z of [-24, -16]) P.shelf(W, x, z, false, 5, 3.2);
  P.shelf(W, 7, -25.5, true, 6, 3.2);
  P.forklift(W, 6, -15, -0.6); P.pallet(W, 8, -20, 0.2, 0, 4); P.pallet(W, 9.5, -21.5, -0.1, 0, 2);
  P.crate(W, 2, -26.6, 1.2); P.crate(W, 3.3, -26.5, 1.0, 0.3); P.crate(W, 2.6, -26.5, 0.9, 0.1, 1.15); P.barrel(W, 10.8, -11.2); P.barrel(W, 10, -11.5, '#7a2a1a');
  P.debris(W, 0, -19, 8, 12); P.papers(W, 0, -19, 8, 10); P.bloodPool(W, 1, -14, 1.3);
  P.pipe(W, -12, 5, -11, 12, -11, 0.15);
  P.hangingLight(W, -6, 5.2, -20, 0xe8f0ff, 18, { cord: 0.6, shadow: false, prio: 2, dist: 16 });
  P.hangingLight(W, 6, 5.2, -20, 0xe8f0ff, 18, { cord: 0.6, prio: 2, dist: 16 });
  P.hangingLight(W, 0, 5.2, -13, 0xe8f0ff, 14, { cord: 0.6, prio: 1, dist: 14, flicker: 'buzz' });
  P.hangingLight(W, 0, 5.2, -26, 0xe8f0ff, 12, { cord: 0.6, prio: 1, dist: 14 });
  // ---- lab ----
  P.table(W, -20, -18, 2.2, 0.9, 0, plain({ color: 0xb0b4b8, metalness: 0.9, roughness: 0.35, env: 1 }));
  P.bodyBag(W, -20, -18, 0); P.table(W, -16, -24, 2.2, 0.9, HP, plain({ color: 0xb0b4b8, metalness: 0.9, roughness: 0.35, env: 1 }));
  P.bed(W, -23.5, -16, true); P.bodyBag(W, -22, -26, 0.3); P.bodyBag(W, -15, -16.2, 1.6);
  for (let i = 0; i < 5; i++) W.box(-12.6, 0.9 + (i % 2) * 0.9, -26 + Math.floor(i / 2) * 1.1, 0.5, 0.85, 1.0, mat('rustpaint', { color: '#8e9692' }), { col: i < 2 });
  P.bloodPool(W, -19, -22, 1.4); P.bloodPool(W, -15, -19, 0.9); P.papers(W, -19, -21, 5, 10);
  P.hangingLight(W, -19, 3.25, -18, 0xbfe0ff, 12, { prio: 2, flicker: 'broken', dist: 12 });
  P.hangingLight(W, -19, 3.25, -25, 0xbfe0ff, 10, { prio: 1, flicker: 'buzz', dist: 11 });
  // ---- pier ----
  P.container(W, 15, -4, false, '#8a6a2a'); P.container(W, 15, 4.5, false, '#2a5a4a', 5);
  W.box(15, 3.9, -4, 2.44, 2.6, 6.1, mat('corrugated', { color: '#7a3426' }), { col: false });
  for (const z of [-24, -14, -4, 6]) { W.add(new THREE.CylinderGeometry(0.18, 0.22, 0.6, 10), mat('rustpaint', { color: '#2a2a2a' }), 29.2, 0.3, z); W.col(28.95, 29.45, z - 0.25, z + 0.25, 0, 0.6); }
  P.crate(W, 26, 7.5, 1); P.crate(W, 27.2, 7.6, 0.8, 0.4); P.barrel(W, 14, -26.6); P.barrel(W, 14.8, -26.5, '#7a2a1a');
  P.pallet(W, 22, 7.6, 0.2, 0, 2); P.tires(W, 28.6, 8.5, 3); P.debris(W, 21, -8, 7, 10); P.bloodPool(W, 22, -15, 1);
  // crane over the pier
  const yel = mat('rustpaint', { color: '#b8952a' });
  for (const [x, z] of [[24, -10], [28, -10], [24, -6], [28, -6]]) { W.box(x, 5, z, 0.4, 10, 0.4, yel); }
  W.box(26, 10.2, -8, 4.6, 0.6, 4.6, yel, { col: false }); W.box(20, 10.8, -8, 18, 0.5, 0.8, yel, { col: false });
  W.box(26, 11.5, -8, 2.4, 1.6, 2.2, yel, { col: false });
  P.streetLamp(W, 29.6, -10, -1, 0, 0xffa04a, 55, { prio: 2, shadow: true });
  P.streetLamp(W, 22, 9.6, 0, -1, 0xffa04a, 45, { prio: 1 });
  // backdrop: stacked containers and a silhouette of town
  const cols = ['#7a3426', '#2d4a5e', '#5e6a3a', '#8a6a2a', '#5a2a4a', '#3a3a3a'];
  for (let i = 0; i < 10; i++) for (let k = 0; k < 1 + (i % 3); k++) W.box(-30 + i * 6.2, 1.3 + k * 2.6, -40 - (i % 2) * 3, 6.1, 2.6, 2.44, mat('corrugated', { color: cols[(i + k) % 6] }), { col: false, cast: k === 0 });
  for (let i = 0; i < 8; i++) W.box(-40 - (i % 2) * 4, 1.3, -26 + i * 6.2, 2.44, 2.6, 6.1, mat('corrugated', { color: cols[(i * 2) % 6] }), { col: false });
  for (let i = 0; i < 9; i++) { const h = 8 + (i * 37 % 13); W.box(-60 + i * 12, h / 2, 40 + (i % 3) * 6, 10, h, 8, mat('brick', { color: '#6a5a50' }), { col: false, cast: false }); }
  for (let i = 0; i < 6; i++) P.container(W, -30 + i * 7, 22 + (i % 2) * 3, true, cols[i % 6]);

  W.wallBuys.length = 0;
  wallBuy(W, 'kestrel', -11.85, -4, HP); wallBuy(W, 'hatchet', 0, 9.85, PI);
  wallBuy(W, 'wasp', -7, -10.2, PI); wallBuy(W, 'ranger', 0, -27.8, 0);
  wallBuy(W, 'talon', -19, -14.15, PI); wallBuy(W, 'warden', -25.85, -17, HP);
  wallBuy(W, 'viper', 20, -27.9, 0);
  perkMachine(W, 'quick', 3, 9.4, PI); perkMachine(W, 'iron', -11.4, -25, HP); perkMachine(W, 'wind', 11.4, -14, -HP);
  perkMachine(W, 'dead', -25.4, -24.5, HP); perkMachine(W, 'swift', 12.6, 8.6, HP);
  forge(W, 27.6, -24.5, -HP);
  W.crateSpots = [{ x: -5.5, z: -7.2, ry: 0, area: 'yard' }, { x: 3, z: -21, ry: HP, area: 'warehouse' }, { x: 21, z: -3, ry: 0, area: 'pier' }, { x: -16, z: -26.9, ry: 0, area: 'lab' }];
  W.spawn.set(0, 0, 4); W.spawnYaw = 0;
}

// ================= ROUTE 9 MOTEL =================
function buildMotel(W) {
  const block = mat('concrete', { color: '#a49a8a' }), stucco = mat('plaster', { color: '#c8b49a' }), stuccoD = mat('plaster', { color: '#9a7e66' });
  const tile = mat('tiles', { color: '#e6e0d4' }), carpet = mat('cloth', { color: '#6a2a2a', scale: 1.5 }), wood = mat('woodfloor', { color: '#a08060' });
  W.floor(-90, -90, 90, 90, mat('asphalt', { color: '#6a6a66' }), -0.04);
  W.floor(-14, 0, 14, 16, mat('asphalt'), 0, { surf: 'stone' });
  // parking lines
  for (let i = -5; i <= 5; i++) W.add(new THREE.BoxGeometry(0.12, 0.01, 4.4), plain({ color: 0xd8d4c0, roughness: 0.9 }), i * 2.6, 0.012, 3.2, { cast: false });
  W.floor(-30, -2, -14, 16, tile, 0, { surf: 'stone' });
  W.floor(-4, -8, 4, 0, carpet, 0, { surf: 'grass' });
  W.floor(-14, -24, 14, -8, mat('concrete', { color: '#b0a898' }), 0, { surf: 'stone' });
  W.floor(14, -24, 26, -8, wood, 0, { surf: 'wood' });
  W.floor(-60, 16, 60, 26, mat('asphalt', { color: '#4a4a48' }), -0.02);
  for (let x = -58; x < 60; x += 6) W.add(new THREE.BoxGeometry(3, 0.01, 0.15), plain({ color: 0xc8b040, roughness: 0.9 }), x, -0.005, 21, { cast: false });

  W.area('lot', [[-14, 0, 14, 16]], { open: true, name: 'Parking Lot' });
  W.area('diner', [[-30, -2, -14, 16]], { name: 'Diner', indoor: true });
  W.area('pool', [[-4, -8, 4, 0], [-14, -24, 14, -8]], { name: 'Pool Court' });
  W.area('office', [[14, -24, 26, -8]], { name: 'Manager Office', indoor: true });

  // lot walls
  W.wall(-14, 16, 14, 16, 1.4, 0.3, block, [winHole(7, 1.6), winHole(21, 1.6)].map(h => ({ ...h, y0: 0.0, y1: 1.4 })));
  W.wall(14, 0, 14, 16, 2.6, 0.3, block, [winHole(8)]); capWall(W, 14, 0, 14, 16, 2.6, block);
  // the low wall at the road: fence on top so nobody climbs it
  P.fence(W, -14, 16.05, -7.8, 16.05, 2.8); P.fence(W, -6.2, 16.05, 6.2, 16.05, 2.8); P.fence(W, 7.8, 16.05, 14, 16.05, 2.8);
  W.window(-7, 16, [0, 1], 'lot', { w: 1.6, y0: 0, y1: 1.6 }); W.window(7, 16, [0, 1], 'lot', { w: 1.6, y0: 0, y1: 1.6 }); W.window(14, 8, [1, 0], 'lot');
  // motel strip: rooms either side of the lobby
  W.wall(-14, 0, 14, 0, 3.4, 0.3, stucco, [doorHole(14, 3, 2.6)]);
  W.wall(-14, -8, -4, -8, 3.4, 0.3, stucco, []); W.wall(4, -8, 14, -8, 3.4, 0.3, stucco, []);
  W.wall(-4, -8, -4, 0, 3.4, 0.3, stuccoD, []); W.wall(4, -8, 4, 0, 3.4, 0.3, stuccoD, []);
  W.box(-9, 1.7, -4, 10, 3.4, 8, stuccoD, { col: true, cast: false }); W.box(9, 1.7, -4, 10, 3.4, 8, stuccoD, { col: true, cast: false });
  W.ceiling(-4, -8, 4, 0, 3.2, mat('plaster', { color: '#d8d0c0' }));
  W.box(0, 3.55, -4, 28.6, 0.3, 8.6, stucco, { col: false });
  W.box(0, 5.1, -4, 28.6, 3, 8, stucco, { col: false }); W.box(0, 6.75, -4, 29.2, 0.3, 8.8, mat('rustpaint', { color: '#5a3a2a' }), { col: false });
  // balcony + railing
  W.box(0, 3.5, 0.8, 28.6, 0.15, 1.6, block, { col: false });
  for (let x = -14; x <= 14; x += 0.5) W.box(x, 4.1, 1.55, 0.04, 1, 0.04, plain({ color: 0x3a3a3a, metalness: 0.7, roughness: 0.5 }), { col: false });
  W.box(0, 4.6, 1.55, 28.6, 0.06, 0.08, plain({ color: 0x3a3a3a, metalness: 0.7, roughness: 0.5 }), { col: false });
  for (const x of [-13.5, -4.5, 4.5, 13.5]) W.box(x, 1.7, 1.5, 0.18, 3.4, 0.18, block, { col: true });
  // room doors with numbers
  const doorM = mat('woodrough', { color: '#5a3a2a' });
  let n = 1;
  for (const x of [-12, -8, -5.5, 5.5, 8, 12]) {
    W.box(x, 1.1, 0.17, 0.95, 2.2, 0.06, doorM, { col: false });
    const t = canvasTex(64, 64, (g) => { g.fillStyle = '#c8a040'; g.font = 'bold 40px Arial'; g.textAlign = 'center'; g.fillText(String(n), 32, 46); });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(0.18, 0.18), new THREE.MeshStandardMaterial({ map: t, transparent: true, metalness: 0.6, roughness: 0.4 }));
    m.position.set(x, 1.75, 0.21); W.root.add(m); n++;
    W.box(x + 1.1, 1.4, 0.17, 1.1, 0.9, 0.05, plain({ color: 0x14181c, roughness: 0.1, env: 1.5 }), { col: false });
  }
  // lobby glass door frame
  W.box(0, 2.75, 0.0, 3.1, 0.3, 0.35, mat('rustpaint', { color: '#2a2a2a' }), { col: false });
  // diner
  W.wall(-30, -2, -14, -2, 3.6, 0.3, stucco, []);
  W.wall(-30, 16, -14, 16, 3.6, 0.3, stucco, [winHole(8)]);
  W.wall(-30, -2, -30, 16, 3.6, 0.3, stucco, [winHole(4), winHole(13)]);
  W.wall(-14, -2, -14, 16, 3.6, 0.3, stucco, [doorHole(9)]);
  W.ceiling(-30, -2, -14, 16, 3.6, mat('tiles', { color: '#c8c4b8', scale: 1.2 }));
  W.box(-22, 4.2, 7, 16.6, 1.2, 18.6, mat('rustpaint', { color: '#8a2a22' }), { col: false });
  W.window(-30, 2, [-1, 0], 'diner'); W.window(-30, 11, [-1, 0], 'diner'); W.window(-22, 16, [0, 1], 'diner');
  // pool court walls
  W.wall(-14, -24, 14, -24, 2.6, 0.3, block, [winHole(6), winHole(22)]); capWall(W, -14, -24, 14, -24, 2.6, block);
  W.wall(-14, -24, -14, -8, 2.6, 0.3, block, [winHole(8)]); capWall(W, -14, -24, -14, -8, 2.6, block);
  W.window(-8, -24, [0, -1], 'pool'); W.window(8, -24, [0, -1], 'pool'); W.window(-14, -16, [-1, 0], 'pool');
  // office
  W.wall(14, -24, 26, -24, 3.2, 0.3, stucco, []);
  W.wall(14, -8, 26, -8, 3.2, 0.3, stucco, [winHole(6)]);
  W.wall(26, -24, 26, -8, 3.2, 0.3, stucco, [winHole(8)]);
  W.wall(14, -24, 14, -8, 3.2, 0.3, stucco, [doorHole(8)]);
  W.ceiling(14, -24, 26, -8, 3.2, mat('plaster', { color: '#c0b8a8' }));
  W.window(20, -8, [0, 1], 'office'); W.window(26, -16, [1, 0], 'office');

  W.door(-14, 5.8, -14, 8.2, 750, ['diner'], { name: 'Diner' });
  W.door(-1.5, 0, 1.5, 0, 1000, ['pool'], { kind: 'shutter', name: 'Motel Lobby' });
  W.door(14, -17.2, 14, -14.8, 1250, ['office'], { name: 'Manager Office' });

  // ---- lot dressing ----
  P.car(W, -7.8, 3.4, 0, '#6a1a1a'); P.car(W, 2.6, 3.2, 0.05, '#2a3a5a'); P.car(W, 7.9, 9.5, 1.4, '#4a4a40', true);
  P.car(W, -5, 11.5, -1.75, '#d0c8a0'); P.dumpster(W, 12.5, 14.5, 0); P.tires(W, 12.7, 1.4, 3);
  P.debris(W, 0, 8, 8, 14); P.papers(W, 0, 8, 10, 12); P.bloodPool(W, -2, 9, 1.2); P.bloodPool(W, 5, 6, 0.8);
  P.sandbags(W, 3, 13.5, 3, true, 2);
  // motel sign
  const pole = mat('rustpaint', { color: '#3a3a3a' });
  W.box(10.6, 4, 13.2, 0.35, 8, 0.35, pole);
  W.box(10.6, 7.6, 13.2, 4.6, 1.6, 0.4, mat('rustpaint', { color: '#2a3a4a' }), { col: false });
  P.neonSign(W, 10.6, 7.7, 13.42, 0, 'MOTEL', '#ff3a6a'); P.neonSign(W, 10.6, 7.7, 12.98, PI, 'MOTEL', '#ff3a6a');
  const vac = P.neonSign(W, 10.6, 6.2, 13.42, 0, 'NO VACANCY', '#40ffb0'); vac.scale.set(0.7, 0.6, 1);
  W.neon = W.lamp('point', 10.6, 7, 11.8, 0xff3a6a, 30, 16, { flicker: 'neon', prio: 2 });
  W.neonMesh = vac;
  P.streetLamp(W, -13.4, 12, 1, 0, 0xffa860, 55, { shadow: true, prio: 3 });
  P.streetLamp(W, 13.4, 2, -1, 0, 0xffa860, 50, { shadow: true, prio: 2, flicker: 'buzz' });
  // ---- diner ----
  P.counter(W, -26.4, 1, -25.6, 11.5, 1.05); W.box(-26, 0.55, 6.25, 1.1, 1.1, 10.5, mat('rustpaint', { color: '#9a2a22' }), { col: false });
  for (let z = 2; z <= 11; z += 1.8) W.add(new THREE.CylinderGeometry(0.2, 0.2, 0.08, 14), plain({ color: 0xb02a22, roughness: 0.4 }), -24.7, 0.75, z), W.add(new THREE.CylinderGeometry(0.04, 0.04, 0.7, 6), M_chrome(), -24.7, 0.36, z);
  for (const z of [1.5, 6, 10.5]) { P.table(W, -18, z, 1.4, 0.9, HP, plain({ color: 0xd8d0c0, roughness: 0.3 })); W.box(-19.1, 0.45, z, 0.6, 0.9, 1.6, mat('leather', { color: '#9a1a1a' })); W.box(-16.9, 0.45, z, 0.6, 0.9, 1.6, mat('leather', { color: '#9a1a1a' })); }
  P.chair(W, -21.5, 14, 0.5, true); P.chair(W, -16, 14.5, -0.3); P.papers(W, -20, 8, 6, 10); P.bloodPool(W, -21, 4, 1.1);
  P.shelf(W, -28.5, -1.4, true, 2, 2.2);
  P.neonSign(W, -13.78, 2.9, 11.5, HP, 'DINER', '#ff8a2a');
  P.hangingLight(W, -22, 3.45, 2, 0xffe0b0, 12, { prio: 2, dist: 12 }); P.hangingLight(W, -22, 3.45, 11, 0xffe0b0, 12, { prio: 1, dist: 12, flicker: 'buzz' });
  P.hangingLight(W, 0, 3.05, -4, 0xfff0d0, 10, { prio: 1, dist: 9 });
  // ---- pool court ----
  const tl = mat('tiles', { color: '#9ab8c0' });
  W.box(0, -0.8, -12, 12.4, 1.6, 0.2, tl, { col: false }); W.box(0, -0.8, -20, 12.4, 1.6, 0.2, tl, { col: false });
  W.box(-6.1, -0.8, -16, 0.2, 1.6, 8, tl, { col: false }); W.box(6.1, -0.8, -16, 0.2, 1.6, 8, tl, { col: false });
  W.box(0, -1.6, -16, 12, 0.1, 8, tl, { col: false });
  for (const [x, z, w, d] of [[0, -11.8, 12.8, 0.4], [0, -20.2, 12.8, 0.4], [-6.2, -16, 0.4, 8], [6.2, -16, 0.4, 8]]) W.box(x, 0.04, z, w, 0.08, d, mat('concrete', { color: '#d8d0c0' }), { col: false });
  W.col(-6, 6, -20, -12, -2, 1.0);
  const pw = new THREE.Mesh(new THREE.PlaneGeometry(12, 8).rotateX(-HP), plain({ color: 0x1a3a2a, roughness: 0.05, env: 1.6, transparent: true, opacity: 0.88 }));
  pw.position.set(0, -1.1, -16); W.root.add(pw);
  for (const x of [-10, 10]) { W.box(x, 0.25, -16, 0.7, 0.1, 1.9, plain({ color: 0xe8e8e0, roughness: 0.6 })); }
  P.chair(W, -10, -21, 0.4, true); P.table(W, 10, -21.5, 1, 1, 0); P.deadTree(W, -12, -22, 0.8); P.tree(W, 12.5, -22.5, 0.7);
  P.debris(W, 0, -10, 6, 10); P.bloodPool(W, -8, -10, 1);
  P.streetLamp(W, -13.5, -21, 1, 0, 0xc8d8ff, 40, { prio: 2, shadow: true }); P.streetLamp(W, 13.5, -22, -1, 0, 0xc8d8ff, 35, { prio: 1 });
  W.lamp('point', 0, -0.9, -16, 0x30ffc0, 6, 9, { prio: 0 });
  // ---- office ----
  P.table(W, 20, -20, 2, 1, 0, mat('woodrough', { color: '#6a4a3a' })); P.chair(W, 20, -19, PI);
  P.shelf(W, 25.4, -12, false, 3, 2.4); P.papers(W, 20, -16, 5, 14); P.bloodPool(W, 18, -12, 1.2);
  P.hangingLight(W, 20, 3.05, -14, 0xffd8a0, 10, { prio: 1, flicker: 'broken', dist: 11 });
  // backdrop: desert road, billboards, hills
  for (let i = 0; i < 7; i++) W.box(-70 + i * 22, 3 + (i % 3), -55 - (i % 2) * 10, 18, 6 + (i % 3) * 2, 10, mat('dirt', { color: '#5a4a3a' }), { col: false, cast: false });
  W.box(-30, 5, 30, 8, 3.5, 0.3, mat('rustpaint', { color: '#c8b8a0' }), { col: false }); W.box(-30, 1.8, 30, 0.3, 3.6, 0.3, pole, { col: false });
  W.box(25, 5, 32, 8, 3.5, 0.3, mat('rustpaint', { color: '#4a6a8a' }), { col: false }); W.box(25, 1.8, 32, 0.3, 3.6, 0.3, pole, { col: false });
  for (let i = 0; i < 12; i++) P.deadTree(W, -50 + i * 9, 40 + (i % 3) * 5, 1 + (i % 2) * 0.3);

  wallBuy(W, 'kestrel', 13.85, 3.2, -HP); wallBuy(W, 'warden', -2.7, 0, 0);
  wallBuy(W, 'hatchet', -25, -1.85, 0); wallBuy(W, 'wasp', -29.85, 7, HP);
  wallBuy(W, 'ranger', 0, -23.85, 0); wallBuy(W, 'viper', -13.85, -11, HP);
  wallBuy(W, 'talon', 17, -8.15, PI);
  perkMachine(W, 'quick', -13.4, 12.5, HP); perkMachine(W, 'iron', -29.4, 14.6, HP); perkMachine(W, 'dead', -18, -1.4, 0);
  perkMachine(W, 'wind', 13.4, -11.5, -HP); perkMachine(W, 'swift', -3, -23.4, 0);
  forge(W, 22.5, -23.2, 0);
  W.crateSpots = [{ x: -3.5, z: 13.8, ry: 0, area: 'lot' }, { x: -21.5, z: 6, ry: HP, area: 'diner' }, { x: 9, z: -9.6, ry: 0, area: 'pool' }, { x: 16.2, z: -21.5, ry: HP, area: 'office' }];
  W.spawn.set(0, 0, 8); W.spawnYaw = 0;
}
let _chrome; const M_chrome = () => _chrome || (_chrome = plain({ color: 0x9aa0a6, roughness: 0.25, metalness: 1, env: 1.2 }));

// ================= HOLLOW PINES ASYLUM =================
function buildAsylum(W) {
  const stone = mat('brick', { color: '#8a8478' }), brick = mat('brick', { color: '#7a5a4a' }), plaster = mat('plaster', { color: '#a8b0a0' });
  const plasterD = mat('plaster', { color: '#7a8270' }), tiles = mat('tiles', { color: '#a8a89a' }), wood = mat('woodfloor', { color: '#6a5040' });
  W.floor(-90, -90, 90, 90, mat('dirt'), -0.04);
  W.floor(-14, -10, 14, 10, mat('gravel'), 0, { surf: 'gravel' });
  W.floor(-13.6, 1, -4, 9.6, mat('grass'), 0.002, { surf: 'grass' }); W.floor(4, 1, 13.6, 9.6, mat('grass'), 0.002, { surf: 'grass' });
  W.floor(-16, -30, 16, -10, tiles, 0, { surf: 'stone' });
  W.floor(16, -30, 30, -14, wood, 0, { surf: 'wood' });
  W.floor(-90, 10, 90, 90, mat('grass', { color: '#6a7058' }), -0.03);

  W.area('court', [[-14, -10, 14, 10]], { open: true, name: 'Courtyard' });
  W.area('ward', [[-16, -30, 16, -10]], { name: 'East Ward', indoor: true });
  W.area('chapel', [[16, -30, 30, -14]], { name: 'Chapel', indoor: true });

  W.wall(-14, 10, 14, 10, 3.2, 0.4, stone, [winHole(8), winHole(20)]); capWall(W, -14, 10, 14, 10, 3.2, stone);
  W.wall(-14, -10, -14, 10, 3.2, 0.4, stone, [winHole(14)]); capWall(W, -14, -10, -14, 10, 3.2, stone);
  W.wall(14, -10, 14, 10, 3.2, 0.4, stone, [winHole(10)]); capWall(W, 14, -10, 14, 10, 3.2, stone);
  W.window(-6, 10, [0, 1], 'court'); W.window(6, 10, [0, 1], 'court'); W.window(-14, 4, [-1, 0], 'court'); W.window(14, 0, [1, 0], 'court');
  // ward
  W.wall(-16, -10, 16, -10, 4, 0.4, brick, [doorHole(16, 3, 2.8), winHole(5), winHole(27)].map((h, i) => i ? { ...h, win: 1 } : h));
  W.wall(-16, -30, 16, -30, 4, 0.4, brick, [winHole(6), winHole(26)]);
  W.wall(-16, -30, -16, -10, 4, 0.4, brick, [winHole(10)]);
  W.wall(16, -30, 16, -10, 4, 0.4, brick, [doorHole(8)]);
  W.ceiling(-16, -30, 16, -10, 4, mat('plaster', { color: '#8a9080' }));
  W.box(0, 6, -20, 32.8, 4, 20.8, brick, { col: false });
  W.box(0, 8.2, -20, 33.6, 0.4, 21.6, mat('rustpaint', { color: '#3a3430' }), { col: false });
  W.window(-10, -30, [0, -1], 'ward'); W.window(10, -30, [0, -1], 'ward'); W.window(-16, -20, [-1, 0], 'ward');
  // the two windows on the courtyard face are bricked shut (bars, no barricade)
  for (const x of [-11, 11]) for (let i = 0; i < 5; i++) W.box(x - 0.6 + i * 0.3, 1.5, -10, 0.04, 1.35, 0.04, plain({ color: 0x2a2a2a, metalness: 0.8, roughness: 0.5 }), { col: false });
  W.col(-11.75, -10.25, -10.2, -9.8, 0, 3); W.col(10.25, 11.75, -10.2, -9.8, 0, 3);
  // chapel
  W.wall(16, -30, 30, -30, 7, 0.45, stone, [winHole(7)]);
  W.wall(16, -14, 30, -14, 7, 0.45, stone, []);
  W.wall(30, -30, 30, -14, 7, 0.45, stone, [winHole(8)]);
  W.ceiling(16, -30, 30, -14, 7, mat('woodrough', { color: '#4a3a2a' }));
  for (const x of [18.5, 23, 27.5]) W.box(x, 6.6, -22, 0.35, 0.5, 16, mat('woodrough', { color: '#3a2a1e' }), { col: false });
  W.window(23, -30, [0, -1], 'chapel'); W.window(30, -22, [1, 0], 'chapel');
  // stained glass on the south wall (glows from the moon outside)
  const sg = canvasTex(256, 512, (g, w, h) => {
    const cs = ['#8a1a1a', '#1a3a8a', '#c8a02a', '#1a6a3a', '#6a1a6a'];
    for (let i = 0; i < 60; i++) { g.fillStyle = cs[i % 5]; g.beginPath(); const x = (i * 53) % w, y = (i * 97) % h; g.moveTo(x, y); g.lineTo(x + 60, y + 20); g.lineTo(x + 20, y + 80); g.fill(); }
    g.strokeStyle = '#111'; g.lineWidth = 6; for (let i = 0; i < 14; i++) { g.beginPath(); g.moveTo(0, i * 40); g.lineTo(w, i * 40 + 30); g.stroke(); g.beginPath(); g.moveTo(i * 30, 0); g.lineTo(i * 20, h); g.stroke(); }
    g.globalCompositeOperation = 'destination-in'; g.beginPath(); g.moveTo(0, h); g.lineTo(0, 120); g.arc(w / 2, 128, w / 2, PI, 0); g.lineTo(w, h); g.fill();
  });
  for (const x of [19.5, 26.5]) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 3.2), new THREE.MeshBasicMaterial({ map: sg, transparent: true, color: 0x9aa0b8, fog: true }));
    m.position.set(x, 4.2, -14.25); m.rotation.y = PI; W.root.add(m);
  }
  W.door(-1.5, -10, 1.5, -10, 1000, ['ward'], { name: 'East Ward', h: 2.8 });
  W.door(16, -23.2, 16, -20.8, 1250, ['chapel'], { name: 'Chapel' });

  // ---- courtyard ----
  const rim = mat('concrete', { color: '#8a8478' });
  for (let i = 0; i < 16; i++) { const a = i / 16 * TAU; W.add(new THREE.BoxGeometry(0.9, 0.6, 0.35), rim, Math.sin(a) * 2.1, 0.3, Math.cos(a) * 2.1 - 1, { ry: a }); }
  W.add(new THREE.CylinderGeometry(0.35, 0.5, 1.6, 10), rim, 0, 0.8, -1); W.add(new THREE.CylinderGeometry(0.9, 0.5, 0.3, 14), rim, 0, 1.7, -1);
  W.add(new THREE.CircleGeometry(2, 20).rotateX(-HP), plain({ color: 0x14201a, roughness: 0.05, env: 1.6 }), 0, 0.35, -1, { cast: false });
  W.col(-2.3, 2.3, -3.3, 1.3, 0, 0.65);
  P.deadTree(W, -10, -7, 1.2); P.deadTree(W, 11, 7, 1); P.deadTree(W, 9, -7.5, 0.9); P.deadTree(W, -11, 7.5, 1.1);
  const grave = mat('concrete', { color: '#7a786e' });
  W.rise = [];
  for (let i = 0; i < 6; i++) {
    const x = -11 + (i % 3) * 2.4, z = 2.5 + Math.floor(i / 3) * 3.4;
    W.box(x, 0.45, z, 0.7, 0.9, 0.18, grave, { rz: 0, ry: (W.rng() - 0.5) * 0.3 });
    W.add(new THREE.BoxGeometry(0.8, 0.06, 1.6), mat('dirt'), x, 0.02, z + 1.0, { cast: false });
    W.rise.push({ pos: new THREE.Vector3(x, 0, z + 1.0), area: 'court' });
  }
  for (let i = 0; i < 4; i++) { const x = 6 + (i % 2) * 2.8, z = 3 + Math.floor(i / 2) * 3.6; W.box(x, 0.55, z, 0.25, 1.1, 0.25, grave); W.box(x, 0.8, z, 0.7, 0.18, 0.2, grave, { col: false }); W.rise.push({ pos: new THREE.Vector3(x, 0, z + 1.0), area: 'court' }); }
  P.bodyBag(W, -4, -7, 0.4); P.chair(W, 8, -3, 1, true); P.debris(W, 0, 0, 10, 14); P.papers(W, 0, 0, 10, 12); P.bloodPool(W, 3, 5, 1);
  lampPost(W, -6, -8.6, 0xffb070, 26, { prio: 2 }); lampPost(W, 6, -8.6, 0xffb070, 22, { prio: 1, flicker: 'buzz' });
  // ---- ward ----
  for (const x of [-8, 0, 8]) for (const z of [-16.5, -23.5]) W.box(x, 2, z, 0.5, 4, 0.5, plaster);
  for (let i = 0; i < 6; i++) { P.bed(W, -13.8, -12.6 - i * 2.9, true); }
  for (let i = 0; i < 5; i++) { if (i === 2) continue; P.bed(W, 13.8, -27.4 + i * 2.9, true); }
  for (let i = 0; i < 3; i++) W.box(-6 + i * 6, 1.05, -28.5, 1.6, 2.1, 0.06, plain({ color: 0xc8d0c0, roughness: 0.9, side: THREE.DoubleSide, transparent: true, opacity: 0.85 }), { col: false });
  P.table(W, 0, -20, 2, 0.9, 0, plain({ color: 0xa0a4a8, metalness: 0.9, roughness: 0.35 })); P.chair(W, -1, -21, 2.5, true);
  P.bodyBag(W, 4, -14, 1.2); P.bodyBag(W, -4, -26, -0.4); P.papers(W, 0, -20, 12, 20); P.debris(W, 0, -20, 12, 14);
  P.bloodPool(W, -6, -17, 1.3); P.bloodPool(W, 6, -25, 1); P.bloodPool(W, 0, -13, 0.8);
  P.hangingLight(W, -8, 3.85, -20, 0xd8ffe0, 11, { prio: 2, dist: 13, flicker: 'buzz' });
  P.hangingLight(W, 8, 3.85, -20, 0xd8ffe0, 11, { prio: 2, dist: 13 });
  P.hangingLight(W, 0, 3.85, -13, 0xd8ffe0, 9, { prio: 1, dist: 11, flicker: 'broken' });
  P.hangingLight(W, 0, 3.85, -27, 0xd8ffe0, 9, { prio: 1, dist: 11 });
  // ---- chapel ----
  for (let r = 0; r < 4; r++) for (const s of [-1, 1]) {
    const x = 23 + s * 2.6, z = -17 - r * 2.2;
    W.box(x, 0.45, z, 3.4, 0.08, 0.6, mat('woodrough', { color: '#4a3424' }));
    W.box(x, 0.8, z + 0.28, 3.4, 0.7, 0.08, mat('woodrough', { color: '#4a3424' }), { col: false });
  }
  W.box(23, 0.2, -27.6, 8, 0.4, 3.8, mat('concrete', { color: '#6a6458' }), { col: false });
  W.col(19, 27, -29.5, -25.7, 0, 0.4);
  W.add(new THREE.BoxGeometry(0.2, 3, 0.2), mat('woodrough', { color: '#3a2a1e' }), 23, 4.5, -29.6); W.add(new THREE.BoxGeometry(1.6, 0.2, 0.2), mat('woodrough', { color: '#3a2a1e' }), 23, 5.3, -29.6);
  const candle = plain({ color: 0xfff0d0, emissive: 0xffb040, ei: 2.5 });
  for (let i = 0; i < 14; i++) { const x = 19.5 + (i % 7) * 1.15, z = -26 + Math.floor(i / 7) * 0.4; W.add(new THREE.CylinderGeometry(0.03, 0.03, 0.2 + (i % 3) * 0.08, 8), candle, x, 0.5 + (i % 3) * 0.04, z, { cast: false }); }
  W.lamp('point', 21, 1.2, -25.5, 0xffa040, 10, 9, { prio: 2, flicker: 'fire' }); W.flicker[W.flicker.length - 1].glow = P.glow(W, 21, 0.8, -25.8, 0xffa040, 2, 0.4);
  W.lamp('point', 26, 1.2, -25.5, 0xffa040, 8, 9, { prio: 1, flicker: 'fire' });
  W.lamp('spot', 23, 6.6, -15, 0x8aa0ff, 30, 16, { angle: 0.6, pen: 0.8, tx: 23, ty: 0, tz: -22, prio: 1 });
  P.bloodPool(W, 22, -20, 1.2); P.papers(W, 23, -20, 5, 8); P.chair(W, 18, -16, 0.3, true);
  // backdrop: pines, asylum wings, a water tower
  for (let i = 0; i < 40; i++) { const a = i / 40 * TAU, r = 38 + (i * 13 % 9); P.tree(W, Math.sin(a) * r, Math.cos(a) * r - 8, 1.2 + (i % 4) * 0.25); }
  W.box(-42, 6, -20, 14, 12, 22, brick, { col: false }); W.box(-42, 12.3, -20, 15, 0.6, 23, mat('rustpaint', { color: '#3a3430' }), { col: false });
  for (let i = 0; i < 4; i++) W.box(-34.9, 3 + (i % 2) * 4, -26 + i * 4, 0.1, 1.6, 1.0, plain({ color: 0x0a0c0e, roughness: 0.1, env: 1.5 }), { col: false });
  W.box(0, 7, -48, 40, 14, 10, brick, { col: false });
  for (const [x, z] of [[40, 10], [42, 12], [40, 12], [42, 10]]) W.box(x, 5, z, 0.3, 10, 0.3, mat('rustpaint'), { col: false });
  W.add(new THREE.CylinderGeometry(2.4, 2.4, 3, 16), mat('rustpaint', { color: '#5a4a3a' }), 41, 11.5, 11); W.add(new THREE.ConeGeometry(2.6, 1.4, 16), mat('rustpaint', { color: '#3a2a22' }), 41, 13.7, 11);

  wallBuy(W, 'kestrel', -13.8, -4, HP); wallBuy(W, 'hatchet', 0, 9.8, PI);
  wallBuy(W, 'wasp', -8, -10.2, PI); wallBuy(W, 'ranger', 0, -29.8, 0); wallBuy(W, 'warden', -15.8, -14.5, HP);
  wallBuy(W, 'talon', 23, -14.25, PI);
  perkMachine(W, 'quick', 13.4, 6, -HP); perkMachine(W, 'iron', -4, -29.4, 0); perkMachine(W, 'wind', 15.4, -13, -HP);
  perkMachine(W, 'dead', 5, -29.4, 0); perkMachine(W, 'swift', 18.8, -14.6, PI);
  forge(W, 23, -27.4, 0);
  W.crateSpots = [{ x: 9, z: -4.5, ry: 0, area: 'court' }, { x: -5, z: -20, ry: HP, area: 'ward' }, { x: 28.6, z: -17, ry: HP, area: 'chapel' }];
  W.spawn.set(0, 0, 5); W.spawnYaw = 0;
}

export const MAPS = {
  docks: {
    id: 'docks', name: 'Blackwater Docks', lvl: 1, build: buildDocks,
    desc: 'A rain-soaked container port. Fight from the yard into the warehouse, the cold storage lab and out onto the pier.',
    sky: { top: 0x03050a, mid: 0x0a1018, hor: 0x1c2630, moon: [-0.5, 0.42, -0.7], cloud: 0.9, ground: 0x0a0c0e, envLamp: 0x442a10 },
    fog: [0x101820, 0.03], hemi: [0x34465e, 0x100c0a, 0.95], moon: [0x9fb4d6, 1.5], rain: 1, lightning: 0.15, amb: 'rain', exposure: 1.4,
    theme: ['#4a8cc8', '#0b1420'],
  },
  motel: {
    id: 'motel', name: 'Route 9 Motel', lvl: 4, build: buildMotel,
    desc: 'A roadside motel under a pink neon sign. Hold the parking lot, then the diner, the pool court and the manager\'s office.',
    sky: { top: 0x050308, mid: 0x160c1a, hor: 0x33202a, moon: [0.5, 0.32, -0.6], cloud: 0.45, tint: 0xffd8c8, ground: 0x100c0c, envLamp: 0x552233 },
    fog: [0x1a121c, 0.022], hemi: [0x5a4466, 0x1e1612, 1.3], moon: [0xc8b0d0, 1.6], rain: 0, lightning: 0, amb: 'wind', exposure: 1.7,
    theme: ['#ff3a6a', '#1a0c14'],
  },
  asylum: {
    id: 'asylum', name: 'Hollow Pines Asylum', lvl: 10, build: buildAsylum,
    desc: 'An abandoned asylum in the pines. Graves split open in the courtyard. Storms roll in over the chapel.',
    sky: { top: 0x020306, mid: 0x080c10, hor: 0x182024, moon: [0.2, 0.6, -0.7], cloud: 0.95, ground: 0x0a0c0a, envLamp: 0x221a10 },
    fog: [0x0e1416, 0.038], hemi: [0x3c4a52, 0x121210, 1.05], moon: [0x9ab4c4, 1.3], rain: 0, lightning: 1, amb: 'wind', exposure: 1.6,
    theme: ['#8ac8a0', '#0a1210'],
  },
};
export const MAP_ORDER = ['docks', 'motel', 'asylum'];
