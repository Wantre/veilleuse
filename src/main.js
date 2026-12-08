import * as THREE from 'three';
import { Game, clockOf, fmtHour, TIMELINE, DIFF, AUTO_LEVELS } from './game.js';
import { drawMap, notebookHTML } from './notebook.js';
import { params, DEBUG } from './util.js';
import { toneParams, toneJS } from './tone.js';
import { Touch, isTouchDevice, vibrate, rangesByFinger } from './touch.js';

const $ = (s) => document.querySelector(s);
const KEY = 'veilleuse.settings';
const DEF = { sens: 1, volume: 0.8, music: 0.8, sfx: 1, voice: 1, bright: 1, quality: 'auto', flash: false, diff: 'cauchemar', tsens: 1, input: 'auto' };
let settings = { ...DEF };
try { Object.assign(settings, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) { /* réglages illisibles : défauts */ }
if (params.get('quality')) settings.quality = params.get('quality');
if (params.get('flash') === '1') settings.flash = true;
if (params.get('diff') && DIFF[params.get('diff')]) settings.diff = params.get('diff');
const loadedQuality = settings.quality;
const touchDev = isTouchDevice();
if (params.get('input')) settings.input = params.get('input');
settings.mobile = touchDev; // palier de qualité de départ plus bas, définition plafonnée
const wantTouch = () => settings.input === 'touch' || (settings.input === 'auto' && touchDev);
settings.invincible = DEBUG && params.get('invincible') === '1';
const save = () => { const { invincible, mobile, ...s } = settings; try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) { /* stockage indisponible */ } };

let game;
function boot() {
/* ---------- HUD ---------- */
let hintTimer = 0, hourTimer = 0, noteOpen = false, nbOpen = false;
function closeOverlays() { $('#note').hidden = true; $('#carnet').hidden = true; $('#panel').hidden = true; $('#slit').className = ''; noteOpen = nbOpen = false; }
function toggleNotebook(force) {
  nbOpen = force ?? !nbOpen; $('#carnet').hidden = !nbOpen;
  if (nbOpen) { $('#note').hidden = true; noteOpen = false; drawMap($('#nb-map'), game); $('#nb-text').innerHTML = notebookHTML(game); game.audio.paper && game.audio.ready && game.audio.paper(); }
}
const hooks = {
  event(k) { if (k === 'pre') vibrate([70, 50, 140]); else if (k === 'die') vibrate([60, 40, 380]); else if (k === 'grab') vibrate(220); },
  clearHint() { clearTimeout(hintTimer); $('#hint').classList.remove('on'); },
  hint(text, sec = 4) { if (game && (game.state === 'dying' || game.state === 'dead')) return; /* rien ne s'écrit sur le noir de la mort */ const h = $('#hint'); h.textContent = text; h.classList.add('on'); clearTimeout(hintTimer); hintTimer = setTimeout(() => h.classList.remove('on'), sec * 1000); },
  prompt(text) { const p = $('#prompt'); if (text) { p.querySelector('span').textContent = text; p.classList.add('on'); $('#dot').classList.add('on'); } else { p.classList.remove('on'); $('#dot').classList.remove('on'); } },
  hour(h) { const el = $('#hour'); el.textContent = `${h} h`; el.classList.add('on'); clearTimeout(hourTimer); hourTimer = setTimeout(() => el.classList.remove('on'), 3500); },
  note(title, text) { $('#no-t').textContent = title; $('#no-x').textContent = text; $('#note').hidden = false; noteOpen = true; },
  panel(v) {
    const el = $('#panel');
    if (!v) { el.hidden = true; return; }
    el.hidden = false; $('#pn-fuse').hidden = !v.fuse;
    const lv = $('#pn-levers');
    if (!lv.children.length) for (let i = 0; i < 4; i++) { const b = document.createElement('button'); b.dataset.lever = i; b.innerHTML = `<span>${i + 1}</span><b></b><em></em>`; b.addEventListener('click', () => game.panelPick(i)); lv.appendChild(b); }
    [...lv.children].forEach((b, i) => { b.querySelector('em').textContent = v.labels[i]; b.classList.toggle('down', i === v.tripped && v.at === 0 && !v.fuse); b.classList.toggle('done', (v.at >= 1 && i === v.tripped)); });
    $('#pn-msg').textContent = v.msg || (v.fuse ? 'Le fusible a fondu.' : ''); $('#pn-bar').style.width = (v.time * 100).toFixed(1) + '%';
    el.classList.toggle('lock', v.lock);
  },
  hide(slit) { const el = $('#slit'); el.className = slit || ''; },
  end(kind, info) {
    const T = { fuite: ['La porte.', 'Tu es sorti dans le froid. Derrière toi, la maison s\'est éteinte pièce par pièce. Quelqu\'un te regarde partir depuis la fenêtre de la chambre d\'enfant.'],
      secret: ['La veilleuse.', 'La petite lune s\'est allumée. Quelqu\'un a murmuré « dors ». Les ombres se sont assises au bord du lit, et pour la première fois, elles ne bougeaient plus.'] }[kind];
    $('#fi-t').textContent = T[0]; $('#fi-x').textContent = T[1];
    $('#fi-stats').textContent = `${info.diff}. Il était ${info.hour}. ${info.notes}/7 notes lues, ${info.dark} passées dans le noir.`;
    $('#hud').hidden = true; closeOverlays(); game.player.unlock();
    show('fin', 'full');
  },
  dead(info) {
    $('#de-hour').textContent = `Il était ${info.hour}.`;
    $('#de-held').textContent = `Tu as tenu ${info.held} après la tombée de la nuit.`;
    $('#hud').hidden = true; closeOverlays(); game.player.unlock();
    show('dead', 'full');
  },
  won(info) {
    document.body.classList.add('dawn');
    $('#wo-stats').textContent = `${info.diff}. ${info.stats.switches} interrupteurs actionnés, courant rétabli ${info.stats.breaker} fois, ${info.notes}/7 notes lues, ${info.dark} passées dans le noir.`;
    $('#hud').hidden = true; closeOverlays(); game.player.unlock();
    show('won', 'full');
  },
};

game = new Game($('#scene'), settings, hooks);
if (settings.mobile && settings.quality === 'auto' && !DEBUG) game.setAutoLevel(3);
const closeNote = () => { $('#note').hidden = true; noteOpen = false; };
const touch = new Touch(game, {
  use: () => { if (game.state !== 'play') return; if (noteOpen) closeNote(); else if (!game.panel) game.use(); },
  torch: () => game.toggleTorch(), candle: () => game.useMatchOrCandle(),
  notebook: () => { if (game.state === 'play') toggleNotebook(); }, pause: () => pause(),
  noteOpen: () => noteOpen, nbOpen: () => nbOpen, closeNote,
});
touch.setOn(wantTouch()); rangesByFinger();
$('#note').addEventListener('click', () => { if (game.state === 'play') closeNote(); });
/* plein écran + paysage au premier geste (Android ; ignoré là où ce n'est pas permis) */
function goFull() {
  if (!touch.on) return;
  const d = document.documentElement, rq = d.requestFullscreen || d.webkitRequestFullscreen;
  const lock = () => { try { const p = screen.orientation && screen.orientation.lock && screen.orientation.lock('landscape'); p && p.catch && p.catch(() => {}); } catch (e) { /* non pris en charge */ } };
  if (!document.fullscreenElement && !document.webkitFullscreenElement && rq) { try { const p = rq.call(d, { navigationUI: 'hide' }); if (p && p.then) p.then(lock, () => {}); else lock(); } catch (e) { lock(); } } else lock();
}
/* son : contexte créé / relancé SYNCHRONEMENT dans le geste (jamais après un await) + buffer silencieux joué dans le geste.
   Android Chrome n'accepte que touchend / pointerup / click / keydown comme geste (pas pointerdown tactile) ;
   iOS : session audio « lecture » pour ne pas être coupé par le bouton silencieux. Écouteurs gardés : ils ne font rien une fois le son actif. */
function unlockAudio() {
  const A = game.audio;
  try { if (navigator.audioSession && navigator.audioSession.type !== 'playback') navigator.audioSession.type = 'playback'; } catch (e) { /* non pris en charge */ }
  A.init(); const c = A.ctx; if (!c) return;
  if (c.state !== 'running' && game.state !== 'paused') { try { const p = c.resume(); p && p.catch && p.catch(() => {}); } catch (e) { /* */ } }
  if (!unlockAudio.primed || c.state !== 'running') { try { const b = c.createBuffer(1, 1, 22050), s = c.createBufferSource(); s.buffer = b; s.connect(c.destination); s.start(0); unlockAudio.primed = true; } catch (e) { /* */ } }
  if (!c.onstatechange) c.onstatechange = soundHint;
  // en jeu sur téléphone : plein écran (sinon Android laisse la zone de l'encoche en bande noire en paysage)
  if (touch && touch.on && game.state === 'play' && !document.fullscreenElement && !document.webkitFullscreenElement) goFull();
  soundHint();
}
for (const ev of ['touchend', 'pointerup', 'click', 'keydown']) document.addEventListener(ev, unlockAudio, true);
/* retour dans l'onglet / fin d'un appel (iOS : état « interrupted ») : on relance le son si le jeu n'est pas en pause */
document.addEventListener('visibilitychange', () => {
  const c = game.audio.ctx; if (document.hidden || !c || game.state === 'paused') return;
  if (c.state === 'suspended' || c.state === 'interrupted') { try { const p = c.resume(); p && p.catch && p.catch(() => {}); } catch (e) { /* */ } }
  soundHint();
});
/* invite « Touchez pour activer le son » tant que le contexte n'est pas réellement en marche */
function soundHint() {
  const el = $('#sound-hint'); if (!el) return;
  const c = game.audio.ctx, off = (!c || c.state !== 'running') && game.state !== 'paused' && settings.volume > 0;
  el.textContent = touch && touch.on ? 'Touchez pour activer le son' : 'Cliquez pour activer le son';
  el.hidden = !off;
}
setInterval(soundHint, 700);
/* invitation à tourner le téléphone */
let rotOk = false;
function checkRotate() {
  const portrait = window.innerHeight > window.innerWidth * 1.05, show = touch.on && portrait && !rotOk;
  $('#rotate').hidden = !show;
  if (show && game.state === 'play') pause();
}
$('#rot-ok').addEventListener('click', () => { rotOk = true; checkRotate(); });
window.addEventListener('resize', checkRotate); window.addEventListener('orientationchange', () => setTimeout(checkRotate, 200));
checkRotate();
game.renderer.info.autoReset = false; // compté sur l'image entière (toutes les passes), remis à zéro à chaque image
if (DEBUG) game.speed = parseFloat(params.get('speed') || '1');

/* ---------- écrans ---------- */
const screens = ['warn', 'title', 'calib', 'settings', 'controls', 'credits', 'pause', 'dead', 'won', 'fin'];
let current = 'warn', back = 'title';
function show(id, veil = 'side') {
  for (const s of screens) $('#' + s).hidden = s !== id;
  current = id; if (id !== 'won') document.body.classList.remove('dawn');
  touch.tick();
  const v = $('#veil'); v.classList.toggle('off', veil === 'none'); v.classList.toggle('full', veil === 'full');
  const el = $('#' + id);
  if (el) { const f = el.querySelector('button') || el.querySelector('input, select'); f && setTimeout(() => f.focus({ preventScroll: true }), 30); }
}
function hideAll() { for (const s of screens) $('#' + s).hidden = true; current = null; $('#veil').classList.add('off'); touch.tick(); }
document.body.classList.toggle('flicker', !settings.flash);

$('#w-flash').checked = settings.flash;
$('#w-flash').addEventListener('change', (e) => { settings.flash = e.target.checked; save(); syncSettings(); });
$('#w-go').addEventListener('click', () => { goFull(); game.audio.init(); game.audio.resume(); if (settings.calibrated) show('title'); else { back = 'title'; show('calib', 'full'); } });

document.querySelectorAll('input[name=diff]').forEach((r) => { r.checked = r.value === settings.diff; r.addEventListener('change', () => { settings.diff = r.value; save(); }); });
function startGame() {
  document.body.classList.remove('dawn'); closeOverlays();
  hideAll(); $('#hud').hidden = false;
  game.start();
  goFull(); checkRotate();
  if (!DEBUG && !touch.on) game.player.lock();
}
function pause() {
  if (game.state !== 'play') return;
  game.state = 'paused'; game.player.enabled = false; game.player.unlock(); toggleNotebook(false);
  $('#pa-time').textContent = `Il est ${fmtHour(clockOf(game.t))}.`;
  back = 'pause'; show('pause', 'full');
  game.audio.ctx && game.audio.ctx.suspend();
}
function resume() {
  hideAll(); $('#hud').hidden = false;
  game.state = 'play'; game.player.enabled = !game.panel; game.audio.resume();
  goFull(); checkRotate();
  if (!DEBUG && !touch.on) game.player.lock();
}
function quit() {
  document.body.classList.remove('dawn');
  game.player.unlock(); closeOverlays(); game.resetWorld(); game.state = 'title'; game.audio.silence(false); game.audio.resume();
  $('#hud').hidden = true; back = 'title'; show('title');
}
const ACT = {
  start: startGame, resume, restart: startGame, quit,
  settings: () => { back = current; show('settings', current === 'pause' ? 'full' : 'side'); },
  calib: () => { back = current; show('calib', 'full'); },
  controls: () => { back = current; show('controls'); },
  credits: () => { back = current; show('credits'); },
};
document.querySelectorAll('[data-act]').forEach((b) => b.addEventListener('click', () => ACT[b.dataset.act]()));
document.querySelectorAll('[data-back]').forEach((b) => b.addEventListener('click', () => show(back, back === 'pause' ? 'full' : 'side')));

/* ---------- réglages ---------- */
const pc = (v) => Math.round(v * 100) + ' %';
const fmt = { sens: (v) => (+v).toFixed(2), tsens: (v) => (+v).toFixed(2), volume: pc, bright: pc, music: pc, sfx: pc, voice: pc };
const SL = [['s-sens', 'sens'], ['s-tsens', 'tsens'], ['s-vol', 'volume'], ['s-bright', 'bright'], ['s-mus', 'music'], ['s-sfx', 'sfx'], ['s-voi', 'voice']];
/* mire : cinq lunes à des niveaux de gris croissants, passées par la même courbe que l'image du jeu */
const MIRE = [0.012, 0.03, 0.06, 0.12, 0.24];
function drawMire(cv) {
  if (!cv) return; const g = cv.getContext('2d'), W = cv.width, H = cv.height, p = toneParams(settings.bright);
  const px = (v) => { const c = Math.round(toneJS(v, p) * 255); return `rgb(${c},${c},${Math.min(255, c + 1)})`; };
  g.fillStyle = px(0); g.fillRect(0, 0, W, H);
  const r = H * 0.26, step = W / MIRE.length;
  MIRE.forEach((v, i) => {
    const x = step * (i + 0.5), y = H * 0.48;
    g.fillStyle = px(v); g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
    g.fillStyle = px(0); g.beginPath(); g.arc(x + r * 0.42, y - r * 0.18, r * 0.86, 0, Math.PI * 2); g.fill(); // croissant
  });
}
function syncSettings() {
  for (const [id, k] of SL) { $('#' + id).value = settings[k]; $('#' + id).nextElementSibling.textContent = fmt[k](settings[k]); }
  $('#s-input').value = settings.input; game.player.tsens = settings.tsens;
  $('#s-qual').value = settings.quality; $('#s-flash').checked = settings.flash; $('#w-flash').checked = settings.flash;
  $('#s-note').hidden = settings.quality === loadedQuality;
  document.body.classList.toggle('flicker', !settings.flash);
  $('#c-bright').value = settings.bright; $('#c-bright').nextElementSibling.textContent = pc(settings.bright);
  drawMire($('#cal-mire')); drawMire($('#set-mire'));
  game.applySettings();
}
$('#c-bright').addEventListener('input', (e) => { settings.bright = parseFloat(e.target.value); save(); syncSettings(); });
$('#c-ok').addEventListener('click', () => { settings.calibrated = true; save(); show(back || 'title', back === 'pause' ? 'full' : 'side'); });
for (const [id, k] of SL) $('#' + id).addEventListener('input', (e) => { settings[k] = parseFloat(e.target.value); save(); syncSettings(); });
$('#s-qual').addEventListener('change', (e) => { settings.quality = e.target.value; save(); syncSettings(); });
$('#s-input').addEventListener('change', (e) => { settings.input = e.target.value; save(); touch.setOn(wantTouch()); syncSettings(); checkRotate(); });
$('#s-flash').addEventListener('change', (e) => { settings.flash = e.target.checked; save(); syncSettings(); });
$('#s-reload').addEventListener('click', () => location.reload());
syncSettings();

/* ---------- entrées ---------- */
document.addEventListener('keydown', (e) => {
  if (e.code === 'F3') { e.preventDefault(); if (!e.repeat) { showFps = !showFps; $('#fps').hidden = !showFps; } return; }
  if (e.code === 'Escape') {
    if (game.state === 'play' && (noteOpen || nbOpen)) { $('#note').hidden = true; noteOpen = false; toggleNotebook(false); e.preventDefault(); return; } // Échap ferme d'abord la note ou le carnet
    if (game.state === 'play') { pause(); e.preventDefault(); }
    else if (current === 'pause') resume();
    else if (['settings', 'controls', 'credits', 'calib'].includes(current)) show(back, back === 'pause' ? 'full' : 'side');
  }
  if (game.state !== 'play') return;
  if (noteOpen && (e.code === 'KeyE' || e.code === 'Enter' || e.code === 'Escape')) { $('#note').hidden = true; noteOpen = false; return; }
  if (e.code === 'Tab' || e.code === 'KeyC') { e.preventDefault(); toggleNotebook(); return; }
  if (game.panel) {
    const m = { Digit1: 0, Digit2: 1, Digit3: 2, Digit4: 3, Numpad1: 0, Numpad2: 1, Numpad3: 2, Numpad4: 3, Digit5: 'fuse', Numpad5: 'fuse' }[e.code];
    if (m !== undefined) game.panelPick(m);
    return;
  }
  if (e.code === 'KeyE') game.use();
  if (e.code === 'KeyF' && !e.repeat) game.toggleTorch();
  if (e.code === 'KeyG' && !e.repeat) game.useMatchOrCandle();
});
$('#pn-fuse').querySelector('button').addEventListener('click', () => game.panelPick('fuse'));
$('#scene').addEventListener('mousedown', (e) => {
  if (game.state !== 'play' || touch.on) return;
  if (!game.player.locked && !DEBUG) { game.player.lock(); return; }
  if (e.button === 0 && !game.panel) { if (noteOpen) { $('#note').hidden = true; noteOpen = false; } else game.use(); }
});
document.addEventListener('pointerlockchange', () => { if (!document.pointerLockElement && game.state === 'play' && !DEBUG) pause(); });
document.addEventListener('visibilitychange', () => { if (document.hidden && game.state === 'play') pause(); });

/* ---------- boucle ---------- */
let last = performance.now(), frames = 0, fpsT = 0, fps = 0;
const manual = DEBUG && params.get('manual') === '1';
function frame(now) {
  const dt = (now - last) / 1000; last = now;
  const t0 = performance.now();
  game.renderer.info.reset();
  game.update(dt);
  frameMs = frameMs * 0.9 + (performance.now() - t0) * 0.1;
  hudTick();
  frames++; fpsT += dt; if (fpsT >= 1) { fps = frames / fpsT; frames = 0; fpsT = 0; autoRes(fps); const el = $('#fps'); el.hidden = !showFps; if (showFps) el.textContent = perfLine(); }
  if (!manual) requestAnimationFrame(frame);
}
/* résolution adaptative : si l'ordinateur peine pendant la partie, on réduit la définition (jamais sous 50 %).
   En qualité « auto », on descend ou remonte des paliers complets (définition, halo, rais de lumière). */
let slow = 0, fast = 0, failAt = -1;
function autoRes(f) {
  if (manual || game.state !== 'play' || document.hidden) { slow = 0; fast = 0; return; }
  slow = f < 42 ? slow + 1 : 0;
  if (settings.quality === 'auto') {
    fast = f > 57 ? fast + 1 : 0;
    if (slow >= 2 && game.autoLevel < AUTO_LEVELS.length - 1) { failAt = game.autoLevel; game.setAutoLevel(game.autoLevel + 1); slow = 0; fast = 0; }
    // remonter seulement après 6 s confortables, et pas vers un palier qui vient d'échouer avant 20 s
    else if (fast >= (game.autoLevel - 1 === failAt ? 20 : 6) && game.autoLevel > 0) { game.setAutoLevel(game.autoLevel - 1); fast = 0; slow = 0; }
    return;
  }
  if (slow >= 3 && game.pr > 0.5) { game.pr = Math.max(0.5, game.pr * 0.85); game.resize(); slow = 0; }
}
/* compteur de performance : ?debug=1 ou touche F3 */
let showFps = DEBUG, frameMs = 0;
function perfLine() {
  const i = game.renderer.info.render, q = settings.quality === 'auto' ? `auto/${game.autoLevel}` : settings.quality;
  return `${fps.toFixed(0)} fps  ${frameMs.toFixed(1)} ms cpu  ${i.calls} appels  ${(i.triangles / 1000).toFixed(1)}k tri  déf ${game.pr.toFixed(2)}  ${q}` + (DEBUG ? `  ${fmtHour(clockOf(game.t))}  exp ${game.exposure.toFixed(2)}  ${game.phase.name}` : '');
}
let hudT = 0;
function hudTick() {
  if (++hudT % 6) return;
  const I = game.inv, tb = $('#torchbar');
  tb.classList.toggle('on', game.state === 'play' && I.torch && I.torchOn); tb.firstElementChild.style.width = (I.battery * 100).toFixed(0) + '%';
  touch.tick();
  $('#relock').hidden = !(game.state === 'play' && !DEBUG && !touch.on && !game.player.locked && !game.panel && !nbOpen);
  if (nbOpen && hudT % 30 === 0) drawMap($('#nb-map'), game);
}
if (!manual) requestAnimationFrame(frame);
show('warn', 'full');

/* ---------- API de débogage (captures automatisées) ---------- */
if (DEBUG) {
  window.__game = {
    game, THREE, TIMELINE, show, hideAll, startGame, pause,
    step(n = 1, dt = 1 / 30) { const gl = game.renderer.getContext(), px = new Uint8Array(4); for (let i = 0; i < n; i++) { game.renderer.info.reset(); game.update(dt); if (i % 10 === 9) gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); } gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); },
    fps: () => fps,
    state: () => ({ state: game.state, t: game.t, hour: fmtHour(clockOf(game.t)), exposure: game.exposure, phase: game.phase.name, power: game.power, room: game.curRoom && game.curRoom.id, alive: game.entities.filter((e) => e.alive).length }),
    tp(x, y, z, yaw = 0, pitch = 0) { const p = game.player; p.pos.set(x, y, z); p.yaw = yaw; p.pitch = pitch; p.vel.set(0, 0, 0); },
    light(id, on) { const r = game.byId[id]; r.on = on; r.lightLevel = on ? 1 : 0; r.flickT = 0; },
    allLights(on) { for (const r of game.rooms) { r.on = on; r.lightLevel = on ? 1 : 0; r.flickT = 0; } },
    setT(t) { game.t = t; },
    gore(p) { game.gore.reveal(p, game.camera, game.frustum, 1, true); },
    keys(codes) { game.player.keys = new Set(codes); },
    notebook: toggleNotebook, closeOverlays, hudTick, touch, checkRotate,
    give(o) { Object.assign(game.inv, o); },
    // niveau réel en sortie (après limiteur) : RMS mesuré par un analyseur branché sur la sortie
    audioLevel() { const A = game.audio; if (!A.ctx) return { state: 'absent', rms: 0 }; if (!A._an) { A._an = A.ctx.createAnalyser(); A._an.fftSize = 2048; A.out_.connect(A._an); } const d = new Float32Array(2048); A._an.getFloatTimeDomainData(d); let s = 0; for (const v of d) s += v * v; return { state: A.ctx.state, rms: Math.sqrt(s / d.length), vol: A.volume, master: A.master.gain.value }; },
  };
}
}
// la police doit être chargée avant de peindre l'inscription en sang
Promise.race([document.fonts.load('120px Fell'), new Promise((r) => setTimeout(r, 1500))]).catch(() => {}).finally(boot);
