// Procedural sound: every effect is synthesised, so nothing has to be downloaded.
import { rand } from './util.js';

let AC = null, master = null, sfxBus = null, musicBus = null, NB = null, verb = null, verbIn = null;
const vol = { master: 0.8, sfx: 1, music: 0.55 };

export function audioInit() {
  if (AC) { if (AC.state === 'suspended') AC.resume().catch(() => {}); return; }
  try {
    AC = new (window.AudioContext || window.webkitAudioContext)();
    master = AC.createGain(); master.gain.value = vol.master;
    const comp = AC.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4;
    master.connect(comp); comp.connect(AC.destination);
    sfxBus = AC.createGain(); sfxBus.gain.value = vol.sfx; sfxBus.connect(master);
    musicBus = AC.createGain(); musicBus.gain.value = vol.music; musicBus.connect(master);
    NB = AC.createBuffer(1, AC.sampleRate * 2, AC.sampleRate);
    const d = NB.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    // small room reverb from decaying noise
    const len = AC.sampleRate * 1.6, ir = AC.createBuffer(2, len, AC.sampleRate);
    for (let c = 0; c < 2; c++) { const b = ir.getChannelData(c); for (let i = 0; i < len; i++) b[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2); }
    verb = AC.createConvolver(); verb.buffer = ir; verbIn = AC.createGain(); verbIn.gain.value = 0.22;
    verbIn.connect(verb); verb.connect(sfxBus);
  } catch (e) { AC = null; }
}
export function setVolumes(s) {
  vol.master = s.master; vol.sfx = s.sfx; vol.music = s.music;
  if (!AC) return;
  master.gain.value = s.master; sfxBus.gain.value = s.sfx; musicBus.gain.value = s.music;
}
export const audioReady = () => !!AC;

function out(node, pan, wet) {
  let n = node;
  if (pan && AC.createStereoPanner) { const p = AC.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan)); n.connect(p); n = p; }
  n.connect(sfxBus);
  if (wet) { const w = AC.createGain(); w.gain.value = wet; n.connect(w); w.connect(verbIn); }
}
function env(g, t, v, a, len) {
  g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + a); g.gain.exponentialRampToValueAtTime(0.0006, t + a + len);
}
function noise(len, f0, f1, v, o = {}) {
  if (!AC) return;
  const t = AC.currentTime + (o.delay || 0), s = AC.createBufferSource(); s.buffer = NB; s.playbackRate.value = o.rate || 1;
  const f = AC.createBiquadFilter(); f.type = o.type || 'lowpass'; f.Q.value = o.q ?? 0.7;
  f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + len);
  const g = AC.createGain(); env(g, t, v, o.a ?? 0.002, len);
  s.connect(f); f.connect(g); out(g, o.pan, o.wet ?? 0.4);
  s.start(t, Math.random() * 1.5); s.stop(t + len + 0.1);
}
function tone(f0, f1, len, v, type = 'sine', o = {}) {
  if (!AC) return;
  const t = AC.currentTime + (o.delay || 0), osc = AC.createOscillator(); osc.type = type;
  osc.frequency.setValueAtTime(f0, t); osc.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + len);
  const g = AC.createGain(); env(g, t, v, o.a ?? 0.003, len);
  let n = osc;
  if (o.lp) { const f = AC.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = o.lp; osc.connect(f); n = f; }
  n.connect(g); out(g, o.pan, o.wet ?? 0.25);
  osc.start(t); osc.stop(t + len + 0.1);
}

// gun voices: crack (noise band), body (low thump), tail (reverb)
const GUN = {
  pistol:   { c: [3200, 0.09, .55], b: [140, 0.12, .5], tail: .35 },
  pistol45: { c: [2400, 0.12, .65], b: [110, 0.16, .65], tail: .45 },
  smg:      { c: [3600, 0.07, .45], b: [150, 0.09, .4], tail: .3 },
  pdw:      { c: [4200, 0.06, .42], b: [170, 0.08, .35], tail: .28 },
  rifle:    { c: [2600, 0.11, .62], b: [95, 0.14, .6], tail: .5 },
  battle:   { c: [2200, 0.14, .7], b: [80, 0.2, .75], tail: .6 },
  lmg:      { c: [2000, 0.13, .62], b: [75, 0.18, .7], tail: .55 },
  shotgun:  { c: [1600, 0.22, .85], b: [62, 0.28, .9], tail: .7 },
  sniper:   { c: [1800, 0.3, .9], b: [55, 0.4, 1], tail: .9 },
  revolver: { c: [1900, 0.22, .85], b: [70, 0.3, .9], tail: .8 },
};
export const SFX = {
  gun(id, forged) {
    if (!AC) return;
    if (id === 'launcher') { noise(0.25, 900, 200, .5); tone(160, 60, 0.2, .5); return; }
    if (id === 'arc') { tone(1800, 200, 0.4, .22, 'sawtooth', { lp: 4000 }); noise(0.45, 7000, 900, .35, { type: 'bandpass', q: 1.5 }); tone(60, 40, .3, .4); return; }
    const g = GUN[id] || GUN.rifle, r = rand(0.92, 1.08);
    noise(g.c[1], g.c[0] * r, 300, g.c[2], { wet: g.tail });
    noise(g.c[1] * 0.5, 9000, 4000, g.c[2] * 0.35, { type: 'highpass', wet: 0 });
    tone(g.b[0] * r, 30, g.b[1], g.b[2], 'sine', { wet: 0.2 });
    if (forged) tone(700, 1400, 0.12, .12, 'triangle');
  },
  dry: () => tone(1700, 1600, 0.03, .14, 'square', { wet: 0 }),
  mag: (d = 0) => { noise(0.05, 2500, 1500, .35, { type: 'bandpass', q: 3, delay: d, wet: .1 }); tone(420, 380, 0.05, .1, 'square', { delay: d, lp: 1500 }); },
  bolt: (d = 0) => { noise(0.07, 3000, 1200, .4, { type: 'bandpass', q: 2, delay: d, wet: .1 }); noise(0.06, 2000, 900, .3, { type: 'bandpass', q: 2, delay: d + 0.12 }); },
  shell: (d = 0) => { noise(0.06, 1800, 900, .3, { type: 'bandpass', q: 2.5, delay: d }); },
  casing: () => { const f = rand(3800, 5200); tone(f, f * 0.98, 0.05, .03, 'sine', { delay: rand(.25, .4), wet: 0 }); tone(f * 1.3, f * 1.28, 0.04, .02, 'sine', { delay: rand(.45, .6), wet: 0 }); },
  hit: () => tone(2100, 1900, 0.03, .07, 'square', { wet: 0 }),
  head: () => { tone(2600, 2400, 0.04, .1, 'square', { wet: 0 }); noise(0.07, 2500, 700, .2); },
  flesh: () => noise(0.09, 900, 200, .3, { q: 2 }),
  kill: () => noise(0.2, 700, 100, .25),
  gore: () => { noise(0.3, 600, 80, .5); noise(0.15, 2000, 400, .25, { type: 'bandpass', delay: .02 }); },
  hurt: () => { noise(0.25, 500, 90, .55, { wet: 0 }); tone(150, 70, 0.25, .3, 'sawtooth', { lp: 900, wet: 0 }); },
  heart: () => { tone(60, 40, 0.12, .5, 'sine', { wet: 0 }); tone(55, 38, 0.12, .4, 'sine', { delay: .2, wet: 0 }); },
  buy: () => { tone(1046, 1046, 0.12, .16, 'triangle'); tone(1568, 1568, 0.22, .16, 'triangle', { delay: .09 }); },
  deny: () => tone(180, 140, 0.2, .2, 'square', { lp: 800 }),
  board: () => { noise(0.12, 1800, 500, .45, { type: 'bandpass', q: 1.5 }); tone(140, 90, 0.1, .3); },
  crack: (pan) => { noise(0.25, 2600, 300, .5, { type: 'bandpass', q: 1.2, pan }); tone(90, 50, .15, .25, 'sine', { pan }); },
  boom: (big = 1) => { noise(1.4 * big, 1500, 35, .95); tone(85, 25, 1 * big, .8); noise(0.3, 4000, 800, .3, { type: 'bandpass' }); },
  knife: () => noise(0.14, 4000, 900, .32, { type: 'bandpass', q: 1 }),
  step: (surf, v = 1) => { const f = surf === 'wood' ? 600 : surf === 'metal' ? 1600 : surf === 'grass' ? 900 : 1100;
    noise(0.07, f * rand(.9, 1.1), f * .4, .07 * v, { type: 'bandpass', q: 1.2, wet: .1 }); if (surf === 'metal') tone(rand(300, 400), 250, .08, .02 * v); },
  land: () => noise(0.12, 700, 120, .3),
  jump: () => noise(0.08, 1200, 400, .12),
  round: () => {
    if (!AC) return;
    [0, .55, 1.1].forEach((d, i) => tone([110, 104, 98][i], [109, 103, 92][i], 1.4, .18, 'sawtooth', { delay: d, lp: 900, wet: .6 }));
    tone(55, 50, 2.6, .32, 'triangle', { wet: .5 }); noise(2.5, 300, 60, .2, { a: .8, wet: .8 });
  },
  roundEnd: () => { tone(220, 218, 1.6, .12, 'triangle', { wet: .7 }); tone(277, 275, 1.6, .1, 'triangle', { delay: .25, wet: .7 }); tone(330, 328, 1.8, .1, 'triangle', { delay: .5, wet: .7 }); },
  bloodmoon: () => { tone(48, 40, 4, .4, 'sawtooth', { lp: 300, wet: .8, a: 1 }); tone(72, 60, 4, .2, 'sawtooth', { lp: 400, wet: .8, a: 1.5 }); noise(4, 200, 40, .3, { a: 1.5, wet: 1 }); },
  power: () => [523, 659, 784, 1046].forEach((f, i) => tone(f, f, .2, .13, 'square', { delay: i * .07, lp: 3000 })),
  perk: () => { noise(.5, 800, 200, .2, { type: 'bandpass', q: 3 }); [392, 523, 659, 784].forEach((f, i) => tone(f, f * 1.01, .35, .12, 'triangle', { delay: .3 + i * .1 })); },
  forge: () => { tone(80, 40, 2.4, .5, 'sawtooth', { lp: 600, wet: .8 }); noise(2.2, 3000, 200, .35, { a: .3, wet: .8 }); [523, 784, 1046, 1568].forEach((f, i) => tone(f, f, .5, .1, 'triangle', { delay: 1.6 + i * .12, wet: .6 })); },
  crate: () => { for (let i = 0; i < 12; i++) tone(600 + i * 55, 600 + i * 55, .09, .07, 'triangle', { delay: i * .22, wet: .5 }); },
  crateLaugh: () => { for (let i = 0; i < 4; i++) tone(180 - i * 15, 140 - i * 15, .25, .2, 'sawtooth', { delay: i * .22, lp: 1200, wet: .7 }); },
  door: () => { noise(1, 400, 60, .5, { wet: .6 }); tone(70, 50, 1, .3, 'sawtooth', { lp: 300 }); },
  thunder: (d = 0) => { noise(3.5, 600, 30, .7, { a: .05, delay: d, wet: 1 }); noise(1.2, 2500, 200, .25, { delay: d, wet: .8 }); },
  pickup: () => { tone(880, 1320, .12, .12, 'triangle'); },
  levelup: () => [392, 523, 659, 784, 1046].forEach((f, i) => tone(f, f, .5, .1, 'triangle', { delay: i * .09, wet: .6 })),
  ui: () => tone(1400, 1300, .03, .05, 'sine', { wet: 0 }),
  uiHover: () => tone(2400, 2300, .015, .02, 'sine', { wet: 0 }),
  scream: (vv = 1) => { tone(900, 500, 1.1, .16 * vv, 'sawtooth', { lp: 2500, wet: .7 }); tone(1200, 640, 1.1, .1 * vv, 'square', { lp: 2000, wet: .7 }); noise(1, 3000, 1000, .15 * vv, { type: 'bandpass', q: 3 }); },
  zap: () => { noise(.25, 8000, 2000, .3, { type: 'bandpass', q: 1 }); tone(2400, 300, .2, .1, 'sawtooth'); },
  groan(v, low, pan) {
    if (!AC) return;
    const t = AC.currentTime, o = AC.createOscillator(), l = AC.createOscillator(), lg = AC.createGain(), f = AC.createBiquadFilter(), g = AC.createGain();
    const b = low ? rand(45, 60) : rand(70, 115), len = rand(0.8, 1.7);
    o.type = 'sawtooth'; o.frequency.setValueAtTime(b, t); o.frequency.linearRampToValueAtTime(b * rand(0.65, 1.2), t + len);
    l.frequency.value = rand(5, 10); lg.gain.value = b * 0.14; l.connect(lg); lg.connect(o.frequency);
    f.type = 'bandpass'; f.frequency.value = rand(320, 750); f.Q.value = 2.6;
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.32 * v, t + 0.18); g.gain.exponentialRampToValueAtTime(0.0006, t + len);
    o.connect(f); f.connect(g); out(g, pan, .5);
    o.start(t); l.start(t); o.stop(t + len + .1); l.stop(t + len + .1);
  },
};

// ---- ambience and music ----
let amb = null, mus = null;
export function ambience(kind) { // rain / wind / hum
  if (!AC) return;
  stopAmbience();
  const s = AC.createBufferSource(); s.buffer = NB; s.loop = true;
  const f = AC.createBiquadFilter(); const g = AC.createGain();
  if (kind === 'rain') { f.type = 'highpass'; f.frequency.value = 900; g.gain.value = 0.09; }
  else if (kind === 'wind') { f.type = 'bandpass'; f.frequency.value = 350; f.Q.value = 0.6; g.gain.value = 0.12; }
  else { f.type = 'lowpass'; f.frequency.value = 200; g.gain.value = 0.08; }
  s.connect(f); f.connect(g); g.connect(sfxBus); s.start();
  const lfo = AC.createOscillator(), lg = AC.createGain(); lfo.frequency.value = 0.07; lg.gain.value = g.gain.value * 0.4; lfo.connect(lg); lg.connect(g.gain); lfo.start();
  amb = [s, lfo];
}
export function stopAmbience() { if (amb) { amb.forEach(n => { try { n.stop(); } catch (e) {} }); amb = null; } }

// slow dark pad; 'menu' is calmer, 'game' darker and pulsing, 'blood' adds a heartbeat drone
export function music(kind) {
  if (!AC) return;
  stopMusic();
  const t = AC.currentTime, nodes = [], g = AC.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(kind === 'menu' ? 0.22 : 0.14, t + 3);
  const f = AC.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = kind === 'menu' ? 900 : 600; f.Q.value = 3;
  const lf = AC.createOscillator(), lfg = AC.createGain(); lf.frequency.value = 0.05; lfg.gain.value = 350; lf.connect(lfg); lfg.connect(f.frequency); lf.start(); nodes.push(lf);
  const notes = kind === 'blood' ? [36.7, 43.65, 55, 73.4] : kind === 'menu' ? [55, 65.4, 82.4, 98, 110] : [49, 58.3, 73.4, 87.3];
  for (const n of notes) for (const det of [-6, 5]) {
    const o = AC.createOscillator(); o.type = 'sawtooth'; o.frequency.value = n; o.detune.value = det + rand(-3, 3);
    const og = AC.createGain(); og.gain.value = 0.11; o.connect(og); og.connect(f); o.start(); nodes.push(o);
  }
  f.connect(g); g.connect(musicBus);
  if (verb) { const w = AC.createGain(); w.gain.value = 0.6; g.connect(w); w.connect(verbIn); }
  // slow bell motif
  let alive = true; const bell = () => { if (!alive || !AC) return; const base = notes[Math.floor(Math.random() * notes.length)] * 8;
    const o = AC.createOscillator(), og = AC.createGain(), tt = AC.currentTime; o.type = 'sine'; o.frequency.value = base;
    og.gain.setValueAtTime(0.0001, tt); og.gain.linearRampToValueAtTime(kind === 'menu' ? 0.05 : 0.03, tt + 0.02); og.gain.exponentialRampToValueAtTime(0.0001, tt + 4);
    o.connect(og); og.connect(musicBus); if (verbIn) og.connect(verbIn); o.start(tt); o.stop(tt + 4.2);
    mus && (mus.timer = setTimeout(bell, rand(2500, 6000))); };
  mus = { nodes, g, stop: () => { alive = false; } };
  mus.timer = setTimeout(bell, 1500);
}
export function stopMusic() {
  if (!mus || !AC) return;
  const m = mus; mus = null; m.stop(); clearTimeout(m.timer);
  const t = AC.currentTime; m.g.gain.cancelScheduledValues(t); m.g.gain.setValueAtTime(m.g.gain.value, t); m.g.gain.linearRampToValueAtTime(0.0001, t + 1.2);
  setTimeout(() => m.nodes.forEach(n => { try { n.stop(); } catch (e) {} }), 1400);
}
