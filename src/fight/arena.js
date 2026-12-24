// Areny Pojedynku (E12-02, D-23, D-42): sama geometria — platforma z krawędziami, miejsca startu, granice wypadnięcia i kadr
// kamery, w jednostkach areny (postać ma 230, oś y w dół). Punkt (0, 0) to środek góry platformy, gdziekolwiek leży ona na
// rysunku. Kontakt z platformą liczy silnik (setGround, K-3), a skutek wypadnięcia — mecz. Nic poza nią nikogo nie
// zatrzymuje: ani jej bok, ani brzeg ekranu (D-42) — zza kadru też można wrócić, dopóki nie minie się granicy.
// Lista aren i ich wymiary stoją w fight-config.js, a rysuje je arena-picture.js. Bez DOM.

import { FIGHT_CONFIG } from './fight-config.js';

/**
 * @typedef {{
 *   name: string,
 *   platform: Readonly<{ y: number, minX: number, maxX: number }>,
 *   starts: ReadonlyArray<Readonly<{ x: number, y: number }>>,
 *   bounds: Readonly<{ minX: number, maxX: number, maxY: number }>,
 *   view: Readonly<{ x: number, y: number, width: number, height: number }>,
 * }} Arena
 *   name — nazwa z listy aren, a zarazem jej rysunku; platform — góra i krawędzie, jak w setGround silnika; starts — gdzie
 *   stają kolejni zawodnicy (środek masy nad x, stopy na y); bounds — granice wypadnięcia: w bok i w dół, w górę ich nie
 *   ma; view — kadr kamery, równy całemu rysunkowi
 */

/**
 * Arena z listy; nieznana nazwa (np. od hosta z nowszą wersją gry) to błąd, bo na innej arenie walka wyglądałaby inaczej.
 * @param {string} [name] bez niej pierwsza z listy
 * @param {typeof FIGHT_CONFIG['arena']} [settings]
 * @returns {Arena} zamrożona
 */
export function createArena(name, settings = FIGHT_CONFIG.arena) {
  const { list, outSide, outBelow } = settings;
  const found = name === undefined ? list[0] : list.find((one) => one.name === name);
  if (found === undefined) throw new TypeError(`Nie ma areny „${name}”.`);
  const { width, height, platform, starts } = found;
  const center = (platform.left + platform.right) / 2;
  const half = (platform.right - platform.left) / 2;
  return Object.freeze({
    name: found.name,
    platform: Object.freeze({ y: 0, minX: -half, maxX: half }),
    starts: Object.freeze(starts.map((x) => Object.freeze({ x: x - center, y: 0 }))),
    bounds: Object.freeze({ minX: -center - outSide, maxX: width - center + outSide, maxY: height - platform.top + outBelow }),
    view: Object.freeze({ x: -center, y: -platform.top, width, height }),
  });
}

/**
 * Nazwa areny na nowy mecz: losowa z listy, więc nowa arena wchodzi do gry sama.
 * @param {() => number} [random]
 * @param {typeof FIGHT_CONFIG['arena']} [settings]
 * @returns {string}
 */
export const pickArena = (random = Math.random, { list } = FIGHT_CONFIG.arena) => list[Math.floor(random() * list.length)].name;

/**
 * Czy punkt (środek masy zawodnika) jest za granicą wypadnięcia. Wyskok ponad kadr nie jest wypadnięciem.
 * @param {Arena} arena
 * @param {number} x
 * @param {number} y
 */
export function isOut({ bounds }, x, y) {
  return x < bounds.minX || x > bounds.maxX || y > bounds.maxY;
}
