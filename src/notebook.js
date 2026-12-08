/* Carnet : carte mentale dessinée à la main (pièces visitées), notes lues, objets, objectifs. Pas de HUD. */
const LEVELS = [['U', "Étage"], ['G', 'Rez-de-chaussée'], ['C', 'Cave']];
function jit(seed) { let s = seed; return () => { s = (s * 16807) % 2147483647; return (s / 2147483647 - 0.5); }; }
function sketchRect(g, x0, y0, x1, y1, seed) {
  const r = jit(seed);
  for (let pass = 0; pass < 2; pass++) {
    g.beginPath();
    const pts = [[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]];
    pts.forEach(([x, y], i) => { const jx = x + r() * 2.5, jy = y + r() * 2.5; i ? g.lineTo(jx, jy) : g.moveTo(jx, jy); });
    g.stroke();
  }
}
export function drawMap(cv, game) {
  const g = cv.getContext('2d'), W = cv.width, H = cv.height;
  g.clearRect(0, 0, W, H);
  const pad = 26, cw = (W - pad * 2), rowH = (H - 20) / 3, s = Math.min(cw / 16, (rowH - 26) / 12);
  g.font = '15px Fell, Georgia, serif'; g.textBaseline = 'top';
  LEVELS.forEach(([lvl, name], li) => {
    const oy = 10 + li * rowH + 20, ox = pad + (cw - 16 * s) / 2;
    g.fillStyle = 'rgba(40,30,25,0.75)'; g.fillText(name, ox, oy - 19);
    for (const r of game.rooms) {
      if (r.lvl !== lvl) continue;
      const seen = game.visited.has(r.id);
      const x0 = ox + r.min.x * s, x1 = ox + r.max.x * s, y0 = oy + r.min.z * s, y1 = oy + r.max.z * s;
      if (seen && r.lightLevel > 0.4) { g.fillStyle = 'rgba(230,170,60,0.32)'; g.fillRect(x0 + 2, y0 + 2, x1 - x0 - 4, y1 - y0 - 4); }
      if (seen && !r.alive) { g.strokeStyle = 'rgba(120,20,15,0.7)'; g.lineWidth = 1.2; g.beginPath(); g.moveTo(x0 + 4, y0 + 4); g.lineTo(x1 - 4, y1 - 4); g.stroke(); }
      g.strokeStyle = seen ? 'rgba(35,25,20,0.85)' : 'rgba(35,25,20,0.16)'; g.lineWidth = seen ? 1.4 : 1;
      if (!seen) g.setLineDash([3, 4]);
      sketchRect(g, x0, y0, x1, y1, r.id.length * 97 + li);
      g.setLineDash([]);
      if (seen) { g.fillStyle = 'rgba(35,25,20,0.8)'; g.font = '11px Fell, Georgia, serif'; g.fillText(r.def.name.replace(/^(la |le |l'|les )/, ''), x0 + 4, y0 + 4); g.font = '15px Fell, Georgia, serif'; }
    }
    // marques : où sont les choses vues
    for (const m of game.marks) {
      if (m.lvl !== lvl) continue;
      g.fillStyle = m.col || 'rgba(35,25,20,0.8)'; g.font = '13px Fell, Georgia, serif'; g.fillText(m.sym, ox + m.x * s - 4, oy + m.z * s - 7);
    }
    const p = game.player.pos, plvl = p.y < -1 ? 'C' : p.y > 1.6 ? 'U' : 'G';
    if (plvl === lvl) { const x = ox + p.x * s, y = oy + p.z * s; g.strokeStyle = 'rgba(140,20,15,0.95)'; g.lineWidth = 2; g.beginPath(); g.moveTo(x - 5, y - 5); g.lineTo(x + 5, y + 5); g.moveTo(x + 5, y - 5); g.lineTo(x - 5, y + 5); g.stroke(); }
  });
}
export function notebookHTML(game) {
  const inv = game.inv, esc = (t) => t.replace(/[<&>]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;' }[c]));
  const lines = [];
  if (inv.torch) lines.push(`Lampe torche, piles ${inv.battery > 0.66 ? 'neuves' : inv.battery > 0.33 ? 'à moitié' : inv.battery > 0.05 ? 'presque mortes' : 'mortes'}`);
  if (inv.piles) lines.push(`Piles de rechange : ${inv.piles}`);
  if (inv.bougies) lines.push(`Bougies : ${inv.bougies}`);
  if (inv.matches) lines.push(`Allumettes : ${inv.matches}`);
  if (inv.fusibles) lines.push(`Fusibles : ${inv.fusibles}`);
  if (inv.cle) lines.push('La clé de la porte d\'entrée');
  const obj = ['Garder la lumière jusqu\'à 6 h.'];
  if (game.read.has('n4') && !inv.cle) obj.push(`Trouver la clé : ${game.items.key.clue}.`);
  if (inv.cle) obj.push('La porte d\'entrée. Partir.');
  if (game.read.size >= 7) obj.push(game.hourNow >= 3 && game.hourNow < 6 ? 'Allumer la veilleuse de Lucie.' : 'Attendre 3 h. Puis la veilleuse.');
  const notes = [...game.read].map((id) => game.noteById[id]).filter(Boolean);
  return `<h3>Ce qu'il faut faire</h3><ul>${obj.map((o) => `<li>${esc(o)}</li>`).join('')}</ul>
    <h3>Dans mes poches</h3>${lines.length ? `<ul>${lines.map((o) => `<li>${esc(o)}</li>`).join('')}</ul>` : '<p class="nb-empty">Rien.</p>'}
    <h3>Notes trouvées (${notes.length}/7)</h3>${notes.length ? notes.map((n) => `<details><summary>${esc(n.title)}</summary><p>${esc(n.text(game.items.key))}</p></details>`).join('') : '<p class="nb-empty">Aucune.</p>'}`;
}
