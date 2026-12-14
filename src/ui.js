// Every menu: home, map select, loadout, operator, career, clans, leaderboard, options, pause, game over.
import { $, esc, fmt, clamp } from './util.js';
import { WEAPONS, WEAPON_ORDER, OUTFITS, HEADGEAR, FACEWEAR, BACKGEAR, CAMOS, MAX_LEVEL, titleFor, PERKS, DEFAULT_SETTINGS } from './config.js';
import { MAPS, MAP_ORDER } from './maps.js';
import { levelInfo, rewardsAt } from './profile.js';
import { camoDataURL } from './guns.js';
import { SFX } from './audio.js';

const MAP_ART = {
  docks: 'linear-gradient(160deg,#0b1520 0%,#1c2a38 45%,#3a2a1c 100%)',
  motel: 'linear-gradient(160deg,#140a18 0%,#3a1430 50%,#1a2a30 100%)',
  asylum: 'linear-gradient(160deg,#0c100c 0%,#1e2a22 50%,#2a2418 100%)',
};
const camoURLs = {};
const camoURL = id => id in camoURLs ? camoURLs[id] : (camoURLs[id] = camoDataURL(id));
const fmtTime = s => { s = Math.round(s); const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60; return h ? `${h}h ${m}m` : `${m}m ${s % 60}s`; };
const pct = (a, b) => b ? Math.round(a / b * 100) + '%' : '0%';
const lock = lvl => `<span class="lock"><svg viewBox="0 0 24 24"><path d="M7 10V7a5 5 0 0110 0v3h1a1 1 0 011 1v9a1 1 0 01-1 1H6a1 1 0 01-1-1v-9a1 1 0 011-1h1zm2 0h6V7a3 3 0 00-6 0v3z"/></svg>Level ${lvl}</span>`;

export class UI {
  constructor(app) {
    this.app = app; this.el = $('menu'); this.screen = null; this.stack = [];
    this.loTab = 'start'; this.opTab = 'outfit'; this.optTab = 'graphics'; this.gunSel = 'vigil'; this.lbBy = 'best';
    this.el.addEventListener('click', e => this.onClick(e));
    this.el.addEventListener('input', e => this.onInput(e));
    this.el.addEventListener('change', e => this.onInput(e, true));
    this.el.addEventListener('mouseover', e => { const b = e.target.closest('button,.card'); if (b && b !== this.lastHover) { this.lastHover = b; SFX.uiHover(); } });
    app.profile.onChange(() => { if (this.screen === 'home') this.renderBadge(); });
  }
  get P() { return this.app.profile; }

  // ---------- navigation ----------
  open(screen, opts = {}) {
    if (opts.push && this.screen) this.stack.push(this.screen);
    this.screen = screen; this.el.className = 'on s-' + screen;
    const shot = { home: 'home', play: 'play', loadout: this.loTab === 'start' ? 'operator' : 'gun', operator: 'operator', career: 'career', clans: 'career', leaders: 'career', options: 'options', over: 'home', pause: null }[screen];
    if (shot && this.app.menu.active) this.app.menu.setShot(shot);
    if (screen === 'loadout' && this.loTab === 'camo' && this.app.menu.active) this.app.menu.setGun(this.gunSel, this.P.data.loadout.camos[this.gunSel] || 'none');
    this.render();
  }
  back() { SFX.ui(); const s = this.stack.pop() || (this.app.inMatch ? 'pause' : 'home'); this.open(s); }
  hide() { this.el.className = ''; this.el.innerHTML = ''; this.screen = null; this.stack = []; }
  render() {
    const f = this['r_' + this.screen];
    this.el.innerHTML = f ? f.call(this) : '';
    if (this.screen === 'home') this.renderBadge();
    if (this.screen === 'clans') this.loadClans();
    if (this.screen === 'leaders') this.loadLeaders();
    if (this.screen === 'over') this.animateOver();
    const first = this.el.querySelector('[data-focus]'); if (first && !this.app.input.touch) first.focus();
  }
  head(title, sub) { return `<header class="mh"><button class="back" data-act="back" aria-label="Back"><svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg></button><div><h2>${esc(title)}</h2>${sub ? `<p>${esc(sub)}</p>` : ''}</div></header>`; }

  // ---------- home ----------
  r_home() {
    const online = this.P.online;
    return `
    <div class="home">
      <div class="logo"><div class="l1">BLACKWATER</div><div class="l2"><span>LAST</span> <span>STAND</span></div><div class="drip"></div></div>
      <nav class="mainnav">
        <button class="mbtn primary" data-act="nav" data-to="play" data-focus><b>Play</b><small>Pick a map and survive</small></button>
        <button class="mbtn" data-act="nav" data-to="loadout"><b>Loadout</b><small>Starting gun and camos</small></button>
        <button class="mbtn" data-act="nav" data-to="operator"><b>Operator</b><small>Outfits and gear</small></button>
        <button class="mbtn" data-act="nav" data-to="career"><b>Career</b><small>Your stats and records</small></button>
        <button class="mbtn" data-act="nav" data-to="clans"><b>Clans</b><small>${online ? 'Team up with other players' : 'Needs sign-in'}</small></button>
        <button class="mbtn" data-act="nav" data-to="leaders"><b>Leaderboard</b><small>${online ? 'Best survivors' : 'Needs sign-in'}</small></button>
        <button class="mbtn" data-act="nav" data-to="options"><b>Options</b><small>Graphics, controls, sound</small></button>
      </nav>
      <div class="badge" id="badge"></div>
      <div class="foot">${this.app.input.touch ? 'Touch controls on. Left side moves, right side looks.' : 'WASD move, Shift sprint, right mouse aim, F buy, V knife, G grenade, Tab scores'}</div>
    </div>`;
  }
  renderBadge() {
    const b = $('badge'); if (!b) return;
    const p = this.P.data, L = levelInfo(p.xp);
    b.innerHTML = `
      <div class="lvl"><span>${L.level}</span></div>
      <div class="who"><b>${esc(p.callsign || 'Survivor')}</b>${p.clan && this.clanTag ? ` <i class="tag">[${esc(this.clanTag)}]</i>` : ''}<small>${esc(titleFor(L.level))}</small>
        <div class="xpbar"><i style="width:${(L.frac * 100).toFixed(1)}%"></i></div>
        <small class="xpt">${L.level >= MAX_LEVEL ? 'Max level' : `${fmt(L.into)} / ${fmt(L.need)} XP to level ${L.level + 1}`}</small></div>
      <button class="mini" data-act="callsign">Rename</button>`;
    if (p.clan && this.P.online && !this.clanTag) this.P.clan(p.clan).then(c => { if (c) { this.clanTag = c.tag; this.renderBadge(); } });
  }

  // ---------- play ----------
  r_play() {
    const P = this.P;
    const cards = MAP_ORDER.map(id => {
      const m = MAPS[id], open = P.mapOpen(id), best = P.data.best[id] || 0;
      return `<button class="card map ${open ? '' : 'locked'}" data-act="${open ? 'start' : 'nope'}" data-map="${id}" style="--art:${MAP_ART[id]}" ${id === 'docks' ? 'data-focus' : ''}>
        <div class="art"><div class="mapname">${esc(m.name)}</div></div>
        <p>${esc(m.desc)}</p>
        <div class="meta">${open ? `<span>Best round <b>${best || '-'}</b></span>` : lock(m.lvl)}</div>
      </button>`;
    }).join('');
    return this.head('Choose a map', 'Survive as many rounds as you can. Buy guns off the walls, open doors and find the Supply Crate.') + `<div class="maps">${cards}</div>`;
  }

  // ---------- loadout ----------
  r_loadout() {
    const P = this.P, lo = P.data.loadout;
    let body = '';
    if (this.loTab === 'start') {
      body = `<p class="hint">The gun you spawn with. Everything else is bought in the match.</p><div class="list">` +
        WEAPON_ORDER.filter(id => WEAPONS[id].start).map(id => {
          const d = WEAPONS[id], open = P.startGunOpen(id), on = lo.weapon === id;
          return `<button class="row ${on ? 'on' : ''} ${open ? '' : 'locked'}" data-act="${open ? 'setgun' : 'nope'}" data-id="${id}"><b>${esc(d.name)}</b><small>${esc(d.desc)}</small>${open ? '' : lock(d.start)}</button>`;
        }).join('') + `</div>`;
    } else {
      const id = this.gunSel, d = WEAPONS[id], k = P.data.wk[id] || 0;
      const sel = (lo.camos[id] || 'none');
      body = `<div class="split"><div class="list gunlist">` + WEAPON_ORDER.map(g => `<button class="row ${g === id ? 'on' : ''}" data-act="pickgun" data-id="${g}"><b>${esc(WEAPONS[g].name)}</b><small>${fmt(P.data.wk[g] || 0)} kills</small></button>`).join('') +
        `</div><div class="camos"><h3>${esc(d.name)}</h3><p class="hint">${esc(d.desc)}</p>${this.gunStats(d)}<div class="cgrid">` +
        CAMOS.map(c => { const open = k >= c.kills; const url = camoURL(c.id);
          return `<button class="camo ${sel === c.id ? 'on' : ''} ${open ? '' : 'locked'}" data-act="${open ? 'setcamo' : 'nope'}" data-id="${c.id}" title="${esc(c.name)}"><i style="${url ? `background-image:url(${url})` : 'background:#2a2c2e'}"></i><b>${esc(c.name)}</b><small>${open ? (sel === c.id ? 'Equipped' : 'Unlocked') : `${fmt(k)} / ${fmt(c.kills)} kills`}</small></button>`; }).join('') + `</div></div></div>`;
    }
    return this.head('Loadout', '') + `<div class="tabs"><button class="${this.loTab === 'start' ? 'on' : ''}" data-act="lotab" data-t="start">Starting gun</button><button class="${this.loTab === 'camo' ? 'on' : ''}" data-act="lotab" data-t="camo">Camos</button></div>` + body;
  }
  gunStats(d) {
    const bar = (label, v) => `<div class="stat"><span>${label}</span><i><b style="width:${clamp(v, 0.04, 1) * 100}%"></b></i></div>`;
    const dps = d.dmg * d.pel * d.rpm / 60;
    return `<div class="stats">${bar('Damage', (d.dmg * d.pel) / 900)}${bar('Fire rate', d.rpm / 1100)}${bar('Damage per second', dps / 1300)}${bar('Range', d.rng / 220)}${bar('Handling', 1 - d.ads / 0.35)}${bar('Magazine', d.mag / 100)}</div>`;
  }

  // ---------- operator ----------
  r_operator() {
    const P = this.P, lo = P.data.loadout;
    const sets = { outfit: [OUTFITS, 'outfit'], head: [HEADGEAR, 'head'], face: [FACEWEAR, 'face'], back: [BACKGEAR, 'back'] };
    const [set, key] = sets[this.opTab];
    const list = Object.entries(set).map(([id, d]) => {
      const open = P.level >= (d.lvl || 1), on = lo[key] === id;
      const sw = d.jacket || d.shirt || d.color;
      return `<button class="row ${on ? 'on' : ''} ${open ? '' : 'locked'}" data-act="${open ? 'setgear' : 'nope'}" data-k="${key}" data-id="${id}">${sw ? `<i class="sw" style="background:${esc(sw)}"></i>` : '<i class="sw none"></i>'}<b>${esc(d.name)}</b>${d.desc ? `<small>${esc(d.desc)}</small>` : ''}${open ? '' : lock(d.lvl)}</button>`;
    }).join('');
    const tab = (t, n) => `<button class="${this.opTab === t ? 'on' : ''}" data-act="optab" data-t="${t}">${n}</button>`;
    return this.head('Operator', 'Level up to unlock more outfits and gear.') + `<div class="tabs">${tab('outfit', 'Outfit')}${tab('head', 'Head')}${tab('face', 'Face')}${tab('back', 'Back')}</div><div class="list narrow">${list}</div>`;
  }

  // ---------- career ----------
  r_career() {
    const p = this.P.data, s = p.stats, L = levelInfo(p.xp);
    const box = (k, v) => `<div class="sbox"><b>${v}</b><small>${k}</small></div>`;
    const maps = MAP_ORDER.map(id => `<div class="sbox"><b>${p.best[id] || '-'}</b><small>Best round, ${esc(MAPS[id].name)}</small></div>`).join('');
    const guns = WEAPON_ORDER.map(id => {
      const k = p.wk[id] || 0, next = this.P.nextCamo(id), prev = [...CAMOS].reverse().find(c => c.kills <= k);
      return `<tr><td>${esc(WEAPONS[id].name)}</td><td>${fmt(k)}</td><td>${esc(prev ? prev.name : '')}</td><td>${next ? `<i class="pb"><b style="width:${(k / next.kills * 100).toFixed(0)}%"></b></i> ${esc(next.name)} at ${fmt(next.kills)}` : 'All camos'}</td></tr>`;
    }).join('');
    return this.head('Career', `Level ${L.level}, ${titleFor(L.level)}. ${fmt(p.xp)} XP earned.`) + `
      <div class="sgrid">${box('Kills', fmt(s.kills))}${box('Headshots', fmt(s.heads))}${box('Headshot rate', pct(s.heads, s.kills))}${box('Accuracy', pct(s.hits, s.shots))}
      ${box('Matches', fmt(s.games))}${box('Rounds survived', fmt(s.rounds))}${box('Time survived', fmtTime(s.time))}${box('Knife kills', fmt(s.melee))}
      ${box('Limbs removed', fmt(s.dismember))}${box('Times downed', fmt(s.downs))}${box('Doors opened', fmt(s.doors))}${box('Guns forged', fmt(s.forged))}
      ${box('Crates opened', fmt(s.crates))}${box('Boards rebuilt', fmt(s.boards))}${box('Power-ups', fmt(s.powerups))}${box('Points earned', fmt(s.earned))}${maps}</div>
      <h3 class="sh">Weapons and camo progress</h3>
      <table class="tbl"><tr><th>Gun</th><th>Kills</th><th>Best camo</th><th>Next</th></tr>${guns}</table>`;
  }

  // ---------- clans ----------
  r_clans() {
    if (!this.P.online) return this.head('Clans') + `<div class="empty"><p>Clans use the game page's shared storage, which needs you signed in to Claude.</p><p>Everything else works offline and saves on this device.</p></div>`;
    return this.head('Clans', 'Clans are shared with everyone who can open this game.') + `<div id="clanBody" class="loading">Loading clans...</div>`;
  }
  async loadClans() {
    const P = this.P; if (!P.online) return;
    const body = () => $('clanBody'); if (!body()) return;
    const mine = P.data.clan ? await P.clan(P.data.clan) : null;
    const all = await P.clans();
    if (!body() || this.screen !== 'clans') return;
    let h = '';
    if (mine) {
      this.clanTag = mine.tag;
      const kills = mine.members.reduce((a, m) => a + m.kills, 0), best = Math.max(0, ...mine.members.map(m => m.best));
      h += `<div class="clan mine" style="--h:${mine.color}"><div class="ctag">${esc(mine.tag)}</div><div><h3>${esc(mine.name)}</h3><p>${esc(mine.motto || '')}</p>
        <small>${mine.members.length} members, ${fmt(kills)} kills, best round ${best || '-'}</small></div><button class="mini danger" data-act="leaveclan">${mine.founder === P.uid ? 'Disband' : 'Leave'}</button></div>
        <table class="tbl"><tr><th>Member</th><th>Level</th><th>Best round</th><th>Kills</th></tr>${mine.members.sort((a, b) => b.lvl - a.lvl).map(m => `<tr${m.id === P.uid ? ' class="me"' : ''}><td>${esc(m.cs)}</td><td>${m.lvl}</td><td>${m.best || '-'}</td><td>${fmt(m.kills)}</td></tr>`).join('')}</table>`;
      if (!P.data.callsign) h += `<p class="hint">Set a callsign on the home screen so your clan can see you.</p>`;
    } else if (P.data.clan) {
      h += `<p class="hint">Your old clan was disbanded.</p>`; P.data.clan = ''; P.save(true);
    }
    if (!mine) {
      h += `<div class="mkclan"><h3>Start a clan</h3><div class="frm"><input id="cName" maxlength="24" placeholder="Clan name"><input id="cTag" maxlength="4" placeholder="Tag" class="tagin"><input id="cMotto" maxlength="60" placeholder="Motto (optional)"><button class="mbtn primary sm" data-act="mkclan">Create</button></div><p class="err" id="cErr"></p></div>`;
      h += `<h3 class="sh">Join a clan</h3>` + (all.length ? `<div class="clist">${all.map(c => `<div class="clan" style="--h:${c.color}"><div class="ctag">${esc(c.tag)}</div><div><h3>${esc(c.name)}</h3><p>${esc(c.motto)}</p></div><button class="mini" data-act="joinclan" data-id="${esc(c.id)}">Join</button></div>`).join('')}</div>` : `<p class="hint">No clans yet. Start the first one.</p>`);
    }
    body().className = ''; body().innerHTML = h;
  }

  // ---------- leaderboard ----------
  r_leaders() {
    if (!this.P.online) return this.head('Leaderboard') + `<div class="empty"><p>The leaderboard uses the game page's shared storage, which needs you signed in to Claude.</p></div>`;
    const t = (k, n) => `<button class="${this.lbBy === k ? 'on' : ''}" data-act="lbby" data-t="${k}">${n}</button>`;
    return this.head('Leaderboard', 'Everyone who plays this copy of the game.') + `<div class="tabs">${t('best', 'Best round')}${t('kills', 'Kills')}${t('lvl', 'Level')}</div><div id="lbBody" class="loading">Loading...</div>` +
      (this.P.data.callsign ? '' : `<p class="hint">Set a callsign on the home screen to show up here.</p>`);
  }
  async loadLeaders() {
    const rows = await this.P.leaderboard(this.lbBy, 30), el = $('lbBody'); if (!el || this.screen !== 'leaders') return;
    el.className = '';
    if (!rows || !rows.length) { el.innerHTML = `<p class="hint">Nobody on the board yet.</p>`; return; }
    el.innerHTML = `<table class="tbl lb"><tr><th>#</th><th>Survivor</th><th>Level</th><th>Best round</th><th>Kills</th><th>Headshots</th></tr>${rows.map((r, i) => `<tr${r.id === this.P.uid ? ' class="me"' : ''}><td>${i + 1}</td><td>${esc(r.cs)}</td><td>${r.lvl}</td><td>${r.best || '-'}${r.bestMap ? ` <small>${esc(MAPS[r.bestMap].name)}</small>` : ''}</td><td>${fmt(r.kills)}</td><td>${fmt(r.heads)}</td></tr>`).join('')}</table>`;
  }

  // ---------- options ----------
  r_options() {
    const s = this.P.settings, touch = this.app.input.touch;
    const sel = (k, label, opts) => `<label class="opt"><span>${label}</span><select data-set="${k}">${opts.map(([v, n]) => `<option value="${v}" ${String(s[k]) === String(v) ? 'selected' : ''}>${n}</option>`).join('')}</select></label>`;
    const rng = (k, label, min, max, step, show = v => v) => `<label class="opt"><span>${label}</span><input type="range" data-set="${k}" min="${min}" max="${max}" step="${step}" value="${s[k]}"><output>${show(s[k])}</output></label>`;
    const chk = (k, label) => `<label class="opt"><span>${label}</span><input type="checkbox" data-set="${k}" ${s[k] ? 'checked' : ''}><i class="tog"></i></label>`;
    const tab = (t, n) => `<button class="${this.optTab === t ? 'on' : ''}" data-act="opttab" data-t="${t}">${n}</button>`;
    let b = '';
    const p100 = v => Math.round(v * 100) + '%';
    if (this.optTab === 'graphics') b = sel('quality', 'Quality', [['auto', 'Auto'], ['low', 'Low (phones)'], ['medium', 'Medium'], ['high', 'High'], ['ultra', 'Ultra']]) +
      `<p class="hint">Texture detail changes after you reload the page. Now using ${esc(this.app.gfx.qName)}.</p>` +
      rng('fov', 'Field of view', 60, 105, 1) + rng('brightness', 'Brightness', 0.6, 1.6, 0.05, p100) + chk('flashlight', 'Flashlight on at start') + chk('fps', 'Show frame rate');
    if (this.optTab === 'controls') b = (touch ? rng('touchSens', 'Look speed', 0.3, 2.5, 0.05, p100) + rng('touchSize', 'Stick size', 0.7, 1.5, 0.05, p100) : rng('sens', 'Mouse speed', 0.2, 3, 0.05, p100)) +
      rng('adsSens', 'Aiming speed', 0.3, 1.5, 0.05, p100) + chk('invertY', 'Invert look') +
      (touch ? '' : `<div class="keys">${[['W A S D', 'Move'], ['Shift', 'Sprint'], ['C or Ctrl', 'Crouch'], ['Space', 'Jump'], ['Left mouse', 'Shoot'], ['Right mouse', 'Aim'], ['R', 'Reload'], ['Q or wheel', 'Swap gun'], ['F or E', 'Buy, open, rebuild'], ['V', 'Knife'], ['G', 'Grenade'], ['T or L', 'Flashlight'], ['Tab', 'Scores'], ['Esc', 'Pause']].map(([k, a]) => `<div><kbd>${k}</kbd><span>${a}</span></div>`).join('')}</div>`);
    if (this.optTab === 'audio') b = rng('master', 'Master volume', 0, 1, 0.05, p100) + rng('sfx', 'Effects', 0, 1, 0.05, p100) + rng('music', 'Music', 0, 1, 0.05, p100);
    if (this.optTab === 'hud') b = sel('crosshair', 'Crosshair', [['dynamic', 'Dynamic'], ['dot', 'Dot'], ['off', 'Off']]) + chk('hitmarkers', 'Hit markers') + chk('damageNumbers', 'Damage numbers') + rng('shake', 'Screen shake', 0, 1.5, 0.05, p100);
    return this.head('Options') + `<div class="tabs">${tab('graphics', 'Graphics')}${tab('controls', 'Controls')}${tab('audio', 'Audio')}${tab('hud', 'HUD')}</div><div class="opts">${b}<button class="mini" data-act="resetopts">Reset to defaults</button></div>`;
  }

  // ---------- pause ----------
  r_pause() {
    const g = this.app.game, R = g.R;
    return `<div class="pause"><h2>Paused</h2><p>${esc(g.M.name)}, round ${R.n || 1}. ${fmt(g.ms.kills)} kills.</p>
      <button class="mbtn primary" data-act="resume" data-focus><b>Resume</b></button>
      <button class="mbtn" data-act="nav" data-to="options"><b>Options</b></button>
      <button class="mbtn" data-act="quit"><b>End match</b><small>Your kills and XP still count</small></button></div>`;
  }

  // ---------- callsign ----------
  r_callsign() {
    return `<div class="dialog"><h2>Pick a callsign</h2><p>This is the name other players see on the leaderboard and in clans. Letters, numbers, spaces, dots and dashes.</p>
      <input id="csIn" maxlength="16" value="${esc(this.P.data.callsign)}" placeholder="Callsign" data-focus>
      <div class="row2"><button class="mbtn primary sm" data-act="savecs">Save</button><button class="mbtn sm" data-act="back">${this.P.data.callsign ? 'Cancel' : 'Later'}</button></div></div>`;
  }

  // ---------- game over ----------
  showOver(sum, rec) { this.over = { sum, rec }; this.stack = []; this.open('over'); }
  r_over() {
    const { sum, rec } = this.over;
    const rows = [['Kills', fmt(sum.kills)], ['Headshots', fmt(sum.heads)], ['Accuracy', pct(sum.hits, sum.shots)], ['Knife kills', fmt(sum.melee)], ['Limbs removed', fmt(sum.dismember)], ['Points earned', fmt(sum.earned)], ['Time', fmtTime(sum.time)], ['Times downed', fmt(sum.downs)]];
    const parts = Object.entries(sum.xpParts).map(([k, v]) => `<div><span>${esc(k)}</span><b>+${fmt(v)}</b></div>`).join('') + `<div><span>Round bonus</span><b>+${fmt(rec.bonus)}</b></div>`;
    const favs = Object.entries(sum.wk).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([g, n]) => `${esc(WEAPONS[g].name)} ${n}`).join(', ');
    const unl = rec.rewards.map(r => `<div class="unl"><small>Level ${r.level} ${esc(r.kind)}</small><b>${esc(r.name)}</b></div>`).join('') + rec.camos.map(c => `<div class="unl camo"><small>Camo for ${esc(c.gun)}</small><b>${esc(c.camo)}</b></div>`).join('');
    return `<div class="over">
      <div class="ovtop"><small>${esc(sum.mapName)}</small><h1>You survived <span>${sum.round}</span> round${sum.round === 1 ? '' : 's'}</h1>${rec.newBest && sum.round > 0 ? '<div class="newbest">New personal best</div>' : ''}</div>
      <div class="ovgrid"><div class="ovstats">${rows.map(([k, v]) => `<div><small>${k}</small><b>${v}</b></div>`).join('')}${favs ? `<div class="wide"><small>Top guns</small><b>${favs}</b></div>` : ''}</div>
      <div class="ovxp"><h3>+${fmt(rec.xp)} XP</h3><div class="xpparts">${parts}</div>
        <div class="lvlrow"><div class="lvl"><span id="ovLvl">${rec.before}</span></div><div class="xpbar big"><i id="ovBar"></i></div></div>
        ${rec.after > rec.before ? `<div class="lvup">Level up! Now level ${rec.after}, ${esc(titleFor(rec.after))}</div>` : ''}
        ${unl ? `<div class="unls">${unl}</div>` : ''}</div></div>
      <div class="row2"><button class="mbtn primary" data-act="again" data-focus><b>Play again</b></button><button class="mbtn" data-act="home"><b>Main menu</b></button></div></div>`;
  }
  animateOver() {
    const { rec } = this.over; const bar = $('ovBar'), lv = $('ovLvl'); if (!bar) return;
    const p = this.P.data, startXp = p.xp - rec.xp, t0 = performance.now(), dur = 1800;
    const step = now => {
      if (this.screen !== 'over' || !$('ovBar')) return;
      const k = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - k, 3);
      const L = levelInfo(startXp + rec.xp * e);
      bar.style.width = (L.frac * 100).toFixed(1) + '%';
      if (lv.textContent !== String(L.level)) { lv.textContent = L.level; if (k > 0) SFX.levelup(); }
      if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  // ---------- events ----------
  onClick(e) {
    const b = e.target.closest('[data-act]'); if (!b) return;
    const a = b.dataset.act, P = this.P, app = this.app;
    if (a !== 'nope') SFX.ui();
    switch (a) {
      case 'nav': this.open(b.dataset.to, { push: true }); break;
      case 'back': this.back(); break;
      case 'nope': SFX.deny(); b.classList.remove('shake'); void b.offsetWidth; b.classList.add('shake'); break;
      case 'start': app.play(b.dataset.map); break;
      case 'setgun': P.setLoadout({ weapon: b.dataset.id }); app.menu.setOperator(P.data.loadout); this.render(); break;
      case 'lotab': this.loTab = b.dataset.t; if (this.loTab === 'camo') { app.menu.setShot('gun'); app.menu.setGun(this.gunSel, P.data.loadout.camos[this.gunSel] || 'none'); } else app.menu.setShot('operator'); this.render(); break;
      case 'pickgun': this.gunSel = b.dataset.id; app.menu.setGun(this.gunSel, P.data.loadout.camos[this.gunSel] || 'none'); this.render(); break;
      case 'setcamo': P.setCamo(this.gunSel, b.dataset.id); app.menu.setGun(this.gunSel, b.dataset.id); app.menu.setOperator(P.data.loadout); this.render(); break;
      case 'optab': this.opTab = b.dataset.t; this.render(); break;
      case 'setgear': P.setLoadout({ [b.dataset.k]: b.dataset.id }); app.menu.setOperator(P.data.loadout); this.render(); break;
      case 'opttab': this.optTab = b.dataset.t; this.render(); break;
      case 'resetopts': P.resetSettings(); app.applySettings(); this.render(); break;
      case 'lbby': this.lbBy = b.dataset.t; this.render(); break;
      case 'callsign': this.open('callsign', { push: true }); break;
      case 'savecs': { const v = $('csIn').value; P.setCallsign(v); this.back(); break; }
      case 'mkclan': P.createClan($('cName').value, $('cTag').value, $('cMotto').value).then(() => { this.clanTag = null; this.render(); }).catch(err => { const el = $('cErr'); if (el) el.textContent = err.message || 'Could not create the clan.'; }); break;
      case 'joinclan': P.joinClan(b.dataset.id); this.clanTag = null; this.render(); break;
      case 'leaveclan': P.leaveClan().then(() => { this.clanTag = null; this.render(); }); break;
      case 'resume': app.resume(); break;
      case 'quit': app.endMatch(); break;
      case 'again': app.play(this.over.sum.map); break;
      case 'home': app.toMenu(); break;
    }
  }
  onInput(e, final) {
    const t = e.target, k = t.dataset && t.dataset.set; if (!k) return;
    let v = t.type === 'checkbox' ? t.checked : t.type === 'range' ? Number(t.value) : t.value;
    this.P.setSettings({ [k]: v });
    if (t.type === 'range') { const o = t.parentElement.querySelector('output'); if (o) o.textContent = ['fov'].includes(k) ? v : Math.round(v * 100) + '%'; }
    this.app.applySettings(k);
  }
}
