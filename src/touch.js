/* Commandes tactiles : joystick à gauche, regard au doigt à droite, boutons d'action contextuels. */
const $ = (s) => document.querySelector(s);
export const isTouchDevice = () => {
  try { if (window.matchMedia && matchMedia('(pointer: coarse)').matches) return true; } catch (e) { /* vieux navigateur */ }
  return 'ontouchstart' in window || (navigator.maxTouchPoints || 0) > 0;
};
export function vibrate(p) { try { navigator.vibrate && navigator.vibrate(p); } catch (e) { /* refusé */ } }

export class Touch {
  constructor(game, act) {
    this.game = game; this.act = act; this.on = false; this.root = $('#touch');
    const P = game.player, base = $('#t-base'), knob = $('#t-knob'), R = 56;
    this.base = base;
    let mv = null, lk = null;
    const home = () => { base.style.left = ''; base.style.top = ''; knob.style.transform = ''; base.classList.remove('on', 'run'); P.joy.x = 0; P.joy.y = 0; };
    const zm = $('#t-move');
    zm.addEventListener('pointerdown', (e) => {
      if (mv !== null) return; mv = e.pointerId; e.preventDefault(); try { zm.setPointerCapture(e.pointerId); } catch (_) { /* */ }
      const r = zm.getBoundingClientRect(); this.c0 = { x: e.clientX, y: e.clientY };
      base.style.left = (e.clientX - r.left) + 'px'; base.style.top = (e.clientY - r.top) + 'px'; base.classList.add('on');
    });
    const moveJ = (e) => {
      if (e.pointerId !== mv) return; e.preventDefault();
      let dx = e.clientX - this.c0.x, dy = e.clientY - this.c0.y; const d = Math.hypot(dx, dy);
      if (d > R) { dx *= R / d; dy *= R / d; }
      knob.style.transform = `translate(${dx}px, ${dy}px)`;
      const dead = 0.12, m = Math.min(1, d / R), k = m < dead ? 0 : (m - dead) / (1 - dead);
      P.joy.x = d ? dx / Math.min(d, R) * k : 0; P.joy.y = d ? dy / Math.min(d, R) * k : 0;
      P.joyRun = d > R * 1.15; base.classList.toggle('run', P.joyRun || P.runTouch);
    };
    const endJ = (e) => { if (e.pointerId !== mv) return; mv = null; P.joyRun = false; home(); };
    zm.addEventListener('pointermove', moveJ); zm.addEventListener('pointerup', endJ); zm.addEventListener('pointercancel', endJ);
    const zl = $('#t-look');
    zl.addEventListener('pointerdown', (e) => { if (lk !== null) return; lk = e.pointerId; e.preventDefault(); try { zl.setPointerCapture(e.pointerId); } catch (_) { /* */ } this.l0 = { x: e.clientX, y: e.clientY, t: performance.now(), moved: 0 }; });
    zl.addEventListener('pointermove', (e) => {
      if (e.pointerId !== lk) return; e.preventDefault();
      const dx = e.clientX - this.l0.x, dy = e.clientY - this.l0.y; this.l0.x = e.clientX; this.l0.y = e.clientY; this.l0.moved += Math.abs(dx) + Math.abs(dy);
      P.look(dx, dy);
    });
    const endL = (e) => {
      if (e.pointerId !== lk) return; lk = null;
      // une touche brève sans glisser sur une note ouverte la referme
      if (this.l0.moved < 8 && performance.now() - this.l0.t < 300 && this.act.noteOpen()) this.act.closeNote();
    };
    zl.addEventListener('pointerup', endL); zl.addEventListener('pointercancel', endL);
    // boutons : réagir au toucher (pointerdown) sans attendre le clic
    const btn = (id, down, up) => {
      const b = $(id);
      b.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); try { b.setPointerCapture(e.pointerId); } catch (_) { /* */ } down(b); });
      if (up) { b.addEventListener('pointerup', () => up(b)); b.addEventListener('pointercancel', () => up(b)); b.addEventListener('lostpointercapture', () => up(b)); }
      b.addEventListener('click', (e) => { if (e.detail === 0) { down(b); up && up(b); } }); // clavier / lecteur d'écran
      b.addEventListener('contextmenu', (e) => e.preventDefault());
    };
    btn('#t-use', () => act.use());
    btn('#t-torch', () => act.torch());
    btn('#t-candle', () => act.candle());
    btn('#t-nb', () => act.notebook());
    btn('#t-pause', () => act.pause());
    btn('#t-breath', (b) => { P.touchHold = true; b.classList.add('on'); }, (b) => { P.touchHold = false; b.classList.remove('on'); });
    btn('#t-run', (b) => { P.runTouch = !P.runTouch; b.setAttribute('aria-pressed', String(P.runTouch)); });
    this.reset = () => { mv = lk = null; home(); P.touchHold = false; $('#t-breath').classList.remove('on'); };
  }
  setOn(on) { this.on = on; document.body.classList.toggle('touch', on); if (!on) this.root.hidden = true; }
  /* état contextuel, appelé quelques fois par seconde */
  tick() {
    const g = this.game, I = g.inv, show = this.on && g.state === 'play';
    if (this.root.hidden === show) { this.root.hidden = !show; if (!show) this.reset(); }
    if (!show) return;
    this.root.classList.toggle('panel-open', !!g.panel);
    this.root.classList.toggle('hiding', !!g.hidden);
    this.root.classList.toggle('paper-open', this.act.noteOpen() || this.act.nbOpen());
    const cls = (id, c, v) => $(id).classList.toggle(c, !!v);
    cls('#t-use', 'hot', $('#prompt').classList.contains('on') || this.act.noteOpen());
    cls('#t-torch', 'off', !I.torch); cls('#t-torch', 'on', I.torch && I.torchOn);
    cls('#t-candle', 'off', !I.matches);
    cls('#t-nb', 'on', this.act.nbOpen());
    if (g.player.runTouch && g.player.stamina < 0.06) { g.player.runTouch = false; $('#t-run').setAttribute('aria-pressed', 'false'); }
  }
}
/* curseurs au doigt : on suit le doigt sur toute la piste (le pouce natif est minuscule sur téléphone) */
export function rangesByFinger() {
  for (const r of document.querySelectorAll('input[type=range]')) {
    let id = null;
    const set = (e) => {
      const b = r.getBoundingClientRect(), min = +r.min, max = +r.max, st = +r.step || 0.01;
      const k = Math.min(1, Math.max(0, (e.clientX - b.left - 10) / Math.max(1, b.width - 20)));
      const v = Math.round((min + k * (max - min)) / st) * st;
      if (Math.abs(v - +r.value) > 1e-9) { r.value = v.toFixed(4); r.dispatchEvent(new Event('input', { bubbles: true })); }
    };
    r.addEventListener('pointerdown', (e) => { if (e.pointerType !== 'touch') return; id = e.pointerId; e.preventDefault(); try { r.setPointerCapture(id); } catch (_) { /* */ } r.focus({ preventScroll: true }); set(e); });
    r.addEventListener('pointermove', (e) => { if (e.pointerId === id) { e.preventDefault(); set(e); } });
    const end = (e) => { if (e.pointerId === id) { id = null; r.dispatchEvent(new Event('change', { bubbles: true })); } };
    r.addEventListener('pointerup', end); r.addEventListener('pointercancel', end);
  }
}
