// Particles, decals, tracers, casings, explosions, lightning, flying debris.
import { THREE, rand, TAU, clamp } from './util.js';
import { SPR, plain } from './assets.js';

const PV = `attribute float size; attribute float alpha; attribute vec3 color; varying vec3 vC; varying float vA;
  uniform float scale;
  #include <fog_pars_vertex>
  void main(){ vC=color; vA=alpha; vec4 mvPosition = modelViewMatrix*vec4(position,1.); gl_PointSize = size*scale/max(.1,-mvPosition.z); gl_Position = projectionMatrix*mvPosition;
  #include <fog_vertex>
  }`;
const PF = `varying vec3 vC; varying float vA; uniform float soft;
  #include <fog_pars_fragment>
  void main(){ vec2 d=gl_PointCoord-.5; float r=length(d); if(r>.5) discard; float a=vA*smoothstep(.5,soft,r); gl_FragColor=vec4(vC,a);
  #include <fog_fragment>
  }`;

class Particles {
  constructor(n, additive) {
    this.n = n; this.i = 0;
    this.pos = new Float32Array(n * 3); this.vel = new Float32Array(n * 3); this.col = new Float32Array(n * 3);
    this.size = new Float32Array(n); this.alpha = new Float32Array(n); this.life = new Float32Array(n); this.max = new Float32Array(n);
    this.grav = new Float32Array(n); this.drag = new Float32Array(n); this.a0 = new Float32Array(n); this.grow = new Float32Array(n);
    for (let i = 0; i < n; i++) this.pos[i * 3 + 1] = -999;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
    g.setAttribute('size', new THREE.BufferAttribute(this.size, 1)); g.setAttribute('alpha', new THREE.BufferAttribute(this.alpha, 1));
    this.mat = new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { scale: { value: 600 }, soft: { value: additive ? 0.0 : 0.35 } }]),
      vertexShader: PV, fragmentShader: PF, transparent: true, depthWrite: false, fog: true,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    this.pts = new THREE.Points(g, this.mat); this.pts.frustumCulled = false; this.pts.renderOrder = 3;
    this.dirty = false;
  }
  emit(x, y, z, vx, vy, vz, c, size, life, grav, drag = 0.5, alpha = 1, grow = 0) {
    const i = this.i; this.i = (this.i + 1) % this.n;
    this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z;
    this.vel[i * 3] = vx; this.vel[i * 3 + 1] = vy; this.vel[i * 3 + 2] = vz;
    this.col[i * 3] = c.r; this.col[i * 3 + 1] = c.g; this.col[i * 3 + 2] = c.b;
    this.size[i] = size; this.life[i] = this.max[i] = life; this.grav[i] = grav; this.drag[i] = drag; this.alpha[i] = this.a0[i] = alpha; this.grow[i] = grow;
  }
  update(dt) {
    const P = this.pos, Vv = this.vel;
    for (let i = 0; i < this.n; i++) {
      if (this.life[i] <= 0) continue;
      this.life[i] -= dt;
      if (this.life[i] <= 0) { P[i * 3 + 1] = -999; this.alpha[i] = 0; continue; }
      const k = Math.max(0, 1 - this.drag[i] * dt);
      Vv[i * 3] *= k; Vv[i * 3 + 2] *= k; Vv[i * 3 + 1] = Vv[i * 3 + 1] * k - this.grav[i] * dt;
      P[i * 3] += Vv[i * 3] * dt; P[i * 3 + 1] += Vv[i * 3 + 1] * dt; P[i * 3 + 2] += Vv[i * 3 + 2] * dt;
      if (P[i * 3 + 1] < 0.01 && this.grav[i] > 0) { P[i * 3 + 1] = 0.01; Vv[i * 3] *= 0.3; Vv[i * 3 + 2] *= 0.3; Vv[i * 3 + 1] = 0; }
      const t = this.life[i] / this.max[i];
      this.alpha[i] = this.a0[i] * Math.min(1, t * 2.5);
      this.size[i] += this.grow[i] * dt;
    }
    const g = this.pts.geometry;
    g.attributes.position.needsUpdate = g.attributes.alpha.needsUpdate = g.attributes.color.needsUpdate = g.attributes.size.needsUpdate = true;
  }
}

const C = new THREE.Color(), V = new THREE.Vector3(), V2 = new THREE.Vector3(), Q = new THREE.Quaternion(), UP = new THREE.Vector3(0, 0, 1);

export class FX {
  constructor(scene, vScene, q) {
    this.scene = scene; this.vScene = vScene; this.q = q;
    const pm = q.particles || 1;
    this.parts = new Particles(Math.round(1400 * pm), false);
    this.glow = new Particles(Math.round(700 * pm), true);
    scene.add(this.parts.pts, this.glow.pts);
    // decals
    this.decals = []; this.decI = 0;
    const nDec = q.decals || 60;
    const holeM = new THREE.MeshStandardMaterial({ map: SPR.hole || null, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, roughness: 0.9, color: 0x888888 });
    this.bloodMats = [0, 1, 2, 3].map(i => new THREE.MeshStandardMaterial({ map: SPR['blood' + i] || null, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, roughness: 0.2, metalness: 0, color: 0x6a0c06 }));
    this.holeM = holeM;
    const qg = new THREE.PlaneGeometry(1, 1);
    for (let i = 0; i < nDec; i++) { const m = new THREE.Mesh(qg, holeM); m.visible = false; m.renderOrder = 1; m.receiveShadow = true; scene.add(m); this.decals.push(m); }
    // smoke sprites
    this.smoke = [];
    for (let i = 0; i < 40; i++) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: SPR.smoke || null, transparent: true, depthWrite: false, opacity: 0, color: 0x888888 })); s.visible = false; scene.add(s); this.smoke.push({ s, t: 0, life: 0, v: new THREE.Vector3(), grow: 0 }); }
    this.smI = 0;
    // fireballs
    this.fire = [];
    for (let i = 0; i < 8; i++) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: SPR.glow || null, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, color: 0xff8030 })); s.visible = false; scene.add(s); this.fire.push({ s, t: 1, size: 1 }); }
    this.fireI = 0;
    this.boomL = new THREE.PointLight(0xff8a3a, 0, 18, 2); scene.add(this.boomL);
    // tracers
    this.tracers = [];
    const tm = new THREE.MeshBasicMaterial({ color: 0xffe0a0, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false });
    const tg = new THREE.BoxGeometry(0.01, 0.01, 1); tg.translate(0, 0, 0.5);
    for (let i = 0; i < 24; i++) { const m = new THREE.Mesh(tg, tm); m.visible = false; m.frustumCulled = false; scene.add(m); this.tracers.push({ m, t: 0, from: new THREE.Vector3(), dir: new THREE.Vector3(), len: 0, dist: 0 }); }
    this.trI = 0;
    // casings in view space
    this.casings = [];
    const cm = plain({ color: 0xc9a050, metalness: 1, roughness: 0.3, env: 1.4 }), shell = plain({ color: 0xa02a20, roughness: 0.5 });
    const cg = new THREE.CylinderGeometry(0.0045, 0.0045, 0.024, 8); cg.rotateZ(Math.PI / 2);
    const sg = new THREE.CylinderGeometry(0.009, 0.009, 0.06, 10); sg.rotateZ(Math.PI / 2);
    for (let i = 0; i < 16; i++) { const m = new THREE.Mesh(cg, cm); m.visible = false; m.frustumCulled = false; vScene.add(m); this.casings.push({ m, v: new THREE.Vector3(), w: new THREE.Vector3(), t: 0, cg, sg, cm, shell }); }
    this.caI = 0;
    // lightning bolts (arc gun and storms)
    this.bolts = [];
    for (let i = 0; i < 10; i++) {
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(16 * 3), 3));
      const l = new THREE.Line(g, new THREE.LineBasicMaterial({ color: 0xa8dcff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
      l.visible = false; l.frustumCulled = false; scene.add(l); this.bolts.push({ l, t: 0 });
    }
    this.boI = 0;
    this.arcL = new THREE.PointLight(0x80c0ff, 0, 12, 2); scene.add(this.arcL);
    // flying bodies: gibs, boards
    this.debris = [];
  }
  // --- emitters ---
  blood(p, dir, n = 12, big = 1) {
    C.setRGB(0.22, 0.01, 0.005);
    for (let i = 0; i < n; i++) {
      const s = rand(1.5, 4) * big;
      this.parts.emit(p.x, p.y, p.z, dir.x * s + rand(-1.4, 1.4), dir.y * s + rand(-0.5, 2.2), dir.z * s + rand(-1.4, 1.4), C, rand(0.025, 0.07) * big, rand(0.35, 0.9), 9.8, 1.2, 1);
    }
    // mist
    C.setRGB(0.25, 0.02, 0.01);
    for (let i = 0; i < 4 * big; i++) this.parts.emit(p.x, p.y, p.z, rand(-.6, .6), rand(-.2, .6), rand(-.6, .6), C, rand(0.15, 0.3) * big, rand(0.25, 0.5), 0.3, 3, 0.45, 0.6);
  }
  sparks(p, n, normal) {
    C.setRGB(1, 0.75, 0.35);
    for (let i = 0; i < n; i++) {
      const s = rand(2, 6);
      this.glow.emit(p.x, p.y, p.z, normal[0] * s + rand(-2, 2), normal[1] * s + rand(-1, 3), normal[2] * s + rand(-2, 2), C, rand(0.015, 0.03), rand(0.1, 0.3), 12, 2, 1);
    }
  }
  dust(p, normal, col = 0x8a8478, n = 5) {
    C.set(col);
    for (let i = 0; i < n; i++) this.parts.emit(p.x, p.y, p.z, normal[0] * rand(0.4, 1.4) + rand(-.4, .4), normal[1] * rand(.4, 1.4) + rand(0, .5), normal[2] * rand(.4, 1.4) + rand(-.4, .4), C, rand(0.06, 0.16), rand(0.4, 0.9), 1.2, 3, 0.6, 0.5);
    C.set(col).multiplyScalar(0.6);
    for (let i = 0; i < 3; i++) this.parts.emit(p.x, p.y, p.z, normal[0] * rand(2, 4) + rand(-1, 1), normal[1] * rand(2, 4) + rand(0, 2), normal[2] * rand(2, 4) + rand(-1, 1), C, rand(0.015, 0.03), rand(0.4, 0.7), 9.8, 0.5, 1);
  }
  splinters(p, n = 10) {
    C.setRGB(0.5, 0.38, 0.25);
    for (let i = 0; i < n; i++) this.parts.emit(p.x, p.y, p.z, rand(-2, 2), rand(0, 3), rand(-2, 2), C, rand(0.02, 0.05), rand(0.5, 1), 9.8, 0.4, 1);
  }
  embers(p, n = 20) {
    for (let i = 0; i < n; i++) { C.setRGB(1, rand(0.3, 0.6), 0.1); this.glow.emit(p.x + rand(-.3, .3), p.y + rand(0, .5), p.z + rand(-.3, .3), rand(-1, 1), rand(1, 4), rand(-1, 1), C, rand(0.02, 0.05), rand(0.6, 1.6), -0.5, 1, 1); }
  }
  goo(p, n = 50) {
    C.setRGB(0.35, 0.5, 0.08);
    for (let i = 0; i < n; i++) this.parts.emit(p.x, p.y, p.z, rand(-5, 5), rand(0, 6), rand(-5, 5), C, rand(0.04, 0.12), rand(0.6, 1.3), 9.8, 0.6, 1);
    for (let i = 0; i < 12; i++) this.puff(p, 0x5a7020, rand(1.5, 3), 1.2);
  }
  puff(p, col = 0x777777, size = 1, life = 1.5, vy = 0.5) {
    const s = this.smoke[this.smI]; this.smI = (this.smI + 1) % this.smoke.length;
    s.s.position.copy(p); s.s.visible = true; s.s.material.color.set(col); s.s.material.rotation = Math.random() * TAU;
    s.t = 0; s.life = life; s.size = size * 0.5; s.grow = size; s.v.set(rand(-.3, .3), vy, rand(-.3, .3)); s.s.scale.setScalar(s.size);
  }
  muzzleSmoke(p) { this.puff(p, 0x9a9a9a, 0.35, 0.6, 0.3); }
  explosion(p, r = 4, col = 0xff8030) {
    for (let k = 0; k < 2; k++) {
      const f = this.fire[this.fireI]; this.fireI = (this.fireI + 1) % this.fire.length;
      f.s.position.copy(p); f.s.visible = true; f.t = 0; f.size = r * (k ? 1.4 : 0.9); f.s.material.color.set(k ? 0xff4010 : col);
    }
    this.boomL.position.copy(p).y += 1; this.boomL.color.set(col); this.boomL.intensity = 400;
    for (let i = 0; i < 6; i++) this.puff(V.copy(p).add(V2.set(rand(-1, 1), rand(0, 1), rand(-1, 1))), 0x3a3634, r * 0.7, rand(2, 3.5), 0.8);
    this.embers(p, 40);
    C.setRGB(1, 0.6, 0.2);
    for (let i = 0; i < 40; i++) this.glow.emit(p.x, p.y + .3, p.z, rand(-8, 8), rand(2, 10), rand(-8, 8), C, rand(0.02, 0.05), rand(0.3, 0.8), 12, 0.5, 1);
  }
  decal(p, n, kind, size = 0.12) {
    const d = this.decals[this.decI]; this.decI = (this.decI + 1) % this.decals.length;
    d.material = kind === 'hole' ? this.holeM : this.bloodMats[Math.floor(Math.random() * 4)];
    d.position.set(p.x + n[0] * 0.01, p.y + n[1] * 0.01, p.z + n[2] * 0.01);
    V.set(n[0], n[1], n[2]); Q.setFromUnitVectors(UP, V); d.quaternion.copy(Q); d.rotateZ(Math.random() * TAU);
    d.scale.setScalar(size); d.visible = true;
  }
  tracer(a, b, col) {
    const t = this.tracers[this.trI]; this.trI = (this.trI + 1) % this.tracers.length;
    t.from.copy(a); t.dir.copy(b).sub(a); t.dist = t.dir.length(); t.dir.multiplyScalar(1 / Math.max(1e-4, t.dist));
    t.len = Math.min(t.dist, rand(2, 4)); t.t = 0; t.m.visible = true; if (col) t.m.material.color.set(col);
    t.m.position.copy(a); t.m.lookAt(V.copy(a).add(t.dir)); t.m.scale.set(1, 1, t.len);
  }
  casing(origin, shotgun) {
    const c = this.casings[this.caI]; this.caI = (this.caI + 1) % this.casings.length;
    c.m.geometry = shotgun ? c.sg : c.cg; c.m.material = shotgun ? c.shell : c.cm;
    c.m.position.copy(origin); c.m.visible = true; c.t = 0;
    c.v.set(rand(0.8, 1.4), rand(1.0, 1.6), rand(0.1, 0.4)); c.w.set(rand(-20, 20), rand(-30, 30), rand(-20, 20));
  }
  lightning(a, b, col = 0xa8dcff, light = true) {
    const bo = this.bolts[this.boI]; this.boI = (this.boI + 1) % this.bolts.length;
    const arr = bo.l.geometry.attributes.position.array, n = 16, len = a.distanceTo(b);
    for (let i = 0; i < n; i++) {
      const f = i / (n - 1), j = (i === 0 || i === n - 1) ? 0 : len * 0.06;
      arr[i * 3] = a.x + (b.x - a.x) * f + rand(-j, j); arr[i * 3 + 1] = a.y + (b.y - a.y) * f + rand(-j, j); arr[i * 3 + 2] = a.z + (b.z - a.z) * f + rand(-j, j);
    }
    bo.l.geometry.attributes.position.needsUpdate = true; bo.l.material.color.set(col); bo.l.visible = true; bo.t = 0.18;
    if (light) { this.arcL.position.copy(b); this.arcL.intensity = 120; }
  }
  body(mesh, pos, vel, spin, life = 6, scale = 1) {
    mesh.position.copy(pos); mesh.scale.setScalar(scale); this.scene.add(mesh);
    this.debris.push({ m: mesh, v: vel.clone(), w: spin.clone(), t: life, rest: false });
  }
  update(dt, camPos) {
    this.parts.update(dt); this.glow.update(dt);
    for (const s of this.smoke) {
      if (!s.s.visible) continue; s.t += dt; const k = s.t / s.life;
      if (k >= 1) { s.s.visible = false; continue; }
      s.s.position.addScaledVector(s.v, dt); s.s.scale.setScalar(s.size + s.grow * k); s.s.material.opacity = 0.35 * (1 - k) * Math.min(1, k * 8);
    }
    for (const f of this.fire) { if (!f.s.visible) continue; f.t += dt; const k = f.t / 0.5; if (k >= 1) { f.s.visible = false; continue; } f.s.scale.setScalar(f.size * (0.4 + k * 0.9)); f.s.material.opacity = (1 - k) * 1.2; }
    this.boomL.intensity = Math.max(0, this.boomL.intensity - dt * 1400);
    this.arcL.intensity = Math.max(0, this.arcL.intensity - dt * 800);
    for (const t of this.tracers) {
      if (!t.m.visible) continue;
      t.t += dt * 260;
      if (t.t > t.dist) { t.m.visible = false; continue; }
      t.m.position.copy(t.from).addScaledVector(t.dir, t.t); t.m.scale.z = Math.min(t.len, t.dist - t.t);
    }
    for (const c of this.casings) {
      if (!c.m.visible) continue;
      c.t += dt; if (c.t > 0.6) { c.m.visible = false; continue; }
      c.v.y -= 6 * dt; c.m.position.addScaledVector(c.v, dt);
      c.m.rotation.x += c.w.x * dt; c.m.rotation.y += c.w.y * dt; c.m.rotation.z += c.w.z * dt;
    }
    for (const b of this.bolts) { if (!b.l.visible) continue; b.t -= dt; b.l.material.opacity = Math.max(0, b.t / 0.18); if (b.t <= 0) b.l.visible = false; }
    for (let i = this.debris.length - 1; i >= 0; i--) {
      const d = this.debris[i]; d.t -= dt;
      if (!d.rest) {
        d.v.y -= 9.8 * dt; d.m.position.addScaledVector(d.v, dt);
        d.m.rotation.x += d.w.x * dt; d.m.rotation.y += d.w.y * dt; d.m.rotation.z += d.w.z * dt;
        if (d.m.position.y < 0.06) { d.m.position.y = 0.06; d.v.y *= -0.3; d.v.x *= 0.5; d.v.z *= 0.5; d.w.multiplyScalar(0.5); if (Math.abs(d.v.y) < 0.4) d.rest = true; }
      }
      if (d.t < 1) d.m.position.y -= dt * 0.1;
      if (d.t <= 0) { this.scene.remove(d.m); this.debris.splice(i, 1); }
    }
  }
  clear() {
    for (const d of this.decals) d.visible = false;
    for (const d of this.debris) this.scene.remove(d.m); this.debris.length = 0;
    for (const s of this.smoke) s.s.visible = false;
    for (const p of [this.parts, this.glow]) { p.life.fill(0); for (let i = 0; i < p.n; i++) p.pos[i * 3 + 1] = -999; }
  }
}
