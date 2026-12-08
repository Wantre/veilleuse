import * as THREE from 'three';
import { clamp, lerp, smooth } from './util.js';

/* Lampes ponctuelles réaffectées aux pièces allumées les plus proches.
   Chaque lampe est masquée par la boîte de sa pièce (patch shader) : le noir reste noir derrière un seuil. */
export const LIGHTS = { n: 6, extra: 3 }; // + télé + 2 bougies
const lmin = [], lmax = [];
export const maskUniforms = { uLMin: { value: lmin }, uLMax: { value: lmax } };
/* dégradation de la maison (papier peint qui se décolle, taches d'eau) : 0 -> 1 au fil de la nuit */
export const decayU = { value: 0 };

export function initSlots(n) {
  LIGHTS.n = n;
  for (let i = 0; i < n + LIGHTS.extra; i++) { lmin.push(new THREE.Vector3(1e5, 1e5, 1e5)); lmax.push(new THREE.Vector3(1e5, 1e5, 1e5)); }
}
export function setMask(i, min, max) { lmin[LIGHTS.n + i].copy(min); lmax[LIGHTS.n + i].copy(max); }
const DECAY_DECL = `uniform float uDecay;
float dh(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
float dn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(dh(i),dh(i+vec2(1,0)),f.x),mix(dh(i+vec2(0,1)),dh(i+vec2(1,1)),f.x),f.y); }
float dfbm(vec2 p){ float s=0.0,a=0.5; for(int i=0;i<4;i++){ s+=a*dn(p); p*=2.07; a*=0.5; } return s; }
`;
const DECAY_CODE = `
#ifdef DECAY
{
  float hz = vWPos.x + vWPos.z; float fy = fract(vWPos.y / 3.0 + 1.0001);
  // taches d'eau qui descendent du plafond
  float st = dfbm(vec2(hz*0.9, vWPos.y*0.5) + 7.3);
  float reach = smoothstep(1.0 - uDecay*0.85, 1.0, fy + st*0.35);
  float stain = smoothstep(0.52, 0.6, st) * reach;
  float ring = smoothstep(0.5, 0.53, st) * (1.0 - smoothstep(0.53, 0.58, st)) * reach;
  diffuseColor.rgb *= mix(vec3(1.0), vec3(0.78,0.66,0.5), stain*0.8);
  diffuseColor.rgb *= 1.0 - ring*0.45;
#ifdef DECAY_PEEL
  // lés de papier qui se décollent par le haut
  float strip = floor(hz / 0.53);
  float lift = dh(vec2(strip, 3.1));
  float peel = step(lift, uDecay*0.75) * smoothstep(1.0 - uDecay*0.55*(0.4+lift), 1.02, fy + dfbm(vec2(hz*3.0, vWPos.y*2.0))*0.25);
  float edge = peel * (1.0 - smoothstep(0.0, 0.08, fy + dfbm(vec2(hz*3.0, vWPos.y*2.0))*0.25 - (1.0 - uDecay*0.55*(0.4+lift))));
  vec3 plaster = vec3(0.42,0.38,0.31) * (0.7 + 0.3*dn(vec2(hz*14.0, vWPos.y*14.0)));
  diffuseColor.rgb = mix(diffuseColor.rgb, plaster, peel);
  diffuseColor.rgb *= 1.0 - edge*0.6;
  // moisissure au ras du sol
  float mold = smoothstep(0.62, 0.75, dfbm(vec2(hz*2.2, vWPos.y*3.0) + 2.0)) * smoothstep(0.35, 0.0, fy) * uDecay;
  diffuseColor.rgb *= 1.0 - mold*0.55;
#endif
}
#endif
`;

const VERT_DECL = 'varying vec3 vWPos;\n';
const VERT_CODE = `
vec4 vbwp = vec4( transformed, 1.0 );
#ifdef USE_INSTANCING
vbwp = instanceMatrix * vbwp;
#endif
vWPos = ( modelMatrix * vbwp ).xyz;
`;
export function setExtraMask(min, max) { lmin[LIGHTS.n].copy(min); lmax[LIGHTS.n].copy(max); }
export function patchMaterial(mat) {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uLMin = maskUniforms.uLMin;
    sh.uniforms.uLMax = maskUniforms.uLMax;
    sh.uniforms.uDecay = decayU;
    sh.vertexShader = VERT_DECL + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n' + VERT_CODE);
    const n = LIGHTS.n + LIGHTS.extra; // + télé + bougies
    const decl = `varying vec3 vWPos;\nuniform vec3 uLMin[${n}];\nuniform vec3 uLMax[${n}];\n` + DECAY_DECL;
    let chunk = THREE.ShaderChunk.lights_fragment_begin;
    chunk = chunk.replace('getPointLightInfo( pointLight, geometryPosition, directLight );',
      `getPointLightInfo( pointLight, geometryPosition, directLight );
       { vec3 vbd = max( max( uLMin[ i ] - vWPos, vWPos - uLMax[ i ] ), 0.0 );
         directLight.color *= 1.0 - smoothstep( 0.0, 0.35, length( vbd ) ); }`);
    sh.fragmentShader = decl + sh.fragmentShader.replace('#include <lights_fragment_begin>', chunk).replace('#include <map_fragment>', '#include <map_fragment>\n' + DECAY_CODE);
  };
  mat.customProgramCacheKey = () => 'vbmask' + LIGHTS.n + (mat.defines && mat.defines.DECAY_PEEL !== undefined ? 'p' : mat.defines && mat.defines.DECAY !== undefined ? 'd' : '');
  return mat;
}

export class Lighting {
  constructor(scene, quality) {
    this.scene = scene;
    this.quality = quality;
    this.points = [];
    for (let i = 0; i < LIGHTS.n; i++) {
      const p = new THREE.PointLight(0xffc98a, 0, 9, 2);
      p.castShadow = false;
      scene.add(p); this.points.push(p);
    }
    this.hemi = new THREE.HemisphereLight(0xbfd0ff, 0x3a2a1a, 0.4);
    scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight(0xffb070, 3);
    this.sun.castShadow = true;
    const s = quality === 'low' ? 1024 : quality === 'high' ? 4096 : 2048;
    this.sun.shadow.mapSize.set(s, s);
    const c = this.sun.shadow.camera; c.left = -14; c.right = 14; c.top = 14; c.bottom = -14; c.near = 1; c.far = 90;
    this.sun.shadow.bias = -0.0006; this.sun.shadow.normalBias = 0.03;
    this.sun.target.position.set(8, 0, 6);
    scene.add(this.sun, this.sun.target);
    this.lastSunKey = '';
    this.brightness = 1;
  }
  /* t : temps de jeu en s ; renvoie un état du ciel */
  updateSky(t, timeline, renderer) {
    const { dayEnd, duskEnd, end } = timeline;
    // élévation du soleil : 14° -> -12° pendant le jour/crépuscule, aube à la fin
    const dusk = smooth(0, duskEnd, t);
    const dawn = smooth(end - 25, end + 6, t);
    let elev = lerp(24, -14, dusk);
    elev = lerp(elev, 9, dawn);
    const sunAmt = clamp((elev + 4) / 10);
    const az = THREE.MathUtils.degToRad(lerp(200, 238, dusk));
    const e = THREE.MathUtils.degToRad(Math.max(elev, 3));
    const dir = new THREE.Vector3(Math.sin(az) * Math.cos(e), Math.sin(e), Math.cos(az) * Math.cos(e));
    // lune : arrière de la maison, froide
    const moonDir = new THREE.Vector3(0.35, 0.55, 0.75).normalize();
    const isSun = sunAmt > 0.02;
    const d = isSun ? dir : moonDir;
    this.sun.position.copy(this.sun.target.position).addScaledVector(d, 40);
    const warm = new THREE.Color().setHSL(lerp(0.075, 0.02, smooth(5, -3, elev)), 0.85, lerp(0.55, 0.45, smooth(8, -2, elev)));
    if (isSun) { this.sun.color.copy(warm); this.sun.intensity = 6.5 * sunAmt; }
    else { this.sun.color.setHex(0x6f86b8); this.sun.intensity = 0.32 * this.brightness * (1 - smooth(0, 1, dawn)); }
    const night = smooth(dayEnd, duskEnd, t) * (1 - dawn);
    this.hemi.intensity = lerp(0.75, 0.02 * this.brightness, night);
    this.hemi.color.setHex(night > 0.5 ? 0x5a6a90 : 0xffe0b8);
    this.hemi.groundColor.setHex(night > 0.5 ? 0x050508 : 0x8a5a34);
    const key = (isSun ? 's' : 'm') + Math.round(elev * 4);
    if (key !== this.lastSunKey) { this.lastSunKey = key; renderer.shadowMap.needsUpdate = true; }
    return { elev, sunAmt, night, dawn, dir };
  }
  /* assigne les lampes aux pièces allumées les plus proches du joueur */
  assign(rooms, pos) {
    const cand = [];
    for (const r of rooms) {
      if (r.lightLevel <= 0.001) continue;
      const dx = Math.max(r.min.x - pos.x, 0, pos.x - r.max.x), dz = Math.max(r.min.z - pos.z, 0, pos.z - r.max.z);
      const dy = Math.max(r.min.y - pos.y, 0, pos.y - r.max.y) * 2.5;
      cand.push([dx * dx + dz * dz + dy * dy, r]);
    }
    cand.sort((a, b) => a[0] - b[0]);
    for (let i = 0; i < this.points.length; i++) {
      const p = this.points[i], r = cand[i] && cand[i][1];
      if (!r) { p.intensity = 0; lmin[i].set(1e5, 1e5, 1e5); lmax[i].set(1e5, 1e5, 1e5); continue; }
      p.position.copy(r.bulbPos).y -= r.def.lamp === 'pendant' || r.def.lamp === 'lantern' ? 0.28 : 0.12;
      p.color.copy(r.color);
      p.intensity = r.intensity * r.lightLevel;
      p.distance = r.reach;
      lmin[i].copy(r.min); lmax[i].copy(r.max);
    }
  }
}

/* Ciel : dégradé + halo solaire + étoiles */
export function makeSky() {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { uTop: { value: new THREE.Color() }, uHor: { value: new THREE.Color() }, uSun: { value: new THREE.Vector3(0, 1, 0) }, uSunCol: { value: new THREE.Color() }, uStars: { value: 0 } },
    vertexShader: `varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `varying vec3 vD; uniform vec3 uTop,uHor,uSunCol,uSun; uniform float uStars;
      float h(vec3 p){ return fract(sin(dot(p,vec3(12.9898,78.233,45.164)))*43758.5453); }
      void main(){ float y = clamp(vD.y,-0.2,1.0); vec3 c = mix(uHor, uTop, pow(clamp(y,0.0,1.0),0.55));
        float s = max(dot(normalize(vD), normalize(uSun)),0.0); c += uSunCol * (pow(s,8.0)*0.6 + pow(s,600.0)*6.0);
        vec3 q = floor(vD*420.0); float st = step(0.9975, h(q)) * uStars * smoothstep(0.05,0.4,vD.y); c += vec3(st)*0.8;
        if (vD.y < 0.0) c = mix(c, uHor*0.3, clamp(-vD.y*6.0,0.0,1.0));
        gl_FragColor = vec4(c,1.0); }`
  });
  const m = new THREE.Mesh(new THREE.SphereGeometry(160, 32, 16), mat);
  m.frustumCulled = false;
  m.update = (sky) => {
    const { elev, night, dawn } = sky;
    const k = smooth(14, -6, elev);
    mat.uniforms.uTop.value.setRGB(lerp(0.22, 0.012, k), lerp(0.36, 0.016, k), lerp(0.62, 0.04, k));
    mat.uniforms.uHor.value.setRGB(lerp(1.0, 0.03, smooth(4, -10, elev)), lerp(0.58, 0.035, smooth(6, -8, elev)), lerp(0.3, 0.06, smooth(10, -6, elev)));
    mat.uniforms.uSun.value.copy(sky.dir);
    mat.uniforms.uSunCol.value.setRGB(1.0, 0.55, 0.25).multiplyScalar(clamp((elev + 6) / 10));
    mat.uniforms.uStars.value = night * (1 - dawn);
  };
  return m;
}

/* Rayons de soleil volumétriques par fenêtre (prisme étiré le long de la lumière) */
export function makeBeams(openings, LV) {
  const group = new THREE.Group();
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
    uniforms: { uDir: { value: new THREE.Vector3(0, -1, 1) }, uI: { value: 0 }, uT: { value: 0 }, uCol: { value: new THREE.Color(1, 0.6, 0.3) } },
    vertexShader: `attribute float along; attribute vec2 cuv; uniform vec3 uDir; varying float vA; varying vec2 vC; varying vec3 vW;
      void main(){ vec3 p = position + uDir * along * 6.0; vA = along; vC = cuv; vec4 w = modelMatrix * vec4(p,1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `uniform float uI, uT; uniform vec3 uCol; varying float vA; varying vec2 vC; varying vec3 vW;
      float h(vec3 p){ return fract(sin(dot(p,vec3(12.9898,78.233,37.719)))*43758.5453); }
      void main(){ float edge = smoothstep(0.0,0.25,vC.x)*smoothstep(1.0,0.75,vC.x)*smoothstep(0.0,0.25,vC.y)*smoothstep(1.0,0.75,vC.y);
        float fall = pow(1.0 - vA, 1.6);
        float dust = 0.75 + 0.25*sin(vW.x*7.0 + uT*0.6)*sin(vW.y*9.0 - uT*0.4)*sin(vW.z*5.0);
        float sp = step(0.9985, h(floor(vW*40.0) + floor(uT*2.0))) * 2.0;
        gl_FragColor = vec4(uCol * (edge*fall*(dust + sp))*uI*0.16, 1.0); }`,
  });
  for (const o of openings) {
    if (o.type !== 'win' || o.at !== 0) continue;
    const y0 = LV[o.lvl] + o.b0, y1 = LV[o.lvl] + o.b1;
    const c = o.axis === 'z' ? [[o.a0, y0, 0.0], [o.a1, y0, 0.0], [o.a1, y1, 0.0], [o.a0, y1, 0.0]] : [[0.0, y0, o.a0], [0.0, y0, o.a1], [0.0, y1, o.a1], [0.0, y1, o.a0]];
    const cu = [[0, 0], [1, 0], [1, 1], [0, 1]];
    const pos = [], al = [], cuv = [], idx = [];
    // 4 faces latérales du prisme : chaque arête (i, i+1) donne un quad
    for (let i = 0; i < 4; i++) {
      const a = c[i], b = c[(i + 1) % 4], n = pos.length / 3;
      for (const [p, l, u] of [[a, 0, 0], [b, 0, 1], [b, 1, 1], [a, 1, 0]]) { pos.push(...p); al.push(l); cuv.push(u, 0.1); }
      idx.push(n, n + 1, n + 2, n, n + 2, n + 3);
    }
    // section intérieure (plans en tranches) pour donner du volume vu de face
    for (let k = 1; k <= 9; k++) {
      const l = k / 10, n = pos.length / 3;
      for (let i = 0; i < 4; i++) { pos.push(...c[i]); al.push(l); cuv.push(cu[i][0], cu[i][1]); }
      idx.push(n, n + 1, n + 2, n, n + 2, n + 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('along', new THREE.Float32BufferAttribute(al, 1));
    g.setAttribute('cuv', new THREE.Float32BufferAttribute(cuv, 2));
    g.setIndex(idx);
    const m = new THREE.Mesh(g, mat); m.frustumCulled = false; m.renderOrder = 6; group.add(m);
  }
  group.update = (sky, t) => {
    mat.uniforms.uDir.value.copy(sky.dir).multiplyScalar(-1);
    mat.uniforms.uI.value = sky.sunAmt * (1 - sky.night);
    mat.uniforms.uT.value = t;
    group.visible = mat.uniforms.uI.value > 0.01;
  };
  return group;
}
