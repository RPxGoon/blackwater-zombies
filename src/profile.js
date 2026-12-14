// The player's career: XP, level, unlocks, stats, loadout and settings.
// Saved on this device, and in the page's own storage when the viewer is signed in.
// Clans and the leaderboard live in shared docs that everyone who can open the game can read.
import { store, clamp } from './util.js';
import { WEAPONS, WEAPON_ORDER, OUTFITS, HEADGEAR, FACEWEAR, BACKGEAR, CAMOS, MAX_LEVEL, xpForLevel, DEFAULT_SETTINGS, PERKS_LEVEL } from './config.js';
import { MAPS, MAP_ORDER } from './maps.js';

const KEY = 'bw2-profile';
const STAT_KEYS = ['games', 'kills', 'heads', 'melee', 'downs', 'rounds', 'time', 'shots', 'hits', 'doors', 'perks', 'crates', 'forged', 'boards', 'powerups', 'dismember', 'earned', 'grenadeKills', 'xp'];

export function blankProfile() {
  const stats = {}; for (const k of STAT_KEYS) stats[k] = 0;
  return {
    v: 2, callsign: '', xp: 0, stats, best: {}, wk: {},
    loadout: { weapon: 'vigil', outfit: 'survivor', head: 'beanie', face: 'none', back: 'none', camos: {} },
    settings: { ...DEFAULT_SETTINGS }, clan: '', seenLevel: 1, updated: 0,
  };
}
function sanitize(p) {
  const b = blankProfile();
  if (!p || typeof p !== 'object') return b;
  const o = { ...b, ...p };
  o.stats = { ...b.stats }; for (const k of STAT_KEYS) o.stats[k] = Number(p.stats && p.stats[k]) || 0;
  o.best = typeof p.best === 'object' && p.best ? { ...p.best } : {};
  o.wk = typeof p.wk === 'object' && p.wk ? { ...p.wk } : {};
  o.loadout = { ...b.loadout, ...(p.loadout || {}), camos: { ...((p.loadout && p.loadout.camos) || {}) } };
  o.settings = { ...DEFAULT_SETTINGS, ...(p.settings || {}) };
  o.xp = Math.max(0, Number(p.xp) || 0);
  o.callsign = String(p.callsign || '').slice(0, 16);
  o.clan = String(p.clan || '');
  return o;
}

// level from total xp
export function levelInfo(xp) {
  let l = 1, rest = xp;
  while (l < MAX_LEVEL && rest >= xpForLevel(l)) { rest -= xpForLevel(l); l++; }
  const need = l < MAX_LEVEL ? xpForLevel(l) : 1;
  return { level: l, into: l < MAX_LEVEL ? rest : 1, need, frac: l < MAX_LEVEL ? rest / need : 1 };
}

// everything that unlocks by level, for the level-up screen and the locks in menus
export function rewardsAt(level) {
  const r = [];
  for (const id of WEAPON_ORDER) if (WEAPONS[id].start === level) r.push({ kind: 'Starting gun', name: WEAPONS[id].name });
  for (const id of MAP_ORDER) if (MAPS[id].lvl === level) r.push({ kind: 'Map', name: MAPS[id].name });
  for (const [id, d] of Object.entries(OUTFITS)) if (d.lvl === level) r.push({ kind: 'Outfit', name: d.name });
  for (const [set, kind] of [[HEADGEAR, 'Headgear'], [FACEWEAR, 'Face'], [BACKGEAR, 'Back']]) for (const [id, d] of Object.entries(set)) if (id !== 'none' && d.lvl === level) r.push({ kind, name: d.name });
  if (level === PERKS_LEVEL.startBonus) r.push({ kind: 'Bonus', name: 'Start every match with 750 extra points' });
  return r;
}

export class Profile {
  constructor() {
    this.p = sanitize(store(KEY));
    this.db = null; this.uid = null; this.online = false; this.listeners = new Set();
    this.saveT = null;
  }
  get data() { return this.p; }
  get level() { return levelInfo(this.p.xp).level; }
  get settings() { return this.p.settings; }
  onChange(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  emit() { for (const f of this.listeners) try { f(); } catch (e) { console.error(e); } }

  // ---- unlock checks ----
  mapOpen(id) { return this.level >= (MAPS[id].lvl || 1); }
  startGunOpen(id) { const s = WEAPONS[id].start; return !!s && this.level >= s; }
  gearOpen(set, id) { const d = set[id]; return !!d && this.level >= (d.lvl || 1); }
  camoOpen(gun, camo) { const c = CAMOS.find(c => c.id === camo); return !!c && (this.p.wk[gun] || 0) >= c.kills; }
  nextCamo(gun) { const k = this.p.wk[gun] || 0; return CAMOS.find(c => c.kills > k) || null; }

  // ---- edits ----
  setLoadout(patch) { Object.assign(this.p.loadout, patch); this.save(); }
  setCamo(gun, camo) { if (this.camoOpen(gun, camo)) { this.p.loadout.camos[gun] = camo; this.save(); } }
  setSettings(patch) { Object.assign(this.p.settings, patch); this.save(); }
  setCallsign(name) { this.p.callsign = String(name).replace(/[^\w .\-]/g, '').trim().slice(0, 16); this.save(true); }
  resetSettings() { this.p.settings = { ...DEFAULT_SETTINGS }; this.save(); }

  // the loadout a match starts with, checked against what is unlocked
  matchLoadout() {
    const L = this.p.loadout;
    const weapon = this.startGunOpen(L.weapon) ? L.weapon : 'vigil';
    const camos = {}; for (const [g, c] of Object.entries(L.camos)) if (this.camoOpen(g, c)) camos[g] = c;
    return { weapon, camos, outfit: this.gearOpen(OUTFITS, L.outfit) ? L.outfit : 'survivor',
      startBonus: this.level >= PERKS_LEVEL.startBonus ? 750 : 0 };
  }

  // fold a finished match into the career, return what changed
  record(sum) {
    const p = this.p, before = this.level, camoBefore = {};
    for (const g of Object.keys(sum.wk || {})) camoBefore[g] = (this.nextCamo(g) || {}).id;
    const s = p.stats;
    s.games++; s.kills += sum.kills; s.heads += sum.heads; s.melee += sum.melee; s.downs += sum.downs; s.rounds += sum.round;
    s.time += sum.time; s.shots += sum.shots; s.hits += sum.hits; s.doors += sum.doors; s.perks += sum.perks; s.crates += sum.crates;
    s.forged += sum.forged; s.boards += sum.boards; s.powerups += sum.powerups; s.dismember += sum.dismember; s.earned += sum.earned;
    s.grenadeKills += sum.grenadeKills || 0;
    const bonus = Math.round(sum.round * 25);
    const xp = sum.xp + bonus; s.xp += xp; p.xp += xp;
    const newBest = sum.round > (p.best[sum.map] || 0);
    if (newBest) p.best[sum.map] = sum.round;
    for (const [g, n] of Object.entries(sum.wk || {})) p.wk[g] = (p.wk[g] || 0) + n;
    const camos = [];
    for (const g of Object.keys(sum.wk || {})) for (const c of CAMOS) {
      const had = (p.wk[g] - sum.wk[g]) >= c.kills, has = p.wk[g] >= c.kills;
      if (!had && has && c.id !== 'none') camos.push({ gun: WEAPONS[g].name, camo: c.name });
    }
    const after = this.level, rewards = [];
    for (let l = before + 1; l <= after; l++) rewards.push(...rewardsAt(l).map(r => ({ ...r, level: l })));
    this.save(true);
    return { xp, bonus, before, after, rewards, camos, newBest };
  }

  // ---- saving ----
  save(now) {
    this.p.updated = Date.now();
    store(KEY, this.p);
    this.emit();
    clearTimeout(this.saveT);
    if (this.online) this.saveT = setTimeout(() => this.push(), now ? 50 : 1500);
  }
  async push() {
    if (!this.online) return;
    const p = this.p;
    try {
      await this.db.doc('data/users/' + this.uid + '/profile').set(JSON.parse(JSON.stringify(p)));
      if (p.callsign) await this.db.doc('players/' + this.uid).set(this.publicCard());
    } catch (e) { console.warn('save failed', e && e.message); }
  }
  publicCard() {
    const p = this.p, s = p.stats, best = Math.max(0, ...Object.values(p.best).map(Number));
    return { cs: p.callsign, lvl: this.level, best, bestMap: Object.entries(p.best).sort((a, b) => b[1] - a[1])[0]?.[0] || '', kills: s.kills, heads: s.heads, games: s.games, clan: p.clan || '', outfit: p.loadout.outfit, t: Date.now() };
  }

  // connect to the page's storage; quietly stays offline if it is not there
  async connect() {
    try {
      if (!window.claude || !window.claude.use) return false;
      const [db, user] = await Promise.all([window.claude.use('db'), window.claude.use('user')]);
      if (!db || !user) return false;
      const uid = await user.id(); if (!uid) return false;
      this.db = db; this.uid = uid;
      const snap = await db.doc('data/users/' + uid + '/profile').get();
      if (snap.exists) {
        const remote = sanitize(snap.data());
        // keep whichever has more progress, then the newer one
        if (remote.xp > this.p.xp || (remote.xp === this.p.xp && remote.updated > this.p.updated)) { this.p = remote; store(KEY, this.p); }
      }
      this.online = true;
      this.emit();
      this.push();
      return true;
    } catch (e) { console.warn('storage unavailable', e && e.message); return false; }
  }

  // ---- leaderboard and clans (shared docs; everything read here is someone else's text) ----
  async leaderboard(by = 'best', n = 25) {
    if (!this.online) return null;
    try {
      const q = await this.db.collection('players').orderBy(by, 'desc').limit(n).get();
      return q.docs.map(d => ({ id: d.id, ...cleanCard(d.data()) }));
    } catch (e) { console.warn(e); return []; }
  }
  async clans(n = 30) {
    if (!this.online) return null;
    try {
      const q = await this.db.collection('clans').limit(n).get();
      return q.docs.map(d => ({ id: d.id, ...cleanClan(d.data()) })).filter(c => c.name);
    } catch (e) { console.warn(e); return []; }
  }
  async clan(id) {
    if (!this.online || !id) return null;
    try {
      const snap = await this.db.doc('clans/' + id).get();
      if (!snap.exists) return null;
      const members = await this.db.collection('players').where('clan', '==', id).limit(50).get();
      return { id, ...cleanClan(snap.data()), members: members.docs.map(d => ({ id: d.id, ...cleanCard(d.data()) })) };
    } catch (e) { console.warn(e); return null; }
  }
  async createClan(name, tag, motto) {
    if (!this.online) throw new Error('offline');
    name = String(name).trim().slice(0, 24); tag = String(tag).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4); motto = String(motto || '').trim().slice(0, 60);
    if (name.length < 3 || tag.length < 2) throw new Error('Clan names need 3+ letters and tags 2 to 4.');
    await this.db.doc('clans/' + this.uid).set({ name, tag, motto, founder: this.uid, color: Math.floor(Math.random() * 360), t: Date.now() });
    this.p.clan = this.uid; this.save(true);
  }
  joinClan(id) { this.p.clan = String(id); this.save(true); }
  async leaveClan() {
    const own = this.p.clan === this.uid;
    this.p.clan = ''; this.save(true);
    if (own) try { await this.db.doc('clans/' + this.uid).delete(); } catch (e) {}
  }
}

function cleanCard(d) {
  d = d || {};
  return { cs: String(d.cs || 'Survivor').slice(0, 16), lvl: clamp(Number(d.lvl) || 1, 1, MAX_LEVEL), best: Math.max(0, Number(d.best) || 0),
    bestMap: MAPS[d.bestMap] ? d.bestMap : '', kills: Math.max(0, Number(d.kills) || 0), heads: Math.max(0, Number(d.heads) || 0),
    games: Math.max(0, Number(d.games) || 0), clan: String(d.clan || '').slice(0, 80), outfit: OUTFITS[d.outfit] ? d.outfit : 'survivor' };
}
function cleanClan(d) {
  d = d || {};
  return { name: String(d.name || '').slice(0, 24), tag: String(d.tag || '').slice(0, 4), motto: String(d.motto || '').slice(0, 60),
    founder: String(d.founder || ''), color: clamp(Number(d.color) || 0, 0, 360) };
}
