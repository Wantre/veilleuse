import * as THREE from 'three';
import { clamp } from './util.js';

/* Ombres des entités sur les murs : silhouettes floues projetées par la lampe torche, et ombres « sans corps »
   qui traversent un mur éclairé. */
function silhouette(kind) {
  const c = document.createElement('canvas'); c.width = 128; c.height = 256; const g = c.getContext('2d');
  g.filter = 'blur(6px)'; g.fillStyle = '#000';
  const tall = kind === 'mere';
  g.beginPath(); g.ellipse(64, 40, 17, 21, 0, 0, 7); g.fill();
  if (tall) { g.beginPath(); g.moveTo(44, 40); g.quadraticCurveTo(40, 120, 50, 150); g.lineTo(78, 150); g.quadraticCurveTo(88, 120, 84, 40); g.fill(); }
  g.beginPath(); g.moveTo(40, 66); g.quadraticCurveTo(64, 56, 88, 66); g.lineTo(84, 160); g.lineTo(44, 160); g.closePath(); g.fill();
  g.lineWidth = 11; g.lineCap = 'round'; g.strokeStyle = '#000';
  g.beginPath(); g.moveTo(42, 72); g.quadraticCurveTo(26, 140, 30, tall ? 226 : 186); g.stroke();
  g.beginPath(); g.moveTo(86, 72); g.quadraticCurveTo(104, 140, 98, tall ? 230 : 190); g.stroke();
  g.lineWidth = 13; g.beginPath(); g.moveTo(54, 158); g.lineTo(50, 250); g.stroke(); g.beginPath(); g.moveTo(74, 158); g.lineTo(80, 250); g.stroke();
  const t = new THREE.CanvasTexture(c); return t;
}
export class Shadows {
  constructor(scene, house) {
    this.house = house; this.tex = { rodeuse: silhouette('r'), mere: silhouette('mere') };
    this.q = Array.from({ length: 4 }, () => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 2), new THREE.MeshBasicMaterial({ map: this.tex.rodeuse, color: 0x000000, transparent: true, opacity: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6, fog: false }));
      m.geometry.translate(0, 1, 0); m.visible = false; m.renderOrder = 3; scene.add(m); return m;
    });
    this.pass = null;
  }
  /* point de sortie d'un rayon horizontal hors de la boîte d'une pièce */
  wallHit(room, o, d) {
    let best = 1e9, n = null;
    const tryAxis = (axis, lim, sign) => { const dd = d[axis]; if (Math.abs(dd) < 1e-4 || Math.sign(dd) !== sign) return; const t = (lim - o[axis]) / dd; if (t > 0 && t < best) { best = t; n = axis; } };
    tryAxis('x', room.max.x, 1); tryAxis('x', room.min.x, -1); tryAxis('z', room.max.z, 1); tryAxis('z', room.min.z, -1);
    if (!n) return null;
    const p = o.clone().addScaledVector(d, best - 0.09);
    return { p, n, t: best };
  }
  place(m, hit, h, dirSign, op) {
    m.visible = op > 0.01; m.material.opacity = op;
    m.position.copy(hit.p);
    m.rotation.set(0, hit.n === 'x' ? (dirSign > 0 ? -Math.PI / 2 : Math.PI / 2) : (dirSign > 0 ? Math.PI : 0), 0);
    m.scale.set(h * 0.5, h / 2, 1);
  }
  update(dt, cam, entities, torch) {
    let k = 0;
    if (torch.on) {
      const f = cam.getWorldDirection(new THREE.Vector3());
      for (const e of entities) {
        if (!e.alive || k >= 3 || e.state === 'scare') continue;
        const to = e.pos.clone().setY(e.pos.y + 1.2).sub(cam.position); const dist = to.length(); to.normalize();
        const hit = f.dot(to); if (hit < 0.9 || dist > 13) continue;
        const room = this.house.roomAt(e.pos.clone().setY(e.pos.y + 0.5)); if (!room) continue;
        const dh = to.clone().setY(0).normalize();
        const w = this.wallHit(room, e.pos.clone(), dh); if (!w) continue;
        const ratio = (dist + w.t) / Math.max(dist, 0.5);
        const m = this.q[k++]; m.material.map = e.kind === 'mere' ? this.tex.mere : this.tex.rodeuse;
        w.p.y = room.floorY + Math.max(0, (cam.position.y - room.floorY) * (1 - ratio) * 0.5);
        this.place(m, w, 2.4 * e.mesh.scale.y * Math.min(ratio, 2.2), Math.sign(w.n === 'x' ? dh.x : dh.z), clamp((hit - 0.9) * 12) * 0.75 * torch.power * clamp(e.op * 1.5));
      }
    }
    // ombre qui passe sur un mur éclairé
    const P = this.pass;
    if (P) {
      P.t += dt; const u = P.t / P.dur;
      if (u >= 1) this.pass = null;
      else if (k < 4) {
        const m = this.q[k++]; m.material.map = this.tex.rodeuse;
        const pos = P.a.clone().lerp(P.b, u);
        this.place(m, { p: pos, n: P.n }, P.h, P.sign, Math.sin(u * Math.PI) * 0.62);
        m.scale.x *= 1 + Math.sin(u * 9) * 0.06;
      }
    }
    for (; k < 4; k++) this.q[k].visible = false;
  }
  /* une ombre traverse le mur le plus visible de la pièce éclairée */
  passOn(room, cam) {
    const f = cam.getWorldDirection(new THREE.Vector3()).setY(0).normalize();
    const w = this.wallHit(room, cam.position.clone(), f); if (!w || w.t < 1.5) return false;
    const along = w.n === 'x' ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(1, 0, 0);
    const a = w.p.clone().addScaledVector(along, -1.6); a.y = room.floorY + 0.1; const b = w.p.clone().addScaledVector(along, 1.6); b.y = room.floorY + 0.1;
    this.pass = { a, b, n: w.n, sign: Math.sign(w.n === 'x' ? f.x : f.z), t: 0, dur: 2.2, h: 2.7 };
    return true;
  }
  clear() { this.pass = null; for (const m of this.q) m.visible = false; }
}
