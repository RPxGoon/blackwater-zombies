// First-person guns and arms, built from parts with PBR materials. Also camo textures.
import { THREE, TAU } from './util.js';
import { mat, plain, SPR } from './assets.js';

const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const cyl = (r0, r1, h, s = 14) => new THREE.CylinderGeometry(r0, r1, h, s);

// ---- camo textures (canvas) ----
const camoCache = {};
function camoCanvas(id) {
  const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d');
  const blobs = (cols, n, r0, r1) => { for (let i = 0; i < n; i++) { x.fillStyle = cols[i % cols.length]; x.beginPath(); const cx = Math.random() * 256, cy = Math.random() * 256, r = r0 + Math.random() * (r1 - r0);
    for (let k = 0; k < 9; k++) { const a = k / 9 * TAU, rr = r * (0.6 + Math.random() * 0.6); x.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr * 0.7); } x.closePath(); x.fill(); } };
  if (id === 'woodland') { x.fillStyle = '#5b6340'; x.fillRect(0, 0, 256, 256); blobs(['#3a4228', '#6e5a3a', '#1e2218'], 40, 14, 34); }
  else if (id === 'urban') { x.fillStyle = '#7d8084'; x.fillRect(0, 0, 256, 256); const cs = ['#55595e', '#a5a8ab', '#3a3d40', '#8e9195']; for (let i = 0; i < 900; i++) { x.fillStyle = cs[i % 4]; x.fillRect((Math.random() * 32 | 0) * 8, (Math.random() * 32 | 0) * 8, 8 * (1 + (Math.random() * 2 | 0)), 8); } }
  else if (id === 'tiger') { x.fillStyle = '#c0a06a'; x.fillRect(0, 0, 256, 256); x.strokeStyle = '#5a4026'; for (let i = 0; i < 26; i++) { x.lineWidth = 3 + Math.random() * 6; x.beginPath(); let y = Math.random() * 256; x.moveTo(-10, y); for (let k = 0; k < 8; k++) x.lineTo(k * 40, y += (Math.random() - .5) * 30); x.stroke(); } blobs(['#7a6a3a'], 12, 10, 24); }
  else if (id === 'crimson') { x.fillStyle = '#5a0e0c'; x.fillRect(0, 0, 256, 256); blobs(['#8a1814', '#2a0605', '#b0241c'], 50, 10, 28); }
  else if (id === 'bone') { x.fillStyle = '#d8d0bc'; x.fillRect(0, 0, 256, 256); x.strokeStyle = '#8a8070'; x.lineWidth = 1.5; for (let i = 0; i < 60; i++) { x.beginPath(); let px = Math.random() * 256, py = Math.random() * 256; x.moveTo(px, py); for (let k = 0; k < 4; k++) x.lineTo(px += (Math.random() - .5) * 40, py += (Math.random() - .5) * 40); x.stroke(); } }
  else if (id === 'gold') { const g = x.createLinearGradient(0, 0, 256, 256); g.addColorStop(0, '#f5d27a'); g.addColorStop(0.5, '#b8862e'); g.addColorStop(1, '#f0c868'); x.fillStyle = g; x.fillRect(0, 0, 256, 256); for (let i = 0; i < 3000; i++) { x.fillStyle = `rgba(255,240,200,${Math.random() * 0.15})`; x.fillRect(Math.random() * 256, Math.random() * 256, 2, 1); } }
  else if (id === 'obsidian') { x.fillStyle = '#0b0a10'; x.fillRect(0, 0, 256, 256); x.strokeStyle = '#6a3aff'; x.shadowColor = '#8a5aff'; x.shadowBlur = 6; for (let i = 0; i < 20; i++) { x.lineWidth = 1 + Math.random(); x.beginPath(); let px = Math.random() * 256, py = Math.random() * 256; x.moveTo(px, py); for (let k = 0; k < 6; k++) x.lineTo(px += (Math.random() - .5) * 60, py += (Math.random() - .5) * 60); x.stroke(); } }
  else if (id === 'molten') { x.fillStyle = '#000'; x.fillRect(0, 0, 256, 256); x.strokeStyle = '#ff6a10'; x.shadowColor = '#ffb040'; x.shadowBlur = 8; for (let i = 0; i < 30; i++) { x.lineWidth = 1 + Math.random() * 2.5; x.beginPath(); let px = Math.random() * 256, py = Math.random() * 256; x.moveTo(px, py); for (let k = 0; k < 6; k++) x.lineTo(px += (Math.random() - .5) * 50, py += (Math.random() - .5) * 50); x.stroke(); } }
  return c;
}
export function camoTexture(id) {
  if (camoCache[id]) return camoCache[id];
  const t = new THREE.CanvasTexture(camoCanvas(id)); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = id === 'molten' ? THREE.SRGBColorSpace : THREE.SRGBColorSpace; t.anisotropy = 4;
  t.repeat.set(3, 3);
  return camoCache[id] = t;
}
export function camoDataURL(id) { return id === 'none' ? '' : camoCanvas(id).toDataURL(); }

// body material for a camo + forged state
const bodyCache = {};
function bodyMat(camo, forged) {
  const key = camo + (forged ? 'F' : '');
  if (bodyCache[key]) return bodyCache[key];
  const base = mat('gunmetal');
  let m;
  if (camo === 'none') m = forged ? base.clone() : base;
  else {
    m = base.clone(); m.map = camoTexture(camo); m.color.set(0xffffff);
    if (camo === 'gold') { m.metalness = 1; m.roughness = 0.35; m.metalnessMap = null; m.roughnessMap = null; }
    else if (camo === 'obsidian') { m.metalness = 0.3; m.roughness = 0.25; m.roughnessMap = null; m.emissive = new THREE.Color(0x5a2aff); m.emissiveMap = camoTexture('obsidian'); m.emissiveIntensity = 0.8; }
    else { m.metalness = 0.15; m.metalnessMap = null; }
  }
  if (forged) { m.emissive = new THREE.Color(0xff5a10); m.emissiveMap = camoTexture('molten'); m.emissiveIntensity = 1.6; m.userData.forged = true; }
  m.needsUpdate = true;
  return bodyCache[key] = m;
}

// sight reticles
let dotTex = null;
function reticle(kind) {
  const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d');
  x.strokeStyle = x.fillStyle = kind === 'acog' ? '#ff5020' : '#ff2a1a'; x.shadowColor = x.fillStyle; x.shadowBlur = 6;
  if (kind === 'acog') { x.lineWidth = 3; x.beginPath(); x.moveTo(32, 20); x.lineTo(24, 38); x.lineTo(40, 38); x.closePath(); x.stroke(); x.fillRect(31, 40, 2, 12); }
  else { x.beginPath(); x.arc(32, 32, 4, 0, TAU); x.fill(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

// ---- model definitions ----
// Each returns {g, sy (sight height), muzzle:[x,y,z], eject:[x,y,z], mag(mesh), pump, bolt, lh:[x,y,z] left-hand pos, rh}
function build(model, M) {
  const g = new THREE.Group(), parts = {};
  const P = (geo, m, x, y, z, rx = 0, ry = 0, rz = 0, parent = g) => { const me = new THREE.Mesh(geo, m); me.position.set(x, y, z); me.rotation.set(rx, ry, rz); parent.add(me); return me; };
  const { body, poly, wood, steel, black } = M;
  const rail = (x, y, z, len) => { P(box(0.024, 0.008, len), steel, x, y, z); for (let i = 0; i < len / 0.012; i++) P(box(0.026, 0.004, 0.004), steel, x, y + 0.006, z - len / 2 + i * 0.012 + 0.006); };
  const curvedMag = (x, y, z, w, h, d, curve, m) => { const grp = new THREE.Group(); grp.position.set(x, y, z); g.add(grp);
    const n = 4; for (let i = 0; i < n; i++) { const s = P(box(w, h / n + 0.002, d), m, 0, -i * h / n - h / n / 2, -i * curve, curve * 2.2 * i / n, 0, 0, grp); } return grp; };
  const r = { g, sy: 0.07, muzzle: [0, 0.05, -0.5], eject: [0.02, 0.06, -0.05], lh: [0, 0, -0.3], rh: [0, -0.04, 0.03] };
  switch (model) {
    case 'pistol': case 'pistol45': case 'machinepistol': {
      const L = model === 'pistol45' ? 0.2 : 0.185;
      parts.slide = P(box(0.03, 0.036, L), body, 0, 0.045, -L / 2 + 0.03);
      for (let i = 0; i < 6; i++) P(box(0.031, 0.026, 0.003), black, 0, 0.045, 0.02 - i * 0.006);
      P(box(0.028, 0.026, L - 0.02), poly, 0, 0.016, -L / 2 + 0.03);
      P(box(0.027, 0.1, 0.045), poly, 0, -0.04, 0.025, 0.25);              // grip
      P(box(0.024, 0.006, 0.05), poly, 0, -0.005, -0.03);                  // trigger guard
      P(cyl(0.009, 0.009, 0.02, 10), steel, 0, 0.045, -L + 0.022, Math.PI / 2); // barrel tip
      P(box(0.005, 0.008, 0.005), black, 0, 0.068, -L + 0.04); P(box(0.016, 0.008, 0.005), black, 0, 0.068, 0.025);
      r.mag = P(box(0.022, 0.08, 0.036), steel, 0, -0.06, 0.03, 0.25);
      if (model === 'machinepistol') { r.mag.scale.set(1, 1.9, 1); r.mag.position.y = -0.1; P(box(0.02, 0.03, 0.05), poly, 0, -0.005, -0.12); }
      r.sy = 0.068; r.muzzle = [0, 0.045, -L + 0.012]; r.eject = [0.018, 0.055, -0.03]; r.lh = [-0.005, -0.04, 0.03]; r.rh = [0, -0.05, 0.03];
      break;
    }
    case 'revolver': {
      P(box(0.032, 0.05, 0.1), body, 0, 0.035, -0.02);
      const cylG = P(cyl(0.024, 0.024, 0.045, 12), steel, 0, 0.032, -0.05, Math.PI / 2); parts.cyl = cylG;
      P(cyl(0.012, 0.012, 0.2, 12), body, 0, 0.05, -0.17, Math.PI / 2);
      P(box(0.012, 0.022, 0.2), body, 0, 0.03, -0.17);
      P(box(0.03, 0.11, 0.05), wood, 0, -0.04, 0.05, 0.35);
      P(box(0.004, 0.012, 0.008), black, 0, 0.068, -0.26); P(box(0.014, 0.012, 0.004), black, 0, 0.066, 0.025);
      r.sy = 0.066; r.muzzle = [0, 0.05, -0.27]; r.eject = [0, 0.03, -0.05]; r.lh = [0, -0.04, 0.04]; r.mag = parts.cyl; r.revolver = 1;
      break;
    }
    case 'pump': case 'autoshotgun': {
      const auto = model === 'autoshotgun';
      P(box(0.045, 0.07, 0.26), body, 0, 0.03, -0.05);
      P(cyl(0.016, 0.016, 0.5, 14), steel, 0, 0.05, -0.43, Math.PI / 2);
      if (!auto) { P(cyl(0.014, 0.014, 0.44, 12), steel, 0, 0.018, -0.4, Math.PI / 2); parts.pump = P(cyl(0.024, 0.024, 0.16, 12), wood, 0, 0.022, -0.32, Math.PI / 2); for (let i = 0; i < 6; i++) P(new THREE.TorusGeometry(0.024, 0.003, 4, 14), black, 0, 0, -0.06 + i * 0.024, 0, 0, 0, parts.pump); }
      else { P(box(0.05, 0.06, 0.26), poly, 0, 0.025, -0.3); r.mag = P(cyl(0.065, 0.065, 0.06, 18), poly, 0, -0.06, -0.06, 0, 0, Math.PI / 2); P(box(0.03, 0.08, 0.04), poly, 0, -0.03, 0.06, 0.3); }
      P(box(0.04, 0.06, 0.25), auto ? poly : wood, 0, 0.0, 0.18, -0.08);      // stock
      P(box(0.042, 0.11, 0.03), auto ? poly : wood, 0, -0.02, 0.31, -0.08);
      P(box(0.035, 0.08, 0.045), auto ? poly : wood, 0, -0.04, 0.06, 0.4);    // grip
      P(box(0.004, 0.008, 0.006), steel, 0, 0.07, -0.66);
      rail(0, 0.07, -0.05, 0.12);
      r.sy = 0.078; r.muzzle = [0, 0.05, -0.68]; r.eject = [0.03, 0.04, -0.05]; r.lh = [0, -0.0, auto ? -0.3 : -0.32]; r.rh = [0, -0.05, 0.06];
      r.pumpAction = !auto; r.pump = parts.pump;
      break;
    }
    case 'smg': case 'pdw': {
      const pdw = model === 'pdw';
      if (pdw) { P(box(0.05, 0.08, 0.42), poly, 0, 0.02, 0.0); P(box(0.05, 0.06, 0.1), poly, 0, -0.035, 0.2); P(cyl(0.012, 0.012, 0.1, 10), steel, 0, 0.04, -0.25, Math.PI / 2);
        r.mag = P(box(0.03, 0.02, 0.24), steel, 0, 0.07, 0.0); P(box(0.032, 0.09, 0.04), poly, 0, -0.06, -0.1, 0.25); r.sy = 0.11; r.muzzle = [0, 0.04, -0.3]; r.eject = [0, -0.02, 0.1]; r.lh = [0, -0.02, -0.17]; r.rh = [0, -0.07, -0.08];
        P(box(0.02, 0.025, 0.06), body, 0, 0.098, -0.02); P(box(0.018, 0.018, 0.004), plain({ color: 0x2a4050, roughness: 0.05, env: 2 }), 0, 0.105, -0.05); r.dot = [0, 0.105, -0.045];
      } else {
        P(box(0.042, 0.06, 0.3), body, 0, 0.03, -0.06); P(box(0.044, 0.05, 0.14), poly, 0, 0.02, -0.26);
        P(cyl(0.011, 0.011, 0.12, 10), steel, 0, 0.035, -0.38, Math.PI / 2);
        P(box(0.012, 0.012, 0.22), steel, 0.015, 0.0, 0.16); P(box(0.012, 0.012, 0.22), steel, -0.015, 0.0, 0.16); P(box(0.04, 0.08, 0.015), poly, 0, -0.02, 0.27);
        r.mag = curvedMag(0, -0.0, -0.1, 0.026, 0.17, 0.034, 0.008, steel);
        P(box(0.032, 0.085, 0.04), poly, 0, -0.04, 0.03, 0.25);
        P(box(0.004, 0.012, 0.006), steel, 0, 0.068, -0.3); P(box(0.016, 0.014, 0.008), steel, 0, 0.068, 0.04);
        r.sy = 0.072; r.muzzle = [0, 0.035, -0.44]; r.eject = [0.025, 0.05, -0.05]; r.lh = [0, -0.0, -0.24]; r.rh = [0, -0.05, 0.03];
      }
      break;
    }
    case 'rifle': case 'battlerifle': case 'lmg': case 'sniper': {
      const lmg = model === 'lmg', sn = model === 'sniper', br = model === 'battlerifle';
      const recL = lmg ? 0.34 : 0.3;
      P(box(0.044, 0.05, recL), body, 0, 0.045, -0.04);                       // upper
      P(box(0.04, 0.045, recL * 0.7), body, 0, 0.0, -0.02);                   // lower
      rail(0, 0.074, -0.05, 0.22);
      const hgL = sn ? 0.32 : lmg ? 0.3 : 0.26;
      P(new THREE.CylinderGeometry(0.026, 0.026, hgL, 8), sn ? wood : poly, 0, 0.042, -0.19 - hgL / 2, Math.PI / 2, 0, Math.PI / 8); // handguard
      for (let i = 0; i < 5; i++) P(box(0.054, 0.012, 0.03), black, 0, 0.042, -0.23 - i * hgL / 5, 0, 0, 0);
      const bl = sn ? 0.62 : lmg ? 0.5 : br ? 0.46 : 0.4;
      P(cyl(0.011, 0.011, bl, 12), steel, 0, 0.045, -0.19 - bl / 2, Math.PI / 2);
      P(cyl(0.018, 0.016, 0.06, 10), steel, 0, 0.045, -0.2 - bl, Math.PI / 2);   // muzzle device
      // stock
      if (sn) { P(box(0.04, 0.08, 0.3), wood, 0, -0.005, 0.24, -0.06); P(box(0.042, 0.13, 0.035), wood, 0, -0.02, 0.38, -0.06); }
      else { P(box(0.03, 0.04, 0.22), poly, 0, 0.02, 0.22); P(box(0.04, 0.1, 0.05), poly, 0, 0.005, 0.32); P(box(0.012, 0.03, 0.2), poly, 0, -0.02, 0.2); }
      P(box(0.032, 0.09, 0.042), poly, 0, -0.045, 0.06, 0.32);               // grip
      P(box(0.022, 0.006, 0.05), steel, 0, -0.02, 0.0);                       // trigger guard
      if (lmg) { r.mag = P(box(0.12, 0.1, 0.12), mat('canvas', { color: '#4a4a3a' }), -0.07, -0.02, -0.08); P(box(0.05, 0.03, 0.08), body, 0, 0.08, -0.04); P(cyl(0.008, 0.008, 0.22, 6), steel, 0.06, -0.06, -0.38, 0.6); P(cyl(0.008, 0.008, 0.22, 6), steel, -0.06, -0.06, -0.38, 0.6); }
      else if (sn) { r.mag = P(box(0.03, 0.06, 0.08), steel, 0, -0.04, -0.06); parts.bolt = P(cyl(0.006, 0.006, 0.05, 8), steel, 0.04, 0.05, 0.05, 0, 0, Math.PI / 2); P(new THREE.SphereGeometry(0.012, 8, 6), steel, 0.065, 0.05, 0.05, 0, 0, 0, parts.bolt.parent); r.bolt = parts.bolt; r.boltAction = 1; }
      else if (br) r.mag = P(box(0.03, 0.13, 0.06), steel, 0, -0.07, -0.08, 0.12);
      else r.mag = curvedMag(0, -0.02, -0.08, 0.028, 0.2, 0.06, 0.01, steel);
      // sight
      if (sn) {
        P(cyl(0.022, 0.022, 0.26, 16), black, 0, 0.115, -0.06, Math.PI / 2); P(cyl(0.03, 0.022, 0.05, 16), black, 0, 0.115, -0.21, Math.PI / 2); P(cyl(0.026, 0.022, 0.04, 16), black, 0, 0.115, 0.09, Math.PI / 2);
        for (const z of [-0.12, 0.0]) P(box(0.03, 0.04, 0.02), black, 0, 0.09, z);
        P(cyl(0.024, 0.024, 0.003, 16), plain({ color: 0x1a3048, roughness: 0.02, metalness: 0.5, env: 2.5 }), 0, 0.115, -0.236, Math.PI / 2);
        r.sy = 0.115;
      } else if (br) {
        P(cyl(0.018, 0.018, 0.12, 14), black, 0, 0.11, -0.05, Math.PI / 2); P(box(0.03, 0.03, 0.08), black, 0, 0.088, -0.05); P(cyl(0.022, 0.018, 0.03, 14), black, 0, 0.11, -0.12, Math.PI / 2);
        P(cyl(0.017, 0.017, 0.003, 14), plain({ color: 0x2a3a24, roughness: 0.05, env: 2 }), 0, 0.11, -0.136, Math.PI / 2);
        r.sy = 0.11; r.acog = [0, 0.11, 0.005];
      } else if (model === 'rifle') {
        P(box(0.034, 0.008, 0.07), black, 0, 0.082, -0.05); P(box(0.006, 0.04, 0.05), black, 0.016, 0.1, -0.05); P(box(0.006, 0.04, 0.05), black, -0.016, 0.1, -0.05); P(box(0.038, 0.006, 0.05), black, 0, 0.122, -0.05);
        P(box(0.026, 0.03, 0.002), plain({ color: 0x3a6070, roughness: 0.02, transparent: true, opacity: 0.25, env: 2 }), 0, 0.103, -0.07);
        r.sy = 0.103; r.dot = [0, 0.103, -0.06];
      } else { P(box(0.016, 0.018, 0.01), black, 0, 0.088, 0.02); P(box(0.005, 0.02, 0.006), black, 0, 0.088, -0.42); r.sy = 0.096; }
      r.muzzle = [0, 0.045, -0.24 - bl]; r.eject = [0.03, 0.05, -0.05]; r.lh = [0, -0.0, -0.3]; r.rh = [0, -0.06, 0.06];
      break;
    }
    case 'launcher': {
      P(cyl(0.045, 0.045, 0.42, 18), body, 0, 0.05, -0.15, Math.PI / 2);
      P(cyl(0.05, 0.05, 0.03, 18), steel, 0, 0.05, -0.36, Math.PI / 2);
      r.mag = P(cyl(0.052, 0.052, 0.08, 6), poly, 0, 0.05, -0.02, Math.PI / 2);
      P(box(0.035, 0.09, 0.045), poly, 0, -0.04, 0.06, 0.3); P(box(0.035, 0.08, 0.04), poly, 0, -0.03, -0.2, 0.2);
      P(box(0.03, 0.05, 0.2), poly, 0, 0.02, 0.17);
      P(box(0.02, 0.03, 0.02), black, 0, 0.11, -0.05);
      r.sy = 0.12; r.muzzle = [0, 0.05, -0.38]; r.eject = [0, 0.05, -0.02]; r.lh = [0, -0.03, -0.2];
      break;
    }
    case 'arc': {
      const glowM = plain({ color: 0x9ad8ff, emissive: 0x40a0ff, ei: 3, roughness: 0.2 });
      P(box(0.05, 0.07, 0.3), body, 0, 0.03, -0.05);
      P(cyl(0.016, 0.016, 0.36, 12), steel, 0, 0.05, -0.36, Math.PI / 2);
      const coils = new THREE.Group(); coils.position.set(0, 0.05, -0.34); g.add(coils);
      for (let i = 0; i < 6; i++) P(new THREE.TorusGeometry(0.035, 0.007, 6, 18), i % 2 ? glowM : steel, 0, 0, -0.12 + i * 0.045, 0, 0, 0, coils);
      r.mag = P(cyl(0.022, 0.022, 0.1, 10), glowM, 0, -0.03, -0.06, 0, 0, Math.PI / 2);
      P(box(0.032, 0.085, 0.042), poly, 0, -0.045, 0.06, 0.3); P(box(0.035, 0.06, 0.2), poly, 0, 0.02, 0.2);
      P(box(0.005, 0.015, 0.006), black, 0, 0.08, -0.15); P(box(0.016, 0.015, 0.006), black, 0, 0.08, 0.05);
      r.coils = coils; r.glow = glowM;
      r.sy = 0.085; r.muzzle = [0, 0.05, -0.55]; r.lh = [0, -0.0, -0.26]; r.rh = [0, -0.06, 0.06];
      break;
    }
  }
  if (r.dot || r.acog) {
    const p = r.dot || r.acog;
    const m = new THREE.SpriteMaterial({ map: reticle(r.acog ? 'acog' : 'dot'), transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending });
    const s = new THREE.Sprite(m); s.position.set(p[0], p[1], p[2] - 0.01); s.scale.setScalar(r.acog ? 0.02 : 0.012); s.renderOrder = 5; g.add(s); r.reticle = s;
  }
  g.traverse(o => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; o.frustumCulled = false; } });
  return r;
}

// first-person arms: sleeve + glove, positioned toward the hands
function arms(outfit, g, rhPos, lhPos, oneHand) {
  const sleeve = mat('cloth', { color: outfit.jacket || outfit.shirt }), glove = mat('leather', { color: outfit.glove || '#2a2520' });
  const skin = plain({ color: 0xb08068, roughness: 0.6 });
  const mk = (hand, elbow) => {
    const grp = new THREE.Group(); g.add(grp);
    const h = new THREE.Vector3(...hand), e = new THREE.Vector3(...elbow), d = h.clone().sub(e), L = d.length();
    const fa = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.038, L, 12), sleeve);
    fa.position.copy(e).addScaledVector(d, 0.5); fa.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize()); grp.add(fa);
    const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.031, 0.031, 0.03, 12), skin); cuff.position.copy(h).addScaledVector(d, -0.05 / L); cuff.quaternion.copy(fa.quaternion); grp.add(cuff);
    const hand_ = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.085, 0.09), glove); hand_.position.copy(h); hand_.quaternion.copy(fa.quaternion); grp.add(hand_);
    const fing = new THREE.Mesh(new THREE.BoxGeometry(0.046, 0.04, 0.05), glove); fing.position.set(0.012, -0.02, -0.03); hand_.add(fing);
    grp.traverse(o => { if (o.isMesh) o.frustumCulled = false; });
    return grp;
  };
  const R = mk([rhPos[0] + 0.012, rhPos[1], rhPos[2] + 0.01], [0.1, -0.25, 0.42]);
  const Lg = oneHand ? mk([lhPos[0] - 0.02, lhPos[1] - 0.01, lhPos[2] + 0.02], [-0.12, -0.3, 0.35]) : mk([lhPos[0] - 0.015, lhPos[1] - 0.02, lhPos[2]], [-0.2, -0.28, 0.25]);
  return { R, L: Lg };
}

// build a viewmodel for a weapon def
export function viewModel(def, camo = 'none', forged = false, outfit = {}) {
  const M = {
    body: bodyMat(camo, forged), poly: camo === 'gold' ? bodyMat(camo, forged) : mat('polymer'), wood: mat('gunwood'),
    steel: mat('gunmetal', { color: '#9a9ea4', roughness: 0.6 }), black: mat('polymer', { color: '#555' }),
  };
  const r = build(def.model, M);
  const pistol = def.cls === 'pistol';
  r.arms = arms(outfit, r.g, r.rh, r.lh, pistol);
  if (r.mag) r.magHome = r.mag.position.clone();
  if (r.pump) r.pumpHome = r.pump.position.clone();
  if (r.bolt) r.boltHome = r.bolt.position.clone();
  r.muzzleObj = new THREE.Object3D(); r.muzzleObj.position.set(...r.muzzle); r.g.add(r.muzzleObj);
  r.ejectObj = new THREE.Object3D(); r.ejectObj.position.set(...r.eject); r.g.add(r.ejectObj);
  r.forged = forged; r.bodyMat = M.body;
  // muzzle flash sprite (child of muzzle)
  const fm = new THREE.SpriteMaterial({ map: SPR.flash || null, color: def.model === 'arc' ? 0x88ccff : 0xffc080, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
  r.flash = new THREE.Sprite(fm); r.flash.visible = false; r.flash.scale.setScalar(0.18); r.muzzleObj.add(r.flash);
  const side = new THREE.Mesh(new THREE.PlaneGeometry(0.28, 0.09), new THREE.MeshBasicMaterial({ map: SPR.flash || null, color: 0xffa050, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
  side.rotation.y = Math.PI / 2; side.position.z = -0.1; r.flash.add(side); side.visible = false; r.flashSide = side;
  return r;
}

// third-person / menu gun (simple: reuse the viewmodel geometry without arms)
export function worldGun(def, camo = 'none', forged = false) {
  const M = { body: bodyMat(camo, forged), poly: mat('polymer'), wood: mat('gunwood'), steel: mat('gunmetal', { color: '#9a9ea4', roughness: 0.6 }), black: mat('polymer', { color: '#555' }) };
  const r = build(def.model, M);
  r.g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.frustumCulled = true; } });
  if (r.reticle) r.reticle.visible = false;
  return r.g;
}

// thrown grenade model
export function grenadeMesh() {
  const g = new THREE.Group();
  const b = new THREE.Mesh(new THREE.SphereGeometry(0.045, 12, 10).scale(1, 1.2, 1), mat('rustpaint', { color: '#4a5a3a' }));
  const t = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.03, 8), mat('gunmetal')); t.position.y = 0.06;
  g.add(b, t); g.traverse(o => { if (o.isMesh) o.castShadow = true; });
  return g;
}
