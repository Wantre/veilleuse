import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';

/* Sang à l'écran : éclaboussures organiques depuis les bords, centre dégagé */
function screenBlood() {
  const W = 2048, H = 1024, c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d');
  let seed = 7; const R = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const blob = (x, y, r, col, n = 22) => { g.fillStyle = col; g.beginPath(); for (let i = 0; i <= n; i++) { const a = i / n * Math.PI * 2, rr = r * (0.72 + R() * 0.45); g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); } g.fill(); };
  const splat = (x, y, s) => {
    blob(x, y, 90 * s, 'rgba(70,2,4,0.95)'); blob(x, y, 60 * s, 'rgba(110,6,8,0.9)');
    for (let i = 0; i < 70; i++) { const a = R() * Math.PI * 2, d = (60 + Math.pow(R(), 1.6) * 420) * s; const r = Math.max(1.5, (14 - d / (36 * s)) * s * (0.4 + R())); blob(x + Math.cos(a) * d, y + Math.sin(a) * d, r, R() < 0.5 ? 'rgba(120,8,8,0.92)' : 'rgba(80,3,5,0.95)', 10); }
    for (let i = 0; i < 7; i++) { const a = R() * Math.PI * 2; for (let k = 0; k < 8; k++) { const d = (90 + k * 26 + R() * 20) * s; blob(x + Math.cos(a) * d, y + Math.sin(a) * d, Math.max(2, (16 - k * 1.8) * s), 'rgba(105,5,7,0.92)', 12); } }
  };
  // bord : sang qui envahit depuis les côtés
  const gr = g.createRadialGradient(W / 2, H / 2, H * 0.32, W / 2, H / 2, W * 0.62);
  gr.addColorStop(0, 'rgba(60,0,2,0)'); gr.addColorStop(0.7, 'rgba(60,0,2,0.55)'); gr.addColorStop(1, 'rgba(40,0,1,0.95)');
  g.fillStyle = gr; g.fillRect(0, 0, W, H);
  splat(260, 230, 1.3); splat(1760, 820, 1.5); splat(1850, 140, 0.9); splat(180, 880, 1.0); splat(1080, 60, 0.7);
  // coulures fines
  for (let i = 0; i < 12; i++) { const x = R() * W, len = 80 + R() * 380, w = 3 + R() * 7; const y0 = R() < 0.6 ? 0 : R() * 200; g.fillStyle = 'rgba(100,5,7,0.92)'; g.beginPath(); g.moveTo(x - w, y0); g.quadraticCurveTo(x - w * 0.4, y0 + len * 0.8, x, y0 + len); g.quadraticCurveTo(x + w * 0.4, y0 + len * 0.8, x + w, y0); g.fill(); blob(x, y0 + len, w * 1.1, 'rgba(100,5,7,0.92)', 10); }
  const c2 = document.createElement('canvas'); c2.width = W; c2.height = H; const g2 = c2.getContext('2d'); g2.filter = 'blur(2px)'; g2.drawImage(c, 0, 0);
  const t = new THREE.CanvasTexture(c2); t.colorSpace = THREE.SRGBColorSpace; return t;
}

const FINAL = {
  uniforms: {
    tDiffuse: { value: null }, uT: { value: 0 }, uGrain: { value: 0.06 }, uVig: { value: 0.35 }, uCA: { value: 0 }, uDist: { value: 0 },
    uBlood: { value: 0 }, tBlood: { value: null }, uBlack: { value: 0 }, uFlash: { value: 0 }, uRes: { value: new THREE.Vector2(1, 1) }, uDesat: { value: 0 }, uBright: { value: 1 }, uGamma: { value: 1 }, uFloor: { value: 0.01 }, uAdapt: { value: 0 }, uPulse: { value: 0 }, uTunnel: { value: 0 }, uLucid: { value: 0 }, uWarm: { value: 0 }, uDof: { value: 0 }, uFocus: { value: new THREE.Vector2(0.5, 0.5) },
  },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
  fragmentShader: `uniform sampler2D tDiffuse, tBlood; uniform float uT,uGrain,uVig,uCA,uDist,uBlood,uBlack,uFlash,uDesat,uBright,uPulse,uTunnel,uLucid,uWarm,uGamma,uFloor,uAdapt,uDof; uniform vec2 uRes,uFocus; varying vec2 vUv;
    float h(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }
    void main(){
      vec2 uv = vUv; vec2 c = uv - 0.5;
      float r2 = dot(c,c);
      uv += c * r2 * uDist * 0.6;
      uv.x += sin(uv.y*40.0 + uT*30.0) * 0.004 * uDist;
      // perte de lucidité : les murs respirent
      uv += vec2(sin(uv.y*7.0 + uT*0.9), cos(uv.x*6.0 - uT*0.7)) * 0.006 * uLucid;
      vec2 off = c * (0.004 + r2*0.02) * uCA * 3.0;
      vec3 col = vec3(texture2D(tDiffuse, uv + off).r, texture2D(tDiffuse, uv).g, texture2D(tDiffuse, uv - off).b);
      // prémonition : le flou se resserre vers le centre, aspiré
      if (uTunnel > 0.001) { vec3 acc = col; for (int i = 1; i < 7; i++) { float k = float(i) / 7.0 * 0.12 * uTunnel; acc += texture2D(tDiffuse, mix(uv, vec2(0.5), k)).rgb; } col = acc / 7.0; }
      // flou de profondeur (attaque) : le fond se défait autour de la créature, nette au point
      if (uDof > 0.001) { float rr = uDof * smoothstep(0.1, 0.5, length((uv - uFocus) * vec2(uRes.x / uRes.y, 1.0))) * 0.011; vec3 acc = col; for (int i = 0; i < 10; i++) { float a = float(i) * 2.39996; float rad = sqrt((float(i) + 0.5) / 10.0) * rr; acc += texture2D(tDiffuse, uv + vec2(cos(a), sin(a)) * rad * vec2(uRes.y / uRes.x, 1.0)).rgb; } col = acc / 11.0; }
      // image fantôme (lucidité)
      if (uLucid > 0.01) { vec3 gh = texture2D(tDiffuse, uv + vec2(sin(uT*0.5), cos(uT*0.37)) * 0.012 * uLucid).rgb; col = mix(col, max(col, gh), 0.5 * uLucid); }
      // courbe de tons : gain, adaptation de l'œil dans le noir profond (cachette), relèvement des ombres
      col *= uBright;
      float l0 = dot(col, vec3(0.333));
      col *= 1.0 + uAdapt * (1.0 - smoothstep(0.0, 0.2, l0));
      col = pow(max(col, vec3(0.0)), vec3(uGamma));
      col = mix(col, col * vec3(1.25, 1.0, 0.72), uWarm);
      float l = dot(col, vec3(0.299,0.587,0.114));
      col = mix(col, vec3(l)*vec3(1.0,0.95,0.92), uDesat);
      float vig = smoothstep(0.85, 0.2, length(c*vec2(1.0,1.15)) * (1.0 + uVig*0.9 + uPulse*0.25 + uTunnel*1.2));
      col *= mix(1.0, vig, 0.55 + uVig*0.45);
      float g = h(vUv*uRes + fract(uT*61.0)*100.0) - 0.5;
      col += g * uGrain * (0.6 + (1.0 - l)*0.8);
      col = uFloor + max(col, vec3(0.0)) * (1.0 - uFloor); // plancher de noir
      vec4 b = texture2D(tBlood, vUv);
      col = mix(col, b.rgb * 0.9 + vec3(0.04,0.0,0.0), b.a * uBlood);
      col = mix(col, vec3(0.45,0.0,0.0), uFlash*0.25*(1.0-vig*0.2));
      col += vec3(uFlash)*0.12;
      col = mix(col, vec3(0.0), uBlack);
      gl_FragColor = vec4(col, 1.0);
    }`,
};

export class Post {
  constructor(renderer, scene, camera, quality) {
    this.renderer = renderer;
    this.composer = new EffectComposer(renderer);
    this.composer.addPass(new RenderPass(scene, camera));
    if (quality !== 'low') { this.bloom = new UnrealBloomPass(new THREE.Vector2(512, 512), 0.32, 0.35, 0.92); this.composer.addPass(this.bloom); }
    this.composer.addPass(new OutputPass());
    this.final = new ShaderPass(FINAL);
    this.final.uniforms.tBlood.value = screenBlood();
    this.composer.addPass(this.final);
    this.u = this.final.uniforms;
  }
  setSize(w, h, pr) {
    this.composer.setPixelRatio(pr); this.composer.setSize(w, h);
    this.u.uRes.value.set(w * pr, h * pr);
    if (this.bloom) this.bloom.resolution.set(w * pr * 0.5, h * pr * 0.5);
  }
  render(dt) { this.u.uT.value += dt; this.composer.render(dt); }
}
