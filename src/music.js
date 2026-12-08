import { clamp, lerp } from './util.js';

/* Bande-son adaptative, entièrement synthétisée.
   Thème : berceuse en ré mineur à 3 temps jouée par une boîte à musique qui se désaccorde avec la nuit.
   Couches : boîte à musique, nappe d'accords, drone, cordes graves en cluster (traque), pulsation (cœur),
   montée de la charge. Saturation de bande douce + réverbération à convolution générée. Le silence est un état. */
const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
// mélodie : [midi, durée en temps] sur 16 mesures à 3 temps
const THEME = [
  [69, 2], [65, 1], [64, 1], [65, 1], [67, 1], [69, 2], [74, 1], [72, 3],
  [70, 2], [69, 1], [67, 1], [65, 1], [64, 1], [65, 2], [62, 1], [64, 3],
  [69, 2], [65, 1], [64, 1], [65, 1], [67, 1], [69, 2], [77, 1], [76, 2], [74, 1],
  [73, 2], [70, 1], [69, 1], [67, 1], [64, 1], [65, 1.5], [64, 0.5], [61, 1], [62, 3],
];
// accords par mesure (notes MIDI de la nappe) et basse
const CHORDS = [
  [50, 53, 57], [55, 58, 62], [50, 53, 57], [53, 57, 60], [58, 62, 65], [55, 58, 64], [50, 53, 57], [57, 61, 64],
  [50, 53, 57], [55, 58, 62], [50, 53, 57], [52, 55, 60], [57, 61, 67], [50, 53, 57], [57, 61, 64], [50, 53, 57],
];
const BASS = [38, 43, 38, 41, 46, 43, 38, 45, 38, 43, 38, 36, 45, 38, 45, 38];
// « Au clair de la lune » (air traditionnel) pour l'écran de mort
const CLAIR = [[67, 1], [67, 1], [67, 1], [69, 1], [71, 2], [69, 2], [67, 1], [71, 1], [69, 1], [69, 1], [67, 4]];
const MAJOR = { 65: 66, 70: 71, 72: 73, 77: 78, 53: 54, 58: 59, 60: 61 }; // ré majeur à l'aube

export class Music {
  constructor(sound) { this.s = sound; this.ready = false; this.mode = 'off'; }
  init() {
    const s = this.s; if (this.ready || !s.ready) return;
    const ctx = this.ctx = s.ctx;
    // chaîne : couches -> saturation de bande -> passe-bas -> bus musique ; envoi réverbération longue
    this.pre = ctx.createGain(); this.pre.gain.value = 0.9;
    const sat = ctx.createWaveShaper(); const c = new Float32Array(2048); for (let i = 0; i < 2048; i++) { const x = i / 1024 - 1; c[i] = Math.tanh(x * 1.6) / Math.tanh(1.6); } sat.curve = c; sat.oversample = '2x';
    const tone = ctx.createBiquadFilter(); tone.type = 'lowpass'; tone.frequency.value = 7500; tone.Q.value = 0.3;
    this.out = ctx.createGain(); this.out.gain.value = 0;
    this.pre.connect(sat).connect(tone).connect(this.out).connect(s.musicBus);
    const verb = ctx.createConvolver(); verb.buffer = s.ir(3.8, 2.2, 0.35); this.verbSend = ctx.createGain(); this.verbSend.gain.value = 0.45;
    this.verbSend.connect(verb).connect(this.out);
    // couches avec leur gain
    this.L = {};
    for (const k of ['box', 'pad', 'drone', 'cluster', 'pulse', 'bass']) { const g = ctx.createGain(); g.gain.value = 0; g.connect(this.pre); if (k !== 'pulse') g.connect(this.verbSend); this.L[k] = g; }
    // drone : ré grave + quinte, filtre qui respire
    this.droneF = ctx.createBiquadFilter(); this.droneF.type = 'lowpass'; this.droneF.frequency.value = 220; this.droneF.connect(this.L.drone);
    for (const [f, type, g] of [[36.7, 'sine', 0.6], [55, 'triangle', 0.25], [73.4, 'sawtooth', 0.05], [73.8, 'sawtooth', 0.05]]) { const o = ctx.createOscillator(); o.type = type; o.frequency.value = f; const og = ctx.createGain(); og.gain.value = g; o.connect(og).connect(this.droneF); o.start(); }
    // cluster de cordes graves (ré, mi bémol, la bémol) en trémolo
    this.clF = ctx.createBiquadFilter(); this.clF.type = 'lowpass'; this.clF.frequency.value = 500; this.clF.Q.value = 0.8;
    const trem = ctx.createGain(); trem.gain.value = 0.6; this.clF.connect(trem).connect(this.L.cluster);
    const lfo = ctx.createOscillator(); lfo.frequency.value = 6.5; const lg = ctx.createGain(); lg.gain.value = 0.4; lfo.connect(lg).connect(trem.gain); lfo.start(); this.tremLfo = lfo;
    this.clOsc = [];
    for (const m of [38, 39, 44, 50, 51]) for (const d of [-9, 7]) { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = mtof(m); o.detune.value = d; const og = ctx.createGain(); og.gain.value = m > 45 ? 0.05 : 0.09; o.connect(og).connect(this.clF); o.start(); this.clOsc.push(o); }
    this.beat = 0; this.next = ctx.currentTime + 0.1; this.tempo = 66; this.melIdx = 0; this.melAt = 0; this.wow = 0; this.phrase = 0;
    this.p = { box: 0, pad: 0, drone: 0, cluster: 0, pulse: 0, bass: 0 };
    this.ready = true;
  }
  setMode(m) { if (m === this.mode) return; this.mode = m; this.modeT = 0; if (m === 'dead') this.deadPlayed = false; if (m === 'charge' || m === 'silence' || m === 'off') this.cut(); if (m === 'off' && this.ready) { const t = this.ctx.currentTime; this.out.gain.cancelScheduledValues(t); this.out.gain.setTargetAtTime(0, t, 0.01); } }
  cut() { if (!this.ready) return; const t = this.ctx.currentTime; for (const g of Object.values(this.L)) { g.gain.cancelScheduledValues(t); g.gain.setTargetAtTime(0, t, 0.02); } }
  /* st : { night, tension, fear, hunt, L, lucid, duck } */
  update(dt, st = {}) {
    if (!this.ready) return;
    const ctx = this.ctx, t = ctx.currentTime, m = this.mode; this.modeT = (this.modeT || 0) + dt;
    const night = st.night || 0, tension = st.tension || 0, fear = st.fear || 0, hunt = st.hunt || 0, L = st.L || 0, duck = st.duck ?? 1;
    let p;
    if (m === 'title') p = { box: 0.55, pad: 0.22, drone: 0.0, cluster: 0, pulse: 0, bass: 0.18 };
    else if (m === 'day') p = { box: 0.2 * (1 - night), pad: 0.08 + night * 0.12, drone: night * 0.25, cluster: 0, pulse: 0, bass: 0.05 };
    else if (m === 'night') {
      const calm = clamp(1 - Math.max(hunt, tension * 1.2));
      p = { box: 0.38 * calm, pad: 0.1 + tension * 0.22, drone: 0.25 + night * 0.35 + tension * 0.2, cluster: hunt * 0.55 + clamp(fear - 0.5) * 0.4, pulse: clamp(hunt * 1.2 + fear * 0.6 - 0.3), bass: 0.1 * calm };
    } else if (m === 'dawn') p = { box: 0.5, pad: 0.3, drone: 0, cluster: 0, pulse: 0, bass: 0.15 };
    else if (m === 'dead') p = { box: this.modeT > 2.2 ? 0.45 : 0, pad: 0, drone: 0, cluster: 0, pulse: 0, bass: 0 };
    else p = { box: 0, pad: 0, drone: 0, cluster: 0, pulse: 0, bass: 0 };
    this.p = p;
    const master = (m === 'off' || m === 'charge' || m === 'silence') ? 0 : (m === 'title' || m === 'dead' || m === 'dawn') ? 2.6 : 1; // seule : elle reprend sa place
    this.out.gain.setTargetAtTime(master * (m === 'night' ? duck : 1), t, m === 'charge' ? 0.01 : 0.6);
    for (const k of Object.keys(p)) if (k !== 'box' && k !== 'pad' && k !== 'bass') this.L[k].gain.setTargetAtTime(p[k], t, k === 'cluster' ? 0.8 : 1.5);
    this.L.box.gain.setTargetAtTime(1, t, 0.3); this.L.pad.gain.setTargetAtTime(1, t, 0.3); this.L.bass.gain.setTargetAtTime(1, t, 0.3);
    this.droneF.frequency.setTargetAtTime(180 + tension * 500 + Math.sin(t * 0.21) * 60, t, 1);
    this.clF.frequency.setTargetAtTime(350 + hunt * 1400 + fear * 600, t, 0.6);
    this.tremLfo.frequency.setTargetAtTime(5 + hunt * 5, t, 0.5);
    for (let i = 0; i < this.clOsc.length; i++) this.clOsc[i].detune.setTargetAtTime((i % 2 ? 7 : -9) * (1 + hunt * 2) + Math.sin(t * 0.3 + i) * 10 * fear, t, 0.4);
    // tempo : berceuse lente, s'emballe avec la peur
    this.tempo = m === 'title' ? 64 : m === 'dawn' ? 70 : m === 'dead' ? 46 : lerp(62, 92, Math.max(hunt, fear * 0.7));
    this.warp = m === 'night' ? clamp(L * 0.7 + (1 - (st.lucid ?? 1)) * 0.8) : m === 'dead' ? 0.6 : 0.05;
    this.major = m === 'dawn';
    this.dark = m === 'night' ? clamp(tension + L * 0.5) : 0;
    // ordonnanceur avec anticipation
    while (this.next < t + 0.2) { this.scheduleBeat(this.next); this.next += 60 / this.tempo; this.beat++; }
  }
  scheduleBeat(T) {
    const m = this.mode, p = this.p, beatLen = 60 / this.tempo, bar = Math.floor(this.beat / 3) % 16, inBar = this.beat % 3;
    if (m === 'dead') { this.deadTune(T); return; }
    if (inBar === 0) {
      const ch = CHORDS[bar].map((n) => this.major && MAJOR[n] ? MAJOR[n] : n);
      if (p.pad > 0.01) this.pad(T, ch, beatLen * 3.2, p.pad, this.dark || 0);
      if (p.bass > 0.01) this.pluck(T, mtof(BASS[bar] + 12), beatLen * 3, p.bass * 0.8, 'bass');
      if (bar === 0) this.phrase++;
    }
    // pulsation : « boum-boum » du cœur sur les temps 1 et 2
    if (p.pulse > 0.02 && inBar !== 2) this.thump(T, p.pulse * (inBar === 0 ? 1 : 0.7));
    // mélodie : notes qui tombent dans ce temps
    if (p.box > 0.01 && (m !== 'day' || this.phrase % 2 === 0)) {
      const beatAbs = this.beat % 48;
      if (beatAbs === 0) { this.melIdx = 0; this.melAt = 0; }
      while (this.melIdx < THEME.length && this.melAt < beatAbs + 1 - 1e-6) {
        const [note, dur] = THEME[this.melIdx];
        if (this.melAt >= beatAbs - 1e-6) {
          const n = this.major && MAJOR[note] ? MAJOR[note] : note;
          if (Math.random() > this.warp * 0.22) this.box(T + (this.melAt - beatAbs) * beatLen + (Math.random() - 0.5) * 0.04 * this.warp, n, p.box);
        }
        this.melAt += dur; this.melIdx++;
      }
    } else { const beatAbs = this.beat % 48; if (beatAbs === 0) { this.melIdx = 0; this.melAt = 0; } while (this.melIdx < THEME.length && this.melAt < beatAbs + 1 - 1e-6) { this.melAt += THEME[this.melIdx][1]; this.melIdx++; } }
  }
  deadTune(T) {
    if (this.deadPlayed || this.modeT < 2.2) return; this.deadPlayed = true;
    let t = 0; for (const [n, d] of CLAIR) { this.box(T + t, n - 2, 0.5, 30); t += d * 0.62 * (1 + t * 0.03); }
  }
  /* boîte à musique : partiels inharmoniques, désaccord et pleurage qui grandissent avec la nuit */
  box(T, midi, gain, extraDetune = 0) {
    const ctx = this.ctx, w = this.warp || 0, det = (Math.random() - 0.5) * (8 + w * 50) + Math.sin(T * 0.7) * (5 + w * 30) + extraDetune;
    const f = mtof(midi);
    for (const [k, g, d] of [[1, 1, 1.6], [2.0, 0.35, 0.9], [4.17, 0.18, 0.4], [5.43, 0.08, 0.25]]) {
      const o = ctx.createOscillator(); o.frequency.value = f * k; o.detune.value = det * (k > 1 ? 1.3 : 1);
      const g2 = ctx.createGain(); g2.gain.setValueAtTime(0.0001, T); g2.gain.exponentialRampToValueAtTime(gain * g * 0.16, T + 0.003); g2.gain.exponentialRampToValueAtTime(0.0001, T + d);
      o.connect(g2).connect(this.L.box); o.start(T); o.stop(T + d + 0.05);
    }
    // le petit claquement mécanique de la lame
    const s = this.s.src(2), hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 5000; const cg = ctx.createGain(); cg.gain.setValueAtTime(gain * 0.03, T); cg.gain.exponentialRampToValueAtTime(0.0001, T + 0.02);
    s.connect(hp).connect(cg).connect(this.L.box); s.start(T); s.stop(T + 0.03);
  }
  pad(T, notes, dur, gain, dark) {
    const ctx = this.ctx, f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(lerp(1300, 600, dark), T); f.Q.value = 0.6;
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, T); g.gain.exponentialRampToValueAtTime(gain * 0.05, T + dur * 0.35); g.gain.exponentialRampToValueAtTime(0.0001, T + dur + 1.2);
    f.connect(g).connect(this.L.pad);
    const all = this.warp > 0.45 ? [...notes, notes[0] + 1] : notes; // la nuit avancée : une seconde mineure s'invite
    for (const n of all) for (const d of [-7, 6]) { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = mtof(n); o.detune.value = d + (Math.random() - 0.5) * 6; o.connect(f); o.start(T); o.stop(T + dur + 1.3); }
  }
  pluck(T, f, dur, gain) {
    const ctx = this.ctx, o = ctx.createOscillator(); o.type = 'triangle'; o.frequency.value = f;
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, T); g.gain.exponentialRampToValueAtTime(gain * 0.12, T + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, T + dur);
    o.connect(g).connect(this.L.bass); o.start(T); o.stop(T + dur + 0.05);
  }
  thump(T, gain) {
    const ctx = this.ctx, o = ctx.createOscillator(); o.frequency.setValueAtTime(62, T); o.frequency.exponentialRampToValueAtTime(32, T + 0.18);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, T); g.gain.exponentialRampToValueAtTime(gain * 0.5, T + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, T + 0.25);
    o.connect(g).connect(this.L.pulse); o.start(T); o.stop(T + 0.3);
  }
  /* montée de la charge : glissando de cordes, coupé net à l'impact */
  riser(dur = 0.45) {
    if (!this.ready) return; const ctx = this.ctx, T = ctx.currentTime;
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, T); g.gain.exponentialRampToValueAtTime(0.35, T + dur); g.gain.setValueAtTime(0.0001, T + dur + 0.02);
    g.connect(this.s.musicBus);
    for (const [a, b] of [[50, 86], [51, 87], [57, 93]]) { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(mtof(a), T); o.frequency.exponentialRampToValueAtTime(mtof(b), T + dur); o.connect(g); o.start(T); o.stop(T + dur + 0.05); }
  }
}
export { THEME, mtof };
