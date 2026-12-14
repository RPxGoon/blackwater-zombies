// Map building blocks: boxes with world-projected UVs, walls with holes, colliders, nav grid, barricaded windows, doors.
import { THREE, clamp, rand, srng } from './util.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mat, plain } from './assets.js';

const V = new THREE.Vector3(), N = new THREE.Vector3();
const M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), S1 = new THREE.Vector3(1, 1, 1);

// world-projected UVs so textures keep their real size on any box
export function worldUV(g, ts, off = 0) {
  const p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
    let u, v;
    if (ay >= ax && ay >= az) { u = x; v = z; }
    else if (ax >= az) { u = z * Math.sign(n.getX(i) || 1); v = y; }
    else { u = -x * Math.sign(n.getZ(i) || 1); v = y; }
    uv.setXY(i, u / ts + off, v / ts + off * 0.37);
  }
  uv.needsUpdate = true;
  return g;
}

export class World {
  constructor(name) {
    this.name = name;
    this.root = new THREE.Group(); this.root.name = 'world';
    this.batches = new Map();      // material -> {cast:[], flat:[]}
    this.colliders = [];
    this.windows = []; this.doors = []; this.interact = []; this.areas = {};
    this.lights = []; this.flicker = []; this.dynamic = []; this.rainZones = [];
    this.wallBuys = []; this.perks = []; this.crateSpots = [];
    this.spawn = new THREE.Vector3(); this.spawnYaw = 0;
    this.footSurf = []; // {x0,x1,z0,z1,s}
    this.rng = srng(name.length * 7919 + 17);
  }
  // ---- static geometry ----
  geo(g, m, cast = true) {
    let b = this.batches.get(m); if (!b) this.batches.set(m, b = { cast: [], flat: [] });
    (cast ? b.cast : b.flat).push(g);
  }
  // box at centre (x,y,z) with size, optional rotation ry, collider by default
  box(x, y, z, w, h, d, m, o = {}) {
    const g = new THREE.BoxGeometry(w, h, d);
    E.set(o.rx || 0, o.ry || 0, o.rz || 0); Q.setFromEuler(E); M4.compose(V.set(x, y, z), Q, S1); g.applyMatrix4(M4);
    if (!o.keepUV) worldUV(g, m.userData.ts || 2, o.uvOff ?? (this.rng() * 7));
    this.geo(g, m, o.cast !== false);
    if (o.col !== false && !o.rx && !o.rz) {
      const r = o.ry || 0, c = Math.abs(Math.cos(r)), s = Math.abs(Math.sin(r));
      const hw = (w * c + d * s) / 2, hd = (w * s + d * c) / 2;
      if (Math.abs(r % (Math.PI / 2)) < 0.01 || o.col === true) this.col(x - hw, x + hw, z - hd, z + hd, y - h / 2, y + h / 2, o.mat);
    }
    return g;
  }
  // any geometry placed with a transform; no collider
  add(g, m, x, y, z, o = {}) {
    g = g.clone();
    E.set(o.rx || 0, o.ry || 0, o.rz || 0); Q.setFromEuler(E); M4.compose(V.set(x, y, z), Q, o.s ? (typeof o.s === 'number' ? new THREE.Vector3(o.s, o.s, o.s) : o.s) : S1);
    g.applyMatrix4(M4);
    if (o.wuv) worldUV(g, m.userData.ts || 2, this.rng() * 5);
    this.geo(g, m, o.cast !== false);
  }
  col(x0, x1, z0, z1, y0 = 0, y1 = 3, surf) { const c = { x0, x1, z0, z1, y0, y1, off: false, surf }; this.colliders.push(c); return c; }
  floor(x0, z0, x1, z1, m, y = 0, o = {}) {
    const g = new THREE.PlaneGeometry(x1 - x0, z1 - z0, o.seg || 1, o.seg || 1); g.rotateX(-Math.PI / 2); g.translate((x0 + x1) / 2, y, (z0 + z1) / 2);
    worldUV(g, m.userData.ts || 3, this.rng() * 3);
    this.geo(g, m, false);
    if (o.surf) this.footSurf.push({ x0, x1, z0, z1, s: o.surf });
    if (y > 0.01) this.col(x0, x1, z0, z1, y - 0.3, y);
  }
  ceiling(x0, z0, x1, z1, y, m) {
    const g = new THREE.PlaneGeometry(x1 - x0, z1 - z0); g.rotateX(Math.PI / 2); g.translate((x0 + x1) / 2, y, (z0 + z1) / 2);
    worldUV(g, m.userData.ts || 3); this.geo(g, m, true);
    // roof slab casts the moon shadow over the room
    this.box((x0 + x1) / 2, y + 0.15, (z0 + z1) / 2, x1 - x0, 0.3, z1 - z0, m, { col: false, cast: true });
  }
  // wall from (x0,z0) to (x1,z1), axis-aligned. holes: [{at, w, y0, y1, win?, door?}] at = distance from start to hole centre
  wall(x0, z0, x1, z1, h, t, m, holes = [], o = {}) {
    const alongX = Math.abs(z1 - z0) < 1e-3, L = alongX ? Math.abs(x1 - x0) : Math.abs(z1 - z0), sgn = alongX ? Math.sign(x1 - x0) : Math.sign(z1 - z0);
    const P = s => alongX ? [x0 + sgn * s, z0] : [x0, z0 + sgn * s];
    const seg = (s0, s1, y0, y1) => {
      if (s1 - s0 < 0.01 || y1 - y0 < 0.01) return;
      const [ax, az] = P(s0), [bx, bz] = P(s1);
      const cx = (ax + bx) / 2, cz = (az + bz) / 2, len = s1 - s0;
      this.box(cx, (y0 + y1) / 2, cz, alongX ? len : t, y1 - y0, alongX ? t : len, m, { mat: o.surf });
    };
    const hs = holes.slice().sort((a, b) => a.at - b.at);
    let s = 0;
    for (const hl of hs) {
      const a = hl.at - hl.w / 2, b = hl.at + hl.w / 2;
      seg(s, a, 0, h);
      seg(a, b, 0, hl.y0);           // sill
      seg(a, b, hl.y1, h);           // lintel
      // frame trim
      if (o.trim !== false) {
        const fm = o.trimMat || mat('woodrough', { color: '#8a7a68' });
        const [ax, az] = P(a), [bx, bz] = P(b);
        for (const [px, pz] of [[ax, az], [bx, bz]]) this.box(px, (hl.y0 + hl.y1) / 2, pz, alongX ? 0.08 : t + 0.06, hl.y1 - hl.y0, alongX ? t + 0.06 : 0.08, fm, { col: false });
        const [mx, mz] = P(hl.at);
        this.box(mx, hl.y1 + 0.04, mz, alongX ? hl.w + 0.16 : t + 0.06, 0.08, alongX ? t + 0.06 : hl.w + 0.16, fm, { col: false });
        if (hl.y0 > 0.1) this.box(mx, hl.y0 - 0.03, mz, alongX ? hl.w + 0.16 : t + 0.12, 0.06, alongX ? t + 0.12 : hl.w + 0.16, fm, { col: false });
      }
      s = b;
    }
    seg(s, L, 0, h);
  }
  // ---- barricaded window ----
  // (x,z) centre of the hole, n = outward normal [nx,nz], area = inside area id
  window(x, z, n, area, o = {}) {
    const w = o.w || 1.5, y0 = o.y0 ?? 0.75, y1 = o.y1 ?? 2.2;
    const nx = n[0], nz = n[1], px = -nz, pz = nx;
    const win = { pos: new THREE.Vector3(x, 0, z), n: new THREE.Vector3(nx, 0, nz), perp: new THREE.Vector3(px, 0, pz), area, count: 6, max: 6, boards: [], w, y0, y1 };
    const out = o.out || 9; win.spawn = new THREE.Vector3(x + nx * out, 0, z + nz * out);
    win.stand = new THREE.Vector3(x + nx * 0.75, 0, z + nz * 0.75);
    win.inside = new THREE.Vector3(x - nx * 0.9, 0, z - nz * 0.9);
    // the hole blocks the player
    const hw = w / 2;
    win.col = this.col(Math.min(x - px * hw, x + px * hw) - Math.abs(nx) * 0.2, Math.max(x - px * hw, x + px * hw) + Math.abs(nx) * 0.2,
      Math.min(z - pz * hw, z + pz * hw) - Math.abs(nz) * 0.2, Math.max(z - pz * hw, z + pz * hw) + Math.abs(nz) * 0.2, 0, 3);
    win.col.pass = true; // bullets fly through the window gap
    const bm = mat('woodrough', { color: '#b39b80' }), nailM = plain({ color: 0x222222, metalness: 0.8, roughness: 0.4 });
    const ry = Math.atan2(nx, nz);
    for (let i = 0; i < 6; i++) {
      const g = new THREE.Group();
      const bw = w + 0.35, bh = 0.2 + this.rng() * 0.04;
      const plank = new THREE.Mesh(worldUV(new THREE.BoxGeometry(bw, bh, 0.045), 1.2, this.rng() * 5), bm);
      plank.castShadow = true; plank.receiveShadow = true; g.add(plank);
      for (const sx of [-1, 1]) { const nail = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.03, 6), nailM); nail.rotation.x = Math.PI / 2; nail.position.set(sx * (bw / 2 - 0.08), 0, 0.03); g.add(nail); }
      const yy = y0 + 0.18 + i * ((y1 - y0 - 0.36) / 5);
      const rz = (i % 2 ? 1 : -1) * (0.12 + this.rng() * 0.18);
      g.userData.base = { x: x + nx * 0.17, y: yy, z: z + nz * 0.17, rz };
      g.rotation.set(0, ry, rz); g.position.set(g.userData.base.x, yy, g.userData.base.z);
      this.root.add(g); win.boards.push(g);
    }
    // ground spot outside where zombies gather
    this.windows.push(win);
    return win;
  }
  setBoards(win) {
    win.boards.forEach((b, i) => {
      const on = i < win.count; b.visible = on;
      const s = b.userData.base; b.position.set(s.x, s.y, s.z); b.rotation.z = s.rz; b.userData.fly = 0;
    });
  }
  // ---- door (bought to open) ----
  // a blocking slab between (x0,z0)-(x1,z1); opens areas[]
  door(x0, z0, x1, z1, cost, opens, o = {}) {
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, w = Math.max(Math.abs(x1 - x0), 0.2), d = Math.max(Math.abs(z1 - z0), 0.2), h = o.h || 2.5;
    const g = new THREE.Group(); g.position.set(cx, 0, cz);
    const kind = o.kind || 'barricade';
    if (kind === 'shutter') {
      const m = mat('corrugated', { color: '#8d8f86' });
      const s = new THREE.Mesh(worldUV(new THREE.BoxGeometry(w, h, d), 1.6), m); s.position.y = h / 2; s.castShadow = s.receiveShadow = true; g.add(s);
      const bar = new THREE.Mesh(new THREE.BoxGeometry(w + 0.02, 0.12, d + 0.04), mat('rustpaint', { color: '#7a5a2a' })); bar.position.y = 0.06; g.add(bar);
    } else {
      // stacked debris: crates, planks, a steel door
      const m = mat('woodrough', { color: '#a08a70' }), mm = mat('rustpaint');
      const along = w > d;
      const slab = new THREE.Mesh(worldUV(new THREE.BoxGeometry(along ? w : 0.12, h, along ? 0.12 : d), 2), mm); slab.position.y = h / 2; slab.castShadow = slab.receiveShadow = true; g.add(slab);
      for (let i = 0; i < 5; i++) {
        const bw = (along ? w : d) * (0.7 + this.rng() * 0.4), p = new THREE.Mesh(worldUV(new THREE.BoxGeometry(along ? bw : 0.05, 0.2, along ? 0.05 : bw), 1.2, i), m);
        p.position.set(along ? 0 : 0.09, 0.4 + i * 0.42, along ? 0.09 : 0); p.rotation[along ? 'z' : 'x'] = (this.rng() - 0.5) * 0.5; p.castShadow = true; g.add(p);
        const p2 = p.clone(); p2.position[along ? 'z' : 'x'] = -0.09; p2.rotation[along ? 'z' : 'x'] *= -1; g.add(p2);
      }
    }
    this.root.add(g);
    const c = this.col(cx - w / 2, cx + w / 2, cz - d / 2, cz + d / 2, 0, h);
    const door = { g, col: c, cost, opens, open: false, t: 0, pos: new THREE.Vector3(cx, 1.2, cz), name: o.name || 'Area', kind, needPower: o.needPower };
    this.doors.push(door);
    this.interact.push({ type: 'door', door, pos: door.pos, r: Math.max(w, d) / 2 + 1.6 });
    return door;
  }
  area(id, rects, o = {}) { this.areas[id] = { id, rects, open: !!o.open, name: o.name || id, indoor: !!o.indoor }; }
  inOpen(x, z) {
    for (const k in this.areas) { const a = this.areas[k]; if (!a.open) continue; for (const r of a.rects) if (x >= r[0] && x <= r[2] && z >= r[1] && z <= r[3]) return true; }
    return false;
  }
  areaAt(x, z) { for (const k in this.areas) for (const r of this.areas[k].rects) if (x >= r[0] && x <= r[2] && z >= r[1] && z <= r[3]) return this.areas[k]; return null; }
  surfAt(x, z) { for (const f of this.footSurf) if (x >= f.x0 && x <= f.x1 && z >= f.z0 && z <= f.z1) return f.s; return 'stone'; }
  // ---- lights ----
  lamp(type, x, y, z, color, intensity, dist, o = {}) {
    const L = type === 'spot' ? new THREE.SpotLight(color, intensity, dist, o.angle || 0.9, o.pen ?? 0.6, 2) : new THREE.PointLight(color, intensity, dist, 2);
    L.position.set(x, y, z);
    if (type === 'spot') { L.target.position.set(o.tx ?? x, o.ty ?? 0, o.tz ?? z); this.root.add(L.target); }
    L.userData = { base: intensity, shadow: !!o.shadow, prio: o.prio || 0 };
    this.root.add(L); this.lights.push(L);
    if (o.flicker) this.flicker.push({ l: L, base: intensity, mode: o.flicker, t: 0, glow: o.glow });
    return L;
  }
  // ---- build ----
  finalize(quality) {
    for (const [m, b] of this.batches) {
      for (const [list, cast] of [[b.cast, true], [b.flat, false]]) {
        if (!list.length) continue;
        // merge in chunks so frustum culling still helps
        const chunks = chunkByPosition(list, 24);
        for (const c of chunks) {
          const mixed = c.some(g => !g.index);
          const geo = mergeGeometries(c.map(g => { if (mixed && g.index) g = g.toNonIndexed(); for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k); return g; }), false);
          if (!geo) continue;
          geo.computeBoundingSphere();
          const mesh = new THREE.Mesh(geo, m); mesh.castShadow = cast; mesh.receiveShadow = true; mesh.matrixAutoUpdate = false; mesh.updateMatrix();
          this.root.add(mesh);
        }
      }
    }
    this.batches.clear();
    if (Object.keys(this.areas).length) this.buildNav();
  }
  // ---- nav grid (0.5 m cells) ----
  buildNav() {
    let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9;
    for (const k in this.areas) for (const r of this.areas[k].rects) { x0 = Math.min(x0, r[0]); z0 = Math.min(z0, r[1]); x1 = Math.max(x1, r[2]); z1 = Math.max(z1, r[3]); }
    for (const w of this.windows) { x0 = Math.min(x0, w.spawn.x - 2); z0 = Math.min(z0, w.spawn.z - 2); x1 = Math.max(x1, w.spawn.x + 2); z1 = Math.max(z1, w.spawn.z + 2); }
    const C = 0.5, NG = this.ng = { x0: Math.floor(x0) - 1, z0: Math.floor(z0) - 1, C };
    NG.W = Math.ceil((x1 - NG.x0 + 1) / C); NG.H = Math.ceil((z1 - NG.z0 + 1) / C);
    NG.block = new Uint8Array(NG.W * NG.H); NG.dist = new Uint16Array(NG.W * NG.H); NG.q = new Int32Array(NG.W * NG.H);
    this.refreshNav();
  }
  refreshNav() {
    const NG = this.ng;
    for (let j = 0; j < NG.H; j++) for (let i = 0; i < NG.W; i++) {
      const x = NG.x0 + (i + 0.5) * NG.C, z = NG.z0 + (j + 0.5) * NG.C;
      let b = this.inOpen(x, z) ? 0 : 1;
      if (!b) for (const c of this.colliders) { if (c.off || c.y1 <= 0.4 || c.y0 > 1.6) continue; if (x > c.x0 - 0.3 && x < c.x1 + 0.3 && z > c.z0 - 0.3 && z < c.z1 + 0.3) { b = 1; break; } }
      NG.block[j * NG.W + i] = b;
    }
  }
  cell(x, z) { const NG = this.ng, i = Math.floor((x - NG.x0) / NG.C), j = Math.floor((z - NG.z0) / NG.C); return (i < 0 || j < 0 || i >= NG.W || j >= NG.H) ? -1 : j * NG.W + i; }
  flow(px, pz) {
    const NG = this.ng, INF = 65535, W = NG.W, B = NG.block, D = NG.dist, Qe = NG.q;
    D.fill(INF); let s = this.cell(px, pz); if (s < 0) return;
    if (B[s]) { // player standing in a blocked cell (against a wall): seed neighbours
      const i = s % W; const nb = [s - 1, s + 1, s - W, s + W].filter(n => n >= 0 && n < D.length && !B[n] && Math.abs((n % W) - i) <= 1); if (!nb.length) return;
      let t = 0; for (const n of nb) { D[n] = 0; Qe[t++] = n; } this._bfs(t); return;
    }
    D[s] = 0; Qe[0] = s; this._bfs(1);
  }
  _bfs(t) {
    const NG = this.ng, INF = 65535, W = NG.W, N_ = W * NG.H, B = NG.block, D = NG.dist, Qe = NG.q; let h = 0;
    while (h < t) {
      const c = Qe[h++], i = c % W, d = D[c] + 1;
      if (i > 0 && !B[c - 1] && D[c - 1] === INF) { D[c - 1] = d; Qe[t++] = c - 1; }
      if (i < W - 1 && !B[c + 1] && D[c + 1] === INF) { D[c + 1] = d; Qe[t++] = c + 1; }
      if (c >= W && !B[c - W] && D[c - W] === INF) { D[c - W] = d; Qe[t++] = c - W; }
      if (c < N_ - W && !B[c + W] && D[c + W] === INF) { D[c + W] = d; Qe[t++] = c + W; }
    }
  }
  navStep(x, z, out) {
    const NG = this.ng, k = this.cell(x, z); if (k < 0) return null;
    const W = NG.W, i = k % W, j = (k / W) | 0; let best = -1, bd = NG.block[k] ? 65535 : NG.dist[k];
    if (bd === 0) return null;
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      if (!di && !dj) continue; const ii = i + di, jj = j + dj; if (ii < 0 || jj < 0 || ii >= W || jj >= NG.H) continue;
      const n = jj * W + ii; if (NG.block[n]) continue; if (di && dj && (NG.block[j * W + ii] || NG.block[jj * W + i])) continue;
      if (NG.dist[n] < bd) { bd = NG.dist[n]; best = n; }
    }
    if (best < 0) return null;
    return out.set(NG.x0 + ((best % W) + 0.5) * NG.C, 0, NG.z0 + (((best / W) | 0) + 0.5) * NG.C);
  }
  los(ax, az, bx, bz) {
    const dx = bx - ax, dz = bz - az, n = Math.ceil(Math.hypot(dx, dz) / 0.3);
    for (let s = 1; s < n; s++) { const k = this.cell(ax + dx * s / n, az + dz * s / n); if (k < 0 || this.ng.block[k]) return false; }
    return true;
  }
  // ---- collision ----
  pushOut(p, r, feet, head, step) {
    let hit = false;
    for (const c of this.colliders) {
      if (c.off || feet >= c.y1 - step || head <= c.y0) continue;
      if (p.x + r <= c.x0 || p.x - r >= c.x1 || p.z + r <= c.z0 || p.z - r >= c.z1) continue;
      const cx = clamp(p.x, c.x0, c.x1), cz = clamp(p.z, c.z0, c.z1); const dx = p.x - cx, dz = p.z - cz, d2 = dx * dx + dz * dz;
      if (d2 > 1e-9) { if (d2 < r * r) { const d = Math.sqrt(d2); p.x += dx / d * (r - d); p.z += dz / d * (r - d); hit = true; } }
      else { const l = p.x - c.x0, rr = c.x1 - p.x, f = p.z - c.z0, b = c.z1 - p.z, m = Math.min(l, rr, f, b); if (m === l) p.x = c.x0 - r; else if (m === rr) p.x = c.x1 + r; else if (m === f) p.z = c.z0 - r; else p.z = c.z1 + r; hit = true; }
    }
    return hit;
  }
  groundAt(x, z, r, feet) {
    let g = 0;
    for (const c of this.colliders) { if (c.off || c.y1 > feet + 0.4) continue; if (x + r > c.x0 && x - r < c.x1 && z + r > c.z0 && z - r < c.z1 && c.y1 > g) g = c.y1; }
    return g;
  }
  ceilAt(x, z, r, feet) {
    let g = 99;
    for (const c of this.colliders) { if (c.off || c.y0 < feet + 0.5) continue; if (x + r > c.x0 && x - r < c.x1 && z + r > c.z0 && z - r < c.z1 && c.y0 < g) g = c.y0; }
    return g;
  }
  // ray vs colliders + ground; returns {t, n:[x,y,z], c}
  raycast(o, d, far) {
    let best = far, bn = null, bc = null;
    if (d.y < -1e-6) { const t = -o.y / d.y; if (t > 0 && t < best) { best = t; bn = [0, 1, 0]; bc = null; } }
    for (const c of this.colliders) {
      if (c.off || c.pass) continue;
      let t0 = 0, t1 = best, ax = -1;
      const sl = (oo, dd, lo, hi, a) => {
        if (Math.abs(dd) < 1e-9) return oo >= lo && oo <= hi;
        let ta = (lo - oo) / dd, tb = (hi - oo) / dd; if (ta > tb) { const s = ta; ta = tb; tb = s; }
        if (ta > t0) { t0 = ta; ax = a; } if (tb < t1) t1 = tb; return t0 <= t1;
      };
      if (!sl(o.x, d.x, c.x0, c.x1, 0) || !sl(o.y, d.y, c.y0, c.y1, 1) || !sl(o.z, d.z, c.z0, c.z1, 2)) continue;
      if (t0 > 0 && t0 < best && ax >= 0) {
        best = t0; bc = c;
        bn = ax === 0 ? [-Math.sign(d.x), 0, 0] : ax === 1 ? [0, -Math.sign(d.y), 0] : [0, 0, -Math.sign(d.z)];
      }
    }
    return bn ? { t: best, n: bn, c: bc } : null;
  }
}

function chunkByPosition(list, size) {
  const map = new Map();
  for (const g of list) {
    if (!g.boundingBox) g.computeBoundingBox();
    const bb = g.boundingBox, cx = (bb.min.x + bb.max.x) / 2, cz = (bb.min.z + bb.max.z) / 2;
    const big = Math.max(bb.max.x - bb.min.x, bb.max.z - bb.min.z) > size;
    const k = big ? 'big' : Math.floor(cx / size) + ',' + Math.floor(cz / size);
    if (!map.has(k)) map.set(k, []); map.get(k).push(g);
  }
  return [...map.values()];
}
