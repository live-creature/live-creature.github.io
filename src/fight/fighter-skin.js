// Skóra zawodnika (E11-03): cała postać jako jeden rysunek z wielu łańcuchów. Każdy łańcuch opisu (K-5) ma własną
// skórę silnika (creature/skin.js) — tę samą, która deformuje stworka Zabawy — więc tusz ręki idzie za ręką, a tusz
// głowy za głową. Na zewnątrz wychodzi jedna lista kresek i jedna lista oczu, w kształcie, którego oczekuje renderer.
// Skóra nie zna fizyki: węzły pisze jej właściciel — ciało zawodnika u hosta, poza z sieci u gościa albo piaskownica.
// Bez DOM i bez alokacji w klatce (§4.4).

import { createEyeLayout } from '../creature/animation/blinking.js';
import { createSkin } from '../creature/skin.js';

/**
 * @param {import('./fighter-parser.js').Fighter} fighter opis zawodnika (K-5)
 * @returns {{
 *   chains: Array<{ nodes: Float64Array, widths: Float64Array,
 *     locate: (s: number, d: number, target: { x: number, y: number, dirX?: number, dirY?: number }) => void }>,
 *   strokes: Array<{ id: number, lineWidth: number, points: Float64Array }>,
 *   eyes: ReturnType<typeof createEyeLayout>['eyes'],
 *   pose: (openness?: number) => void,
 *   look: (x: number, y: number) => void,
 * }} chains — w kolejności łańcuchów opisu: węzły i grubość, które właściciel pisze przed pose (na starcie poza
 *   z rysunku), i miejsce (s, d) na bieżącym łańcuchu — np. staw części, która z niego wyrasta; strokes — cała postać
 *   w bieżącej pozie; eyes — oczy zaznaczone przez gracza (D-34) dla renderera, z numerami kresek w strokes: bez
 *   zaznaczonych lista jest pusta; pose — przelicza kreski i oczy z bieżących węzłów, openness — otwarcie powiek
 *   0…1; look — spojrzenie wszystkich oczu, wektor w kole jednostkowym. Układ: jednostki areny, jak w opisie
 */
export function createFighterSkin(fighter) {
  const skins = fighter.chains.map(({ nodes, axis, strokes }) => createSkin({ spine: nodes, axis, strokes }));
  const strokes = skins.flatMap((skin) => skin.strokes);

  // Oczy łańcucha wskazują jego kreski, a renderer dostaje kreski całej postaci — numery przesuwają się o kreski
  // wcześniejszych łańcuchów. Łańcuch bez oczu nie dostaje układu: createEyeLayout dorysowałby mu własne, a zawodnik
  // ma tylko oczy zaznaczone przez gracza.
  const layouts = [];
  let offset = 0;
  fighter.chains.forEach(({ axis, strokes: own, eyes }, index) => {
    if (eyes.length > 0) {
      const toFighter = (strokeIndex) => (strokeIndex < 0 ? strokeIndex : strokeIndex + offset);
      const shifted = eyes.map((eye) => ({ ...eye, strokeIndex: toFighter(eye.strokeIndex), pupils: eye.pupils.map(toFighter) }));
      layouts.push({ layout: createEyeLayout({ axis, strokes, eyes: shifted }), locate: skins[index].locate });
    }
    offset += own.length;
  });

  function pose(openness = 1) {
    for (let i = 0; i < skins.length; i += 1) skins[i].pose();
    for (let i = 0; i < layouts.length; i += 1) layouts[i].layout.place(layouts[i].locate, openness);
  }
  pose();

  return {
    chains: skins.map(({ nodes, widths, locate }) => ({ nodes, widths, locate })),
    strokes,
    eyes: layouts.flatMap(({ layout }) => layout.eyes),
    pose,
    look(x, y) {
      for (let i = 0; i < layouts.length; i += 1) layouts[i].layout.look(x, y);
    },
  };
}
