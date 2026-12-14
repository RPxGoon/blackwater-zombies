// Loads the baked textures and builds the shared PBR materials.
import { THREE } from './util.js';

export const SURFACES = ['concrete', 'asphalt', 'brick', 'plaster', 'woodfloor', 'woodrough', 'rustpaint', 'corrugated', 'tiles', 'dirt',
  'grass', 'gravel', 'skin', 'cloth', 'denim', 'gunmetal', 'polymer', 'gunwood', 'leather', 'canvas'];
export const SPRITES = ['blood0', 'blood1', 'blood2', 'blood3', 'hole', 'smoke', 'flash', 'glow'];

const TEX = {};      // name -> {c,n,m} textures
export const SPR = {}; // sprite name -> texture
let anisotropy = 4;
let loaded = 0, total = 0;

async function fetchBlobURL(url, onBytes) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(url + ' ' + r.status);
  const b = await r.blob();
  onBytes && onBytes(b.size);
  return URL.createObjectURL(b);
}
function texFromURL(url, srgb) {
  return new Promise((res, rej) => {
    new THREE.TextureLoader().load(url, t => {
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.anisotropy = anisotropy;
      if (srgb) t.colorSpace = THREE.SRGBColorSpace;
      URL.revokeObjectURL(url);
      res(t);
    }, undefined, rej);
  });
}

// quality: 'hi' or 'lo'. onProgress(fraction)
export async function loadAssets(folder, aniso, onProgress) {
  anisotropy = aniso;
  const jobs = [];
  for (const s of SURFACES) for (const k of ['c', 'n', 'm']) jobs.push({ s, k, url: `tex/${folder}/${s}_${k}.webp` });
  for (const s of SPRITES) jobs.push({ sprite: s, url: `tex/fx/${s}.webp` });
  total = jobs.length; loaded = 0;
  let failed = 0;
  const run = async j => {
    try {
      const u = await fetchBlobURL(j.url);
      const t = await texFromURL(u, j.k === 'c' || !!j.sprite);
      if (j.sprite) { t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; SPR[j.sprite] = t; }
      else (TEX[j.s] = TEX[j.s] || {})[j.k] = t;
    } catch (e) { failed++; }
    loaded++; onProgress && onProgress(loaded / total);
  };
  // a few at a time so the progress bar moves steadily on phones
  const queue = jobs.slice();
  await Promise.all(Array.from({ length: 6 }, async () => { while (queue.length) await run(queue.shift()); }));
  return failed;
}

// meters per texture tile for world-projected UVs
const SCALE = { concrete: 3, asphalt: 4, brick: 2.4, plaster: 2.5, woodfloor: 3, woodrough: 1.2, rustpaint: 2, corrugated: 2,
  tiles: 2, dirt: 4, grass: 4, gravel: 2.5, skin: 0.6, cloth: 0.6, denim: 0.6, gunmetal: 0.25, polymer: 0.25, gunwood: 0.4, leather: 0.4, canvas: 1 };

const cache = new Map();
// mat('brick') or mat('rustpaint', {color:'#..'}) — returns a shared MeshStandardMaterial
export function mat(surface, o = {}) {
  const key = surface + JSON.stringify(o);
  if (cache.has(key)) return cache.get(key);
  const t = TEX[surface] || {};
  const m = new THREE.MeshStandardMaterial({
    map: t.c || null, normalMap: t.n || null, aoMap: t.m || null, roughnessMap: t.m || null, metalnessMap: t.m || null,
    color: o.color !== undefined ? new THREE.Color(o.color) : new THREE.Color(0xffffff),
    roughness: o.roughness ?? 1, metalness: t.m ? (o.metalness ?? 1) : (o.metalness ?? 0),
    aoMapIntensity: o.ao ?? 0.85, envMapIntensity: o.env ?? 0.6,
    normalScale: new THREE.Vector2(o.ns ?? 1, o.ns ?? 1),
    side: o.side ?? THREE.FrontSide, vertexColors: !!o.vc,
    emissive: o.emissive ? new THREE.Color(o.emissive) : new THREE.Color(0), emissiveIntensity: o.ei ?? 1,
    transparent: !!o.transparent, opacity: o.opacity ?? 1,
  });
  if (!t.c) { // assets missing: plain colours so the game still runs
    const plain = { concrete: 0x77746e, asphalt: 0x3e3e40, brick: 0x7c3a28, plaster: 0x8c9684, woodfloor: 0x5e3c22, woodrough: 0x6a5642,
      rustpaint: 0x4a5a4f, corrugated: 0x80848a, tiles: 0xb8bab4, dirt: 0x4a3a2a, grass: 0x34401f, gravel: 0x6b675f, skin: 0x7e8370,
      cloth: 0xbbbbbb, denim: 0xc8ccd4, gunmetal: 0x2c2e31, polymer: 0x26272a, gunwood: 0x5e2e15, leather: 0xaaa49a, canvas: 0xb8b2a6 }[surface] ?? 0x888888;
    if (o.color === undefined) m.color.setHex(plain);
    m.roughness = o.roughness ?? 0.85; m.metalness = o.metalness ?? 0;
  }
  m.userData.ts = o.scale ?? SCALE[surface] ?? 2;
  m.userData.surface = surface;
  cache.set(key, m);
  return m;
}
// a plain material for glass, lights, emissive bits
export function plain(o) {
  const key = 'plain' + JSON.stringify(o);
  if (cache.has(key)) return cache.get(key);
  const m = new THREE.MeshStandardMaterial({ color: o.color ?? 0xffffff, roughness: o.roughness ?? 0.5, metalness: o.metalness ?? 0,
    emissive: o.emissive ?? 0, emissiveIntensity: o.ei ?? 1, transparent: !!o.transparent, opacity: o.opacity ?? 1,
    side: o.side ?? THREE.FrontSide, depthWrite: o.depthWrite ?? true, envMapIntensity: o.env ?? 1 });
  m.userData.ts = 1;
  cache.set(key, m);
  return m;
}
export const hasTextures = () => !!(TEX.concrete && TEX.concrete.c);
