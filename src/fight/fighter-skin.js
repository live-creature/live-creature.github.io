// Skóra zawodnika (E11-03): cała postać jako jeden rysunek z wielu łańcuchów. Każdy łańcuch opisu (K-5) ma własną
// skórę silnika (creature/skin.js) — tę samą, która deformuje stworka Zabawy — więc tusz ręki idzie za ręką, a tusz
// głowy, razem z włosami, za głową. Na zewnątrz wychodzi jedna lista kresek i jedna lista oczu, w kształcie, którego
// oczekuje renderer.
// Skóra nie zna fizyki: węzły pisze jej właściciel — ciało zawodnika u hosta, poza z sieci u gościa albo piaskownica.
// Bez DOM i bez alokacji w klatce (§4.4).

import { createEyeLayout } from '../creature/animation/blinking.js';
import { createSkin } from '../creature/skin.js';

/**
 * @param {import('./fighter-parser.js').Fighter} fighter opis zawodnika (K-5)
 * @param {{ minLine?: number }} [options] minLine — najmniejsza grubość kreski w jednostkach areny: postać zmniejszona do
 *   wielkości z areny miałaby na telefonie kreski cieńsze od piksela
 * @returns {{
 *   chains: Array<{ nodes: Float64Array, widths: Float64Array,
 *     locate: (s: number, d: number, target: { x: number, y: number, dirX?: number, dirY?: number }) => void }>,
 *   strokes: Array<{ id: number, lineWidth: number, points: Float64Array }>,
 *   eyes: ReturnType<typeof createEyeLayout>['eyes'],
 *   pose: (openness?: number) => void,
 *   fold: (x: number, share: number) => void,
 *   look: (x: number, y: number) => void,
 *   inkBounds: (out: { minX: number, minY: number, maxX: number, maxY: number }) => void,
 * }} chains — w kolejności łańcuchów opisu: węzły i grubość, które właściciel pisze przed pose (na starcie poza
 *   z rysunku), i miejsce (s, d) na bieżącym łańcuchu — np. staw części, która z niego wyrasta; strokes — cała postać
 *   w bieżącej pozie; eyes — oczy zaznaczone przez gracza (D-34) dla renderera, z numerami kresek w strokes: bez
 *   zaznaczonych lista jest pusta; pose — przelicza kreski i oczy z bieżących węzłów, openness — otwarcie powiek
 *   0…1; fold — obrót postaci na ekranie dla następnych pose: wszystko, co rysuje, zwęża się w poziomie wokół prostej x
 *   do tej części szerokości (1 — wcale, −1 — odbicie); look — spojrzenie wszystkich oczu, wektor w kole jednostkowym; inkBounds — wpisuje do out ramkę wszystkiego,
 *   co renderer narysuje w pozie z ostatniego pose: kreski z ich grubością, gotowe oczy i przesunięcie spojrzenia
 *   (scena wycina nią warstwę zawodnika, E14-01); postać bez skończonych punktów daje ramkę odwróconą (minX > maxX).
 *   Układ: jednostki areny, jak w opisie
 */
export function createFighterSkin(fighter, { minLine = 0 } = {}) {
  const thicken = (strokes) => strokes.map((stroke) => (stroke.lineWidth < minLine ? { ...stroke, lineWidth: minLine } : stroke));
  // Ozdoby (E20-06) za kreskami części: numery kresek w opisie jej oczu się nie zmieniają.
  const skins = fighter.chains.map(({ nodes, axis, strokes, details }) =>
    createSkin({ spine: nodes, axis, strokes: thicken([...strokes, ...details]) }),
  );
  const strokes = skins.flatMap((skin) => skin.strokes);

  // Oczy łańcucha wskazują jego kreski, a renderer dostaje kreski całej postaci — numery przesuwają się o kreski
  // wcześniejszych łańcuchów. Łańcuch bez oczu nie potrzebuje układu.
  const layouts = [];
  let offset = 0;
  fighter.chains.forEach(({ axis, strokes: own, details, eyes }, index) => {
    if (eyes.length > 0) {
      const toFighter = (strokeIndex) => (strokeIndex < 0 ? strokeIndex : strokeIndex + offset);
      const shifted = eyes.map((eye) => ({ ...eye, strokeIndex: toFighter(eye.strokeIndex), pupils: eye.pupils.map(toFighter) }));
      layouts.push({ layout: createEyeLayout({ axis, strokes, eyes: shifted }), locate: skins[index].locate });
    }
    offset += own.length + details.length;
  });

  const eyes = layouts.flatMap(({ layout }) => layout.eyes);
  let foldX = 0;
  let foldShare = 1;
  function pose(openness = 1) {
    for (let i = 0; i < skins.length; i += 1) skins[i].pose();
    for (let i = 0; i < layouts.length; i += 1) layouts[i].layout.place(layouts[i].locate, openness);
    if (foldShare === 1) return;
    for (let s = 0; s < strokes.length; s += 1) {
      const { points } = strokes[s];
      for (let i = 0; i < points.length; i += 2) points[i] = foldX + foldShare * (points[i] - foldX);
    }
    for (let i = 0; i < eyes.length; i += 1) eyes[i].x = foldX + foldShare * (eyes[i].x - foldX);
  }
  pose();
  // Spojrzenie przesuwa kreski narysowanych oczu poza ich punkty — najwyżej o tyle (travel z blinking.js).
  const lookReach = eyes.reduce((most, eye) => (eye.strokeIndex < 0 ? most : Math.max(most, eye.travel)), 0);

  return {
    chains: skins.map(({ nodes, widths, locate }) => ({ nodes, widths, locate })),
    strokes,
    eyes,
    inkBounds(out) {
      let [minX, minY, maxX, maxY] = [Infinity, Infinity, -Infinity, -Infinity];
      for (let s = 0; s < strokes.length; s += 1) {
        const { points } = strokes[s];
        const reach = strokes[s].lineWidth / 2 + lookReach;
        for (let i = 0; i < points.length; i += 2) {
          if (points[i] - reach < minX) minX = points[i] - reach;
          if (points[i] + reach > maxX) maxX = points[i] + reach;
          if (points[i + 1] - reach < minY) minY = points[i + 1] - reach;
          if (points[i + 1] + reach > maxY) maxY = points[i + 1] + reach;
        }
      }
      // Gotowe oko nie ma kreski: to koło o swoim promieniu, a źrenica zostaje w jego środku.
      for (let i = 0; i < eyes.length; i += 1) {
        const { strokeIndex, x, y, radius } = eyes[i];
        if (strokeIndex >= 0) continue;
        if (x - radius < minX) minX = x - radius;
        if (x + radius > maxX) maxX = x + radius;
        if (y - radius < minY) minY = y - radius;
        if (y + radius > maxY) maxY = y + radius;
      }
      out.minX = minX;
      out.minY = minY;
      out.maxX = maxX;
      out.maxY = maxY;
    },
    pose,
    fold(x, share) {
      foldX = x;
      foldShare = share;
    },
    look(x, y) {
      for (let i = 0; i < layouts.length; i += 1) layouts[i].layout.look(x, y);
    },
  };
}
