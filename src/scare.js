import * as THREE from 'three';
import { clamp, lerp } from './util.js';

/* L'attaque finale : une vraie présence en volume qui surgit dans la scène.
   Crâne étiré modelé (orbites creusées, mâchoire qui se décroche), cou, épaules, deux longs bras osseux
   dont les mains viennent saisir le visage du joueur. Éclairée par en dessous (lumière propre au matériau :
   aucune lumière ajoutée à la scène, donc aucune recompilation de shader au pire moment). */

const VERT = `
attribute vec3 tint;
varying vec3 vN, vW, vTint;
void main(){
  vec4 w = modelMatrix * vec4(position, 1.0);
  vW = w.xyz; vN = normalize(mat3(modelMatrix) * normal); vTint = tint;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
const FRAG = `
uniform vec3 uL, uCam; uniform float uT, uOp, uLI, uCut, uWet;
varying vec3 vN, vW, vTint;
float h(vec3 p){ return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float n3(vec3 p){ vec3 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
  return mix(mix(mix(h(i), h(i+vec3(1,0,0)), f.x), mix(h(i+vec3(0,1,0)), h(i+vec3(1,1,0)), f.x), f.y),
             mix(mix(h(i+vec3(0,0,1)), h(i+vec3(1,0,1)), f.x), mix(h(i+vec3(0,1,1)), h(i+vec3(1,1,1)), f.x), f.y), f.z); }
void main(){
  vec3 n = normalize(vN);
  if (!gl_FrontFacing) n = -n;
  vec3 ld = uL - vW; float dl = length(ld); ld /= dl;
  vec3 v = normalize(uCam - vW);
  float mott = n3(vW * 38.0) * 0.6 + n3(vW * 95.0) * 0.4;
  float veins = 1.0 - smoothstep(0.0, 0.05, abs(n3(vW * 24.0 + 3.0) - 0.5));
  // lumière par en dessous, chaude et malade, qui tombe vite
  float diff = max(dot(n, ld), 0.0);
  float wrap = max(dot(n, ld) * 0.5 + 0.5, 0.0) * 0.25;
  float att = uLI / (1.0 + dl * dl * 16.0);
  float wr = n3(vec3(vW.x * 60.0, vW.y * 160.0, vW.z * 60.0)); // rides horizontales, peau qui pend
  vec3 skin = vec3(0.47, 0.46, 0.41) * (0.55 + 0.7 * mott) * (0.8 + 0.25 * smoothstep(0.35, 0.75, wr)) - veins * vec3(0.12, 0.13, 0.05);
  skin = mix(skin, vec3(0.32, 0.12, 0.11), smoothstep(0.55, 0.9, n3(vW * 14.0)) * 0.45); // marbrures
  vec3 col = skin * vTint * (vec3(1.0, 0.84, 0.66) * (diff + wrap) * att * 2.4 + vec3(0.016, 0.017, 0.022));
  // humidité : reflet net de la lampe (peau mouillée)
  vec3 hv = normalize(ld + v); col += vec3(1.0, 0.9, 0.8) * pow(max(dot(n, hv), 0.0), 40.0) * att * uWet * vTint.g;
  // contour froid à peine visible
  col += vec3(0.08, 0.10, 0.14) * pow(1.0 - max(dot(n, v), 0.0), 3.0) * 0.35 * vTint.r;
  // bas du corps : se défait en fumée (dissolution tramée)
  float k = smoothstep(uCut - 0.35, uCut + 0.15, vW.y + (mott - 0.5) * 0.35) * uOp;
  if (k < h(vec3(gl_FragCoord.xy, uT))) discard;
  gl_FragColor = vec4(col, 1.0);
}`;

function bump(pos, c, r, d, dir) { // creuse (d<0) ou bombe (d>0) autour du centre c
  const v = new THREE.Vector3(), out = [];
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i); const q = v.distanceTo(c); if (q > r * 2.2) continue;
    const w = Math.exp(-(q * q) / (r * r));
    const n = dir ? dir.clone() : v.clone().normalize();
    v.addScaledVector(n, d * w); pos.setXYZ(i, v.x, v.y, v.z); out.push([i, w]);
  }
  return out;
}

function skullGeo() {
  const g = new THREE.SphereGeometry(0.12, 64, 48);
  const p = g.attributes.position, v = new THREE.Vector3();
  // crâne étiré vers le haut, mâchoire étroite, front bombé
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    v.y *= 1.38; if (v.y < 0) { v.x *= 1 - Math.min(0.35, -v.y * 2.2); v.z *= 1 - Math.min(0.2, -v.y * 1.2); }
    if (v.z < -0.02) v.z *= 1.12;
    p.setXYZ(i, v.x, v.y, v.z);
  }
  const tint = new Float32Array(p.count * 3).fill(1);
  const dark = (list, k, col = [0, 0, 0]) => { for (const [i, w] of list) for (let c = 0; c < 3; c++) tint[i * 3 + c] = lerp(tint[i * 3 + c], col[c], Math.min(1, w * k)); };
  const fwd = new THREE.Vector3(0, 0, 1); // le visage regarde vers +Z ; d<0 creuse
  // arcade sourcilière, pommettes saillantes, joues creuses
  bump(p, new THREE.Vector3(0, 0.065, 0.105), 0.05, 0.012, fwd);
  bump(p, new THREE.Vector3(-0.06, -0.01, 0.09), 0.025, 0.008, null); bump(p, new THREE.Vector3(0.06, -0.01, 0.09), 0.025, 0.008, null);
  dark(bump(p, new THREE.Vector3(-0.055, -0.055, 0.075), 0.03, -0.018, null), 0.5, [0.35, 0.25, 0.25]);
  dark(bump(p, new THREE.Vector3(0.055, -0.055, 0.075), 0.03, -0.018, null), 0.5, [0.35, 0.25, 0.25]);
  // orbites profondes, légèrement asymétriques
  dark(bump(p, new THREE.Vector3(-0.045, 0.028, 0.112), 0.026, -0.04, fwd), 1.4, [0.05, 0.0, 0.01]);
  dark(bump(p, new THREE.Vector3(0.047, 0.022, 0.112), 0.024, -0.038, fwd), 1.4, [0.05, 0.0, 0.01]);
  // nez réduit à deux fentes
  dark(bump(p, new THREE.Vector3(-0.008, -0.025, 0.122), 0.008, -0.012, fwd), 1.2);
  dark(bump(p, new THREE.Vector3(0.008, -0.025, 0.122), 0.008, -0.012, fwd), 1.2);
  // bouche : fente creusée, lèvres sombres
  const mouth = bump(p, new THREE.Vector3(0, -0.085, 0.1), 0.026, -0.03, fwd);
  dark(mouth, 1.6, [0.12, 0.0, 0.01]);
  g.setAttribute('tint', new THREE.BufferAttribute(tint, 3));
  // mâchoire qui se décroche : déplacement vers le bas, d'autant plus qu'on est bas et devant
  const base = Float32Array.from(p.array), jaw = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const y = base[i * 3 + 1], z = base[i * 3 + 2];
    const w = clamp((-0.05 - y) / 0.09) * clamp((z + 0.02) / 0.08);
    const m = Math.exp(-((base[i * 3] ** 2) + (y + 0.085) ** 2) / (0.035 ** 2)) * clamp(z / 0.08);
    jaw[i * 3 + 1] = -0.11 * w - 0.05 * m; jaw[i * 3 + 2] = -0.03 * m;
    if (m > 0.2) { tint[i * 3] = Math.min(tint[i * 3], 0.03); tint[i * 3 + 1] = Math.min(tint[i * 3 + 1], 0.0); tint[i * 3 + 2] = Math.min(tint[i * 3 + 2], 0.01); }
  }
  g.computeVertexNormals();
  g.userData = { base, jaw };
  return g;
}

/* segment osseux : capsule le long de +Y, longueur 1, qu'on étire entre deux points */
const UP = new THREE.Vector3(0, 1, 0);
function seg(mat, r, tint) {
  const g = new THREE.CapsuleGeometry(r, 1, 4, 10); g.translate(0, 0.5, 0);
  const t = new Float32Array(g.attributes.position.count * 3); for (let i = 0; i < t.length; i += 3) { t[i] = tint[0]; t[i + 1] = tint[1]; t[i + 2] = tint[2]; }
  g.setAttribute('tint', new THREE.BufferAttribute(t, 3));
  const m = new THREE.Mesh(g, mat); m.frustumCulled = false; return m;
}
function place(m, a, b) {
  const d = new THREE.Vector3().subVectors(b, a), L = d.length();
  m.position.copy(a); m.quaternion.setFromUnitVectors(UP, d.multiplyScalar(1 / Math.max(L, 1e-4))); m.scale.set(1, Math.max(L, 1e-3), 1);
}
/* bras à deux os, coude plié vers l'extérieur et le bas */
function ik(sh, target, l1, l2, out) {
  const d = new THREE.Vector3().subVectors(target, sh); let L = d.length();
  L = clamp(L, Math.abs(l1 - l2) + 0.01, l1 + l2 - 0.001); d.normalize();
  const a = Math.acos(clamp((l1 * l1 + L * L - l2 * l2) / (2 * l1 * L), -1, 1));
  const bend = new THREE.Vector3().crossVectors(d, out).normalize();
  const el = sh.clone().add(d.clone().applyAxisAngle(bend, a).multiplyScalar(l1));
  const hand = sh.clone().addScaledVector(d, L);
  return { el, hand };
}

function skinMat() {
  const u = { uL: { value: new THREE.Vector3() }, uCam: { value: new THREE.Vector3() }, uT: { value: 0 }, uOp: { value: 1 }, uLI: { value: 0 }, uCut: { value: -99 }, uWet: { value: 0.6 } };
  return { u, mat: new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms: u, side: THREE.DoubleSide }) };
}

/* Sous le lit : des pieds nus et des tibias qui entrent dans la pièce, s'arrêtent devant le lit, puis repartent.
   Découpés à contre-jour par la lumière de la porte. */
export class Feet {
  constructor(scene) {
    const { u, mat } = skinMat(); this.u = u; this.u.uWet.value = 0.35;
    this.g = new THREE.Group(); this.g.visible = false; scene.add(this.g);
    const skin = [0.9, 0.85, 0.8], dark = [0.35, 0.32, 0.32];
    this.legs = [0, 1].map(() => {
      const shin = seg(mat, 0.026, dark), foot = seg(mat, 0.034, skin), toes = [0, 1, 2, 3, 4].map(() => seg(mat, 0.0085, skin));
      this.g.add(shin, foot, ...toes); return { shin, foot, toes };
    });
    // ombre portée vers le lit (la lumière vient de la porte)
    const c = document.createElement('canvas'); c.width = 64; c.height = 256; const x = c.getContext('2d');
    const gr = x.createLinearGradient(0, 0, 0, 256); gr.addColorStop(0, 'rgba(0,0,0,0.85)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = gr; x.beginPath(); x.ellipse(32, 128, 30, 128, 0, 0, Math.PI * 2); x.fill();
    this.shadow = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 1.5), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, color: 0x000000 }));
    this.shadow.geometry.rotateX(-Math.PI / 2); this.shadow.geometry.translate(0, 0, 0.75); this.shadow.renderOrder = 3; this.g.add(this.shadow);
    this.active = false;
  }
  /* chemin : de a (porte) vers b (devant le lit), regard vers c */
  start(a, b, look, light) { this.active = true; this.g.visible = true; this.a = a.clone(); this.b = b.clone(); this.look = look.clone(); this.t = 0; this.phase = 'in'; this.pos = a.clone(); this.sp = Math.max(0.42, a.distanceTo(b) / 2.6); /* arrive en 3 s environ, pauses comprises */ this.u.uL.value.copy(light); this.cyc = 0; }
  leave() { if (this.active && this.phase !== 'out') { this.phase = 'out'; this.t = 0; this.from = this.pos.clone(); } }
  stop() { this.active = false; this.g.visible = false; }
  update(dt, cam, lightI) {
    if (!this.active) return;
    this.t += dt; this.u.uT.value += dt; this.u.uCam.value.copy(cam.position); this.u.uLI.value = lightI;
    let moving = false, dir;
    if (this.phase === 'in') {
      const d = this.b.clone().sub(this.pos); const L = d.length();
      // démarche hésitante : avance, s'arrête, repart
      const sp = this.sp * (Math.sin(this.t * 1.3) > -0.4 ? 1 : 0.05);
      if (L > 0.03) { this.pos.addScaledVector(d.normalize(), Math.min(L, sp * dt)); moving = sp > 0.1; } else this.phase = 'stand';
      dir = this.b.clone().sub(this.a).setY(0).normalize();
    } else if (this.phase === 'stand') { dir = this.look.clone().sub(this.pos).setY(0).normalize(); }
    else { const d = this.a.clone().sub(this.pos); const L = d.length(); if (L > 0.05) { this.pos.addScaledVector(d.normalize(), Math.min(L, 0.5 * dt)); moving = true; } else this.stop(); dir = d.setY(0).normalize(); }
    if (!this.active) return;
    if (this.phase === 'stand') { const want = dir; this.dir = this.dir ? this.dir.lerp(want, 1 - Math.exp(-dt * 2)).normalize() : want; }
    else this.dir = this.dir ? this.dir.lerp(dir, 1 - Math.exp(-dt * 5)).normalize() : dir;
    const f = this.dir, side = new THREE.Vector3(-f.z, 0, f.x);
    { const away = this.pos.clone().sub(this.u.uL.value).setY(0).normalize(); this.shadow.position.copy(this.pos).setY(this.pos.y + 0.004); this.shadow.rotation.y = Math.atan2(away.x, away.z); }
    if (moving) this.cyc += dt * 4.2;
    this.legs.forEach((L, k) => {
      const ph = this.cyc + k * Math.PI, lift = moving ? Math.max(0, Math.sin(ph)) : 0;
      const heel = this.pos.clone().addScaledVector(side, (k ? 1 : -1) * 0.1).addScaledVector(f, moving ? Math.cos(ph) * 0.16 : (k ? 0.03 : -0.02));
      heel.y = this.pos.y + 0.035 + lift * 0.07;
      // pied : du talon aux orteils, pointe qui retombe en dernier
      const toe = heel.clone().addScaledVector(f, 0.2); toe.y = this.pos.y + 0.025 + lift * 0.03;
      place(L.foot, heel, toe); L.foot.scale.x = 1.5;
      const knee = heel.clone().addScaledVector(f, -0.03 + lift * 0.08); knee.y = this.pos.y + 0.55;
      place(L.shin, heel, knee);
      L.toes.forEach((m, i) => { const b = toe.clone().addScaledVector(side, (i - 2) * 0.017).addScaledVector(f, -0.01); const e = b.clone().addScaledVector(f, 0.035 + (i === 0 || i === 4 ? -0.01 : 0)); e.y -= 0.012; place(m, b, e); });
    });
  }
}

export class Scare {
  constructor(scene) {
    const { u, mat } = skinMat(); this.u = u; this.mat = mat;
    this.g = new THREE.Group(); this.g.visible = false; scene.add(this.g);
    this.head = new THREE.Mesh(skullGeo(), this.mat); this.head.frustumCulled = false; this.g.add(this.head);
    // yeux : deux points humides tout au fond des orbites
    const eyeM = new THREE.MeshBasicMaterial({ color: 0xb8b2a0 });
    this.eyes = [-0.045, 0.047].map((x) => { const e = new THREE.Mesh(new THREE.SphereGeometry(0.0042, 10, 8), eyeM); e.position.set(x, 0.026, 0.083); this.head.add(e); return e; });
    // dents : irrégulières, jaunies, en haut fixes, en bas suivent la mâchoire
    const toothM = new THREE.MeshBasicMaterial({ color: 0x8a8068 });
    const tg = new THREE.ConeGeometry(0.0045, 0.02, 5);
    this.teethUp = new THREE.Group(); this.teethLo = new THREE.Group(); this.head.add(this.teethUp, this.teethLo);
    for (let i = 0; i < 9; i++) {
      const x = (i - 4) * 0.0062, z = 0.104 - Math.abs(i - 4) * 0.004;
      const a = new THREE.Mesh(tg, toothM); a.position.set(x, -0.072, z); a.rotation.z = Math.PI + (Math.random() - 0.5) * 0.5; a.scale.y = 0.7 + Math.random() * 0.8; this.teethUp.add(a);
      const b = new THREE.Mesh(tg, toothM); b.position.set(x + 0.002, -0.1, z - 0.004); b.rotation.z = (Math.random() - 0.5) * 0.5; b.scale.y = 0.6 + Math.random() * 0.9; this.teethLo.add(b);
    }
    const skinT = [1, 1, 1], darkT = [0.28, 0.26, 0.27];
    this.neck = seg(this.mat, 0.035, [0.8, 0.78, 0.78]); this.torso = seg(this.mat, 0.16, darkT); this.g.add(this.neck, this.torso);
    this.sh = [seg(this.mat, 0.05, darkT), seg(this.mat, 0.05, darkT)]; this.g.add(...this.sh);
    this.arms = [0, 1].map(() => {
      const up = seg(this.mat, 0.028, skinT), lo = seg(this.mat, 0.022, skinT), palm = seg(this.mat, 0.026, skinT);
      const fingers = [0, 1, 2, 3, 4].map(() => [seg(this.mat, 0.0085, skinT), seg(this.mat, 0.0075, skinT), seg(this.mat, 0.0065, skinT)]);
      this.g.add(up, lo, palm, ...fingers.flat());
      return { up, lo, palm, fingers };
    });
    this.t = 0; this.active = false; this.jaw = 0; this.scene = scene;
    // ombre portée sur le mur : silhouette floue, bras levés
    const c = document.createElement('canvas'); c.width = 256; c.height = 512; const x = c.getContext('2d'); x.filter = 'blur(7px)'; x.fillStyle = '#000';
    x.beginPath(); x.ellipse(128, 70, 34, 42, 0, 0, 7); x.fill(); x.fillRect(116, 100, 24, 40);
    x.beginPath(); x.moveTo(60, 150); x.quadraticCurveTo(128, 120, 196, 150); x.lineTo(180, 330); x.lineTo(76, 330); x.fill();
    x.lineWidth = 16; x.strokeStyle = '#000'; x.lineCap = 'round';
    for (const sx of [-1, 1]) { x.beginPath(); x.moveTo(128 + sx * 60, 160); x.lineTo(128 + sx * 112, 80); x.lineTo(128 + sx * 96, 20); x.stroke(); }
    this.shadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 2), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, opacity: 0, depthWrite: false, fog: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }));
    this.shadow.visible = false; this.shadow.renderOrder = 3; this.shadow.frustumCulled = false; scene.add(this.shadow);
    this.ray = new THREE.Raycaster(); this.ray.layers.enableAll();
  }
  /* projette la silhouette depuis l'ampoule sur le mur derrière elle */
  wallShadow(head, S, k) {
    const B = this.bulb; if (!B || !this.walls) { this.shadow.visible = false; return; }
    const c = head.clone().add(new THREE.Vector3(0, -0.55 * S, 0)), dir = c.clone().sub(B).normalize();
    this.ray.set(B, dir); this.ray.far = 9;
    const hit = this.ray.intersectObjects(this.walls, false).find((h) => h.face && Math.abs(h.face.normal.y) < 0.3 && h.distance > c.distanceTo(B) + 0.15);
    if (!hit) { this.shadow.visible = false; return; }
    const n = hit.face.normal.clone(); const ratio = hit.distance / Math.max(0.5, c.distanceTo(B));
    this.shadow.visible = true; this.shadow.position.copy(hit.point).addScaledVector(n, 0.03);
    this.shadow.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), n);
    const h = Math.min(4.2, 1.9 * S * ratio); this.shadow.scale.set(h * 0.5, h, 1);
    this.shadow.position.y += h * 0.08;
    this.shadow.material.opacity = 0.7 * k * (this.t > 1.5 ? 0 : 1);
  }
  /* from : point d'entrée (encadrement de porte) ; sans lui, elle surgit du bord du champ.
     Course courbe en trois temps : élan, arrêt figé, ruée finale. */
  start(cam, floorY, scale = 1, from = null, bulb = null, walls = null) {
    this.active = true; this.t = 0; this.g.visible = true; this.scale = scale; this.floorY = floorY;
    const f = cam.getWorldDirection(new THREE.Vector3()); f.y = 0; f.normalize(); this.f = f;
    this.r = new THREE.Vector3().crossVectors(f, UP).normalize();
    this.origin = cam.position.clone().setY(floorY);
    this.twitch = 0; this.tw = new THREE.Vector3(); this.jaw = 0; this.bulb = bulb; this.walls = walls;
    let side = Math.random() < 0.5 ? -1 : 1, p0;
    if (from) { p0 = from.clone().setY(floorY); side = Math.sign(p0.clone().sub(this.origin).dot(this.r)) || side; }
    else p0 = this.origin.clone().addScaledVector(f, 3.0).addScaledVector(this.r, side * 2.4);
    this.side = side; this.p0 = p0;
    this.p2 = this.origin.clone().addScaledVector(f, 0.5).addScaledVector(this.r, -side * 0.05);
    this.p1 = p0.clone().lerp(this.p2, 0.5).addScaledVector(this.r, side * 1.1); // la trajectoire s'écarte puis revient en arc
    this.phase = 'run'; this.back = this.p0.clone(); this.camLead = 0;
    this.shadow.visible = false;
  }
  stop() { this.active = false; this.g.visible = false; this.u.uLI.value = 0; this.shadow.visible = false; }
  setJaw(k) {
    const g = this.head.geometry, { base, jaw } = g.userData, p = g.attributes.position.array;
    for (let i = 0; i < p.length; i++) p[i] = base[i] + jaw[i] * k;
    g.attributes.position.needsUpdate = true; g.computeVertexNormals();
  }
  bez(u, out) { const a = (1 - u) * (1 - u), b = 2 * (1 - u) * u, c = u * u; return out.set(0, 0, 0).addScaledVector(this.p0, a).addScaledVector(this.p1, b).addScaledVector(this.p2, c); }
  update(dt, cam) {
    if (!this.active) return null;
    this.t += dt; const t = this.t, f = this.f, S = this.scale;
    this.u.uT.value += dt; this.u.uCam.value.copy(cam.position);
    const RUN = 0.55, FRZ = 0.2, ARR = 1.2;
    let u;
    if (t < RUN) { this.phase = 'run'; u = 0.5 * Math.pow(t / RUN, 0.85); }
    else if (t < RUN + FRZ) { this.phase = 'freeze'; u = 0.5 + 0.004 * (t - RUN) / FRZ; }
    else { this.phase = t < ARR ? 'lunge' : 'grip'; const k = clamp((t - RUN - FRZ) / (ARR - RUN - FRZ)); u = 0.504 + 0.496 * Math.pow(k, 1.6); }
    const lk = clamp((t - RUN - FRZ) / (ARR - RUN - FRZ)), lks = lk * lk * (3 - 2 * lk);
    const frz = this.phase === 'freeze' ? Math.sin(clamp((t - RUN) / FRZ) * Math.PI) : 0;
    const rise = 1 - Math.pow(1 - clamp(t / 0.6), 3);
    const root = this.bez(u, new THREE.Vector3()), ahead = this.bez(Math.min(1, u + 0.04), new THREE.Vector3());
    const H = 1.9 * S;
    const bob = (this.phase === 'run' ? 0.045 * Math.sin(t * 20) : this.phase === 'lunge' ? 0.03 * Math.sin(t * 24) : 0) ;
    const headY = this.floorY + lerp(1.15, H - 0.18, rise) + lks * 0.04 + bob - frz * 0.05;
    // tics de la tête (moins pendant la pause : elle est figée)
    this.twitch -= dt; if (this.twitch <= 0) { this.twitch = 0.05 + Math.random() * 0.09; this.tw.set((Math.random() - 0.5) * 0.05, (Math.random() - 0.5) * 0.035, (Math.random() - 0.5) * 0.4); }
    const tq = 1 - frz * 0.85;
    const headPos = root.clone().setY(headY).add(new THREE.Vector3(this.tw.x * tq * (1 - lks * 0.6) * this.r.x, this.tw.y * tq, this.tw.x * tq * (1 - lks * 0.6) * this.r.z));
    // axe du corps : il traîne derrière la tête, dans le sens de la course, puis s'aligne face au joueur
    const away = headPos.clone().sub(cam.position).setY(0).normalize();
    const trail = root.clone().sub(ahead).setY(0).normalize();
    const fb = away.clone().lerp(trail, 0.55 * (1 - lks)).normalize();
    const rl = new THREE.Vector3().crossVectors(fb, UP).normalize();
    this.back.copy(headPos).addScaledVector(fb, 0.55).setY(this.floorY);
    // la tête tourne pendant l'approche : détournée, penchée, elle se cale sur le joueur à la ruée
    this.head.position.copy(headPos);
    this.head.lookAt(cam.position);
    const turn = this.side * (1.0 * (1 - clamp(t / 0.95)) + 0.25 * frz);
    this.head.rotateY(turn);
    const tilt = this.side * (0.8 * (1 - lks * 0.5) + 0.3 * frz) + Math.sin(t * 5.5) * 0.14 * (1 - lks);
    this.head.rotateZ(tilt + this.tw.z * 0.3 * tq + Math.sin(t * 9) * 0.05 * lks);
    this.head.rotateX(-0.25 + rise * 0.25 + 0.12 * frz);
    this.head.scale.setScalar(S * 1.08);
    const jw = clamp((t - 0.7) / 0.5); if (Math.abs(jw - this.jaw) > 0.02) { this.jaw = jw; this.setJaw(jw * jw); this.teethLo.position.set(0, -0.075 * jw * jw, -0.01 * jw * jw); }
    // cou, épaules, torse (qui se défait en fumée sous la taille)
    const chest = headPos.clone().addScaledVector(fb, 0.16 * (1 - lks) + 0.05).setY(headY - 0.26 * S);
    const neckTop = headPos.clone().setY(headY - 0.12 * S);
    place(this.neck, chest, neckTop);
    const hip = chest.clone().addScaledVector(fb, 0.22).setY(this.floorY + 0.75 * S);
    place(this.torso, hip, chest); this.torso.scale.x = this.torso.scale.z = S * 0.9;
    this.u.uCut.value = this.floorY + 0.85 * S;
    const shL = chest.clone().addScaledVector(rl, -0.2 * S).setY(chest.y - 0.02), shR = chest.clone().addScaledVector(rl, 0.2 * S).setY(chest.y - 0.02);
    place(this.sh[0], chest, shL); place(this.sh[1], chest, shR);
    // bras : ils se tendent vers le joueur AVANT le visage, puis saisissent (mains aux bords de l'image)
    const lead = clamp((t - 0.2) / 0.6), gk = lead * lead * (3 - 2 * lead);
    const camR = new THREE.Vector3(1, 0, 0).applyQuaternion(cam.quaternion), camU = new THREE.Vector3(0, 1, 0).applyQuaternion(cam.quaternion), camF = cam.getWorldDirection(new THREE.Vector3());
    [shL, shR].forEach((sh, k) => {
      const s = k ? 1 : -1, A = this.arms[k];
      const hang = sh.clone().addScaledVector(rl, s * 0.12).setY(sh.y - 0.95 * S).addScaledVector(fb, -0.1 + Math.sin(t * 11 + k * 3) * 0.1 * (1 - gk));
      const toC = cam.position.clone().sub(sh).normalize();
      const reach = sh.clone().addScaledVector(toC, 0.95 * S).addScaledVector(camR, s * (0.22 + frz * 0.05)).addScaledVector(camU, 0.06 - 0.1 * k + Math.sin(t * 17 + k) * 0.015);
      const grip = cam.position.clone().addScaledVector(camR, s * (0.2 - lks * 0.03)).addScaledVector(camU, -0.02 + k * 0.04).addScaledVector(camF, 0.16);
      const tgt = hang.lerp(reach, gk).lerp(grip, lks * lks);
      const { el, hand } = ik(sh, tgt, 0.5 * S, 0.5 * S, new THREE.Vector3(0, -1, 0).addScaledVector(rl, s * 0.6).normalize());
      place(A.up, sh, el); place(A.lo, el, hand);
      const dir = hand.clone().sub(el).normalize();
      const palmEnd = hand.clone().addScaledVector(dir, 0.08);
      place(A.palm, hand, palmEnd); A.palm.scale.x = 1.4; A.palm.scale.z = 0.6;
      // doigts : longs, écartés pendant l'élan, qui se referment vers le joueur
      const side = new THREE.Vector3().crossVectors(dir, UP).normalize();
      const curlAxis = side.clone().multiplyScalar(-s);
      A.fingers.forEach((fg, i) => {
        const spread = (i - 2) * 0.016, thumb = i === 4;
        let a = palmEnd.clone().addScaledVector(side, thumb ? s * -0.03 : spread).addScaledVector(dir, thumb ? -0.05 : 0);
        let d = dir.clone().applyAxisAngle(UP, thumb ? s * 0.9 : (i - 2) * 0.08);
        const lens = thumb ? [0.05, 0.04, 0.03] : [0.075, 0.06, 0.045];
        fg.forEach((m, j) => {
          d.applyAxisAngle(curlAxis, (0.1 + gk * 0.2 + lks * 0.4) * (j === 0 ? 0.5 : 1) + Math.sin(t * 23 + i + j) * 0.04);
          const b = a.clone().addScaledVector(d, lens[j] * S); place(m, a, b); a = b;
        });
      });
    });
    this.wallShadow(headPos, S, clamp(t / 0.35));
    // lumière : d'abord de côté (l'ampoule du plafond), puis par en dessous à la ruée ; elle vacille
    const below = headPos.clone().addScaledVector(f, -0.2).add(new THREE.Vector3(0, -0.6 * S, 0));
    const sideL = headPos.clone().addScaledVector(this.r, -this.side * 0.9).add(new THREE.Vector3(0, 0.6 * S, 0));
    this.u.uL.value.copy(sideL).lerp(below, clamp(lks * 1.2));
    const fl = 0.75 + 0.25 * Math.sin(t * 61) * Math.sin(t * 17);
    this.u.uLI.value = clamp(t / 0.1) * 0.75 * fl;
    return headPos;
  }
}
