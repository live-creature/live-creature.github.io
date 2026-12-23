// Rentgen zawodnika (E11-04): szkielet narysowany na postaci — kości i stawy w kolorach części ciała oraz koła
// promieni, którymi części będą się zderzać. Pokazuje, jak program zrozumiał rysunek: w piaskownicy, a od E15-02 na
// kartce zawodnika. Rysuje na podanym kontekście w jednostkach areny (przekształcenie ustawia wołający), więc nie
// zna DOM ani sceny.

import { APP_CONFIG } from '../config/app-config.js';

// Ogon i skrzydła mają tylko gotowi zawodnicy, więc w palecie gracza nie ma dla nich koloru.
const EXTRA_COLORS = Object.freeze({ tail: '#8a5a00', wing: '#7a4fd0' });
const colorOf = (role) => APP_CONFIG.fighterPartColors[role] ?? EXTRA_COLORS[role];

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {import('./fighter-parser.js').Fighter} fighter opis zawodnika (K-5): role, promienie i wielkość
 * @param {ReadonlyArray<{ nodes: ArrayLike<number> }>} chains łańcuchy w bieżącej pozie (skóra zawodnika), w kolejności
 *   opisu
 * @param {{ bone: number, joint: number, root: number, radiusAlpha: number, boneAlpha?: number, paper?: string }} look
 *   grubość kości i promienie kropek w wielkościach postaci (FIGHT_CONFIG.xray): joint — staw, root — obrączka
 *   w miejscu zaczepienia części; radiusAlpha — krycie kół zderzeń (0 — bez kół); boneAlpha — krycie kości; paper —
 *   kolor wypełnienia stawów: na kartce tusz ma ten sam kolor co kości, więc pełnych kropek nie byłoby na nim widać
 */
export function drawXray(ctx, fighter, chains, look) {
  const { size } = fighter;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.lineWidth = size * look.bone;
  // Najpierw koła wszystkich części, potem kości: duży brzuch nie może przykryć stawu ręki.
  for (let i = 0; i < chains.length && look.radiusAlpha > 0; i += 1) {
    const { role, radii } = fighter.chains[i];
    const { nodes } = chains[i];
    ctx.fillStyle = colorOf(role);
    ctx.globalAlpha = look.radiusAlpha;
    for (let k = 0; k < radii.length; k += 1) fillCircle(ctx, nodes[2 * k], nodes[2 * k + 1], radii[k]);
  }
  ctx.globalAlpha = 1;
  for (let i = 0; i < chains.length; i += 1) {
    const { nodes } = chains[i];
    const color = colorOf(fighter.chains[i].role);
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(nodes[0], nodes[1]);
    for (let k = 2; k < nodes.length; k += 2) ctx.lineTo(nodes[k], nodes[k + 1]);
    ctx.globalAlpha = look.boneAlpha ?? 1;
    ctx.stroke();
    ctx.globalAlpha = 1;
    if (look.paper) ctx.fillStyle = look.paper;
    for (let k = 2; k < nodes.length; k += 2) {
      fillCircle(ctx, nodes[k], nodes[k + 1], size * look.joint);
      if (look.paper) ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(nodes[0], nodes[1], size * look.root, 0, 2 * Math.PI);
    if (look.paper) ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

function fillCircle(ctx, x, y, radius) {
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, 2 * Math.PI);
  ctx.fill();
}
