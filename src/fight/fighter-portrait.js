// Portret zawodnika (E16-06): mały, nieruchomy obrazek do wyboru zawodnika — ta sama skóra i ten sam renderer co na
// arenie, więc na obrazku jest dokładnie ta postać, która wyjdzie walczyć. Bez pętli klatek i bez własnego płótna:
// rysuje na kontekście, który poda widok, bo scena walki (fight-scene.js) na każdą kartę wyboru byłaby zbyt droga.

import { createCreatureRenderer } from '../creature/render/creature-renderer.js';
import { FIGHT_CONFIG } from './fight-config.js';
import { createFighterSkin } from './fighter-skin.js';

/**
 * @param {import('./fighter-parser.js').Fighter} fighter opis zawodnika (K-5)
 * @param {string} color atrament portretu, jak kolor gracza na arenie
 * @param {typeof FIGHT_CONFIG} [config]
 * @returns {(ctx: CanvasRenderingContext2D, size: { width: number, height: number }) => void} rysuje postać w pozie
 *   z rysunku, całą i wyśrodkowaną w obszarze size (piksele CSS, jak w createCanvas); płótno ma być puste, bo gotowe oczy
 *   to otwory w tuszu
 */
export function createPortrait(fighter, color, config = FIGHT_CONFIG) {
  const skin = createFighterSkin(fighter);
  const box = { minX: 0, minY: 0, maxX: 0, maxY: 0 };
  skin.inkBounds(box);
  const margin = fighter.size * config.scene.margin;
  const frame = {
    x: box.minX - margin,
    y: box.minY - margin,
    width: box.maxX - box.minX + 2 * margin,
    height: box.maxY - box.minY + 2 * margin,
  };
  const { width, height } = frame;
  return createCreatureRenderer({ width, height, strokes: skin.strokes, eyes: skin.eyes, style: { color }, frame }).draw;
}
