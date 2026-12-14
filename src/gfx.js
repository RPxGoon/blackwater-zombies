// Renderer, post-processing, sky and quality presets.
import { THREE, isTouch } from './util.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { FXAAPass } from 'three/addons/postprocessing/FXAAPass.js';
import { Pass } from 'three/addons/postprocessing/Pass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

// soft studio light for things held in hand, so metal reads even on a black night
let roomEnvTex = null;
export function roomEnv(renderer) {
  if (roomEnvTex) return roomEnvTex;
  const pm = new THREE.PMREMGenerator(renderer);
  roomEnvTex = pm.fromScene(new RoomEnvironment(), 0.04).texture; pm.dispose();
  return roomEnvTex;
}

export const PRESETS = {
  low:    { label: 'Low', pr: 0.85, prMax: 1.0, shadow: 1024, spotShadows: 0, post: 0, ao: 0, bloom: 0, tex: 'lo', aniso: 2, maxZ: 16, decals: 24, particles: 0.5, flashShadow: 0, dist: 60 },
  medium: { label: 'Medium', pr: 1, prMax: 1.35, shadow: 2048, spotShadows: 1, post: 1, ao: 0, bloom: 1, tex: 'lo', aniso: 4, maxZ: 22, decals: 50, particles: 0.8, flashShadow: 0, dist: 80 },
  high:   { label: 'High', pr: 1, prMax: 1.6, shadow: 2048, spotShadows: 2, post: 1, ao: 1, bloom: 1, tex: 'hi', aniso: 8, maxZ: 26, decals: 90, particles: 1, flashShadow: 1, dist: 100 },
  ultra:  { label: 'Ultra', pr: 1, prMax: 2, shadow: 4096, spotShadows: 3, post: 1, ao: 1, bloom: 1, tex: 'hi', aniso: 16, maxZ: 30, decals: 140, particles: 1.2, flashShadow: 1, dist: 120 },
};
export function resolveQuality(q) { return q === 'auto' ? (isTouch() ? 'low' : 'high') : (PRESETS[q] ? q : 'high'); }

// final look: vignette, grain, slight lens fringe, colour grade, hurt flash, low-health desaturation
const GradeShader = {
  uniforms: { tDiffuse: { value: null }, time: { value: 0 }, hurt: { value: 0 }, low: { value: 0 }, flash: { value: 0 }, bright: { value: 1 }, vig: { value: 1 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float time, hurt, low, flash, bright, vig; varying vec2 vUv;
    float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)))*43758.5453); }
    void main(){
      vec2 d = vUv-.5; float r = length(d);
      float ca = .0018 + hurt*.006;
      vec3 c; c.r = texture2D(tDiffuse, vUv + d*ca).r; c.g = texture2D(tDiffuse, vUv).g; c.b = texture2D(tDiffuse, vUv - d*ca).b;
      c *= bright;
      // teal shadows, warm highlights
      float l = dot(c, vec3(.299,.587,.114));
      c = mix(c, c*vec3(.86,1.0,1.08), (1.-smoothstep(.0,.45,l))*.55);
      c = mix(c, c*vec3(1.06,1.0,.9), smoothstep(.45,1.,l)*.5);
      c = mix(c, vec3(l), low*.65);
      c += vec3(.8,.85,1.)*flash;
      c = mix(c, c*vec3(1.5,.35,.3)+vec3(.12,0.,0.), hurt*.45*smoothstep(.15,.75,r+hurt*.2));
      c *= mix(1., 1.-smoothstep(.35,.9,r)*.85, vig);
      c += (h(vUv*vec2(1920.,1080.)+fract(time)*91.)-.5)*.045;
      gl_FragColor = vec4(c,1.);
    }`,
};

// draws the first-person gun on top of the world with its own camera
class OverlayPass extends Pass {
  constructor(scene, camera) { super(); this.scene = scene; this.camera = camera; this.needsSwap = false; }
  render(renderer, writeBuffer, readBuffer) {
    renderer.setRenderTarget(this.renderToScreen ? null : readBuffer);
    renderer.clearDepth();
    renderer.render(this.scene, this.camera);
  }
}

export class Gfx {
  constructor(canvas) {
    this.canvas = canvas;
    this.ok = true;
    try {
      this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
    } catch (e) { this.ok = false; throw e; }
    const r = this.renderer;
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.0;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    r.autoClear = false;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(78, 1, 0.05, 260);
    this.vScene = new THREE.Scene();     // viewmodel
    this.vCam = new THREE.PerspectiveCamera(58, 1, 0.01, 10);
    this.composer = null;
    this.q = PRESETS.high;
    this.grade = null;
    this.time = 0;
    addEventListener('resize', () => this.resize());
  }
  setQuality(name) {
    this.qName = name; this.q = PRESETS[name];
    const r = this.renderer, q = this.q;
    r.shadowMap.type = name === 'low' ? THREE.PCFShadowMap : THREE.PCFShadowMap;
    this.buildComposer();
    this.resize();
  }
  buildComposer() {
    const q = this.q, r = this.renderer;
    if (this.composer) { this.composer.dispose && this.composer.dispose(); this.composer = null; }
    if (!q.post) return;
    const c = new EffectComposer(r, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 0 }));
    c.addPass(new RenderPass(this.scene, this.camera));
    if (q.ao) {
      const ao = new GTAOPass(this.scene, this.camera, 4, 4);
      ao.output = GTAOPass.OUTPUT.Default;
      ao.blendIntensity = 0.9;
      ao.updateGtaoMaterial({ radius: 0.6, distanceExponent: 1.4, thickness: 1.2, scale: 1, samples: 12, distanceFallOff: 1 });
      ao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 12 });
      this.ao = ao; c.addPass(ao);
    } else this.ao = null;
    c.addPass(new OverlayPass(this.vScene, this.vCam));
    if (q.bloom) { this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.55, 0.5, 0.82); c.addPass(this.bloom); } else this.bloom = null;
    c.addPass(new OutputPass());
    this.grade = new ShaderPass(GradeShader); c.addPass(this.grade);
    this.fxaa = new FXAAPass(); c.addPass(this.fxaa);
    this.composer = c;
  }
  resize() {
    const w = innerWidth, h = innerHeight, q = this.q;
    const pr = Math.min((devicePixelRatio || 1) * q.pr, q.prMax) * (this.renderScale || 1);
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = this.vCam.aspect = w / h;
    this.camera.updateProjectionMatrix(); this.vCam.updateProjectionMatrix();
    if (this.composer) {
      this.composer.setPixelRatio(pr); this.composer.setSize(w, h);
      if (this.ao) this.ao.setSize(Math.floor(w * pr * 0.5), Math.floor(h * pr * 0.5));
      if (this.fxaa) this.fxaa.setSize(w * pr, h * pr);
    }
  }
  render(dt, fx) {
    this.time += dt;
    const r = this.renderer;
    r.toneMappingExposure = (fx.bright || 1) * (this.exposure || 1);
    if (this.composer) {
      const u = this.grade.uniforms;
      u.time.value = this.time; u.hurt.value = fx.hurt || 0; u.low.value = fx.low || 0; u.flash.value = fx.flash || 0; u.bright.value = 1;
      u.vig.value = fx.vig ?? 1;
      this.composer.render(dt);
    } else {
      r.setRenderTarget(null);
      r.clear();
      r.render(this.scene, this.camera);
      r.clearDepth();
      r.render(this.vScene, this.vCam);
    }
  }
}

// Night sky dome: gradient, stars, moon, drifting clouds, lightning.
export function makeSky(opts) {
  const u = {
    top: { value: new THREE.Color(opts.top || 0x04060c) }, mid: { value: new THREE.Color(opts.mid || 0x0d1420) },
    hor: { value: new THREE.Color(opts.hor || 0x1c2430) }, moonDir: { value: new THREE.Vector3(...(opts.moon || [-0.4, 0.55, -0.7])).normalize() },
    time: { value: 0 }, flash: { value: 0 }, cloud: { value: opts.cloud ?? 0.7 }, tint: { value: new THREE.Color(opts.tint || 0xffffff) },
  };
  const m = new THREE.ShaderMaterial({
    uniforms: u, side: THREE.BackSide, depthWrite: false, fog: false,
    vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); vec4 p = projectionMatrix*modelViewMatrix*vec4(position,1.); gl_Position = p.xyww; }',
    fragmentShader: `uniform vec3 top, mid, hor, moonDir, tint; uniform float time, flash, cloud; varying vec3 vD;
      float h(vec3 p){ p = fract(p*.3183099+.1); p*=17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
      float n(vec3 x){ vec3 i=floor(x), f=fract(x); f=f*f*(3.-2.*f);
        return mix(mix(mix(h(i),h(i+vec3(1,0,0)),f.x),mix(h(i+vec3(0,1,0)),h(i+vec3(1,1,0)),f.x),f.y),
                   mix(mix(h(i+vec3(0,0,1)),h(i+vec3(1,0,1)),f.x),mix(h(i+vec3(0,1,1)),h(i+vec3(1,1,1)),f.x),f.y),f.z); }
      float fbm(vec3 p){ float a=.5, s=0.; for(int i=0;i<5;i++){ s+=a*n(p); p*=2.03; a*=.5; } return s; }
      void main(){
        vec3 d = normalize(vD); float y = d.y;
        vec3 c = mix(hor, mid, smoothstep(-.05,.25,y)); c = mix(c, top, smoothstep(.25,.9,y));
        float st = step(.9985, h(floor(d*420.))) * smoothstep(.05,.4,y);
        c += st * (.6+.4*sin(time*3.+h(floor(d*420.))*40.));
        float md = dot(d, moonDir);
        c += vec3(.95,.97,1.) * smoothstep(.9993,.9996,md) * 1.6 * tint;
        c += vec3(.25,.3,.4) * pow(max(md,0.),180.) * .9 * tint + vec3(.06,.08,.12)*pow(max(md,0.),12.);
        vec2 uv = d.xz/(y+.25);
        float cl = fbm(vec3(uv*1.4 + vec2(time*.012, time*.004), time*.01));
        cl = smoothstep(.45,.85,cl) * cloud * smoothstep(-.02,.3,y);
        vec3 cc = mix(vec3(.03,.035,.045), vec3(.16,.18,.22)*tint, pow(max(md,0.),6.));
        c = mix(c, cc + flash*vec3(.6,.65,.8), cl);
        c += flash * vec3(.35,.38,.5) * (1.-cl*.3) * smoothstep(-.1,.6,y);
        c = mix(c, hor, 1.-smoothstep(-.12,.06,y));
        gl_FragColor = vec4(c,1.);
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(200, 32, 16), m);
  mesh.frustumCulled = false; mesh.renderOrder = -10;
  mesh.userData.u = u;
  return mesh;
}

// environment light for PBR reflections: a blurred copy of the sky plus a faint ground
export function makeEnv(renderer, skyOpts) {
  const pm = new THREE.PMREMGenerator(renderer);
  const s = new THREE.Scene();
  const sky = makeSky({ ...skyOpts, cloud: 0.2 });
  s.add(sky);
  const g = new THREE.Mesh(new THREE.CircleGeometry(150, 16), new THREE.MeshBasicMaterial({ color: skyOpts.ground || 0x0b0c0e }));
  g.rotation.x = -Math.PI / 2; g.position.y = -2; s.add(g);
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(3, 8, 8), new THREE.MeshBasicMaterial({ color: skyOpts.envLamp || 0x553311 }));
  lamp.position.set(20, 8, 10); s.add(lamp);
  const rt = pm.fromScene(s, 0.04);
  pm.dispose();
  return rt.texture;
}
