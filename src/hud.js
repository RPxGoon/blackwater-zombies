// The in-game overlay: points, round, ammo, prompts, crosshair, hit markers, messages.
import { $, esc, fmt, clamp } from './util.js';
import { PERKS } from './config.js';

export class HUD {
  constructor() {
    this.root = $('hud');
    this.pts = $('hPts'); this.round = $('hRound'); this.ammo = $('hAmmo'); this.res = $('hRes'); this.gun = $('hGun');
    this.nades = $('hNades'); this.perks = $('hPerks'); this.pow = $('hPow'); this.promptEl = $('hPrompt'); this.xh = $('xh');
    this.hm = $('hm'); this.msgEl = $('hMsg'); this.pops = $('hPops'); this.nums = $('hNums'); this.downEl = $('hDown');
    this.scopeEl = $('scope'); this.scoreEl = $('score'); this.fpsEl = $('fps'); this.mapEl = $('hMap'); this.xpEl = $('hXp');
    this.last = {}; this.hmT = 0; this.msgT = 0; this.numList = [];
  }
  show(on) { this.root.classList.toggle('on', !!on); }
  set(key, el, html) { if (this.last[key] === html) return; this.last[key] = html; el.innerHTML = html; }
  points(n) { this.set('pts', this.pts, fmt(n)); }
  pop(text, cls = '') {
    const d = document.createElement('div'); d.className = 'pop ' + cls; d.textContent = text;
    d.style.setProperty('--dx', (Math.random() * 40 - 10) + 'px');
    this.pops.appendChild(d); setTimeout(() => d.remove(), 1100);
  }
  setRound(n, blood) {
    this.set('round', this.round, n > 0 ? String(n) : '');
    this.round.classList.toggle('blood', !!blood);
  }
  roundFlash() { this.round.classList.remove('flash'); void this.round.offsetWidth; this.round.classList.add('flash'); }
  setAmmo(name, mag, res, magMax, forged) {
    this.set('gun', this.gun, (forged ? '<b class="forged">' : '<b>') + esc(name) + '</b>');
    this.set('ammo', this.ammo, String(mag)); this.set('res', this.res, '/ ' + res);
    this.ammo.classList.toggle('low', mag <= Math.ceil(magMax * 0.25));
  }
  setNades(n) { this.set('nades', this.nades, '<i></i>'.repeat(n)); }
  setPerks(list) { this.set('perks', this.perks, list.map(id => `<span class="perk" style="--c:${PERKS[id].color}" title="${esc(PERKS[id].name)}">${esc(PERKS[id].name[0])}</span>`).join('')); }
  setPowers(dbl, insta) {
    let h = '';
    if (dbl > 0) h += `<span class="pw dbl${dbl < 5 ? ' blink' : ''}">2X <small>${Math.ceil(dbl)}</small></span>`;
    if (insta > 0) h += `<span class="pw insta${insta < 5 ? ' blink' : ''}">ONE HIT <small>${Math.ceil(insta)}</small></span>`;
    this.set('pow', this.pow, h);
  }
  prompt(text) { this.set('prompt', this.promptEl, text ? esc(text).replace(/\[(.+?)\]/g, '<kbd>$1</kbd>') : ''); this.promptEl.classList.toggle('on', !!text); }
  crosshair(gap, on, style) {
    if (style === 'off') on = false;
    this.xh.style.opacity = on ? 1 : 0;
    if (style === 'dot') { this.xh.className = 'dot'; return; }
    this.xh.className = '';
    this.xh.style.setProperty('--g', clamp(gap, 4, 80).toFixed(1) + 'px');
  }
  hit(kind) {
    this.hm.className = ''; void this.hm.offsetWidth; this.hm.className = 'on ' + kind;
  }
  msg(big, small = '', dur = 3, cls = '') {
    this.msgEl.innerHTML = `<div class="big">${esc(big)}</div>${small ? `<div class="small">${esc(small)}</div>` : ''}`;
    this.msgEl.className = 'on ' + cls; clearTimeout(this.msgTO); this.msgTO = setTimeout(() => { this.msgEl.className = ''; }, dur * 1000);
  }
  mapIntro(name, area) {
    this.mapEl.innerHTML = `<div>${esc(name)}</div><small>${esc(area)}</small>`; this.mapEl.className = 'on';
    clearTimeout(this.mapTO); this.mapTO = setTimeout(() => { this.mapEl.className = ''; }, 4500);
  }
  xp(n, label) {
    const d = document.createElement('div'); d.className = 'xpp'; d.textContent = `+${n} XP${label ? ' ' + label : ''}`;
    this.xpEl.appendChild(d); setTimeout(() => d.remove(), 1600);
    while (this.xpEl.children.length > 4) this.xpEl.firstChild.remove();
  }
  // world-space damage numbers: caller passes projected screen coords
  dmgNum(x, y, val, head) {
    if (this.numList.length > 24) { const o = this.numList.shift(); o.remove(); }
    const d = document.createElement('div'); d.className = 'num' + (head ? ' head' : ''); d.textContent = Math.round(val);
    d.style.left = x + 'px'; d.style.top = y + 'px'; this.nums.appendChild(d); this.numList.push(d);
    setTimeout(() => { d.remove(); const i = this.numList.indexOf(d); if (i >= 0) this.numList.splice(i, 1); }, 700);
  }
  down(on, text) { this.downEl.className = on ? 'on' : ''; if (on) this.downEl.innerHTML = `<div>${esc(text)}</div>`; }
  scope(on) { this.scopeEl.classList.toggle('on', !!on); }
  score(on, rows) {
    this.scoreEl.classList.toggle('on', !!on);
    if (on && rows) this.scoreEl.innerHTML = '<table>' + rows.map(([k, v]) => `<tr><td>${esc(k)}</td><td>${esc(v)}</td></tr>`).join('') + '</table>';
  }
  fps(v) { this.fpsEl.style.display = v === null ? 'none' : 'block'; if (v !== null) this.fpsEl.textContent = v + ' FPS'; }
  reset() {
    this.last = {}; this.pops.innerHTML = ''; this.nums.innerHTML = ''; this.numList = []; this.msgEl.className = ''; this.down(false);
    this.scope(false); this.score(false); this.prompt(''); this.setPowers(0, 0); this.xpEl.innerHTML = '';
  }
}
