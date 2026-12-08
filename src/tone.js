/* Courbe de tons finale, partagée par le rendu (post.js) et la mire de calibration (main.js).
   b : réglage de luminosité (0,5 à 1,8 ; 1 par défaut).
   expo : gain ; gamma < 1 : relève les ombres sans toucher aux hautes lumières ; floor : plancher de noir
   (le noir le plus profond reste distinct du noir d'écran : lisible sur un écran clair, sans rien révéler). */
export function toneParams(b = 1) {
  const k = Math.min(1, Math.max(0, (b - 0.5) / 1.3));
  return { expo: 0.88 + k * 0.42, gamma: 1.08 - k * 0.38, floor: 0.006 + k * 0.022 };
}
export function toneJS(v, p) { const c = Math.pow(Math.max(0, v * p.expo), p.gamma); return p.floor + Math.min(1, c) * (1 - p.floor); }
