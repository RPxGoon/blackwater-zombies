// One match: the map, the player, guns, zombies, rounds, buying, power-ups and the end summary.
import { THREE, clamp, lerp, rand, pick, damp, TAU, smooth } from './util.js';
import { WEAPONS, WEAPON_ORDER, FORGE, ZOMBIES, PERKS, POWERUPS, CRATE_COST, XP, OUTFITS } from './config.js';
import { World } from './world.js';
import { MAPS } from './maps.js';
import { makeSky, makeEnv, roomEnv } from './gfx.js';
import { mat, plain, SPR } from './assets.js';
import { viewModel, worldGun, grenadeMesh } from './guns.js';
import { FX } from './fx.js';
import { Zombie, zCount, zHp } from './zombies.js';
import { SFX, ambience, stopAmbience, music, stopMusic } from './audio.js';

const V = new THREE.Vector3(), V2 = new THREE.Vector3(), V3 = new THREE.Vector3(), V4 = new THREE.Vector3();
const C = new THREE.Color();
const FWD = new THREE.Vector3(), RIGHT = new THREE.Vector3(), UP = new THREE.Vector3();
const HP = Math.PI / 2;
const PTS = { hit: 10, kill: 60, head: 100, melee: 130 };
const easeOut = t => 1 - (1 - t) * (1 - t);

// effective stats of a gun, forged or not
function stats(id, forged) {
  const d = WEAPONS[id];
  if (!forged) return { ...d, id };
  return { ...d, id, name: FORGE.prefix + d.name, dmg: d.dmg * FORGE.dmg, blastDmg: d.blastDmg ? d.blastDmg * FORGE.dmg : 0, mag: Math.ceil(d.mag * FORGE.mag), res: Math.ceil(d.res * FORGE.res), rpm: d.rpm * 1.08, chain: d.chain ? d.chain + 3 : 0 };
}

function iconTex(text, color) {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  g.strokeStyle = color; g.lineWidth = 8; g.shadowColor = color; g.shadowBlur = 16;
  g.beginPath(); g.arc(64, 64, 50, 0, TAU); g.stroke();
  g.fillStyle = '#fff'; g.font = `bold ${text.length > 3 ? 26 : 40}px Arial`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, 64, 66);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
const POW_ICON = { ammo: 'AMMO', dbl: '2X', insta: '1HIT', nuke: 'BURN', wood: 'WALL' };

export class Game {
  constructor(app) {
    this.app = app; this.gfx = app.gfx; this.input = app.input; this.hud = app.hud;
    this.scene = this.gfx.scene; this.camera = this.gfx.camera; this.vScene = this.gfx.vScene;
    this.frame = 0; this.active = false; this.paused = false;
    this.powTex = {};
  }
  get settings() { return this.app.settings; }

  // ================= setup =================
  start(mapId, loadout) {
    const gfx = this.gfx, q = gfx.q, qn = gfx.qName, M = this.M = MAPS[mapId];
    this.loadout = loadout;
    this.clearScene();
    // ---- world ----
    const W = this.W = new World(mapId);
    M.build(W);
    // light budget: drop minor lights on lower settings
    const drop = qn === 'low' ? 2 : qn === 'medium' ? 1 : 0;
    for (const L of [...W.lights]) {
      if ((L.userData.prio || 0) < drop) { W.root.remove(L); if (L.target) W.root.remove(L.target); W.lights.splice(W.lights.indexOf(L), 1); }
    }
    W.flicker = W.flicker.filter(f => W.lights.includes(f.l));
    const shadowed = W.lights.filter(L => L.isSpotLight && L.userData.shadow).sort((a, b) => (b.userData.prio || 0) - (a.userData.prio || 0));
    shadowed.slice(0, q.spotShadows).forEach(L => { L.castShadow = true; L.shadow.mapSize.set(512, 512); L.shadow.bias = -0.0004; L.shadow.normalBias = 0.02; L.shadow.camera.near = 0.3; });
    W.finalize(qn);
    this.scene.add(W.root);
    for (const w of W.windows) W.setBoards(w);
    // ---- sky, fog, lights ----
    this.sky = makeSky(M.sky); this.scene.add(this.sky);
    this.skyBase = { top: this.sky.userData.u.top.value.clone(), mid: this.sky.userData.u.mid.value.clone(), hor: this.sky.userData.u.hor.value.clone() };
    if (this.env) this.env.dispose();
    this.env = makeEnv(gfx.renderer, M.sky); this.scene.environment = this.env;
    this.scene.fog = new THREE.FogExp2(M.fog[0], M.fog[1]); this.fogBase = new THREE.Color(M.fog[0]);
    this.hemi = new THREE.HemisphereLight(M.hemi[0], M.hemi[1], M.hemi[2] + (drop ? 0.12 * drop : 0)); this.scene.add(this.hemi);
    this.hemiBase = this.hemi.intensity;
    const moon = this.moon = new THREE.DirectionalLight(M.moon[0], M.moon[1]);
    this.moonDir = new THREE.Vector3(...M.sky.moon).normalize(); this.moonBase = M.moon[1]; this.moonCol = new THREE.Color(M.moon[0]);
    moon.castShadow = true; moon.shadow.mapSize.set(q.shadow, q.shadow);
    const sc = moon.shadow.camera; sc.left = sc.bottom = -28; sc.right = sc.top = 28; sc.near = 1; sc.far = 140; moon.shadow.bias = -0.0005; moon.shadow.normalBias = 0.03;
    this.scene.add(moon, moon.target);
    // flashlight on the camera
    this.scene.add(this.camera);
    const fl = this.flash = new THREE.SpotLight(0xfff1dc, 0, 32, 0.46, 0.55, 2);
    fl.position.set(0.22, -0.18, 0); fl.target.position.set(0.05, -0.1, -10); this.camera.add(fl, fl.target);
    if (q.flashShadow) { fl.castShadow = true; fl.shadow.mapSize.set(512, 512); fl.shadow.bias = -0.0006; fl.shadow.camera.near = 0.3; }
    this.flashOn = this.settings.flashlight !== false;
    this.muzzleL = new THREE.PointLight(0xffb060, 0, 10, 2); this.scene.add(this.muzzleL);
    gfx.exposure = M.exposure || 1;
    // ---- effects ----
    this.fx = new FX(this.scene, this.vScene, q);
    this.corpseTime = q.maxZ > 22 ? 14 : 9;
    if (M.rain) this.makeRain(Math.round(2400 * q.particles));
    this.vmRoot = new THREE.Group(); this.vScene.add(this.vmRoot);
    const vl = new THREE.HemisphereLight(0x8a9ab4, 0x2a2018, 1.1); this.vScene.add(vl);
    this.vKey = new THREE.DirectionalLight(0xfff0dd, 2.2); this.vKey.position.set(0.6, 1, 0.8); this.vScene.add(this.vKey);
    const rim = new THREE.DirectionalLight(0x9fb4d6, 1.2); rim.position.set(-1, 0.6, -1); this.vScene.add(rim);
    this.vMuz = new THREE.PointLight(0xffa050, 0, 2, 2); this.vMuz.position.set(0.1, 0, -0.5); this.vScene.add(this.vMuz);
    this.vScene.environment = roomEnv(gfx.renderer); this.vScene.environmentIntensity = 0.35;
    // ---- state ----
    const S = this.S = { state: 'play', instaT: 0, dblT: 0, bloodMoon: false, bmK: 0, shake: 0, groanCd: 0, hurt: 0, flash: 0, light: 0, thunderT: rand(6, 16), round: 0, breakT: 4, points: 500 + (loadout.startBonus || 0), time: 0, slow: 1 };
    this.R = { n: 0, total: 0, toSpawn: 0, killed: 0, spawnT: 0, drops: 0, rebuildPts: 0 };
    this.ms = { kills: 0, heads: 0, melee: 0, dismember: 0, downs: 0, earned: 0, spent: 0, doors: 0, perks: 0, crates: 0, forged: 0, shots: 0, hits: 0, xp: 0, wk: {}, boards: 0, powerups: 0, grenadeKills: 0 };
    this.xpParts = {};
    this.zombies = []; this.projectiles = []; this.powerups = [];
    const P = this.P = { pos: W.spawn.clone(), vel: new THREE.Vector3(), yaw: W.spawnYaw, pitch: 0, onGround: true, crouchK: 0, hp: 100, maxHp: 100, alive: true, regenT: 0,
      bobT: 0, bobK: 0, stepD: 0, sprintK: 0, adsK: 0, eyeY: 1.65, recP: 0, recY: 0, swayX: 0, swayY: 0, kick: 0, kickR: 0, invT: 0, fallV: 0, wind: false };
    this.perks = [];
    this.nades = 2; this.guns = []; this.ci = 0;
    this.wpn = { fireT: 0, reloadT: 0, reloadTotal: 0, reloading: false, shellT: 0, pumpT: 0, boltT: 0, swapT: 0, swapTo: -1, meleeT: 0, meleeHit: false, throwT: 0, spread: 0, wantShot: 0, flashT: 0, rlMarks: {} };
    this.give(loadout.weapon || 'vigil', false, true);
    this.useT = 0; this.rebuildT = 0; this.near = null;
    this.forgeS = { phase: 'idle', t: 0, item: null };
    this.setupCrate();
    this.active = true; this.paused = false; this.over = false; this.overT = 0;
    this.input.enabled = true; this.input.clearEdges(); this.input.resetTouch && this.input.resetTouch();
    // HUD and sound
    const H = this.hud; H.reset(); H.show(true); H.points(S.points); H.setRound(0); H.setNades(this.nades); H.setPerks([]); this.refreshAmmo();
    H.mapIntro(M.name, (W.areas[Object.keys(W.areas)[0]] || {}).name || '');
    stopMusic(); if (M.amb) ambience(M.amb); else stopAmbience();
    music('game');
  }
  clearScene() {
    const s = this.scene;
    if (this.W) this.W.root.traverse(o => { if (o.geometry) o.geometry.dispose(); });
    if (this.zombies) for (const z of this.zombies) z.dispose();
    while (s.children.length) s.remove(s.children[0]);
    while (this.camera.children.length) this.camera.remove(this.camera.children[0]);
    while (this.vScene.children.length) this.vScene.remove(this.vScene.children[0]);
    s.fog = null; s.environment = null; this.vScene.environment = null;
    this.rain = null; this.crate = null;
  }
  end() {
    this.active = false; this.input.enabled = false; this.input.unlock(); this.hud.show(false);
    stopAmbience(); stopMusic();
  }

  // ================= weapons inventory =================
  cur() { return this.guns[this.ci] || null; }
  owns(id) { return this.guns.findIndex(g => g.id === id); }
  makeGun(id, forged) {
    const d = stats(id, forged), camo = (this.loadout.camos || {})[id] || 'none';
    const vm = viewModel(WEAPONS[id], camo, forged, OUTFITS[this.loadout.outfit] || OUTFITS.survivor);
    vm.g.visible = false; this.vmRoot.add(vm.g);
    return { id, d, forged, mag: d.mag, res: d.res, vm, camo };
  }
  give(id, forged, silent) {
    const g = this.makeGun(id, forged);
    const have = this.owns(id);
    if (have >= 0) { this.dropGun(have); this.guns.splice(have, 0, g); this.switchTo(have, true); }
    else if (this.guns.length < 2) { this.guns.push(g); this.switchTo(this.guns.length - 1, silent); }
    else { this.dropGun(this.ci); this.guns[this.ci] = g; this.switchTo(this.ci, true); }
    this.refreshAmmo();
  }
  dropGun(i) { const g = this.guns[i]; if (!g) return; this.vmRoot.remove(g.vm.g); this.guns.splice(i, 1); }
  switchTo(i, instant) {
    const w = this.wpn;
    this.cancelReload();
    if (instant || !this.cur()) { this.ci = i; w.swapT = 0.22; w.swapTo = -1; this.showVM(); }
    else { w.swapTo = i; w.swapT = 0.45; }
    this.refreshAmmo();
  }
  showVM() { this.guns.forEach((g, i) => g.vm.g.visible = i === this.ci); }
  cancelReload() { const w = this.wpn; w.reloading = false; w.reloadT = 0; w.shellT = 0; const g = this.cur(); if (g && g.vm.mag && g.vm.magHome) { g.vm.mag.position.copy(g.vm.magHome); g.vm.mag.visible = true; } }
  refreshAmmo() {
    const g = this.cur();
    if (!g) this.hud.setAmmo(this.forgeS.phase !== 'idle' ? 'At the Forge' : 'Hands', '-', '-', 1, false);
    else this.hud.setAmmo(g.d.name, g.mag, g.res, g.d.mag, g.forged);
  }

  // ================= main update =================
  update(dt) {
    if (!this.active) return;
    this.frame++;
    const S = this.S;
    dt = Math.min(dt, 0.05) * S.slow;
    S.time += dt;
    const I = this.input; I.frame();
    if (!this.paused) {
      if (S.state === 'play') { this.updatePlayer(dt); this.updateWeapon(dt); this.updateInteract(dt); }
      else this.updateDown(dt);
      this.updateRounds(dt);
      this.updateZombies(dt);
      this.updateProjectiles(dt);
      this.updatePowerups(dt);
      this.updateCrate(dt); this.updateForge(dt);
      this.updateWorld(dt);
      this.fx.update(dt, this.camera.position);
    } else I.consumeLook();
    this.updateCamera(dt);
    this.updateVM(dt);
    this.updateHUD(dt);
    I.clearEdges();
  }

  // ================= player =================
  updatePlayer(dt) {
    const I = this.input, P = this.P, W = this.W, set = this.settings, g = this.cur(), w = this.wpn;
    // look
    const lk = I.consumeLook();
    const hipF = set.fov * 0.85, adsF = g ? g.d.fov * 0.85 : hipF;
    const k = lerp(1, set.adsSens * (adsF / hipF) * 1.3, P.adsK);
    P.yaw -= lk.dx * k; P.pitch = clamp(P.pitch - lk.dy * k, -1.48, 1.48);
    P.swayX = clamp(P.swayX + lk.dx * 0.5, -0.05, 0.05); P.swayY = clamp(P.swayY + lk.dy * 0.5, -0.05, 0.05);
    // stance
    const crouch = I.crouch;
    P.crouchK = damp(P.crouchK, crouch ? 1 : 0, 12, dt);
    const aiming = I.aim && g && !w.reloading && w.swapT <= 0 && w.meleeT <= 0;
    const swift = this.perks.includes('swift');
    P.adsK = clamp(P.adsK + (aiming ? 1 : -1) * dt / ((g ? g.d.ads : 0.15) * (swift ? 0.6 : 1)), 0, 1);
    const sprinting = I.sprint && I.move.y > 0.3 && P.adsK < 0.2 && !crouch && P.onGround && !(w.reloading && !set.sprintReload);
    P.sprintK = damp(P.sprintK, sprinting ? 1 : 0, 10, dt);
    let sp = sprinting ? 7.4 : crouch ? 2.5 : 4.7;
    sp *= (g ? g.d.mv : 1) * (swift ? 1.08 : 1) * lerp(1, 0.6, P.adsK);
    // movement
    const sy = Math.sin(P.yaw), cy = Math.cos(P.yaw);
    const wx = (I.move.x * cy - I.move.y * sy) * sp, wz = (-I.move.x * sy - I.move.y * cy) * sp;
    const acc = P.onGround ? 12 : 2.5;
    P.vel.x = damp(P.vel.x, wx, acc, dt); P.vel.z = damp(P.vel.z, wz, acc, dt);
    if (I.take('jump') && P.onGround && P.crouchK < 0.5) { P.vel.y = 6.2; P.onGround = false; SFX.jump(); }
    P.vel.y -= 18 * dt;
    const prevY = P.pos.y;
    P.pos.addScaledVector(P.vel, dt);
    const height = lerp(1.8, 1.25, P.crouchK);
    W.pushOut(P.pos, 0.35, P.pos.y, P.pos.y + height, 0.45);
    const gnd = W.groundAt(P.pos.x, P.pos.z, 0.3, Math.max(P.pos.y, prevY));
    if (P.pos.y <= gnd) {
      if (!P.onGround && P.vel.y < -7) { SFX.land(); this.S.shake = Math.max(this.S.shake, 0.15); }
      if (gnd - P.pos.y > 0.05 && gnd - P.pos.y < 0.5) P.stepUp = (P.stepUp || 0) - (gnd - P.pos.y);
      P.pos.y = gnd; P.vel.y = Math.max(0, P.vel.y); P.onGround = true;
    } else if (P.pos.y > gnd + 0.05) P.onGround = false;
    const ceil = W.ceilAt(P.pos.x, P.pos.z, 0.3, P.pos.y);
    if (P.pos.y + height > ceil) { P.pos.y = Math.max(gnd, ceil - height); P.vel.y = Math.min(0, P.vel.y); }
    if (P.pos.y < -5) { P.pos.copy(W.spawn); P.vel.set(0, 0, 0); }
    P.stepUp = damp(P.stepUp || 0, 0, 14, dt);
    // bob and footsteps
    const hs = Math.hypot(P.vel.x, P.vel.z);
    P.bobK = damp(P.bobK, P.onGround ? clamp(hs / 4.7, 0, 1.6) : 0, 8, dt);
    P.bobT += dt * hs * 1.75;
    if (P.onGround) {
      P.stepD += hs * dt;
      const stride = sprinting ? 2.4 : crouch ? 1.3 : 1.9;
      if (P.stepD > stride) { P.stepD = 0; SFX.step(W.surfAt(P.pos.x, P.pos.z), crouch ? 0.4 : sprinting ? 1.3 : 0.9); }
    }
    P.eyeY = lerp(1.65, 1.12, P.crouchK);
    // health
    if (P.invT > 0) P.invT -= dt;
    P.regenT -= dt;
    if (P.regenT <= 0 && P.hp < P.maxHp) P.hp = Math.min(P.maxHp, P.hp + 60 * dt);
    if (P.hp < P.maxHp * 0.35) { this.heartT = (this.heartT || 0) - dt; if (this.heartT <= 0) { this.heartT = 0.9; SFX.heart(); } }
    // flashlight
    if (I.take('flash')) { this.flashOn = !this.flashOn; SFX.ui(); }
    if (I.held.score) this.hud.score(true, this.scoreRows()); else this.hud.score(false);
  }
  hurtPlayer(dmg, z) {
    const P = this.P;
    if (!P.alive || this.S.state !== 'play' || P.invT > 0) return;
    P.hp -= dmg; P.regenT = 3.5; this.S.hurt = Math.min(1, this.S.hurt + 0.55); this.S.shake = Math.max(this.S.shake, 0.25);
    SFX.hurt();
    if (z) { V.set(P.pos.x - z.pos.x, 0, P.pos.z - z.pos.z).normalize(); P.vel.x += V.x * 2; P.vel.z += V.z * 2; }
    if (P.hp <= 0) this.goDown();
  }
  goDown() {
    const P = this.P, S = this.S;
    P.hp = 0; this.ms.downs++;
    this.cancelReload(); P.adsK = 0;
    if (this.perks.includes('wind')) {
      S.state = 'down'; this.downT = 3.2; P.wind = true;
      this.perks = []; this.hud.setPerks([]); P.maxHp = 100;
      this.hud.down(true, 'Second Wind... get up!');
    } else {
      S.state = 'dead'; P.alive = false; this.overT = 0; S.slow = 0.35;
      this.hud.down(true, 'You are dead');
      stopMusic(); SFX.roundEnd();
    }
  }
  updateDown(dt) {
    const S = this.S, P = this.P;
    this.input.consumeLook();
    if (S.state === 'down') {
      this.downT -= dt;
      if (this.downT <= 0) {
        S.state = 'play'; P.hp = P.maxHp; P.invT = 3; this.hud.down(false); SFX.perk();
        for (const z of this.zombies) if (!z.dead && z.pos.distanceTo(P.pos) < 5) { z.flinch = 1; z.rageT = 0; V.set(z.pos.x - P.pos.x, 0, z.pos.z - P.pos.z).normalize(); z.pos.addScaledVector(V, 1.5); }
        this.fx.puff(V.copy(P.pos).setY(0.5), 0xaac8ff, 3, 1.2, 1);
      }
    } else if (S.state === 'dead') {
      this.overT += dt / S.slow;
      if (this.overT > 3 && !this.over) { this.over = true; this.app.gameOver(this.summary()); }
    }
  }

  // ================= camera =================
  updateCamera(dt) {
    const P = this.P, S = this.S, cam = this.camera, set = this.settings, g = this.cur();
    S.shake = Math.max(0, S.shake - dt * 1.8);
    S.hurt = Math.max(0, S.hurt - dt * 0.9);
    P.recP = damp(P.recP, 0, 9, dt); P.recY = damp(P.recY, 0, 9, dt);
    const sh = S.shake * S.shake * (set.shake ?? 1);
    let eye = P.eyeY + Math.sin(P.bobT * 2) * 0.035 * P.bobK * (1 - P.adsK * 0.8) + (P.stepUp || 0);
    let roll = Math.sin(P.bobT) * 0.006 * P.bobK + P.swayX * 0.1;
    if (S.state === 'down' || S.state === 'dead') {
      this.camLow = damp(this.camLow || 0, 1, 3, dt);
      eye = lerp(eye, 0.32, this.camLow); roll = lerp(roll, S.state === 'dead' ? 1.1 : 0.4, this.camLow);
    } else this.camLow = damp(this.camLow || 0, 0, 5, dt);
    cam.position.set(P.pos.x + (Math.random() - 0.5) * sh * 0.25, P.pos.y + eye + (Math.random() - 0.5) * sh * 0.25, P.pos.z);
    cam.rotation.order = 'YXZ';
    cam.rotation.set(P.pitch + P.recP + (S.state === 'dead' ? this.camLow * 0.4 : 0), P.yaw + P.recY, roll);
    const hipF = set.fov * 0.85, adsF = g ? g.d.fov * 0.85 : hipF;
    const fov = lerp(hipF, adsF, smooth(P.adsK)) + P.sprintK * 4;
    if (Math.abs(cam.fov - fov) > 0.01) { cam.fov = fov; cam.updateProjectionMatrix(); }
    cam.updateMatrixWorld();
    // sky follows, moon shadow follows
    this.sky.position.copy(cam.position);
    this.moon.position.copy(P.pos).addScaledVector(this.moonDir, 60); this.moon.target.position.copy(P.pos);
    this.flash.intensity = this.flashOn && S.state !== 'dead' ? 34 : 0;
  }

  // ================= weapon =================
  updateWeapon(dt) {
    const I = this.input, P = this.P, w = this.wpn, g = this.cur();
    w.fireT -= dt; w.flashT -= dt; w.spread = Math.max(0, w.spread - dt * 0.12);
    if (w.wantShot > 0) w.wantShot -= dt;
    if (I.take('fire')) w.wantShot = 0.18;
    // swap
    if (w.swapT > 0) {
      const before = w.swapT; w.swapT -= dt;
      if (w.swapTo >= 0 && before > 0.22 && w.swapT <= 0.22) { this.ci = w.swapTo; w.swapTo = -1; this.showVM(); this.refreshAmmo(); SFX.mag(); }
    }
    if (this.guns.length > 1 && w.swapT <= 0 && w.meleeT <= 0) {
      if (I.take('swap')) this.switchTo((this.ci + 1) % this.guns.length);
      else if (I.take('slot1') && this.ci !== 0) this.switchTo(0);
      else if (I.take('slot2') && this.ci !== 1) this.switchTo(1);
    }
    // melee
    if (w.meleeT > 0) {
      w.meleeT -= dt;
      if (!w.meleeHit && w.meleeT < 0.38) { w.meleeHit = true; this.meleeHit(); }
    } else if (I.take('melee') && w.swapT <= 0) { this.cancelReload(); w.meleeT = 0.55; w.meleeHit = false; SFX.knife(); P.adsK = 0; }
    // grenade
    if (w.throwT > 0) { w.throwT -= dt; if (w.throwT <= 0.25 && !w.thrown) { w.thrown = true; this.throwGrenade(); } }
    else if (I.take('grenade') && this.nades > 0 && w.meleeT <= 0) { this.cancelReload(); w.throwT = 0.5; w.thrown = false; }
    if (!g) return;
    // pump / bolt cycling
    if (w.pumpT > 0) { const b = w.pumpT; w.pumpT -= dt; if (b > 0.22 && w.pumpT <= 0.22) { SFX.bolt(); this.fx.casing(g.vm.ejectObj.getWorldPosition(V), true); } }
    if (w.boltT > 0) { const b = w.boltT; w.boltT -= dt; if (b > 0.35 && w.boltT <= 0.35) { SFX.bolt(); this.fx.casing(g.vm.ejectObj.getWorldPosition(V), false); } }
    // reload
    const quick = this.perks.includes('quick') ? 0.55 : 1;
    if (w.reloading) {
      if (g.d.shellReload) {
        w.shellT -= dt;
        if (w.shellT <= 0) {
          if (g.mag < g.d.mag && g.res > 0) { g.mag++; g.res--; SFX.shell(); this.refreshAmmo(); w.shellT = 0.52 * quick; }
          if (g.mag >= g.d.mag || g.res <= 0 || (w.wantShot > 0 && g.mag > 0)) { w.reloading = false; w.pumpT = 0.45; this.refreshAmmo(); }
        }
      } else {
        const before = w.reloadT; w.reloadT -= dt;
        const r0 = 1 - before / w.reloadTotal, r1 = 1 - w.reloadT / w.reloadTotal;
        if (r0 < 0.15 && r1 >= 0.15) SFX.mag();
        if (r0 < 0.68 && r1 >= 0.68) SFX.mag(0.02);
        if (r0 < 0.85 && r1 >= 0.85 && (g.d.cls !== 'pistol' || g.mag === 0)) SFX.bolt();
        if (w.reloadT <= 0) { const n = Math.min(g.d.mag - g.mag, g.res); g.mag += n; g.res -= n; w.reloading = false; this.refreshAmmo(); }
      }
    } else if ((I.take('reload') || (g.mag === 0 && w.fireT <= 0 && g.res > 0 && w.pumpT <= 0 && w.boltT <= 0)) && g.mag < g.d.mag && g.res > 0 && w.swapT <= 0 && w.meleeT <= 0 && w.throwT <= 0) {
      w.reloading = true;
      if (g.d.shellReload) w.shellT = 0.35 * quick; else { w.reloadTotal = w.reloadT = g.d.rl * quick; }
      if (g.d.model === 'revolver') for (let i = 0; i < 3; i++) setTimeout(() => this.active && this.fx.casing(g.vm.ejectObj.getWorldPosition(V2), false), 200 + i * 40);
    }
    // fire
    const busy = w.swapT > 0 || w.meleeT > 0 || w.throwT > 0 || w.pumpT > 0 || w.boltT > 0 || P.sprintK > 0.5;
    const wants = g.d.auto ? I.fire : (w.wantShot > 0 || (I.touch && I.fire));
    if (wants && !busy && w.fireT <= 0) {
      if (w.reloading && g.d.shellReload && g.mag > 0) { w.reloading = false; }
      if (!w.reloading) {
        if (g.mag > 0) { this.shoot(g); w.wantShot = 0; }
        else if (w.wantShot > 0 || I.fire) { SFX.dry(); w.fireT = 0.25; w.wantShot = 0; }
      }
    }
  }
  shoot(g) {
    const P = this.P, w = this.wpn, d = g.d, cam = this.camera;
    g.mag--; this.ms.shots++; w.fireT = 60 / d.rpm;
    this.refreshAmmo();
    // aim basis
    this.basis();
    const moving = Math.hypot(P.vel.x, P.vel.z) > 1 ? 1.5 : 1;
    let spread = lerp(d.sp, d.asp, P.adsK) * moving * lerp(1, 0.75, P.crouchK) * (P.onGround ? 1 : 2.2) + w.spread * (1 - P.adsK * 0.6);
    if (d.scope && P.adsK > 0.9) spread = d.asp;
    w.spread = Math.min(0.08, w.spread + d.rc * 0.35);
    const o = cam.position;
    const muzzle = this.muzzleWorld(V4);
    if (d.blast) this.launch(g, muzzle);
    else if (d.chain) this.arcShot(g, o, muzzle);
    else for (let i = 0; i < d.pel; i++) this.pellet(g, o, this.spreadDir(spread, V3), muzzle, i);
    // recoil
    const kick = d.rc * (P.adsK > 0.5 ? 0.65 : 1) * rand(0.85, 1.15) * (P.crouchK > 0.5 ? 0.8 : 1);
    P.pitch += kick * 0.35; P.recP += kick * 0.65; P.recY += (Math.random() - 0.4) * kick * 0.5;
    P.kick = Math.min(1, P.kick + 0.5 + d.rc * 6); P.kickR = Math.min(1.5, P.kickR + d.rc * 10);
    this.S.shake = Math.max(this.S.shake, d.rc * 2.5 * (d.cls === 'shotgun' || d.cls === 'sniper' ? 1.3 : 0.6));
    // flash, light, smoke, sound, casings
    const vm = g.vm;
    vm.flash.visible = true; vm.flash.material.rotation = Math.random() * TAU; vm.flash.scale.setScalar(rand(0.14, 0.24) * (d.cls === 'shotgun' ? 1.4 : 1));
    vm.flashSide.visible = Math.random() < 0.6; w.flashT = 0.045;
    this.muzzleL.position.copy(muzzle); this.muzzleL.intensity = 30; this.vMuz.intensity = 6;
    if (Math.random() < 0.5) this.fx.muzzleSmoke(muzzle);
    SFX.gun(d.snd, g.forged);
    if (d.model === 'pump') w.pumpT = 0.55;
    else if (d.bolt) w.boltT = 0.75;
    else if (!['revolver', 'launcher', 'arc', 'autoshotgun'].includes(d.model)) { this.fx.casing(vm.ejectObj.getWorldPosition(V), false); if (Math.random() < 0.35) SFX.casing(); }
    else if (d.model === 'autoshotgun') this.fx.casing(vm.ejectObj.getWorldPosition(V), true);
  }
  basis() {
    const P = this.P, y = P.yaw + P.recY, p = P.pitch + P.recP;
    FWD.set(-Math.sin(y) * Math.cos(p), Math.sin(p), -Math.cos(y) * Math.cos(p));
    RIGHT.set(Math.cos(y), 0, -Math.sin(y)); UP.crossVectors(RIGHT, FWD);
  }
  spreadDir(s, out) {
    const a = Math.random() * TAU, r = Math.sqrt(Math.random()) * s;
    return out.copy(FWD).addScaledVector(RIGHT, Math.cos(a) * r).addScaledVector(UP, Math.sin(a) * r).normalize();
  }
  muzzleWorld(out) {
    const g = this.cur(); if (!g) return out.copy(this.camera.position);
    this.vmRoot.updateMatrixWorld(true);
    g.vm.muzzleObj.getWorldPosition(out);
    return this.camera.localToWorld(out);
  }
  pellet(g, o, d, muzzle, i) {
    const W = this.W, def = g.d;
    const wh = W.raycast(o, d, def.rng);
    const far = wh ? wh.t : def.rng;
    const hits = [];
    for (const z of this.zombies) { if (z.dead) continue; const h = z.raycast(o, d, far); if (h) hits.push(h); }
    hits.sort((a, b) => a.t - b.t);
    const maxHits = 1 + (def.pierce || 0);
    let mult = 1, endT = far, hitAny = false;
    for (let k = 0; k < Math.min(maxHits, hits.length); k++) {
      const h = hits[k];
      const p = V.copy(o).addScaledVector(d, h.t);
      let dmg = def.dmg * mult;
      if (def.falloff) dmg *= clamp(1 - (h.t - 5) / (def.rng * 0.9), 0.25, 1);
      this.hitZombie(h.z, h.part, dmg, p, d, { weapon: g.id });
      mult *= 0.75; hitAny = true;
      if (k === maxHits - 1) endT = h.t;
    }
    if (hitAny) this.ms.hits += 1 / def.pel;
    if (hits.length < maxHits && wh) {
      const p = V.copy(o).addScaledVector(d, wh.t);
      this.fx.decal(p, wh.n, 'hole', def.cls === 'shotgun' ? 0.07 : 0.1);
      const s = wh.c && wh.c.surf;
      if (s === 'metal') this.fx.sparks(p, 6, wh.n); else if (s === 'wood') this.fx.splinters(p, 5); else this.fx.dust(p, wh.n, wh.c ? 0x8a8478 : 0x5a5248, 4);
      if (i === 0) this.fx.sparks(p, 2, wh.n);
    }
    if (i === 0 && (def.cls !== 'pistol' || Math.random() < 0.4)) this.fx.tracer(muzzle, V2.copy(o).addScaledVector(d, Math.min(endT, 80)), g.forged ? 0xffa0ff : null);
  }
  hitZombie(z, part, dmg, p, dir, o = {}) {
    const dead = this.perks.includes('dead');
    const mult = part === 'head' ? (WEAPONS[o.weapon] ? WEAPONS[o.weapon].hs : 2) * (dead ? 1.6 : 1) : part === 'torso' ? 1 : 0.75;
    const total = dmg * mult;
    const r = z.damage(total, { part, dir: dir.clone(), ...o, head: part === 'head' });
    if (!r) return null;
    const set = this.settings;
    this.fx.blood(p, dir, part === 'head' ? 18 : 10, part === 'head' ? 1.4 : 1);
    // blood on the wall or floor behind
    if (Math.random() < 0.45) {
      const bh = this.W.raycast(p, dir, 3.5);
      if (bh) this.fx.decal(V2.copy(p).addScaledVector(dir, bh.t), bh.n, 'blood', rand(0.35, 0.8));
    }
    if (set.hitmarkers !== false) this.hud.hit(r === 'kill' ? 'kill' : part === 'head' ? 'head' : '');
    if (part === 'head') SFX.head(); else SFX.hit();
    SFX.flesh();
    if (set.damageNumbers) { V2.copy(p).project(this.camera); if (V2.z < 1) this.hud.dmgNum((V2.x + 1) / 2 * innerWidth + rand(-14, 14), (1 - V2.y) / 2 * innerHeight + rand(-10, 6), Math.min(total, 99999), part === 'head'); }
    if (r === 'hit') this.addPts(PTS.hit);
    return r;
  }
  meleeHit() {
    const P = this.P; this.basis();
    let best = null, bd = 2.3;
    for (const z of this.zombies) {
      if (z.dead) continue;
      V.set(z.pos.x - P.pos.x, 0, z.pos.z - P.pos.z); const d = V.length();
      if (d > bd || Math.abs(z.pos.y - P.pos.y) > 1.5) continue;
      V.normalize(); if (V.x * FWD.x + V.z * FWD.z < 0.55) continue;
      best = z; bd = d;
    }
    if (!best) return;
    V.set(best.pos.x, best.pos.y + (best.crawl ? 0.3 : 1.3) * best.scale, best.pos.z);
    const r = best.damage(150, { part: 'torso', dir: FWD.clone(), melee: true, weapon: 'melee' });
    this.fx.blood(V, FWD, 16, 1.2); SFX.flesh(); SFX.gore(); this.S.shake = 0.3;
    this.hud.hit(r === 'kill' ? 'kill' : '');
    if (r === 'hit') { this.addPts(PTS.hit); best.flinch = 1; }
  }
  throwGrenade() {
    this.nades--; this.hud.setNades(this.nades); this.basis();
    const m = grenadeMesh(); const p = this.camera.position.clone().addScaledVector(FWD, 0.5).addScaledVector(RIGHT, 0.15);
    m.position.copy(p); this.scene.add(m);
    const vel = FWD.clone().multiplyScalar(15).add(new THREE.Vector3(0, 3.5, 0)).addScaledVector(this.P.vel, 0.5);
    this.projectiles.push({ kind: 'nade', m, pos: p, vel, fuse: 2.2, spin: new THREE.Vector3(rand(-9, 9), rand(-9, 9), rand(-9, 9)) });
    SFX.jump();
  }
  launch(g, muzzle) {
    this.basis();
    const grp = new THREE.Group();
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 8), plain({ color: 0x402010, emissive: 0xff6a20, ei: 3 }));
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: SPR.glow || null, color: 0xff7a30, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    glow.scale.setScalar(0.9); grp.add(ball, glow); grp.position.copy(muzzle); this.scene.add(grp);
    this.projectiles.push({ kind: 'ember', m: grp, pos: grp.position, vel: FWD.clone().multiplyScalar(42).addScaledVector(UP, 1.5), fuse: 4, dmg: g.d.dmg, blast: g.d.blast, blastDmg: g.d.blastDmg, weapon: g.id });
  }
  arcShot(g, o, muzzle) {
    const d = FWD, def = g.d, W = this.W;
    const wh = W.raycast(o, d, def.rng); const far = wh ? wh.t : def.rng;
    let first = null;
    for (const z of this.zombies) { if (z.dead) continue; const h = z.raycast(o, d, far); if (h && (!first || h.t < first.t)) first = h; }
    SFX.zap(); this.S.flash = Math.max(this.S.flash, 0.12);
    if (!first) { const end = V.copy(o).addScaledVector(d, Math.min(far, 40)); this.fx.lightning(muzzle, end.clone()); if (wh) this.fx.sparks(end, 12, wh.n); return; }
    let from = muzzle.clone(), cur = first.z, dmg = def.dmg; const hit = new Set();
    for (let i = 0; i <= def.chain && cur; i++) {
      hit.add(cur);
      const to = new THREE.Vector3(cur.pos.x, cur.pos.y + 1.1 * cur.scale, cur.pos.z);
      this.fx.lightning(from, to.clone(), g.forged ? 0xff9aff : 0xa8dcff, i === 0);
      this.fx.sparks(to, 10, [0, 1, 0]);
      V2.copy(to).sub(from).normalize();
      this.hitZombie(cur, 'torso', dmg, to, V2, { weapon: g.id, gore: true, burn: true });
      this.ms.hits += 1 / (def.chain + 1);
      dmg *= 0.85; from = to;
      let nx = null, nd = 7;
      for (const z of this.zombies) { if (z.dead || hit.has(z)) continue; const dd = z.pos.distanceTo(cur.pos); if (dd < nd) { nd = dd; nx = z; } }
      cur = nx;
    }
  }
  explode(p, r, dmg, o = {}) {
    this.fx.explosion(p, r, o.col);
    SFX.boom(r > 3.5 ? 1 : 0.6);
    const P = this.P; const dp = V.copy(P.pos).setY(P.pos.y + 1).distanceTo(p);
    this.S.shake = Math.max(this.S.shake, clamp(1.2 - dp / (r * 3), 0, 1));
    this.fx.decal(V2.set(p.x, 0.02, p.z), [0, 1, 0], 'hole', r * 0.7);
    for (const z of this.zombies) {
      if (z.dead) continue;
      const d = V2.set(z.pos.x, z.pos.y + 0.9, z.pos.z).distanceTo(p);
      if (d > r) continue;
      const dir = V3.set(z.pos.x - p.x, 0.6, z.pos.z - p.z).normalize().clone();
      const res = z.damage(dmg * (1 - d / r * 0.55), { part: 'torso', explosive: true, dir, weapon: o.weapon, grenade: o.grenade });
      if (o.burn && !z.dead) { z.burn = 3; z.burnDmg = 120 + this.R.n * 30; }
      if (res === 'hit') this.addPts(PTS.hit);
    }
    if (o.self && dp < r && this.S.state === 'play') this.hurtPlayer(Math.round(o.self * (1 - dp / r)), null);
  }
  updateProjectiles(dt) {
    const W = this.W;
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const pr = this.projectiles[i];
      pr.fuse -= dt;
      const step = V.copy(pr.vel).multiplyScalar(dt), len = step.length();
      let boom = pr.fuse <= 0;
      if (len > 1e-5) {
        const dir = V2.copy(step).normalize();
        const h = W.raycast(pr.pos, dir, len + 0.05);
        if (h) {
          if (pr.kind === 'ember') boom = true;
          else { pr.pos.addScaledVector(dir, Math.max(0, h.t - 0.05)); const n = V3.set(...h.n); pr.vel.reflect(n).multiplyScalar(0.42); if (Math.abs(pr.vel.y) > 1) SFX.casing(); }
        } else pr.pos.add(step);
        if (pr.kind === 'ember') {
          for (const z of this.zombies) if (!z.dead && V3.set(z.pos.x, z.pos.y + 1, z.pos.z).distanceTo(pr.pos) < 0.7 * z.scale) { boom = true; z.damage(pr.dmg, { part: 'torso', dir: dir.clone(), weapon: pr.weapon }); break; }
          if (Math.random() < 0.6) this.fx.embers(pr.pos, 1);
        }
      }
      pr.vel.y -= (pr.kind === 'ember' ? 5 : 14) * dt;
      if (pr.spin) { pr.m.rotation.x += pr.spin.x * dt; pr.m.rotation.y += pr.spin.y * dt; pr.m.rotation.z += pr.spin.z * dt; }
      pr.m.position.copy(pr.pos);
      if (pr.pos.y < 0.05 && pr.kind === 'nade') { pr.pos.y = 0.05; if (pr.vel.y < 0) pr.vel.y *= -0.35; pr.vel.x *= 0.8; pr.vel.z *= 0.8; }
      if (boom || pr.pos.y < -2) {
        this.scene.remove(pr.m);
        if (pr.kind === 'nade') this.explode(pr.pos, 5, Math.min(2500, 300 + 100 * this.R.n), { weapon: 'grenade', grenade: true, self: 45 });
        else this.explode(pr.pos, pr.blast, pr.blastDmg, { weapon: pr.weapon, burn: true, self: 35, col: 0xff7020 });
        this.projectiles.splice(i, 1);
      }
    }
  }

  // ================= viewmodel animation =================
  updateVM(dt) {
    const g = this.cur(), P = this.P, w = this.wpn, root = this.vmRoot;
    if (!root) return;
    if (w.flashT <= 0 && g) { g.vm.flash.visible = false; g.vm.flashSide.visible = false; }
    this.muzzleL.intensity = Math.max(0, this.muzzleL.intensity - dt * 600); this.vMuz.intensity = Math.max(0, this.vMuz.intensity - dt * 120);
    const scoped = g && g.d.scope && P.adsK > 0.92 && !w.reloading;
    this.hud.scope(scoped);
    if (!g || this.S.state !== 'play') { root.visible = false; return; }
    root.visible = !scoped;
    const vm = g.vm, pistol = g.d.cls === 'pistol';
    const a = smooth(P.adsK);
    const hx = pistol ? 0.13 : 0.15, hy = pistol ? -0.15 : -0.16, hz = pistol ? -0.33 : -0.36;
    let x = lerp(hx, 0, a), y = lerp(hy, -vm.sy, a), z = lerp(hz, pistol ? -0.42 : -0.31, a);
    let rx = 0, ry = 0, rz = 0;
    // sway and bob
    P.swayX = damp(P.swayX, 0, 6, dt); P.swayY = damp(P.swayY, 0, 6, dt);
    const sk = 1 - a * 0.85;
    x += P.swayX * 0.6 * sk + Math.sin(P.bobT) * 0.011 * P.bobK * sk;
    y += -P.swayY * 0.5 * sk - Math.abs(Math.cos(P.bobT)) * 0.009 * P.bobK * sk + Math.sin(this.S.time * 1.6) * 0.0025 * sk;
    ry += P.swayX * 1.2 * sk; rx += P.swayY * 0.8 * sk;
    // sprint
    const s = P.sprintK;
    x -= s * 0.05; y -= s * 0.05; z += s * 0.04; ry += s * 0.6; rz += s * 0.28; rx -= s * 0.12;
    // crouch tilt
    rz += P.crouchK * 0.05 * (1 - a);
    // recoil kick
    P.kick = damp(P.kick, 0, 16, dt); P.kickR = damp(P.kickR, 0, 12, dt);
    z += P.kick * 0.045 * (a > 0.5 ? 0.6 : 1); rx += P.kickR * 0.08; y += P.kick * 0.006;
    // reload
    if (vm.mag && vm.magHome) { vm.mag.position.copy(vm.magHome); vm.mag.visible = true; }
    if (vm.arms) vm.arms.L.position.set(0, 0, 0);
    if (w.reloading) {
      if (g.d.shellReload) {
        const t = (Math.sin(this.S.time * 12) + 1) * 0.5;
        rz += 0.4; rx += 0.12; y -= 0.03; x -= 0.02;
        if (vm.arms) vm.arms.L.position.set(0, -0.04 * t, 0.06 * t);
      } else {
        const r = 1 - w.reloadT / w.reloadTotal, e = Math.sin(clamp(r, 0, 1) * Math.PI);
        rz += e * (pistol ? 0.3 : 0.5); rx += e * 0.18; y -= e * 0.05; x -= e * 0.02;
        if (vm.mag && vm.magHome) {
          let off = 0;
          if (r > 0.12 && r < 0.38) off = smooth((r - 0.12) / 0.26);
          else if (r >= 0.38 && r < 0.55) off = 1;
          else if (r >= 0.55 && r < 0.75) off = 1 - smooth((r - 0.55) / 0.2);
          vm.mag.position.y = vm.magHome.y - off * 0.3; vm.mag.visible = off < 0.95;
          if (vm.arms) vm.arms.L.position.set(0, -off * 0.2, off * 0.05);
        }
        if (vm.bolt && vm.boltHome && r > 0.78 && r < 0.92) vm.bolt.position.z = vm.boltHome.z + Math.sin((r - 0.78) / 0.14 * Math.PI) * 0.05;
      }
    }
    if (vm.pump && vm.pumpHome) vm.pump.position.z = vm.pumpHome.z + (w.pumpT > 0 ? Math.sin(clamp(1 - w.pumpT / 0.55, 0, 1) * Math.PI) * 0.09 : 0);
    if (vm.bolt && vm.boltHome && w.boltT > 0) { const k = Math.sin(clamp(1 - w.boltT / 0.75, 0, 1) * Math.PI); vm.bolt.position.z = vm.boltHome.z + k * 0.08; rz += k * 0.12; }
    // swap / melee / throw
    if (w.swapT > 0) { const k = w.swapTo >= 0 ? 1 - (w.swapT - 0.22) / 0.23 : w.swapT / 0.22; const e = clamp(k, 0, 1); y -= e * 0.3; rx -= e * 0.7; }
    if (w.meleeT > 0) { const k = 1 - w.meleeT / 0.55, e = Math.sin(k * Math.PI); x -= e * 0.12; z -= e * 0.12; ry += e * 0.9; rz -= e * 0.6; }
    if (w.throwT > 0) { const k = 1 - w.throwT / 0.5, e = Math.sin(k * Math.PI); y -= e * 0.25; rx -= e * 0.5; }
    if (this.forgeS.phase === 'working' && !g) y -= 1;
    // coils glow on the arc gun
    if (vm.coils) vm.coils.rotation.z += dt * (2 + (w.fireT > 0 ? 10 : 0));
    root.position.set(x, y, z); root.rotation.set(rx, ry, rz);
    // reticle only when aimed
    if (vm.reticle) vm.reticle.visible = a > 0.6;
  }

  // ================= interaction =================
  updateInteract(dt) {
    const I = this.input, P = this.P, W = this.W, S = this.S;
    let best = null, bd = 99;
    const consider = (it, r) => { const d = Math.hypot(it.pos.x - P.pos.x, it.pos.z - P.pos.z); if (d < r && d < bd) { bd = d; best = it; } };
    for (const it of W.interact) { if (it.type === 'door' && it.door.open) continue; consider(it, it.r); }
    if (this.crate && this.crate.state !== 'moving') consider(this.crate.it, 2.2);
    if (W.forge) consider(W.forge, W.forge.r);
    // windows: rebuild from inside
    let win = null;
    for (const w of W.windows) { if (w.count >= w.max || !W.areas[w.area].open) continue; const d = Math.hypot(w.inside.x - P.pos.x, w.inside.z - P.pos.z); if (d < 1.7 && d < bd) { bd = d; win = w; best = null; } }
    const key = I.touch ? 'USE' : 'F';
    let text = '';
    const g = this.cur();
    if (win) {
      text = `Hold [${key}] to rebuild the barrier`;
      if (I.useHeld) {
        this.rebuildT += dt;
        if (this.rebuildT >= 0.5) {
          this.rebuildT = 0; win.count++; W.setBoards(win); SFX.board(); this.ms.boards++;
          if (this.R.rebuildPts < 500) { this.addPts(10); this.R.rebuildPts += 10; }
        }
      } else this.rebuildT = 0;
    } else if (best) {
      const it = best;
      if (it.type === 'wall') {
        const d = WEAPONS[it.id], have = this.owns(it.id);
        if (have >= 0) { const ag = this.guns[have], cost = ag.forged ? 2500 : Math.round(d.cost / 2); text = `[${key}] Ammo for ${ag.d.name}  $${cost}`; if (I.take('use')) this.buy(cost, () => { ag.res = ag.d.res; if (ag === this.cur()) this.refreshAmmo(); SFX.mag(); }); }
        else { text = `[${key}] Buy ${d.name}  $${d.cost}`; if (I.take('use')) this.buy(d.cost, () => { this.give(it.id, false); this.ms.bought = (this.ms.bought || 0) + 1; }); }
      } else if (it.type === 'perk') {
        const d = PERKS[it.id];
        if (this.perks.includes(it.id)) text = `${d.name}: active`;
        else { text = `[${key}] ${d.name}  $${d.cost}  (${d.desc})`; if (I.take('use')) this.buy(d.cost, () => this.addPerk(it.id)); }
      } else if (it.type === 'door') {
        const dr = it.door; text = `[${key}] Open ${dr.name}  $${dr.cost}`;
        if (I.take('use')) this.buy(dr.cost, () => this.openDoor(dr));
      } else if (it.type === 'crate') {
        const c = this.crate;
        if (c.state === 'idle') { text = `[${key}] Supply Crate: random gun  $${CRATE_COST}`; if (I.take('use')) this.buy(CRATE_COST, () => this.rollCrate()); }
        else if (c.state === 'offer') { text = `[${key}] Take ${WEAPONS[c.gunId].name}`; if (I.take('use')) { this.give(c.gunId, false); c.state = 'idle'; c.showMesh.visible = false; c.lidOpen = 0; SFX.pickup(); } }
        else text = 'The crate is choosing...';
      } else if (it.type === 'forge') {
        const f = this.forgeS;
        if (f.phase === 'idle') {
          if (!g) text = 'The Forge needs a gun';
          else if (g.forged) text = 'This gun is already forged';
          else { text = `[${key}] Forge ${g.d.name}  $${FORGE.cost}`; if (I.take('use')) this.buy(FORGE.cost, () => this.startForge()); }
        } else if (f.phase === 'working') text = 'Forging...';
        else { text = `[${key}] Take ${FORGE.prefix}${WEAPONS[f.item].name}`; if (I.take('use')) { this.give(f.item, true); f.phase = 'idle'; SFX.pickup(); } }
      }
    }
    this.near = text;
    if (!win) this.rebuildT = 0;
  }
  buy(cost, fn) {
    const S = this.S;
    if (S.points < cost) { SFX.deny(); this.hud.pop('Not enough points', 'deny'); return false; }
    S.points -= cost; this.ms.spent += cost; this.hud.points(S.points); this.hud.pop('-' + cost, 'spend');
    SFX.buy(); fn(); return true;
  }
  addPerk(id) {
    this.perks.push(id); this.hud.setPerks(this.perks); SFX.perk(); this.ms.perks++;
    if (id === 'iron') { this.P.maxHp = 250; this.P.hp = 250; }
    this.hud.msg(PERKS[id].name, PERKS[id].desc, 2.5);
    this.giveXP(XP.perk, 'Perk');
  }
  openDoor(dr) {
    const W = this.W;
    dr.open = true; dr.col.off = true; dr.t = 0;
    for (const a of dr.opens) if (W.areas[a]) W.areas[a].open = true;
    W.refreshNav(); SFX.door(); this.ms.doors++;
    this.fx.puff(dr.pos.clone().setY(0.6), 0x6a645c, 2, 2, 0.6);
    this.giveXP(XP.door, 'Area opened');
    const a = W.areas[dr.opens[0]]; if (a) this.hud.mapIntro(this.M.name, a.name);
  }
  startForge() {
    const g = this.cur(), f = this.forgeS;
    f.item = g.id; f.phase = 'working'; f.t = 4;
    this.dropGun(this.ci); this.ci = Math.max(0, Math.min(this.ci, this.guns.length - 1)); this.showVM(); this.refreshAmmo();
    SFX.forge(); this.ms.forged++; this.giveXP(XP.forge, 'Forged');
  }
  updateForge(dt) {
    const f = this.forgeS, F = this.W.forge; if (!F) return;
    if (f.phase === 'working') {
      f.t -= dt;
      if (Math.random() < dt * 30) this.fx.sparks(V.copy(F.pos).setY(1.1), 4, [0, 1, 0]);
      if (Math.random() < dt * 12) this.fx.embers(V.copy(F.pos).setY(1.4), 3);
      if (F.light) F.light.intensity = F.light.userData.base * rand(1.6, 2.6);
      if (f.t <= 0) { f.phase = 'ready'; SFX.levelup(); this.hud.pop('Your gun is ready at the Forge', 'info'); }
    }
  }

  // ================= supply crate =================
  setupCrate() {
    const W = this.W; if (!W.crateSpots.length) return;
    const g = new THREE.Group();
    const wood = mat('woodrough', { color: '#7a6040' }), metal = mat('rustpaint', { color: '#3a3a34' });
    const box = (w, h, d, m, x, y, z, parent = g) => { const me = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); me.position.set(x, y, z); me.castShadow = me.receiveShadow = true; parent.add(me); return me; };
    box(1.7, 0.7, 0.8, wood, 0, 0.35, 0);
    for (const x of [-0.7, 0, 0.7]) box(0.08, 0.72, 0.82, metal, x, 0.35, 0);
    const lid = new THREE.Group(); lid.position.set(0, 0.7, -0.4); g.add(lid);
    box(1.72, 0.1, 0.82, wood, 0, 0.05, 0.4, lid); box(0.5, 0.04, 0.3, metal, 0, 0.12, 0.4, lid);
    const beam = new THREE.Sprite(new THREE.SpriteMaterial({ map: SPR.glow || null, color: 0x8fc8ff, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false }));
    beam.scale.set(1.4, 16, 1); beam.position.y = 8; g.add(beam);
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: SPR.glow || null, color: 0x9fd0ff, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false }));
    halo.scale.setScalar(2.2); halo.position.y = 0.9; g.add(halo);
    const show = new THREE.Group(); show.visible = false; g.add(show);
    this.scene.add(g);
    const c = this.crate = { g, lid, beam, halo, showMesh: show, state: 'idle', t: 0, uses: 0, spot: 0, gunId: null, lidOpen: 0, models: {}, it: { type: 'crate', pos: new THREE.Vector3(), r: 2.2 } };
    const open = W.crateSpots.map((s, i) => [s, i]).filter(([s]) => !s.area || (W.areas[s.area] && W.areas[s.area].open));
    this.placeCrate(open.length ? pick(open)[1] : 0);
  }
  placeCrate(i) {
    const c = this.crate, s = this.W.crateSpots[i]; c.spot = i;
    c.g.position.set(s.x, 0, s.z); c.g.rotation.y = s.ry || 0;
    c.it.pos.set(s.x, 1.2, s.z);
    // keep the area around it free
    if (c.col) c.col.off = true;
    const cs = Math.abs(Math.sin(s.ry || 0)) > 0.5;
    c.col = this.W.col(s.x - (cs ? 0.4 : 0.85), s.x + (cs ? 0.4 : 0.85), s.z - (cs ? 0.85 : 0.4), s.z + (cs ? 0.85 : 0.4), 0, 0.75, 'wood');
  }
  crateModel(id) {
    const c = this.crate;
    if (!c.models[id]) { const m = worldGun(WEAPONS[id]); m.rotation.y = HP; c.models[id] = m; }
    return c.models[id];
  }
  rollCrate() {
    const c = this.crate; c.state = 'rolling'; c.t = 0; c.uses++; c.flip = 0; this.ms.crates++;
    SFX.crate(); this.giveXP(XP.crate, 'Crate');
    // pick the result now
    const pool = [];
    for (const id of WEAPON_ORDER) { if (this.owns(id) >= 0) continue; const d = WEAPONS[id]; pool.push([id, d.rare ? 0.35 : d.start ? 0.5 : d.box ? 1.4 : 1]); }
    let r = Math.random() * pool.reduce((a, b) => a + b[1], 0); c.gunId = pool[0][0];
    for (const [id, wt] of pool) { r -= wt; if (r <= 0) { c.gunId = id; break; } }
    c.laugh = c.uses > 3 && Math.random() < 0.16 && this.W.crateSpots.length > 1;
  }
  updateCrate(dt) {
    const c = this.crate; if (!c) return;
    c.beam.material.opacity = 0.25 + Math.sin(this.S.time * 2) * 0.08;
    c.lidOpen = damp(c.lidOpen, c.state === 'rolling' || c.state === 'offer' ? 1 : 0, 6, dt);
    c.lid.rotation.x = -c.lidOpen * 1.7;
    if (c.state === 'rolling') {
      c.t += dt; c.flip -= dt;
      const k = c.t / 4.2;
      if (c.flip <= 0) {
        c.flip = lerp(0.07, 0.32, k);
        const ids = WEAPON_ORDER.filter(i => i !== c.shown); const id = k > 0.97 ? c.gunId : pick(ids); c.shown = id;
        c.showMesh.clear(); c.showMesh.add(this.crateModel(id));
      }
      c.showMesh.visible = true; c.showMesh.position.y = 0.55 + easeOut(Math.min(1, k * 1.6)) * 0.8;
      c.showMesh.rotation.y += dt * 1.5;
      if (k >= 1) {
        if (c.laugh) {
          c.state = 'moving'; c.t = 0; c.showMesh.visible = false; SFX.crateLaugh();
          this.S.points += CRATE_COST; this.hud.points(this.S.points); this.hud.pop('+' + CRATE_COST + ' refunded', 'info');
          this.hud.msg('The crate moved', 'Find it somewhere else on the map', 3);
        } else {
          c.state = 'offer'; c.t = 0; c.showMesh.clear(); c.showMesh.add(this.crateModel(c.gunId)); c.showMesh.rotation.y = 0;
        }
      }
    } else if (c.state === 'offer') {
      c.t += dt; c.showMesh.position.y = 1.35 - Math.min(1, c.t / 9) * 0.7;
      if (c.t > 9) { c.state = 'idle'; c.showMesh.visible = false; }
    } else if (c.state === 'moving') {
      c.t += dt;
      c.g.position.y = c.t < 1.5 ? -smooth(c.t / 1.5) * 1.2 : -1.2 + smooth(Math.min(1, (c.t - 2) / 1.5)) * 1.2;
      if (c.t >= 1.5 && !c.moved) {
        c.moved = true;
        const open = this.W.crateSpots.map((s, i) => [s, i]).filter(([s, i]) => i !== c.spot && (!s.area || this.W.areas[s.area].open));
        const all = this.W.crateSpots.map((s, i) => i).filter(i => i !== c.spot);
        this.placeCrate(open.length ? pick(open)[1] : pick(all));
      }
      if (c.t >= 3.5) { c.state = 'idle'; c.moved = false; c.uses = 0; c.g.position.y = 0; }
    }
  }

  // ================= rounds and zombies =================
  updateRounds(dt) {
    const S = this.S, R = this.R, q = this.gfx.q;
    if (S.state === 'dead') return;
    if (S.breakT > 0) {
      S.breakT -= dt;
      if (S.breakT <= 0) this.startRound(R.n + 1);
      return;
    }
    R.spawnT -= dt;
    const alive = this.zombies.filter(z => !z.dead).length;
    if (R.toSpawn > 0 && R.spawnT <= 0 && alive < q.maxZ) {
      R.spawnT = Math.max(0.35, 2 - 0.1 * R.n) * (S.bloodMoon ? 0.7 : 1);
      this.spawnZombie(); R.toSpawn--;
    }
  }
  startRound(n) {
    const S = this.S, R = this.R;
    R.n = n; R.total = zCount(n); R.toSpawn = R.total; R.killed = 0; R.spawnT = 1.5; R.drops = 0; R.rebuildPts = 0;
    S.bloodMoon = n > 0 && n % 6 === 0;
    if (S.bloodMoon) { R.total = R.toSpawn = Math.round(R.total * 1.15); SFX.bloodmoon(); music('blood'); this.hud.msg('Blood Moon', 'They are faster and angrier tonight', 4, 'blood'); }
    else if (n > 1) music('game');
    SFX.round();
    this.hud.setRound(n, S.bloodMoon); this.hud.roundFlash();
    if (n > 1) { this.nades = Math.min(4, this.nades + 2); this.hud.setNades(this.nades); }
  }
  endRound() {
    const S = this.S, R = this.R;
    S.breakT = S.bloodMoon ? 12 : 9;
    SFX.roundEnd();
    this.giveXP(XP.round + R.n * 10, 'Round ' + R.n + ' survived');
    if (S.bloodMoon) { S.bloodMoon = false; music('game'); }
  }
  pickType(n) {
    const list = Object.entries(ZOMBIES).filter(([, d]) => d.from <= n);
    let tot = 0; for (const [t, d] of list) tot += d.weight * (t === 'walker' ? Math.max(0.35, 1 - n * 0.03) : 1);
    let r = Math.random() * tot;
    for (const [t, d] of list) { r -= d.weight * (t === 'walker' ? Math.max(0.35, 1 - n * 0.03) : 1); if (r <= 0) return t; }
    return 'walker';
  }
  spawnZombie() {
    const n = this.R.n, type = this.pickType(n), D = ZOMBIES[type];
    const hp = zHp(n) * D.hp;
    let speed = rand(D.speed[0], D.speed[1]);
    if (type === 'walker') { speed *= 1 + Math.min(n - 1, 16) * 0.035; if (n >= 8 && Math.random() < Math.min(0.5, (n - 7) * 0.06)) speed = rand(3.2, 3.9); }
    const z = new Zombie(this, type, hp, speed, this.pickSpawn());
    this.zombies.push(z);
  }
  pickSpawn() {
    const W = this.W, P = this.P;
    const c = [];
    for (const w of W.windows) {
      if (!W.areas[w.area] || !W.areas[w.area].open) continue;
      const d = Math.hypot(w.pos.x - P.pos.x, w.pos.z - P.pos.z);
      c.push([{ win: w }, 1 / (1 + d / 10) * (d < 3 ? 0.3 : 1)]);
    }
    if (W.rise) for (const r of W.rise) {
      if (!W.areas[r.area] || !W.areas[r.area].open) continue;
      const d = r.pos.distanceTo(P.pos); if (d < 5) continue;
      c.push([{ kind: 'rise', pos: r.pos }, 0.6 / (1 + d / 10)]);
    }
    if (!c.length) return { win: W.windows[0] };
    let tot = c.reduce((a, b) => a + b[1], 0), r = Math.random() * tot;
    for (const [s, wt] of c) { r -= wt; if (r <= 0) return s; }
    return c[0][0];
  }
  updateZombies(dt) {
    const S = this.S, zs = this.zombies;
    S.groanCd -= dt;
    if (S.instaT > 0) S.instaT -= dt; if (S.dblT > 0) S.dblT -= dt;
    for (const z of zs) z.update(dt);
    // keep them from stacking
    for (let i = 0; i < zs.length; i++) {
      const a = zs[i]; if (a.dead || a.state !== 'chase') continue;
      for (let j = i + 1; j < zs.length; j++) {
        const b = zs[j]; if (b.dead || b.state !== 'chase') continue;
        const dx = b.pos.x - a.pos.x, dz = b.pos.z - a.pos.z, d2 = dx * dx + dz * dz, m = a.r + b.r;
        if (d2 < m * m && d2 > 1e-6) { const d = Math.sqrt(d2), p = (m - d) * 0.5 / d; a.pos.x -= dx * p; a.pos.z -= dz * p; b.pos.x += dx * p; b.pos.z += dz * p; }
      }
    }
    for (let i = zs.length - 1; i >= 0; i--) if (zs[i].gone) { zs[i].dispose(); zs.splice(i, 1); }
  }
  breakBoard(win, z) {
    if (win.count <= 0) return;
    win.count--;
    const b = win.boards[win.count];
    const fly = b.clone(); b.visible = false;
    V.set(-win.n.x * rand(2, 4), rand(1, 3), -win.n.z * rand(2, 4));
    this.fx.body(fly, b.position, V, V2.set(rand(-6, 6), rand(-6, 6), rand(-6, 6)), 4);
    this.fx.splinters(b.position, 8);
    SFX.board(); SFX.crack(clamp(this.panOf(win.pos), -1, 1));
  }
  scream(z) {
    for (const o of this.zombies) if (o !== z && !o.dead && o.pos.distanceTo(z.pos) < 16) o.rageT = 6;
    this.S.shake = Math.max(this.S.shake, 0.2);
  }
  bloat(z) {
    const p = V4.set(z.pos.x, z.pos.y + 1, z.pos.z).clone();
    this.fx.goo(p, 60);
    this.explode(p, 3.2, 350, { col: 0x9ab040, self: 0 });
    if (this.P.pos.distanceTo(p) < 3.5 && this.S.state === 'play') this.hurtPlayer(30, null);
    SFX.gore();
  }
  stats(k) { this.ms[k] = (this.ms[k] || 0) + 1; }
  panOf(pos) {
    const c = this.camera.position; V.set(pos.x - c.x, 0, pos.z - c.z).normalize();
    return V.x * Math.cos(this.P.yaw) - V.z * Math.sin(this.P.yaw);
  }
  onZombieKilled(z, o = {}) {
    const S = this.S, R = this.R, ms = this.ms;
    ms.kills++; R.killed++;
    if (o.nuke) { /* points paid by the power-up */ }
    else {
      const head = o.part === 'head';
      const pts = o.melee ? PTS.melee : head ? PTS.head : PTS.kill;
      this.addPts(pts * (z.D.pts > 1 ? 1.5 : 1));
      if (head) ms.heads++; if (o.melee) ms.melee++;
      if (o.grenade) ms.grenadeKills++;
      const wid = o.weapon; if (wid && WEAPONS[wid]) ms.wk[wid] = (ms.wk[wid] || 0) + 1;
      this.giveXP(XP.kill + (head ? XP.head : 0) + (o.melee ? XP.melee : 0) + (z.type === 'brute' ? 20 : 0));
    }
    SFX.kill(); if (z.severed && z.severed.head) SFX.gore();
    // power-up drop
    const last = R.killed >= R.total && R.toSpawn <= 0;
    if (!o.nuke && R.drops < 4 && (Math.random() < 0.022 || (last && S.bloodMoon))) this.dropPowerup(z.pos, last && S.bloodMoon ? 'ammo' : null);
    if (last) this.endRound();
  }
  addPts(n) {
    const S = this.S; n = Math.round(n * (S.dblT > 0 ? 2 : 1));
    S.points += n; this.ms.earned += n; this.hud.points(S.points); this.hud.pop('+' + n, S.dblT > 0 ? 'dbl' : '');
  }
  giveXP(n, label) {
    this.ms.xp += n;
    if (label) { this.xpParts[label.replace(/ \d+.*$/, '')] = (this.xpParts[label.replace(/ \d+.*$/, '')] || 0) + n; this.hud.xp(n, label); }
    else this.xpParts.Kills = (this.xpParts.Kills || 0) + n;
  }

  // ================= power-ups =================
  dropPowerup(pos, force) {
    const types = Object.keys(POWERUPS).filter(t => t !== 'wood' || this.W.windows.some(w => w.count < w.max));
    const type = force || pick(types);
    this.R.drops++;
    if (!this.powTex[type]) this.powTex[type] = iconTex(POW_ICON[type], POWERUPS[type].color);
    const g = new THREE.Group();
    const icon = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.powTex[type], transparent: true, depthWrite: false }));
    icon.scale.setScalar(0.7); g.add(icon);
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: SPR.glow || null, color: POWERUPS[type].color, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false }));
    glow.scale.setScalar(2); g.add(glow);
    g.position.set(pos.x, 1, pos.z); this.scene.add(g);
    this.powerups.push({ type, g, icon, t: 0, life: 25 });
    SFX.pickup();
  }
  updatePowerups(dt) {
    const P = this.P;
    for (let i = this.powerups.length - 1; i >= 0; i--) {
      const p = this.powerups[i]; p.t += dt;
      p.g.position.y = 1 + Math.sin(p.t * 2.5) * 0.12;
      p.g.visible = p.life - p.t > 5 || Math.sin(p.t * 18) > 0;
      if (Math.hypot(p.g.position.x - P.pos.x, p.g.position.z - P.pos.z) < 1.4 && this.S.state === 'play') { this.applyPowerup(p.type); this.scene.remove(p.g); this.powerups.splice(i, 1); continue; }
      if (p.t > p.life) { this.scene.remove(p.g); this.powerups.splice(i, 1); }
    }
  }
  applyPowerup(type) {
    const S = this.S, D = POWERUPS[type]; this.ms.powerups++;
    SFX.power(); this.hud.msg(D.name, D.desc, 2.5, 'pow');
    if (type === 'ammo') { for (const g of this.guns) { g.res = g.d.res; g.mag = Math.max(g.mag, g.d.mag); } this.nades = 4; this.hud.setNades(4); this.refreshAmmo(); }
    if (type === 'dbl') S.dblT = D.time;
    if (type === 'insta') S.instaT = D.time;
    if (type === 'nuke') {
      S.flash = 1; this.S.shake = 0.6; SFX.boom(1);
      for (const z of this.zombies) if (!z.dead) { z.burn = 0; z.damage(1e9, { part: 'torso', nuke: true, noSever: true }); this.fx.embers(V.copy(z.pos).setY(1), 12); }
      this.addPts(D.pts);
    }
    if (type === 'wood') { for (const w of this.W.windows) { w.count = w.max; this.W.setBoards(w); } SFX.board(); this.addPts(D.pts); }
  }

  // ================= world: weather, lights, blood moon =================
  makeRain(n) {
    const pos = new Float32Array(n * 6);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const m = new THREE.LineBasicMaterial({ color: 0x9ab0c8, transparent: true, opacity: 0.32, depthWrite: false, fog: true });
    const L = new THREE.LineSegments(g, m); L.frustumCulled = false; this.scene.add(L);
    const c = this.W.spawn;
    for (let i = 0; i < n; i++) { const x = c.x + rand(-18, 18), y = rand(0, 16), z = c.z + rand(-18, 18); pos.set([x, y, z, x + 0.05, y + 0.55, z + 0.02], i * 6); }
    this.rain = { L, pos, n, k: 1 };
  }
  updateWorld(dt) {
    const W = this.W, S = this.S, M = this.M, P = this.P, cam = this.camera.position;
    const area = W.areaAt(P.pos.x, P.pos.z), indoor = !!(area && area.indoor);
    // rain
    if (this.rain) {
      const r = this.rain, p = r.pos;
      r.k = damp(r.k, indoor ? 0.12 : 1, 3, dt); r.L.material.opacity = 0.32 * r.k;
      for (let i = 0; i < r.n; i++) {
        const o = i * 6; const v = 20 * dt;
        p[o + 1] -= v; p[o + 4] -= v; p[o] -= dt * 1; p[o + 3] -= dt * 1;
        if (p[o + 1] < 0 || Math.abs(p[o] - cam.x) > 18 || Math.abs(p[o + 2] - cam.z) > 18) {
          const x = cam.x + rand(-18, 18), y = cam.y + rand(6, 14), z = cam.z + rand(-18, 18);
          p[o] = x; p[o + 1] = y; p[o + 2] = z; p[o + 3] = x + 0.05; p[o + 4] = y + 0.55; p[o + 5] = z + 0.02;
        }
      }
      r.L.geometry.attributes.position.needsUpdate = true;
    }
    // lightning
    if (M.lightning) {
      S.thunderT -= dt;
      if (S.thunderT <= 0) { S.thunderT = rand(10, 28) / M.lightning; S.light = 1; this.lightTwice = rand(0.1, 0.25); SFX.thunder(rand(0.3, 1.8)); }
      if (this.lightTwice > 0) { this.lightTwice -= dt; if (this.lightTwice <= 0) S.light = 0.8; }
    }
    S.light = Math.max(0, S.light - dt * 4);
    S.flash = Math.max(0, S.flash - dt * 2.5);
    // blood moon colour shift
    S.bmK = damp(S.bmK, S.bloodMoon ? 1 : 0, 0.8, dt);
    const u = this.sky.userData.u, bm = S.bmK;
    u.time.value += dt; u.flash.value = S.light;
    u.top.value.copy(this.skyBase.top).lerp(C.setRGB(0.06, 0.0, 0.0), bm * 0.8);
    u.mid.value.copy(this.skyBase.mid).lerp(C.setRGB(0.2, 0.02, 0.01), bm * 0.8);
    u.hor.value.copy(this.skyBase.hor).lerp(C.setRGB(0.45, 0.06, 0.03), bm * 0.8);
    this.scene.fog.color.copy(this.fogBase).lerp(C.setRGB(0.16, 0.03, 0.02), bm * 0.7);
    this.moon.color.copy(this.moonCol).lerp(C.setRGB(1, 0.3, 0.2), bm);
    this.moon.intensity = this.moonBase * (1 + bm * 0.3) + S.light * 5 * (indoor ? 0.3 : 1);
    this.hemi.intensity = this.hemiBase + S.light * 1.2;
    // flickering lights
    for (const f of W.flicker) {
      f.t -= dt; const L = f.l;
      let k = L.intensity / Math.max(1e-4, f.base);
      if (f.mode === 'fire') k = 0.8 + Math.sin(S.time * 13 + f.base) * 0.08 + Math.sin(S.time * 23.7) * 0.06 + Math.random() * 0.12;
      else if (f.mode === 'buzz') { if (f.t <= 0) { f.t = rand(0.05, 3); f.on = Math.random() < 0.85; } k = damp(k, f.on === false ? 0.25 : 1, 30, dt); }
      else if (f.mode === 'broken') { if (f.t <= 0) { f.on = !f.on; f.t = f.on ? rand(0.05, 1.5) : rand(0.04, 0.6); } k = f.on ? rand(0.85, 1) : 0.02; }
      else if (f.mode === 'neon') { if (f.t <= 0) { f.t = Math.random() < 0.1 ? 0.06 : rand(1, 6); f.on = f.t > 0.07; } k = f.on === false ? 0.15 : 1; }
      if (this.forgeS.phase === 'working' && W.forge && L === W.forge.light) continue;
      L.intensity = f.base * k;
      if (f.glow) { if (f.glowOp === undefined) f.glowOp = f.glow.material.opacity; f.glow.material.opacity = f.glowOp * Math.min(1.2, k); }
    }
    if (W.water && W.water.normalMap) { W.water.normalMap.offset.x += dt * 0.012; W.water.normalMap.offset.y += dt * 0.02; }
  }

  // ================= HUD =================
  updateHUD(dt) {
    const H = this.hud, S = this.S, P = this.P, g = this.cur(), w = this.wpn, set = this.settings;
    H.setPowers(S.dblT, S.instaT);
    H.prompt(S.state === 'play' ? this.near : '');
    if (this.input.touch) this.input.showUse(!!this.near && S.state === 'play');
    // crosshair gap from spread
    if (g && S.state === 'play') {
      const moving = Math.hypot(P.vel.x, P.vel.z) > 1 ? 1.5 : 1;
      const spread = g.d.sp * moving * (P.onGround ? 1 : 2.2) + w.spread;
      const gap = Math.tan(spread) / Math.tan(this.camera.fov * Math.PI / 360) * innerHeight / 2 + 5;
      H.crosshair(gap, P.adsK < 0.35 && P.sprintK < 0.5 && !w.reloading, set.crosshair);
    } else H.crosshair(10, false, set.crosshair);
    if (set.fps) { this.fpsAcc = (this.fpsAcc || 0) + dt; this.fpsN = (this.fpsN || 0) + 1; if (this.fpsAcc > 0.5) { H.fps(Math.round(this.fpsN / this.fpsAcc)); this.fpsAcc = 0; this.fpsN = 0; } }
    else H.fps(null);
    // screen effects passed to the renderer
    this.post = { hurt: S.hurt, low: clamp(1 - P.hp / (P.maxHp * 0.4), 0, 1) * (S.state === 'play' ? 1 : 0) + (S.state !== 'play' ? 0.8 : 0), flash: S.flash * 0.6 + S.light * 0.12, bright: set.brightness || 1, vig: 1 };
  }
  scoreRows() {
    const ms = this.ms, S = this.S;
    const t = Math.floor(S.time), acc = ms.shots ? Math.round(ms.hits / ms.shots * 100) : 0;
    return [['Map', this.M.name], ['Round', String(this.R.n)], ['Kills', String(ms.kills)], ['Headshots', String(ms.heads)], ['Points earned', String(ms.earned)], ['Accuracy', acc + '%'], ['Time', Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0')], ['XP this match', String(ms.xp)]];
  }
  summary() {
    const ms = this.ms;
    return { map: this.M.id, mapName: this.M.name, round: this.R.n, kills: ms.kills, heads: ms.heads, melee: ms.melee, downs: ms.downs, earned: ms.earned, time: Math.floor(this.S.time),
      shots: ms.shots, hits: Math.round(ms.hits), doors: ms.doors, perks: ms.perks, crates: ms.crates, forged: ms.forged, boards: ms.boards, powerups: ms.powerups, dismember: ms.dismember || 0,
      grenadeKills: ms.grenadeKills, xp: ms.xp, xpParts: { ...this.xpParts }, wk: { ...ms.wk } };
  }
  quit() { // leaving from the pause menu still counts the match
    return this.summary();
  }
}
