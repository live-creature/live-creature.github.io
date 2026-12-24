// Podgląd zawodnika na kartce (E15-02, §1.5): co silnik już rozumie z niedokończonego rysunku i czego mu brakuje. Daje
// szkielet z części połączonych z kręgosłupem, więc kości rosną razem z rysunkiem, cechy z jego proporcji (E18-01)
// i jedną wskazówkę naraz — kartka mówi jednym zdaniem, co zrobić teraz, zamiast wyliczać wszystkie braki. Zdania zna
// widok (ui/ ze słownikiem), a tu jest tylko rodzaj wskazówki; łączy ich modes/fight-mode.js. Bez DOM: rysuje na podanym
// kontekście.

import { applySheetTransform } from '../drawing/canvas.js';
import { FIGHT_CONFIG } from './fight-config.js';
import { parseSketch } from './fighter-parser.js';
import { drawXray } from './fighter-xray.js';

/**
 * @typedef {{ type: 'missing' | 'detached' | 'no-role', part: string | null }} FighterAdvice
 *   rodzaj i część jak w powodach odmowy (FighterProblem w fighter-parts.js); part jest null przy kreskach bez roli
 * @typedef {{
 *   advice: FighterAdvice | null,
 *   strokes: number[],
 *   traits: import('./fighter-traits.js').Traits | null,
 *   draw: (ctx: CanvasRenderingContext2D, size: { width: number, height: number }, style: { paper: string }) => void,
 * }} FighterPreview
 *   advice — co zrobić teraz; null — z rysunku powstaje zawodnik; strokes — numery kresek, których dotyczy, do
 *   pokazania na kartce (przy braku części pusta lista); traits — cechy z tego, co już jest; null — nie ma kręgosłupa;
 *   draw — szkielet na kartce wpisanej w obszar `size`
 *   (w pikselach CSS, jak drawStrokes), paper — kolor kartki, którym wypełnione są stawy; bez kręgosłupa nic nie rysuje
 */

// Kolejność wskazówek. Bez kręgosłupa nie ma do czego łączyć, więc on pierwszy; potem kreski do poprawienia — gracz
// właśnie je narysował — a dopiero na końcu części, których jeszcze nie ma.
const isMissing = (part) => (problem) => problem.type === 'missing' && problem.part === part;
const ORDER = Object.freeze([
  (problem) => problem.type === 'no-role',
  isMissing('spine'),
  (problem) => problem.type === 'detached',
  isMissing('head'),
  isMissing('limb'),
]);

/**
 * @param {Parameters<typeof parseSketch>[0] & { width: number, height: number }} snapshot migawka rysunku (K-1)
 * @param {typeof FIGHT_CONFIG} [config]
 * @returns {FighterPreview}
 */
export function previewFighter(snapshot, config = FIGHT_CONFIG) {
  const { fighter, problems } = parseSketch(snapshot, config);
  const first = ORDER.map((matches) => problems.find(matches)).find(Boolean) ?? null;
  // Dwie luźne ręce to dwa powody, ale jedno zdanie — kartka pokazuje wtedy obie.
  const same = first ? problems.filter(({ type, part }) => type === first.type && part === first.part) : [];
  const { width, height } = snapshot;

  return {
    advice: first && { type: first.type, part: first.part ?? null },
    strokes: same.flatMap(({ strokes = [] }) => strokes),
    traits: fighter?.traits ?? null,
    draw(ctx, size, { paper }) {
      if (fighter === null) return;
      const { origin, scale } = fighter;
      // Wymiary kości są w jednostkach kartki, a rentgen liczy je od wielkości postaci — ta rośnie z każdą kreską.
      const { bone, joint, root, boneAlpha } = config.preview;
      const unit = scale / fighter.size;
      ctx.save();
      applySheetTransform(ctx, { width, height }, size);
      ctx.translate(origin.x, origin.y);
      ctx.scale(1 / scale, 1 / scale);
      drawXray(ctx, fighter, fighter.chains, { bone: bone * unit, joint: joint * unit, root: root * unit, radiusAlpha: 0, boneAlpha, paper });
      ctx.restore();
    },
  };
}
