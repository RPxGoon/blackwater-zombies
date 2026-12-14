// Zombies: variants, AI, procedural animation, hit boxes, dismemberment, corpses.
import { THREE, clamp, lerp, rand, TAU, angDiff } from './util.js';
import { ZOMBIES } from './config.js';
import { buildBody, zombieVariant, zombieMats, instance, REST, BI, SLOT } from './human.js';
import { plain, mat } from './assets.js';
import { SFX } from './audio.js';

const VARIANTS = 6;
const geoCache = {};
function variantGeo(type, k) {
  const key = type + k;
  if (!geoCache[key]) geoCache[key] = buildBody(zombieVariant(type, k * 31 + type.length * 101), k + 3);
  return geoCache[key];
}
export function warmZombies() { for (const t of Object.keys(ZOMBIES)) for (let k = 0; k < VARIANTS; k++) variantGeo(t, k); }

export const zCount = n => Math.floor(6 + n * 2.6 + n * n * 0.22);
export const zHp = n => n < 10 ? 110 + 95 * (n - 1) : 950 * Math.pow(1.1, n - 9);

const V = new THREE.Vector3(), V2 = new THREE.Vector3(), V3_ = new THREE.Vector3(), A = new THREE.Vector3(), B_ = new THREE.Vector3();
const flashCol = new THREE.Color(0x661008), black = new THREE.Color(0), burnCol = new THREE.Color(0x060403);

const goreMat = () => plain({ color: 0x4a0905, roughness: 0.25 });
const stumpGeo = new THREE.SphereGeometry(0.06, 8, 6);
const HEAD_LOCAL = new THREE.Vector3(0, 0.1, 0), HAND_LOCAL = new THREE.Vector3(0, -0.1, 0), FOOT_LOCAL = new THREE.Vector3(0, -0.05, 0.05);

// limb → [bones removed when severed, parent bone for the stump, gib shape]
const SEVER = {
  head: { bones: ['head'], parent: 'neck', len: 0.2, r: 0.11 },
  armL: { bones: ['armL'], parent: 'chest', len: 0.5, r: 0.055 }, armR: { bones: ['armR'], parent: 'chest', len: 0.5, r: 0.055 },
  foreL: { bones: ['foreL'], parent: 'armL', len: 0.35, r: 0.048 }, foreR: { bones: ['foreR'], parent: 'armR', len: 0.35, r: 0.048 },
  legL: { bones: ['thighL'], parent: 'hips', len: 0.8, r: 0.075 }, legR: { bones: ['thighR'], parent: 'hips', len: 0.8, r: 0.075 },
  shinL: { bones: ['shinL'], parent: 'thighL', len: 0.45, r: 0.06 }, shinR: { bones: ['shinR'], parent: 'thighR', len: 0.45, r: 0.06 },
};
const PART_MULT = { head: 1, torso: 1, armL: 0.7, foreL: 0.6, armR: 0.7, foreR: 0.6, thighL: 0.8, shinL: 0.7, thighR: 0.8, shinR: 0.7 };
const PART_LIMB = { armL: 'armL', foreL: 'foreL', armR: 'armR', foreR: 'foreR', thighL: 'legL', shinL: 'shinL', thighR: 'legR', shinR: 'shinR' };

let uid = 0;
export class Zombie {
  constructor(G, type, hp, speed, spawn) {
    this.G = G; this.id = ++uid; this.type = type; this.D = ZOMBIES[type];
    this.hp = this.maxHp = hp; this.speed = speed; this.baseSpeed = speed;
    const k = Math.floor(Math.random() * VARIANTS);
    this.inst = instance(variantGeo(type, k), zombieMats(), true);
    this.mesh = this.inst.mesh; this.B = this.inst.B;
    this.scale = this.D.size * rand(0.96, 1.05); this.mesh.scale.setScalar(this.scale);
    this.r = 0.32 * this.scale;
    this.pos = new THREE.Vector3(); this.yaw = 0; this.vel = new THREE.Vector3();
    this.state = 'approach'; this.phase = Math.random() * TAU; this.t = 0;
    this.atkCool = 0; this.swing = 0; this.breakT = 0; this.flash = 0; this.flinch = 0; this.flinchDir = 1;
    this.dead = false; this.deadT = 0; this.gone = false; this.losT = 0; this.los = false; this.tgt = new THREE.Vector3();
    this.stuckT = 0; this.last = new THREE.Vector3(); this.stuck = 0; this.groan = rand(1, 6); this.screamT = rand(4, 8); this.rageT = 0;
    this.severed = {}; this.limbDmg = {}; this.crawl = type === 'crawler'; this.burn = 0; this.burnDmg = 0;
    this.limp = Math.random() < 0.35 ? rand(0.3, 0.7) : 0; this.armStyle = Math.random() < 0.25 ? 1 : 0; // 1: one arm hangs
    this.frame = -1;
    if (this.crawl) { this.sever('legL', null, true); if (Math.random() < 0.6) this.sever('legR', null, true); }
    this.place(spawn);
    G.scene.add(this.mesh);
    const slots = this.mesh.geometry.userData.slots; this.fmats = this.inst.mats.filter((m, i) => slots[i] !== SLOT.eyes && slots[i] !== SLOT.gore && m.emissive);
  }
  place(sp) {
    this.spawn = sp;
    if (sp.kind === 'rise') {
      this.state = 'rise'; this.t = 0; this.pos.set(sp.pos.x + rand(-1.5, 1.5), 0, sp.pos.z + rand(-1.5, 1.5)); this.yaw = Math.random() * TAU;
      this.G.fx.dust(V.copy(this.pos).setY(0.1), [0, 1, 0], 0x4a3a2a, 12);
    } else {
      const w = sp.win; this.win = w;
      this.pos.copy(w.spawn).addScaledVector(w.perp, rand(-3, 3));
      this.stand = w.stand.clone().addScaledVector(w.perp, rand(-0.4, 0.4));
      this.state = 'approach';
      this.yaw = Math.atan2(-w.n.x, -w.n.z);
    }
    this.last.copy(this.pos);
  }
  // ---- damage ----
  damage(dmg, o = {}) {
    if (this.dead) return null;
    const G = this.G;
    if (G.S.instaT > 0) dmg = Math.max(dmg, this.hp + 1);
    if (this.type === 'brute' && o.part === 'torso' && !o.explosive) dmg *= 0.55;
    this.hp -= dmg; this.flash = 0.07;
    if (o.part === 'head' || o.part === 'torso') { this.flinch = Math.min(1, this.flinch + dmg / this.maxHp * 2 + 0.2); this.flinchDir = o.part === 'head' ? 1.4 : 1; }
    // limb damage
    const limb = PART_LIMB[o.part];
    if (limb && !o.noSever) {
      this.limbDmg[limb] = (this.limbDmg[limb] || 0) + dmg;
      const big = dmg >= this.maxHp * 0.4 || this.limbDmg[limb] >= this.maxHp * 0.65;
      if (big && (this.hp > 0 || Math.random() < 0.7)) this.sever(limb, o.dir);
    }
    if (o.explosive && this.hp <= 0 && Math.random() < 0.6) { const ks = Object.keys(SEVER).filter(k => k !== 'head'); for (let i = 0; i < 2; i++) this.sever(ks[Math.floor(Math.random() * ks.length)], V.set(rand(-1, 1), 1, rand(-1, 1))); }
    if (this.hp <= 0) {
      if (o.part === 'head' && (dmg > this.maxHp * 0.6 || Math.random() < 0.35 || o.gore)) this.sever('head', o.dir);
      this.die(o); return 'kill';
    }
    return 'hit';
  }
  sever(limb, dir, silent) {
    const s = SEVER[limb]; if (!s || this.severed[limb]) return;
    // parent already gone?
    if ((limb === 'foreL' && this.severed.armL) || (limb === 'foreR' && this.severed.armR) || (limb === 'shinL' && this.severed.legL) || (limb === 'shinR' && this.severed.legR)) return;
    this.severed[limb] = true;
    if (limb === 'armL') this.severed.foreL = true; if (limb === 'armR') this.severed.foreR = true;
    if (limb === 'legL') this.severed.shinL = true; if (limb === 'legR') this.severed.shinR = true;
    const bone = this.B[s.bones[0]];
    this.mesh.updateMatrixWorld(true);
    const wp = bone.getWorldPosition(new THREE.Vector3());
    bone.scale.setScalar(0.0001);
    const stump = new THREE.Mesh(stumpGeo, goreMat()); stump.position.copy(bone.position); stump.scale.setScalar(limb === 'head' ? 1.1 : limb.startsWith('leg') ? 1.2 : 0.8);
    this.B[s.parent].add(stump);
    if (silent) return;
    const G = this.G;
    // flying gib
    const gg = new THREE.Group();
    const skin = this.inst.mats[this.inst.mesh.geometry.userData.slots.indexOf(SLOT.skin)] || mat('skin');
    if (limb === 'head') { const h = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), skin); gg.add(h); const gm = new THREE.Mesh(stumpGeo, goreMat()); gm.position.y = -0.09; gg.add(gm); }
    else { const c = new THREE.Mesh(new THREE.CapsuleGeometry(s.r, s.len * 0.8, 3, 8), skin); c.position.y = -s.len / 2; gg.add(c); const gm = new THREE.Mesh(stumpGeo, goreMat()); gg.add(gm); }
    gg.traverse(o => { if (o.isMesh) o.castShadow = true; });
    const d = dir ? V2.copy(dir) : V2.set(rand(-1, 1), 0.5, rand(-1, 1));
    G.fx.body(gg, wp, V3_.set(d.x * rand(2, 4) + rand(-1, 1), rand(2.5, 5), d.z * rand(2, 4) + rand(-1, 1)), V.set(rand(-9, 9), rand(-9, 9), rand(-9, 9)), 8, this.scale);
    G.fx.blood(wp, d, 26, 1.4);
    G.fx.decal(V.set(wp.x + rand(-.5, .5), 0, wp.z + rand(-.5, .5)), [0, 1, 0], 'blood', rand(0.7, 1.3));
    SFX.gore();
    if (limb.startsWith('leg') || limb.startsWith('shin')) {
      if (!this.crawl && !this.dead) { this.crawl = true; this.speed = Math.min(this.speed, rand(1.1, 1.5)); this.swing = 0; }
    }
    G.stats('dismember');
  }
  die(o = {}) {
    if (this.dead) return; this.dead = true; this.deadT = 0;
    this.fallDir = this.crawl ? 1 : (o.dir && (Math.sin(this.yaw) * o.dir.x + Math.cos(this.yaw) * o.dir.z) > 0 ? 1 : -1);
    this.fallRoll = rand(-0.4, 0.4);
    for (const m of this.fmats) m.emissive.copy(black);
    this.G.onZombieKilled(this, o);
    if (this.type === 'bloater') this.G.bloat(this);
  }
  // ---- hit test (ray vs capsules) ----
  capsules() {
    if (this.frame !== this.G.frame) { this.mesh.updateMatrixWorld(true); this.frame = this.G.frame; this._caps = null; }
    if (this._caps) return this._caps;
    const B = this.B, s = this.scale, out = [];
    const wp = (b, local) => local ? local.clone().applyMatrix4(b.matrixWorld) : b.getWorldPosition(new THREE.Vector3());
    if (!this.severed.head) out.push(['head', wp(B.head, HEAD_LOCAL), null, 0.135 * s]);
    out.push(['torso', wp(B.hips), wp(B.neck), 0.2 * s * (this.type === 'bloater' ? 1.35 : 1)]);
    for (const L of ['L', 'R']) {
      if (!this.severed['arm' + L]) out.push(['arm' + L, wp(B['arm' + L]), wp(B['fore' + L]), 0.075 * s]);
      if (!this.severed['fore' + L]) out.push(['fore' + L, wp(B['fore' + L]), wp(B['hand' + L], HAND_LOCAL), 0.065 * s]);
      if (!this.severed['leg' + L]) out.push(['thigh' + L, wp(B['thigh' + L]), wp(B['shin' + L]), 0.1 * s]);
      if (!this.severed['shin' + L]) out.push(['shin' + L, wp(B['shin' + L]), wp(B['foot' + L], FOOT_LOCAL), 0.085 * s]);
    }
    return this._caps = out;
  }
  raycast(o, d, far) {
    // quick reject: distance from ray to body centre
    V.set(this.pos.x, this.pos.y + (this.crawl ? 0.3 : 1.0) * this.scale, this.pos.z).sub(o);
    const tc = V.dot(d); if (tc < -1 || tc > far + 1) return null;
    if (V.lengthSq() - tc * tc > 2.2) return null;
    let best = null;
    for (const [part, a, b, r] of this.capsules()) {
      const t = b ? rayCapsule(o, d, a, b, r) : raySphere(o, d, a, r);
      if (t !== null && t > 0 && t < far && (!best || t < best.t)) best = { t, part, z: this };
    }
    return best;
  }
  // ---- update ----
  update(dt) {
    const G = this.G, P = G.P;
    this.t += dt;
    if (this.dead) return this.updateDead(dt);
    if (this.flash > 0) { this.flash -= dt; const c = this.flash > 0 ? flashCol : black; for (const m of this.fmats) m.emissive.copy(c); }
    if (this.burn > 0) { this.burn -= dt; if (Math.random() < dt * 20) G.fx.embers(V.copy(this.pos).setY(rand(0.3, 1.6) * this.scale), 2); this.damage(this.burnDmg * dt, { part: 'torso', noSever: true, burn: true }); if (this.dead) return; }
    this.flinch = Math.max(0, this.flinch - dt * 3);
    const dx = P.pos.x - this.pos.x, dz = P.pos.z - this.pos.z, dist = Math.hypot(dx, dz);
    let to = null, face = null, mode = 'walk';
    this.atkCool -= dt;
    const reach = (this.crawl ? 1.0 : 1.25) * this.scale;
    if (this.swing > 0) {
      this.swing -= dt;
      if (this.swing <= 0) {
        this.atkCool = this.type === 'brute' ? 1.4 : 0.9;
        const d2 = Math.hypot(P.pos.x - this.pos.x, P.pos.z - this.pos.z);
        if (d2 < reach + 0.5 && Math.abs(P.pos.y - this.pos.y) < 1.7 && G.S.state === 'play') {
          G.hurtPlayer(this.D.dmg * (G.S.bloodMoon ? 1.15 : 1), this);
          if (this.type === 'brute') { P.vel.x += dx / Math.max(0.1, dist) * 7; P.vel.z += dz / Math.max(0.1, dist) * 7; P.vel.y += 3; G.S.shake = 0.5; }
        }
      }
    }
    const swingTime = this.type === 'runner' ? 0.38 : this.type === 'brute' ? 0.7 : 0.48;
    const tryAtk = () => { if (this.swing <= 0 && this.atkCool <= 0) { this.swing = this.swingT = swingTime; if (this.type === 'brute') SFX.groan(0.9, true); } };
    if (this.state === 'rise') {
      const k = Math.min(1, this.t / 1.6); this.pos.y = lerp(-1.7, 0, smoothIn(k)) * this.scale; mode = 'rise';
      if (Math.random() < dt * 14) G.fx.dust(V.copy(this.pos).setY(0.05), [0, 1, 0], 0x3a2e22, 2);
      if (k >= 1) { this.pos.y = 0; this.state = 'chase'; }
    } else if (this.state === 'approach') {
      if (Math.hypot(this.stand.x - this.pos.x, this.stand.z - this.pos.z) < 0.15) this.state = 'break'; else to = this.stand;
    }
    if (this.state === 'break') {
      mode = 'break'; const w = this.win; face = Math.atan2(-w.n.x, -w.n.z);
      if (dist < reach + 0.4 && this.G.S.state === 'play') tryAtk();
      else if (w.count > 0) {
        this.breakT += dt;
        if (this.breakT >= (this.type === 'brute' ? 0.6 : 1.15)) { this.breakT = 0; G.breakBoard(w, this); }
      } else { this.state = 'climb'; this.climbT = 0; this.from = this.pos.clone(); }
    }
    if (this.state === 'climb') {
      this.climbT += dt / (this.crawl ? 1.4 : 0.95); const t = Math.min(1, this.climbT);
      this.pos.lerpVectors(this.from, this.win.inside, t); this.pos.y = Math.sin(t * Math.PI) * 0.85;
      face = Math.atan2(-this.win.n.x, -this.win.n.z); mode = 'climb';
      if (t >= 1) { this.pos.y = 0; this.state = 'chase'; this.last.copy(this.pos); }
    }
    if (this.state === 'chase') {
      this.losT -= dt; if (this.losT <= 0) { this.losT = 0.25; this.los = dist < 26 && G.W.los(this.pos.x, this.pos.z, P.pos.x, P.pos.z); }
      if (dist < reach && P.alive) { tryAtk(); face = Math.atan2(dx, dz); }
      else to = (this.los || dist < 1.6) ? P.pos : (G.W.navStep(this.pos.x, this.pos.z, this.tgt) || P.pos);
      this.stuckT += dt;
      if (this.stuckT > 3) {
        if (this.last.distanceTo(this.pos) < 0.6 && dist > 6) this.stuck++; else this.stuck = 0;
        this.last.copy(this.pos); this.stuckT = 0;
        if (this.stuck >= 2) { const sp = G.pickSpawn(); this.place(sp); this.stuck = 0; }
      }
      // screamer
      if (this.D.scream) { this.screamT -= dt; if (this.screamT <= 0 && dist < 18) { this.screamT = rand(9, 14); this.screaming = 1.6; SFX.scream(clamp(1 - dist / 25, 0.2, 1)); G.scream(this); } }
    }
    if (this.screaming > 0) { this.screaming -= dt; to = null; mode = 'scream'; }
    if (this.rageT > 0) this.rageT -= dt;
    this.moving = false;
    if (to) {
      V.set(to.x - this.pos.x, 0, to.z - this.pos.z); const L = V.length();
      if (L > 0.01) {
        V.multiplyScalar(1 / L);
        let sp = this.speed * (this.rageT > 0 ? 1.6 : 1) * (G.S.bloodMoon ? 1.12 : 1);
        if (this.swing > 0) sp *= 0.3; if (this.state === 'approach' && sp > 3) sp *= 0.85; if (this.flinch > 0.3) sp *= 0.4;
        const st = Math.min(L, sp * dt); this.pos.x += V.x * st; this.pos.z += V.z * st;
        face = Math.atan2(V.x, V.z); this.moving = true;
      }
    }
    if (this.state === 'chase') G.W.pushOut(this.pos, this.r, 0, 1.8, 0.4);
    if (face !== null) this.yaw += angDiff(this.yaw, face) * Math.min(1, dt * (this.speed > 3 ? 10 : 6));
    this.animate(dt, mode, dist);
    this.groan -= dt;
    if (this.groan <= 0) { this.groan = rand(3, 8); if (G.S.groanCd <= 0 && dist < 30) { const pan = clamp(G.panOf(this.pos), -1, 1); SFX.groan(1 - dist / 30, this.type === 'brute' || this.type === 'bloater', pan); G.S.groanCd = 0.35; } }
  }
  animate(dt, mode, dist) {
    const B = this.B, run = this.speed > 3.2 || this.rageT > 0, m = this.mesh;
    this.phase += dt * (this.moving ? (this.crawl ? this.speed * 2.2 : this.speed * (run ? 2.0 : 2.6)) + 0.4 : 1.6);
    const ph = this.phase, s = Math.sin(ph), c = Math.cos(ph);
    // reset
    for (const b of this.inst.bones) { if (b.name !== 'hips') b.rotation.set(0, 0, 0); }
    B.hips.position.set(0, REST[0][1], 0); B.hips.rotation.set(0, 0, 0);
    const fl = this.flinch * this.flinchDir;
    if (this.crawl) {
      B.hips.position.y = 0.2; B.hips.rotation.x = 1.42; B.hips.position.z = -0.35;
      const mv = this.moving ? 1 : 0.2;
      B.spine.rotation.x = -0.1; B.chest.rotation.x = -0.15 + s * 0.05; B.head.rotation.x = -1.0;
      B.armL.rotation.x = -2.2 - s * 0.6 * mv; B.armR.rotation.x = -2.2 + s * 0.6 * mv;
      B.foreL.rotation.x = -0.5 - Math.max(0, c) * 0.8 * mv; B.foreR.rotation.x = -0.5 - Math.max(0, -c) * 0.8 * mv;
      B.armL.rotation.z = 0.3; B.armR.rotation.z = -0.3;
      B.thighL.rotation.x = 0.1 + s * 0.15 * mv; B.thighR.rotation.x = 0.1 - s * 0.15 * mv; B.thighL.rotation.z = 0.15; B.thighR.rotation.z = -0.15;
      B.hips.rotation.z = s * 0.08 * mv;
      if (this.swing > 0) { const p = 1 - this.swing / this.swingT; B.chest.rotation.x = -0.5 * Math.sin(p * Math.PI); B.armL.rotation.x = B.armR.rotation.x = -2.8 + Math.sin(p * Math.PI) * 0.6; }
    } else if (mode === 'rise') {
      const k = clamp(this.t / 1.6, 0, 1);
      B.armL.rotation.x = -2.8 + k * 1.2 + s * 0.3; B.armR.rotation.x = -2.6 + k * 1.0 - s * 0.3; B.spine.rotation.x = 0.5 - k * 0.3; B.head.rotation.x = -0.4;
    } else {
      const amp = this.moving ? (run ? 0.85 : 0.42) : 0.04;
      const lim = this.limp;
      B.thighL.rotation.x = -s * amp * (1 - lim * 0.6) - (run ? 0.15 : 0.05);
      B.thighR.rotation.x = s * amp - (run ? 0.15 : 0.05);
      B.shinL.rotation.x = Math.max(0, Math.sin(ph - 1.3)) * amp * 1.6 + 0.05;
      B.shinR.rotation.x = Math.max(0, Math.sin(ph + Math.PI - 1.3)) * amp * 1.6 + 0.05;
      B.footL.rotation.x = -B.thighL.rotation.x * 0.3; B.footR.rotation.x = -B.thighR.rotation.x * 0.3;
      B.hips.position.y = REST[0][1] - (run ? 0.06 : 0.03) + Math.abs(c) * (run ? 0.06 : 0.03) * (this.moving ? 1 : 0);
      B.hips.rotation.y = s * 0.12 * (this.moving ? 1 : 0.2); B.hips.rotation.z = c * 0.05 + lim * 0.08 * s;
      const lean = run ? 0.42 : 0.18 + lim * 0.15;
      B.spine.rotation.x = lean * 0.5; B.chest.rotation.x = lean * 0.5; B.chest.rotation.y = -s * 0.1;
      B.neck.rotation.x = -0.1; B.head.rotation.x = -lean * 0.6 + Math.sin(ph * 0.37) * 0.08; B.head.rotation.z = Math.sin(ph * 0.31 + this.id) * 0.22;
      if (this.swing > 0) {
        const p = 1 - this.swing / this.swingT; const a = p < 0.55 ? lerp(-1.4, -2.75, p / 0.55) : lerp(-2.75, -0.6, (p - 0.55) / 0.45);
        B.armL.rotation.x = a; B.armR.rotation.x = a + (this.type === 'brute' ? 0 : 0.2); B.chest.rotation.x += p < 0.55 ? -0.15 : 0.45; B.foreL.rotation.x = B.foreR.rotation.x = -0.4;
        B.head.rotation.x += 0.2;
      } else if (mode === 'break') {
        const b = Math.sin(this.t * 8 + this.id); B.armL.rotation.x = -1.55 + b * 0.55; B.armR.rotation.x = -1.55 - b * 0.55; B.foreL.rotation.x = -0.5 - b * 0.3; B.foreR.rotation.x = -0.5 + b * 0.3; B.chest.rotation.x = 0.25;
      } else if (mode === 'climb') {
        B.armL.rotation.x = B.armR.rotation.x = -2.2; B.spine.rotation.x = 0.6; B.thighL.rotation.x = -1.2; B.shinL.rotation.x = 1.4;
      } else if (mode === 'scream') {
        B.head.rotation.x = -0.7; B.neck.rotation.x = -0.3; B.chest.rotation.x = -0.25; B.armL.rotation.z = 1.2; B.armR.rotation.z = -1.2; B.armL.rotation.x = B.armR.rotation.x = -0.4;
      } else if (run && this.type !== 'brute') {
        if (this.id % 3 === 0) { B.armL.rotation.x = -1.6 + s * 0.3; B.armR.rotation.x = -1.7 - s * 0.3; }
        else { B.armL.rotation.x = s * 1.0 - 0.3; B.armR.rotation.x = -s * 1.0 - 0.3; B.foreL.rotation.x = B.foreR.rotation.x = -1.2; }
      } else {
        B.armL.rotation.x = (this.armStyle ? -0.15 + s * 0.12 : -1.35) + Math.sin(ph * 0.5) * 0.12; B.armR.rotation.x = -1.5 + Math.cos(ph * 0.5) * 0.12;
        B.foreL.rotation.x = this.armStyle ? -0.1 : -0.25; B.foreR.rotation.x = -0.3; B.armL.rotation.z = 0.08; B.armR.rotation.z = -0.08;
      }
      if (this.type === 'brute') { B.armL.rotation.z = 0.35; B.armR.rotation.z = -0.35; }
      if (this.type === 'bloater') { B.armL.rotation.z = 0.5; B.armR.rotation.z = -0.5; }
      B.spine.rotation.x -= fl * 0.35; B.head.rotation.x -= fl * 0.6;
    }
    m.position.copy(this.pos); m.rotation.set(0, this.yaw, 0);
  }
  updateDead(dt) {
    const B = this.B; this.deadT += dt;
    const k = clamp(this.deadT / (this.crawl ? 0.4 : 0.75), 0, 1), e = 1 - Math.pow(1 - k, 3);
    if (!this.crawl) {
      B.hips.rotation.x = -this.fallDir * e * 1.5; B.hips.rotation.z = this.fallRoll * e;
      B.hips.position.y = lerp(this.deadPoseY ?? REST[0][1], 0.16, e);
      B.hips.position.z = this.fallDir * -e * 0.25;
      B.spine.rotation.x = this.fallDir * e * 0.1; B.head.rotation.x = this.fallDir * e * 0.3; B.head.rotation.y = this.fallRoll * 1.5 * e;
      B.armL.rotation.x = lerp(B.armL.rotation.x, -2.4 * (this.fallDir < 0 ? 1 : 0.3), e * 0.2); B.armL.rotation.z = lerp(B.armL.rotation.z, 0.9, e * 0.2);
      B.armR.rotation.z = lerp(B.armR.rotation.z, -0.7, e * 0.2);
      B.thighL.rotation.x = lerp(B.thighL.rotation.x, this.fallDir * 0.25, e * 0.3); B.thighR.rotation.x = lerp(B.thighR.rotation.x, -0.2, e * 0.3);
      B.shinL.rotation.x = lerp(B.shinL.rotation.x, 0.3, e * 0.3); B.shinR.rotation.x = lerp(B.shinR.rotation.x, 0.6, e * 0.3);
      if (k === 1 && !this.thud) { this.thud = 1; this.G.fx.dust(V.copy(this.pos).setY(0.1), [0, 1, 0], 0x5a5048, 6); }
    } else { B.hips.position.y = lerp(0.2, 0.12, e); B.head.rotation.x = lerp(-1, 0, e); B.armL.rotation.x = lerp(B.armL.rotation.x, -2.9, e * 0.2); }
    if (this.deadT > (this.G.corpseTime || 14)) this.mesh.position.y -= dt * 0.25;
    if (this.deadT > (this.G.corpseTime || 14) + 3) { this.G.scene.remove(this.mesh); this.gone = true; }
  }
  dispose() { this.G.scene.remove(this.mesh); for (const m of this.inst.mats) m.dispose(); }
}
const smoothIn = t => t * t * (3 - 2 * t);

// ---- ray helpers ----
function raySphere(o, d, c, r) {
  V2.copy(o).sub(c); const b = V2.dot(d), cc = V2.lengthSq() - r * r, h = b * b - cc;
  if (h < 0) return null; const t = -b - Math.sqrt(h); return t > 0 ? t : null;
}
// ray vs capsule (segment a-b radius r): returns t or null
function rayCapsule(o, d, a, b, r) {
  const ba = A.copy(b).sub(a), oa = B_.copy(o).sub(a);
  const baba = ba.dot(ba), bard = ba.dot(d), baoa = ba.dot(oa), rdoa = d.dot(oa), oaoa = oa.dot(oa);
  const aa = baba - bard * bard, bb = baba * rdoa - baoa * bard, cc = baba * oaoa - baoa * baoa - r * r * baba;
  let h = bb * bb - aa * cc;
  if (h >= 0 && aa > 1e-9) {
    const t = (-bb - Math.sqrt(h)) / aa, y = baoa + t * bard;
    if (y > 0 && y < baba && t > 0) return t;
    // caps
    const oc = y <= 0 ? oa : V3_.copy(o).sub(b);
    const bq = d.dot(oc), cq = oc.dot(oc) - r * r; h = bq * bq - cq;
    if (h > 0) { const tt = -bq - Math.sqrt(h); if (tt > 0) return tt; }
  }
  return null;
}
