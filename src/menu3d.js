// The living backdrop behind the menus: the player's operator by a burning barrel,
// zombies drifting through the fog, rain and lightning. The camera moves between shots per screen.
import { THREE, rand, damp, lerp, TAU } from './util.js';
import { World } from './world.js';
import * as P from './props.js';
import { mat } from './assets.js';
import { makeSky, makeEnv } from './gfx.js';
import { buildBody, operatorLook, operatorMats, instance, addGear, zombieVariant, zombieMats, REST } from './human.js';
import { worldGun } from './guns.js';
import { WEAPONS, OUTFITS, HEADGEAR, FACEWEAR, BACKGEAR } from './config.js';
import { FX } from './fx.js';
import { SFX } from './audio.js';

const HP = Math.PI / 2;
const SHOTS = {
  home:     { pos: [1.2, 1.5, 4.4], look: [-0.6, 1.2, 0] },
  play:     { pos: [-2.6, 2.4, 5.6], look: [0.2, 1.2, -3] },
  operator: { pos: [-0.35, 1.3, 2.9], look: [-1.0, 1.05, 0.1] },
  gun:      { pos: [-1.65, 1.38, 2.35], look: [-1.95, 1.22, 1.25] },
  career:   { pos: [3.2, 1.2, 2.2], look: [0.2, 1.3, -0.5] },
  options:  { pos: [-3.5, 1.8, 3.2], look: [0, 1.1, -4] },
};

export class MenuScene {
  constructor(gfx) { this.gfx = gfx; this.active = false; this.t = 0; }
  build() {
    const gfx = this.gfx, scene = gfx.scene, q = gfx.q;
    while (scene.children.length) scene.remove(scene.children[0]);
    const W = this.W = new World('menu');
    const asph = mat('asphalt'), conc = mat('concrete');
    W.floor(-30, -30, 30, 30, asph);
    P.container(W, -5.5, -7, true, '#7a3426'); P.container(W, 6.5, -8.5, true, '#2d4a5e');
    W.box(-5.5, 3.9, -7, 6.1, 2.6, 2.44, mat('corrugated', { color: '#5e6a3a' }), { col: false });
    P.car(W, 4.6, -2.5, 2.6, '#3a2a22', true);
    P.sandbags(W, -2.4, 1.4, 2.6, true, 3);
    P.barrel(W, 1.6, -0.6, '#4a3a2a'); P.barrel(W, -3.5, -2, '#3d5a6b'); P.barrel(W, -3.0, -2.6, '#7a3426', 0, 0.8);
    P.crate(W, -1.25, 0.55, 0.95, 0.3); P.crate(W, -3.8, 0.2, 1, -0.2); P.crate(W, -3.8, 0.2, 0.8, 0.4, 0.9);
    P.pallet(W, 2.8, 1.5, 0.4, 0, 3); P.tires(W, 3.3, -0.2, 4); P.debris(W, 0, 2, 4, 14); P.papers(W, 0, 1, 5, 12);
    P.fence(W, -14, -13, 14, -13, 2.8);
    P.streetLamp(W, -6.5, -3.5, 1, 0, 0xffa04a, 70, { flicker: 'broken', shadow: true, prio: 3 });
    P.bloodPool(W, 2.4, 0.6, 1.1);
    for (let i = 0; i < 4; i++) P.deadTree(W, rand(-16, 16), rand(-26, -16), rand(0.9, 1.4));
    // fire barrel
    W.lamp('point', 1.6, 1.4, -0.6, 0xff7a2a, 26, 14, { flicker: 'fire', prio: 3 });
    this.fireGlow = P.glow(W, 1.6, 1.15, -0.6, 0xff7a30, 1.6, 0.8);
    W.lamp('spot', 3.5, 4.5, 4, 0x9fb4d6, 18, 18, { angle: 0.6, pen: 0.8, tx: 0, ty: 1, tz: 0, shadow: true, prio: 3 }); // rim light
    for (const L of W.lights) if (L.isSpotLight && L.userData.shadow && q.spotShadows) { L.castShadow = true; L.shadow.mapSize.set(1024, 1024); L.shadow.bias = -0.0004; }
    // key and fill on the operator so the character reads against the dark yard
    W.lamp('spot', -1.6, 3.2, 3.4, 0xffd2a8, 34, 12, { angle: 0.42, pen: 0.7, tx: 0.3, ty: 1.0, tz: 0, prio: 3 });
    W.lamp('point', 1.9, 1.6, 2.2, 0x5f7fb0, 4, 6, { prio: 3 });
    W.finalize(gfx.qName);
    scene.add(W.root);
    // sky and light
    const skyOpts = { top: 0x03050a, mid: 0x0a1018, hor: 0x24303c, moon: [-0.4, 0.5, -0.75], cloud: 0.9, ground: 0x0a0c0e, envLamp: 0x552a10 };
    this.sky = makeSky(skyOpts); scene.add(this.sky);
    if (this.env) this.env.dispose();
    this.env = makeEnv(gfx.renderer, skyOpts); scene.environment = this.env;
    scene.fog = new THREE.FogExp2(0x121a24, 0.055);
    this.hemi = new THREE.HemisphereLight(0x34445a, 0x0c0a08, 0.55); scene.add(this.hemi);
    const moon = this.moon = new THREE.DirectionalLight(0x9fb4d6, 0.9); moon.position.set(-8, 12, -14); moon.castShadow = true;
    moon.shadow.mapSize.set(q.shadow, q.shadow); const sc = moon.shadow.camera; sc.left = sc.bottom = -14; sc.right = sc.top = 14; sc.far = 50; moon.shadow.bias = -0.0005;
    scene.add(moon, moon.target);
    this.fx = new FX(scene, gfx.vScene, q);
    this.makeRain(Math.round(1600 * q.particles));
    // the operator and a gun on a crate
    this.opRoot = new THREE.Group(); this.opRoot.position.set(0.3, 0, 0); this.opRoot.rotation.y = -0.35; scene.add(this.opRoot);
    this.gunPivot = new THREE.Group(); this.gunPivot.position.set(-1.25, 1.22, 1.25); scene.add(this.gunPivot);
    // background horde
    this.zs = [];
    const zm = zombieMats();
    for (let i = 0; i < 6; i++) {
      const type = ['walker', 'walker', 'runner', 'walker', 'brute', 'screamer'][i];
      const geo = buildBody(zombieVariant(type, i * 37 + 5), i + 9);
      const inst = instance(geo, zm, false);
      inst.mesh.scale.setScalar(type === 'brute' ? 1.3 : 1);
      scene.add(inst.mesh);
      this.zs.push({ inst, x: rand(-16, 16), z: -10.5 - i * 1.6 - rand(0, 1), dir: Math.random() < 0.5 ? 1 : -1, sp: rand(0.55, 0.9), ph: rand(0, TAU) });
    }
    this.shot = 'home'; this.cam = { pos: new THREE.Vector3(...SHOTS.home.pos), look: new THREE.Vector3(...SHOTS.home.look) };
    this.thunderT = rand(4, 10); this.light = 0; this.emberT = 0;
    this.active = true;
  }
  makeRain(n) {
    const pos = new Float32Array(n * 6);
    for (let i = 0; i < n; i++) { const x = rand(-14, 14), y = rand(0, 12), z = rand(-14, 8); pos.set([x, y, z, x + 0.04, y + 0.5, z + 0.02], i * 6); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.rain = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0x9ab0c8, transparent: true, opacity: 0.3, depthWrite: false }));
    this.rain.frustumCulled = false; this.gfx.scene.add(this.rain); this.rainN = n;
  }
  // rebuild the operator in the outfit and gear given
  setOperator(lo) {
    if (!this.active) return;
    const key = [lo.outfit, lo.head, lo.face, lo.back, lo.weapon, (lo.camos || {})[lo.weapon]].join('|');
    if (key === this.opKey) return; this.opKey = key;
    this.opRoot.clear();
    const outfit = OUTFITS[lo.outfit] || OUTFITS.survivor;
    const geo = buildBody(operatorLook(outfit), 7);
    const inst = this.op = instance(geo, operatorMats(), false);
    this.opRoot.add(inst.mesh);
    addGear(inst.B, 'head', lo.head, HEADGEAR[lo.head]); addGear(inst.B, 'face', lo.face, FACEWEAR[lo.face]); addGear(inst.B, 'back', lo.back, BACKGEAR[lo.back]);
    const g = worldGun(WEAPONS[lo.weapon] || WEAPONS.vigil, (lo.camos || {})[lo.weapon] || 'none');
    const pistol = (WEAPONS[lo.weapon] || {}).cls === 'pistol';
    g.rotation.set(HP, Math.PI, 0); g.position.set(0.0, -0.06, 0.06);
    if (pistol) g.position.set(0, -0.05, 0.02);
    inst.B.handR.add(g); this.opGun = g; this.opPistol = pistol;
  }
  setGun(id, camo, forged) {
    if (!this.active) return;
    this.gunPivot.clear();
    const g = worldGun(WEAPONS[id], camo, forged); g.scale.setScalar(1.6); g.rotation.y = HP;
    const box = new THREE.Box3().setFromObject(g), c = box.getCenter(new THREE.Vector3()); g.position.sub(c);
    this.gunPivot.add(g);
  }
  setShot(name) { if (SHOTS[name]) this.shot = name; }
  update(dt) {
    if (!this.active) return;
    this.t += dt;
    const t = this.t, S = SHOTS[this.shot], cam = this.gfx.camera;
    // camera drifts between shots with a slow breathing sway
    this.cam.pos.x = damp(this.cam.pos.x, S.pos[0] + Math.sin(t * 0.13) * 0.25, 2.2, dt);
    this.cam.pos.y = damp(this.cam.pos.y, S.pos[1] + Math.sin(t * 0.21) * 0.06, 2.2, dt);
    this.cam.pos.z = damp(this.cam.pos.z, S.pos[2] + Math.cos(t * 0.11) * 0.2, 2.2, dt);
    for (let i = 0; i < 3; i++) this.cam.look.setComponent(i, damp(this.cam.look.getComponent(i), S.look[i], 2.6, dt));
    cam.position.copy(this.cam.pos); cam.lookAt(this.cam.look);
    if (cam.fov !== 50) { cam.fov = 50; cam.updateProjectionMatrix(); }
    this.sky.position.copy(cam.position);
    // operator idle: weight shift, breathing, glance
    if (this.op) {
      const B = this.op.B, br = Math.sin(t * 1.6), sw = Math.sin(t * 0.45);
      for (const b of this.op.bones) if (b.name !== 'hips') b.rotation.set(0, 0, 0);
      B.hips.position.set(sw * 0.015, REST[0][1] - 0.01 + br * 0.004, 0); B.hips.rotation.set(0, 0, sw * 0.025);
      B.spine.rotation.x = 0.04 + br * 0.012; B.chest.rotation.x = 0.03 + br * 0.015; B.chest.rotation.y = 0.12;
      B.neck.rotation.y = Math.sin(t * 0.3) * 0.25 - 0.15; B.head.rotation.x = 0.05 + Math.sin(t * 0.23) * 0.05; B.head.rotation.y = Math.sin(t * 0.17) * 0.15;
      B.thighL.rotation.z = 0.06 - sw * 0.02; B.thighR.rotation.z = -0.05 - sw * 0.02; B.thighR.rotation.x = -0.05; B.shinR.rotation.x = 0.1;
      if (this.opPistol) {
        B.armR.rotation.set(-0.15, 0, -0.08); B.foreR.rotation.x = -0.35; B.handR.rotation.x = -0.2;
        B.armL.rotation.set(0.05 + br * 0.01, 0, 0.12); B.foreL.rotation.x = -0.15;
      } else {
        B.armR.rotation.set(-0.25 + br * 0.01, 0.2, -0.15); B.foreR.rotation.x = -1.15; B.handR.rotation.set(0.15, 0, 0);
        B.armL.rotation.set(-0.55 + br * 0.01, -0.35, 0.35); B.foreL.rotation.set(-1.0, 0, 0.2);
      }
    }
    // zombies drift through the fog
    for (const z of this.zs) {
      z.x += z.dir * z.sp * dt; if (Math.abs(z.x) > 18) { z.x = -z.dir * 18; }
      z.ph += dt * z.sp * 3;
      const B = z.inst.B, s = Math.sin(z.ph), c = Math.cos(z.ph);
      for (const b of z.inst.bones) if (b.name !== 'hips') b.rotation.set(0, 0, 0);
      B.hips.position.set(0, REST[0][1] - 0.03 + Math.abs(c) * 0.03, 0); B.hips.rotation.set(0, s * 0.1, c * 0.05);
      B.thighL.rotation.x = -s * 0.42; B.thighR.rotation.x = s * 0.42;
      B.shinL.rotation.x = Math.max(0, Math.sin(z.ph - 1.3)) * 0.65 + 0.05; B.shinR.rotation.x = Math.max(0, Math.sin(z.ph + Math.PI - 1.3)) * 0.65 + 0.05;
      B.spine.rotation.x = 0.12; B.chest.rotation.x = 0.1; B.head.rotation.x = -0.1; B.head.rotation.z = Math.sin(z.ph * 0.3) * 0.25;
      B.armL.rotation.x = -1.35 + Math.sin(z.ph * 0.5) * 0.1; B.armR.rotation.x = -1.5 + Math.cos(z.ph * 0.5) * 0.1; B.foreL.rotation.x = -0.25; B.foreR.rotation.x = -0.3;
      z.inst.mesh.position.set(z.x, 0, z.z); z.inst.mesh.rotation.y = z.dir * HP;
    }
    // gun turntable
    this.gunPivot.rotation.y = Math.sin(t * 0.4) * 0.6; this.gunPivot.position.y = 1.22 + Math.sin(t * 1.1) * 0.015;
    // weather and lights
    const p = this.rain.geometry.attributes.position.array;
    for (let i = 0; i < this.rainN; i++) { const o = i * 6; p[o + 1] -= 18 * dt; p[o + 4] -= 18 * dt; if (p[o + 1] < 0) { p[o + 1] += 12; p[o + 4] += 12; } }
    this.rain.geometry.attributes.position.needsUpdate = true;
    this.thunderT -= dt;
    if (this.thunderT <= 0) { this.thunderT = rand(9, 22); this.light = 1; this.light2 = rand(0.12, 0.3); SFX.thunder(rand(0.5, 2)); }
    if (this.light2 > 0) { this.light2 -= dt; if (this.light2 <= 0) this.light = 0.7; }
    this.light = Math.max(0, this.light - dt * 4);
    this.sky.userData.u.time.value = t; this.sky.userData.u.flash.value = this.light;
    this.moon.intensity = 0.9 + this.light * 6; this.hemi.intensity = 0.55 + this.light;
    for (const f of this.W.flicker) {
      f.t -= dt;
      let k = 1;
      if (f.mode === 'fire') k = 0.8 + Math.sin(t * 13) * 0.08 + Math.sin(t * 23.7) * 0.06 + Math.random() * 0.12;
      else if (f.mode === 'broken') { if (f.t <= 0) { f.on = !f.on; f.t = f.on ? rand(0.3, 3) : rand(0.04, 0.35); } k = f.on ? 1 : 0.03; }
      f.l.intensity = f.base * k;
      if (f.glow) f.glow.material.opacity = 0.7 * k;
    }
    this.fireGlow.material.opacity = 0.6 + Math.random() * 0.25;
    this.emberT -= dt; if (this.emberT <= 0) { this.emberT = 0.08; this.fx.embers(new THREE.Vector3(1.6 + rand(-0.15, 0.15), 0.95, -0.6), 1); if (Math.random() < 0.15) this.fx.puff(new THREE.Vector3(1.6, 1.2, -0.6), 0x2a2622, 0.8, 3, 0.7); }
    this.fx.update(dt, cam.position);
  }
  dispose() {
    if (!this.active) return;
    this.active = false; this.opKey = null;
    this.W.root.traverse(o => { if (o.geometry) o.geometry.dispose(); });
    this.rain.geometry.dispose();
    for (const z of this.zs) z.inst.mesh.geometry.dispose();
    if (this.op) this.op.mesh.geometry.dispose();
    this.op = null;
  }
}
