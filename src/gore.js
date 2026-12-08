import * as THREE from 'three';
import { patchMaterial } from './lighting.js';
import { rng } from './util.js';

const BLOOD = ['#3a0204', '#5c0608', '#7a0a0a', '#8e1410'];
function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; }
function drip(g, x, y, len, w, r) {
  g.fillStyle = BLOOD[1 + Math.floor(r() * 2)];
  g.beginPath(); g.moveTo(x - w / 2, y); g.quadraticCurveTo(x - w * 0.3, y + len * 0.7, x - w * 0.2, y + len); g.lineTo(x + w * 0.2, y + len); g.quadraticCurveTo(x + w * 0.3, y + len * 0.7, x + w / 2, y); g.fill();
  g.beginPath(); g.arc(x, y + len, w * 0.45, 0, 7); g.fill();
}
function blob(g, x, y, rad, r, col) {
  g.fillStyle = col || BLOOD[1 + Math.floor(r() * 2)];
  g.beginPath();
  const n = 18; for (let i = 0; i <= n; i++) { const a = i / n * Math.PI * 2, rr = rad * (0.7 + r() * 0.5); g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
  g.fill();
}
function texFrom(c) { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; }

export function handTex(seed, smear = 0) {
  const r = rng(seed), [c, g] = canvas(256, 512);
  const hand = (x, y, s, rot, alpha) => {
    g.save(); g.translate(x, y); g.rotate(rot); g.scale(s, s); g.globalAlpha = alpha;
    g.fillStyle = BLOOD[2]; g.beginPath(); g.ellipse(0, 0, 34, 40, 0, 0, 7); g.fill();
    const fingers = [[-30, -38, 10, 46, -0.35], [-12, -58, 10, 54, -0.1], [6, -62, 10, 58, 0.03], [24, -56, 9, 50, 0.15], [42, -10, 10, 40, 0.9]];
    for (const [fx, fy, fw, fl, fr] of fingers) { g.save(); g.translate(fx, fy + 20); g.rotate(fr); g.beginPath(); g.roundRect(-fw / 2, -fl, fw, fl, fw / 2); g.fill(); g.restore(); }
    // zones non imprimées
    g.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < 26; i++) { g.globalAlpha = 0.3 + r() * 0.5; g.beginPath(); g.arc(r() * 80 - 40, r() * 120 - 80, 2 + r() * 6, 0, 7); g.fill(); }
    g.globalCompositeOperation = 'source-over';
    g.restore();
  };
  hand(128, 170, 1.15, r() * 0.4 - 0.2, 0.95);
  if (smear) { g.globalAlpha = 0.55; for (let k = 0; k < 10; k++) { g.fillStyle = BLOOD[1]; g.fillRect(100 + r() * 60, 190, 6 + r() * 10, 160 + r() * 140); } g.globalAlpha = 1; }
  for (let i = 0; i < 5; i++) drip(g, 95 + r() * 70, 200, 60 + r() * 220, 5 + r() * 6, r);
  return texFrom(c);
}
export function trailTex(seed) {
  // traînée : on a tiré quelque chose jusqu'à la porte de la buanderie
  const r = rng(seed), [c, g] = canvas(2048, 256);
  const path = (t) => { const x = t * 1580; const bend = Math.max(0, (t - 0.82) / 0.18); return [x + bend * 30, 118 + Math.sin(t * 9) * 14 + bend * bend * 140]; };
  for (let k = 0; k < 22; k++) {
    g.strokeStyle = BLOOD[Math.floor(r() * 4)]; g.globalAlpha = 0.35 + r() * 0.45; g.lineWidth = 3 + r() * 26; g.lineCap = 'round';
    const off = (r() - 0.5) * 120; g.beginPath();
    for (let t = r() * 0.25; t <= 1; t += 0.02) { const [x, y] = path(t); const w = off * (0.6 + 0.4 * Math.sin(t * 7 + k)); t === 0 ? g.moveTo(x, y + w) : g.lineTo(x, y + w + (r() - 0.5) * 6); }
    g.stroke();
  }
  g.globalAlpha = 0.9;
  for (let i = 0; i < 9; i++) { const [x, y] = path(0.15 + i * 0.09); g.save(); g.translate(x, y + (i % 2 ? 46 : -46)); g.rotate(-0.3 + r() * 0.6); g.fillStyle = BLOOD[2]; g.beginPath(); g.ellipse(0, 0, 26, 14, 0, 0, 7); g.fill(); for (let f = 0; f < 4; f++) { g.beginPath(); g.ellipse(30 + f * 2, -12 + f * 8, 10, 4, 0.2, 0, 7); g.fill(); } g.restore(); }
  g.globalAlpha = 1;
  for (let i = 0; i < 60; i++) { const [x, y] = path(r()); blob(g, x + (r() - 0.5) * 60, y + (r() - 0.5) * 110, 2 + r() * 9, r); }
  const gr = g.createLinearGradient(0, 0, 520, 0); gr.addColorStop(0, 'rgba(0,0,0,1)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.globalCompositeOperation = 'destination-out'; g.fillStyle = gr; g.fillRect(0, 0, 520, 256);
  return texFrom(c);
}
export function splatTex(seed, big = 1) {
  const r = rng(seed), [c, g] = canvas(512, 512);
  blob(g, 256, 256, 70 * big, r, BLOOD[2]); blob(g, 256, 256, 50 * big, r, BLOOD[1]);
  for (let i = 0; i < 70; i++) { const a = r() * Math.PI * 2, d = 60 + r() * 190; blob(g, 256 + Math.cos(a) * d, 256 + Math.sin(a) * d, 2 + r() * 9 * (1 - d / 260), r); }
  for (let i = 0; i < 6; i++) drip(g, 200 + r() * 112, 280, 40 + r() * 180, 6 + r() * 8, r);
  return texFrom(c);
}
export function poolTex(seed) {
  const r = rng(seed), [c, g] = canvas(512, 512);
  for (let i = 0; i < 6; i++) blob(g, 256 + (r() - 0.5) * 120, 256 + (r() - 0.5) * 120, 80 + r() * 70, r, BLOOD[i % 2 ? 0 : 1]);
  for (let i = 0; i < 30; i++) blob(g, r() * 512, r() * 512, 2 + r() * 8, r);
  return texFrom(c);
}
export function writingTex(text) {
  const [c, g] = canvas(2048, 512), r = rng(77);
  let size = 170; g.font = `${size}px "Fell", Georgia, serif`;
  while (g.measureText(text).width * 1.05 > 1900 && size > 60) { size -= 6; g.font = `${size}px "Fell", Georgia, serif`; }
  g.textBaseline = 'middle';
  let x = 70;
  for (const ch of text) {
    g.save(); g.translate(x, 240 + (r() - 0.5) * 30); g.rotate((r() - 0.5) * 0.18);
    g.fillStyle = BLOOD[2]; g.globalAlpha = 0.85; g.fillText(ch, 0, 0); g.globalAlpha = 0.5; g.fillStyle = BLOOD[1]; g.fillText(ch, 3, 2); g.restore();
    if (ch !== ' ' && r() < 0.6) drip(g, x + 20 + r() * 30, 300, 40 + r() * 170, 4 + r() * 5, r);
    x += g.measureText(ch).width * 1.0 + 1;
  }
  return texFrom(c);
}

/* relief et brillance du sang : épais et mouillé au centre, mat et sec sur les bords */
function wetMaps(tex) {
  const src = tex.image, w = src.width, h = src.height;
  const [c, g] = canvas(w, h); g.filter = 'blur(3px)'; g.drawImage(src, 0, 0); g.filter = 'none';
  const id = g.getImageData(0, 0, w, h), d = id.data, r = rng(w + h);
  const [c2, g2] = canvas(w, h); const id2 = g2.createImageData(w, h), d2 = id2.data;
  for (let i = 0; i < d.length; i += 4) {
    const a = d[i + 3] / 255, n = (r() - 0.5) * 18;
    const hgt = Math.min(255, Math.max(0, a * a * 235 + n * a));
    d[i] = d[i + 1] = d[i + 2] = hgt; d[i + 3] = 255;
    const rough = Math.min(255, Math.max(0, (0.55 - a * 0.48) * 255 + n));
    d2[i] = 255; d2[i + 1] = rough; d2[i + 2] = 0; d2[i + 3] = 255;
  }
  g.putImageData(id, 0, 0); g2.putImageData(id2, 0, 0);
  const bump = new THREE.CanvasTexture(c), rough = new THREE.CanvasTexture(c2);
  return { bump, rough };
}
/* contraste : coeur presque noir, liseré frais plus vif, lisible même dans la pénombre */
function contrast(tex) {
  const src = tex.image, w = src.width, h = src.height, g = src.getContext('2d');
  const [c, gb] = canvas(w, h); gb.filter = 'blur(5px)'; gb.drawImage(src, 0, 0);
  const a = g.getImageData(0, 0, w, h), b = gb.getImageData(0, 0, w, h), d = a.data, e = b.data;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] < 4) continue;
    const core = e[i + 3] / 255, rim = Math.max(0, d[i + 3] / 255 - core);
    const k = 0.55 + (1 - core) * 0.6 + rim * 1.4;
    d[i] = Math.min(255, d[i] * k + rim * 60); d[i + 1] = d[i + 1] * k * 0.8; d[i + 2] = d[i + 2] * k * 0.8;
    d[i + 3] = Math.min(255, d[i + 3] * 1.08);
  }
  g.putImageData(a, 0, 0); tex.needsUpdate = true;
}
const WET = new Map();
function decalMat(tex, opacity = 1) {
  if (!WET.has(tex)) { contrast(tex); WET.set(tex, wetMaps(tex)); }
  const { bump, rough } = WET.get(tex);
  return patchMaterial(new THREE.MeshPhysicalMaterial({
    map: tex, bumpMap: bump, bumpScale: 3.0, roughnessMap: rough, roughness: 1, metalness: 0.05,
    clearcoat: 0.9, clearcoatRoughness: 0.08, emissive: 0x2a0303, emissiveMap: tex, emissiveIntensity: 0.22,
    transparent: true, opacity: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, userData: { op: opacity } }));
}

/* Le sang arrive par vagues, toujours hors du regard. */
export class Gore {
  constructor(scene, house) {
    this.scene = scene; this.house = house; this.items = [];
    this.drops = [];
  }
  wall(axis, at, ns, a, y, w, h, tex, when, extra = {}) {
    const g = new THREE.PlaneGeometry(w, h);
    const m = new THREE.Mesh(g, decalMat(tex, extra.op ?? 0.95));
    const d = at + ns * 0.075;
    if (axis === 'z') { m.position.set(a, y, d); if (ns < 0) m.rotation.y = Math.PI; } else { m.position.set(d, y, a); m.rotation.y = ns > 0 ? Math.PI / 2 : -Math.PI / 2; }
    if (extra.rot) m.rotation.z = extra.rot;
    return this.push(m, when, extra);
  }
  flat(x, y, z, w, d, tex, when, extra = {}) {
    const g = new THREE.PlaneGeometry(w, d); g.rotateX(extra.ceiling ? Math.PI / 2 : -Math.PI / 2);
    if (extra.rot) g.rotateY(extra.rot);
    const m = new THREE.Mesh(g, decalMat(tex, extra.op ?? 0.95)); m.position.set(x, y, z); if (extra.rough) m.material.roughness = extra.rough;
    return this.push(m, when, extra);
  }
  push(m, when, extra) { m.visible = false; m.renderOrder = 2; this.scene.add(m); const it = { m, when, shown: false, fade: 0, ...extra }; this.items.push(it); return it; }
  build() {
    // sang qui arrive au fil de la nuit (when = fraction de la nuit)
    this.wall('z', 6, 1, 5.3, 1.35, 0.36, 0.72, handTex(11, 1), 0.08);
    this.wall('z', 6, 1, 5.75, 1.12, 0.34, 0.68, handTex(12), 0.1, { rot: 0.3 });
    this.flat(8.5, 0.012, 7.25, 11, 1.4, trailTex(5), 0.22, { op: 0.92, rough: 0.5 });
    { // la baignoire se remplit de sang
      const tb = this.house.spots.tub, g = new THREE.PlaneGeometry(tb.x1 - tb.x0, tb.z1 - tb.z0); g.rotateX(-Math.PI / 2);
      const m = new THREE.Mesh(g, patchMaterial(new THREE.MeshStandardMaterial({ color: 0x520609, roughness: 0.05, metalness: 0.25, transparent: true, opacity: 0, userData: { op: 0.97 } })));
      m.position.set((tb.x0 + tb.x1) / 2, tb.y, (tb.z0 + tb.z1) / 2); this.push(m, 0.32, {});
      this.flat(0.46, 0.585, 11.0, 0.5, 0.7, splatTex(8, 0.5), 0.32);
    }
    this.wall('x', 0, 1, 10.2, 1.1, 0.4, 0.8, handTex(14, 1), 0.33);
    this.flat(7.0, 2.79, 10.2, 1.4, 1.4, splatTex(21, 1.2), 0.42, { ceiling: true, drips: new THREE.Vector3(7.0, 2.75, 10.2) });
    this.flat(7.0, 0.765, 10.2, 1.0, 0.7, poolTex(9), 0.44);
    this.wall('z', 6, -1, 8.3, 1.25, 0.3, 0.6, handTex(15, 1), 0.5); // sur l'interrupteur du salon
    this.wall('x', 8, 1, 10.5, -1.1, 0.5, 0.9, handTex(16, 1), 0.5); // près du disjoncteur
    this.writing = this.wall('z', 8, -1, 5.1, 4.35, 4.0, 1.0, writingTex('reste dans la lumière'), 0.62);
    for (let i = 0; i < 6; i++) this.flat(0.6, 0.2 * (i * 2 + 2) + 0.006, 0.5 + 0.3 * (i * 2 + 1) + 0.15, 0.8, 0.3, splatTex(40 + i, 0.6), 0.72, { rot: i * 0.7 });
    this.wall('x', 16, -1, 1.5, 1.4, 1.1, 1.1, splatTex(31, 1.1), 0.82);
    this.flat(13.2, 0.012, 2.4, 1.4, 1.4, poolTex(13), 0.84);
    this.wall('z', 12, -1, 11.6, 4.2, 0.32, 0.64, handTex(17), 0.9); // chambre d'enfant
    this.wall('z', 12, -1, 11.95, 3.95, 0.32, 0.64, handTex(18, 1), 0.92, { rot: -0.4 });
  }
  reveal(progress, cam, frustum, dt, force = false) {
    for (const it of this.items) {
      if (!it.shown && progress >= it.when) {
        const box = new THREE.Box3().setFromObject(it.m);
        it.m.visible = true;
        if (force || !frustum.intersectsBox(box) || it.m.position.distanceTo(cam.position) > 9) it.shown = true;
        else it.m.visible = false;
      }
      if (it.shown && it.fade < 1) { it.fade = Math.min(1, it.fade + dt * (force ? 99 : 0.5)); it.m.material.opacity = it.fade * it.m.material.userData.op; it.m.visible = true; }
    }
  }
  reset() { for (const d of this.drops) d.m.visible = false; for (const it of this.items) { it.cycle = 0; it.shown = false; it.fade = 0; it.m.visible = false; it.m.material.opacity = 0; } }
  dripSources() { return this.items.filter((i) => i.drips && i.shown).map((i) => i.drips); }
  /* gouttes qui tombent du plafond, de plus en plus vite, puis s'arrêtent net */
  dripUpdate(dt, audio) {
    for (const it of this.items) {
      if (!it.drips || !it.shown) continue;
      it.dt = (it.dt || 0) + dt; it.cycle = (it.cycle || 0) + dt;
      const per = it.cycle < 24 ? Math.max(0.09, 1.6 * Math.pow(0.88, it.cycle)) : 999; // accélère puis silence
      if (it.cycle > 31) it.cycle = 0;
      if (it.dt > per) { it.dt = 0; this.drop(it.drips, audio); }
    }
    for (const d of this.drops) { if (!d.m.visible) continue; d.v += 9.8 * dt; d.m.position.y -= d.v * dt; d.m.scale.y = 1 + d.v * 0.4; if (d.m.position.y < d.floor) { d.m.visible = false; audio && audio.ready && audio.drip(d.m.position); } }
  }
  drop(p, audio) {
    let d = this.drops.find((x) => !x.m.visible);
    if (!d) { if (this.drops.length > 12) return; const m = new THREE.Mesh(new THREE.SphereGeometry(0.008, 6, 4), new THREE.MeshPhysicalMaterial({ color: 0x4a0204, roughness: 0.05, clearcoat: 1 })); this.scene.add(m); d = { m }; this.drops.push(d); }
    d.m.position.set(p.x + (Math.random() - 0.5) * 0.3, p.y, p.z + (Math.random() - 0.5) * 0.3); d.v = 0; d.floor = 0.77; d.m.visible = true;
  }
}
