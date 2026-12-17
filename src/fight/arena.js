// Arena Pojedynku (E12-02, D-23): sama geometria — platforma z krawędziami, miejsca startu, granice wypadnięcia i kadr
// kamery, w jednostkach areny (postać ma 400, oś y w dół, góra platformy to y = 0). Kontakt z platformą liczy silnik
// (setGround, K-3), a skutek wypadnięcia — mecz. Wymiary stoją w fight-config.js. Bez DOM.

import { FIGHT_CONFIG } from './fight-config.js';

/**
 * @typedef {{
 *   platform: Readonly<{ y: number, minX: number, maxX: number }>,
 *   starts: ReadonlyArray<Readonly<{ x: number, y: number }>>,
 *   bounds: Readonly<{ minX: number, maxX: number, maxY: number }>,
 *   view: Readonly<{ x: number, y: number, width: number, height: number }>,
 * }} Arena
 *   platform — góra i ściany bloku, jak w setGround silnika; starts — gdzie stają kolejni zawodnicy (środek masy
 *   nad x, stopy na y); bounds — granice wypadnięcia: w bok i w dół, w górę ich nie ma; view — kadr kamery
 */

/**
 * @param {typeof FIGHT_CONFIG['arena']} [settings]
 * @returns {Arena} zamrożona
 */
export function createArena(settings = FIGHT_CONFIG.arena) {
  const { platformHalfWidth, startOffset, viewSide, viewAbove, viewBelow, outMargin } = settings;
  return Object.freeze({
    platform: Object.freeze({ y: 0, minX: -platformHalfWidth, maxX: platformHalfWidth }),
    starts: Object.freeze([Object.freeze({ x: -startOffset, y: 0 }), Object.freeze({ x: startOffset, y: 0 })]),
    bounds: Object.freeze({ minX: -viewSide - outMargin, maxX: viewSide + outMargin, maxY: viewBelow + outMargin }),
    view: Object.freeze({ x: -viewSide, y: -viewAbove, width: 2 * viewSide, height: viewAbove + viewBelow }),
  });
}

/**
 * Czy punkt (środek masy zawodnika) jest za granicą wypadnięcia. Wyskok ponad kadr nie jest wypadnięciem.
 * @param {Arena} arena
 * @param {number} x
 * @param {number} y
 */
export function isOut({ bounds }, x, y) {
  return x < bounds.minX || x > bounds.maxX || y > bounds.maxY;
}
