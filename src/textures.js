import * as THREE from 'three';
import { rng } from './util.js';

const cache = new Map();
let maxAniso = 4;
export const setAniso = (a) => { maxAniso = a; };

function make(key, w, h, draw, { repeat = true, srgb = true } = {}) {
  if (cache.has(key)) return cache.get(key);
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  draw(g, w, h, rng(hash(key)));
  const t = new THREE.CanvasTexture(c);
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = maxAniso;
  t.generateMipmaps = true;
  cache.set(key, t);
  return t;
}
function hash(s) { let h = 2166136261; for (const ch of s) h = Math.imul(h ^ ch.charCodeAt(0), 16777619); return h >>> 0; }

function noise(g, w, h, r, amt, size = 1, dark = true) {
  const img = g.getImageData(0, 0, w, h), d = img.data;
  for (let y = 0; y < h; y += size) for (let x = 0; x < w; x += size) {
    const n = (r() - 0.5) * amt;
    for (let yy = 0; yy < size; yy++) for (let xx = 0; xx < size; xx++) {
      const i = ((y + yy) * w + x + xx) * 4;
      d[i] += n; d[i + 1] += n; d[i + 2] += dark ? n : n * 0.8;
    }
  }
  g.putImageData(img, 0, 0);
}
function blotches(g, w, h, r, n, color, rMin, rMax, alpha) {
  for (let i = 0; i < n; i++) {
    const x = r() * w, y = r() * h, rad = rMin + r() * (rMax - rMin);
    const gr = g.createRadialGradient(x, y, 0, x, y, rad);
    gr.addColorStop(0, color.replace('A', alpha * (0.5 + r() * 0.5)));
    gr.addColorStop(1, color.replace('A', 0));
    g.fillStyle = gr; g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
}
// tileable blotch: draw wrapped copies
function wrapDraw(w, h, x, y, fn) { for (const dx of [-w, 0, w]) for (const dy of [-h, 0, h]) fn(x + dx, y + dy); }

/* Papier peint : 1 tuile = 1,4 m de large x 2,8 m de haut (v couvre le mur entier) */
export function wallpaper(kind, base, ink, accent) {
  return make(`wp-${kind}-${base}-${ink}`, 512, 1024, (g, w, h, r) => {
    g.fillStyle = base; g.fillRect(0, 0, w, h);
    g.globalAlpha = 1;
    if (kind === 'damask') {
      g.strokeStyle = ink; g.fillStyle = ink;
      for (let ty = -1; ty < 9; ty++) for (let tx = -1; tx < 3; tx++) {
        const cx = tx * 256 + (ty % 2 ? 128 : 0) + 128, cy = ty * 128 + 64;
        g.save(); g.translate(cx, cy); g.globalAlpha = 0.55;
        for (const s of [1, -1]) {
          g.save(); g.scale(s, 1);
          g.beginPath(); g.moveTo(0, -52); g.bezierCurveTo(30, -40, 36, -8, 10, 4); g.bezierCurveTo(32, 14, 26, 44, 0, 54);
          g.lineWidth = 3; g.stroke();
          g.beginPath(); g.moveTo(4, -20); g.bezierCurveTo(20, -24, 26, -10, 16, -2); g.bezierCurveTo(10, 2, 6, -6, 12, -8); g.lineWidth = 2; g.stroke();
          g.beginPath(); g.ellipse(18, 30, 6, 11, 0.6, 0, Math.PI * 2); g.fill();
          g.restore();
        }
        g.beginPath(); g.ellipse(0, 0, 5, 9, 0, 0, Math.PI * 2); g.fill();
        g.restore();
      }
      g.globalAlpha = 0.08; g.fillStyle = ink;
      for (let x = 0; x < w; x += 64) g.fillRect(x, 0, 2, h);
    } else if (kind === 'stripes') {
      for (let x = 0; x < w; x += 64) { g.fillStyle = ink; g.globalAlpha = 0.35; g.fillRect(x, 0, 22, h); g.globalAlpha = 0.2; g.fillRect(x + 30, 0, 3, h); g.fillRect(x + 38, 0, 3, h); }
      g.globalAlpha = 0.25; g.fillStyle = accent || ink;
      for (let y = 20; y < h; y += 90) for (let x = 0; x < w; x += 64) { g.beginPath(); g.arc(x + 51, y + (x / 64 % 2) * 45, 4, 0, 7); g.fill(); }
    } else if (kind === 'kids') {
      g.fillStyle = ink;
      for (let i = 0; i < 70; i++) {
        const x = r() * w, y = r() * h * 0.82, s = 6 + r() * 10; g.globalAlpha = 0.45;
        if (r() < 0.6) { g.save(); g.translate(x, y); g.rotate(r()); g.beginPath(); for (let k = 0; k < 10; k++) { const a = k * Math.PI / 5, rr = k % 2 ? s * 0.45 : s; g.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); } g.fill(); g.restore(); }
        else { g.beginPath(); g.arc(x, y, s, 0, 7); g.fill(); g.globalCompositeOperation = 'destination-out'; g.beginPath(); g.arc(x + s * 0.5, y - s * 0.2, s, 0, 7); g.fill(); g.globalCompositeOperation = 'source-over'; }
      }
      // frise de lapins à mi-hauteur
      g.globalAlpha = 0.6; g.fillStyle = accent; g.fillRect(0, h * 0.62, w, 36);
      g.fillStyle = base;
      for (let x = 20; x < w; x += 100) { g.beginPath(); g.ellipse(x, h * 0.62 + 22, 12, 9, 0, 0, 7); g.ellipse(x + 10, h * 0.62 + 12, 6, 6, 0, 0, 7); g.fill(); g.fillRect(x + 8, h * 0.62 + 1, 3, 9); g.fillRect(x + 13, h * 0.62 + 2, 3, 8); }
    } else if (kind === 'tile') {
      g.fillStyle = ink;
      const s = 48; g.globalAlpha = 0.5;
      for (let y = 0; y < h * 0.55; y += s) g.fillRect(0, h - y - 2, w, 2);
      for (let y = 0; y < h * 0.55; y += s) for (let x = 0; x < w; x += s) g.fillRect(x, h - y - s, 2, s);
      g.globalAlpha = 1; g.fillStyle = accent; g.fillRect(0, h * 0.44 - 10, w, 12);
      g.fillStyle = base; g.globalAlpha = 1; g.fillRect(0, 0, w, h * 0.44 - 10);
      g.globalAlpha = 0.15; g.fillStyle = ink; for (let i = 0; i < 300; i++) g.fillRect(r() * w, r() * h * 0.43, 1, 1);
    } else if (kind === 'paint') {
      noise(g, w, h, r, 10, 2);
    }
    // vieillissement : jaunissement, taches d'eau, crasse en bas, fumée en haut
    g.globalAlpha = 1;
    blotches(g, w, h, r, 26, 'rgba(90,70,30,A)', 30, 160, 0.10);
    for (let i = 0; i < 4; i++) {
      const x = r() * w, y = r() * h * 0.5, rad = 40 + r() * 80;
      wrapDraw(w, h, x, y, (xx, yy) => { g.strokeStyle = 'rgba(80,55,20,0.18)'; g.lineWidth = 3; g.beginPath(); g.ellipse(xx, yy, rad, rad * 1.4, 0, 0, 7); g.stroke(); });
    }
    let gr = g.createLinearGradient(0, h, 0, h * 0.8); gr.addColorStop(0, 'rgba(20,14,8,0.55)'); gr.addColorStop(1, 'rgba(20,14,8,0)');
    g.fillStyle = gr; g.fillRect(0, h * 0.8, w, h * 0.2);
    gr = g.createLinearGradient(0, 0, 0, h * 0.12); gr.addColorStop(0, 'rgba(30,24,16,0.45)'); gr.addColorStop(1, 'rgba(30,24,16,0)');
    g.fillStyle = gr; g.fillRect(0, 0, w, h * 0.12);
    // plinthe
    g.fillStyle = '#2b2119'; g.fillRect(0, h - 40, w, 40); g.fillStyle = 'rgba(255,230,190,0.12)'; g.fillRect(0, h - 40, w, 3);
    noise(g, w, h, r, 16, 1);
  });
}

export function parquet(tone = '#6b4426') {
  return make('parquet-' + tone, 512, 512, (g, w, h, r) => {
    const pw = 64; // 0.2 m par planche (tuile 1.6 m)
    for (let x = 0; x < w; x += pw) {
      let y = -r() * 300;
      while (y < h) {
        const len = 160 + r() * 260, l = 0.75 + r() * 0.4;
        const c = new THREE.Color(tone).multiplyScalar(l);
        g.fillStyle = '#' + c.getHexString(); g.fillRect(x, y, pw, len);
        g.strokeStyle = 'rgba(0,0,0,0.18)'; g.lineWidth = 1;
        for (let k = 0; k < 7; k++) { const gx = x + 4 + r() * (pw - 8); g.beginPath(); g.moveTo(gx, y); g.bezierCurveTo(gx + r() * 6 - 3, y + len * 0.3, gx + r() * 6 - 3, y + len * 0.6, gx + r() * 4 - 2, y + len); g.stroke(); }
        g.fillStyle = 'rgba(0,0,0,0.6)'; g.fillRect(x, y, pw, 2);
        y += len;
      }
      g.fillStyle = 'rgba(0,0,0,0.65)'; g.fillRect(x, 0, 2, h);
    }
    blotches(g, w, h, r, 14, 'rgba(15,8,2,A)', 20, 90, 0.25);
    noise(g, w, h, r, 14, 1);
  });
}
export function tiles(c1, c2, n = 8, grout = '#bdb5a6', key = '') {
  return make(`tiles-${c1}-${c2}-${n}-${key}`, 512, 512, (g, w, h, r) => {
    const s = w / n;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const c = new THREE.Color((x + y) % 2 && c2 ? c2 : c1).multiplyScalar(0.92 + r() * 0.12);
      g.fillStyle = '#' + c.getHexString(); g.fillRect(x * s, y * s, s, s);
    }
    g.fillStyle = grout; for (let i = 0; i <= n; i++) { g.fillRect(i * s - 2, 0, 4, h); g.fillRect(0, i * s - 2, w, 4); }
    blotches(g, w, h, r, 10, 'rgba(40,30,15,A)', 20, 80, 0.18);
    noise(g, w, h, r, 10, 1);
  });
}
export function plaster(tone = '#d9d2c2') {
  return make('plaster-' + tone, 256, 256, (g, w, h, r) => {
    g.fillStyle = tone; g.fillRect(0, 0, w, h);
    blotches(g, w, h, r, 12, 'rgba(70,60,40,A)', 20, 90, 0.10);
    noise(g, w, h, r, 12, 1);
  });
}
export function concrete() {
  return make('concrete', 512, 512, (g, w, h, r) => {
    g.fillStyle = '#5e5a52'; g.fillRect(0, 0, w, h);
    blotches(g, w, h, r, 40, 'rgba(20,18,14,A)', 10, 120, 0.35);
    blotches(g, w, h, r, 20, 'rgba(140,130,110,A)', 10, 60, 0.15);
    g.strokeStyle = 'rgba(0,0,0,0.35)';
    for (let i = 0; i < 6; i++) { let x = r() * w, y = r() * h; g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 8; k++) { x += r() * 30 - 15; y += r() * 30; g.lineTo(x, y); } g.stroke(); }
    noise(g, w, h, r, 30, 1);
  });
}
export function wood(tone = '#4a2e1a', key = '') {
  return make('wood-' + tone + key, 256, 256, (g, w, h, r) => {
    g.fillStyle = tone; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 60; i++) { g.strokeStyle = `rgba(${r() < 0.5 ? '0,0,0' : '255,220,170'},${0.05 + r() * 0.08})`; g.lineWidth = 1 + r() * 2; const y = r() * h; g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(w * 0.3, y + r() * 10 - 5, w * 0.6, y + r() * 10 - 5, w, y); g.stroke(); }
    noise(g, w, h, r, 10, 1);
  });
}
export function fabric(tone, key = '', pattern = 0) {
  return make('fab-' + tone + key, 256, 256, (g, w, h, r) => {
    g.fillStyle = tone; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 2) { g.fillStyle = `rgba(0,0,0,${0.04 + r() * 0.05})`; g.fillRect(0, y, w, 1); }
    for (let x = 0; x < w; x += 2) { g.fillStyle = `rgba(255,255,255,${0.02 + r() * 0.03})`; g.fillRect(x, 0, 1, h); }
    if (pattern === 1) { g.strokeStyle = 'rgba(255,240,210,0.18)'; g.lineWidth = 3; for (let i = 0; i < w; i += 32) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, h); g.moveTo(0, i); g.lineTo(w, i); g.stroke(); } }
    if (pattern === 2) { g.fillStyle = 'rgba(255,235,200,0.25)'; for (let y = 8; y < h; y += 32) for (let x = 8; x < w; x += 32) { g.beginPath(); g.arc(x + (y / 32 % 2) * 16, y, 5, 0, 7); g.fill(); } }
    blotches(g, w, h, r, 6, 'rgba(0,0,0,A)', 20, 60, 0.12);
  });
}
export function rug(c1, c2, c3) {
  return make(`rug-${c1}${c2}`, 512, 512, (g, w, h, r) => {
    g.fillStyle = c1; g.fillRect(0, 0, w, h);
    g.strokeStyle = c2; g.lineWidth = 18; g.strokeRect(24, 24, w - 48, h - 48);
    g.strokeStyle = c3; g.lineWidth = 6; g.strokeRect(50, 50, w - 100, h - 100);
    g.fillStyle = c2;
    for (let y = 90; y < h - 80; y += 56) for (let x = 90; x < w - 80; x += 56) { g.save(); g.translate(x + 14, y + 14); g.rotate(Math.PI / 4); g.fillRect(-12, -12, 24, 24); g.fillStyle = c3; g.fillRect(-5, -5, 10, 10); g.fillStyle = c2; g.restore(); }
    g.save(); g.translate(w / 2, h / 2); g.rotate(Math.PI / 4); g.strokeStyle = c3; g.lineWidth = 10; g.strokeRect(-110, -110, 220, 220); g.restore();
    blotches(g, w, h, r, 10, 'rgba(0,0,0,A)', 30, 120, 0.25);
    noise(g, w, h, r, 22, 1);
  }, { repeat: false });
}
export function grass() {
  return make('grass', 512, 512, (g, w, h, r) => {
    g.fillStyle = '#34401f'; g.fillRect(0, 0, w, h);
    blotches(g, w, h, r, 40, 'rgba(70,80,30,A)', 20, 90, 0.4);
    blotches(g, w, h, r, 30, 'rgba(10,14,4,A)', 20, 90, 0.4);
    for (let i = 0; i < 5000; i++) { g.fillStyle = `rgba(${90 + r() * 60},${100 + r() * 60},${30 + r() * 30},0.5)`; g.fillRect(r() * w, r() * h, 1, 3 + r() * 4); }
  });
}
export function stucco() {
  return make('stucco', 256, 256, (g, w, h, r) => { g.fillStyle = '#a49a88'; g.fillRect(0, 0, w, h); blotches(g, w, h, r, 20, 'rgba(40,36,28,A)', 10, 60, 0.3); noise(g, w, h, r, 30, 1); });
}
export function frameArt(seed, kind) {
  // tableaux / photos de famille : visages volontairement flous
  return make('art-' + seed + kind, 256, 320, (g, w, h, r) => {
    const sky = ['#6f7d78', '#8a7a5c', '#5c6470', '#7a6a58'][seed % 4];
    if (kind === 'portrait') {
      const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, sky); gr.addColorStop(1, '#2a241c'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
      g.filter = 'blur(6px)';
      const n = 1 + (seed % 3);
      for (let i = 0; i < n; i++) {
        const cx = w * (i + 1) / (n + 1), sc = 1 - n * 0.12;
        g.fillStyle = '#1d1812'; g.beginPath(); g.ellipse(cx, h * 0.92, 60 * sc, 120 * sc, 0, Math.PI, 0); g.fill();
        g.fillStyle = '#c9a98a'; g.beginPath(); g.ellipse(cx, h * 0.45, 30 * sc, 38 * sc, 0, 0, 7); g.fill();
        g.fillStyle = '#2b2018'; g.beginPath(); g.ellipse(cx, h * 0.36, 32 * sc, 20 * sc, 0, Math.PI, 0); g.fill();
      }
      g.filter = 'none';
    } else {
      const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#c2a46e'); gr.addColorStop(0.55, sky); gr.addColorStop(1, '#24301e'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
      g.fillStyle = '#2c3a22'; g.beginPath(); g.moveTo(0, h * 0.7); for (let x = 0; x <= w; x += 16) g.lineTo(x, h * 0.62 + Math.sin(x * 0.03 + seed) * 18 + r() * 8); g.lineTo(w, h); g.lineTo(0, h); g.fill();
      g.fillStyle = '#e8d3a0'; g.beginPath(); g.arc(w * 0.7, h * 0.3, 16, 0, 7); g.fill();
    }
    blotches(g, w, h, r, 8, 'rgba(60,40,10,A)', 20, 90, 0.3);
    noise(g, w, h, r, 26, 1);
  }, { repeat: false });
}
