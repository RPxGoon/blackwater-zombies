// All the game's data in one place: guns, zombies, perks, power-ups, unlocks.

// cls: pistol smg ar shotgun lmg sniper special
// dmg per pellet, hs head multiplier, rpm, auto, mag, res reserve, rl reload s, sp hip spread (rad), asp ads spread,
// rc recoil (rad), pel pellets, rng range m, fov ads fov, ads seconds to aim, mv move speed factor
export const WEAPONS = {
  vigil:   { name: 'Vigil P9', cls: 'pistol', dmg: 48, hs: 2.6, rpm: 400, auto: 0, mag: 12, res: 96, rl: 1.4, sp: .016, asp: .002, rc: .024, pel: 1, rng: 90, fov: 62, ads: .14, mv: 1.0, cost: 500, model: 'pistol', snd: 'pistol', start: 1, desc: 'Reliable 9 mm sidearm. Quick to aim, quick to reload.' },
  warden:  { name: 'Warden .45', cls: 'pistol', dmg: 92, hs: 2.4, rpm: 300, auto: 0, mag: 8, res: 72, rl: 1.6, sp: .02, asp: .003, rc: .04, pel: 1, rng: 90, fov: 60, ads: .15, mv: 1.0, cost: 600, model: 'pistol45', snd: 'pistol45', start: 5, desc: 'Heavy .45 that drops walkers in a few rounds.' },
  viper:   { name: 'Viper MP', cls: 'pistol', dmg: 38, hs: 2.2, rpm: 950, auto: 1, mag: 24, res: 168, rl: 1.6, sp: .03, asp: .012, rc: .012, pel: 1, rng: 60, fov: 62, ads: .14, mv: 1.0, cost: 800, model: 'machinepistol', snd: 'smg', start: 12, desc: 'Full-auto machine pistol. Empties fast.' },
  kestrel: { name: 'Kestrel 870', cls: 'shotgun', dmg: 44, hs: 1.5, rpm: 72, auto: 0, mag: 6, res: 48, rl: 2.6, sp: .075, asp: .055, rc: .08, pel: 8, rng: 40, fov: 60, ads: .2, mv: .95, cost: 500, model: 'pump', snd: 'shotgun', falloff: 1, shellReload: 1, desc: 'Pump shotgun. Brutal up close.' },
  mauler:  { name: 'Mauler AS-12', cls: 'shotgun', dmg: 40, hs: 1.5, rpm: 240, auto: 1, mag: 12, res: 72, rl: 3.0, sp: .08, asp: .06, rc: .06, pel: 8, rng: 35, fov: 60, ads: .24, mv: .9, model: 'autoshotgun', snd: 'shotgun', falloff: 1, box: 1, desc: 'Drum-fed automatic shotgun.' },
  hatchet: { name: 'Hatchet SMG', cls: 'smg', dmg: 40, hs: 2.2, rpm: 820, auto: 1, mag: 32, res: 224, rl: 2.0, sp: .032, asp: .009, rc: .013, pel: 1, rng: 70, fov: 56, ads: .16, mv: 1.0, cost: 1000, model: 'smg', snd: 'smg', desc: 'Compact SMG with a steady rate of fire.' },
  wasp:    { name: 'Wasp PDW', cls: 'smg', dmg: 34, hs: 2.3, rpm: 1050, auto: 1, mag: 40, res: 240, rl: 2.1, sp: .03, asp: .008, rc: .01, pel: 1, rng: 70, fov: 56, ads: .15, mv: 1.02, cost: 1200, model: 'pdw', snd: 'pdw', desc: 'Bullpup PDW. Very fast, very light.' },
  ranger:  { name: 'Ranger AR', cls: 'ar', dmg: 64, hs: 2.4, rpm: 650, auto: 1, mag: 30, res: 210, rl: 2.3, sp: .026, asp: .003, rc: .016, pel: 1, rng: 120, fov: 48, ads: .2, mv: .96, cost: 1400, model: 'rifle', snd: 'rifle', sight: 'dot', desc: 'Assault rifle with a red-dot sight.' },
  talon:   { name: 'Talon BR', cls: 'ar', dmg: 150, hs: 2.6, rpm: 380, auto: 0, mag: 20, res: 140, rl: 2.5, sp: .022, asp: .002, rc: .03, pel: 1, rng: 150, fov: 40, ads: .22, mv: .94, cost: 1600, model: 'battlerifle', snd: 'battle', sight: 'acog', pierce: 1, desc: 'Semi-auto battle rifle. Hits through two bodies.' },
  brick:   { name: 'Brickhouse LMG', cls: 'lmg', dmg: 85, hs: 2.2, rpm: 620, auto: 1, mag: 100, res: 400, rl: 4.2, sp: .04, asp: .012, rc: .014, pel: 1, rng: 120, fov: 50, ads: .32, mv: .85, model: 'lmg', snd: 'lmg', box: 1, pierce: 1, desc: 'Belt-fed machine gun. Hold the line.' },
  longshot:{ name: 'Longshot .338', cls: 'sniper', dmg: 800, hs: 3, rpm: 48, auto: 0, mag: 5, res: 40, rl: 3.0, sp: .07, asp: 0, rc: .07, pel: 1, rng: 220, fov: 22, ads: .3, mv: .88, model: 'sniper', snd: 'sniper', scope: 1, pierce: 4, bolt: 1, box: 1, desc: 'Bolt-action rifle. Punches through a whole line.' },
  judge:   { name: 'Judge .50', cls: 'pistol', dmg: 280, hs: 3, rpm: 160, auto: 0, mag: 6, res: 54, rl: 2.4, sp: .014, asp: .002, rc: .09, pel: 1, rng: 100, fov: 56, ads: .18, mv: 1, model: 'revolver', snd: 'revolver', pierce: 2, box: 1, desc: 'Hand cannon. Every shot counts.' },
  ember:   { name: 'Ember Launcher', cls: 'special', dmg: 300, hs: 1, rpm: 120, auto: 0, mag: 6, res: 36, rl: 2.8, sp: .01, asp: .002, rc: .04, pel: 1, rng: 100, fov: 54, ads: .2, mv: .92, model: 'launcher', snd: 'launcher', blast: 4, blastDmg: 1200, box: 1, desc: 'Lobs incendiary grenades. Keep your distance.' },
  arc:     { name: 'Arc Coil', cls: 'special', dmg: 2000, hs: 1, rpm: 110, auto: 0, mag: 4, res: 24, rl: 2.6, sp: .005, asp: .002, rc: .035, pel: 1, rng: 70, fov: 56, ads: .2, mv: 1, model: 'arc', snd: 'arc', chain: 6, box: 1, rare: 1, desc: 'Experimental coil gun. Lightning jumps between targets.' },
};
export const WEAPON_ORDER = ['vigil', 'warden', 'viper', 'kestrel', 'mauler', 'hatchet', 'wasp', 'ranger', 'talon', 'brick', 'longshot', 'judge', 'ember', 'arc'];

// Forge upgrade: what changes when a gun is forged.
export const FORGE = { cost: 5000, dmg: 2.1, mag: 1.5, res: 1.6, prefix: 'Forged ' };

export const ZOMBIES = {
  walker:  { hp: 1, speed: [1.05, 1.5], dmg: 45, size: 1, pts: 1, from: 1, weight: 10 },
  runner:  { hp: 1, speed: [3.9, 4.6], dmg: 40, size: 0.98, pts: 1, from: 3, weight: 4 },
  crawler: { hp: .6, speed: [1.2, 1.5], dmg: 30, size: 1, pts: 1, from: 5, weight: 2 },
  bloater: { hp: 2.3, speed: [0.95, 1.15], dmg: 60, size: 1.12, pts: 2, from: 4, weight: 1.6, explode: 1 },
  screamer:{ hp: 1.2, speed: [2.2, 2.6], dmg: 35, size: 1.05, pts: 2, from: 8, weight: 1, scream: 1 },
  brute:   { hp: 4.2, speed: [1.7, 2.1], dmg: 95, size: 1.32, pts: 3, from: 6, weight: 0.9, smash: 1 },
};

export const PERKS = {
  iron:   { name: 'Ironhide Tonic', cost: 2500, desc: 'Take far more hits before you go down.', color: '#c0392b' },
  quick:  { name: 'Quickhand Brew', cost: 2000, desc: 'Reload almost twice as fast.', color: '#27ae60' },
  swift:  { name: 'Swiftstep Soda', cost: 2000, desc: 'Move and aim faster.', color: '#f1c40f' },
  dead:   { name: 'Deadeye Draught', cost: 2500, desc: 'Headshots hit 60 percent harder.', color: '#8e44ad' },
  wind:   { name: 'Second Wind', cost: 1500, desc: 'Get back up once when you go down.', color: '#2e86de' },
};

export const POWERUPS = {
  ammo:  { name: 'Full Supply', color: '#ffd34d', desc: 'Ammo refilled' },
  dbl:   { name: 'Double Cash', color: '#7cff6b', desc: 'Double points for 30 seconds', time: 30 },
  insta: { name: 'One Hit', color: '#ff5a5a', desc: 'One-hit kills for 30 seconds', time: 30 },
  nuke:  { name: 'Cleanse', color: '#ffffff', desc: 'Every zombie burned', pts: 400 },
  wood:  { name: 'Rebuild', color: '#c8995a', desc: 'Every barricade rebuilt', pts: 200 },
};

export const CRATE_COST = 950;

// ---- progression ----
export const MAX_LEVEL = 55;
export const xpForLevel = l => Math.round(600 + (l - 1) * 260 + Math.pow(l - 1, 1.6) * 20); // xp to go from l to l+1
export const XP = { kill: 15, head: 10, melee: 15, round: 60, door: 50, perk: 25, crate: 10, forge: 100 };

export const OUTFITS = {
  survivor: { name: 'Survivor', lvl: 1, shirt: '#4a5a3c', pants: '#3a3f4a', jacket: '#5a4632', glove: '#2b2520', desc: 'Field jacket and work boots.' },
  dock:     { name: 'Dock Worker', lvl: 3, shirt: '#d9761c', pants: '#2f3d52', jacket: '#d9761c', glove: '#a08050', vest: '#e8d23a', desc: 'Hi-vis vest, still smells of diesel.' },
  riot:     { name: 'Riot Cop', lvl: 8, shirt: '#1d232e', pants: '#1d232e', jacket: '#232b38', glove: '#141414', armor: '#30343a', desc: 'Blue-black riot gear.' },
  hazmat:   { name: 'Hazmat', lvl: 14, shirt: '#d8c13a', pants: '#d8c13a', jacket: '#d8c13a', glove: '#2a2a2a', desc: 'Sealed yellow suit. Breathe easy.' },
  nightops: { name: 'Night Ops', lvl: 20, shirt: '#16181b', pants: '#1b1d20', jacket: '#1f2226', glove: '#0f0f10', armor: '#25292d', desc: 'Matte black plate carrier.' },
  ranger:   { name: 'Forest Ranger', lvl: 28, shirt: '#566b3a', pants: '#4b4433', jacket: '#3d4a2b', glove: '#3a2d20', desc: 'Woodland camo and a long knife.' },
  bone:     { name: 'Bone Collector', lvl: 36, shirt: '#2a2422', pants: '#2a2422', jacket: '#3b3330', glove: '#d8d0bc', bones: 1, desc: 'Wears what the horde left behind.' },
  gilded:   { name: 'Gilded', lvl: 45, shirt: '#151515', pants: '#151515', jacket: '#1a1a1a', glove: '#c8a040', gold: 1, desc: 'Black and gold for the last one standing.' },
};
export const HEADGEAR = {
  none:   { name: 'None', lvl: 1 },
  beanie: { name: 'Beanie', lvl: 1, color: '#3b3b36' },
  cap:    { name: 'Ball Cap', lvl: 2, color: '#2d3a4d' },
  hardhat:{ name: 'Hard Hat', lvl: 7, color: '#e0b020' },
  helmet: { name: 'Combat Helmet', lvl: 16, color: '#3d4430' },
  riot:   { name: 'Riot Helmet', lvl: 22, color: '#1d232e' },
  crown:  { name: 'Iron Crown', lvl: 50, color: '#b08d3a' },
};
export const FACEWEAR = {
  none:    { name: 'None', lvl: 1 },
  bandana: { name: 'Bandana', lvl: 1, color: '#7a1f1a' },
  gasmask: { name: 'Gas Mask', lvl: 5, color: '#2a2c2a' },
  balaclava:{ name: 'Balaclava', lvl: 12, color: '#1c1c1c' },
  skull:   { name: 'Skull Mask', lvl: 24, color: '#d8d0bc' },
  visor:   { name: 'Night Visor', lvl: 32, color: '#202428' },
};
export const BACKGEAR = {
  none:     { name: 'None', lvl: 1 },
  pack:     { name: 'Backpack', lvl: 16, color: '#4a4230' },
  machete:  { name: 'Machete', lvl: 18, color: '#555' },
  radio:    { name: 'Field Radio', lvl: 26, color: '#3a3f33' },
  tank:     { name: 'Fuel Tank', lvl: 40, color: '#8a2b1f' },
};

export const CAMOS = [
  { id: 'none', name: 'Factory', kills: 0 },
  { id: 'woodland', name: 'Woodland', kills: 50 },
  { id: 'urban', name: 'Urban Digital', kills: 150 },
  { id: 'tiger', name: 'Desert Tiger', kills: 300 },
  { id: 'crimson', name: 'Crimson', kills: 500 },
  { id: 'bone', name: 'Bone', kills: 800 },
  { id: 'gold', name: 'Gold', kills: 1200 },
  { id: 'obsidian', name: 'Obsidian', kills: 2000 },
];

// Level rewards for the level-up screen; outfits and gear carry their own lvl too.
export const PERKS_LEVEL = { startBonus: 40 }; // at level 40: start with 750 extra points
export const TITLES = [
  [1, 'Fresh Meat'], [5, 'Survivor'], [10, 'Scavenger'], [15, 'Barricader'], [20, 'Horde Breaker'],
  [25, 'Night Walker'], [30, 'Veteran'], [35, 'Gravekeeper'], [40, 'Warlord'], [45, 'Unkillable'], [50, 'Last Stand'],
];
export const titleFor = l => { let t = TITLES[0][1]; for (const [lv, n] of TITLES) if (l >= lv) t = n; return t; };

export const DEFAULT_SETTINGS = {
  quality: 'auto', fov: 80, sens: 1, adsSens: 0.75, invertY: false, touchSens: 1, touchSize: 1,
  master: 0.8, sfx: 1, music: 0.55, brightness: 1, fps: false, damageNumbers: true, hitmarkers: true,
  crosshair: 'dynamic', flashlight: true, motionBlur: false, shake: 1,
};
