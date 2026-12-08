import * as THREE from 'three';
import { patchMaterial } from './lighting.js';
import * as T from './textures.js';

const cache = {};
export function mat(key, make) {
  if (!cache[key]) cache[key] = patchMaterial(make());
  return cache[key];
}
const std = (o) => { const m = new THREE.MeshStandardMaterial(o); m.shadowSide = THREE.DoubleSide; return m; };
const decay = (m, peel) => { m.defines = { DECAY: '' }; if (peel) m.defines.DECAY_PEEL = ''; return m; };

export const M = {
  wp: (kind, base, ink, accent) => mat(`wp-${kind}-${base}`, () => decay(std({ map: T.wallpaper(kind, base, ink, accent), roughness: kind === 'tile' ? 0.55 : 0.92 }), kind !== 'tile')),
  parquet: (tone) => mat('parq-' + tone, () => std({ map: T.parquet(tone), roughness: 0.62, bumpMap: T.parquet(tone), bumpScale: 0.6 })),
  tiles: (a, b, n, grout) => mat(`tile-${a}-${b}-${n}`, () => std({ map: T.tiles(a, b, n, grout), roughness: 0.35, bumpMap: T.tiles(a, b, n, grout), bumpScale: 0.4 })),
  plaster: () => mat('plaster', () => decay(std({ map: T.plaster(), roughness: 0.95 }), false)),
  concrete: () => mat('concrete', () => std({ map: T.concrete(), roughness: 0.95, bumpMap: T.concrete(), bumpScale: 1.2 })),
  wood: (tone = '#4a2e1a', rough = 0.6) => mat('wood-' + tone + rough, () => std({ map: T.wood(tone), roughness: rough })),
  paint: (color, rough = 0.6, metal = 0) => mat(`paint-${color}-${rough}-${metal}`, () => std({ color, roughness: rough, metalness: metal })),
  fabric: (tone, pattern = 0) => mat(`fab-${tone}-${pattern}`, () => std({ map: T.fabric(tone, '', pattern), roughness: 0.98 })),
  rug: (a, b, c) => mat(`rug-${a}`, () => std({ map: T.rug(a, b, c), roughness: 1 })),
  grass: () => mat('grass', () => std({ map: T.grass(), roughness: 1 })),
  stucco: () => mat('stucco', () => std({ map: T.stucco(), roughness: 1 })),
  art: (seed, kind) => mat(`art-${seed}-${kind}`, () => std({ map: T.frameArt(seed, kind), roughness: 0.5 })),
  glass: () => mat('glass', () => { const m = new THREE.MeshStandardMaterial({ color: 0x9fb4c0, roughness: 0.05, metalness: 0.2, transparent: true, opacity: 0.16, depthWrite: false }); return m; }),
  mirror: () => mat('mirror', () => std({ color: 0x1a2024, roughness: 0.04, metalness: 0.95 })),
  porcelain: () => mat('porcelain', () => std({ color: 0xe8e4da, roughness: 0.18 })),
  metal: (c = 0x8a8a86) => mat('metal' + c, () => std({ color: c, roughness: 0.35, metalness: 0.85 })),
  dark: () => mat('dark', () => std({ color: 0x0b0a09, roughness: 1 })),
};
