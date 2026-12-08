import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { M } from './materials.js';
import { patchMaterial } from './lighting.js';
import { rand, clamp } from './util.js';

export const LV = { C: -2.7, G: 0, U: 3.0 };
const H = { C: 2.5, G: 2.8, U: 2.7 };
const WT = 0.07; // demi-épaisseur de mur
/* escaliers : rampe lisse (pas de marche à marche pour la collision) */
export const STAIRS = {
  main: { x0: 0, x1: 1.32, z0: 1.2, z1: 5.7, y0: 0, y1: 3.0 },          // entrée -> palier, monte vers +z, 1,25 m de passage
  cave: { x0: 14.62, x1: 16, z0: 7.6, z1: 10.8, y0: -2.7, y1: 0 },     // cave -> buanderie, monte vers +z, 1,31 m de passage
};
export const stairH = (S, z) => S.y0 + clamp((z - S.z0) / (S.z1 - S.z0)) * (S.y1 - S.y0);

/* ---------- pièces ---------- */
const wpE = () => M.wp('damask', '#6f6a4c', '#3b3722');
export const ROOM_DEFS = [
  { id: 'entree', name: "l'entrée", lvl: 'G', box: [0, 0, 4, 6], wall: wpE, floor: () => M.tiles('#8a4e32', '#cdbb98', 10, '#5a4a3a'), bulb: [2.6, 2.3, 3.0], lamp: 'pendant', sw: [3.35, 1.2, 6, -1, 'z'], ceilHole: [0, 1.2, 1.32, 5.7] },
  { id: 'salon', name: 'le salon', lvl: 'G', box: [4, 0, 11, 6], wall: () => M.wp('damask', '#87665a', '#55362e'), floor: () => M.parquet('#6b4426'), bulb: [7.5, 2.2, 3.0], lamp: 'pendant', sw: [8.3, 1.2, 6, -1, 'z'] },
  { id: 'cuisine', name: 'la cuisine', lvl: 'G', box: [11, 0, 16, 6], wall: () => M.wp('tile', '#cbbf9f', '#7a705c', '#3c5a5a'), floor: () => M.tiles('#d6cdb8', '#2a2926', 8, '#9a927f'), bulb: [13.5, 2.7, 3.0], lamp: 'dome', sw: [12.15, 1.2, 6, -1, 'z'] },
  { id: 'couloir', name: 'le couloir', lvl: 'G', box: [0, 6, 8, 8], wall: () => M.wp('stripes', '#5d6957', '#3a4434', '#7a3a2a'), floor: () => M.parquet('#5a3a22'), bulb: [4, 2.7, 7], lamp: 'dome', sw: [6.4, 1.2, 6, 1, 'z'] },
  { id: 'couloirE', name: 'le fond du couloir', lvl: 'G', box: [8, 6, 16, 8], wall: () => M.wp('stripes', '#5d6957', '#3a4434', '#7a3a2a'), floor: () => M.parquet('#5a3a22'), bulb: [12, 2.7, 7], lamp: 'dome', sw: [9.0, 1.2, 6, 1, 'z'] },
  { id: 'sdb', name: 'la salle de bain', lvl: 'G', box: [0, 8, 4, 12], wall: () => M.wp('tile', '#a8b8b2', '#5c6a66', '#2e4a50'), floor: () => M.tiles('#e2ded3', null, 14, '#8f8b80'), bulb: [2, 2.35, 10], lamp: 'bare', sw: [2.75, 1.2, 8, 1, 'z'] },
  { id: 'sam', name: 'la salle à manger', lvl: 'G', box: [4, 8, 10, 12], wall: () => M.wp('stripes', '#6c5a3d', '#463620', '#7d2a1a'), floor: () => M.parquet('#6b4426'), bulb: [7, 2.1, 10], lamp: 'chandelier', sw: [7.75, 1.2, 8, 1, 'z'] },
  { id: 'buanderie', name: 'la buanderie', lvl: 'G', box: [10, 8, 16, 12], wall: () => M.wp('paint', '#7d786a', '#000'), floor: () => M.tiles('#7a776e', '#6a675e', 6, '#4a4840'), bulb: [12.5, 2.3, 10], lamp: 'bare', sw: [12.25, 1.2, 8, 1, 'z'], floorHole: [14.62, 8.2, 16, 10.8] },
  { id: 'palier', name: 'le palier', lvl: 'U', box: [0, 0, 4, 6], wall: wpE, floor: () => M.parquet('#5a3a22'), bulb: [2.6, 5.25, 3.2], lamp: 'pendant', sw: [4, 4.2, 4.5, -1, 'x'], floorHole: [0, 1.2, 1.32, 5.7] },
  { id: 'chambre', name: 'la chambre', lvl: 'U', box: [4, 0, 10, 6], wall: () => M.wp('damask', '#4e5a68', '#2b3440'), floor: () => M.parquet('#6b4426'), bulb: [7, 5.2, 3], lamp: 'pendant', sw: [7.25, 4.2, 6, -1, 'z'] },
  { id: 'bureau', name: 'le bureau', lvl: 'U', box: [10, 0, 16, 6], wall: () => M.wp('stripes', '#6a5f4a', '#3a3326', '#5a4a2a'), floor: () => M.parquet('#4e3320'), bulb: [13, 5.62, 3], lamp: 'dome', sw: [13.25, 4.2, 6, -1, 'z'] },
  { id: 'couloirH', name: "le couloir de l'étage", lvl: 'U', box: [0, 6, 8, 8], wall: () => M.wp('stripes', '#5d6957', '#3a4434', '#7a3a2a'), floor: () => M.parquet('#5a3a22'), bulb: [5.2, 5.62, 7], lamp: 'dome', sw: [5.0, 4.2, 6, 1, 'z'] },
  { id: 'couloirHE', name: "le bout du couloir de l'étage", lvl: 'U', box: [8, 6, 16, 8], wall: () => M.wp('stripes', '#5d6957', '#3a4434', '#7a3a2a'), floor: () => M.parquet('#5a3a22'), bulb: [12, 5.62, 7], lamp: 'dome', sw: [11.6, 4.2, 6, 1, 'z'] },
  { id: 'sdbH', name: "la salle d'eau", lvl: 'U', box: [0, 8, 6, 12], wall: () => M.wp('tile', '#a8b8b2', '#5c6a66', '#2e4a50'), floor: () => M.tiles('#e2ded3', null, 14, '#8f8b80'), bulb: [3, 5.3, 10], lamp: 'bare', sw: [3.25, 4.2, 8, 1, 'z'] },
  { id: 'enfant', name: "la chambre d'enfant", lvl: 'U', box: [6, 8, 16, 12], wall: () => M.wp('kids', '#a6b4bc', '#efe6c4', '#6f8796'), floor: () => M.parquet('#7a5634'), bulb: [11, 5.2, 10], lamp: 'lantern', sw: [10.25, 4.2, 8, 1, 'z'] },
  { id: 'cave', name: 'la cave', lvl: 'C', box: [8, 6, 16, 12], wall: () => M.concrete(), floor: () => M.concrete(), bulb: [11.5, -0.75, 9], lamp: 'bare', sw: [16, -1.5, 7.3, -1, 'x'], ceilHole: [14.62, 8.2, 16, 10.8], cellar: true },
];

/* ---------- ouvertures : axe 'z' = mur à z=at le long de x ; 'x' = mur à x=at le long de z ---------- */
const O = (lvl, axis, at, a0, a1, b0, b1, type, leaf) => ({ lvl, axis, at, a0, a1, b0, b1, type, leaf });
export const OPENINGS = [
  O('G', 'z', 0, 2, 3, 0, 2.2, 'front'),
  O('G', 'x', 8, 6, 8, 0, 9, 'arch'), O('U', 'x', 8, 6, 8, 0, 9, 'arch'),
  O('G', 'z', 0, 5, 6.6, 0.85, 2.25, 'win'), O('G', 'z', 0, 8.4, 10, 0.85, 2.25, 'win'),
  O('G', 'z', 0, 12.6, 14.4, 1.0, 2.2, 'win'), O('G', 'x', 16, 2, 3.6, 1.0, 2.2, 'win'),
  O('G', 'x', 0, 2.2, 3.2, 1.7, 2.55, 'win'),
  O('G', 'z', 6, 2, 3, 0, 2.15, 'door'), O('G', 'x', 4, 2.4, 3.6, 0, 2.2, 'door'),
  O('G', 'z', 6, 7, 7.9, 0, 2.05, 'door', 1), O('G', 'x', 11, 3, 3.9, 0, 2.05, 'door'),
  O('G', 'z', 6, 12.5, 13.4, 0, 2.05, 'door', 1),
  O('G', 'z', 8, 1.5, 2.4, 0, 2.05, 'door', -1), O('G', 'z', 8, 6.5, 7.4, 0, 2.05, 'door', -1), O('G', 'z', 8, 11, 11.9, 0, 2.05, 'door', -1),
  O('G', 'x', 10, 10, 10.9, 0, 2.05, 'door', -1),
  O('G', 'z', 12, 1.5, 2.4, 1.4, 2.1, 'win'), O('G', 'z', 12, 6, 8, 0.9, 2.2, 'win'), O('G', 'z', 12, 11, 12.4, 1.2, 2.1, 'win'),
  O('G', 'x', 0, 6.6, 7.4, 1.2, 2.0, 'win'), O('G', 'x', 16, 6.6, 7.4, 1.2, 2.0, 'win'),
  O('U', 'z', 0, 2, 3, 0.5, 2.2, 'win'), O('U', 'z', 0, 6, 8, 0.9, 2.2, 'win'), O('U', 'z', 0, 12, 14, 0.9, 2.2, 'win'), O('U', 'x', 16, 2, 4, 0.9, 2.2, 'win'),
  O('U', 'z', 6, 0, 4, 0, 2.7, 'arch'),
  O('U', 'z', 6, 6, 6.9, 0, 2.05, 'door', 1), O('U', 'z', 6, 12, 12.9, 0, 2.05, 'door', 1),
  O('U', 'z', 8, 2, 2.9, 0, 2.05, 'door', -1), O('U', 'z', 8, 9, 9.9, 0, 2.05, 'door', -1),
  O('U', 'z', 12, 2, 3, 1.3, 2.1, 'win'), O('U', 'z', 12, 9.5, 11, 0.9, 2.2, 'win'), O('U', 'x', 16, 9.5, 10.8, 0.9, 2.2, 'win'),
  O('U', 'x', 16, 6.6, 7.4, 1.2, 2.0, 'win'), O('U', 'x', 0, 6.6, 7.4, 1.2, 2.0, 'win'),
];

/* ---------- constructeur fusionné ---------- */
class Builder {
  constructor() { this.groups = new Map(); this.resolve = null; }
  add(geom, mat, cast = true) {
    // regroupé par matériau ET par pièce : une pièce invisible n'est pas dessinée (culling par portail)
    const room = this.resolve ? this.resolve(geom) : 'shared';
    const k = mat.uuid + (cast ? 'c' : 'n') + room;
    if (!this.groups.has(k)) this.groups.set(k, { mat, cast, list: [], room });
    const g = geom.index ? geom.toNonIndexed() : geom;
    for (const a of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(a)) g.deleteAttribute(a);
    // grande pièce de maçonnerie (mur traversant, dalle) : découpée triangle par triangle, chaque face va à la pièce qu'elle borde
    this.groups.get(k).list.push(g);
  }
  split(g, mat, cast) {
    const P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv, by = new Map();
    for (let t = 0; t < P.count; t += 3) {
      const key = this.resolveTri(P, N, t);
      if (!by.has(key)) by.set(key, []); by.get(key).push(t);
    }
    for (const [room, tris] of by) {
      const ng = new THREE.BufferGeometry(), pos = new Float32Array(tris.length * 9), nor = new Float32Array(tris.length * 9), uv = U ? new Float32Array(tris.length * 6) : null;
      tris.forEach((t, j) => { for (let v = 0; v < 3; v++) { const i = t + v, o = (j * 3 + v); pos.set([P.getX(i), P.getY(i), P.getZ(i)], o * 3); nor.set([N.getX(i), N.getY(i), N.getZ(i)], o * 3); if (uv) uv.set([U.getX(i), U.getY(i)], o * 2); } });
      ng.setAttribute('position', new THREE.BufferAttribute(pos, 3)); ng.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); if (uv) ng.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      const k = mat.uuid + (cast ? 'c' : 'n') + room;
      if (!this.groups.has(k)) this.groups.set(k, { mat, cast, list: [], room, split: true });
      this.groups.get(k).list.push(ng);
    }
  }
  build(parent, chunks) {
    // ce qui a été ajouté avant que les pièces existent (murs, sols) est redécoupé maintenant
    if (this.resolveTri) for (const [k, gr] of [...this.groups]) if (gr.room === 'shared' && !gr.split) { this.groups.delete(k); for (const g of gr.list) this.split(g, gr.mat, gr.cast); }
    for (const { mat, cast, list, room } of this.groups.values()) {
      const m = new THREE.Mesh(mergeGeometries(list), mat);
      m.castShadow = cast; m.receiveShadow = true; m.matrixAutoUpdate = false; m.updateMatrix();
      m.userData.cullRoom = room; parent.add(m); chunks && chunks.push(m);
    }
  }
}
function worldUV(g, su = 1, sv = 1, wall = null) {
  const p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), nx = Math.abs(n.getX(i)), ny = Math.abs(n.getY(i));
    let u, v;
    if (ny > 0.5) { u = x / su; v = z / sv; }
    else if (nx > 0.5) { u = z / su; v = wall ? (y - wall[0]) / wall[1] : y / sv; }
    else { u = x / su; v = wall ? (y - wall[0]) / wall[1] : y / sv; }
    uv.setXY(i, u, v);
  }
  uv.needsUpdate = true;
  return g;
}

export class House {
  constructor(scene, quality) {
    this.scene = scene; this.quality = quality;
    this.audit = typeof location !== 'undefined' && /[?&]debug=1/.test(location.search) ? [] : null; // relevé des faces pour l'audit z-fighting (debug seulement)
    this.root = new THREE.Group(); scene.add(this.root);
    this.b = new Builder();
    this.chunks = [];
    this.colliders = []; // {x0,x1,z0,z1,y0,y1}
    this.rooms = []; this.doors = []; this.interact = []; this.clocks = []; this.spots = {};
    this.cones = []; this.rugs = []; this.props = []; this.hides = [];
    for (const d of ROOM_DEFS) this.makeRoom(d);
    // pièce d'une géométrie : son centre, poussé d'un cran du côté où regarde la face (un mur appartient à la pièce qu'il borde)
    this.b.resolve = (g) => this.roomKeyOf(g);
    this.b.resolveTri = (P, N, t) => this.roomKeyOfTri(P, N, t);
    this.exterior();
    this.stairs();
    this.furnish();
    this.b.build(this.root, this.chunks);
    this.links();
    this.tagLoose();
    // calque par pièce (1..n) ; 0 = toujours dessiné
    this.rooms.forEach((r, i) => { r.layer = i + 1; });
    for (const m of [...this.chunks, ...(this.loose || [])]) { const r = this.rooms.find((x) => x.id === m.userData.cullRoom); if (r) m.layers.set(r.layer); }
  }

  /* boîte en coins */
  box(x0, y0, z0, x1, y1, z1, mat, o = {}) {
    const g = new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0);
    g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    if (o.m) g.applyMatrix4(o.m);
    else if (this.audit) this.audit.push({ k: 'box', b: [x0, y0, z0, x1, y1, z1], mat: mat.uuid });
    worldUV(g, o.su || 1, o.sv || 1);
    this.b.add(g, mat, o.cast !== false);
    if (o.col) this.addCol(g);
    return g;
  }
  cyl(x, y0, z, r0, r1, h, mat, o = {}) {
    const g = new THREE.CylinderGeometry(r1, r0, h, o.seg || 14, 1, !!o.open);
    if (o.rz) g.rotateZ(o.rz); if (o.rx) g.rotateX(o.rx);
    g.translate(x, y0 + (o.rz || o.rx ? 0 : h / 2), z);
    if (o.m) g.applyMatrix4(o.m);
    this.b.add(g, mat, o.cast !== false);
    if (o.col) this.addCol(g);
    return g;
  }
  sphere(x, y, z, r, mat, sy = 1, o = {}) {
    const g = new THREE.SphereGeometry(r, 14, 10); g.scale(1, sy, 1); g.translate(x, y, z);
    if (o.m) g.applyMatrix4(o.m);
    this.b.add(g, mat, o.cast !== false); return g;
  }
  addCol(g, pad = 0) {
    g.computeBoundingBox(); const bb = g.boundingBox;
    this.colliders.push({ x0: bb.min.x - pad, x1: bb.max.x + pad, z0: bb.min.z - pad, z1: bb.max.z + pad, y0: bb.min.y, y1: bb.max.y });
  }
  /* meuble posé avec rotation : fn(b) reçoit une fonction box locale */
  piece(x, y, z, rot, fn, col = true) {
    const m = new THREE.Matrix4().makeRotationY(rot).setPosition(x, y, z);
    const h = this, bb = new THREE.Box3();
    const add = (g) => { g.computeBoundingBox(); bb.union(g.boundingBox); return g; };
    fn({
      box: (x0, y0, z0, x1, y1, z1, mat, o = {}) => add(h.box(x0, y0, z0, x1, y1, z1, mat, { ...o, m })),
      cyl: (cx, y0, cz, r0, r1, hh, mat, o = {}) => add(h.cyl(cx, y0, cz, r0, r1, hh, mat, { ...o, m })),
      sphere: (cx, cy, cz, r, mat, sy = 1, o = {}) => add(h.sphere(cx, cy, cz, r, mat, sy, { ...o, m })),
    });
    // tout meuble posé bloque le passage (chaises comprises) : boîte englobante légèrement rentrée
    if (col && bb.max.y - y > 0.3) this.colliders.push({ x0: bb.min.x + 0.03, x1: bb.max.x - 0.03, z0: bb.min.z + 0.03, z1: bb.max.z - 0.03, y0: bb.min.y, y1: bb.max.y });
  }

  makeRoom(d) {
    const y0 = LV[d.lvl], h = H[d.lvl], [x0, z0, x1, z1] = d.box;
    const top = d.lvl === 'G' ? 3.0 : d.lvl === 'C' ? 0 : y0 + h;
    const wm = d.wall(), wallUV = d.cellar ? null : [y0, 2.8];
    const room = {
      id: d.id, name: d.name, lvl: d.lvl, def: d,
      min: new THREE.Vector3(x0, y0 - 0.1, z0), max: new THREE.Vector3(x1, y0 + h + 0.15, z1),
      bulbPos: new THREE.Vector3(...d.bulb), color: new THREE.Color(0xffc68a), intensity: d.lamp === 'chandelier' ? 15 : d.lamp === 'bare' ? 10 : d.lamp === 'dome' ? 8 : 12,
      reach: d.reach || 8.5, on: false, alive: true, burnTimer: 0, flick: 0, flickT: 0, lightLevel: 0, dimming: 1, neighbors: [],
      floorY: y0,
    };
    // murs intérieurs avec ouvertures
    const sides = [
      ['z', z0, x0, x1, 1], ['z', z1, x0, x1, -1], ['x', x0, z0, z1, 1], ['x', x1, z0, z1, -1],
    ];
    for (const [axis, at, a0, a1, ns] of sides) {
      const ops = OPENINGS.filter((o) => o.lvl === d.lvl && o.axis === axis && Math.abs(o.at - at) < 0.01 && o.a1 > a0 && o.a0 < a1);
      let rects = [{ a0, a1, b0: y0, b1: top }];
      for (const o of ops) rects = rects.flatMap((r) => sub(r, { a0: o.a0, a1: o.a1, b0: y0 + o.b0, b1: o.type === 'arch' ? top + 1 : y0 + o.b1 }));
      for (const r of rects) this.face(axis, at + ns * WT, r, ns, wm, wallUV, d.cellar);
      // collision (les portes et arches restent ouvertes)
      let segs = [[a0, a1]];
      for (const o of ops) if (o.type === 'door' || o.type === 'arch') segs = segs.flatMap(([s0, s1]) => (o.a1 <= s0 || o.a0 >= s1) ? [[s0, s1]] : [[s0, o.a0], [o.a1, s1]].filter(([p, q]) => q - p > 0.01));
      for (const [s0, s1] of segs) {
        if (axis === 'z') this.colliders.push({ x0: s0, x1: s1, z0: at - WT, z1: at + WT, y0, y1: top });
        else this.colliders.push({ x0: at - WT, x1: at + WT, z0: s0, z1: s1, y0, y1: top });
      }
    }
    // sol et plafond (avec trémies)
    const fm = d.floor();
    for (const r of holeRects([x0, z0, x1, z1], d.floorHole)) this.hplane(r, y0, 1, fm, d.cellar ? 2 : 1.6);
    const cm = d.cellar ? M.concrete() : M.plaster();
    for (const r of holeRects([x0, z0, x1, z1], d.ceilHole)) this.hplane(r, y0 + h, -1, cm, 2);
    // corniche
    if (!d.cellar) {
      const cw = M.paint('#d8cfbb', 0.8);
      const yy = y0 + h;
      this.box(x0, yy - 0.08, z0, x1, yy, z0 + 0.1, cw, { cast: false }); this.box(x0, yy - 0.08, z1 - 0.1, x1, yy, z1, cw, { cast: false });
      // côté ouest : interrompue au droit de la trémie de l'escalier (elle flottait sous le vide et dépassait sur les marches)
      const hh = d.ceilHole && d.ceilHole[0] <= x0 + 0.1 ? d.ceilHole : null;
      if (hh) { this.box(x0, yy - 0.08, z0, x0 + 0.1, yy, hh[1], cw, { cast: false }); this.box(x0, yy - 0.08, hh[3], x0 + 0.1, yy, z1, cw, { cast: false }); }
      else this.box(x0, yy - 0.08, z0, x0 + 0.1, yy, z1, cw, { cast: false });
      this.box(x1 - 0.1, yy - 0.08, z0, x1, yy, z1, cw, { cast: false });
    }
    this.lamp(room, d);
    this.switch(room, d);
    this.rooms.push(room);
  }
  face(axis, at, r, ns, mat, wallUV, cellar) {
    const w = r.a1 - r.a0, hh = r.b1 - r.b0;
    if (w < 0.005 || hh < 0.005) return;
    const g = new THREE.PlaneGeometry(w, hh);
    if (axis === 'z') { if (ns < 0) g.rotateY(Math.PI); g.translate((r.a0 + r.a1) / 2, (r.b0 + r.b1) / 2, at); }
    else { g.rotateY(ns > 0 ? Math.PI / 2 : -Math.PI / 2); g.translate(at, (r.b0 + r.b1) / 2, (r.a0 + r.a1) / 2); }
    worldUV(g, cellar ? 2 : 1.4, cellar ? 2 : 2.8, wallUV);
    if (this.audit) this.audit.push({ k: 'face', axis, at, ns, r: { ...r }, mat: mat.uuid });
    this.b.add(g, mat, true);
  }
  hplane([x0, z0, x1, z1], y, up, mat, s) {
    const g = new THREE.PlaneGeometry(x1 - x0, z1 - z0);
    g.rotateX(up > 0 ? -Math.PI / 2 : Math.PI / 2);
    g.translate((x0 + x1) / 2, y, (z0 + z1) / 2);
    worldUV(g, s, s);
    if (this.audit) this.audit.push({ k: 'h', b: [x0, z0, x1, z1], y, up, mat: mat.uuid });
    this.b.add(g, mat, true);
  }

  lamp(room, d) {
    const [x, y, z] = d.bulb, top = LV[d.lvl] + H[d.lvl];
    const cord = M.paint('#141210', 0.9), brass = M.metal(0x8a6a3a);
    const bulbMat = patchMaterial(new THREE.MeshStandardMaterial({ color: 0xfff1d6, emissive: 0xffc070, emissiveIntensity: 0, roughness: 0.3 }));
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(d.lamp === 'bare' ? 0.045 : 0.055, 12, 8), bulbMat);
    bulb.scale.y = 1.35; bulb.position.set(x, y - 0.08, z);
    this.root.add(bulb);
    room.bulb = bulb; room.bulbMat = bulbMat;
    if (d.lamp !== 'dome') this.cyl(x, y, z, 0.006, 0.006, top - y, cord, { cast: false });
    if (d.lamp === 'pendant') {
      const shadeMat = patchMaterial(new THREE.MeshStandardMaterial({ color: 0xd8c39a, roughness: 0.8, side: THREE.DoubleSide, emissive: 0xffa850, emissiveIntensity: 0 }));
      const sh = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.3, 0.26, 20, 1, true), shadeMat);
      sh.position.set(x, y - 0.1, z); sh.castShadow = false; this.root.add(sh); room.shadeMat = shadeMat;
      this.cyl(x, top - 0.03, z, 0.05, 0.05, 0.03, brass);
    } else if (d.lamp === 'dome') {
      const domeMat = patchMaterial(new THREE.MeshStandardMaterial({ color: 0xf2e6d0, roughness: 0.5, emissive: 0xffc080, emissiveIntensity: 0, transparent: true, opacity: 0.92 }));
      const dm = new THREE.Mesh(new THREE.SphereGeometry(0.22, 20, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), domeMat);
      dm.position.set(x, top - 0.01, z); this.root.add(dm); room.shadeMat = domeMat; bulb.position.y = top - 0.1;
    } else if (d.lamp === 'chandelier') {
      this.cyl(x, y - 0.05, z, 0.03, 0.03, 0.35, brass);
      for (let i = 0; i < 5; i++) { const a = i / 5 * Math.PI * 2; this.cyl(x + Math.cos(a) * 0.22, y - 0.02, z + Math.sin(a) * 0.22, 0.02, 0.02, 0.12, brass); this.box(x + Math.cos(a) * 0.11 - 0.11, y - 0.06, z + Math.sin(a) * 0.11 - 0.01, x + Math.cos(a) * 0.11 + 0.11, y - 0.04, z + Math.sin(a) * 0.11 + 0.01, brass); }
      for (let i = 0; i < 5; i++) { const a = i / 5 * Math.PI * 2; const b2 = bulb.clone(); b2.position.set(x + Math.cos(a) * 0.22, y + 0.16, z + Math.sin(a) * 0.22); b2.scale.setScalar(0.7); this.root.add(b2); }
      bulb.position.y = y + 0.05;
    } else if (d.lamp === 'lantern') {
      const lm = patchMaterial(new THREE.MeshStandardMaterial({ color: 0xf0e4cc, roughness: 0.9, emissive: 0xffb060, emissiveIntensity: 0, transparent: true, opacity: 0.95 }));
      const lan = new THREE.Mesh(new THREE.SphereGeometry(0.24, 20, 14), lm); lan.position.set(x, y - 0.12, z); this.root.add(lan); room.shadeMat = lm;
    } else { this.cyl(x, y - 0.02, z, 0.018, 0.018, 0.05, brass, { cast: false }); }
    // cône de poussière (lumière volumétrique simulée)
    if (this.quality !== 'low' && !d.cellar || d.cellar) {
      const floor = LV[d.lvl], hh = bulb.position.y - floor;
      const cg = new THREE.ConeGeometry(d.lamp === 'bare' ? 1.3 : 1.15, hh, 28, 1, true); cg.translate(0, -hh / 2, 0);
      const cm = coneMaterial();
      const cone = new THREE.Mesh(cg, cm); cone.position.copy(bulb.position); cone.renderOrder = 5; cone.frustumCulled = true;
      this.root.add(cone); room.cone = cone; this.cones.push(cone);
      if (this.quality === 'low') cone.visible = false;
    }
  }
  switch(room, d) {
    const [x, y, z, ns, axis] = d.sw;
    const plate = new THREE.Group();
    const pm = M.porcelain();
    const p = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.13, 0.015), pm);
    const tg = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.045, 0.03), M.paint('#3a2a1c', 0.4));
    tg.position.z = 0.015; plate.add(p, tg);
    const off = WT + 0.008;
    if (axis === 'z') { plate.position.set(x, y, z + ns * off); if (ns < 0) plate.rotation.y = Math.PI; }
    else { plate.position.set(x + ns * off, y, z); plate.rotation.y = ns > 0 ? Math.PI / 2 : -Math.PI / 2; }
    this.root.add(plate);
    room.toggle = tg;
    this.interact.push({ type: 'switch', room, obj: plate, pos: plate.position.clone() });
  }

  exterior() {
    const st = M.stucco();
    for (const lvl of ['G', 'U']) {
      const y0 = lvl === 'G' ? -0.4 : 3.0, y1 = lvl === 'G' ? 3.0 : 6.2;
      const sides = [['z', 0, 0, 16, -1], ['z', 12, 0, 16, 1], ['x', 0, 0, 12, -1], ['x', 16, 0, 12, 1]];
      for (const [axis, at, a0, a1, ns] of sides) {
        const ops = OPENINGS.filter((o) => o.lvl === lvl && o.axis === axis && o.at === at && (o.type === 'win' || o.type === 'front'));
        let rects = [{ a0: a0 - WT, a1: a1 + WT, b0: y0, b1: y1 }];
        for (const o of ops) rects = rects.flatMap((r) => sub(r, { a0: o.a0, a1: o.a1, b0: LV[lvl] + o.b0, b1: LV[lvl] + o.b1 }));
        for (const r of rects) this.face(axis, at + ns * WT, r, ns, st, null, true);
        for (const o of ops) this.windowAt(o);
      }
    }
    // toit simple (évite le ciel vu d'en haut dans les ombres)
    this.box(-0.3, 6.2, -0.3, 16.3, 6.35, 12.3, M.paint('#2a201c', 1));
    // terrain
    const ground = new THREE.PlaneGeometry(260, 260); ground.rotateX(-Math.PI / 2); ground.translate(8, -0.42, 6); worldUV(ground, 6, 6);
    this.b.add(ground, M.grass(), false);
    const path = M.paint('#6d6455', 1);
    this.box(1.9, -0.42, -9, 3.1, -0.4, 0, path, { cast: false });
    this.box(1.6, -0.42, -0.9, 3.4, -0.08, -0.07, M.paint('#7a7266', 0.9)); // perron
    // arbres, haie, clôture, maison voisine
    const bark = M.wood('#2a1d14', 0.9), leaf = M.paint('#1d2a14', 1);
    const trees = [[-12, -7], [27, -9], [-9, 14], [24, 16], [-16, -18], [32, -22], [-14, 2], [30, 4], [9, 22], [-3, 24], [20, 26]];
    for (const [x, z] of trees) {
      const h = rand(4, 7);
      this.cyl(x, -0.4, z, 0.25, 0.18, h, bark);
      for (let k = 0; k < 4; k++) this.sphere(x + rand(-1.2, 1.2), -0.4 + h + rand(-0.5, 1.2), z + rand(-1.2, 1.2), rand(1.4, 2.3), leaf, 0.9);
    }
    const fence = M.wood('#3a2c20', 1);
    for (let x = -12; x <= 28; x += 0.5) this.box(x, -0.4, -12, x + 0.08, 0.6, -11.94, fence);
    this.box(-12, 0.25, -12.02, 28, 0.33, -11.92, fence);
    this.box(-12, -0.05, -12.02, 28, 0.03, -11.92, fence);
    // maison voisine au loin avec une fenêtre qui reste allumée... puis s'éteint
    this.box(-34, -0.4, -30, -20, 7, -22, M.stucco());
    const nwMat = new THREE.MeshBasicMaterial({ color: 0xffb060, fog: false });
    this.neighborWin = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 1.4), nwMat);
    this.neighborWin.position.set(-26, 2.2, -21.98); this.root.add(this.neighborWin);
    this.spots.neighbor = this.neighborWin;
  }
  windowAt(o) {
    const y0 = LV[o.lvl], b0 = y0 + o.b0, b1 = y0 + o.b1, frame = M.paint('#e4dccb', 0.55), w = o.a1 - o.a0;
    const P = (a, b, a2, b2, d0, d1, mat, opt) => o.axis === 'z' ? this.box(a, b, o.at + d0, a2, b2, o.at + d1, mat, opt) : this.box(o.at + d0, b, a, o.at + d1, b2, a2, mat, opt);
    // tableau (épaisseur du mur) tout autour de l'ouverture : sans lui, on voit dehors par la fente entre parement intérieur et extérieur
    { const rv = M.paint('#d9d0bf', 0.85), e = 0.03; P(o.a0 - e, b0 - e, o.a0, b1 + e, -WT - 0.005, WT + 0.005, rv); P(o.a1, b0 - e, o.a1 + e, b1 + e, -WT - 0.005, WT + 0.005, rv); P(o.a0, b1, o.a1, b1 + e, -WT - 0.005, WT + 0.005, rv); if (o.type !== 'front') P(o.a0, b0 - e, o.a1, b0 - 0.003, -WT - 0.005, WT + 0.005, rv); }
    if (o.type === 'front') {
      // porte d'entrée fermée à clé, vitrage haut
      const dw = M.wood('#3b2416', 0.5);
      P(o.a0, b0, o.a1, b0 + 1.35, -0.03, 0.03, dw); P(o.a0, b0 + 1.35, o.a0 + 0.12, b1, -0.03, 0.03, dw); P(o.a1 - 0.12, b0 + 1.35, o.a1, b1, -0.03, 0.03, dw); P(o.a0, b1 - 0.12, o.a1, b1, -0.03, 0.03, dw);
      P(o.a0 + 0.12, b0 + 1.35, o.a1 - 0.12, b1 - 0.12, -0.005, 0.005, M.glass(), { cast: false });
      P(o.a0 + 0.12, b0 + 0.25, o.a1 - 0.12, b0 + 0.6, 0.03, 0.05, dw);
      this.sphere(o.a1 - 0.12, b0 + 1.0, o.at + 0.06, 0.03, M.metal(0x9a7a40));
      this.interact.push({ type: 'front', pos: new THREE.Vector3((o.a0 + o.a1) / 2, b0 + 1.1, o.at + 0.08) });
    } else {
      P(o.a0 + 0.02, b0 + 0.02, o.a1 - 0.02, b1 - 0.02, -0.004, 0.004, M.glass(), { cast: false });
      const am = (o.a0 + o.a1) / 2, bm = (b0 + b1) / 2;
      P(am - 0.025, b0, am + 0.025, b1, -0.03, 0.03, frame);
      if (b1 - b0 > 0.9) P(o.a0, bm + 0.15 - 0.02, o.a1, bm + 0.15 + 0.02, -0.03, 0.03, frame);
      P(o.a0, b0, o.a1, b0 + 0.05, -0.04, 0.04, frame); P(o.a0, b1 - 0.05, o.a1, b1, -0.04, 0.04, frame);
      P(o.a0, b0, o.a0 + 0.05, b1, -0.04, 0.04, frame); P(o.a1 - 0.05, b0, o.a1, b1, -0.04, 0.04, frame);
      // appui intérieur
      const sideIn = (o.axis === 'z' ? (o.at === 0 ? 1 : -1) : (o.at === 0 ? 1 : -1));
      P(o.a0 - 0.08, b0 - 0.04, o.a1 + 0.08, b0, sideIn > 0 ? 0 : -0.2, sideIn > 0 ? 0.2 : 0, frame);
      // rideaux
      if (w > 0.9 && o.b0 < 1.2) {
        const cm = M.fabric(o.lvl === 'U' ? '#5a2e2e' : '#6a5a3a', 1);
        for (const s of [-1, 1]) {
          const cw = 0.42, g = new THREE.PlaneGeometry(cw, b1 - b0 + 0.35, 12, 1);
          const pos = g.attributes.position; for (let i = 0; i < pos.count; i++) pos.setZ(i, Math.sin(pos.getX(i) * 28) * 0.03);
          g.computeVertexNormals();
          const a = s < 0 ? o.a0 - 0.12 : o.a1 + 0.12, d = sideIn * 0.16;
          if (o.axis === 'z') { if (sideIn < 0) g.rotateY(Math.PI); g.translate(a, (b0 + b1) / 2 + 0.08, o.at + d); }
          else { g.rotateY(sideIn > 0 ? Math.PI / 2 : -Math.PI / 2); g.translate(o.at + d, (b0 + b1) / 2 + 0.08, a); }
          worldUV(g, 0.5, 0.5); this.b.add(g, cm, true);
        }
        P(o.a0 - 0.45, b1 + 0.2, o.a1 + 0.45, b1 + 0.23, sideIn > 0 ? 0.14 : -0.18, sideIn > 0 ? 0.18 : -0.14, M.metal(0x6a5030));
      }
    }
  }

  stairs() {
    const wd = M.wood('#4a2e1a', 0.55), rail = M.wood('#2e1c10', 0.4), runner = M.fabric('#5a1f1a');
    /* --- escalier principal : 15 marches pleines (jusqu'au sol), contre le mur ouest --- */
    const S = STAIRS.main, n = 15, run = (S.z1 - S.z0) / n, rise = (S.y1 - S.y0) / n;
    for (let i = 0; i < n; i++) {
      const z0 = S.z0 + run * i;
      this.box(WT, 0, z0, S.x1, rise * (i + 1), z0 + run, wd);
      this.box(0.3, rise * (i + 1), z0 + 0.02, 1.0, rise * (i + 1) + 0.008, z0 + run, runner, { cast: false }); // tapis d'escalier
    }
    // limon côté vide (x1) et main courante inclinée sur balustres, côté vide seulement
    const len = Math.hypot(S.z1 - S.z0, S.y1 - S.y0), ang = Math.atan2(S.y1 - S.y0, S.z1 - S.z0), xr = S.x1 - 0.03;
    const rg = new THREE.BoxGeometry(0.06, 0.07, len); rg.rotateX(-ang); rg.translate(xr, 0.92 + (S.y0 + S.y1) / 2, (S.z0 + S.z1) / 2); worldUV(rg); this.b.add(rg, rail);
    for (let i = 1; i < n; i++) { const z = S.z0 + run * (i + 0.5), yb = rise * (i + 1); this.box(xr - 0.02, yb, z - 0.02, xr + 0.02, 0.92 + stairH(S, z), z + 0.02, rail); }
    this.box(xr - 0.05, 0, S.z0 + run * 0.5 - 0.05, xr + 0.05, 1.1, S.z0 + run * 0.5 + 0.05, rail); // poteau de départ
    // on ne traverse pas la rampe depuis l'entrée (hors des deux premières marches, ouvertes de face)
    this.colliders.push({ x0: S.x1 - 0.07, x1: S.x1 + 0.03, z0: S.z0 + run * 0.5 - 0.05, z1: S.z1, y0: -0.1, y1: 1.2 });
    // garde-corps du palier : le long du vide (x1) jusqu'à 0,3 m du haut, et au fond de la trémie ; l'arrivée en haut reste dégagée
    const gEnd = S.z1 - 0.3, Y = S.y1;
    for (let z = S.z0 + 0.1; z < gEnd; z += 0.18) this.box(xr - 0.02, Y, z - 0.02, xr + 0.03, Y + 0.95, z + 0.02, rail);
    this.box(xr - 0.05, Y + 0.95, S.z0 - 0.05, xr + 0.07, Y + 1.02, gEnd + 0.05, rail);
    this.box(WT, Y + 0.95, S.z0 - 0.06, S.x1, Y + 1.02, S.z0 + 0.02, rail);
    for (let x = 0.25; x < S.x1 - 0.1; x += 0.18) this.box(x - 0.02, Y, S.z0 - 0.04, x + 0.02, Y + 0.95, S.z0, rail);
    this.box(xr - 0.06, Y, gEnd - 0.06, xr + 0.06, Y + 1.15, gEnd + 0.06, rail); // poteau d'arrivée
    this.colliders.push({ x0: S.x1 - 0.08, x1: S.x1 + 0.05, z0: S.z0 - 0.06, z1: gEnd + 0.06, y0: Y - 0.05, y1: Y + 1.1 }, { x0: 0, x1: S.x1 + 0.05, z0: S.z0 - 0.08, z1: S.z0 + 0.02, y0: Y - 0.05, y1: Y + 1.1 });
    // dessous plein de l'escalier : on ne passe pas dessous depuis le rez-de-chaussée (les pieds sur la rampe restent au-dessus)
    { const zc = S.z0 + (1.45 / (S.y1 - S.y0)) * (S.z1 - S.z0); this.colliders.push({ x0: 0, x1: S.x1, z0: zc, z1: S.z1 + 0.02, y0: -0.1, y1: 1.0 }); }
    // tranche de dalle autour de la trémie (entre plafond du bas et plancher du haut)
    this.box(S.x1, 2.805, S.z0, S.x1 + 0.06, 2.995, S.z1, wd); this.box(0, 2.805, S.z0 - 0.06, S.x1 + 0.06, 2.995, S.z0, wd); // 5 mm en retrait : pas de z-fighting avec plafond/plancher
    /* --- escalier de cave : marches pleines, rampe côté vide, arrivée en haut par l'ouest (1,1 m dégagé jusqu'au mur) --- */
    const C = STAIRS.cave, cw = M.wood('#3a2a1c', 0.9), m = 12, cr = (C.z1 - C.z0) / m, ch = (C.y1 - C.y0) / m;
    for (let k = 0; k < m; k++) this.box(C.x0, C.y0, C.z0 + cr * k, 16 - WT, C.y0 + ch * (k + 1), C.z0 + cr * (k + 1), cw);
    const hz0 = 8.2; // trémie : z 8,2 -> 10,8
    for (let z = hz0 + 0.1; z < C.z1 - 0.05; z += 0.3) this.box(C.x0 - 0.02, 0, z - 0.02, C.x0 + 0.02, 0.95, z + 0.02, rail);
    this.box(C.x0 - 0.05, 0.95, hz0 - 0.05, C.x0 + 0.05, 1.02, C.z1 + 0.05, rail);
    this.box(C.x0 - 0.06, 0, C.z1 - 0.06, C.x0 + 0.06, 1.1, C.z1 + 0.06, rail);
    this.box(C.x0, 0.95, hz0 - 0.05, 16 - WT, 1.02, hz0 + 0.02, rail);
    this.colliders.push({ x0: C.x0 - 0.07, x1: C.x0 + 0.06, z0: 8.0, z1: C.z1 + 0.06, y0: -0.1, y1: 1.1 }, { x0: C.x0, x1: 16, z0: 8.0, z1: hz0 + 0.02, y0: -0.1, y1: 1.1 });
    // côté de l'escalier depuis la cave (marches pleines) : bloque l'accès latéral et le dessous
    { const zc = C.z0 + (1.45 / (C.y1 - C.y0)) * (C.z1 - C.z0); this.colliders.push({ x0: C.x0 - 0.02, x1: 16, z0: zc, z1: C.z1 + 0.02, y0: C.y0 - 0.1, y1: C.y0 + 1.0 }); }
    // main courante murale dans la cave (côté mur est)
    const cl = Math.hypot(C.z1 - C.z0, C.y1 - C.y0), ca = Math.atan2(C.y1 - C.y0, C.z1 - C.z0);
    const cg = new THREE.BoxGeometry(0.05, 0.05, cl); cg.rotateX(-ca); cg.translate(16 - WT - 0.06, 0.9 + (C.y0 + C.y1) / 2, (C.z0 + C.z1) / 2); worldUV(cg); this.b.add(cg, rail);
    // tranche de dalle de la trémie
    this.box(C.x0 - 0.06, -0.195, hz0, C.x0, -0.005, C.z1, cw); this.box(C.x0 - 0.06, -0.195, hz0 - 0.06, 16, -0.005, hz0, cw);
  }

  /* ---------- mobilier ---------- */
  furnish() {
    const W = (t, r) => M.wood(t, r), F = (t, p) => M.fabric(t, p);
    const dark = W('#3a2416', 0.5), oak = W('#6b4a2a', 0.55), pale = W('#8a6a48', 0.6), white = M.paint('#d9d2c2', 0.5), blk = M.paint('#141312', 0.6);
    const rugA = M.rug('#5a1f1a', '#2a1410', '#b08a4a'), rugB = M.rug('#2a3a4a', '#141c24', '#a08a60');
    const rugPlane = (x0, z0, x1, z1, y, m) => { this.rugs.push({ x0, z0, x1, z1, y }); const g = new THREE.PlaneGeometry(x1 - x0, z1 - z0); g.rotateX(-Math.PI / 2); g.translate((x0 + x1) / 2, y + 0.008, (z0 + z1) / 2); this.b.add(g, m, false); };
    const frame = (axis, at, ns, a, y, w, h, seed, kind) => {
      const fm = W('#2a1a0e', 0.4), art = M.art(seed, kind), d = at + ns * (WT + 0.02);
      if (axis === 'z') { this.box(a - w / 2 - 0.04, y - h / 2 - 0.04, d - 0.015, a + w / 2 + 0.04, y + h / 2 + 0.04, d + 0.015, fm); const g = new THREE.PlaneGeometry(w, h); if (ns < 0) g.rotateY(Math.PI); g.translate(a, y, d + ns * 0.017); this.b.add(g, art, false); }
      else { this.box(d - 0.015, y - h / 2 - 0.04, a - w / 2 - 0.04, d + 0.015, y + h / 2 + 0.04, a + w / 2 + 0.04, fm); const g = new THREE.PlaneGeometry(w, h); g.rotateY(ns > 0 ? Math.PI / 2 : -Math.PI / 2); g.translate(d + ns * 0.017, y, a); this.b.add(g, art, false); }
    };
    const chair = (x, y, z, rot, m = oak) => this.piece(x, y, z, rot, (p) => {
      for (const [a, b] of [[-0.2, -0.2], [0.2, -0.2], [-0.2, 0.2], [0.2, 0.2]]) p.box(a - 0.02, 0, b - 0.02, a + 0.02, 0.45, b + 0.02, m);
      p.box(-0.23, 0.45, -0.23, 0.23, 0.49, 0.23, m); p.box(-0.23, 0.49, 0.19, 0.23, 1.0, 0.23, m);
    });
    const table = (x, y, z, w, d, h, m) => { this.box(x - w / 2, y + h - 0.05, z - d / 2, x + w / 2, y + h, z + d / 2, m, { col: true }); for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) this.box(x + a * (w / 2 - 0.08) - 0.03, y, z + b * (d / 2 - 0.08) - 0.03, x + a * (w / 2 - 0.08) + 0.03, y + h - 0.05, z + b * (d / 2 - 0.08) + 0.03, m); };
    const books = (x0, x1, y, z0, z1) => { let x = x0; const cols = ['#5a1a14', '#1e2a3a', '#3a3a22', '#6a5a3a', '#2a1a10', '#4a2a3a']; while (x < x1 - 0.04) { const w = 0.025 + Math.random() * 0.03, h = 0.18 + Math.random() * 0.1; this.box(x, y, z0, x + w, y + h, z1, M.paint(cols[Math.floor(Math.random() * cols.length)], 0.8), { cast: false }); x += w + 0.004; } };
    const shelf = (x0, z0, x1, z1, y0, h, n, m, withBooks = true) => {
      this.box(x0, y0, z0, x1, y0 + h, z0 + 0.02 + (z1 - z0 > x1 - x0 ? 0 : 0), m);
      const deepX = x1 - x0 < z1 - z0;
      this.box(x0, y0, z0, x1, y0 + 0.04, z1, m, { col: true });
      if (deepX) { this.box(x0, y0, z0, x1, y0 + h, z0 + 0.03, m); this.box(x0, y0, z1 - 0.03, x1, y0 + h, z1, m); }
      else { this.box(x0, y0, z0, x0 + 0.03, y0 + h, z1, m); this.box(x1 - 0.03, y0, z0, x1, y0 + h, z1, m); }
      for (let i = 1; i <= n; i++) { const y = y0 + h * i / n; this.box(x0, y - 0.02, z0, x1, y, z1, m); }
      this.colliders.push({ x0, x1, z0, z1, y0, y1: y0 + h });
      if (withBooks) for (let i = 0; i < n; i++) { const y = y0 + 0.04 + h * i / n; if (deepX) { const g = []; let z = z0 + 0.04; while (z < z1 - 0.06) { const w = 0.025 + Math.random() * 0.03, hh = 0.18 + Math.random() * 0.1; this.box(x0 + 0.04, y, z, x1 - 0.04, y + hh, z + w, M.paint(['#5a1a14', '#1e2a3a', '#3a3a22', '#6a5a3a'][Math.floor(Math.random() * 4)], 0.8), { cast: false }); z += w + 0.004; } } else books(x0 + 0.04, x1 - 0.04, y, z0 + 0.04, z1 - 0.04); }
    };

    /* entrée */
    rugPlane(1.6, 1.0, 3.6, 3.6, 0, rugA);
    this.box(3.55, 0, 0.1, 3.93, 0.5, 0.9, dark, { col: true });
    for (let i = 0; i < 3; i++) { this.box(3.6, 1.62, 1.2 + i * 0.3, 3.92, 1.65, 1.24 + i * 0.3, M.metal(0x6a5030)); this.cyl(3.78, 0.85, 1.22 + i * 0.3, 0.17, 0.12, 0.8, F(['#1e1c1a', '#2e2a24', '#3a2216'][i])); this.sphere(3.78, 1.62, 1.22 + i * 0.3, 0.13, F(['#1e1c1a', '#2e2a24', '#3a2216'][i]), 0.8); }
    this.box(3.6, 0, 4.2, 3.93, 0.85, 5.4, dark, { col: true });
    this.box(3.9, 1.15, 4.35, 3.92, 2.0, 5.25, W('#2a1a0e', 0.4));
    if (this.quality === 'low') this.box(3.88, 1.2, 4.4, 3.9, 1.95, 5.2, M.mirror());
    else { // vrai miroir (rendu de la réflexion seulement s'il est à l'écran)
      const mir = new Reflector(new THREE.PlaneGeometry(0.8, 0.75), { textureWidth: this.quality === 'high' ? 512 : 320, textureHeight: this.quality === 'high' ? 480 : 300, color: 0x9a9a96, multisample: 0, clipBias: 0.003 });
      mir.position.set(3.885, 1.575, 4.8); mir.rotation.y = -Math.PI / 2; this.root.add(mir); this.mirror = mir;
      const dirt = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.75), new THREE.MeshBasicMaterial({ map: mirrorDirt(), transparent: true, depthWrite: false }));
      dirt.position.set(3.884, 1.575, 4.8); dirt.rotation.y = -Math.PI / 2; this.root.add(dirt);
    }
    // téléphone à cadran sur la commode
    { const g = new THREE.Group(), blk = M.paint('#121110', 0.35), cream = M.paint('#d8cfb8', 0.5);
      const base = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.08, 0.22), blk); base.position.y = 0.04; g.add(base);
      const dial = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.01, 18), cream); dial.position.set(0.0, 0.085, 0.04); dial.rotation.x = -0.35; g.add(dial);
      const hand = new THREE.Mesh(new THREE.CapsuleGeometry(0.025, 0.16, 4, 8), blk); hand.rotation.z = Math.PI / 2; hand.position.set(0, 0.11, -0.05); g.add(hand);
      g.position.set(3.72, 0.85, 4.65); g.rotation.y = -Math.PI / 2; this.root.add(g);
      this.phone = { g, hand, pos: new THREE.Vector3(3.72, 0.95, 4.65) };
      this.interact.push({ type: 'phone', pos: this.phone.pos.clone() }); }
    this.cyl(3.75, 0.85, 4.5, 0.06, 0.04, 0.22, M.porcelain());
    /* salon */
    rugPlane(5.6, 1.7, 9.4, 4.1, 0, rugA);
    this.piece(7.2, 0, 4.55, 0, (p) => { const s = F('#4a2a26', 1); p.box(-1.1, 0.12, -0.45, 1.1, 0.45, 0.45, s); p.box(-1.1, 0.45, 0.2, 1.1, 0.95, 0.45, s); p.box(-1.1, 0.45, -0.45, -0.88, 0.7, 0.45, s); p.box(0.88, 0.45, -0.45, 1.1, 0.7, 0.45, s); p.box(-0.86, 0.45, -0.4, -0.02, 0.58, 0.2, s); p.box(0.02, 0.45, -0.4, 0.86, 0.58, 0.2, s); for (const a of [-1, 1]) for (const b of [-1, 1]) p.box(a * 1.0 - 0.03, 0, b * 0.38 - 0.03, a * 1.0 + 0.03, 0.12, b * 0.38 + 0.03, dark); });
    this.colliders.push({ x0: 6.1, x1: 8.3, z0: 4.1, z1: 5.0, y0: 0, y1: 0.95 });
    table(7.2, 0, 3.0, 1.1, 0.6, 0.42, dark);
    this.cyl(7.0, 0.42, 3.0, 0.05, 0.05, 0.1, M.porcelain());
    this.piece(9.7, 0, 3.2, -1.2, (p) => { const s = F('#2e3a2a', 2); p.box(-0.4, 0.12, -0.4, 0.4, 0.45, 0.4, s); p.box(-0.4, 0.45, 0.25, 0.4, 1.05, 0.42, s); p.box(-0.42, 0.45, -0.4, -0.3, 0.7, 0.42, s); p.box(0.3, 0.45, -0.4, 0.42, 0.7, 0.42, s); });
    this.colliders.push({ x0: 9.25, x1: 10.15, z0: 2.75, z1: 3.65, y0: 0, y1: 1 });
    // meuble TV + téléviseur cathodique
    this.box(6.85, 0, 0.12, 8.15, 0.55, 0.6, dark, { col: true });
    this.box(7.05, 0.55, 0.15, 7.95, 1.25, 0.75, M.paint('#2a2622', 0.5));
    const tvMat = new THREE.MeshBasicMaterial({ color: 0x0a0c0c });
    const tv = new THREE.Mesh(new THREE.PlaneGeometry(0.66, 0.5), tvMat); tv.position.set(7.5, 0.9, 0.76); this.root.add(tv);
    this.spots.tv = tv; this.interact.push({ type: 'tv', pos: tv.position.clone(), obj: tv });
    // cheminée
    const stone = M.paint('#6a625a', 0.95);
    this.box(4.07, 0, 4.2, 4.5, 1.25, 4.4, stone); this.box(4.07, 0, 5.5, 4.5, 1.25, 5.7, stone); this.box(4.07, 0.95, 4.2, 4.5, 1.25, 5.7, stone);
    this.box(4.05, 1.25, 4.1, 4.62, 1.33, 5.8, dark); this.box(4.07, 0, 4.4, 4.2, 0.95, 5.5, M.dark());
    this.box(4.07, 0, 4.1, 4.85, 0.06, 5.8, stone, { col: true });
    for (let i = 0; i < 3; i++) this.cyl(4.35, 0.1 + i * 0.07, 4.7 + i * 0.12, 0.05, 0.05, 0.5, M.wood('#1a120c', 1), { rx: Math.PI / 2 });
    this.clock('x', 4, 1, 5.0, 2.0, 0.2);
    // bibliothèque, radio, lampadaire, cadres
    shelf(10.55, 0.4, 10.92, 2.6, 0, 2.1, 5, dark);
    this.box(10.15, 0, 5.05, 10.85, 0.6, 5.75, oak, { col: true });
    this.box(10.3, 0.6, 5.2, 10.75, 0.85, 5.45, W('#5a3a1e', 0.4));
    this.box(10.35, 0.66, 5.19, 10.55, 0.8, 5.2, F('#c8b890', 1));
    this.spots.radio = new THREE.Vector3(10.5, 0.75, 5.3); this.interact.push({ type: 'radio', pos: this.spots.radio.clone() });
    this.cyl(4.6, 0, 1.0, 0.15, 0.15, 0.03, M.metal(0x6a5030)); this.cyl(4.6, 0, 1.0, 0.015, 0.015, 1.5, M.metal(0x6a5030)); this.cyl(4.6, 1.45, 1.0, 0.25, 0.14, 0.3, F('#c8b090', 1), { open: true });
    frame('z', 6, -1, 6.3, 1.7, 0.4, 0.5, 1, 'portrait'); frame('z', 6, -1, 9.4, 1.65, 0.6, 0.45, 2, 'landscape'); frame('z', 6, -1, 5.3, 1.6, 0.32, 0.4, 3, 'portrait');
    /* cuisine */
    const cab = M.paint('#5e6e5c', 0.5), top = M.paint('#2a2826', 0.3);
    this.box(11.07, 0, 0.07, 15.93, 0.86, 0.66, cab, { col: true }); this.box(11.07, 0.86, 0.07, 15.93, 0.9, 0.7, top);
    this.box(15.33, 0, 0.66, 15.93, 0.86, 5.2, cab, { col: true }); this.box(15.29, 0.86, 0.66, 15.93, 0.9, 5.2, top);
    for (let x = 11.5; x < 15.3; x += 0.6) this.box(x - 0.005, 0.1, 0.665, x + 0.005, 0.8, 0.67, M.paint('#26302a', 0.6), { cast: false });
    this.box(13.15, 0.82, 0.18, 13.85, 0.91, 0.58, M.metal(0xb8b8b0)); this.cyl(13.5, 0.9, 0.12, 0.012, 0.012, 0.3, M.metal());
    this.box(11.07, 1.5, 0.07, 12.45, 2.2, 0.42, cab); this.box(14.55, 1.5, 0.07, 15.93, 2.2, 0.42, cab);
    this.box(15.3, 0.9, 4.3, 15.93, 0.95, 5.0, blk); for (const [a, b] of [[15.45, 4.45], [15.75, 4.45], [15.45, 4.85], [15.75, 4.85]]) this.cyl(a, 0.95, b, 0.08, 0.08, 0.01, M.metal(0x333333));
    this.box(11.12, 0, 5.15, 11.82, 1.75, 5.9, M.paint('#d8d4c8', 0.3), { col: true }); this.box(11.79, 0.9, 5.2, 11.83, 1.2, 5.24, M.metal());
    table(13.2, 0, 3.2, 1.4, 0.9, 0.76, oak);
    chair(12.5, 0, 3.2, Math.PI / 2); chair(13.9, 0, 3.2, -Math.PI / 2); chair(13.2, 0, 3.95, Math.PI);
    this.clock('x', 11, 1, 1.5, 2.0, 0.17);
    const pot = M.metal(0x5a5a58);
    this.cyl(15.6, 0.96, 4.45, 0.13, 0.13, 0.16, pot); this.cyl(15.6, 1.12, 4.45, 0.135, 0.135, 0.015, pot);
    this.cyl(15.6, 0.96, 4.85, 0.09, 0.07, 0.17, M.metal(0x8a8a86)); this.cyl(15.6, 1.13, 4.85, 0.02, 0.02, 0.04, blk);
    for (let i = 0; i < 4; i++) this.cyl(11.9 + i * 0.012, 0.9 + i * 0.012, 0.35, 0.12, 0.12, 0.012, M.porcelain(), { cast: false });
    for (let i = 0; i < 3; i++) this.cyl(14.75 + i * 0.16, 0.9, 0.3, 0.04, 0.035, 0.11, M.porcelain());
    this.box(12.0, 0.9, 0.08, 12.4, 1.25, 0.2, W('#3a2414', 0.5)); for (let i = 0; i < 4; i++) this.box(12.03 + i * 0.09, 1.25, 0.1, 12.09 + i * 0.09, 1.42, 0.18, M.metal(0x9a9a9a));
    this.box(11.08, 1.2, 4.1, 11.1, 1.65, 4.45, M.paint('#d8ccb0', 0.9)); this.box(11.081, 1.62, 4.12, 11.103, 1.648, 4.43, M.paint('#8a2a1a', 0.9));
    this.box(15.25, 0.55, 2.6, 15.3, 0.95, 2.95, F('#c8b890', 1));
    this.cyl(12.55, 1.62, 0.25, 0.08, 0.08, 0.22, M.paint('#a8783a', 0.5)); this.cyl(12.8, 1.62, 0.25, 0.07, 0.07, 0.18, M.paint('#6a3a2a', 0.5));
    this.cyl(12.9, 0.76, 3.1, 0.12, 0.1, 0.05, M.porcelain()); this.cyl(13.5, 0.76, 3.3, 0.04, 0.035, 0.1, M.porcelain());
    /* couloir */
    this.box(9.4, 0, 7.58, 10.6, 0.8, 7.93, dark, { col: true });
    this.cyl(9.7, 0.8, 7.75, 0.08, 0.05, 0.3, M.porcelain());
    frame('z', 8, -1, 4.5, 1.6, 0.35, 0.45, 4, 'portrait'); frame('z', 6, 1, 10.5, 1.6, 0.5, 0.35, 5, 'landscape'); frame('z', 8, -1, 13.8, 1.65, 0.3, 0.4, 6, 'portrait');
    this.spots.corridorTrail = { x0: 3, x1: 14, z: 7 };
    /* salle de bain */
    const enamel = M.porcelain();
    this.box(0.07, 0, 9.3, 0.85, 0.2, 11.93, enamel); this.box(0.07, 0.2, 9.3, 0.85, 0.58, 9.38, enamel); this.box(0.07, 0.2, 11.85, 0.85, 0.58, 11.93, enamel);
    this.box(0.07, 0.2, 9.3, 0.15, 0.58, 11.93, enamel); this.box(0.77, 0.2, 9.3, 0.85, 0.58, 11.93, enamel);
    this.colliders.push({ x0: 0.07, x1: 0.85, z0: 9.3, z1: 11.93, y0: 0, y1: 0.58 });
    this.spots.tub = { x0: 0.15, x1: 0.77, z0: 9.38, z1: 11.85, y: 0.46 };
    this.cyl(0.35, 0.58, 11.75, 0.015, 0.015, 0.25, M.metal());
    this.box(3.55, 0, 9.2, 3.93, 0.82, 9.8, enamel, { col: true }); this.box(3.91, 1.15, 9.15, 3.93, 1.85, 9.85, M.mirror()); this.box(3.9, 1.12, 9.12, 3.92, 1.88, 9.88, W('#2a1a0e', 0.4));
    this.spots.mirror = new THREE.Vector3(3.9, 1.5, 9.5);
    this.box(3.45, 0, 11.3, 3.93, 0.42, 11.75, enamel, { col: true }); this.box(3.8, 0.42, 11.25, 3.93, 0.85, 11.8, enamel);
    /* salle à manger */
    table(7, 0, 10.2, 2.3, 1.05, 0.76, dark);
    for (const x of [6.3, 7.0, 7.7]) { chair(x, 0, 9.4, 0); chair(x, 0, 11.0, Math.PI); }
    chair(5.6, 0, 10.2, Math.PI / 2); chair(8.4, 0, 10.2, -Math.PI / 2);
    this.box(4.07, 0, 8.9, 4.55, 0.9, 11.2, dark, { col: true });
    for (let i = 0; i < 3; i++) this.cyl(4.3, 0.9, 9.3 + i * 0.6, 0.04, 0.05, 0.22 + i * 0.03, M.metal(0x9a8a6a));
    frame('x', 4, 1, 10.05, 1.75, 0.7, 0.5, 7, 'landscape'); frame('x', 10, -1, 9.2, 1.6, 0.4, 0.5, 8, 'portrait');
    for (const x of [6.4, 7.6]) { this.cyl(x, 0.76, 10.1, 0.11, 0.11, 0.015, M.porcelain()); }
    this.cyl(7.0, 0.76, 10.2, 0.03, 0.03, 0.3, M.metal(0x9a8a6a)); this.cyl(7.0, 1.06, 10.2, 0.012, 0.012, 0.12, white);
    /* buanderie */
    this.box(12.6, 0, 11.3, 13.25, 0.85, 11.93, M.paint('#d6d2c6', 0.35), { col: true });
    this.cyl(12.92, 0.45, 11.29, 0.2, 0.2, 0.02, M.paint('#20262a', 0.1), { rx: Math.PI / 2 });
    shelf(10.08, 8.1, 10.48, 9.7, 0, 1.9, 4, oak, false);
    for (let i = 0; i < 6; i++) this.box(10.12, 0.04 + Math.floor(i / 2) * 0.475, 8.2 + (i % 2) * 0.7, 10.44, 0.3 + Math.floor(i / 2) * 0.475, 8.75 + (i % 2) * 0.7, M.paint('#7a6a4a', 1), { cast: false });
    this.cyl(10.4, 1.85, 9.6, 0.006, 0.006, 4.2, M.paint('#cfc8b4', 1), { rz: Math.PI / 2 });
    const sheet = M.fabric('#d8d2c0');
    for (const [x, w] of [[11.4, 0.9], [12.6, 1.1], [13.8, 0.7]]) { const g = new THREE.PlaneGeometry(w, 1.25, 10, 4); const p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin(p.getX(i) * 9 + x) * 0.04 + (p.getY(i) < -0.4 ? Math.sin(p.getX(i) * 13) * 0.04 : 0)); g.computeVertexNormals(); g.translate(x, 1.25, 9.6); worldUV(g); this.b.add(g, sheet, true); }
    this.spots.sheets = new THREE.Vector3(12.6, 1.2, 9.6);
    /* palier : horloge comtoise */
    this.box(3.5, 3.0, 1.6, 3.93, 5.1, 2.25, dark, { col: true });
    this.clock('x', 4, -1, 1.93, 4.55, 0.16, 0.42);
    this.box(3.5, 3.0, 3.0, 3.93, 3.45, 3.62, oak, { col: true }); // coffre (déplacé : il gênait l'arrivée de l'escalier)
    frame('x', 0, 1, 3.0, 4.6, 0.4, 0.5, 9, 'portrait');
    /* chambre */
    this.piece(5.2, 3.0, 2.7, 0, (p) => { p.box(-1.1, 0, -0.85, 0.95, 0.35, 0.85, dark); p.box(-1.1, 0.35, -0.82, 0.92, 0.6, 0.82, F('#d8d0bc')); p.box(-1.08, 0.6, -0.8, 0.95, 0.66, 0.8, F('#6a2a2a', 1)); p.box(-1.13, 0, -0.88, -1.05, 1.25, 0.88, dark); for (const b of [-0.4, 0.4]) p.sphere(-0.85, 0.7, b, 0.22, F('#e0d8c4'), 0.35); });
    this.colliders.push({ x0: 4.07, x1: 6.15, z0: 1.82, z1: 3.58, y0: 3.0, y1: 4.2 });
    for (const z of [1.45, 3.95]) { this.box(4.1, 3.0, z - 0.22, 4.55, 3.55, z + 0.22, dark, { col: true }); this.cyl(4.3, 3.55, z, 0.06, 0.05, 0.3, M.porcelain()); this.cyl(4.3, 3.85, z, 0.16, 0.1, 0.2, F('#c8b090'), { open: true }); }
    this.box(9.3, 3.0, 0.6, 9.93, 5.15, 2.1, dark, { col: true }); this.box(9.28, 3.1, 1.34, 9.3, 5.05, 1.36, blk);
    this.box(7.9, 3.0, 5.45, 9.6, 3.85, 5.93, oak, { col: true }); this.box(8.3, 3.85, 5.9, 9.2, 4.65, 5.92, M.mirror());
    frame('x', 4, 1, 2.7, 4.75, 0.7, 0.45, 10, 'landscape');
    this.spots.bed = new THREE.Vector3(5.4, 3.7, 2.7);
    /* bureau */
    this.box(15.3, 3.0, 2.3, 15.93, 3.76, 3.7, dark, { col: true }); chair(14.85, 3.0, 3.0, -Math.PI / 2);
    this.box(15.5, 3.76, 2.5, 15.8, 3.8, 2.9, F('#d8d0bc')); this.cyl(15.6, 3.76, 3.4, 0.08, 0.08, 0.02, M.metal(0x6a5030)); this.cyl(15.6, 3.76, 3.4, 0.012, 0.012, 0.4, M.metal(0x6a5030));
    shelf(10.08, 1.5, 10.45, 3.6, 3.0, 2.2, 5, oak);
    // mannequin de couture
    this.cyl(15.3, 3.0, 0.7, 0.18, 0.18, 0.03, dark); this.cyl(15.3, 3.0, 0.7, 0.02, 0.02, 0.9, dark);
    this.sphere(15.3, 4.25, 0.7, 0.22, F('#b8aa8a'), 1.7); this.cyl(15.3, 4.6, 0.7, 0.05, 0.05, 0.12, dark);
    this.spots.mannequin = new THREE.Vector3(15.3, 4.2, 0.7);
    this.box(11.0, 3.0, 4.9, 12.1, 3.45, 5.8, M.paint('#6a5a40', 1), { col: true }); this.box(11.2, 3.45, 5.0, 11.9, 3.75, 5.6, M.paint('#7a6a4a', 1));
    /* couloir haut */
    rugPlane(1.5, 6.62, 15.0, 7.38, 3.0, rugB);
    this.box(14.3, 3.0, 7.55, 15.4, 3.9, 7.93, dark, { col: true });
    frame('z', 8, -1, 14.2, 4.6, 0.35, 0.45, 11, 'portrait'); frame('z', 6, 1, 11.0, 4.6, 0.6, 0.4, 12, 'landscape'); frame('z', 8, -1, 12.5, 4.6, 0.3, 0.4, 13, 'portrait');
    this.spots.writing = { axis: 'z', at: 8, ns: -1, a: 4.8, y: 4.3 };
    /* salle d'eau */
    this.box(0.07, 3.0, 10.9, 1.075, 3.12, 11.93, enamel, { col: true }); this.box(1.08, 3.0, 10.905, 1.1, 5.1, 11.925, M.glass(), { cast: false });
    this.cyl(0.4, 4.9, 11.4, 0.08, 0.08, 0.03, M.metal());
    this.box(5.5, 3.0, 9.3, 5.93, 3.82, 9.9, enamel, { col: true }); this.box(5.91, 4.15, 9.25, 5.93, 4.85, 9.95, M.mirror());
    /* chambre d'enfant */
    this.piece(7.1, 3.0, 11.25, 0, (p) => { p.box(-0.95, 0, -0.62, 0.95, 0.3, 0.62, pale); p.box(-0.93, 0.3, -0.6, 0.93, 0.48, 0.6, F('#e6dcc6')); p.box(-0.5, 0.48, -0.6, 0.93, 0.53, 0.6, F('#8aa0b0', 2)); p.box(-1.0, 0, -0.65, -0.92, 0.95, 0.65, pale); p.box(0.92, 0, -0.65, 1.0, 0.7, 0.65, pale); p.sphere(-0.7, 0.58, 0, 0.18, F('#f0e8d8'), 0.35); });
    this.colliders.push({ x0: 6.1, x1: 8.1, z0: 10.6, z1: 11.93, y0: 3, y1: 4 });
    const plush = F('#8a6a4a');
    this.sphere(6.55, 3.62, 10.95, 0.1, plush); this.sphere(6.55, 3.78, 10.95, 0.07, plush); this.sphere(6.5, 3.85, 10.93, 0.025, plush); this.sphere(6.6, 3.85, 10.93, 0.025, plush);
    this.box(8.6, 3.0, 11.45, 9.4, 3.45, 11.93, M.paint('#6a4a3a', 0.8), { col: true });
    this.box(15.35, 3.0, 8.15, 15.93, 4.7, 9.2, pale, { col: true });
    table(12.8, 3.0, 9.8, 0.7, 0.7, 0.5, pale); chair(12.8, 3.0, 9.25, 0, pale); chair(12.8, 3.0, 10.35, Math.PI, pale);
    for (const [a, b] of [[12.65, 9.7], [12.95, 9.9]]) this.cyl(a, 3.5, b, 0.04, 0.035, 0.06, M.porcelain());
    // cheval à bascule
    { // cheval à bascule : objet à part, il se balance quand on ne le regarde pas
      const g = new THREE.Group(), cr = M.paint('#d8ccb0', 0.7);
      const B = (x0, y0, z0, x1, y1, z1, m) => { const me = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0), m); me.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2); me.castShadow = true; me.receiveShadow = true; g.add(me); };
      const rk = new THREE.Mesh(new THREE.TorusGeometry(0.9, 0.025, 6, 24, 0.95), pale); rk.rotation.z = Math.PI + (Math.PI - 0.95) / 2 + 0.0; rk.position.set(0, 0.92, -0.12); g.add(rk);
      const rk2 = rk.clone(); rk2.position.z = 0.12; g.add(rk2);
      B(-0.35, 0.35, -0.08, 0.3, 0.55, 0.08, cr); B(0.22, 0.5, -0.06, 0.34, 0.8, 0.06, cr); B(0.28, 0.72, -0.07, 0.48, 0.82, 0.07, cr);
      for (const a of [-0.25, 0.2]) for (const b of [-0.1, 0.1]) B(a - 0.02, 0.05, b - 0.02, a + 0.02, 0.36, b + 0.02, pale);
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.012, 6, 4), M.paint('#0a0808', 0.2)); eye.position.set(0.44, 0.79, 0.07); g.add(eye);
      g.position.set(14.2, 3.0, 11.2); g.rotation.y = 0.6; this.root.add(g);
      this.colliders.push({ x0: 13.75, x1: 14.65, z0: 10.9, z1: 11.5, y0: 3.0, y1: 3.8 });
      this.props.push({ kind: 'horse', g, base: g.position.clone(), rot: 0.6 });
    }
    this.spots.horse = new THREE.Vector3(14.2, 3.3, 11.2);
    { // poupée : elle change de place pendant la nuit
      const g = new THREE.Group(), skin = M.paint('#e6d6c0', 0.6), dress = F('#7a2a2a', 1);
      const body = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.2, 10), dress); body.position.y = 0.1; g.add(body);
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.06, 12, 10), skin); head.position.y = 0.25; g.add(head);
      const hair = new THREE.Mesh(new THREE.SphereGeometry(0.064, 12, 8, 0, Math.PI * 2, 0, 1.6), M.paint('#2a1a10', 0.9)); hair.position.y = 0.26; hair.rotation.x = 0.3; g.add(hair);
      for (const x of [-0.022, 0.022]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.009, 6, 4), M.paint('#050404', 0.1)); e.position.set(x, 0.26, 0.052); g.add(e); }
      g.traverse((o) => { o.castShadow = true; });
      g.position.set(6.7, 3.53, 11.5); this.root.add(g);
      this.props.push({ kind: 'doll', g, spots: [[6.7, 3.53, 11.5, 0], [9.1, 3.45, 11.62, 0.4], [4.25, 3.55, 1.25, Math.PI / 2], [10.2, 0.8, 7.7, Math.PI], [3.75, 0.85, 5.15, -Math.PI / 2], [7.0, 0.76, 9.75, 0], [1.6, 3.0, 7.0, Math.PI / 2], [13.2, 0.76, 3.6, Math.PI]], at: 0 });
    }
    // veilleuse de l'enfant (lune en porcelaine)
    { const g = new THREE.Group();
      const vm = patchMaterial(new THREE.MeshStandardMaterial({ color: 0xf2e8d0, roughness: 0.4, emissive: 0xffc070, emissiveIntensity: 0 }));
      const moon = new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.035, 10, 20, Math.PI * 1.3), vm); moon.position.y = 0.11; moon.rotation.z = 0.4; g.add(moon);
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.03, 16), M.paint('#6f8796', 0.5)); base.position.y = 0.015; g.add(base);
      g.position.set(8.85, 3.45, 11.7); this.root.add(g);
      this.nightlight = { g, mat: vm, pos: new THREE.Vector3(8.85, 3.58, 11.7) };
      this.interact.push({ type: 'veilleuse', pos: this.nightlight.pos.clone() }); }
    /* cave */
    const cr = M.wood('#4a3a28', 1);
    shelf(9.0, 11.45, 13.2, 11.93, -2.7, 2.0, 4, cr, false);
    for (let i = 0; i < 22; i++) { const lv = i % 4, x = 9.2 + Math.floor(i / 4) * 0.7 + Math.random() * 0.3; this.cyl(x, -2.66 + lv * 0.5, 11.68, 0.05, 0.05, 0.16, M.paint(['#3a4a2a', '#6a2a1a', '#8a7a4a'][i % 3], 0.3), { cast: false }); }
    this.cyl(8.75, -2.7, 6.75, 0.42, 0.42, 1.9, M.metal(0x4a4640), { col: true });
    this.cyl(8.75, -0.8, 6.75, 0.06, 0.06, 0.6, M.metal(0x4a4640));
    for (const [x, z, s] of [[12.6, 7.0, 0.6], [13.3, 7.1, 0.45], [12.8, 7.6, 0.5], [9.2, 9.2, 0.55]]) this.box(x - s / 2, -2.7, z - s / 2, x + s / 2, -2.7 + s * 0.8, z + s / 2, M.paint('#6a5a40', 1), { col: true });
    const cloth = M.fabric('#9a9282');
    this.box(10.4, -2.7, 7.0, 11.6, -1.75, 7.8, cloth, { col: true }); this.sphere(11.0, -1.75, 7.4, 0.62, cloth, 0.35);
    this.box(10.4, -0.45, 6.07, 10.5, -0.35, 11.93, M.metal(0x5a524a)); this.box(12.8, -0.45, 6.07, 12.9, -0.35, 11.93, M.metal(0x5a524a));
    this.cyl(12, -0.6, 9, 0.04, 0.04, 7.9, M.metal(0x6a5a4a), { rz: Math.PI / 2 });
    // tableau électrique (disjoncteur)
    this.box(8.07, -1.75, 10.15, 8.2, -1.0, 10.85, M.paint('#8a8a80', 0.5));
    const lever = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.12, 0.05), M.paint('#1a1a1a', 0.4));
    lever.position.set(8.24, -1.3, 10.5); this.root.add(lever);
    const led = new THREE.Mesh(new THREE.SphereGeometry(0.012, 8, 6), new THREE.MeshBasicMaterial({ color: 0x30ff60 }));
    led.position.set(8.21, -1.12, 10.3); this.root.add(led);
    this.breaker = { lever, led, pos: new THREE.Vector3(8.2, -1.35, 10.5) };
    this.interact.push({ type: 'breaker', pos: this.breaker.pos.clone() });
    this.spots.breakerFrame = new THREE.Vector3(8.2, -1.3, 10.5);
    // cachettes : point d'interaction, œil, direction du regard, sortie
    const HID = [
      ['armoire', "l'armoire", [9.22, 4.1, 1.35], [9.62, 4.52, 1.35], Math.PI / 2, [8.65, 3.0, 1.35]],
      ['litEnfant', "sous le lit de l'enfant", [7.1, 3.35, 10.45], [7.1, 3.13, 11.3], 0, [7.1, 3.0, 10.05]],
      ['litParents', 'sous le grand lit', [5.3, 3.35, 3.75], [5.3, 3.13, 2.6], Math.PI, [5.3, 3.0, 4.05]],
      ['drap', 'sous le drap de la cave', [11.0, -2.25, 8.05], [11.0, -2.32, 7.4], Math.PI, [11.0, -2.7, 8.45]],
    ];
    for (const [id, name, ip, eye, yaw, exit] of HID) { const h = { id, name, pos: new THREE.Vector3(...ip), eye: new THREE.Vector3(...eye), yaw, exit: new THREE.Vector3(...exit), slit: id === 'armoire' ? 'v' : 'h' }; this.hides.push(h); this.interact.push({ type: 'hide', hide: h, pos: h.pos.clone() }); }
    // fusibles : la boîte à côté du disjoncteur
    this.spots.fuseBox = new THREE.Vector3(8.2, -1.35, 10.0);

    this.doorsBuild();
  }
  clock(axis, at, ns, a, y, r, depth = 0.06) {
    const d = at + ns * (WT + depth);
    const g = new THREE.Group();
    const face = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.03, 32), M.paint('#e6dcc4', 0.6)); face.rotation.x = Math.PI / 2; g.add(face);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(r, 0.018, 8, 32), M.metal(0x6a5030)); g.add(rim);
    for (let i = 0; i < 12; i++) { const t = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.025, 0.005), M.paint('#1a1612', 0.6)); t.position.set(Math.sin(i / 12 * Math.PI * 2) * r * 0.82, Math.cos(i / 12 * Math.PI * 2) * r * 0.82, 0.017); t.rotation.z = -i / 12 * Math.PI * 2; g.add(t); }
    const hand = (len, w) => { const h = new THREE.Group(); const m = new THREE.Mesh(new THREE.BoxGeometry(w, len, 0.004), M.paint('#141210', 0.5)); m.position.y = len / 2; h.add(m); h.position.z = 0.02; g.add(h); return h; };
    const hh = hand(r * 0.5, 0.012), mm = hand(r * 0.78, 0.008);
    if (axis === 'x') { g.position.set(d, y, a); g.rotation.y = ns > 0 ? Math.PI / 2 : -Math.PI / 2; } else { g.position.set(a, y, d); if (ns < 0) g.rotation.y = Math.PI; }
    this.root.add(g);
    this.clocks.push({ g, hh, mm, pos: g.position.clone() });
  }
  doorsBuild() {
    for (const o of OPENINGS) {
      if (!o.leaf) continue;
      const y0 = LV[o.lvl], w = o.a1 - o.a0;
      const pivot = new THREE.Group();
      const slabMat = M.wood('#5a3a22', 0.55);
      const slab = new THREE.Mesh(new THREE.BoxGeometry(w - 0.04, o.b1 - 0.03, 0.04), slabMat);
      slab.position.set((w - 0.04) / 2, (o.b1 - 0.03) / 2, 0); slab.castShadow = true; slab.receiveShadow = true;
      for (const yy of [0.5, 1.4]) { const pn = new THREE.Mesh(new THREE.BoxGeometry(w - 0.3, 0.55, 0.05), M.wood('#4a2e1a', 0.55)); pn.position.set((w - 0.04) / 2, yy, 0); slab.parent; pivot.add(pn); }
      const knob = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 6), M.metal(0x9a7a40)); knob.position.set(w - 0.12, 1.0, 0.05); pivot.add(knob);
      pivot.add(slab);
      const base = o.axis === 'z' ? 0 : -Math.PI / 2;
      if (o.axis === 'z') pivot.position.set(o.a0 + 0.02, y0, o.at); else pivot.position.set(o.at, y0, o.a0 + 0.02);
      const openAng = o.leaf * (1.25 + Math.random() * 0.4);
      pivot.rotation.y = base + openAng;
      this.root.add(pivot);
      // chambranle
      const fr = M.paint('#d8cfbb', 0.6);
      const P = (a, b, a2, b2) => o.axis === 'z' ? this.box(a, b, o.at - 0.09, a2, b2, o.at + 0.09, fr) : this.box(o.at - 0.09, b, a, o.at + 0.09, b2, a2, fr);
      P(o.a0 - 0.06, y0, o.a0, y0 + o.b1 + 0.06); P(o.a1, y0, o.a1 + 0.06, y0 + o.b1 + 0.06); P(o.a0 - 0.06, y0 + o.b1, o.a1 + 0.06, y0 + o.b1 + 0.06);
      this.doors.push({ pivot, base, len: w - 0.04, y0, ang: openAng, target: openAng, open: openAng, pos: new THREE.Vector3(o.axis === 'z' ? (o.a0 + o.a1) / 2 : o.at, y0 + 1.2, o.axis === 'z' ? o.at : (o.a0 + o.a1) / 2), lvl: o.lvl });
    }
    // chambranles des passages sans battant
    for (const o of OPENINGS) {
      if (o.leaf || o.type !== 'door') continue;
      const y0 = LV[o.lvl], fr = M.paint('#d8cfbb', 0.6);
      const P = (a, b, a2, b2) => o.axis === 'z' ? this.box(a, b, o.at - 0.09, a2, b2, o.at + 0.09, fr) : this.box(o.at - 0.09, b, a, o.at + 0.09, b2, a2, fr);
      P(o.a0 - 0.06, y0, o.a0, y0 + o.b1 + 0.06); P(o.a1, y0, o.a1 + 0.06, y0 + o.b1 + 0.06); P(o.a0 - 0.06, y0 + o.b1, o.a1 + 0.06, y0 + o.b1 + 0.06);
    }
  }
  /* voisinage des pièces via les portes */
  links() {
    const byPt = (x, y, z) => this.rooms.find((r) => x > r.min.x && x < r.max.x && z > r.min.z && z < r.max.z && y >= r.min.y && y <= r.max.y);
    this.portals = [];
    for (const o of OPENINGS) {
      if (o.type !== 'door' && o.type !== 'arch') continue;
      const y = LV[o.lvl] + 1, m = (o.a0 + o.a1) / 2;
      const p1 = o.axis === 'z' ? [m, y, o.at - 0.3] : [o.at - 0.3, y, m], p2 = o.axis === 'z' ? [m, y, o.at + 0.3] : [o.at + 0.3, y, m];
      const r1 = byPt(...p1), r2 = byPt(...p2);
      if (r1 && r2) { r1.neighbors.push(r2); r2.neighbors.push(r1); const yb = LV[o.lvl], yt = o.type === 'arch' ? LV[o.lvl] + H[o.lvl] : LV[o.lvl] + o.b1, e = 0.2;
        const box = o.axis === 'z' ? new THREE.Box3(new THREE.Vector3(o.a0, yb, o.at - e), new THREE.Vector3(o.a1, yt, o.at + e)) : new THREE.Box3(new THREE.Vector3(o.at - e, yb, o.a0), new THREE.Vector3(o.at + e, yt, o.a1));
        this.portals.push({ a: r1, b: r2, box, pos: new THREE.Vector3(o.axis === 'z' ? m : o.at, LV[o.lvl], o.axis === 'z' ? o.at : m) }); }
    }
    const ent = this.rooms.find((r) => r.id === 'entree'), pal = this.rooms.find((r) => r.id === 'palier');
    ent.neighbors.push(pal); pal.neighbors.push(ent);
    const bua = this.rooms.find((r) => r.id === 'buanderie'), cave = this.rooms.find((r) => r.id === 'cave');
    bua.neighbors.push(cave); cave.neighbors.push(bua);
    const SM = STAIRS.main, SC = STAIRS.cave;
    this.portals.push({ a: ent, b: pal, pos: new THREE.Vector3(0.66, 1.5, 3.45), box: new THREE.Box3(new THREE.Vector3(SM.x0, SM.y0, SM.z0 - 0.1), new THREE.Vector3(SM.x1 + 0.1, SM.y1 + 1.2, SM.z1 + 0.3)) },
      { a: bua, b: cave, pos: new THREE.Vector3(15.3, -1.3, 9.2), box: new THREE.Box3(new THREE.Vector3(SC.x0 - 0.1, SC.y0, SC.z0 - 0.1), new THREE.Vector3(SC.x1, SC.y1 + 1.2, SC.z1 + 0.3)) });
  }
  roomKeyOf(g) {
    g.computeBoundingBox(); const bb = g.boundingBox, c = bb.getCenter(new THREE.Vector3()), size = bb.getSize(new THREE.Vector3());
    const n = new THREE.Vector3(), na = g.attributes.normal;
    if (na) { for (let i = 0; i < na.count; i += Math.max(1, Math.floor(na.count / 64))) n.x += na.getX(i), n.y += na.getY(i), n.z += na.getZ(i); if (n.lengthSq() > 1e-6) n.normalize(); }
    const p = c.clone().addScaledVector(n, 0.25);
    const r = this.roomStrict(p);
    // trop grand (plusieurs pièces) ou hors des pièces : toujours dessiné
    if (!r || size.x > (r.max.x - r.min.x) + 0.6 || size.z > (r.max.z - r.min.z) + 0.6) return 'shared';
    return r.id;
  }
  roomStrict(v) { return this.rooms.find((q) => v.x >= q.min.x && v.x <= q.max.x && v.z >= q.min.z && v.z <= q.max.z && v.y >= q.min.y && v.y <= q.max.y) || this.roomAt(v); }
  /* une face : la pièce où pointe sa normale, si elle tient entièrement dans cette pièce (à 35 cm près) */
  roomKeyOfTri(P, N, t) {
    const v = this._tv || (this._tv = new THREE.Vector3()); let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9, y0 = 1e9, y1 = -1e9;
    v.set(0, 0, 0);
    for (let i = t; i < t + 3; i++) { const x = P.getX(i), y = P.getY(i), z = P.getZ(i); v.x += x / 3; v.y += y / 3; v.z += z / 3; x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    v.x += N.getX(t) * 0.08; v.y += N.getY(t) * 0.08; v.z += N.getZ(t) * 0.08;
    // d'abord une pièce qui contient le point à sa hauteur exacte (le dessus d'un plancher appartient à la pièce du dessus)
    const r = this.roomStrict(v);
    if (!r) return 'shared';
    const m = 0.35;
    if (x0 < r.min.x - m || x1 > r.max.x + m || z0 < r.min.z - m || z1 > r.max.z + m || y0 < r.min.y - 0.6 || y1 > r.max.y + 0.6) return 'shared';
    return r.id;
  }
  /* objets non fusionnés (meubles, ampoules, interrupteurs...) : rattachés à leur pièce ; portes et escaliers restent partagés */
  tagLoose() {
    const skip = new Set(); for (const d of this.doors) d.pivot.traverse((o) => skip.add(o));
    for (const pr of this.props) pr.g.traverse((o) => skip.add(o)); // la poupée change de pièce
    if (this.mirror) skip.add(this.mirror);
    this.root.updateMatrixWorld(true);
    const v = new THREE.Vector3(), bb = new THREE.Box3();
    this.root.traverse((o) => {
      if (!o.isMesh || o.userData.cullRoom || skip.has(o)) return;
      bb.setFromObject(o); bb.getCenter(v);
      const r = this.roomStrict(v);
      if (!r) return;
      const s = bb.getSize(new THREE.Vector3());
      if (s.x > (r.max.x - r.min.x) || s.z > (r.max.z - r.min.z)) return;
      // un objet à cheval sur un mur (moins de 15 cm de la limite) reste partagé
      const m = Math.min(v.x - r.min.x, r.max.x - v.x, v.z - r.min.z, r.max.z - v.z);
      if (m < 0.15 && !(o.parent && o.parent.userData.cullRoom)) return;
      o.userData.cullRoom = r.id; this.loose = this.loose || []; this.loose.push(o);
    });
  }
  roomAt(p) {
    let best = null;
    for (const r of this.rooms) {
      if (p.x >= r.min.x && p.x <= r.max.x && p.z >= r.min.z && p.z <= r.max.z && p.y >= r.min.y - 0.4 && p.y <= r.max.y + 0.3) { best = r; if (p.y >= r.min.y) break; }
    }
    return best;
  }
  /* nature du sol sous les pieds : parquet, carrelage, tapis, marches, béton */
  surfaceAt(p) {
    for (const S of [STAIRS.main, STAIRS.cave]) if (p.x >= S.x0 && p.x <= S.x1 && p.z >= S.z0 && p.z <= S.z1 && p.y > S.y0 + 0.05 && p.y < S.y1 - 0.05) return 'stairs';
    if (p.y < -1) return 'stone';
    for (const r of this.rugs) if (p.x > r.x0 && p.x < r.x1 && p.z > r.z0 && p.z < r.z1 && Math.abs(p.y - r.y) < 0.5) return 'rug';
    const room = this.roomAt(p.clone ? p.clone().setY(p.y + 0.5) : p);
    return room && /sdb|cuisine|entree|buanderie/.test(room.id) ? 'tile' : 'wood';
  }
  floorAt(x, z, y) {
    // sur une rampe d'escalier : seulement si les pieds sont près de sa surface (pas depuis l'étage du dessus ni la pièce d'à côté)
    for (const S of [STAIRS.main, STAIRS.cave]) if (x >= S.x0 && x <= S.x1 && z >= S.z0 - 0.05 && z <= S.z1 + 0.05) { const h = stairH(S, z); if (y < h + 0.9 && y > h - 1.2) return h; }
    if (y > 1.8) return 3.0; if (y > -1.6) return 0; return -2.7;
  }
}

function sub(r, o) {
  if (o.a1 <= r.a0 || o.a0 >= r.a1 || o.b1 <= r.b0 || o.b0 >= r.b1) return [r];
  const out = [];
  if (o.a0 > r.a0) out.push({ a0: r.a0, a1: o.a0, b0: r.b0, b1: r.b1 });
  if (o.a1 < r.a1) out.push({ a0: o.a1, a1: r.a1, b0: r.b0, b1: r.b1 });
  const a0 = Math.max(r.a0, o.a0), a1 = Math.min(r.a1, o.a1);
  if (o.b0 > r.b0) out.push({ a0, a1, b0: r.b0, b1: o.b0 });
  if (o.b1 < r.b1) out.push({ a0, a1, b0: o.b1, b1: r.b1 });
  return out;
}
function holeRects(box, hole) {
  if (!hole) return [box];
  return sub({ a0: box[0], a1: box[2], b0: box[1], b1: box[3] }, { a0: hole[0], a1: hole[2], b0: hole[1], b1: hole[3] }).map((r) => [r.a0, r.b0, r.a1, r.b1]);
}

function mirrorDirt() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 256; const g = c.getContext('2d');
  const gr = g.createRadialGradient(128, 128, 60, 128, 128, 190); gr.addColorStop(0, 'rgba(30,24,16,0)'); gr.addColorStop(1, 'rgba(30,24,16,0.85)');
  g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 400; i++) { g.fillStyle = `rgba(40,32,22,${Math.random() * 0.25})`; g.beginPath(); g.arc(Math.random() * 256, Math.random() * 256, Math.random() * 3, 0, 7); g.fill(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
export function coneMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
    uniforms: { uI: { value: 0 }, uT: { value: 0 }, uCol: { value: new THREE.Color(1.0, 0.72, 0.42) } },
    vertexShader: `varying float vH; varying vec3 vN; varying vec3 vV; varying vec3 vP; void main(){ vH = -position.y; vP = position; vec4 wp = modelMatrix*vec4(position,1.0); vN = normalize(mat3(modelMatrix)*normal); vV = normalize(cameraPosition - wp.xyz); gl_Position = projectionMatrix*viewMatrix*wp; }`,
    fragmentShader: `uniform float uI,uT; uniform vec3 uCol; varying float vH; varying vec3 vN; varying vec3 vV; varying vec3 vP;
      float h(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5); }
      float n(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
      void main(){ float edge = pow(abs(dot(vN,vV)),1.6); float fall = exp(-vH*0.85);
        float dust = 0.6 + 0.4*n(vec2(atan(vP.z,vP.x)*3.0, vH*3.0 - uT*0.15)) ;
        float a = edge*fall*dust*uI*0.06; gl_FragColor = vec4(uCol*a, 1.0); }`
  });
}
