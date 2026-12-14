// Keyboard, mouse and touch input in one place.
import { isTouch, clamp } from './util.js';

const KEYMAP = {
  KeyW: 'fwd', ArrowUp: 'fwd', KeyS: 'back', ArrowDown: 'back', KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right',
  Space: 'jump', ShiftLeft: 'sprint', ShiftRight: 'sprint', KeyC: 'crouch', ControlLeft: 'crouch', KeyR: 'reload', KeyE: 'use', KeyF: 'use',
  KeyV: 'melee', KeyG: 'grenade', KeyQ: 'swap', Digit1: 'slot1', Digit2: 'slot2', Digit3: 'slot3', KeyL: 'flash', KeyT: 'flash',
  Escape: 'pause', KeyP: 'pause', Tab: 'score',
};

export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.held = {}; this.edge = {};
    this.look = { dx: 0, dy: 0 }; this.move = { x: 0, y: 0 };
    this.touch = isTouch(); this.locked = false; this.enabled = false;
    this.mouseFire = false; this.mouseAim = false; this.aimToggle = false; this.sprintToggle = false;
    this.settings = { sens: 1, touchSens: 1, invertY: false };
    this.onPause = null;
    addEventListener('keydown', e => {
      const a = KEYMAP[e.code]; if (!a) return;
      if (a === 'score' || (this.enabled && a !== 'pause')) e.preventDefault();
      if (!this.held[a]) this.edge[a] = true; this.held[a] = true;
      if (a === 'pause' && this.enabled && this.onPause) this.onPause();
    });
    addEventListener('keyup', e => { const a = KEYMAP[e.code]; if (a) this.held[a] = false; });
    addEventListener('blur', () => { this.held = {}; this.mouseFire = this.mouseAim = false; });
    canvas.addEventListener('mousedown', e => {
      if (!this.enabled || this.touch) return;
      if (!this.locked) { this.lock(); return; }
      if (e.button === 0) { this.mouseFire = true; this.edge.fire = true; }
      if (e.button === 2) this.mouseAim = true;
    });
    addEventListener('mouseup', e => { if (e.button === 0) this.mouseFire = false; if (e.button === 2) this.mouseAim = false; });
    addEventListener('contextmenu', e => { if (this.enabled) e.preventDefault(); });
    addEventListener('mousemove', e => {
      if (!this.locked || !this.enabled) return;
      if (Math.abs(e.movementX) > 400 || Math.abs(e.movementY) > 400) return; // browser glitch spikes
      this.look.dx += e.movementX * 0.0022 * this.settings.sens; this.look.dy += e.movementY * 0.0022 * this.settings.sens * (this.settings.invertY ? -1 : 1);
    });
    addEventListener('wheel', e => { if (this.enabled && this.locked) this.edge.swap = true; }, { passive: true });
    document.addEventListener('pointerlockchange', () => {
      const was = this.locked; this.locked = document.pointerLockElement === canvas;
      if (was && !this.locked && this.enabled && !this.touch && this.onPause) this.onPause(true);
    });
    if (this.touch) this.buildTouch();
  }
  lock() { if (this.touch) return; try { const p = this.canvas.requestPointerLock({ unadjustedMovement: true }); if (p && p.catch) p.catch(() => { try { this.canvas.requestPointerLock(); } catch (e) {} }); } catch (e) { try { this.canvas.requestPointerLock(); } catch (e2) {} } }
  unlock() { if (document.pointerLockElement) document.exitPointerLock(); }
  // actions
  get fire() { return this.mouseFire || this.tFire; }
  get aim() { return this.touch ? this.aimToggle : this.mouseAim; }
  get sprint() { return this.held.sprint || this.tSprint; }
  get crouch() { return this.held.crouch || this.tCrouch; }
  get useHeld() { return this.held.use || this.tUse; }
  take(a) { const v = !!this.edge[a]; this.edge[a] = false; return v; }
  frame() { // call once per frame after reading
    if (!this.touch) {
      this.move.x = (this.held.right ? 1 : 0) - (this.held.left ? 1 : 0);
      this.move.y = (this.held.fwd ? 1 : 0) - (this.held.back ? 1 : 0);
      const l = Math.hypot(this.move.x, this.move.y); if (l > 1) { this.move.x /= l; this.move.y /= l; }
    }
  }
  consumeLook() { const d = { dx: this.look.dx, dy: this.look.dy }; this.look.dx = this.look.dy = 0; return d; }
  clearEdges() { this.edge = {}; this.look.dx = this.look.dy = 0; }
  // ---- touch ----
  buildTouch() {
    const root = document.getElementById('touch');
    if (!root) return;
    root.innerHTML = `
      <div class="stick" id="tStick"><div class="nub" id="tNub"></div></div>
      <button class="tb big" data-k="fire"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M12 2v5M12 17v5M2 12h5M17 12h5"/></svg></button>
      <button class="tb" data-k="aim">AIM</button>
      <button class="tb" data-k="reload">R</button>
      <button class="tb" data-k="jump">JUMP</button>
      <button class="tb" data-k="crouch">DUCK</button>
      <button class="tb" data-k="melee">KNIFE</button>
      <button class="tb" data-k="grenade">NADE</button>
      <button class="tb" data-k="swap">SWAP</button>
      <button class="tb use" data-k="use">USE</button>
      <button class="tb small" data-k="flash">LIGHT</button>
      <button class="tb small" data-k="pause">II</button>`;
    this.tRoot = root;
    const stick = root.querySelector('#tStick'), nub = root.querySelector('#tNub');
    let stickId = null, sx = 0, sy = 0; const lookIds = new Map();
    const R = () => 52 * (this.settings.touchSize || 1);
    const setNub = (x, y) => { nub.style.transform = `translate(${x}px,${y}px)`; };
    const onStart = e => {
      if (!this.enabled) return;
      for (const t of e.changedTouches) {
        const el = document.elementFromPoint(t.clientX, t.clientY), btn = el && el.closest('.tb');
        if (btn) {
          const k = btn.dataset.k; btn.classList.add('on');
          if (k === 'fire') { this.tFire = true; this.edge.fire = true; lookIds.set(t.identifier, { x: t.clientX, y: t.clientY, btn, k }); }
          else if (k === 'aim') { this.aimToggle = !this.aimToggle; btn.classList.toggle('lit', this.aimToggle); lookIds.set(t.identifier, { x: t.clientX, y: t.clientY, btn, k }); }
          else if (k === 'crouch') { this.tCrouch = !this.tCrouch; btn.classList.toggle('lit', this.tCrouch); lookIds.set(t.identifier, { btn, k, noLook: 1 }); }
          else if (k === 'use') { this.tUse = true; this.edge.use = true; lookIds.set(t.identifier, { btn, k, noLook: 1 }); }
          else if (k === 'pause') { this.onPause && this.onPause(); }
          else { this.edge[k] = true; lookIds.set(t.identifier, { btn, k, noLook: 1 }); }
          e.preventDefault(); continue;
        }
        if (t.clientX < innerWidth * 0.42 && stickId === null) {
          stickId = t.identifier; sx = t.clientX; sy = t.clientY;
          stick.style.left = (sx - 70) + 'px'; stick.style.top = (sy - 70) + 'px'; stick.classList.add('on');
        } else lookIds.set(t.identifier, { x: t.clientX, y: t.clientY });
        e.preventDefault();
      }
    };
    const onMove = e => {
      for (const t of e.changedTouches) {
        if (t.identifier === stickId) {
          let dx = t.clientX - sx, dy = t.clientY - sy; const L = Math.hypot(dx, dy), r = R();
          if (L > r) { dx *= r / L; dy *= r / L; }
          setNub(dx, dy); this.move.x = dx / r; this.move.y = -dy / r;
          this.tSprint = this.sprintToggle || (L > r * 1.35 && -dy > r * 0.6);
        } else if (lookIds.has(t.identifier)) {
          const s = lookIds.get(t.identifier); if (s.noLook) continue;
          const k = 0.0058 * (this.settings.touchSens || 1);
          this.look.dx += (t.clientX - s.x) * k; this.look.dy += (t.clientY - s.y) * k * (this.settings.invertY ? -1 : 1);
          s.x = t.clientX; s.y = t.clientY;
        }
      }
      e.preventDefault();
    };
    const onEnd = e => {
      for (const t of e.changedTouches) {
        if (t.identifier === stickId) { stickId = null; this.move.x = this.move.y = 0; this.tSprint = false; setNub(0, 0); stick.classList.remove('on'); }
        const s = lookIds.get(t.identifier);
        if (s) { if (s.btn) s.btn.classList.remove('on'); if (s.k === 'fire') this.tFire = false; if (s.k === 'use') this.tUse = false; lookIds.delete(t.identifier); }
      }
    };
    root.addEventListener('touchstart', onStart, { passive: false });
    root.addEventListener('touchmove', onMove, { passive: false });
    root.addEventListener('touchend', onEnd); root.addEventListener('touchcancel', onEnd);
  }
  resetTouch() { this.tFire = this.tUse = this.tSprint = false; this.tCrouch = false; this.aimToggle = false; this.move.x = this.move.y = 0; if (this.tRoot) this.tRoot.querySelectorAll('.lit').forEach(b => b.classList.remove('lit')); }
  showUse(on) { if (this.tRoot) this.tRoot.querySelector('.use').classList.toggle('show', !!on); }
}
