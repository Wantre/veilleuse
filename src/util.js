export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
export function rng(seed = 1) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export const params = new URLSearchParams(location.search);
// graine : fixe en test (?seed=), sinon chaque nuit est différente
export const SEED = params.get('seed') ? parseInt(params.get('seed'), 10) : (Date.now() % 1e9);
export const R = rng(SEED);
export const rand = (a = 0, b = 1) => a + (b - a) * R();
export const pick = (arr) => arr[Math.floor(R() * arr.length)];
export const DEBUG = params.get('debug') === '1';
export const shuffle = (arr) => { for (let i = arr.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [arr[i], arr[j]] = [arr[j], arr[i]]; } return arr; };
/* minuteries en temps de jeu (suspendues pendant la pause, suivent le pas à pas) */
export class Sched {
  constructor() { this.q = []; this.now = 0; }
  after(sec, fn) { this.q.push({ at: this.now + sec, fn }); }
  update(dt) { this.now += dt; if (!this.q.length) return; const due = this.q.filter((x) => x.at <= this.now); if (!due.length) return; this.q = this.q.filter((x) => x.at > this.now); for (const x of due) x.fn(); }
  clear() { this.q.length = 0; }
}
