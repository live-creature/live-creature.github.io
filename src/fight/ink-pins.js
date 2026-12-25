// Przypięcie tuszu do łańcucha (E11-02): odwrotność skóry. Skóra (creature/skin.js) z przypięcia (s, d) — miejsce
// wzdłuż łańcucha i odsunięcie w poprzek — liczy punkt; tutaj z punktu rysunku powstaje jego przypięcie. Krzywą
// łańcucha liczy sama skóra (locate), więc w pozie z rysunku każdy punkt wraca na swoje miejsce, także na zgiętym
// łańcuchu ręki albo szyi. Za końcem łańcucha nie ma gdzie przypiąć punktu, dlatego łańcuch najpierw się wydłuża. Od
// ozdoby (E20-06) się nie wydłuża, bo postać ma zostać ta sama, więc jej punkty mają też przesunięcie wzdłuż łańcucha.
// Czyste funkcje bez DOM; używa ich fighter-parser.js.

import { createSkin } from '../creature/skin.js';

// Miejsca na odcinek łańcucha, od których zaczyna się szukanie najbliższego punktu krzywej.
const SCAN_PER_SEGMENT = 16;
// Połowienie przedziału do błędu poniżej miliardowej części łańcucha.
const REFINE_STEPS = 32;
// Wydłużanie końców: dokładność w jednostkach rysunku i limit przejść (każde trochę zmienia krzywą przy końcu).
const COVER_TOLERANCE = 0.01;
const MAX_COVER_PASSES = 12;

/**
 * Krzywa łańcucha do szukania najbliższego miejsca.
 * @returns {{ nearest: (x: number, y: number) => number, ahead: (s: number, x: number, y: number) => number,
 *   locate: (s: number) => { x: number, y: number, dirX: number, dirY: number }, count: number }} nearest — numer
 *   najbliższego z miejsc rozłożonych równo na krzywej (0…count); ahead — o ile punkt wyprzedza miejsce s, licząc
 *   wzdłuż krzywej; w najbliższym miejscu zero
 */
function createCurve(nodes) {
  const segments = nodes.length / 2 - 1;
  // Kierunek zapasowy nie jest potrzebny: sąsiednie węzły są w różnych miejscach, więc krzywa ma styczną.
  const curve = createSkin({ spine: nodes, axis: { dirX: 1, dirY: 0 }, strokes: [] });
  const count = segments * SCAN_PER_SEGMENT;
  const scan = Array.from({ length: count + 1 }, (_, i) => {
    const at = { x: 0, y: 0, dirX: 0, dirY: 0 };
    curve.locate(i / count, 0, at);
    return at;
  });
  const at = { x: 0, y: 0, dirX: 0, dirY: 0 };
  const locate = (s) => {
    curve.locate(s, 0, at);
    return at;
  };
  return {
    count,
    locate,
    ahead(s, x, y) {
      locate(s);
      return (x - at.x) * at.dirX + (y - at.y) * at.dirY;
    },
    nearest(x, y) {
      let nearest = 0;
      let least = Infinity;
      for (let i = 0; i <= count; i += 1) {
        const square = (x - scan[i].x) ** 2 + (y - scan[i].y) ** 2;
        if (square < least) {
          nearest = i;
          least = square;
        }
      }
      return nearest;
    },
  };
}

/**
 * @param {ReadonlyArray<number>} nodes węzły łańcucha [x0, y0, …] w pozie z rysunku, sąsiednie w różnych miejscach
 * @returns {(x: number, y: number, place?: number) => { s: number, d: number, along: number }} przypięcie punktu: s — 0…1
 *   wzdłuż łańcucha, najbliżej punktu albo narzucone (place); d — odsunięcie w poprzek (znak jak w skórze); along —
 *   przesunięcie wzdłuż stycznej: ujemne przed początkiem łańcucha, dodatnie za końcem, a najbliżej punktu między nimi zero
 */
export function createPinner(nodes) {
  const { count, locate, ahead, nearest: nearestTo } = createCurve(nodes);
  const closest = (x, y) => {
    const nearest = nearestTo(x, y);
    if (nearest === 0 && ahead(0, x, y) <= 0) return 0;
    if (nearest === count && ahead(1, x, y) >= 0) return 1;
    let low = Math.max(0, nearest - 1) / count;
    let high = Math.min(count, nearest + 1) / count;
    for (let step = 0; step < REFINE_STEPS; step += 1) {
      const middle = (low + high) / 2;
      if (ahead(middle, x, y) > 0) low = middle;
      else high = middle;
    }
    return (low + high) / 2;
  };
  return (x, y, place = closest(x, y)) => {
    const at = locate(place);
    const [dx, dy] = [x - at.x, y - at.y];
    return { s: place, d: dy * at.dirX - dx * at.dirY, along: dx * at.dirX + dy * at.dirY };
  };
}

/**
 * Przypina kreskę ozdoby. Zgina się ona razem z częścią, chyba że rozerwałaby się w ruchu (dlaczego — maxStretch
 * w fight-config.js): wtedy w całości trzyma się miejsca, którym dotyka części.
 * @param {ReturnType<typeof createPinner>} pin
 * @param {ReadonlyArray<number>} points punkty kreski [x0, y0, …]
 * @param {readonly [number, number]} hold miejsce, którym trzyma się części
 * @param {{ length: number, maxStretch: number, slack: number }} chain length — długość łańcucha; maxStretch — ile razy
 *   dalej od siebie niż na rysunku mogą na nim leżeć sąsiednie punkty, ponad odległość slack
 * @returns {{ pins: number[], along: number[] }} przypięcia [s0, d0, …] i przesunięcie wzdłuż łańcucha każdego punktu
 */
export function pinDetail(pin, points, hold, { length, maxStretch, slack }) {
  const pinAll = (place) => {
    const [pins, along] = [[], []];
    for (let i = 0; i < points.length; i += 2) {
      const at = pin(points[i], points[i + 1], place);
      pins.push(at.s, at.d);
      along.push(at.along);
    }
    return { pins, along };
  };
  const loose = pinAll();
  for (let i = 2; i < points.length; i += 2) {
    const step = Math.hypot(points[i] - points[i - 2], points[i + 1] - points[i - 1]);
    if (Math.abs(loose.pins[i] - loose.pins[i - 2]) * length > maxStretch * step + slack) return pinAll(pin(...hold).s);
  }
  return loose;
}

/**
 * Wydłuża końce łańcucha w ich kierunku tak, żeby żaden punkt nie wystawał za niego.
 * @param {ReadonlyArray<number>} nodes
 * @param {ReadonlyArray<ReadonlyArray<number>>} lines punkty do objęcia: listy [x0, y0, …]
 * @returns {number[]} węzły: te same poza pierwszym i ostatnim
 */
export function coverPoints(nodes, lines) {
  const covered = [...nodes];
  const last = covered.length - 2;
  const stretch = (end, inner, by) => {
    const [dx, dy] = [covered[end] - covered[inner], covered[end + 1] - covered[inner + 1]];
    const length = Math.hypot(dx, dy);
    covered[end] += (dx / length) * by;
    covered[end + 1] += (dy / length) * by;
  };
  for (let pass = 0; pass < MAX_COVER_PASSES; pass += 1) {
    // Liczy się tylko tusz, który ma najbliżej do końca łańcucha — bez dokładnego przypinania reszty, bo to ona
    // zajmuje najwięcej czasu, a podgląd na kartce liczy się po każdej kresce (E15-02).
    const { count, ahead, nearest } = createCurve(covered);
    let [before, after] = [0, 0];
    for (const points of lines) {
      for (let i = 0; i < points.length; i += 2) {
        const at = nearest(points[i], points[i + 1]);
        if (at === 0) before = Math.max(before, -ahead(0, points[i], points[i + 1]));
        else if (at === count) after = Math.max(after, ahead(1, points[i], points[i + 1]));
      }
    }
    if (before <= COVER_TOLERANCE && after <= COVER_TOLERANCE) break;
    if (before > 0) stretch(0, 2, before);
    if (after > 0) stretch(last, last - 2, after);
  }
  return covered;
}
