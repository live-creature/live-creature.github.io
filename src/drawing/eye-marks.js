// Oczy ze znaków gracza (D-34), jedna zasada dla Zabawy (creature/creature-parser.js) i Pojedynku
// (fight/fighter-parts.js): oczy są tylko tam, gdzie gracz je zaznaczył, a program niczego nie zgaduje. Znak to kreska
// jednej z dwóch ról (K-1):
//   - `eye` — własne oko: ta kreska mruga, a mniejsza kreska tej samej roli w jej środku jest jego źrenicą;
//   - `eye-spot` — miejsce gotowego oka, które rysuje aplikacja: stuknięcie daje oko najmniejszej wielkości, kółko
//     także wielkość. Ta kreska nie jest tuszem (ink.js).
// Czyste funkcje bez DOM (D-16).

import { APP_CONFIG } from '../config/app-config.js';

/**
 * @typedef {{ minX: number, minY: number, maxX: number, maxY: number }} Box ramka ścieżki, bez grubości kreski
 * @typedef {{ index: number, strokeIndex: number, x: number, y: number, radius: number, pupils: number[], inner: number,
 *   pupilRadius: number }} MarkedEye
 *   index — numer znaku, z którego jest oko; strokeIndex — ta sama kreska dla renderera albo −1, gdy to gotowe oko;
 *   x, y i radius — środek i promień z grubością kreski; pupils — numery kresek źrenic, pupilRadius — promień
 *   największej; inner — promień wnętrza oka, w którym źrenica ma miejsce
 */

/**
 * Czy gracz zaznaczył na rysunku oczy — własne albo gotowe. Bez nich postać ich nie ma, więc kartka o nich przypomina.
 * @param {ReadonlyArray<{ role?: string }>} strokes kreski K-1
 */
export const hasEyes = (strokes) => strokes.some(({ role }) => role === 'eye' || role === APP_CONFIG.eyeSpotRole);

/** Ramka ścieżki kreski, bez jej grubości. @param {ReadonlyArray<number>} points punkty K-1 @returns {Box} */
export function pathBox(points) {
  const box = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  for (let i = 0; i < points.length; i += 2) {
    box.minX = Math.min(box.minX, points[i]);
    box.minY = Math.min(box.minY, points[i + 1]);
    box.maxX = Math.max(box.maxX, points[i]);
    box.maxY = Math.max(box.maxY, points[i + 1]);
  }
  return box;
}

// Miejsce i wielkość znaku razem z grubością kreski; gotowe oko nie jest mniejsze niż po stuknięciu.
function placeMark({ box, half, ready }) {
  const halfWidth = (box.maxX - box.minX) / 2;
  const halfHeight = (box.maxY - box.minY) / 2;
  const drawn = Math.max(halfWidth, halfHeight) + half;
  return {
    x: box.minX + halfWidth,
    y: box.minY + halfHeight,
    halfWidth,
    halfHeight,
    radius: ready ? Math.max(drawn, APP_CONFIG.readyEye.radius) : drawn,
  };
}

/**
 * Gotowe oko, które powstanie z tego znaku — do pokazania na kartce i dla gumki. To samo miejsce i ta sama wielkość co
 * w eyesFromMarks.
 * @param {{ points: ReadonlyArray<number>, lineWidth: number }} stroke kreska K-1 z rolą `eye-spot`
 * @returns {{ x: number, y: number, radius: number }}
 */
export function readyEyeOf({ points, lineWidth }) {
  const { x, y, radius } = placeMark({ box: pathBox(points), half: lineWidth / 2, ready: true });
  return { x, y, radius };
}

/**
 * @param {ReadonlyArray<{ index: number, box: Box, half: number, ready: boolean }>} marks znaki oczu: numer kreski,
 *   ramka, połowa grubości i czy to miejsce gotowego oka
 * @param {{ pupilSizeRatio: number }} options pupilSizeRatio — ile razy oko jest większe od swojej źrenicy (podobne
 *   kreski tuż obok siebie to dwoje oczu)
 * @returns {MarkedEye[]} w kolejności znaków
 */
export function eyesFromMarks(marks, { pupilSizeRatio }) {
  const shapes = marks.map((mark) => {
    const { index, half, ready } = mark;
    const place = placeMark(mark);
    // Wnętrze wzdłuż krótszego boku: w wąskim oku źrenica ma mniej miejsca, niż sugeruje jego wysokość.
    const inner = ready ? 0 : Math.max(0, Math.min(place.halfWidth, place.halfHeight) - half);
    return { index, ready, ...place, inner };
  });
  const holds = (eye, mark) =>
    mark !== eye &&
    !eye.ready &&
    !mark.ready &&
    eye.radius >= mark.radius * pupilSizeRatio &&
    Math.abs(mark.x - eye.x) <= eye.halfWidth &&
    Math.abs(mark.y - eye.y) <= eye.halfHeight;
  // Źrenica należy do oka, w którym leży; kółko w kółku z kropką to nadal jedno oko.
  const outer = shapes.filter((shape) => !shapes.some((other) => holds(other, shape)));
  return outer.map((eye) => {
    const pupils = shapes.filter((shape) => holds(eye, shape) && outer.find((other) => holds(other, shape)) === eye);
    return {
      index: eye.index,
      strokeIndex: eye.ready ? -1 : eye.index,
      x: eye.x,
      y: eye.y,
      radius: eye.radius,
      pupils: pupils.map((pupil) => pupil.index),
      inner: eye.inner,
      pupilRadius: pupils.reduce((most, pupil) => Math.max(most, pupil.radius), 0),
    };
  });
}
