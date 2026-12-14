// Boot, the menu/match switch, settings and the frame loop.
import { THREE, $, clamp } from './util.js';
import { Gfx, PRESETS, resolveQuality } from './gfx.js';
import { loadAssets } from './assets.js';
import { audioInit, setVolumes, music, stopMusic, stopAmbience, SFX } from './audio.js';
import { Input } from './input.js';
import { HUD } from './hud.js';
import { Game } from './game.js';
import { MenuScene } from './menu3d.js';
import { Profile } from './profile.js';
import { UI } from './ui.js';
import { warmZombies } from './zombies.js';
import { MAPS } from './maps.js';

const LOWER = { ultra: 'high', high: 'medium', medium: 'low' };

class App {
  constructor() {
    this.canvas = $('c');
    this.profile = new Profile();
    this.inMatch = false;
  }
  get settings() { return this.profile.settings; }

  async boot() {
    const bar = $('loadBar'), txt = $('loadTxt');
    try { this.gfx = new Gfx(this.canvas); }
    catch (e) { txt.textContent = 'Your browser could not start 3D graphics (WebGL). Try another browser or turn on hardware acceleration.'; return; }
    const gfx = this.gfx;
    this.quality = resolveQuality(this.settings.quality);
    gfx.setQuality(this.quality);
    this.input = new Input(this.canvas);
    this.hud = new HUD();
    this.input.onPause = lost => this.pause(lost);
    this.applySettings();
    // textures: the folder is picked once, at boot
    const q = PRESETS[this.quality];
    const aniso = Math.min(q.aniso, gfx.renderer.capabilities.getMaxAnisotropy());
    txt.textContent = 'Loading textures';
    const failed = await loadAssets(q.tex, aniso, f => { bar.style.width = (f * 80).toFixed(1) + '%'; });
    if (failed) console.warn(failed + ' textures failed to load');
    txt.textContent = 'Raising the dead';
    await frame();
    warmZombies(); bar.style.width = '88%';
    await frame();
    this.connecting = this.profile.connect().then(ok => { if (ok && this.ui && ['home', 'clans', 'leaders'].includes(this.ui.screen)) this.ui.render(); });
    this.menu = new MenuScene(gfx);
    this.menu.build(); this.menu.setOperator(this.profile.data.loadout);
    txt.textContent = 'Building the menu'; bar.style.width = '96%';
    await frame();
    gfx.renderer.compile(gfx.scene, gfx.camera);
    this.game = new Game(this);
    this.ui = new UI(this);
    this.ui.open('home');
    if (!this.profile.data.callsign) this.ui.open('callsign', { push: true });
    bar.style.width = '100%';
    const L = $('loading'); L.classList.add('done'); setTimeout(() => L.remove(), 900);
    this.armAudio();
    addEventListener('keydown', e => {
      if (e.code !== 'Escape' || !this.ui.screen) return;
      if (this.ui.screen === 'pause') { e.preventDefault(); this.resume(); }
      else if (!['home', 'over'].includes(this.ui.screen) && !(this.ui.screen === 'callsign' && !this.profile.data.callsign)) this.ui.back();
    });
    document.addEventListener('visibilitychange', () => { if (document.hidden && this.inMatch && !this.game.paused) this.pause(true); });
    this.last = performance.now(); this.fpsAcc = 0; this.fpsN = 0; this.fpsT = 0; this.autoT = 0; this.autoSamples = [];
    requestAnimationFrame(t => this.loop(t));
    window.__BW = this; this.THREE = THREE; // used by the automated checks
  }
  // sound can only start after the player touches the page
  armAudio() {
    const go = () => {
      audioInit(); setVolumes(this.settings);
      if (!this.inMatch) music('menu');
      removeEventListener('pointerdown', go, true); removeEventListener('keydown', go, true);
    };
    addEventListener('pointerdown', go, true); addEventListener('keydown', go, true);
  }

  applySettings(key) {
    const s = this.settings;
    if (!key || key === 'quality') {
      const q = resolveQuality(s.quality);
      if (this.gfx && q !== this.gfx.qName) { this.gfx.setQuality(q); this.quality = q; }
    }
    setVolumes(s);
    Object.assign(this.input.settings, { sens: s.sens, adsSens: s.adsSens, touchSens: s.touchSens, invertY: s.invertY, touchSize: s.touchSize });
    document.documentElement.style.setProperty('--tsize', s.touchSize || 1);
    this.hud.fps(s.fps ? 0 : null);
    if (key === 'flashlight' && this.inMatch && this.game.flashOn !== undefined) {} // the in-match toggle stays with the player
  }

  // ---------- match flow ----------
  play(mapId) {
    if (!MAPS[mapId] || !this.profile.mapOpen(mapId)) return;
    audioInit(); setVolumes(this.settings);
    this.ui.hide();
    const veil = $('veil'); veil.innerHTML = `<div><small>Deploying to</small><b></b><i></i></div>`; veil.querySelector('b').textContent = MAPS[mapId].name; veil.className = 'on';
    if (!this.input.touch) this.input.lock(); // pointer lock has to start inside the click
    stopMusic();
    setTimeout(() => {
      this.menu.dispose();
      this.game.start(mapId, this.profile.matchLoadout());
      try { this.gfx.renderer.compile(this.gfx.scene, this.gfx.camera); this.gfx.renderer.compile(this.gfx.vScene, this.gfx.vCam); } catch (e) {}
      this.inMatch = true;
      document.body.classList.add('playing');
      this.applySettings();
      this.last = performance.now();
      setTimeout(() => { veil.className = ''; }, 150);
    }, 60);
  }
  pause(lost) {
    if (!this.inMatch || this.game.paused || this.game.over || this.ui.screen) return;
    this.game.paused = true; this.input.enabled = false; this.input.unlock(); this.input.resetTouch && this.input.resetTouch();
    this.hud.score(false);
    document.body.classList.add('paused');
    this.ui.open('pause');
  }
  resume() {
    if (!this.inMatch) return;
    this.ui.hide();
    document.body.classList.remove('paused');
    this.game.paused = false; this.input.enabled = true; this.input.clearEdges();
    if (!this.input.touch) this.input.lock();
    this.last = performance.now();
  }
  endMatch() { // from the pause menu
    if (!this.inMatch) return;
    this.finish(this.game.quit());
  }
  gameOver(sum) { this.finish(sum); }
  finish(sum) {
    this.inMatch = false;
    this.game.end(); this.game.clearScene();
    document.body.classList.remove('playing', 'paused');
    const rec = this.profile.record(sum);
    this.menu.build(); this.menu.setOperator(this.profile.data.loadout);
    this.gfx.renderer.compile(this.gfx.scene, this.gfx.camera);
    stopAmbience(); music('menu');
    if (rec.after > rec.before) SFX.levelup();
    this.ui.showOver(sum, rec);
    this.last = performance.now();
  }
  toMenu() { this.ui.stack = []; this.ui.open('home'); }

  // ---------- frame loop ----------
  loop(now) {
    requestAnimationFrame(t => this.loop(t));
    let dt = (now - this.last) / 1000; this.last = now;
    if (!(dt > 0)) return;
    dt = Math.min(dt, 0.1);
    const g = this.game;
    try {
      if (this.inMatch && g.active) {
        g.update(dt);
        this.gfx.render(dt, g.post || {});
      } else if (this.menu.active) {
        this.menu.update(dt);
        this.gfx.render(dt, { bright: this.settings.brightness || 1, vig: 1.15 });
      }
    } catch (e) { console.error(e); }
    // fps readout and a one-time automatic step down when "Auto" quality runs slow
    this.fpsAcc += dt; this.fpsN++;
    if (this.fpsAcc >= 0.5) {
      const fps = Math.round(this.fpsN / this.fpsAcc); this.fpsAcc = 0; this.fpsN = 0;
      if (this.settings.fps) this.hud.fps(fps), $('mfps').textContent = fps + ' FPS';
      if (this.settings.quality === 'auto' && !this.autoDone && !document.hidden) {
        this.autoSamples.push(fps);
        if (this.autoSamples.length >= 10) {
          const avg = this.autoSamples.slice(2).reduce((a, b) => a + b, 0) / (this.autoSamples.length - 2);
          this.autoSamples = [];
          if (avg < 30 && LOWER[this.gfx.qName]) { this.gfx.setQuality(LOWER[this.gfx.qName]); this.quality = this.gfx.qName; }
          else this.autoDone = true;
        }
      }
    }
    $('mfps').style.display = this.settings.fps && !this.inMatch ? 'block' : 'none';
  }
}
const frame = () => new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));

new App().boot().catch(e => { console.error(e && e.stack || e); const t = $('loadTxt'); if (t) t.textContent = 'Something went wrong while loading: ' + (e && e.message || e); });
