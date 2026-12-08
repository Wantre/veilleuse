import { clamp, lerp, rand } from './util.js';
import { VOICES } from './voices.gen.js';

/* Tout le son est procédural (WebAudio), spatialisé en HRTF, sauf les voix chuchotées (synthétisées hors ligne, incluses).
   Bus : effets (avec étouffement et occlusion), musique, voix -> colle -> limiteur. Réverbération par type de pièce. */
export class Sound {
  constructor() { this.ready = false; this.volume = 0.8; this.levels = { music: 0.8, sfx: 1, voice: 1 }; this.hums = new Map(); this.t = 0; this.voices = {}; this.occl = null; }
  init() {
    if (this.ready) return;
    const C = window.AudioContext || window.webkitAudioContext;
    if (!C) return;
    const ctx = this.ctx = new C();
    this.master = ctx.createGain(); this.master.gain.value = this.volume;
    const glue = ctx.createDynamicsCompressor(); glue.threshold.value = -18; glue.ratio.value = 3; glue.attack.value = 0.01; glue.release.value = 0.25;
    const lim = ctx.createDynamicsCompressor(); lim.threshold.value = -3; lim.knee.value = 0; lim.ratio.value = 20; lim.attack.value = 0.001; lim.release.value = 0.12;
    // sécurité anti-écrêtage après le limiteur : courbe douce (tanh), transparente sous -3 dB
    const safe = ctx.createWaveShaper(); const cv = new Float32Array(2049);
    for (let i = 0; i < 2049; i++) { const x = (i / 1024 - 1) * 1.6; cv[i] = Math.abs(x) < 0.7 ? x : Math.sign(x) * (0.7 + 0.29 * Math.tanh((Math.abs(x) - 0.7) / 0.29)); }
    safe.curve = cv; safe.oversample = '2x';
    const pre = ctx.createGain(); pre.gain.value = 1 / 1.6;
    this.master.connect(glue).connect(lim).connect(pre).connect(safe).connect(ctx.destination);
    this.out_ = safe;
    // effets : filtre d'étouffement (souffle retenu, cachette)
    this.sfx = ctx.createGain(); this.sfx.gain.value = this.levels.sfx;
    this.muffleF = ctx.createBiquadFilter(); this.muffleF.type = 'lowpass'; this.muffleF.frequency.value = 20000; this.muffleF.Q.value = 0.5;
    this.sfx.connect(this.muffleF).connect(this.master);
    // mix (ambiance et effets) -> atténuateur (le monde se tait avant l'attaque, pendant le tableau) -> effets
    this.duckG = ctx.createGain(); this.duckG.connect(this.sfx);
    this.mix = ctx.createGain(); this.mix.connect(this.duckG);
    this.focus = ctx.createGain(); this.focus.connect(this.sfx); // sons qui doivent passer au-dessus : pas de l'escalier, attaque
    this.musicBus = ctx.createGain(); this.musicBus.gain.value = this.levels.music; const trim = ctx.createGain(); trim.gain.value = 0.26; this.musicBus.connect(trim).connect(this.master); // musique sous les effets (-12 dB)
    this.voiceBus = ctx.createGain(); this.voiceBus.gain.value = this.levels.voice; this.vgate = ctx.createGain(); this.voiceBus.connect(this.vgate).connect(this.muffleF);
    // réverbérations par type de pièce, en fondu
    this.verbIn = ctx.createGain(); this.verbIn.gain.value = 0.55;
    this.zones = {};
    for (const [k, sec, dec, bright] of [['room', 1.9, 2.4, 0.5], ['tile', 1.6, 2.0, 1], ['cave', 4.2, 1.6, 0.25], ['felt', 0.7, 3.2, 0.2]]) {
      const cv = ctx.createConvolver(); cv.buffer = this.ir(sec, dec, bright); const g = ctx.createGain(); g.gain.value = k === 'room' ? 1 : 0;
      this.verbIn.connect(cv).connect(g).connect(this.mix); this.zones[k] = g;
    }
    this.noiseBuf = this.noise(3);
    this.ready = true;
    this.startDrone(); this.startClock(); this.startRadio();
    for (const [k, b64] of Object.entries(VOICES)) {
      const bin = atob(b64), u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
      ctx.decodeAudioData(u8.buffer).then((buf) => { this.voices[k] = buf; }).catch(() => { /* voix indisponible : on s'en passe */ });
    }
  }
  resume() { if (this.ctx && this.ctx.state !== 'running') this.ctx.resume(); }
  setVolume(v) { this.volume = v; if (this.master) this.master.gain.setTargetAtTime(v, this.ctx.currentTime, 0.05); }
  setLevels(l) {
    Object.assign(this.levels, l); if (!this.ready) return; const t = this.ctx.currentTime;
    this.musicBus.gain.setTargetAtTime(this.levels.music, t, 0.1); this.sfx.gain.setTargetAtTime(this.levels.sfx, t, 0.1); this.voiceBus.gain.setTargetAtTime(this.levels.voice, t, 0.1);
  }
  zone(kind) { if (!this.ready || this.zoneNow === kind) return; this.zoneNow = kind; const t = this.ctx.currentTime; for (const [k, g] of Object.entries(this.zones)) g.gain.setTargetAtTime(k === kind ? 1 : 0, t, 0.35); }
  muffle(k) { if (!this.ready) return; this.muffleF.frequency.setTargetAtTime(20000 * Math.pow(0.03, k), this.ctx.currentTime, 0.15); }
  ir(sec, decay, bright = 0.5) {
    const ctx = this.ctx, n = Math.floor(ctx.sampleRate * sec), b = ctx.createBuffer(2, n, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = b.getChannelData(c); let lp = 0; const a = 0.08 + bright * 0.85;
      for (let i = 0; i < n; i++) { const w = Math.random() * 2 - 1; lp += (w - lp) * a * (1 - i / n * 0.7); d[i] = lp * Math.pow(1 - i / n, decay); }
      for (let e = 0; e < 8; e++) { const at = Math.floor(rand(0.004, 0.06) * ctx.sampleRate); if (at < n) d[at] += rand(-0.6, 0.6); } // premières réflexions
    }
    return b;
  }
  noise(sec) {
    const ctx = this.ctx, n = Math.floor(ctx.sampleRate * sec), b = ctx.createBuffer(1, n, ctx.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    return b;
  }
  listener(cam) {
    if (!this.ready) return;
    const L = this.ctx.listener, p = cam.position, t = this.ctx.currentTime;
    const f = cam.getWorldDirection(this._f || (this._f = cam.position.clone()));
    if (L.positionX) {
      L.positionX.setTargetAtTime(p.x, t, 0.02); L.positionY.setTargetAtTime(p.y, t, 0.02); L.positionZ.setTargetAtTime(p.z, t, 0.02);
      L.forwardX.setTargetAtTime(f.x, t, 0.02); L.forwardY.setTargetAtTime(f.y, t, 0.02); L.forwardZ.setTargetAtTime(f.z, t, 0.02);
      L.upX.value = 0; L.upY.value = 1; L.upZ.value = 0;
    } else { L.setPosition(p.x, p.y, p.z); L.setOrientation(f.x, f.y, f.z, 0, 1, 0); }
  }
  /* sortie : spatiale (pos) avec occlusion par les murs (passe-bas), ou directe ; wet = envoi réverbération */
  out(pos, wet = 0.3, ref = 1.2, bus = null, occ = true) {
    const ctx = this.ctx, g = ctx.createGain(), dest = bus || this.mix;
    if (pos) {
      const p = ctx.createPanner(); p.panningModel = 'HRTF'; p.distanceModel = 'inverse'; p.refDistance = ref; p.rolloffFactor = 1.3; p.maxDistance = 60;
      p.positionX.value = pos.x; p.positionY.value = pos.y; p.positionZ.value = pos.z;
      const oc = occ === true ? (this.occl ? this.occl(pos) : 20000) : occ === false ? 20000 : occ;
      let head = g;
      if (oc < 15000) { const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = oc; lp.Q.value = 0.4; g.connect(lp); head = lp; }
      head.connect(p); p.connect(dest); if (wet) { const s = ctx.createGain(); s.gain.value = wet * (oc < 15000 ? 1.4 : 1); p.connect(s).connect(this.verbIn); }
      g.panner = p;
    } else { g.connect(dest); if (wet) { const s = ctx.createGain(); s.gain.value = wet; g.connect(s).connect(this.verbIn); } }
    return g;
  }
  src(rate = 1) { const s = this.ctx.createBufferSource(); s.buffer = this.noiseBuf; s.loop = true; s.playbackRate.value = rate; return s; }
  env(g, t, a, peak, d, end = 0.0001) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(peak, 0.0002), t + a); g.gain.exponentialRampToValueAtTime(end, t + a + d); }
  burst({ pos = null, t = 0, dur = 0.1, type = 'lowpass', f = 800, q = 1, gain = 0.5, a = 0.004, wet = 0.3, f2, pan = 0, bus = null, rate, ref = 1.2, occ = true }) {
    if (!this.ready) return; const ctx = this.ctx, T = ctx.currentTime + t;
    const s = this.src(rate || rand(0.8, 1.2)), fl = ctx.createBiquadFilter(); fl.type = type; fl.frequency.setValueAtTime(f, T); fl.Q.value = q;
    if (f2) fl.frequency.exponentialRampToValueAtTime(f2, T + dur);
    const g = ctx.createGain(); this.env(g, T, a, gain, dur);
    let o = this.out(pos, wet, ref, bus, occ);
    if (pan && !pos) { const pn = ctx.createStereoPanner(); pn.pan.value = pan; pn.connect(o); o = pn; }
    s.connect(fl).connect(g).connect(o); s.start(T, Math.random() * 2); s.stop(T + a + dur + 0.05);
  }
  tone({ pos = null, t = 0, type = 'sine', f = 440, f2, dur = 0.3, gain = 0.3, a = 0.005, wet = 0.3, detune = 0, bus = null, pan = 0, ref = 1.2, occ = true }) {
    if (!this.ready) return; const ctx = this.ctx, T = ctx.currentTime + t;
    const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, T); o.detune.value = detune;
    if (f2) o.frequency.exponentialRampToValueAtTime(f2, T + dur);
    const g = ctx.createGain(); this.env(g, T, a, gain, dur);
    let dst = this.out(pos, wet, ref, bus, occ);
    if (pan && !pos) { const pn = ctx.createStereoPanner(); pn.pan.value = pan; pn.connect(dst); dst = pn; }
    o.connect(g).connect(dst); o.start(T); o.stop(T + a + dur + 0.05);
  }
  /* voix chuchotée (clip inclus) */
  voice(key, pos = null, gain = 0.6, rate = 1, wet = 0.4) {
    if (!this.ready || !this.voices[key] || this.muted) return 0;
    const ctx = this.ctx, s = ctx.createBufferSource(); s.buffer = this.voices[key]; s.playbackRate.value = rate;
    const g = ctx.createGain(); g.gain.value = gain; s.connect(g).connect(this.out(pos, wet, 1.0, this.voiceBus)); s.start();
    return this.voices[key].duration / rate;
  }

  /* ---------- pas du joueur, selon le sol ---------- */
  footstep(surface, k = 0.6, foot = false) {
    const pan = foot ? 0.18 : -0.18, run = k > 0.8;
    const v = 0.35 + k * 0.65;
    if (surface === 'wood') {
      this.tone({ f: 105, f2: 48, dur: 0.1, gain: 0.32 * v, wet: 0.12, pan });
      this.burst({ dur: run ? 0.05 : 0.07, f: 650, f2: 300, q: 1.2, gain: 0.26 * v, wet: 0.2, pan });
      if (Math.random() < (run ? 0.18 : 0.3)) this.creak(null, rand(0.18, 0.5), 0.07 * v, rand(160, 320));
    } else if (surface === 'tile') {
      this.burst({ dur: 0.018, type: 'highpass', f: 3200, gain: 0.32 * v, wet: 0.35, pan });
      this.burst({ t: 0.004, dur: 0.05, type: 'bandpass', f: 1700, q: 3, gain: 0.3 * v, wet: 0.35, pan });
      this.tone({ f: 140, f2: 70, dur: 0.06, gain: 0.16 * v, wet: 0.1, pan });
    } else if (surface === 'rug') {
      this.burst({ dur: 0.1, f: 320, f2: 160, gain: 0.22 * v, wet: 0.05, a: 0.012, pan });
      this.tone({ f: 80, f2: 45, dur: 0.08, gain: 0.14 * v, wet: 0, pan });
    } else if (surface === 'stairs') {
      this.tone({ f: 135, f2: 62, dur: 0.14, gain: 0.4 * v, wet: 0.2, pan });
      this.burst({ dur: 0.09, type: 'bandpass', f: 420, q: 2, gain: 0.32 * v, wet: 0.3, pan });
      if (Math.random() < 0.45) this.creak(null, rand(0.25, 0.6), 0.1 * v, rand(90, 180));
    } else { // béton de la cave : grain qui crisse
      this.burst({ dur: 0.07, type: 'bandpass', f: 1300, q: 0.7, gain: 0.3 * v, wet: 0.5, pan });
      this.burst({ t: 0.03, dur: run ? 0.08 : 0.14, type: 'highpass', f: 2600, gain: 0.08 * v, wet: 0.4, a: 0.02, pan });
      this.tone({ f: 90, f2: 50, dur: 0.07, gain: 0.18 * v, wet: 0.2, pan });
    }
  }
  inhale() { this.burst({ dur: 0.45, type: 'bandpass', f: 900, f2: 1700, q: 1.4, gain: 0.16, a: 0.2, wet: 0.05, bus: this.voiceBus }); }
  exhale(g = 0.3) { this.burst({ dur: 0.9, type: 'bandpass', f: 1200, f2: 500, q: 1.1, gain: g * 0.5, a: 0.05, wet: 0.05, bus: this.voiceBus }); }
  gasp() {
    this.burst({ dur: 0.35, type: 'bandpass', f: 1400, f2: 2600, q: 2, gain: 0.6, a: 0.02, wet: 0.2, bus: this.voiceBus });
    for (let i = 1; i < 4; i++) this.burst({ t: i * 0.55, dur: 0.4, type: 'bandpass', f: 1000, f2: 600, q: 1.2, gain: 0.35 / i + 0.1, a: 0.05, wet: 0.1, bus: this.voiceBus });
  }
  pant(stamina) { // essoufflement : une respiration, plus courte et forte quand on est épuisé
    const k = 1 - stamina, d = lerp(0.7, 0.32, k);
    this.burst({ dur: d, type: 'bandpass', f: 800, f2: 1500, q: 1.3, gain: 0.05 + k * 0.16, a: d * 0.3, wet: 0.05, bus: this.voiceBus });
    this.burst({ t: d + 0.05, dur: d * 1.1, type: 'bandpass', f: 1200, f2: 520, q: 1.1, gain: 0.04 + k * 0.13, a: 0.04, wet: 0.05, bus: this.voiceBus });
    return d * 2.3;
  }

  /* ---------- sons ponctuels ---------- */
  step(pos, heavy = false, surface = 'wood', vol = 1) {
    const g = (heavy ? 0.5 : 0.22) * vol;
    this.burst({ pos, dur: heavy ? 0.16 : 0.09, f: surface === 'tile' ? 2400 : surface === 'stone' ? 900 : 700, q: 0.8, gain: g, wet: 0.25 });
    this.tone({ pos, f: heavy ? 70 : 110, f2: 40, dur: 0.12, gain: g * 0.7, wet: 0.1 });
    if (surface === 'wood' && Math.random() < (heavy ? 0.5 : 0.18)) this.creak(pos, rand(0.15, 0.4), 0.12 * vol);
  }
  /* pas lourds dans l'escalier de la cave : marche qui cède, bois qui gémit, de plus en plus près (k 0..1) */
  stairStep(pos, k, occ = false) {
    const g = 0.5 + k * 1.1, o = { pos, ref: 3.2, occ, bus: this.focus };
    this.burst({ ...o, dur: 0.18, f: 480, f2: 160, q: 0.9, gain: 0.7 * g, a: 0.006, wet: 0.45 });
    this.tone({ ...o, f: 78, f2: 34, dur: 0.22, gain: 0.55 * g, wet: 0.3 });
    this.burst({ ...o, t: 0.03, dur: 0.05, type: 'bandpass', f: 1500, q: 2, gain: 0.18 * g, wet: 0.3 });
    // la marche gémit sous le poids
    this.tone({ ...o, t: 0.05, type: 'sawtooth', f: rand(70, 110), f2: rand(45, 70), dur: rand(0.25, 0.45), gain: 0.06 * g, wet: 0.5 });
    this.burst({ ...o, t: 0.06, dur: rand(0.25, 0.4), type: 'bandpass', f: rand(500, 900), f2: rand(300, 500), q: 7, gain: 0.22 * g, wet: 0.5 });
  }
  creak(pos, dur = 1.2, gain = 0.25, base = rand(70, 140)) {
    if (!this.ready) return; const ctx = this.ctx, T = ctx.currentTime;
    const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(base, T);
    for (let k = 0; k < dur * 20; k++) o.frequency.setValueAtTime(base * rand(0.85, 1.35) * (1 + k / (dur * 20) * 0.4), T + k / 20);
    const lfo = ctx.createOscillator(); lfo.type = 'square'; lfo.frequency.value = rand(18, 40);
    const lg = ctx.createGain(); lg.gain.value = 0.5; const am = ctx.createGain(); am.gain.value = 0.5; lfo.connect(lg).connect(am.gain);
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = rand(700, 1400); bp.Q.value = 5;
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, T); g.gain.linearRampToValueAtTime(gain, T + dur * 0.2); g.gain.linearRampToValueAtTime(gain * 0.7, T + dur * 0.8); g.gain.linearRampToValueAtTime(0.0001, T + dur);
    o.connect(am).connect(bp).connect(g).connect(this.out(pos, 0.4)); o.start(T); lfo.start(T); o.stop(T + dur + 0.1); lfo.stop(T + dur + 0.1);
  }
  slam(pos) { this.burst({ pos, dur: 0.5, f: 400, gain: 1.2, wet: 0.8 }); this.tone({ pos, f: 60, f2: 30, dur: 0.6, gain: 1.0, wet: 0.6 }); this.burst({ pos, t: 0.02, dur: 0.05, type: 'highpass', f: 2000, gain: 0.5 }); }
  click(pos) { this.burst({ pos, dur: 0.012, type: 'highpass', f: 2500, gain: 0.5, wet: 0.15 }); this.tone({ pos, f: 1800, f2: 900, dur: 0.02, gain: 0.15, wet: 0.1 }); }
  pop(pos) {
    this.burst({ pos, dur: 0.05, type: 'highpass', f: 1500, gain: 0.9, wet: 0.5 });
    for (let i = 0; i < 6; i++) this.tone({ pos, t: 0.03 + Math.random() * 0.25, f: rand(3500, 8000), dur: 0.08, gain: 0.08, wet: 0.4 });
  }
  clunk(pos) { this.burst({ pos, dur: 0.25, f: 300, gain: 1.4, wet: 0.7 }); this.tone({ pos, f: 90, f2: 40, dur: 0.4, gain: 0.9, wet: 0.5 }); this.burst({ pos, t: 0.01, dur: 0.03, type: 'highpass', f: 3000, gain: 0.4 }); }
  drip(pos) { this.tone({ pos, f: rand(900, 1400), f2: 500, dur: 0.07, gain: 0.18, wet: 0.6 }); }
  knock(pos, n = 3) { for (let i = 0; i < n; i++) { this.burst({ pos, t: i * rand(0.28, 0.4), dur: 0.08, f: 500, gain: 0.8, wet: 0.6 }); this.tone({ pos, t: i * 0.33, f: 120, f2: 60, dur: 0.1, gain: 0.5 }); } }
  breath(pos, gain = 0.25, rate = 1, n = 3) {
    for (let i = 0; i < n; i++) {
      const t = i * 1.9 / rate;
      this.burst({ pos, t, dur: 0.9 / rate, type: 'bandpass', f: 700, f2: 1400, q: 1.5, gain, a: 0.35 / rate, wet: 0.3 });
      this.burst({ pos, t: t + 0.95 / rate, dur: 0.8 / rate, type: 'bandpass', f: 1100, f2: 450, q: 1.2, gain: gain * 0.8, a: 0.15 / rate, wet: 0.3 });
    }
  }
  whisper(pos, gain = 0.3) {
    if (!this.ready) return;
    const F = [[730, 1090], [270, 2290], [300, 870], [530, 1840], [660, 1720], [440, 1020]];
    let t = 0; const n = 6 + Math.floor(Math.random() * 8);
    for (let i = 0; i < n; i++) {
      const [f1, f2] = F[Math.floor(Math.random() * F.length)], d = rand(0.06, 0.2);
      this.burst({ pos, t, dur: d, type: 'bandpass', f: f1, q: 6, gain: gain * 0.9, a: 0.02, wet: 0.2 });
      this.burst({ pos, t, dur: d, type: 'bandpass', f: f2, q: 8, gain: gain * 0.6, a: 0.02, wet: 0.2 });
      if (Math.random() < 0.4) this.burst({ pos, t: t + d * 0.8, dur: 0.08, type: 'highpass', f: 5000, gain: gain * 0.6, a: 0.01, wet: 0.2 });
      t += d + rand(0.01, 0.12);
    }
  }
  heartbeat(gain = 0.6) {
    this.tone({ f: 58, f2: 34, dur: 0.14, gain, wet: 0 }); this.burst({ dur: 0.08, f: 120, gain: gain * 0.5, wet: 0 });
    this.tone({ t: 0.24, f: 52, f2: 30, dur: 0.18, gain: gain * 0.75, wet: 0 });
  }
  scream(pos, dur = 1.2, gain = 0.9, o = {}) {
    if (!this.ready) return; const ctx = this.ctx, T = ctx.currentTime + (o.t || 0), drive = o.drive || 6, rise = o.rise || 0.08;
    const out = this.out(pos, o.wet ?? 0.6, 2.5, o.bus);
    const ws = ctx.createWaveShaper(); const c = new Float32Array(1024); for (let i = 0; i < 1024; i++) { const x = i / 512 - 1; c[i] = Math.tanh(x * drive) * (1 - 0.15 * Math.sin(x * 40) * (drive > 8 ? 1 : 0)); } ws.curve = c;
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, T); g.gain.exponentialRampToValueAtTime(gain, T + rise); g.gain.setValueAtTime(gain, T + dur * 0.7); g.gain.exponentialRampToValueAtTime(0.0001, T + dur);
    const f1 = ctx.createBiquadFilter(); f1.type = 'bandpass'; f1.frequency.value = 1300; f1.Q.value = 2;
    const f2 = ctx.createBiquadFilter(); f2.type = 'peaking'; f2.frequency.value = 2900; f2.gain.value = 10;
    ws.connect(f1).connect(f2).connect(g).connect(out);
    const vib = ctx.createOscillator(); vib.frequency.value = o.vib || 9; const vg = ctx.createGain(); vg.gain.value = 40; vib.connect(vg);
    const f0 = o.f || 320;
    for (const k of [1, 1.07, 1.51, 0.5]) {
      const os = ctx.createOscillator(); os.type = 'sawtooth'; os.frequency.setValueAtTime(f0 * k, T); os.frequency.exponentialRampToValueAtTime(f0 * 2 * k, T + dur * 0.6); os.frequency.exponentialRampToValueAtTime(f0 * 0.85 * k, T + dur);
      vg.connect(os.frequency); const og = ctx.createGain(); og.gain.value = 0.25; os.connect(og).connect(ws); os.start(T); os.stop(T + dur + 0.1);
    }
    vib.start(T); vib.stop(T + dur + 0.1);
    const s = this.src(1.3), ng = ctx.createGain(); ng.gain.value = 0.35; s.connect(ng).connect(ws); s.start(T); s.stop(T + dur);
  }
  /* l'attaque : souffle aspiré -> choc sourd -> cri déformé qui monte. Bus compressé : pic maîtrisé, pas un volume maximal. */
  scareSeq() {
    if (!this.ready) return; const ctx = this.ctx;
    if (!this.scareBus) {
      const c = ctx.createDynamicsCompressor(); c.threshold.value = -16; c.knee.value = 6; c.ratio.value = 8; c.attack.value = 0.002; c.release.value = 0.18;
      this.scareBus = ctx.createGain(); this.scareBus.gain.value = 1; this.scareBus.connect(c); const mk = ctx.createGain(); mk.gain.value = 1.6; c.connect(mk).connect(this.focus);
    }
    const B = this.scareBus;
    // élan (0 à 0,55 s) : souffle aspiré qui monte, grondement, pas qui s'accélèrent ; arrêt figé : presque rien ; ruée : choc et cri
    this.burst({ dur: 0.6, type: 'bandpass', f: 500, f2: 3200, q: 1.3, gain: 0.3, a: 0.5, wet: 0.05, bus: B });
    this.tone({ f: 60, f2: 150, dur: 0.6, gain: 0.12, a: 0.5, wet: 0, type: 'sawtooth', bus: B });
    [0.06, 0.24, 0.4, 0.5].forEach((t, i) => this.tone({ t, f: 95, f2: 40, dur: 0.1, gain: 0.2 + i * 0.04, a: 0.004, wet: 0.2, bus: B }));
    const o = 0.63;
    this.tone({ t: 0.13 + o, f: 64, f2: 26, dur: 0.75, gain: 0.5, a: 0.003, wet: 0.25, bus: B }); // choc sourd
    this.burst({ t: 0.13 + o, dur: 0.2, f: 2000, f2: 160, gain: 0.28, a: 0.002, wet: 0.35, bus: B });
    this.scream(null, 0.95, 0.4, { t: 0.1 + o, drive: 14, rise: 0.3, f: 260, vib: 13, wet: 0.25, bus: B }); // cri déformé
    this.scream(null, 0.85, 0.14, { t: 0.18 + o, drive: 4, rise: 0.25, f: 520, vib: 7, wet: 0.4, bus: B });
  }
  /* os qui cèdent : craquements secs en grappe (variante 0 = nuque, 1 = côtes, 2 = phalanges) */
  crack(gain = 1, variant = Math.floor(rand(0, 3))) {
    const n = variant === 2 ? 9 : variant === 1 ? 6 : 4, spread = variant === 2 ? 0.035 : 0.07;
    for (let i = 0; i < n; i++) this.burst({ t: i * rand(spread * 0.4, spread), dur: rand(0.006, 0.03), type: 'highpass', f: rand(1400, 4200), gain: gain * rand(0.5, 1.0), wet: 0.25, rate: rand(1.5, 3) });
    for (let i = 0; i < n; i++) this.burst({ t: i * spread * 0.8 + 0.005, dur: rand(0.02, 0.05), type: 'bandpass', f: rand(600, 1400), q: 4, gain: gain * 0.35, wet: 0.2 });
    this.tone({ f: variant === 0 ? 110 : 80, f2: 28, dur: 0.28, gain: gain * 0.8, wet: 0.2 });
    this.flesh(gain * 0.8, 0.08);
  }
  flesh(gain = 0.7, t = 0) { // chair humide qui se déchire
    for (let i = 0; i < 4; i++) this.burst({ t: t + i * rand(0.04, 0.12), dur: rand(0.12, 0.3), type: 'bandpass', f: rand(250, 700), f2: rand(120, 300), q: rand(2, 6), gain: gain * rand(0.25, 0.5), a: 0.01, wet: 0.2 });
    this.burst({ t: t + 0.05, dur: 0.5, type: 'lowpass', f: 900, f2: 140, gain: gain * 0.45, a: 0.03, wet: 0.2 });
  }
  impact(gain = 1) { // le choc de l'attaque, contrôlé par le limiteur
    this.tone({ f: 58, f2: 22, dur: 0.9, gain: gain * 1.1, a: 0.002, wet: 0.3 });
    this.burst({ dur: 0.25, f: 2500, f2: 200, gain: gain * 0.8, a: 0.001, wet: 0.5 });
  }
  suck(dur = 0.45) { // prémonition : le son aspiré, à l'envers, qui monte jusqu'au choc
    if (!this.ready) return; const ctx = this.ctx, T = ctx.currentTime;
    const s = this.src(1), f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 1.2; f.frequency.setValueAtTime(300, T); f.frequency.exponentialRampToValueAtTime(5000, T + dur);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, T); g.gain.exponentialRampToValueAtTime(0.5, T + dur); g.gain.setValueAtTime(0.0001, T + dur + 0.01);
    s.connect(f).connect(g).connect(this.out(null, 0.4, 1.2, this.focus)); s.start(T); s.stop(T + dur + 0.05);
    const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(55, T); o.frequency.exponentialRampToValueAtTime(220, T + dur);
    const og = ctx.createGain(); og.gain.setValueAtTime(0.0001, T); og.gain.exponentialRampToValueAtTime(0.25, T + dur); og.gain.setValueAtTime(0.0001, T + dur + 0.01);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 900; o.connect(lp).connect(og).connect(this.out(null, 0.2, 1.2, this.focus)); o.start(T); o.stop(T + dur + 0.05);
  }
  moan(pos, gain = 0.25) { // gémissement lointain (formants qui glissent)
    if (!this.ready) return; const ctx = this.ctx, T = ctx.currentTime, d = rand(1.8, 3.2), f0 = rand(95, 140);
    const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(f0, T); o.frequency.linearRampToValueAtTime(f0 * 1.25, T + d * 0.4); o.frequency.linearRampToValueAtTime(f0 * 0.8, T + d);
    const g = ctx.createGain(); this.env(g, T, d * 0.3, gain, d * 0.7); const out = this.out(pos, 0.7, 2);
    for (const [ff, q, k] of [[600, 8, 1], [1000, 10, 0.6], [2400, 12, 0.25]]) { const b = ctx.createBiquadFilter(); b.type = 'bandpass'; b.frequency.setValueAtTime(ff, T); b.frequency.linearRampToValueAtTime(ff * 0.7, T + d); b.Q.value = q; const kg = ctx.createGain(); kg.gain.value = k; o.connect(b).connect(kg).connect(g); }
    g.connect(out); o.start(T); o.stop(T + d + 0.1);
  }
  weight(pos) { // le plancher cède sous un poids invisible
    this.tone({ pos, f: 70, f2: 40, dur: 0.25, gain: 0.5, wet: 0.4 }); this.creak(pos, rand(0.8, 1.6), 0.3, rand(60, 100));
  }
  pipes(pos) { // tuyauterie : coups métalliques et gémissement
    for (let i = 0; i < 5; i++) this.tone({ pos, t: i * rand(0.12, 0.3), type: 'triangle', f: rand(180, 260), f2: rand(150, 200), dur: 0.25, gain: 0.25, wet: 0.7 });
    this.tone({ pos, t: 1.2, type: 'sawtooth', f: 62, f2: 48, dur: 2.2, gain: 0.06, a: 0.5, wet: 0.8 });
  }
  laugh(pos, gain = 0.3) { // rire d'enfant (impulsions voisées « ha »)
    let t = 0; const f0 = rand(380, 460);
    for (let i = 0; i < 5 + Math.floor(rand(0, 3)); i++) {
      const d = rand(0.09, 0.13);
      this.tone({ pos, t, type: 'triangle', f: f0 * (1 - i * 0.03), f2: f0 * 0.82, dur: d, gain: gain * 0.5, a: 0.01, wet: 0.5 });
      this.burst({ pos, t, dur: d, type: 'bandpass', f: 1100, q: 5, gain: gain * 0.35, a: 0.01, wet: 0.5 });
      this.burst({ pos, t: t - 0.03, dur: 0.05, type: 'highpass', f: 3000, gain: gain * 0.12, a: 0.01, wet: 0.4 });
      t += d + rand(0.05, 0.09);
    }
  }
  ring(pos, n = 2) { // sonnerie du téléphone à cadran
    for (let k = 0; k < n; k++) for (let i = 0; i < 28; i++) { const t = k * 0.0 + i * 0.04; this.tone({ pos, t: k * 3 + t, type: 'square', f: i % 2 ? 1250 : 1100, dur: 0.035, gain: 0.07, a: 0.002, wet: 0.4 }); }
  }
  keys(pos) { for (let i = 0; i < 7; i++) this.tone({ pos, t: i * rand(0.03, 0.08), f: rand(3800, 6500), f2: rand(3000, 4000), dur: rand(0.05, 0.15), gain: 0.06, a: 0.001, wet: 0.4 }); }
  scratch(pos, n = 4) { for (let i = 0; i < n; i++) this.burst({ pos, t: i * rand(0.3, 0.6), dur: rand(0.25, 0.5), type: 'bandpass', f: rand(2200, 3800), f2: rand(1200, 2000), q: 3, gain: 0.25, a: 0.05, wet: 0.3 }); }
  sparks(pos) { this.burst({ pos, dur: 0.15, type: 'highpass', f: 4000, gain: 0.6, wet: 0.3 }); for (let i = 0; i < 10; i++) this.tone({ pos, t: Math.random() * 0.35, f: rand(4000, 9000), dur: 0.03, gain: 0.07, wet: 0.3 }); this.tone({ pos, type: 'sawtooth', f: 100, dur: 0.3, gain: 0.12, wet: 0.2 }); }
  lever(pos, ok = true) { this.burst({ pos, dur: 0.05, f: 1200, gain: 0.5, wet: 0.4 }); this.tone({ pos, t: 0.02, f: ok ? 140 : 90, f2: 60, dur: 0.15, gain: 0.5, wet: 0.4 }); }
  match() { this.burst({ dur: 0.12, type: 'highpass', f: 2500, gain: 0.4, a: 0.005, wet: 0.1 }); this.burst({ t: 0.08, dur: 0.6, type: 'bandpass', f: 900, q: 0.6, gain: 0.16, a: 0.05, wet: 0.1 }); }
  blowOut(pos) { this.burst({ pos, dur: 0.4, type: 'bandpass', f: 600, f2: 300, q: 0.7, gain: 0.35, a: 0.05, wet: 0.3 }); }
  torch(on) { this.burst({ dur: 0.01, type: 'highpass', f: 3000, gain: 0.35, wet: 0.05 }); this.tone({ f: on ? 2200 : 1600, f2: 900, dur: 0.02, gain: 0.08, wet: 0.05 }); }
  gust(gain = 0.25) { this.burst({ dur: 2.4, type: 'bandpass', f: 300, f2: 700, q: 0.6, gain, a: 0.9, wet: 0.5 }); }
  ball(pos) { let t = 0, h = 0.4; for (let i = 0; i < 11; i++) { this.tone({ pos: pos.clone().setY(pos.y - i * 0.25).setZ(pos.z + i * 0.3), t, f: 160, f2: 90, dur: 0.07, gain: 0.35 * (1 - i * 0.06), wet: 0.5 }); t += h; h = Math.max(0.16, h * 0.9); } }
  water(pos, dur = 6) { // eau qui coule
    if (!this.ready) return; const ctx = this.ctx, T = ctx.currentTime, s = this.src(0.7), f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1500; f.Q.value = 0.5;
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, T); g.gain.exponentialRampToValueAtTime(0.2, T + 0.5); g.gain.setValueAtTime(0.2, T + dur - 1); g.gain.exponentialRampToValueAtTime(0.0001, T + dur);
    s.connect(f).connect(g).connect(this.out(pos, 0.6)); s.start(T); s.stop(T + dur + 0.1);
  }
  fuse(pos) { this.burst({ pos, dur: 0.03, type: 'highpass', f: 2000, gain: 0.4, wet: 0.3 }); this.tone({ pos, t: 0.03, f: 900, f2: 600, dur: 0.04, gain: 0.15 }); }
  pickup() { this.burst({ dur: 0.06, type: 'bandpass', f: 1800, q: 2, gain: 0.18, wet: 0.1 }); this.burst({ t: 0.08, dur: 0.05, type: 'bandpass', f: 1200, q: 2, gain: 0.12, wet: 0.1 }); }
  paper() { for (let i = 0; i < 4; i++) this.burst({ t: i * 0.05, dur: 0.08, type: 'highpass', f: rand(2500, 5000), gain: 0.12, a: 0.01, wet: 0.1 }); }
  stinger(gain = 0.8) { this.tone({ f: 46, f2: 30, dur: 2.5, gain, a: 0.02, wet: 0.8 }); this.burst({ dur: 1.6, f: 3000, f2: 200, gain: gain * 0.5, a: 0.6, wet: 0.8 }); this.tone({ type: 'sawtooth', f: 233, dur: 1.2, gain: gain * 0.12, a: 0.3, detune: 30, wet: 0.8 }); this.tone({ type: 'sawtooth', f: 247, dur: 1.2, gain: gain * 0.12, a: 0.3, wet: 0.8 }); }
  bell(pos, n = 1) { for (let i = 0; i < n; i++) for (const [k, g] of [[1, 0.25], [2.76, 0.12], [5.4, 0.06], [0.5, 0.15]]) this.tone({ pos, t: i * 1.6, f: 392 * k, dur: 2.8, gain: g, a: 0.003, wet: 0.8 }); }
  bird(pos) { const b = rand(2500, 4200); for (let i = 0; i < 2 + Math.floor(Math.random() * 4); i++) this.tone({ pos, t: i * rand(0.08, 0.16), f: b, f2: b * rand(0.6, 1.4), dur: 0.07, gain: 0.05, wet: 0.2 }); }
  musicBox(pos, slow = 1) {
    // « Au clair de la lune » : « ma chandelle est morte, je n'ai plus de feu »
    const notes = [0, 0, 0, 2, 4, 2, 0, 4, 2, 2, 0];
    const durs = [1, 1, 1, 1, 2, 2, 1, 1, 1, 1, 3];
    let t = 0;
    notes.forEach((n, i) => { const f = 784 * Math.pow(2, n / 12) * (1 - i * 0.004 * slow); this.tone({ pos, t, f, dur: 1.2, gain: 0.07, a: 0.002, wet: 0.5 }); this.tone({ pos, t, f: f * 2.01, dur: 0.6, gain: 0.02, a: 0.002, wet: 0.5 }); t += durs[i] * 0.34 * slow * (1 + i * 0.03); });
  }

  /* ---------- nappes continues ---------- */
  startDrone() {
    const ctx = this.ctx;
    this.droneG = ctx.createGain(); this.droneG.gain.value = 0.0001;
    this.droneF = ctx.createBiquadFilter(); this.droneF.type = 'lowpass'; this.droneF.frequency.value = 200; this.droneF.Q.value = 3;
    this.droneF.connect(this.droneG); const s = ctx.createGain(); s.gain.value = 0.6; this.droneG.connect(this.mix); this.droneG.connect(s).connect(this.verbIn);
    this.droneOsc = [];
    for (const [f, type, g] of [[41.2, 'sine', 0.5], [55, 'sawtooth', 0.12], [55.4, 'sawtooth', 0.12], [77.8, 'triangle', 0.08], [116.5, 'sawtooth', 0.0]]) {
      const o = ctx.createOscillator(); o.type = type; o.frequency.value = f; const og = ctx.createGain(); og.gain.value = g; o.connect(og).connect(this.droneF); o.start(); this.droneOsc.push({ o, og });
    }
    // vent / souffle de la maison
    const w = this.src(0.5), wf = ctx.createBiquadFilter(); wf.type = 'bandpass'; wf.frequency.value = 320; wf.Q.value = 0.7;
    this.windG = ctx.createGain(); this.windG.gain.value = 0.0001; w.connect(wf).connect(this.windG).connect(this.mix); w.start(); this.windF = wf;
    // acouphène
    const ti = ctx.createOscillator(); ti.frequency.value = 6800; this.tinG = ctx.createGain(); this.tinG.gain.value = 0; ti.connect(this.tinG).connect(this.mix); ti.start();
  }
  /* night 0..1, tension 0..1, fear 0..1 */
  ambience(dt, night, tension, fear, danger) {
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    this.droneG.gain.setTargetAtTime(lerp(0.02, 0.22, night) * (0.6 + tension * 0.8) * (this.muted ? 0 : 1), t, 0.6);
    this.droneF.frequency.setTargetAtTime(lerp(150, 1100, Math.max(tension, fear * 0.8)), t, 0.8);
    this.droneOsc[4].og.gain.setTargetAtTime(fear * 0.1 + danger * 0.06, t, 0.5);
    this.droneOsc[4].o.frequency.setTargetAtTime(116.5 + fear * 6 * Math.sin(this.t * 0.7), t, 0.2);
    this.windG.gain.setTargetAtTime((0.025 + night * 0.05) * (this.muted ? 0 : 1), t, 1);
    this.windF.frequency.setTargetAtTime(260 + Math.sin(this.t * 0.13) * 120 + Math.sin(this.t * 0.31) * 60, t, 0.5);
    this.tinG.gain.setTargetAtTime(this.muted ? 0 : clamp((fear - 0.75) * 0.08, 0, 0.025), t, 0.3);
    this.t += dt;
  }
  startClock() {
    this.tick = 0;
  }
  clockTick(pos, k) { this.burst({ pos, dur: 0.012, type: 'bandpass', f: k % 2 ? 3200 : 2600, q: 8, gain: 0.35, wet: 0.2 }); }
  startRadio() {
    const ctx = this.ctx;
    this.radioOut = null; this.radioOn = true; this.radioT = 0; this.radioNote = 0;
  }
  setRadioPos(pos) {
    const ctx = this.ctx;
    this.radioBus = ctx.createGain(); this.radioBus.gain.value = 0.9;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1200; bp.Q.value = 0.6;
    this.radioBus.connect(bp).connect(this.out(pos, 0.2, 0.8));
    const st = this.src(1), sg = ctx.createGain(); sg.gain.value = 0.0001; st.connect(sg).connect(this.radioBus); st.start(); this.radioStatic = sg;
  }
  /* musique de radio : valse douce qui se dérègle au crépuscule */
  radioUpdate(dt, decay) {
    if (!this.ready || !this.radioBus) return;
    const t = this.ctx.currentTime;
    this.radioStatic.gain.setTargetAtTime(this.radioOn ? 0.01 + decay * 0.12 : 0.0001, t, 0.3);
    if (!this.radioOn) return;
    this.radioT -= dt;
    if (this.radioT > 0) return;
    const prog = [[0, 4, 7], [5, 9, 12], [7, 11, 14], [0, 4, 7], [9, 12, 16], [5, 9, 12], [2, 5, 9], [7, 11, 14]];
    const mel = [12, 16, 19, 17, 16, 14, 12, 11, 12, 14, 16, 12, 9, 11, 7, 7];
    const i = this.radioNote++, ch = prog[Math.floor(i / 3) % prog.length], beat = 0.42 * (1 + decay * 0.5);
    const det = decay * (Math.random() * 60 - 30) * 3;
    const base = 261.6;
    const f = (n) => base * Math.pow(2, n / 12);
    const o = (freq, g, d) => { const os = this.ctx.createOscillator(); os.type = 'triangle'; os.frequency.value = freq; os.detune.value = det; const gg = this.ctx.createGain(); this.env(gg, t, 0.01, g, d); os.connect(gg).connect(this.radioBus); os.start(t); os.stop(t + d + 0.1); };
    if (i % 3 === 0) o(f(ch[0] - 12), 0.12, beat * 2.5); else { o(f(ch[1]), 0.05, beat * 0.8); o(f(ch[2]), 0.05, beat * 0.8); }
    if (Math.random() > decay * 0.7) o(f(mel[i % mel.length]), 0.07, beat * 1.4);
    this.radioT = beat;
    if (decay > 0.6 && Math.random() < 0.05) this.radioT += rand(0.5, 2);
  }
  /* grésillement d'ampoule par pièce */
  humFor(room) {
    if (!this.ready) return null;
    if (this.hums.has(room)) return this.hums.get(room);
    const ctx = this.ctx;
    const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 100;
    const o2 = ctx.createOscillator(); o2.type = 'square'; o2.frequency.value = 50;
    const s = this.src(2);
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 2200; bp.Q.value = 3;
    const g = ctx.createGain(); g.gain.value = 0;
    const og = ctx.createGain(); og.gain.value = 0.25; const o2g = ctx.createGain(); o2g.gain.value = 0.08; const sg = ctx.createGain(); sg.gain.value = 0.5;
    o.connect(og).connect(g); o2.connect(o2g).connect(g); s.connect(bp).connect(sg).connect(g);
    // l'ampoule « chante » avant de griller : sifflement aigu qui monte
    const w = ctx.createOscillator(); w.frequency.value = 3000; const wg = ctx.createGain(); wg.gain.value = 0; w.connect(wg);
    const out = this.out(room.bulbPos, 0.1, 0.6); g.connect(out); wg.connect(out); o.start(); o2.start(); s.start(); w.start();
    const h = { g, sg, w, wg }; this.hums.set(room, h); return h;
  }
  hum(room, level, flick, sing = 0) {
    const h = this.humFor(room); if (!h) return;
    const t = this.ctx.currentTime;
    h.wg.gain.setTargetAtTime(this.muted ? 0 : sing * 0.03, t, 0.05); if (sing > 0) h.w.frequency.setTargetAtTime(2600 + sing * 4200 + Math.random() * 200, t, 0.05);
    h.g.gain.setTargetAtTime(this.muted ? 0 : level * 0.022 + flick * 0.06 * (level > 0 ? 1 : 0.3), t, 0.03);
    h.sg.gain.setTargetAtTime(0.2 + flick * 2.5, t, 0.02);
  }
  tvStatic(pos, on) {
    if (!this.ready) return;
    if (!this.tvG) { const s = this.src(1), f = this.ctx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 900; this.tvG = this.ctx.createGain(); this.tvG.gain.value = 0; s.connect(f).connect(this.tvG).connect(this.out(pos, 0.3, 1)); s.start(); }
    this.tvG.gain.setTargetAtTime(on && !this.muted ? 0.12 : 0, this.ctx.currentTime, 0.05);
  }
  silence(on) {
    this.muted = on;
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    for (const g of [this.mix.gain, this.focus.gain, this.vgate.gain]) { g.cancelScheduledValues(t); g.setTargetAtTime(on ? 0 : 1, t, on ? 0.008 : 0.4); }
    if (!on) this.duck(1, 0.3);
  }
  duck(k, tc = 0.15) { if (!this.ready) return; const t = this.ctx.currentTime; this.duckG.gain.cancelScheduledValues(t); this.duckG.gain.setTargetAtTime(k, t, tc); }
}
