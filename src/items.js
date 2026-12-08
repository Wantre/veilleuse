import * as THREE from 'three';
import { patchMaterial } from './lighting.js';
import { rand, pick, shuffle, clamp, lerp } from './util.js';

/* Objets à trouver : piles, allumettes, bougies, fusibles, notes, clé. Positions tirées au sort à chaque nuit. */
const SURF = {
  cuisine: [[11.5, 0.9, 0.4], [14.3, 0.9, 0.42], [15.6, 0.9, 1.5], [15.6, 0.9, 3.6], [13.0, 0.76, 3.0]],
  salon: [[6.95, 0.55, 0.42], [10.3, 0.6, 5.6]],
  sam: [[6.2, 0.76, 10.45], [7.8, 0.76, 9.95], [4.3, 0.9, 10.75]],
  couloir: [[10.2, 0.8, 7.75]],
  entree: [[3.75, 0.85, 5.2], [3.75, 0.5, 0.5]],
  sdb: [[3.7, 0.82, 9.62]],
  buanderie: [[12.9, 0.85, 11.6], [10.28, 0.95, 9.6]],
  palier: [[0.26, 3.45, 5.66]],
  chambre: [[4.25, 3.55, 1.35], [4.25, 3.55, 4.05], [8.05, 3.85, 5.62]],
  bureau: [[15.5, 3.76, 3.25], [11.4, 3.45, 5.3], [10.26, 3.44, 3.4]],
  couloirH: [[14.6, 3.9, 7.75]],
  sdbH: [[5.7, 3.82, 9.8]],
  enfant: [[9.2, 3.45, 11.7], [12.95, 3.5, 9.65]],
  cave: [[13.0, -1.7, 11.65], [12.6, -2.22, 7.0], [9.2, -2.26, 9.2]],
};
const KEY_SPOTS = [
  { id: 'boite', clue: 'dans la boîte à musique de Lucie', pos: [12.72, 3.56, 10.02] },
  { id: 'cheval', clue: 'sous le cheval à bascule', pos: [14.05, 3.0, 11.0] },
  { id: 'cheminee', clue: 'dans le seau à charbon, près de la cheminée', pos: [4.75, 0.06, 5.25] },
  { id: 'tiroir', clue: 'au fond du tiroir à couverts de la cuisine', pos: [12.3, 0.9, 0.32] },
];
export const NOTES = [
  { id: 'n1', title: 'Un dessin d\'enfant', at: [[12.95, 3.5, 9.65], [9.2, 3.45, 11.7]], text: () => 'Une maison, des fenêtres jaunes, une petite fille qui tient une lampe. Au crayon, tout autour, des formes grises sans visage. En bas, d\'une écriture qui penche : « Maman dit que les ombres ont peur de la lumière. Moi je laisse la veilleuse. »' },
  { id: 'n2', title: 'Le calendrier de la cuisine', at: [[11.09, 1.42, 4.28]], wall: true, text: () => 'Jeudi : électricien (encore). Le disjoncteur saute toutes les nuits. Racheter des fusibles. NE PAS laisser Lucie descendre à la cave.' },
  { id: 'n3', title: 'Journal d\'Hélène, 12 novembre', at: [[15.5, 3.76, 3.25], [11.4, 3.45, 5.3]], text: () => 'Lucie dit qu\'il y a quelqu\'un dans le couloir quand la lumière s\'éteint. Qu\'il attend. Qu\'il ne bouge que quand on ne le regarde pas. Je lui ai appris la règle, comme ma mère me l\'avait apprise : reste dans la lumière. Toujours.' },
  { id: 'n4', title: 'Journal d\'Hélène, 14 novembre', at: [[4.25, 3.55, 1.35], [8.05, 3.85, 5.62]], text: (k) => `Troisième nuit sans dormir. Les ampoules grillent toutes seules, une par une, comme si on les choisissait. J'ai acheté des bougies, des piles, des fusibles. J'ai caché la clé de la porte ${k.clue}, pour que Lucie ne sorte pas la nuit. Si je ne reviens pas, prends-la et pars.` },
  { id: 'n5', title: 'Un mot punaisé', at: [[13.0, -1.7, 11.65], [9.2, -2.26, 9.2]], text: () => 'Si tu lis ceci, ne descends pas sans lumière. Ils ne supportent pas la lumière, mais ils savent l\'éteindre. Ils apprennent nos voix. Ils imitent nos pas. Si tu entends quelqu\'un t\'appeler depuis une pièce noire, ce n\'est pas moi.' },
  { id: 'n6', title: 'Une coupure de journal', at: [[10.3, 0.6, 5.6], [3.75, 0.85, 5.2]], text: () => 'DISPARITION AU CHEMIN DES SAULES. Une mère et sa fille de sept ans restent introuvables. Les voisins affirment que toutes les lumières de la maison sont restées allumées pendant trois jours. Le compteur, lui, était coupé.' },
  { id: 'n7', title: 'Sous l\'oreiller', at: [[6.75, 3.5, 11.05]], text: () => 'Maman, si tu reviens et que tu me trouves pas, allume ma veilleuse. Je t\'attendrai dans la lumière. C\'est promis. — Lucie' },
];
const LABELS = { pile: 'des piles', allumettes: 'une boîte d\'allumettes', bougie: 'une bougie', fusible: 'un fusible', note: 'une note', cle: 'une clé', torche: 'une lampe torche' };

function noteTex(seed) {
  const c = document.createElement('canvas'); c.width = 128; c.height = 160; const g = c.getContext('2d');
  g.fillStyle = '#d9ceb4'; g.fillRect(0, 0, 128, 160);
  g.strokeStyle = 'rgba(40,30,40,0.7)'; g.lineWidth = 1.2;
  for (let y = 22; y < 150; y += 11) { g.beginPath(); let x = 12; g.moveTo(x, y); while (x < 112 - (y * seed % 30)) { x += 4 + Math.random() * 6; g.lineTo(x, y + Math.sin(x * 0.7) * 1.5); } g.stroke(); }
  g.fillStyle = 'rgba(90,60,30,0.25)'; g.beginPath(); g.arc(90, 120, 18, 0, 7); g.fill();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
const std = (o) => patchMaterial(new THREE.MeshStandardMaterial(o));
let GLINT;
function glintMat() {
  if (GLINT) return GLINT;
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,240,210,1)'); gr.addColorStop(0.25, 'rgba(255,220,170,0.4)'); gr.addColorStop(1, 'rgba(255,200,150,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64); g.fillRect(30, 0, 4, 64); g.fillRect(0, 30, 64, 4);
  GLINT = new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 });
  return GLINT;
}
function meshFor(type, seed) {
  const g = new THREE.Group();
  const M = (geo, mat, y = 0) => { const m = new THREE.Mesh(geo, mat); m.position.y = y; m.castShadow = true; g.add(m); return m; };
  if (type === 'pile') { for (const dx of [-0.016, 0.016]) { const m = M(new THREE.CylinderGeometry(0.013, 0.013, 0.05, 10), std({ color: 0x1f3a2a, roughness: 0.4, metalness: 0.3 }), 0.013); m.rotation.z = Math.PI / 2; m.position.x = dx * 0; m.position.z = dx; } }
  else if (type === 'allumettes') { M(new THREE.BoxGeometry(0.055, 0.016, 0.036), std({ color: 0xb8401c, roughness: 0.8 }), 0.008); M(new THREE.BoxGeometry(0.056, 0.004, 0.02), std({ color: 0x2a2018, roughness: 1 }), 0.017); }
  else if (type === 'bougie') { M(new THREE.CylinderGeometry(0.018, 0.02, 0.12, 12), std({ color: 0xe8dcc0, roughness: 0.6 }), 0.06); const w = M(new THREE.CylinderGeometry(0.002, 0.002, 0.015, 4), std({ color: 0x111111 }), 0.127); w.castShadow = false; }
  else if (type === 'fusible') { M(new THREE.CylinderGeometry(0.012, 0.012, 0.035, 10), std({ color: 0xeeeae0, roughness: 0.3 }), 0.012).rotation.z = Math.PI / 2; for (const dx of [-0.02, 0.02]) { const c = M(new THREE.CylinderGeometry(0.013, 0.013, 0.008, 10), std({ color: 0xa8a8a0, metalness: 0.9, roughness: 0.3 }), 0.012); c.rotation.z = Math.PI / 2; c.position.x = dx; } }
  else if (type === 'note') { const p = M(new THREE.PlaneGeometry(0.15, 0.19), std({ map: noteTex(seed), roughness: 0.95, side: THREE.DoubleSide }), 0.003); p.rotation.x = -Math.PI / 2; p.rotation.z = rand(-0.5, 0.5); p.castShadow = false; }
  else if (type === 'cle') { const brass = std({ color: 0x9a7a3a, metalness: 0.9, roughness: 0.35 }); M(new THREE.BoxGeometry(0.07, 0.004, 0.009), brass, 0.003); const r = M(new THREE.TorusGeometry(0.014, 0.004, 6, 12), brass, 0.003); r.rotation.x = Math.PI / 2; r.position.x = -0.045; M(new THREE.BoxGeometry(0.012, 0.004, 0.016), brass, 0.003).position.x = 0.03; }
  else if (type === 'torche') { const b = M(new THREE.CylinderGeometry(0.02, 0.02, 0.15, 12), std({ color: 0x1a1a1a, roughness: 0.5, metalness: 0.4 }), 0.02); b.rotation.z = Math.PI / 2; const h = M(new THREE.CylinderGeometry(0.03, 0.022, 0.05, 12), std({ color: 0x8a8a86, metalness: 0.9, roughness: 0.3 }), 0.02); h.rotation.z = Math.PI / 2; h.position.x = 0.09; }
  const sp = new THREE.Sprite(glintMat().clone()); sp.scale.setScalar(0.09); sp.position.y = 0.05; g.add(sp); g.userData.glint = sp;
  return g;
}

export class Items {
  constructor(scene, house) {
    this.scene = scene; this.house = house; this.list = []; this.group = new THREE.Group(); scene.add(this.group);
    // boîte à musique de Lucie (objet fixe, source sonore)
    const mb = new THREE.Group(); const wd = std({ color: 0x6a3a24, roughness: 0.5 });
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.07, 0.09), wd); b.position.y = 0.035; mb.add(b);
    const lid = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.012, 0.09), wd); lid.position.set(0, 0.075, -0.04); lid.rotation.x = -1.1; lid.geometry.translate(0, 0, 0.045); mb.add(lid);
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.012, 8, 6), std({ color: 0xe0d8c8, roughness: 0.3 })); ball.position.y = 0.085; mb.add(ball);
    mb.position.set(12.72, 3.5, 10.02); scene.add(mb); this.musicBox = { g: mb, pos: new THREE.Vector3(12.72, 3.6, 10.02) };
    // lampe torche (au bout du bras)
    this.torch = new THREE.SpotLight(0xfff0d8, 0, 16, 0.4, 0.5, 1.1); this.torch.castShadow = false;
    this.torchTarget = new THREE.Object3D(); this.torch.target = this.torchTarget;
    // faisceau visible (cône additif)
    const cg = new THREE.ConeGeometry(1.3, 6, 24, 1, true); cg.translate(0, -3, 0); cg.rotateX(Math.PI / 2);
    this.beam = new THREE.Mesh(cg, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
      uniforms: { uI: { value: 0 }, uT: { value: 0 } },
      vertexShader: 'varying vec3 vP; varying vec3 vN; varying vec3 vV; void main(){ vP = position; vec4 w = modelMatrix*vec4(position,1.0); vN = normalize(mat3(modelMatrix)*normal); vV = normalize(cameraPosition - w.xyz); gl_Position = projectionMatrix*viewMatrix*w; }',
      fragmentShader: 'uniform float uI,uT; varying vec3 vP; varying vec3 vN; varying vec3 vV; float h(vec2 p){ return fract(sin(dot(p,vec2(12.9,78.2)))*43758.5); } void main(){ float d = clamp(-vP.z/6.0,0.0,1.0); float core = pow(abs(dot(vN,vV)),3.0); float dust = 0.75+0.25*h(floor(vP.xy*40.0)+floor(uT*3.0)); float a = (1.0-d)*(1.0-d)*smoothstep(0.0,0.08,d)*core*dust*uI*0.035; gl_FragColor = vec4(vec3(1.0,0.93,0.8)*a,1.0); }' }));
    this.beam.renderOrder = 7; this.beam.frustumCulled = false;
    // bougies : deux lumières partagées entre les bougies allumées les plus proches
    this.candleLights = [0, 1].map(() => { const l = new THREE.PointLight(0xffa850, 0, 3.4, 2); scene.add(l); return l; });
    this.candles = [];
    const fc = document.createElement('canvas'); fc.width = 32; fc.height = 64; const fg = fc.getContext('2d');
    const gr = fg.createRadialGradient(16, 44, 1, 16, 40, 22); gr.addColorStop(0, 'rgba(255,250,220,1)'); gr.addColorStop(0.35, 'rgba(255,190,90,0.9)'); gr.addColorStop(1, 'rgba(255,120,30,0)');
    fg.fillStyle = gr; fg.beginPath(); fg.ellipse(16, 38, 9, 24, 0, 0, 7); fg.fill();
    this.flameMat = new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(fc), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  }
  attachTorch(cam) {
    this.torch.position.set(0.18, -0.22, 0.05); cam.add(this.torch); this.torchTarget.position.set(0.05, -0.12, -3); cam.add(this.torchTarget);
    this.beam.position.set(0.18, -0.22, 0.0); cam.add(this.beam);
  }
  /* nouvelle nuit : tout est replacé au hasard */
  setup(diff) {
    for (const it of this.list) { this.group.remove(it.g); this.free(it.g); }
    // les bougies posées la nuit précédente disparaissent aussi de la liste des choses à utiliser
    this.house.interact = this.house.interact.filter((x) => x.type !== 'item' && x.type !== 'candle');
    this.list = [];
    for (const c of this.candles) { this.scene.remove(c.g); this.free(c.g); } this.candles = [];
    const free = shuffle(Object.entries(SURF).flatMap(([room, ps]) => ps.map((p) => ({ room, p }))));
    const used = new Set();
    const take = (pref) => { const i = free.findIndex((f) => !used.has(f.p.join()) && (!pref || pref.includes(f.room))); if (i < 0) return null; used.add(free[i].p.join()); return free[i].p; };
    this.key = pick(KEY_SPOTS);
    // notes à leur place narrative
    for (const n of NOTES) { const p = pick(n.at); used.add(p.join()); this.add('note', p, { note: n }); }
    this.add('cle', this.key.pos, {}); used.add(this.key.pos.join());
    this.add('torche', take(['cuisine', 'entree']) || [11.5, 0.9, 0.4]);
    const n = { leger: [6, 3, 5, 3], cauchemar: [4, 2, 4, 2], terreur: [3, 1, 3, 2] }[diff] || [4, 2, 4, 2];
    for (let i = 0; i < n[0]; i++) { const p = take(); p && this.add('pile', p); }
    for (let i = 0; i < n[1]; i++) { const p = take(i === 0 ? ['cuisine', 'salon', 'sam'] : null); p && this.add('allumettes', p); }
    for (let i = 0; i < n[2]; i++) { const p = take(i < 2 ? ['sam', 'salon', 'cuisine', 'entree'] : null); p && this.add('bougie', p); }
    for (let i = 0; i < n[3]; i++) { const p = take(i === 0 ? ['cave', 'buanderie'] : ['bureau', 'buanderie', 'cave']); p && this.add('fusible', p); }
  }
  add(type, p, extra = {}) {
    const g = meshFor(type, this.list.length + 1); g.position.set(p[0], p[1] + 0.001, p[2]);
    g.rotation.y = rand(0, Math.PI * 2);
    if (extra.note && extra.note.wall) { g.rotation.set(0, 0, -Math.PI / 2); g.userData.glint.position.set(0.05, 0, 0); }
    this.group.add(g);
    const it = { type, g, pos: g.position.clone().setY(g.position.y + 0.05), phase: rand(0, 10), taken: false, ...extra };
    this.list.push(it);
    this.house.interact.push({ type: 'item', item: it, pos: it.pos });
    return it;
  }
  label(it) { return it.type === 'note' ? 'Lire : ' + it.note.title.toLowerCase() : 'Prendre ' + LABELS[it.type]; }
  /* libère la mémoire graphique d'un objet retiré (textures partagées : reflet, flamme, conservées) */
  free(g) {
    const keep = new Set([GLINT && GLINT.map, this.flameMat && this.flameMat.map]);
    g.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) { if (o.material.map && !keep.has(o.material.map)) o.material.map.dispose(); o.material.dispose(); } });
  }
  take(it) { it.taken = true; this.group.remove(it.g); this.free(it.g); this.house.interact = this.house.interact.filter((x) => x.item !== it); }
  /* bougie posée */
  placeCandle(pos, room) {
    const src = meshFor('bougie', 1), body = src.children[0]; src.remove(body); this.free(src);
    const g = new THREE.Group(); g.add(body); body.position.y = 0.06;
    const fl = new THREE.Sprite(this.flameMat.clone()); fl.scale.set(0.035, 0.07, 1); fl.position.y = 0.155; g.add(fl);
    g.position.copy(pos); this.scene.add(g);
    const c = { g, fl, pos: pos.clone(), room, life: 75, lit: 1, gust: 0 }; this.candles.push(c);
    this.house.interact.push({ type: 'candle', candle: c, pos: c.pos.clone().setY(c.pos.y + 0.12) });
    return c;
  }
  candleLight(p) { // lumière des bougies au point p (0..1)
    let best = 0;
    for (const c of this.candles) { if (c.lit < 0.2) continue; const d = c.pos.distanceTo(p); if (d < 2.2) best = Math.max(best, c.lit * clamp(1 - (d - 0.6) / 1.6)); }
    return best;
  }
  update(dt, t, cam, playerPos, maskFn) {
    // reflets discrets sur les objets à ramasser
    for (const it of this.list) {
      if (it.taken) continue;
      const sp = it.g.userData.glint, d = it.pos.distanceTo(cam.position);
      const k = Math.max(0, Math.sin(t * 1.7 + it.phase)) ** 12;
      sp.material.opacity = d < 6 ? k * 0.55 * clamp((6 - d) / 3) : 0;
    }
    // bougies : vacillement, consumation, courants d'air
    for (const c of this.candles) {
      if (c.lit > 0) { c.life -= dt; if (c.life <= 0) c.lit = 0; }
      if (c.gust > 0) { c.gust -= dt; c.lit = Math.max(0, c.lit - dt * 0.6); if (c.gust <= 0 && c.lit < 0.5) c.lit = 0; else if (c.gust <= 0) c.lit = 1; }
      const f = c.lit > 0 ? 0.85 + Math.sin(t * 13 + c.pos.x * 7) * 0.08 + Math.sin(t * 23.7 + c.pos.z) * 0.06 + (Math.random() - 0.5) * 0.06 : 0;
      c.flick = f * c.lit;
      c.fl.visible = c.lit > 0.02; c.fl.scale.set(0.035 * (0.8 + f * 0.3), 0.07 * (0.6 + f * 0.5) * (0.5 + c.lit * 0.5), 1);
      c.fl.material.opacity = clamp(c.lit * 1.2);
      c.g.children[0].scale.y = clamp(0.3 + c.life / 75 * 0.7, 0.3, 1); c.fl.position.y = 0.04 + 0.11 * c.g.children[0].scale.y + 0.045;
    }
    const lit = this.candles.filter((c) => c.lit > 0.02).sort((a, b) => a.pos.distanceTo(playerPos) - b.pos.distanceTo(playerPos));
    this.candleLights.forEach((l, i) => {
      const c = lit[i];
      if (!c) { l.intensity = 0; maskFn(i, null); return; }
      l.position.copy(c.pos).y += 0.2; l.intensity = 2.6 * c.flick; maskFn(i, c.room);
    });
  }
}
