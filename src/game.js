import * as THREE from 'three';
import { House, LV, OPENINGS } from './house.js';
import { Lighting, initSlots, makeSky, setExtraMask, setMask, makeBeams, decayU } from './lighting.js';
import { setAniso } from './textures.js';
import { Sound } from './audio.js';
import { Music } from './music.js';
import { Entity } from './entities.js';
import { Gore } from './gore.js';
import { Post } from './post.js';
import { Player } from './player.js';
import { Items, NOTES } from './items.js';
import { Shadows } from './shadows.js';
import { Scare, Feet } from './scare.js';
import { toneParams } from './tone.js';
import { clamp, lerp, smooth, rand, pick, Sched, params } from './util.js';

export const TIMELINE = { dayEnd: 70, duskEnd: 150, end: 630 };
const QUAL = { low: { slots: 4, pr: 0.6 }, medium: { slots: 6, pr: 0.85 }, high: { slots: 8, pr: 1.25 }, auto: { slots: 6, pr: 0.85 } };
/* qualité « auto » : paliers descendus si l'image rame, remontés si elle est confortable (définition, halo lumineux, rais de lumière) */
export const AUTO_LEVELS = [{ pr: 1.0, bloom: true, beams: true }, { pr: 0.85, bloom: true, beams: true }, { pr: 0.72, bloom: false, beams: true }, { pr: 0.62, bloom: false, beams: false }, { pr: 0.5, bloom: false, beams: false }];
/* difficultés : temps de survie dans le noir, entités, usure des ampoules, piles, cachettes, disjoncteur */
export const DIFF = {
  leger: { name: 'Rêve léger', dark: 1.5, ents: [1, 2, 2], burn: 0.7, drain: 1 / 150, hide: 28, breakerT: 11, fuseP: 0.3, lucid: 0.6 },
  cauchemar: { name: 'Cauchemar', dark: 1, ents: [1, 2, 3], burn: 1, drain: 1 / 105, hide: 20, breakerT: 8.5, fuseP: 0.45, lucid: 1 },
  terreur: { name: 'Terreur nocturne', dark: 0.75, ents: [2, 3, 4], burn: 1.3, drain: 1 / 75, hide: 14, breakerT: 6.5, fuseP: 0.6, lucid: 1.4 },
};

/* horloge du jeu : 18 h 30 -> 21 h (crépuscule), puis 21 h -> 6 h ; figée à 6 h 00 après l'aube */
export function clockOf(t) {
  const { duskEnd, end } = TIMELINE; t = Math.min(t, end);
  const h = t < duskEnd ? 18.5 + (t / duskEnd) * 2.5 : 21 + ((t - duskEnd) / (end - duskEnd)) * 9;
  return h % 24;
}
export function fmtHour(h) { const H = Math.floor(h + 1e-6), m = Math.floor((h - H) * 60 + 1e-6); return `${H} h ${String(m).padStart(2, '0')}`; }
const ZONE = { sdb: 'tile', sdbH: 'tile', cuisine: 'tile', buanderie: 'tile', entree: 'room', cave: 'cave', chambre: 'felt', enfant: 'felt', salon: 'felt' };
const BREAKER_LABELS = ['Rez', 'Étage', 'Cave', 'Général'];

export class Game {
  constructor(canvas, settings, hooks) {
    this.settings = settings; this.hooks = hooks;
    const q = QUAL[settings.quality] || QUAL.medium;
    initSlots(q.slots);
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    r.shadowMap.enabled = true; r.shadowMap.type = settings.quality === 'low' ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap; r.shadowMap.autoUpdate = false;
    r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.0;
    setAniso(Math.min(settings.quality === 'low' ? 2 : 8, r.capabilities.getMaxAnisotropy()));
    this.dpr = Math.min(window.devicePixelRatio || 1, settings.mobile ? 1.25 : 1.5); this.pr = this.dpr * q.pr; this.beamsOn = settings.quality !== 'low'; this.autoLevel = 1;
    const scene = this.scene = new THREE.Scene();
    scene.fog = new THREE.Fog(0x000000, 35, 170);
    this.camera = new THREE.PerspectiveCamera(72, 16 / 9, 0.05, 400);
    scene.add(this.camera);
    this.sky = makeSky(); scene.add(this.sky);
    this.light = new Lighting(scene, settings.quality);
    this.house = new House(scene, settings.quality);
    this.gore = new Gore(scene, this.house); this.gore.build();
    this.beams = makeBeams(OPENINGS, LV); scene.add(this.beams);
    this.audio = new Sound();
    this.music = new Music(this.audio);
    this.player = new Player(this.camera, canvas, this.house);
    this.player.onGasp = () => this.onGasp();
    this.entities = Array.from({ length: 5 }, () => new Entity(scene));
    this.post = new Post(r, scene, this.camera, settings.quality);
    this.frustum = new THREE.Frustum(); this._m = new THREE.Matrix4();
    this.rooms = this.house.rooms; this.byId = Object.fromEntries(this.rooms.map((x) => [x.id, x]));
    this.noteById = Object.fromEntries(NOTES.map((n) => [n.id, n]));
    this.sched = new Sched();
    // l'ordre compte : lampes des pièces, puis télé (n), puis bougies (n+1, n+2)
    this.tvLight = new THREE.PointLight(0x9fb8ff, 0, 5, 2); this.tvLight.position.set(7.5, 0.95, 1.2); scene.add(this.tvLight);
    setExtraMask(this.byId.salon.min, this.byId.salon.max);
    this.items = new Items(scene, this.house); this.items.attachTorch(this.camera);
    this.shadows = new Shadows(scene, this.house);
    this.scare = new Scare(scene); this.feet = new Feet(scene);
    this.audio.occl = (p) => this.occlusion(p);
    this.buildHallucinations();
    this.state = 'title'; this.t = 25; this.speed = 1; this.diff = settings.diff || 'cauchemar';
    this.resize(); window.addEventListener('resize', () => this.resize());
    // rotation / plein écran / barre d'adresse : les dimensions arrivent parfois en retard sur mobile
    const later = () => { this.resize(); setTimeout(() => this.resize(), 250); setTimeout(() => this.resize(), 700); };
    window.addEventListener('orientationchange', later); document.addEventListener('fullscreenchange', later); document.addEventListener('webkitfullscreenchange', later);
    if (window.visualViewport) window.visualViewport.addEventListener('resize', later);
    if (window.ResizeObserver) new ResizeObserver(() => this.resize()).observe(this.renderer.domElement);
    this.applySettings();
    this.resetWorld();
    this.titleCam(0);
    this.warmup();
    // culling par pièce (calques) : les caméras secondaires voient tout
    this.light.sun.shadow.camera.layers.enableAll(); this.tvCam.layers.enableAll();
    // le miroir n'est dessiné que si sa pièce l'est ; son reflet ne voit que sa pièce et les pièces voisines (2 portes)
    const mir = this.house.mirror;
    if (mir && mir.getReflectionCamera) {
      const H = this.house, mr = H.roomAt(mir.position.clone().setX(mir.position.x - 0.3)), rc = mir.getReflectionCamera(this.camera);
      this.mirRoom = mr;
      if (mr) {
        mir.layers.set(mr.layer); const seen = new Set([mr]); let front = [mr];
        for (let d = 0; d < 2; d++) { const nx = []; for (const r of front) for (const pt of H.portals) { const o = pt.a === r ? pt.b : pt.b === r ? pt.a : null; if (o && !seen.has(o)) { seen.add(o); nx.push(o); } } front = nx; }
        let m = 1; for (const r of seen) m |= 1 << r.layer; rc.layers.mask = m;
      } else rc.layers.enableAll();
    }
    this.cullOn = params.get('cull') !== '0'; this.visRooms = null; this._cs = new THREE.Sphere(new THREE.Vector3(), 1.45); this._cf = new THREE.Frustum(); this._cm = new THREE.Matrix4();
  }
  /* pièces visibles : la pièce de la caméra, puis de portail en portail tant que le portail est dans le champ (3 sauts) */
  cullRooms() {
    const H = this.house, cam = this.camera, L = cam.layers;
    if (!this.cullOn || this.renderer.shadowMap.needsUpdate) { L.enableAll(); this.visRooms = null; return; }
    cam.updateMatrixWorld(); this._cm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); this._cf.setFromProjectionMatrix(this._cm);
    const cr = H.roomStrict(cam.position) || this.curRoom; // stricte en hauteur : sous un lit de l'étage, on est à l'étage
    if (!cr) { L.enableAll(); this.visRooms = null; return; }
    const vis = new Set([cr]), q = [[cr, 0]], sph = this._cs;
    const expand = (start, depth, test) => {
      const qq = [[start, 0]];
      while (qq.length) {
        const [r, d] = qq.shift(); if (d >= depth) continue;
        for (const pt of H.portals) {
          const o = pt.a === r ? pt.b : pt.b === r ? pt.a : null; if (!o || vis.has(o)) continue;
          // ouverture réelle (boîte du passage) : une arche de 4 m ou une trémie d'escalier ne se résument pas à un point
          let ok = !test;
          if (!ok && pt.box) ok = pt.box.distanceToPoint(cam.position) < 1.2 || this._cf.intersectsBox(pt.box);
          else if (!ok) { sph.center.copy(pt.pos); sph.center.y += 1.0; ok = pt.pos.distanceTo(cam.position) < 1.8 || this._cf.intersectsSphere(sph); }
          if (ok) { vis.add(o); qq.push([o, d + 1]); }
        }
      }
    };
    expand(cr, 3, true);
    // le miroir et la télé montrent ce qu'il y a derrière soi
    if (this.tvMode) expand(cr, 1, false);
    let mask = 1; for (const r of vis) mask |= 1 << r.layer;
    L.mask = mask; this.visRooms = vis;
  }
  /* précompile tous les shaders (entités, assaut, pieds, sang...) pendant l'écran titre :
     aucun gel la première fois qu'une chose apparaît, et surtout pas au moment de l'attaque */
  warmup() {
    const hidden = [];
    this.scene.traverse((o) => { if (!o.visible) { hidden.push(o); o.visible = true; } });
    // compile() collecte les matériaux tout de suite (synchrone) ; la version asynchrone attend ensuite les programmes
    try { if (this.renderer.compileAsync) this.renderer.compileAsync(this.scene, this.camera).then(() => { this.warmed = true; }, () => {}); else this.renderer.compile(this.scene, this.camera); } catch (e) { /* tant pis : compilation à la volée */ }
    for (const o of hidden) o.visible = false;
  }
  setAutoLevel(i) {
    i = Math.max(0, Math.min(AUTO_LEVELS.length - 1, i)); const L = AUTO_LEVELS[i]; this.autoLevel = i;
    this.pr = this.dpr * L.pr; this.beamsOn = L.beams; if (this.post.bloom) this.post.bloom.enabled = L.bloom;
    this.resize();
  }
  get D() { return DIFF[this.diff] || DIFF.cauchemar; }
  resize() {
    // taille RÉELLE du canevas à l'écran (plein écran Android avec encoche : innerWidth peut être en retard ou exclure la zone de l'encoche)
    const cv = this.renderer.domElement, de = document.documentElement;
    const w = Math.max(1, Math.round(cv.clientWidth || de.clientWidth || window.innerWidth)), h = Math.max(1, Math.round(cv.clientHeight || de.clientHeight || window.innerHeight));
    if (w === this._rw && h === this._rh && this.pr === this._rpr) return; this._rw = w; this._rh = h; this._rpr = this.pr;
    this.renderer.setPixelRatio(this.pr); this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
    this.post.setSize(w, h, this.pr);
  }
  applySettings() {
    const s = this.settings;
    this.player.sens = s.sens; this.audio.setVolume(s.volume);
    this.audio.setLevels({ music: s.music ?? 0.8, sfx: s.sfx ?? 1, voice: s.voice ?? 1 });
    this.light.brightness = s.bright; const tp = toneParams(s.bright); this.post.u.uBright.value = tp.expo; this.post.u.uGamma.value = tp.gamma; this.post.u.uFloor.value = tp.floor;
    this.renderer.toneMappingExposure = 0.9 + s.bright * 0.2;
  }
  /* occlusion : un son derrière un mur est étouffé (passe-bas) */
  occlusion(p) {
    const me = this.curRoom; if (!me || !p) return 20000;
    const r = this.house.roomAt(p);
    if (!r || r === me) return 20000;
    if (me.neighbors.includes(r)) { // porte ouverte ou fermée ?
      return 2600;
    }
    return r.lvl === me.lvl ? 900 : 520;
  }
  buildHallucinations() {
    // faux interrupteur : une plaque en trop
    const plate = this.house.interact.find((x) => x.type === 'switch').obj;
    this.fakePlate = plate.clone(); this.fakePlate.visible = false; this.scene.add(this.fakePlate);
    // le reflet : quelqu'un derrière soi, seulement dans le miroir ; et « soi » vu de dos par la télé
    const mk = (kind, op) => { const e = new Entity(this.scene); e.spawn(new THREE.Vector3(0, -50, 0), null, 'lurk', kind); e.alive = false; e.mesh.visible = false; e.op = op; e.mat.uniforms.uOp.value = op; e.mat.uniforms.uBlur.value = 0.08; e.mat.uniforms.uDist.value = 0.2; return e; };
    this.mirrorGhost = mk('mere', 0.95);
    const m = this.house.mirror;
    if (m) {
      const orig = m.onBeforeRender, g = this.mirrorGhost.mesh;
      m.onBeforeRender = (...a) => { g.visible = !!this.mirrorOn; orig.apply(m, a); g.visible = false; };
    }
    // télé qui filme le joueur de dos
    this.tvRT = new THREE.WebGLRenderTarget(256, 192);
    this.tvCam = new THREE.PerspectiveCamera(60, 4 / 3, 0.05, 40);
    this.tvBody = mk('rodeuse', 0.9); this.tvGhost = mk('rodeuse', 0.95);
    const tv = this.house.spots.tv;
    this.tvFeedMat = new THREE.ShaderMaterial({ uniforms: { t: { value: this.tvRT.texture }, uT: { value: 0 }, uOn: { value: 0 } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
      fragmentShader: 'uniform sampler2D t; uniform float uT, uOn; varying vec2 vUv; float h(vec2 p){ return fract(sin(dot(p,vec2(12.9,78.2)))*43758.5); } void main(){ vec2 uv = vUv; uv.x += (h(vec2(floor(uv.y*120.0), floor(uT*20.0)))-0.5)*0.01; float l = dot(texture2D(t, uv).rgb, vec3(0.3,0.59,0.11)); l = pow(clamp(l*2.6,0.0,1.0), 0.8); l *= 0.75 + 0.25*sin(uv.y*380.0); l += (h(uv*vec2(300.0,200.0)+uT)-0.5)*0.25; float roll = smoothstep(0.0,0.03,abs(fract(uv.y - uT*0.15)-0.5)); l *= 0.85+0.15*roll; gl_FragColor = vec4(vec3(l)*vec3(0.85,0.92,1.0)*uOn, 1.0); }' });
    this.tvFeed = new THREE.Mesh(tv.geometry, this.tvFeedMat); this.tvFeed.position.copy(tv.position).z += 0.002; this.tvFeed.visible = false; this.scene.add(this.tvFeed);
  }
  resetWorld() {
    this.sched.clear(); this.deathLight = 0; this.post && (this.post.u.uDof.value = 0); this.scare && this.scare.stop(); this.feet && this.feet.stop();
    this.t = 0; this.exposure = 0; this.tension = 0; this.power = true; this.fear = 0; this.spike = 0; this.flash = 0; this.blood = 0; this.black = 0;
    this.phase = { name: 'calm', time: 20 }; this.evTimer = 6; this.spawnTimer = 5; this.lastBreaker = -999; this.charging = null; this.pre = null; this.deathT = 0; this.dawnT = 0;
    this.stats = { switches: 0, breaker: 0, dark: 0, notes: 0, hides: 0 };
    this.hb = 0; this.breathT = 6; this.lastHour = Math.floor(clockOf(0)); this.prevRoom = null; this.curRoom = null;
    this.tvOn = false; this.musicDone = [false, false]; this.hintsDone = {}; this.chT = 0; this.radioCut = false;
    this.inv = { torch: false, battery: 0.3, torchOn: false, piles: 0, bougies: 0, matches: 0, fusibles: 0, cle: false };
    this.read = new Set(); this.visited = new Set(); this.marks = [];
    this.lucid = 1; this.fuseBlown = false; this.hidden = null; this.panel = null; this.match = null;
    this.uniq = {}; this.fake = null; this.mirrorOn = false; this.tvMode = null; this.repeatDone = false; this.ending = null; this.skyT = 0; this.torchPow = 0; this.fovK = 0; this.phoneRing = null; this.knocking = null;
    this.hourNow = clockOf(0);
    for (const r of this.rooms) { r.on = false; r.alive = true; r.burnTimer = 0; r.flickT = 0; r.lightLevel = 0; r.wasOn = false; r.burning = false; r.fakeLit = 0; }
    for (const e of this.entities) { e.alive = false; e.mesh.visible = false; }
    for (const d of this.house.doors) { d.ang = d.target = d.open; d.anim = null; d.pivot.rotation.y = d.base + d.ang; }
    for (const h of this.house.hides) h.used = 0;
    this.gore.reset();
    this.house.neighborWin.visible = true;
    this.house.breaker.led.material.color.setHex(0x30ff60); this.house.breaker.lever.rotation.z = 0;
    this.player.reset(9.0, 4.6, 0.61); this.player.airTime = 7;
    this.audio.radioOn = true; this.audio.silence(false); this.audio.muffle(0);
    this.post.u.uBlack.value = 0; this.post.u.uBlood.value = 0; this.post.u.uTunnel.value = 0; this.post.u.uLucid.value = 0; this.post.u.uWarm.value = 0;
    this.player.tilt = 0; this.player.roll = 0;
    this.items.setup(this.diff);
    this.inv.torchOn = false; this.items.torch.intensity = 0;
    this.shadows.clear(); this.fakePlate.visible = false; this.tvFeed.visible = false; this.house.spots.tv.visible = true;
    const doll = this.house.props.find((p) => p.kind === 'doll'); if (doll) { const s = doll.spots[0]; doll.g.position.set(s[0], s[1], s[2]); doll.g.rotation.y = s[3]; doll.at = 0; doll.t = 0; }
    const horse = this.house.props.find((p) => p.kind === 'horse'); if (horse) { horse.g.rotation.z = 0; horse.rock = 0; }
    if (this.house.phone) this.house.phone.hand.position.set(0, 0.11, -0.05);
    this.house.nightlight.mat.emissiveIntensity = 0;
    decayU.value = 0;
    this.camera.fov = 72; this.camera.updateProjectionMatrix();
  }
  start() {
    this.audio.init(); this.audio.resume(); this.music.init();
    if (!this.audio.radioBus && this.audio.ready) this.audio.setRadioPos(this.house.spots.radio);
    this.diff = this.settings.diff || 'cauchemar';
    this.resetWorld();
    this.state = 'play'; this.player.enabled = true;
    this.music.setMode('day');
    this.fadeIn = 1.4; // fondu depuis le noir sur le salon doré, le premier message arrive tout de suite
    this.hooks.hint('Le soir tombe. Garde les lumières allumées.', 7);
    this.sched.after(9, () => this.hooks.hint('Tab : ton carnet. Tout ce que tu sais y est noté.', 5));
  }
  get night() { return smooth(TIMELINE.dayEnd + 10, TIMELINE.duskEnd, this.t); }
  get L() { return clamp((this.t - TIMELINE.duskEnd) / (TIMELINE.end - TIMELINE.duskEnd)); }
  litAt(p) {
    const r = this.house.roomAt(p); const day = 1 - this.night;
    return Math.max(day, r ? r.lightLevel : 0, this.items.candleLight(p) * 0.6);
  }
  mark(sym, p, col) { const lvl = p.y < -1 ? 'C' : p.y > 1.6 ? 'U' : 'G'; if (!this.marks.some((m) => m.sym === sym && Math.hypot(m.x - p.x, m.z - p.z) < 1)) this.marks.push({ sym, x: p.x, z: p.z, lvl, col }); }

  /* ---------- lumières ---------- */
  toggle(room, by = 'player') {
    room.on = !room.on;
    this.audio.click(room.toggle.getWorldPosition(new THREE.Vector3()));
    if (by === 'player') { this.stats.switches++; if (room.on && this.power && room.alive && !this.settings.flash) room.flickT = rand(0.12, 0.35); }
  }
  burn(room) { room.flickT = 1.6; room.burning = true; }
  tripBreaker() {
    if (!this.power) return;
    this.power = false; this.lastBreaker = this.t;
    this.fuseBlown = Math.random() < this.D.fuseP * (0.6 + this.L * 0.8);
    this.tripped = Math.floor(rand(0, 3));
    this.audio.clunk(this.house.breaker.pos); this.audio.sparks(this.house.breaker.pos);
    this.house.breaker.led.material.color.setHex(0xff2010); this.house.breaker.lever.rotation.z = 0.8;
    this.spike = 0.6; this.player.shake = 0.6;
    this.hooks.hint('Le courant a sauté.', 3.5);
    this.mark('⚡', this.house.breaker.pos, 'rgba(140,20,15,0.9)');
  }
  resetBreaker() {
    if (this.power) return;
    this.power = true; this.stats.breaker++; this.panel = null; this.hooks.panel(null);
    this.audio.clunk(this.house.breaker.pos);
    this.house.breaker.led.material.color.setHex(0x30ff60); this.house.breaker.lever.rotation.z = 0;
    for (const r of this.rooms) if (r.on && !this.settings.flash) r.flickT = rand(0.2, 0.6);
  }
  updateLights(dt) {
    const L = this.L, rf = this.settings.flash;
    for (const r of this.rooms) {
      if (!r.alive) { r.burnTimer -= dt; if (r.burnTimer <= 0) { r.alive = true; r.flickT = 1.2; } }
      let target = r.on && r.alive && this.power ? 1 : 0;
      let flick = 0, sing = 0;
      if (r.burning) sing = clamp(1 - r.flickT / 1.6) + 0.3;
      if (r.flickT > 0) {
        r.flickT -= dt;
        flick = 1;
        if (rf) target *= 0.55 + 0.35 * Math.sin(this.t * 9 + r.bulbPos.x);
        else { const n = Math.random(); target *= n < 0.35 ? 0.04 : n < 0.55 ? 0.45 : 1; }
        if (r.flickT <= 0 && r.burning) {
          r.burning = false; r.alive = false; r.burnTimer = rand(32, 55); target = 0;
          this.audio.pop(r.bulbPos); this.spike = Math.max(this.spike, 0.5);
          if (this.curRoom === r) this.hooks.hint("L'ampoule a grillé.", 3);
        }
      }
      // hallucination : une pièce semble allumée vue du seuil
      if (r.fakeLit > 0) { target = Math.max(target, r.fakeLit * 0.85); }
      const k = target > r.lightLevel ? (rf ? 12 : 40) : (rf ? 10 : 30);
      r.lightLevel = lerp(r.lightLevel, target, 1 - Math.exp(-dt * k));
      if (r.lightLevel < 0.002) r.lightLevel = 0;
      const dim = lerp(1, 0.72, L);
      r.color.setRGB(1.0, lerp(0.74, 0.6, L), lerp(0.48, 0.32, L));
      if (r.fakeLit > 0) r.color.setRGB(1.0, 0.8, 0.55);
      r.intensityNow = dim;
      const lv = (this.deathLight > 0 && r === this.curRoom ? Math.max(r.lightLevel, this.deathLight) : r.lightLevel) * dim;
      r.bulbMat.emissiveIntensity = lv * 3.2;
      if (r.shadeMat) r.shadeMat.emissiveIntensity = lv * (r.def.lamp === 'pendant' ? 0.5 : 1.4);
      if (r.cone) { r.cone.material.uniforms.uI.value = lv; r.cone.material.uniforms.uT.value = this.t; r.cone.visible = lv > 0.01 && this.beamsOn; }
      r.toggle.rotation.x = r.on ? -0.35 : 0.35;
      this.audio.ready && this.audio.hum(r, lv, flick, sing);
      r.effLevel = lv;
    }
    for (const r of this.rooms) { r._ll = r.lightLevel; r.lightLevel = r.effLevel; }
    this.light.assign(this.rooms, this.player.pos);
    for (const r of this.rooms) r.lightLevel = r._ll;
    for (const r of this.rooms) if (r.fakeLit > 0) r.lightLevel = 0; // la lumière fausse n'éclaire pas vraiment
    // prémonition : la lumière est aspirée vers l'entité
    if (this.pre) {
      const k = clamp(this.pre.t / 0.45), ep = this.pre.e.pos.clone(); ep.y += 1.4;
      for (const p of this.light.points) { if (p.intensity <= 0) continue; p.position.lerp(ep, k * 0.55); p.intensity *= (1 - k * 0.7) * (0.6 + Math.random() * 0.4); }
    }
  }

  /* ---------- interaction ---------- */
  focus() {
    if (this.hidden) { this.focused = { type: 'unhide' }; return 'Sortir de la cachette'; }
    const cam = this.camera, f = cam.getWorldDirection(new THREE.Vector3());
    let best = null, bd = 0.955;
    for (const it of this.house.interact) {
      const v = it.pos.clone().sub(cam.position); const d = v.length();
      if (d > (it.type === 'item' ? 1.9 : 2.1)) continue;
      if (Math.abs(it.pos.y - cam.position.y) > 1.7) continue;
      const dot = f.dot(v.normalize());
      if (it.type === 'switch') { const nrm = new THREE.Vector3(0, 0, 1).applyQuaternion(it.obj.quaternion); if (nrm.dot(cam.position.clone().sub(it.pos)) < 0) continue; }
      if (it.type === 'tv' && !this.tvOn && !this.tvMode) continue;
      if (it.type === 'candle' && (it.candle.lit > 0.2 || it.candle.life < 4)) continue;
      if (it.type === 'fakeswitch' && !this.fakePlate.visible) continue;
      const need = it.type === 'item' ? 0.93 : bd;
      if (dot > Math.max(need, bd - (it.type === 'item' ? 0.03 : 0))) { bd = dot; best = it; }
    }
    this.focused = best;
    if (!best) return null;
    const r = best.room;
    switch (best.type) {
      case 'switch': case 'fakeswitch': return best.type === 'fakeswitch' ? (r.on ? 'Éteindre' : 'Allumer') : !this.power && !r.on ? 'Allumer (plus de courant)' : !r.alive && r.on ? "Éteindre (l'ampoule a grillé)" : r.on ? 'Éteindre' : 'Allumer';
      case 'breaker': return this.power ? 'Le disjoncteur' : 'Ouvrir le tableau électrique';
      case 'front': return this.inv.cle ? 'Déverrouiller la porte et partir' : 'Porte d\'entrée';
      case 'radio': return this.audio.radioOn ? 'Éteindre la radio' : 'Allumer la radio';
      case 'tv': return 'Éteindre la télévision';
      case 'phone': return this.phoneRing ? 'Décrocher' : 'Le téléphone';
      case 'veilleuse': return 'La veilleuse de Lucie';
      case 'hide': return 'Se cacher ' + (best.hide.id === 'armoire' ? 'dans ' : '') + best.hide.name;
      case 'item': return this.items.label(best.item);
      case 'candle': return this.inv.matches ? 'Rallumer la bougie' : 'Bougie éteinte (pas d\'allumettes)';
    }
    return null;
  }
  use() {
    const it = this.focused; if (!it || this.state !== 'play') return;
    if (this.panel) return;
    if (it.type === 'unhide') return this.unhide();
    if (it.type === 'switch') {
      this.toggle(it.room);
      if (!this.power && it.room.on) this.hooks.hint(this.inv.fusibles || !this.fuseBlown ? 'Plus de courant. Le tableau électrique est à la cave.' : 'Plus de courant. Le tableau est à la cave.', 3.5);
    } else if (it.type === 'fakeswitch') {
      this.audio.click(it.pos); this.fakePlate.visible = false; this.house.interact = this.house.interact.filter((x) => x !== it);
      this.sched.after(0.4, () => this.audio.laugh(it.pos, 0.28)); this.lucid -= 0.08; this.spike = 0.35;
      this.hooks.hint('Il n\'y avait qu\'un seul interrupteur.', 3);
    } else if (it.type === 'breaker') { if (!this.power) this.openPanel(); else this.audio.click(it.pos); }
    else if (it.type === 'front') {
      if (this.inv.cle) this.endFlee();
      else { this.audio.knock(it.pos, 1); this.hooks.hint(this.read.has('n4') ? 'Fermée. Hélène a caché la clé.' : 'Fermée. La clé n\'est plus sur la porte.', 3); }
    }
    else if (it.type === 'radio') { this.audio.radioOn = !this.audio.radioOn; this.audio.click(it.pos); }
    else if (it.type === 'tv') { this.tvOn = false; this.tvMode = null; this.tvFeed.visible = false; this.audio.click(it.pos); }
    else if (it.type === 'phone') this.answerPhone();
    else if (it.type === 'veilleuse') this.useNightlight();
    else if (it.type === 'hide') this.hide(it.hide);
    else if (it.type === 'item') this.pickup(it.item);
    else if (it.type === 'candle') { if (this.inv.matches > 0) { this.inv.matches--; this.audio.match(); it.candle.lit = 1; it.candle.gust = 0; } }
  }
  pickup(it) {
    const I = this.inv;
    this.items.take(it);
    if (it.type === 'note') {
      this.read.add(it.note.id); this.stats.notes++; this.audio.paper();
      this.hooks.note(it.note.title, it.note.text(this.items.key));
      if (it.note.id === 'n4') this.mark('✕', new THREE.Vector3(...this.items.key.pos), 'rgba(140,20,15,0.9)');
      if (this.read.size === 7) this.sched.after(6, () => this.hooks.hint('Toutes les pages. Lucie attend sa veilleuse.', 5));
      return;
    }
    this.audio.pickup();
    if (it.type === 'torche') { I.torch = true; this.hooks.hint('Une lampe torche. F pour l\'allumer. Les piles sont faibles.', 5); }
    else if (it.type === 'pile') { if (I.torch && I.battery < 0.5) { I.battery = Math.min(1, I.battery + 0.7); this.hooks.hint('Piles changées.', 2.5); } else { I.piles++; this.hooks.hint('Des piles.', 2.5); } }
    else if (it.type === 'allumettes') { I.matches += 4; this.hooks.hint(`Allumettes (${I.matches}). G : craquer une allumette ou poser une bougie.`, 4); }
    else if (it.type === 'bougie') { I.bougies++; this.hooks.hint(`Une bougie. G pour la poser et l'allumer${I.matches ? '' : ' (il faut des allumettes)'}.`, 4); }
    else if (it.type === 'fusible') { I.fusibles++; this.hooks.hint('Un fusible en porcelaine.', 2.5); }
    else if (it.type === 'cle') { I.cle = true; this.audio.keys(this.player.pos.clone().setY(this.player.pos.y + 1)); this.hooks.hint('La clé de la porte d\'entrée.', 4); this.mark('⌂', new THREE.Vector3(2.5, 0, 0.3)); }
  }
  toggleTorch() {
    const I = this.inv; if (!I.torch || this.state !== 'play') return;
    if (!I.torchOn && I.battery <= 0.01) { if (I.piles) { I.piles--; I.battery = 1; this.audio.pickup(); this.hooks.hint('Piles changées.', 2); } else { this.audio.torch(false); this.hooks.hint('Les piles sont mortes.', 2); return; } }
    I.torchOn = !I.torchOn; this.audio.torch(I.torchOn);
  }
  useMatchOrCandle() {
    const I = this.inv; if (this.state !== 'play' || this.hidden) return;
    if (!I.matches) { this.hooks.hint(I.bougies ? 'Pas d\'allumettes.' : 'Rien pour faire du feu.', 2); return; }
    const p = this.player.pos;
    if (I.bougies) {
      const f = this.camera.getWorldDirection(new THREE.Vector3()).setY(0).normalize();
      let pos = p.clone().addScaledVector(f, 0.55);
      const [nx, nz] = this.player.collide(pos.x, pos.z); pos.x = nx; pos.z = nz; pos.y = this.house.floorAt(pos.x, pos.z, p.y + 0.3);
      I.bougies--; I.matches--; this.audio.match();
      const room = this.house.roomAt(pos.clone().setY(pos.y + 0.5)) || this.curRoom;
      this.items.placeCandle(pos, room);
      this.mark('i', pos, 'rgba(180,110,20,0.9)');
    } else {
      I.matches--; this.audio.match(); this.match = { life: 9 };
    }
  }
  /* ---------- tableau électrique : choisir le bon levier pendant que des pas descendent l'escalier ---------- */
  openPanel() {
    if (this.panel) return;
    const needFuse = this.fuseBlown;
    if (needFuse && !this.inv.fusibles) { this.audio.lever(this.house.breaker.pos, false); this.hooks.hint('Un fusible a fondu. Il en faut un neuf.', 4); this.mark('⚡', this.house.breaker.pos, 'rgba(140,20,15,0.9)'); return; }
    this.panel = { t: 0, max: this.D.breakerT, steps: 0, seq: [this.tripped, 3], at: 0, fuse: needFuse, lock: 0, labels: BREAKER_LABELS.map((l, i) => (Math.random() < 0.5 && i !== 3 ? l.replace(/[aeiouéè]/g, '·') : l)) };
    this.player.enabled = false;
    this.audio.duck(0.4, 0.4);
    this.hooks.panel(this.panelView());
    this.music.riser && this.sched.after(0.3, () => this.audio.stinger(0.3));
  }
  panelView() { const P = this.panel; if (!P) return null; return { fuse: P.fuse, labels: P.labels, tripped: this.tripped, at: P.at, time: clamp(1 - P.t / P.max), lock: P.lock > 0, msg: P.msg }; }
  panelPick(i) {
    const P = this.panel; if (!P || P.lock > 0) return;
    const bp = this.house.breaker.pos;
    if (P.fuse) { if (i === 'fuse') { P.fuse = false; this.inv.fusibles--; this.fuseBlown = false; this.audio.fuse(bp); P.msg = 'Fusible en place.'; } else { this.audio.sparks(bp); P.lock = 0.8; P.msg = 'Le fusible d\'abord.'; } this.hooks.panel(this.panelView()); return; }
    if (i === P.seq[P.at]) { this.audio.lever(bp, true); P.at++; P.msg = P.at === 1 ? 'Clac. Maintenant le général.' : ''; if (P.at >= P.seq.length) { this.closePanel(); this.resetBreaker(); return; } }
    else { this.audio.lever(bp, false); this.audio.sparks(bp); P.lock = 1.2; P.at = 0; P.msg = 'Étincelles. Rien.'; this.player.shake = 0.4; this.spike = 0.4; }
    this.hooks.panel(this.panelView());
  }
  closePanel() { this.panel = null; this.player.enabled = this.state === 'play'; this.hooks.panel(null); this.audio.duck(1, 0.5); }
  updatePanel(dt) {
    const P = this.panel; if (!P) return;
    P.t += dt; P.lock = Math.max(0, P.lock - dt);
    // pas qui descendent l'escalier de la cave, de plus en plus près : rythme irrégulier, une pause, puis plus vite
    P.stepT = (P.stepT ?? 0.6) - dt;
    if (P.stepT <= 0 && P.steps < 14) {
      P.steps++; const k = P.steps / 14;
      const pos = new THREE.Vector3(15.3, lerp(0.1, -2.6, k) + 0.1, lerp(10.6, 7.9, k)); // du haut (buanderie) vers le bas
      this.audio.stairStep(pos, k, k < 0.2 ? 2600 : false);
      if (P.steps === 2) this.hooks.hint('Quelqu\'un descend l\'escalier.', 2.5);
      const rest = P.max - P.t, left = 14 - P.steps;
      P.stepT = Math.max(0.28, Math.min(1.1, rest / (left + 1))) * rand(0.8, 1.2);
      if (P.steps === 7) { P.stepT += 0.9; this.sched.after(0.5, () => this.audio.voice('chut', pos.clone().setY(pos.y + 1.5), 0.45)); }
    }
    this.hooks.panel(this.panelView());
    if (P.t >= P.max) { this.closePanel(); this.hooks.hint('Trop tard.', 2); const e = this.entities.find((x) => !x.alive) || this.entities[0]; e.spawn(new THREE.Vector3(14.6, -2.7, 11.2), this.byId.cave, 'approach', 'rodeuse'); e.op = 0.9; if (!this.settings.invincible) this.startPre(e); }
  }
  /* ---------- cachettes ---------- */
  hide(h) {
    if (this.hidden) return;
    this.hidden = { h, t: 0, max: this.D.hide * (h.used ? 0.6 : 1), sc: 0 }; h.used++; this.stats.hides++;
    this.player.hidden = h; this.player.yaw = h.yaw; this.player.pitch = -0.05;
    this.audio.creak(h.pos, 0.6, 0.3, 120); this.audio.muffle(0.55);
    // contre-jour : la porte de la pièce, devant soi, laisse passer la lumière du couloir (ou de la lune)
    if (h.slit === 'h') {
      const room = this.house.roomAt(h.eye.clone().setY(h.eye.y + 0.6)) || this.curRoom, view = new THREE.Vector3(-Math.sin(h.yaw), 0, -Math.cos(h.yaw));
      let best = null, bs = -1e9;
      for (const pt of this.house.portals) {
        if (pt.a !== room && pt.b !== room) continue;
        const v = pt.pos.clone().setY(h.eye.y).sub(h.eye); const d = v.length(); const sc = v.normalize().dot(view) * 2 - d * 0.15;
        if (sc > bs && Math.abs(pt.pos.y - h.eye.y) < 1.6) { bs = sc; best = pt; }
      }
      if (best && room) {
        const other = best.a === room ? best.b : best.a, fy = room.floorY;
        const door = best.pos.clone().setY(fy), out = door.clone().sub(h.eye.clone().setY(fy)).setY(0).normalize();
        const toDoor = door.clone().sub(h.eye.clone().setY(fy)).setY(0).normalize(); const stand = h.eye.clone().setY(fy).addScaledVector(toDoor, 1.15); // entre le lit et la porte : découpés sur la lumière
        // la lumière de la porte s'étale sur le plancher juste derrière les pieds (vue d'en bas, c'est elle qui découpe la silhouette)
        const lp = stand.clone().addScaledVector(toDoor, 1.5); lp.x = clamp(lp.x, room.min.x + 0.2, room.max.x - 0.2); lp.z = clamp(lp.z, room.min.z + 0.2, room.max.z - 0.2); lp.y = fy + 0.35;
        this.hidden.back = { pos: lp, room, other };
        this.hidden.feetPath = [door.clone().addScaledVector(out, 0.3), stand, h.eye.clone().setY(fy)];
      }
    }
    this.hooks.hide(h.slit);
  }
  unhide(forced = false) {
    const H = this.hidden; if (!H) return;
    this.hidden = null; this.player.hidden = null;
    this.player.pos.copy(H.h.exit); this.player.pos.y = this.house.floorAt(H.h.exit.x, H.h.exit.z, H.h.exit.y + 0.3);
    this.audio.creak(H.h.pos, 0.5, 0.25, 140); this.audio.muffle(0);
    this.feet.stop();
    this.hooks.hide(null);
    if (!forced) this.exposure = Math.min(this.exposure, 0.5);
  }
  updateHidden(dt) {
    const H = this.hidden; if (!H) return;
    H.t += dt * (this.player.holding ? 0.5 : 1);
    this.exposure = Math.max(0, this.exposure - dt * 0.05);
    const k = H.t / H.max;
    H.sc -= dt;
    // des pieds nus entrent, s'arrêtent devant le lit, attendent, repartent
    if (H.feetPath) {
      if (k > 0.2 && !H.feetGo) { H.feetGo = 1; const [a, b, c] = H.feetPath; this.feet.start(a, b, c, H.back.pos); this.audio.creak(b, 0.5, 0.2, 90); }
      if (k > 0.62 && H.feetGo === 1) { H.feetGo = 2; this.feet.leave(); }
      if (this.feet.active) { this.feet.update(dt, this.camera, 14); this.feetStepT = (this.feetStepT || 0) - dt; if (this.feetStepT <= 0 && this.feet.phase !== 'stand') { this.feetStepT = 0.75; this.audio.step(this.feet.pos.clone().setY(this.feet.pos.y + 0.05), false, 'wood', 0.8); } }
    }
    if (k > 0.5 && H.sc <= 0) { H.sc = lerp(3, 1, k); const f = new THREE.Vector3(Math.sin(H.h.yaw), 0, Math.cos(H.h.yaw)).multiplyScalar(-1.2); this.audio.scratch(H.h.eye.clone().add(f), 3); if (k > 0.72 && !H.v) { H.v = 1; this.audio.voice('jetevois', H.h.eye.clone().add(f), 0.35, 1, 0.2); } this.spike = Math.max(this.spike, 0.2); }
    if (k > 0.8) this.player.shake = Math.max(this.player.shake, (k - 0.8) * 2);
    if (H.t >= H.max) { // on l'a trouvé
      this.unhide(true);
      if (!this.settings.invincible) { const f = this.camera.getWorldDirection(new THREE.Vector3()).setY(0).normalize(); const e = this.entities.find((x) => !x.alive) || this.entities[0]; e.spawn(this.player.pos.clone().addScaledVector(f, 2.5), this.curRoom, 'approach'); e.op = 1; this.startPre(e); }
    }
  }
  onGasp() { this.audio.gasp(); this.spike = 0.3; for (const e of this.entities) if (e.alive && e.state === 'lurk' && e.pos.distanceTo(this.player.pos) < 9) e.state = 'approach'; this.lucid -= 0.03; }
  /* ---------- fins ---------- */
  endFlee() {
    this.state = 'ending'; this.player.enabled = false; this.ending = { kind: 'fuite', t: 0 };
    const fr = this.house.interact.find((x) => x.type === 'front');
    this.audio.keys(fr.pos); this.sched.after(0.8, () => this.audio.clunk(fr.pos)); this.sched.after(1.4, () => { this.audio.creak(fr.pos, 2.5, 0.45, 90); this.audio.gust(0.4); });
    // derrière soi, la maison s'éteint pièce par pièce
    this.rooms.forEach((r, i) => this.sched.after(2.5 + i * 0.25, () => { if (r.on) { r.on = false; this.audio.click(r.bulbPos); } }));
    this.music.setMode('silence');
  }
  useNightlight() {
    const ok = this.read.size >= 7 && this.hourNow >= 3 && this.hourNow < 6;
    if (!ok) { this.audio.click(this.house.nightlight.pos); this.hooks.hint(this.read.size >= 7 ? 'Pas encore. Lucie a dit : quand il fait le plus noir.' : 'La veilleuse de Lucie. Une petite lune en porcelaine.', 3.5); return; }
    this.state = 'ending'; this.player.enabled = false; this.ending = { kind: 'secret', t: 0 };
    this.audio.click(this.house.nightlight.pos);
    this.music.setMode('dawn');
    for (const e of this.entities) if (e.alive) e.kill();
    this.sched.after(2.2, () => this.audio.voice('dors', this.house.nightlight.pos.clone().add(new THREE.Vector3(-1, 0.5, -1)), 0.5, 1, 0.3));
  }
  updateEnding(dt) {
    const E = this.ending; E.t += dt;
    if (E.kind === 'secret') {
      this.house.nightlight.mat.emissiveIntensity = Math.min(3, E.t * 1.2);
      this.post.u.uWarm.value = clamp(E.t / 6) * 0.6; this.black = clamp((E.t - 6) / 3);
      if (E.t > 9.5 && !E.done) { E.done = 1; this.state = 'over'; this.hooks.end('secret', this.endInfo()); }
    } else if (E.kind === 'fuite') {
      // la porte s'ouvre, on avance dans le froid
      // la porte s'ouvre sur le froid : lumière bleue, on avance, la maison s'éteint derrière
      const p = this.player; p.pos.z = lerp(p.pos.z, 0.55, dt * 0.8); p.pos.x = lerp(p.pos.x, 2.5, dt * 0.8); p.yaw = lerp(p.yaw, 0, dt * 2); p.pitch = lerp(p.pitch, 0.05, dt);
      p.cam.position.set(p.pos.x, p.pos.y + 1.62, p.pos.z); p.cam.rotation.set(p.pitch, p.yaw, 0, 'YXZ');
      if (E.t > 1.6) this.flash = Math.max(this.flash, clamp((E.t - 1.6) / 3) * 0.6);
      if (E.t > 5.5) { this.black = clamp((E.t - 5.5) / 3); }
      if (E.t > 9 && !E.done) { E.done = 1; this.state = 'over'; this.hooks.end('fuite', this.endInfo()); }
    }
  }
  endInfo() { return { stats: this.stats, dark: fmtDur(this.stats.dark), hour: fmtHour(clockOf(this.t)), notes: this.read.size, diff: this.D.name }; }

  /* ---------- metteur en scène ---------- */
  darkNeighbors(room, depth = 1) {
    if (!room) return [];
    const set = new Set([room]); let front = [room];
    for (let d = 0; d < depth; d++) { const nx = []; for (const r of front) for (const n of r.neighbors) if (!set.has(n)) { set.add(n); nx.push(n); } front = nx; }
    set.delete(room);
    return [...set].filter((r) => r.lightLevel < 0.2);
  }
  randomIn(room, margin = 0.6) {
    return new THREE.Vector3(rand(room.min.x + margin, room.max.x - margin), room.floorY, rand(room.min.z + margin, room.max.z - margin));
  }
  presence() {
    const p = this.player.pos, cam = this.camera, f = cam.getWorldDirection(new THREE.Vector3());
    const room = this.curRoom, dark = this.darkNeighbors(room, 2);
    if (Math.random() < 0.38 && this.uniqueEvent()) return;
    if (Math.random() < 0.3 * (1 - this.lucid) + 0.05 && this.hallucinate()) return;
    const evs = ['steps', 'creak', 'whisper', 'breath', 'knock', 'flicker', 'shadow', 'steps', 'creak', 'moan', 'weight', 'pipes', 'word', 'pass', 'gust'];
    const e = pick(evs);
    if (e === 'steps' && dark.length) {
      const r = pick(dark); const a = this.randomIn(r), b = this.randomIn(r); const n = 4 + Math.floor(rand(0, 4)); const per = rand(0.48, 0.7);
      for (let i = 0; i < n; i++) this.sched.after(i * per, () => this.audio.step(a.clone().lerp(b, i / n).setY(r.floorY + 0.1), true, r.lvl === 'C' ? 'stone' : 'wood', 1.1));
    } else if (e === 'steps' || e === 'weight') {
      // un poids invisible au-dessus de la tête, qui suit
      const above = new THREE.Vector3(p.x + rand(-2, 2), p.y + 3.0, p.z + rand(-2, 2));
      for (let i = 0; i < 5; i++) this.sched.after(i * 0.62, () => { const q = above.clone().lerp(this.player.pos.clone().setY(above.y), i / 5); if (e === 'weight' && i % 2) this.audio.weight(q); else this.audio.step(q, true, 'wood', 1.3); });
    } else if (e === 'creak') {
      const ds = this.house.doors.filter((d) => d.pos.distanceTo(p) < 9 && d.pos.distanceTo(p) > 1.5);
      if (ds.length) { const d = pick(ds); d.target = d.open + rand(-0.9, 0.5); d.speed = rand(0.25, 0.5); this.audio.creak(d.pos, rand(1.5, 3), 0.35); }
      else this.audio.creak(p.clone().add(new THREE.Vector3(rand(-4, 4), 1, rand(-4, 4))), 2, 0.3);
    } else if (e === 'whisper') {
      const side = new THREE.Vector3(-f.z, 0, f.x).multiplyScalar(Math.random() < 0.5 ? 0.5 : -0.5);
      this.audio.whisper(cam.position.clone().add(side).addScaledVector(f, -0.3), 0.22 + this.L * 0.15);
    } else if (e === 'word' && this.L > 0.15) {
      const side = new THREE.Vector3(-f.z, 0, f.x).multiplyScalar(Math.random() < 0.5 ? 0.6 : -0.6);
      this.audio.voice(pick(['reste', 'derriere', 'viens', 'chut', 'regardepas', 'toutpres', 'ilfaitnoir', 'eteins']), cam.position.clone().add(side).addScaledVector(f, -0.4), 0.32, rand(0.92, 1.02), 0.15);
      this.lucid -= 0.03;
    } else if (e === 'breath') {
      this.audio.breath(cam.position.clone().addScaledVector(f, -1.1), 0.22, 0.8, 2);
    } else if (e === 'knock' && dark.length) {
      this.audio.knock(pick(dark).bulbPos.clone().setY(p.y + 1.2), 2 + Math.floor(rand(0, 3)));
    } else if (e === 'flicker' && room && room.lightLevel > 0.5) {
      room.flickT = rand(0.8, 2.2);
    } else if (e === 'shadow') {
      this.spawnAtThreshold(rand(3, 5.5));
    } else if (e === 'moan' && dark.length) {
      this.audio.moan(this.randomIn(pick(dark)).setY(p.y + 1.4), 0.2 + this.L * 0.15);
    } else if (e === 'pipes') {
      this.audio.pipes(new THREE.Vector3(p.x + rand(-3, 3), p.y + 2.6, p.z + rand(-3, 3)));
    } else if (e === 'pass' && room && room.lightLevel > 0.5) {
      if (this.shadows.passOn(room, cam)) { this.audio.breath(cam.position.clone().addScaledVector(f, 2), 0.12, 0.7, 1); this.lucid -= 0.04; }
    } else if (e === 'gust' && this.items.candles.some((c) => c.lit > 0.5)) {
      this.audio.gust(0.3); for (const c of this.items.candles) if (c.lit > 0.5 && Math.random() < 0.55) c.gust = rand(0.8, 1.6);
    } else this.audio.creak(p.clone().add(new THREE.Vector3(rand(-5, 5), 1, rand(-5, 5))), 1.5, 0.25);
  }
  /* événements uniques, un seul de chaque par nuit */
  uniqueEvent() {
    const L = this.L, room = this.curRoom, id = room && room.id, U = this.uniq, p = this.player.pos;
    const opts = [];
    if (!U.phone && L > 0.08 && id !== 'entree') opts.push('phone');
    if (!U.tv && L > 0.22 && id === 'salon') opts.push('tv');
    if (!U.knock && L > 0.18 && room && room.lvl !== 'C') opts.push('knock');
    if (!U.musicbox && L > 0.3) opts.push('musicbox');
    if (!U.ceiling && L > 0.12 && room && room.lvl === 'G' && this.rooms.filter((r) => r.lvl === 'U').every((r) => r.lightLevel < 0.2)) opts.push('ceiling');
    if (!U.bath && L > 0.25 && room && room.lvl !== 'C') opts.push('bath');
    if (!U.ball && L > 0.3 && room && (room.lvl === 'G')) opts.push('ball');
    if (!U.laugh && L > 0.2) opts.push('laugh');
    if (!opts.length) return false;
    const ev = pick(opts); U[ev] = true;
    if (ev === 'phone') this.ringPhone();
    else if (ev === 'tv') this.tvBehind();
    else if (ev === 'knock') { // on frappe à la porte d'entrée... de l'intérieur ? non : de dehors. Puis une voix.
      const fr = this.house.interact.find((x) => x.type === 'front').pos.clone().setZ(-0.3);
      this.knocking = true; this.audio.knock(fr, 3);
      this.sched.after(2.4, () => this.knocking && this.audio.knock(fr, 4));
      this.sched.after(5.2, () => { if (this.knocking) { this.audio.voice(pick(['ouvre', 'lucie']), fr, 0.5, 0.95, 0.15); this.audio.scratch(fr, 3); } });
      this.sched.after(8, () => { this.knocking = false; });
      this.mark('?', new THREE.Vector3(2.5, 0, 0.3));
    } else if (ev === 'musicbox') { this.musicBoxAccel(); }
    else if (ev === 'ceiling') {
      const n = 9;
      for (let i = 0; i < n; i++) this.sched.after(i * lerp(0.9, 0.42, i / n), () => { const q = this.player.pos.clone(); q.y = 3.05; q.x += Math.sin(i) * 0.6; this.audio.step(q, true, 'wood', 1.5); if (i === n - 1) this.audio.weight(q); });
    } else if (ev === 'bath') {
      const sdb = this.byId.sdb, pos = new THREE.Vector3(0.45, 0.6, 10.6); this.audio.water(pos, 14); this.sched.after(14, () => this.audio.drip(pos));
      this.mark('~', pos);
    } else if (ev === 'ball') {
      this.audio.laugh(new THREE.Vector3(0.66, 3.5, 5.9), 0.25); this.sched.after(1.2, () => this.audio.ball(new THREE.Vector3(0.66, 3.1, 5.4)));
    } else if (ev === 'laugh') {
      const d = this.darkNeighbors(room, 2); const r = d.length ? pick(d) : this.byId.enfant;
      this.audio.laugh(this.randomIn(r).setY(r.floorY + 1.0), 0.25); this.sched.after(2.5, () => this.audio.voice('soleil', this.randomIn(r).setY(r.floorY + 1.0), 0.35));
    }
    return true;
  }
  ringPhone() {
    const ph = this.house.phone; if (!ph) return;
    this.phoneRing = { n: 0 };
    const ring = () => { if (!this.phoneRing || this.state !== 'play') return; this.audio.ring(ph.pos, 2); this.phoneRing.n++; if (this.phoneRing.n < 7) this.sched.after(3.2, ring); else this.phoneRing = null; };
    ring(); this.mark('☎', ph.pos);
  }
  answerPhone() {
    const ph = this.house.phone;
    if (!this.phoneRing) { this.audio.click(ph.pos); this.hooks.hint('Pas de tonalité. Juste un souffle.', 3); return; }
    this.phoneRing = null; ph.hand.position.set(0.25, 0.5, 0.2);
    this.audio.click(ph.pos); this.audio.muffle(0.3);
    // la voix au bout du fil dit où l'on est... puis où il est
    const here = this.curRoom ? 'r_' + this.curRoom.id : 'r_entree';
    this.sched.after(1.4, () => this.audio.breath(null, 0.12, 0.7, 2));
    this.sched.after(3.2, () => { const d = this.audio.voice(here, null, 0.5, 0.97, 0.05); this.sched.after(d + 0.8, () => { this.audio.voice('derriere', null, 0.55, 0.93, 0.05); this.spawnAtThreshold(6); this.spike = 0.5; this.lucid -= 0.1; this.audio.muffle(0); ph.hand.position.set(0, 0.11, -0.05); }); });
  }
  tvBehind() {
    this.tvMode = { t: 0 }; this.tvOn = false; this.tvFeed.visible = true; this.house.spots.tv.visible = false; this.audio.stinger(0.3);
    this.hooks.hint('La télévision s\'est allumée.', 2.5);
  }
  musicBoxAccel() {
    const mb = this.items.musicBox; let t = 0;
    // le thème de la boîte, qui s'emballe puis s'arrête net
    const notes = [69, 65, 64, 65, 67, 69, 74, 72, 70, 69, 67, 65, 64, 65, 62, 64, 69, 65, 64, 65, 67, 69, 77, 76, 74, 73, 70, 69, 67, 64, 65, 64, 61, 62];
    notes.forEach((m, i) => { const per = lerp(0.55, 0.09, Math.pow(i / notes.length, 1.4)); const f = 440 * Math.pow(2, (m + 12 - 69) / 12) * (1 + (Math.random() - 0.5) * 0.02 * (i / 10)); this.audio.tone({ pos: mb.pos, t, f, dur: 1.0, gain: 0.09, a: 0.002, wet: 0.45 }); this.audio.tone({ pos: mb.pos, t, f: f * 3.01, dur: 0.35, gain: 0.02, a: 0.002, wet: 0.45 }); t += per; });
    this.sched.after(t + 0.6, () => { this.audio.laugh(mb.pos, 0.2); });
    this.mark('♪', mb.pos);
  }
  /* hallucinations : le joueur ne peut plus se fier à ce qu'il voit */
  hallucinate() {
    const room = this.curRoom; if (!room) return false;
    const lu = this.lucid, opts = [];
    if (lu < 0.8 && !this.fake) opts.push('fakeLight');
    if (lu < 0.75 && !this.fakePlate.visible && room.lightLevel < 0.2) opts.push('fakeSwitch');
    if (lu < 0.65 && !this.uniq.mimic) opts.push('mimic');
    if (lu < 0.7 && room.id === 'entree' && this.house.mirror && !this.uniq.mirror) opts.push('mirror');
    if (lu < 0.6 && !this.repeatDone && (room.id === 'couloir' || room.id === 'couloirH')) opts.push('repeat');
    if (lu < 0.55 && !this.uniq.door) opts.push('door');
    if (!opts.length) return false;
    const h = pick(opts);
    if (h === 'fakeLight') {
      const d = this.darkNeighbors(room, 1).filter((r) => r.lvl === room.lvl); if (!d.length) return false;
      const r = pick(d); this.fake = { r, t: 0 }; r.fakeLit = 1;
    } else if (h === 'fakeSwitch') {
      const sw = this.house.interact.find((x) => x.type === 'switch' && x.room === room); if (!sw) return false;
      const along = new THREE.Vector3(1, 0, 0).applyQuaternion(sw.obj.quaternion);
      this.fakePlate.position.copy(sw.obj.position).addScaledVector(along, Math.random() < 0.5 ? 0.55 : -0.55); this.fakePlate.quaternion.copy(sw.obj.quaternion); this.fakePlate.visible = true;
      this.house.interact = this.house.interact.filter((x) => x.type !== 'fakeswitch');
      this.house.interact.push({ type: 'fakeswitch', room, obj: this.fakePlate, pos: this.fakePlate.position.clone() });
      this.sched.after(40, () => { this.fakePlate.visible = false; });
    } else if (h === 'mimic') {
      this.uniq.mimic = true; this.spawnKind('imitatrice');
    } else if (h === 'mirror') { this.uniq.mirror = true; this.mirrorOn = 'wait'; }
    else if (h === 'repeat') { this.repeatDone = 'armed'; }
    else if (h === 'door') { this.uniq.door = 'armed'; }
    return true;
  }
  updateHallucinations(dt) {
    const p = this.player.pos, room = this.curRoom;
    if (this.fake) { // la pièce « allumée » s'éteint dès qu'on y entre
      const F = this.fake; F.t += dt;
      if (room === F.r || F.t > 25) { F.r.fakeLit = 0; if (room === F.r) { this.audio.voice('ilfaitnoir', null, 0.35, 1, 0.1); this.spike = 0.4; this.lucid -= 0.06; } this.fake = null; }
    }
    // le miroir : quelqu'un se tient derrière soi, seulement dans le reflet
    if (this.mirrorOn) {
      const f = this.camera.getWorldDirection(new THREE.Vector3());
      const g = this.mirrorGhost;
      const behind = p.clone().addScaledVector(f.clone().setY(0).normalize(), -0.9);
      g.pos.copy(behind); g.mesh.rotation.y = Math.PI / 2; g.mat.uniforms.uT.value = this.t; g.mat.uniforms.uOp.value = 0.95; g.mat.uniforms.uLit.value = 0;
      const looking = room && room.id === 'entree' && f.x > 0.7 && p.x > 2.0 && Math.abs(p.z - 4.8) < 1.6;
      if (this.mirrorOn === 'wait' && looking) { this.mirrorOn = 'show'; this.mirrorT = 0; this.audio.voice('derriere', null, 0.4, 0.95, 0.05); }
      if (this.mirrorOn === 'show') { this.mirrorT += dt; if (!looking || this.mirrorT > 4) { this.mirrorOn = false; this.audio.stinger(0.5); this.spike = 0.7; this.lucid -= 0.1; } }
    }
    // couloir sans fin : on passe du couloir du bas à celui du haut sans rien voir
    if (this.repeatDone === 'armed' && room && (room.id === 'couloir' || room.id === 'couloirH') && Math.abs(p.x - 4) < 0.15 && this.player.vel.x > 0.5) {
      const dy = room.id === 'couloir' ? 3 : -3; p.y += dy; this.player.cam.position.y += dy; this.repeatDone = true; this.lucid -= 0.08;
      this.sched.after(1.5, () => this.audio.laugh(p.clone().setY(p.y + 1.2).setX(p.x - 4), 0.18));
    }
    // une porte qui mène ailleurs
    if (this.uniq.door === 'armed' && room) {
      const maps = [{ lvl: 'G', x0: 6.5, x1: 7.4, dx: 2.5, dy: 3 }, { lvl: 'G', x0: 1.5, x1: 2.4, dx: 0.5, dy: 3 }, { lvl: 'U', x0: 9, x1: 9.9, dx: -2.5, dy: -3 }, { lvl: 'U', x0: 2, x1: 2.9, dx: -0.5, dy: -3 }];
      for (const m of maps) if (room.lvl === m.lvl && p.x > m.x0 + 0.15 && p.x < m.x1 - 0.15 && Math.abs(p.z - 8) < 0.12 && this.player.vel.z > 0.4) {
        p.x += m.dx; p.y += m.dy; p.z = 8.15; this.uniq.door = true; this.lucid -= 0.1; this.spike = 0.5; this.audio.voice('regardepas', null, 0.3, 1, 0.1); break;
      }
    }
    // télé : on se voit de dos, et quelqu'un s'approche derrière
    if (this.tvMode) {
      const T = this.tvMode; T.t += dt;
      this.tvFeedMat.uniforms.uT.value = this.t; this.tvFeedMat.uniforms.uOn.value = Math.min(1, T.t * 2);
      if (T.t > 14 || (room && room.id !== 'salon')) { this.tvMode = null; this.tvFeed.visible = false; this.house.spots.tv.visible = true; this.tvOn = true; }
    }
  }
  renderTvFeed() {
    if (!this.tvMode || (this._tvf = (this._tvf || 0) + 1) % 3) return;
    const p = this.player.pos, f = this.camera.getWorldDirection(new THREE.Vector3()).setY(0).normalize();
    const cam = this.tvCam; cam.position.copy(p).addScaledVector(f, -2.6); cam.position.y = p.y + 2.3; cam.lookAt(p.x, p.y + 1.2, p.z);
    const b = this.tvBody, g = this.tvGhost, k = clamp(this.tvMode.t / 12);
    b.pos.copy(p); b.mesh.scale.setScalar(0.95); b.mesh.rotation.y = Math.atan2(cam.position.x - p.x, cam.position.z - p.z);
    b.mat.uniforms.uOp.value = 0.9; b.mat.uniforms.uBlur.value = 0.06; b.mat.uniforms.uT.value = this.t * 0.2;
    g.pos.copy(p).addScaledVector(f, -lerp(2.2, 0.5, k)); g.mesh.rotation.y = b.mesh.rotation.y; g.mat.uniforms.uOp.value = 0.6 + k * 0.4; g.mat.uniforms.uT.value = this.t; g.mat.uniforms.uCharge.value = k * 0.5; g.mesh.scale.setScalar(1.1);
    b.mesh.visible = g.mesh.visible = true; this.tvFeed.visible = false;
    const r = this.renderer, old = r.getRenderTarget(); r.setRenderTarget(this.tvRT); r.render(this.scene, cam); r.setRenderTarget(old);
    b.mesh.visible = g.mesh.visible = false; this.tvFeed.visible = true;
  }
  spawnKind(kind, near = true) {
    const e = this.entities.find((x) => !x.alive); if (!e) return null;
    const room = this.curRoom; const dark = this.darkNeighbors(room, 2).filter((r) => r.lvl === (room && room.lvl));
    const pool = dark.length ? dark : this.darkNeighbors(room, 3);
    if (!pool.length) return null;
    const r = pick(pool), pos = this.randomIn(r, 0.7);
    e.spawn(pos, r, kind === 'mere' ? 'approach' : 'lurk', kind); e.life = kind === 'imitatrice' ? 40 : kind === 'suiveuse' ? 45 : rand(18, 32);
    e.mimicT = rand(2, 4);
    if (kind === 'suiveuse') this.audio.voice('soleil', pos.clone().setY(pos.y + 1), 0.35, 1, 0.3);
    if (kind === 'mere') this.audio.voice(pick(['dors', 'lucie']), pos.clone().setY(pos.y + 1.6), 0.45, 0.9, 0.4);
    if (kind === 'eteigneuse') {
      const lit = [room, this.prevRoom].filter((x) => x && x.on && x.lightLevel > 0.5 && x !== r);
      const tr = lit.find((x) => x.neighbors.includes(r)) || lit[0];
      if (!tr) { e.alive = false; e.mesh.visible = false; return null; }
      e.targetRoom = tr; e.target = tr.toggle.getWorldPosition(new THREE.Vector3());
      // elle s'arrête au seuil, du côté noir
      const pt = this.house.portals.find((q) => (q.a === tr && q.b === r) || (q.b === tr && q.a === r));
      if (pt) { const c = new THREE.Vector3((r.min.x + r.max.x) / 2, r.floorY, (r.min.z + r.max.z) / 2); e.target = pt.pos.clone().lerp(c, 0.12); e.pos.copy(pt.pos.clone().lerp(c, 0.7)).setY(r.floorY); }
    }
    return e;
  }
  spawnAtThreshold(life) {
    const room = this.curRoom; if (!room) return false;
    const ports = this.house.portals.filter((pt) => (pt.a === room || pt.b === room));
    const cand = ports.map((pt) => ({ pt, other: pt.a === room ? pt.b : pt.a })).filter((x) => x.other.lightLevel < 0.2 && x.pt.pos.distanceTo(this.player.pos) > 2.5);
    if (!cand.length) return false;
    const { pt, other } = pick(cand);
    const e = this.entities.find((x) => !x.alive); if (!e) return false;
    const c = new THREE.Vector3((other.min.x + other.max.x) / 2, other.floorY, (other.min.z + other.max.z) / 2);
    const pos = pt.pos.clone().setY(other.floorY).lerp(c, 0.25);
    e.spawn(pos, other, 'lurk'); e.life = life; e.op = 0.2;
    return true;
  }
  peak() {
    const L = this.L, room = this.curRoom;
    const opts = [];
    if (this.power && L > 0.1 && this.t - this.lastBreaker > 75) opts.push(['breaker', 0.6 + L]);
    if (room && room.on && room.alive && this.power) opts.push(['burn', (0.8 + L * 0.4) * this.D.burn]);
    const behind = this.prevRoom && this.prevRoom !== room && this.prevRoom.on && this.prevRoom.lightLevel > 0.5;
    if (behind) opts.push(['behind', 1.2]);
    if (!this.tvOn && !this.tvMode && L > 0.15) opts.push(['tv', 0.3]);
    opts.push(['slam', 0.5], ['reveal', 0.7 + L * 0.5]);
    if (L > 0.25) opts.push(['eteigneuse', 0.6]);
    if (L > 0.15) opts.push(['suiveuse', 0.5]);
    if (!this.audio.radioOn && L > 0.25) opts.push(['radio', 0.35]);
    const tot = opts.reduce((s, o) => s + o[1], 0); let x = Math.random() * tot, ev = opts[0][0];
    for (const [n, w] of opts) { if ((x -= w) <= 0) { ev = n; break; } }
    this.doEvent(ev);
  }
  doEvent(ev) {
    const room = this.curRoom, p = this.player.pos;
    if (ev === 'breaker') this.tripBreaker();
    else if (ev === 'burn' && room) this.burn(room);
    else if (ev === 'behind') { const r = this.prevRoom; if (r && r.on) { r.flickT = this.settings.flash ? 0.3 : 0.25; this.sched.after(0.25, () => { r.on = false; this.audio.click(r.toggle.getWorldPosition(new THREE.Vector3())); }); } }
    else if (ev === 'tv') { this.tvOn = true; this.audio.stinger(0.4); }
    else if (ev === 'slam') {
      const ds = this.house.doors.filter((d) => d.pos.distanceTo(p) < 10 && d.pos.distanceTo(p) > 2);
      if (ds.length) { const d = pick(ds); d.target = 0.08 * Math.sign(d.open); d.speed = 9; this.audio.slam(d.pos); this.player.shake = 0.5; this.spike = 0.4; this.sched.after(9, () => { d.target = d.open; d.speed = 0.3; this.audio.creak(d.pos, 3, 0.25); }); }
    } else if (ev === 'reveal') { if (this.spawnAtThreshold(rand(5, 8))) { this.audio.stinger(0.5); this.spike = 0.35; } }
    else if (ev === 'eteigneuse') { if (!this.spawnKind('eteigneuse')) this.doEvent('reveal'); }
    else if (ev === 'suiveuse') { this.spawnKind('suiveuse'); }
    else if (ev === 'radio') { this.audio.radioOn = true; this.audio.whisper(this.house.spots.radio, 0.5); }
  }
  director(dt) {
    const L = this.L, ph = this.phase;
    ph.time -= dt;
    const target = ph.name === 'calm' ? 0.1 : ph.name === 'rise' ? 0.4 + L * 0.4 : ph.name === 'peak' ? 0.9 : 0.15;
    this.tension = lerp(this.tension, target, 1 - Math.exp(-dt * 0.4));
    if (ph.name === 'rise') { this.evTimer -= dt; if (this.evTimer <= 0) { this.presence(); this.evTimer = rand(3.5, 7.5) / (0.7 + L * 0.8); } }
    if (ph.time <= 0) {
      if (ph.name === 'calm') { ph.name = 'rise'; ph.time = rand(14, 24); this.evTimer = rand(1, 3); }
      else if (ph.name === 'rise') { ph.name = 'peak'; ph.time = 2; this.peak(); }
      else if (ph.name === 'peak') { ph.name = 'release'; ph.time = rand(9, 16); }
      else { ph.name = 'calm'; ph.time = rand(14, 28) * (1 - L * 0.45); }
    }
    // entités ambiantes, de plusieurs sortes
    this.spawnTimer -= dt;
    const alive = this.entities.filter((e) => e.alive).length;
    const E = this.D.ents, want = L < 0.2 ? E[0] : L < 0.6 ? E[1] : E[2];
    if (this.spawnTimer <= 0 && alive < want && !this.hidden) {
      this.spawnTimer = rand(4, 9) * (1 - L * 0.4);
      const kinds = [['rodeuse', 1]];
      if (L > 0.15) kinds.push(['suiveuse', 0.35]); if (L > 0.2) kinds.push(['imitatrice', 0.3]);
      if (L > 0.68 && !this.entities.some((e) => e.alive && e.kind === 'mere')) kinds.push(['mere', 0.6]);
      let tot = kinds.reduce((s, k) => s + k[1], 0), x = Math.random() * tot, kind = 'rodeuse'; for (const [k, w] of kinds) if ((x -= w) <= 0) { kind = k; break; }
      if (kind !== 'rodeuse') this.spawnKind(kind);
      else {
        const dark = this.darkNeighbors(this.curRoom, 2).filter((r) => r.lvl === (this.curRoom && this.curRoom.lvl));
        const pool = this.curRoom && this.curRoom.lightLevel < 0.2 ? [this.curRoom, ...dark] : dark;
        if (pool.length) {
          const r = pick(pool), pos = this.randomIn(r, 0.7);
          const f = this.camera.getWorldDirection(new THREE.Vector3()), v = pos.clone().sub(this.player.pos);
          if (v.length() > 3.5 && f.dot(v.normalize()) < 0.85) { const e = this.entities.find((q) => !q.alive); e && e.spawn(pos, r, 'lurk'); }
        }
      }
    }
    if (L > 0.12) this.house.neighborWin.visible = false;
    const enf = this.byId.enfant;
    [0.38, 0.74].forEach((m, i) => { if (!this.musicDone[i] && L > m) { this.musicDone[i] = true; this.audio.musicBox(enf.bulbPos.clone().setY(3.6), 1 + i * 0.4); } });
  }
  /* comportements propres à chaque sorte d'entité */
  entityBrains(dt) {
    const p = this.player.pos;
    for (const e of this.entities) {
      if (!e.alive || e.state === 'dissolve' || e.state === 'charge' || e.state === 'scare' || e.state === 'pre') continue;
      const d = e.pos.clone().setY(0).distanceTo(p.clone().setY(0));
      if (e.kind === 'suiveuse' && d < 1.05 && e.moved > 0.6 && !this.hidden && !this.pre && !this.charging && !this.settings.invincible && Math.abs(e.pos.y - p.y) < 1.5) this.startPre(e);
      if (e.kind === 'mere' && d < 1.4 && !this.hidden && !this.pre && !this.charging && !this.settings.invincible && Math.abs(e.pos.y - p.y) < 1.5) this.startPre(e);
      if (e.kind === 'imitatrice') {
        e.mimicT -= dt;
        if (e.mimicT <= 0) {
          e.mimicT = rand(5, 9); const q = e.pos.clone().setY(e.pos.y + 1.2);
          const m = pick(['maman', 'lucie', 'steps', 'click', 'viens', 'lumiere']);
          if (m === 'steps') { for (let i = 0; i < 4; i++) this.sched.after(i * 0.5, () => this.audio.step(q.clone().setY(e.pos.y + 0.1), false, this.house.surfaceAt(e.pos), 1)); }
          else if (m === 'click') this.audio.click(q);
          else this.audio.voice(m, q, 0.4, 1, 0.35);
          this.lucid -= 0.02;
        }
      }
      if (e.kind === 'eteigneuse' && e.targetRoom) {
        if (e.reachT > 1.2 && !e.flickered) { e.flickered = true; e.targetRoom.flickT = this.settings.flash ? 0.6 : 1.1; this.audio.voice('eteins', e.pos.clone().setY(e.pos.y + 1.5), 0.35, 1, 0.3); }
        if (e.reachT > 2.4) { const tr = e.targetRoom; if (tr.on) { tr.on = false; this.audio.click(tr.toggle.getWorldPosition(new THREE.Vector3())); } e.targetRoom = null; e.target = null; e.life = 2; }
      }
    }
  }
  exposureStep(dt) {
    const room = this.curRoom, night = this.night;
    let dark = room ? 1 - clamp(room.lightLevel * 1.4) : 1;
    if (dark > 0.5) {
      for (const pt of this.house.portals) {
        const other = pt.a === room ? pt.b : pt.b === room ? pt.a : null;
        if (other && other.lightLevel > 0.5 && pt.pos.distanceTo(this.player.pos) < 1.3) { dark *= 0.45; break; }
      }
    }
    // bougies et allumettes : une petite bulle de lumière
    dark *= 1 - this.items.candleLight(this.player.pos) * 0.8;
    if (this.match) dark *= 0.4;
    if (this.tvOn && room === this.byId.salon) dark *= 0.85;
    dark *= night;
    this.darkNow = dark;
    if (this.hidden) return;
    const darkTime = lerp(13, 6.5, this.L) / (this.power ? 1 : 0.78) * this.D.dark * (this.player.holding ? 1.6 : 1);
    if (dark > 0.25) { this.exposure += dt * dark / darkTime; this.stats.dark += dt; }
    else this.exposure = Math.max(0, this.exposure - dt * 0.22);
    this.exposure = clamp(this.exposure, 0, 1);
    for (const e of this.entities) if (e.alive && e.state === 'lurk' && e.kind === 'rodeuse' && this.exposure > 0.5 && dark > 0.5 && e.pos.distanceTo(this.player.pos) < 11) e.state = 'approach';
    if (this.exposure > 0.45 && dark > 0.5 && !this.entities.some((e) => e.alive && e.state === 'approach')) {
      const e = this.entities.find((x) => !x.alive);
      if (e && room && Math.random() < dt * 0.6) {
        const f = this.camera.getWorldDirection(new THREE.Vector3()); f.y = 0; f.normalize();
        const side = new THREE.Vector3(-f.z, 0, f.x).multiplyScalar(Math.random() < 0.5 ? 1 : -1);
        const pos = this.player.pos.clone().addScaledVector(side, rand(3, 5)).addScaledVector(f, rand(-1, 3));
        pos.x = clamp(pos.x, room.min.x + 0.4, room.max.x - 0.4); pos.z = clamp(pos.z, room.min.z + 0.4, room.max.z - 0.4); pos.y = room.floorY;
        if (pos.distanceTo(this.player.pos) > 2.2) e.spawn(pos, room, 'approach');
      }
    }
    if (this.exposure >= 1 && !this.charging && !this.pre && !this.settings.invincible) this.startPre();
  }
  /* lucidité : baisse dans le noir et devant l'inexplicable, remonte doucement en pleine lumière */
  lucidStep(dt) {
    if (this.t < TIMELINE.duskEnd - 20) return;
    const room = this.curRoom, lit = room ? room.lightLevel : 0;
    let d = -dt * 0.0016 * this.D.lucid;
    if ((this.darkNow || 0) > 0.5) d -= dt * 0.006 * this.D.lucid;
    if (lit > 0.6) d += dt * 0.0045;
    for (const e of this.entities) if (e.alive && e.op > 0.4 && e.pos.distanceTo(this.player.pos) < 5) d -= dt * 0.004;
    this.lucid = clamp(this.lucid + d);
  }
  /* ---------- prémonition, charge, mort ---------- */
  pickCharger() {
    const room = this.curRoom, p = this.player.pos;
    let e = this.entities.filter((x) => x.alive && x.state !== 'dissolve').sort((a, b) => a.pos.distanceTo(p) - b.pos.distanceTo(p))[0];
    const f = this.camera.getWorldDirection(new THREE.Vector3()); f.y = 0; f.normalize();
    if (!e || e.pos.distanceTo(p) > 9) {
      e = this.entities.find((x) => !x.alive) || this.entities[0];
      const pos = p.clone().addScaledVector(f, 6);
      if (room) { pos.x = clamp(pos.x, room.min.x + 0.3, room.max.x - 0.3); pos.z = clamp(pos.z, room.min.z + 0.3, room.max.z - 0.3); }
      if (pos.distanceTo(p) < 3) pos.copy(p).addScaledVector(f, 4);
      pos.y = p.y;
      e.spawn(pos, room, 'charge', e.kind === 'mere' && this.L > 0.68 ? 'mere' : 'rodeuse'); e.op = 0.6;
    }
    return e;
  }
  startPre(e) {
    if (this.pre || this.charging || this.state !== 'play') return;
    e = e || this.pickCharger();
    if (this.panel) this.closePanel();
    if (this.hidden) this.unhide(true);
    e.state = 'pre'; e.stare = 0;
    this.pre = { t: 0, e, yaw0: this.player.yaw };
    this.audio.duck(0.22, 0.12); this.audio.suck(0.45); this.music.riser(0.45); this.music.setMode('silence');
    this.hooks.event && this.hooks.event('pre');
  }
  updatePre(dt) {
    const P = this.pre; if (!P) return;
    P.t += dt; const e = P.e, k = clamp(P.t / 0.45);
    e.stare = 0; e.op = Math.max(e.op, 0.5 + k * 0.4); e.mat.uniforms.uCharge.value = 0.25 * k; e.mat.uniforms.uBlur.value = lerp(0.3, 0.1, k);
    // le regard est tiré vers elle
    const to = e.pos.clone().sub(this.player.pos); const want = Math.atan2(-to.x, -to.z);
    let dy = want - this.player.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    this.player.yaw += dy * (1 - Math.exp(-dt * 6)) * 0.6;
    this.post.u.uTunnel.value = k;
    this.spike = Math.max(this.spike, k * 0.6);
    const room = this.curRoom;
    if (room && room.lightLevel > 0.6) { this.pre = null; e.kill(true); this.exposure = 0.55; this.audio.duck(1, 0.3); this.audio.stinger(0.5); this.post.u.uTunnel.value = 0; this.music.setMode('night'); return; }
    if (P.t >= 0.45) { this.pre = null; this.charge(e); }
  }
  charge(e) {
    const p = this.player.pos;
    e = e || this.pickCharger();
    e.state = 'charge'; e.charge = 0;
    this.charging = e;
    this.audio.scream(e.pos.clone().setY(p.y + 1.5), 1.3, 0.55, { bus: this.audio.focus });
    this.music.setMode('charge');
    this.hooks.event && this.hooks.event('charge');
  }
  updateCharge(dt) {
    const e = this.charging; if (!e) return;
    const room = this.curRoom;
    if (room && room.lightLevel > 0.6) {
      e.kill(true); this.charging = null; this.exposure = 0.55; this.audio.duck(1, 0.3); this.audio.stinger(0.6); this.spike = 0.8; this.player.shake = 0.5; this.music.setMode('night'); return;
    }
    const d = e.pos.clone().setY(0).distanceTo(this.player.pos.clone().setY(0));
    this.spike = Math.max(this.spike, 0.6 + e.charge * 0.4);
    this.player.shake = Math.max(this.player.shake, 0.3 + e.charge * 0.5);
    this.post.u.uTunnel.value = Math.max(0, this.post.u.uTunnel.value - dt * 3);
    if (d < 0.75) this.die();
  }
  die() {
    if (this.state !== 'play') return;
    this.state = 'dying'; this.deathT = 0; this.player.enabled = false; this.hooks.event && this.hooks.event('die'); this.hooks.clearHint && this.hooks.clearHint();
    this.deathHour = clockOf(this.t);
    this.flash = this.settings.flash ? 0.2 : 0.8; this.player.shake = 1.4; this.spike = 1;
    this.deathSteps = 0; this.post.u.uTunnel.value = 0;
    if (this.panel) this.closePanel(); if (this.hidden) this.unhide(true);
    this.inv.torchOn = false;
    const e = this.charging;
    const big = e && e.kind === 'mere';
    // elle arrive en biais, de l'encadrement d'une porte de la pièce (à 40-60° du regard) ; sinon, du bord du champ
    const room = this.curRoom; let from = null, bestSc = -1e9;
    const fwd = this.camera.getWorldDirection(new THREE.Vector3()).setY(0).normalize();
    if (room) for (const pt of this.house.portals) {
      if (pt.a !== room && pt.b !== room) continue;
      const v = pt.pos.clone().setY(this.camera.position.y).sub(this.camera.position).setY(0), d = v.length(); if (d < 2.4 || d > 5.2 || Math.abs(pt.pos.y - this.player.pos.y) > 1.6) continue;
      const dp = v.normalize().dot(fwd); if (dp < 0.35) continue;
      const sc = -Math.abs(Math.acos(Math.min(1, dp)) - 0.85); if (sc > bestSc) { bestSc = sc; from = pt.pos.clone().lerp(this.camera.position.clone().setY(pt.pos.y), 0.06); }
    }
    const walls = room ? this.house.chunks.filter((m) => m.userData.cullRoom === room.id || m.userData.cullRoom === 'shared') : null;
    this.scare.start(this.camera, this.player.pos.y, big ? 1.12 : 1, from, room ? room.bulbPos : null, walls);
    this.deathLight = 0; this.deathSide = this.scare.side;
    if (e) { e.state = 'scare'; e.scareT = 0; e.mesh.scale.setScalar(big ? 1.4 : 1.2); }
    this.audio.scareSeq();
  }

  /* ---------- objets qui bougent quand on ne les regarde pas ---------- */
  propsStep(dt) {
    const cam = this.camera, L = this.L;
    const seen = (o) => { const b = new THREE.Box3().setFromObject(o); return this.frustum.intersectsBox(b) && o.position.distanceTo(cam.position) < 14; };
    for (const pr of this.house.props) {
      if (pr.kind === 'doll' && L > 0.15) {
        pr.t = (pr.t || 0) + dt;
        if (pr.t > 35 && !seen(pr.g) && pr.g.position.distanceTo(cam.position) > 3.5) {
          const opts = pr.spots.map((s, i) => i).filter((i) => i !== pr.at);
          const i = pick(opts), s = pr.spots[i], np = new THREE.Vector3(s[0], s[1], s[2]);
          if (np.distanceTo(cam.position) > 3.5 && !this.frustum.containsPoint(np)) { pr.at = i; pr.g.position.copy(np); pr.g.rotation.y = s[3]; pr.t = rand(-10, 5); }
        }
      }
      if (pr.kind === 'horse') {
        const inRoom = this.curRoom === this.byId.enfant;
        if (inRoom && L > 0.2 && !seen(pr.g) && (pr.rock || 0) < 0.05 && Math.random() < dt * 0.05) { pr.rock = 0.35; this.audio.creak(pr.g.position, 2.5, 0.22, 150); }
        pr.rockT = (pr.rockT || 0) + dt; pr.rock = Math.max(0, (pr.rock || 0) - dt * 0.05);
        pr.g.rotation.z = Math.sin(pr.rockT * 2.6) * pr.rock;
      }
    }
  }
  /* ---------- lampe torche, allumette ---------- */
  torchStep(dt) {
    const I = this.inv, T = this.items.torch;
    if (I.torchOn) {
      I.battery = Math.max(0, I.battery - dt * this.D.drain);
      if (I.battery <= 0) { I.torchOn = false; this.audio.torch(false); this.hooks.hint('La lampe s\'éteint. Les piles sont mortes.', 3); }
    }
    let pow = I.torchOn ? clamp(0.25 + I.battery * 1.2) : 0;
    if (I.torchOn && I.battery < 0.22) { const n = Math.sin(this.t * 31) * Math.sin(this.t * 7.3); if (n > 0.6 || Math.random() < 0.04) pow *= 0.15; }
    if (this.pre) pow *= Math.random() < 0.5 ? 0.1 : 1;
    this.torchPow = pow;
    T.intensity = pow * 5; T.color.setRGB(1, lerp(0.75, 0.94, I.battery), lerp(0.5, 0.85, I.battery));
    this.items.beam.material.uniforms.uI.value = this.beamsOn ? pow : 0; this.items.beam.material.uniforms.uT.value = this.t; this.items.beam.visible = pow > 0.01 && this.beamsOn;
    if (this.match) { this.match.life -= dt; if (this.match.life <= 0) { this.match = null; this.audio.blowOut(null); } }
  }
  torchHit(pos) {
    if (this.torchPow < 0.2) return 0;
    const to = pos.clone().setY(pos.y + 1.2).sub(this.camera.position); const d = to.length(); if (d > 11) return 0;
    const f = this.camera.getWorldDirection(new THREE.Vector3()); const c = f.dot(to.normalize());
    return c > 0.93 ? clamp((c - 0.93) / 0.04) * this.torchPow : 0;
  }
  candleMask(i, room) { if (!room) setMask(1 + i, new THREE.Vector3(1e5, 1e5, 1e5), new THREE.Vector3(1e5, 1e5, 1e5)); else setMask(1 + i, room.min, room.max); }

  /* ---------- boucle ---------- */
  update(dt) {
    dt = Math.min(dt, 0.1);
    const play = this.state === 'play';
    if (this.state === 'title') { this.titleCam(dt); }
    if (play) this.t += dt * this.speed;
    const sdt = dt * (play ? this.speed : 1);
    if (play || this.state === 'ending' || this.state === 'dying' || this.state === 'dawn') this.sched.update(dt);
    if (play) {
      this.player.update(dt, this.audio);
      const room = this.house.roomAt(this.player.pos.clone().setY(this.player.pos.y + 0.5));
      if (room !== this.curRoom) { if (this.curRoom) this.prevRoom = this.curRoom; this.curRoom = room; if (room) { this.visited.add(room.id); this.audio.zone(ZONE[room.id] || 'room'); } }
      const hint = this.panel ? null : this.focus(); this.hooks.prompt(hint);
      if (this.t > TIMELINE.dayEnd + 20 && !this.hintsDone.dusk && this.rooms.every((r) => !r.on)) { this.hintsDone.dusk = true; this.hooks.hint('Il fait sombre. Allume une lampe.', 5); }
      if (this.t > TIMELINE.duskEnd - 20) { if (!this.pre && !this.charging) this.director(sdt); this.exposureStep(sdt); this.lucidStep(sdt); this.entityBrains(sdt); }
      this.updateHallucinations(sdt);
      this.updatePanel(dt); this.updateHidden(dt);
      this.updatePre(dt);
      this.updateCharge(dt);
      this.torchStep(sdt);
      if (this.t >= TIMELINE.end) this.toDawn();
      this.hourNow = clockOf(this.t);
      const h = Math.floor(this.hourNow); if (h !== this.lastHour) { this.lastHour = h; this.hooks.hour(h); this.audio.bell(this.house.clocks[0].pos, 1); }
      // la musique : silence, berceuse, traque
      if (!this.pre && !this.charging) this.music.setMode(this.panel ? 'silence' : this.t < TIMELINE.duskEnd - 10 ? 'day' : 'night');
      if (this.knocking && this.player.pos.distanceTo(new THREE.Vector3(2.5, 0, 0.5)) < 2.2) { this.knocking = false; this.audio.silence(false); }
    }
    if (this.state === 'dying') this.updateDeath(dt);
    if (this.state === 'dawn') this.updateDawn(dt);
    if (this.state === 'ending') this.updateEnding(dt);
    this.updateLights(sdt);
    // ciel
    const sky = this.light.updateSky(this.state === 'dawn' || this.state === 'won' ? (this.skyT || TIMELINE.end) : this.t, TIMELINE, this.renderer);
    this.sky.update(sky); this.sky.position.copy(this.camera.position);
    this.beams.update(sky, this.t);
    this.scene.fog.color.copy(this.sky.material.uniforms.uHor.value).multiplyScalar(0.6);
    // portes
    for (const d of this.house.doors) { if (Math.abs(d.ang - d.target) > 0.001) { d.ang = lerp(d.ang, d.target, 1 - Math.exp(-dt * (d.speed || 1) * 2)); d.pivot.rotation.y = d.base + d.ang; } }
    // horloges (figées à 6 h 00 après l'aube)
    const hh = clockOf(this.t);
    for (const c of this.house.clocks) { c.mm.rotation.z = -(hh % 1) * Math.PI * 2; c.hh.rotation.z = -((hh % 12) / 12) * Math.PI * 2; }
    this.chT += sdt; if (this.chT > 1 && this.audio.ready && this.state !== 'dawn' && this.state !== 'won') { this.chT = 0; this._tk = (this._tk || 0) + 1; const c = this.house.clocks.reduce((a, b) => (a.pos.distanceTo(this.camera.position) < b.pos.distanceTo(this.camera.position) ? a : b)); if (c.pos.distanceTo(this.camera.position) < 9) this.audio.clockTick(c.pos, this._tk); }
    // TV
    const tvm = this.house.spots.tv.material; if (this.tvOn) { const v = 0.5 + Math.random() * 0.5; tvm.color.setRGB(v * 0.8, v * 0.85, v); this.tvLight.intensity = (2 + Math.random() * 2) * (this.settings.flash ? 0.6 : 1); } else if (this.tvMode) { this.tvLight.intensity = 1.2 + Math.random() * 0.4; } else { tvm.color.setHex(0x0a0c0c); this.tvLight.intensity = 0; }
    this.audio.tvStatic(this.house.spots.tv.position, this.tvOn);
    // entités
    const ctx = { litAt: (p) => this.litAt(p), reveal: 1, torchHit: (p) => this.torchHit(p), hold: this.player.holding || !!this.hidden };
    for (const e of this.entities) e.update(dt, this.t, this.camera, ctx);
    this._m.multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse); this.frustum.setFromProjectionMatrix(this._m);
    if (play) { this.gore.reveal(this.L, this.camera, this.frustum, dt); this.propsStep(sdt); }
    this.gore.dripUpdate(sdt, this.audio);
    // bougies et allumette tenue
    this.items.update(sdt, this.t, this.camera, this.player.pos, (i, room) => this.candleMask(i, room));
    if (this.match) { // l'allumette occupe la seconde lumière de bougie
      const l = this.items.candleLights[1], cp = this.camera.position, f = this.camera.getWorldDirection(new THREE.Vector3());
      l.position.copy(cp).addScaledVector(f, 0.35).y -= 0.2; l.intensity = (0.8 + Math.random() * 0.25) * clamp(this.match.life / 2); l.distance = 2.4;
      if (this.curRoom) this.candleMask(1, this.curRoom);
    } else if (this.hidden && this.hidden.back) { // contre-jour sous le lit
      const B = this.hidden.back, l = this.items.candleLights[1], warm = B.other && B.other.lightLevel > 0.4;
      l.position.copy(B.pos); l.color.setRGB(warm ? 1 : 0.55, warm ? 0.78 : 0.62, warm ? 0.52 : 0.85); l.intensity = warm ? 11 : 8; l.distance = 7.5;
      this.candleMask(1, B.room);
    } else { this.items.candleLights[1].distance = 3.4; this.items.candleLights[1].color.setHex(0xffa850); }
    if (this.ending && this.ending.kind === 'secret') { // la veilleuse éclaire la chambre de Lucie
      const l = this.items.candleLights[0], k = clamp(this.ending.t / 3);
      l.position.copy(this.house.nightlight.pos).y += 0.15; l.color.setRGB(1, 0.72, 0.4); l.intensity = 3.2 * k * (0.95 + Math.sin(this.t * 2) * 0.05); l.distance = 7;
      this.candleMask(0, this.byId.enfant);
    } else { this.items.candleLights[0].color.setHex(0xffa850); this.items.candleLights[0].distance = 3.4; }
    this.shadows.update(dt, this.camera, this.entities, { on: this.torchPow > 0.2, power: this.torchPow });
    decayU.value = clamp(this.L * 1.05 + (1 - this.lucid) * 0.3);
    this.fx(dt);
    // son et musique
    if (this.audio.ready) {
      this.audio.listener(this.camera);
      this.audio.ambience(dt, this.night, this.tension, this.fear, this.charging ? 1 : 0);
      this.audio.radioUpdate(dt, smooth(TIMELINE.dayEnd * 0.6, TIMELINE.duskEnd, this.t));
      if (play && this.t > TIMELINE.duskEnd + 4 && !this.radioCut) { this.radioCut = true; this.audio.radioOn = false; this.audio.burst({ pos: this.house.spots.radio, dur: 0.6, type: 'highpass', f: 1500, gain: 0.5 }); }
      if (play) this.heart(dt);
      if (play && !this.hidden && !this.phoneRing) this.audio.muffle(this.player.holding ? 0.45 : 0);
      const hunt = this.entities.some((e) => e.alive && (e.state === 'approach' || (e.kind === 'suiveuse' && e.moved > 0.3))) ? 1 : 0;
      this.hunt = lerp(this.hunt || 0, hunt, 1 - Math.exp(-dt * 0.8));
      this.music.update(dt, { night: this.night, tension: this.tension, fear: this.fear, hunt: this.hunt, L: this.L, lucid: this.lucid, duck: this.player.holding || this.hidden ? 0.35 : 1 });
    }
    this.camera.updateMatrixWorld();
    this.renderTvFeed();
    this.cullRooms();
    this.post.render(dt);
  }
  heart(dt) {
    const fear = Math.max(this.fear, this.hidden ? 0.5 + this.hidden.t / this.hidden.max * 0.5 : 0);
    if (fear > 0.28) { this.hb -= dt; if (this.hb <= 0) { this.audio.heartbeat((0.25 + fear * 0.6) * (this.player.holding ? 1.4 : 1)); this.hb = lerp(1.05, 0.38, clamp((fear - 0.28) / 0.72)); this.pulse = 1; } }
    this.breathT -= dt;
    if (this.breathT <= 0) {
      const p = this.player, tired = p.stamina < 0.6 && !p.holding;
      if (p.holding || p.gasping) this.breathT = 0.5;
      else if (tired || p.running) this.breathT = this.audio.pant(p.stamina) + rand(0, 0.15);
      else if (fear > 0.55) { this.audio.breath(null, 0.1 + fear * 0.1, 1.2, 1); this.breathT = rand(1.6, 2.6); }
      else this.breathT = 1;
    }
  }
  fx(dt) {
    const u = this.post.u;
    const charge = this.charging ? this.charging.charge : 0;
    const hid = this.hidden ? this.hidden.t / this.hidden.max : 0;
    this.fear = Math.max(this.exposure, this.tension * 0.45, charge, hid * 0.8, this.pre ? 0.9 : 0);
    this.spike = Math.max(0, this.spike - dt * 0.8);
    this.pulse = Math.max(0, (this.pulse || 0) - dt * 3);
    const f = this.fear;
    u.uVig.value = 0.3 + f * 0.7 + (this.player.holding ? 0.25 : 0);
    // l'œil s'habitue au noir (lentement), beaucoup plus sous un lit où l'on ne bouge plus
    const room = this.curRoom, darkHere = !room || room.lightLevel < 0.2;
    this.adaptT = darkHere ? Math.min(8, (this.adaptT || 0) + dt) : Math.max(0, (this.adaptT || 0) - dt * 4);
    const adaptWant = this.hidden ? (this.hidden.h.slit === 'h' ? 1.8 : 0.9) : clamp(this.adaptT / 8) * 0.45;
    u.uAdapt.value = lerp(u.uAdapt.value, this.state === 'dying' ? 0 : adaptWant, 1 - Math.exp(-dt * 1.5));
    u.uCA.value = clamp((f - 0.45) * 1.5) + this.spike;
    u.uDist.value = clamp((f - 0.8) * 2.5) * 0.5 + charge * 0.9 + this.spike * 0.4;
    u.uGrain.value = 0.045 + this.night * 0.035 + f * 0.05;
    u.uDesat.value = f * 0.4 + (this.player.holding ? 0.2 : 0);
    u.uPulse.value = this.pulse * clamp((f - 0.3) * 2);
    u.uLucid.value = lerp(u.uLucid.value, this.state === 'play' ? clamp((0.75 - this.lucid) * 1.6) : 0, 1 - Math.exp(-dt * 2));
    if (!this.pre && this.state === 'play') u.uTunnel.value = Math.max(0, u.uTunnel.value - dt * 2);
    // champ de vision : se resserre pendant la prémonition
    const fov = 72 - (this.pre ? clamp(this.pre.t / 0.45) * 14 : 0) - (this.player.holding ? 3 : 0) + (this.player.running ? 3 : 0);
    if (Math.abs(this.camera.fov - fov) > 0.05) { this.camera.fov = lerp(this.camera.fov, fov, 1 - Math.exp(-dt * (this.pre ? 14 : 5))); this.camera.updateProjectionMatrix(); }
    this.flash = Math.max(0, this.flash - dt * 3);
    u.uFlash.value = this.flash;
    u.uBlood.value = lerp(u.uBlood.value, this.blood, 1 - Math.exp(-dt * 10));
    if (this.fadeIn > 0) this.fadeIn = Math.max(0, this.fadeIn - dt);
    u.uBlack.value = Math.max(this.black, smooth(0, 1.4, this.fadeIn || 0));
  }
  updateDeath(dt) {
    this.deathT += dt;
    const p = this.player, e = this.charging, T = this.deathT, cam = p.cam;
    const L = 1.2, BLACK = 1.7, sm = (x) => { x = clamp(x); return x * x * (3 - 2 * x); };
    const u = this.post.u;
    if (T < BLACK) {
      const head = this.scare.update(dt, cam), ph = this.scare.phase, side = this.scare.side || 1;
      if (e && this.scare.active) { e.pos.copy(this.scare.back); e.op = 1; e.scareT = Math.max(0, T - 0.75); }
      // ampoule du plafond qui vacille : éclaire le décor de côté ; noire à l'arrêt figé, éblouissante à la ruée
      const sf = this.settings.flash ? 0.4 : 1, nz = Math.sin(T * 47) * Math.sin(T * 13.1);
      this.deathLight = ph === 'run' ? 0.42 + 0.3 * nz * sf : ph === 'freeze' ? 0.12 : ph === 'lunge' ? 0.9 - 0.3 * Math.abs(nz) * sf : 0.55 + 0.25 * nz * sf;
      // le regard rattrape la créature lentement, puis il est tiré dessus à la ruée
      if (head) {
        const to = head.clone().sub(cam.position);
        const lkk = sm((T - 0.55) / 0.65), off = (1 - lkk) * 0.0;
        const wy = Math.atan2(-to.x, -to.z), wp = Math.atan2(to.y, Math.hypot(to.x, to.z));
        let dy = wy - p.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
        const k = 1 - Math.exp(-dt * lerp(2.4, 17, lkk));
        p.yaw += dy * k; p.pitch = lerp(p.pitch, wp, k * (T < 0.55 ? 0.6 : 1));
        // flou de profondeur : le décor autour d'elle se défait, elle reste nette
        const sp = head.clone().project(cam); u.uFocus.value.set(sp.x * 0.5 + 0.5, sp.y * 0.5 + 0.5); u.uDof.value = 0.9 * sm((T - 0.05) / 0.3);
      }
      const grip = sm((T - 0.95) / 0.25);
      // recul : la tête du joueur part en arrière en tanguant, puis est arrachée vers l'avant
      const rec = sm((T - 0.12) / 0.4) * (1 - sm((T - 0.8) / 0.3));
      const fwd = this.scare.f || new THREE.Vector3();
      const sh = 0.005 + grip * 0.04 + (T > 0.75 && T < 0.95 ? 0.015 : 0);
      const rollT = side * (0.05 * Math.sin(T * 7) * (1 - grip) + grip * 0.34) + Math.sin(T * 21) * 0.05 * grip;
      p.roll = lerp(p.roll, rollT, 1 - Math.exp(-dt * 9));
      cam.position.set(p.pos.x, p.pos.y + 1.62 - rec * 0.07 + grip * 0.09 + Math.sin(T * 13) * 0.012 * rec, p.pos.z).addScaledVector(fwd, grip * 0.12 - rec * 0.34);
      cam.position.addScaledVector(this.scare.r || fwd, Math.sin(T * 8.5) * 0.025 * rec);
      cam.position.x += (Math.random() - 0.5) * sh; cam.position.y += (Math.random() - 0.5) * sh;
      cam.rotation.set(p.pitch + Math.sin(T * 9) * 0.02 * rec + (Math.random() - 0.5) * sh * 1.5, p.yaw + (Math.random() - 0.5) * sh * 1.5, p.roll + (Math.random() - 0.5) * sh * 2, 'YXZ');
    }
    if (T > 0.75 && this.deathSteps === 0) { this.deathSteps = 1; this.flash = this.settings.flash ? 0.08 : 0.3; }
    if (T > L - 0.04 && this.deathSteps === 1) { this.deathSteps = 2; this.audio.crack(0.75, 0); this.audio.flesh(0.5, 0.04); this.blood = 1; this.flash = this.settings.flash ? 0.1 : 0.45; }
    if (T > L + 0.28 && this.deathSteps === 2) { this.deathSteps = 3; this.audio.crack(0.6, 2); }
    if (T > BLACK && this.black < 1) {
      this.black = 1; this.audio.silence(true); this.music.setMode('off'); this.scare.stop(); this.deathLight = 0; u.uDof.value = 0;
      for (const x of this.entities) { x.alive = false; x.mesh.visible = false; }
    }
    if (T > 3.3 && this.music.mode !== 'dead') this.music.setMode('dead'); // la maison reste muette : seule la berceuse revient
    if (T > 4.9 && this.state === 'dying') { this.state = 'dead'; this.charging = null; this.hooks.dead({ hour: fmtHour(this.deathHour), held: fmtDur(this.t - TIMELINE.duskEnd), stats: this.stats }); }
  }
  toDawn() {
    this.state = 'dawn'; this.dawnT = 0; this.player.enabled = true; this.t = TIMELINE.end;
    for (const e of this.entities) if (e.alive) { this.audio.scream(e.pos.clone().setY(e.pos.y + 1.5), 0.9, 0.35); e.kill(); }
    this.exposure = 0; this.charging = null; this.pre = null; if (this.panel) this.closePanel(); if (this.hidden) this.unhide();
    for (let i = 0; i < 8; i++) this.sched.after(1.5 + i * 0.7, () => this.audio.bird(new THREE.Vector3(rand(-6, 22), 3, rand(-8, -2))));
    this.audio.bell(this.house.clocks[0].pos, 6);
    this.music.setMode('dawn');
    this.hooks.hint('6 h. Le jour se lève.', 5);
  }
  updateDawn(dt) {
    this.dawnT += dt;
    this.player.update(dt, this.audio);
    this.exposure = Math.max(0, this.exposure - dt);
    // le ciel continue de s'éclaircir, l'horloge reste à 6 h 00
    this.skyT = TIMELINE.end + this.dawnT * 3;
    if (this.dawnT > 9 && this.state === 'dawn') { this.state = 'won'; this.player.enabled = false; this.hooks.won({ stats: this.stats, dark: fmtDur(this.stats.dark), notes: this.read.size, diff: this.D.name }); }
  }
  titleCam(dt) {
    this._tc = (this._tc || 0) + dt;
    const k = this._tc * 0.04;
    this.t = 22;
    this.camera.position.set(9.6 - Math.sin(k) * 0.8, 1.55, 4.9 - Math.cos(k * 0.7) * 0.4);
    this.camera.rotation.set(-0.06, 0.66 + Math.sin(k * 0.8) * 0.12, 0, 'YXZ');
    this.light.updateSky(this.t, TIMELINE, this.renderer);
    if (this.music.ready) this.music.setMode('title');
  }
}
function fmtDur(s) { s = Math.max(0, s); const mins = Math.floor(s / 60), sec = Math.floor(s % 60); return `${mins} min ${String(sec).padStart(2, '0')} s`; }
