// Analiza wielokreskowego rysunku (E4-02): z dowolnych kresek robi opis postaci dla szkieletu (D-13).
// Rysunek to dowolny zbiór kresek: gumka tnie je na kawałki (także kropki), cofnięcie starcia zmienia
// kolejność, a gość rysuje, co chce (D-03). Dlatego żadna heurystyka nie zależy od liczby, kolejności
// ani ciągłości kresek — wszystko liczy się z chmury punktów ważonej długością tuszu:
//   1. oś ciała — główny kierunek rozrzutu tuszu (kowariancja); rysunek zbyt okrągły dostaje oś
//      pionową, bo jego kierunek główny jest przypadkowy, a stworki stoją;
//   2. przypisanie kresek — każdy punkt dostaje współrzędne względem osi (s — położenie wzdłuż,
//      d — odległość w poprzek), więc rig odtwarza rysunek co do punktu i deformuje go razem z osią;
//   3. oczy — tylko te, które gracz zaznaczył (D-34, eye-marks.js): własne kreski z rolą `eye` i gotowe
//      w miejscach znaków `eye-spot`. Program ich nie zgaduje, więc rysunek bez zaznaczonych oczu ich nie ma;
//   4. głowa — u stworka pionowego górny koniec osi (stworki stoją), u poziomego bliższy oczom, a bez oczu lewy.
// Znak gotowego oka nie jest tuszem: nie waży, nie wpływa na kierunek osi i nie ma go wśród kresek opisu.
// Parser jest czystą funkcją bez DOM (D-16); progi są w creature-config.js (§4.5).

import { eyesFromMarks, pathBox } from '../drawing/eye-marks.js';
import { isInk } from '../drawing/ink.js';
import { CREATURE_CONFIG } from './creature-config.js';

/**
 * @typedef {{
 *   bounds: { minX: number, minY: number, maxX: number, maxY: number, diag: number },
 *   axis: { headX: number, headY: number, tailX: number, tailY: number, length: number,
 *     dirX: number, dirY: number, normX: number, normY: number, elongation: number },
 *   spine: number[],
 *   spineMasses: number[],
 *   strokes: Array<{ id: number, lineWidth: number, points: ReadonlyArray<number>, pins: number[] }>,
 *   eyes: Array<{ strokeIndex: number, x: number, y: number, radius: number, s: number, d: number,
 *     pupils: number[], inner: number, pupilRadius: number }>,
 * }} CreatureDescription
 *   bounds — ramka tuszu z grubością kresek; axis — oś ciała od głowy do ogona (dir — jednostkowy
 *   kierunek głowa→ogon, norm — prostopadły, elongation — wydłużoność rysunku); spine — płaska lista
 *   [x0, y0, …] węzłów osi od głowy; spineMasses — masa każdego węzła z rozkładu tuszu wzdłuż osi
 *   (średnia ≈ 1, widełki z config.spine — E5-03); strokes — kreski tuszu w kolejności rysowania, bez znaków
 *   gotowych oczu (points z migawki, pins — płaska lista [s0, d0, …]: punkt = głowa + dir·(s·length) + norm·d);
 *   eyes — oczy zaznaczone przez gracza (D-34): strokeIndex — numer kreski w strokes albo −1, gdy to gotowe oko;
 *   środek, promień i przypięcie s, d jak w pins; pupils — numery kresek źrenic leżących w oku, inner — promień jego
 *   wnętrza, pupilRadius — promień największej źrenicy. Pusta lista znaczy, że stworek nie ma oczu.
 */

/**
 * Zamienia migawkę rysunku (K-1, własność silnika) na opis postaci. Migawka ma co najmniej
 * jedną kreskę tuszu — pilnuje tego wejście silnika (creature.js, K-3).
 * @param {{ width: number, height: number, strokes: Array<{ id: number, points: number[], lineWidth: number, role?: string }> }} snapshot
 * @param {typeof CREATURE_CONFIG} [config]
 * @returns {CreatureDescription}
 */
export function parseDrawing(snapshot, config = CREATURE_CONFIG) {
  const strokes = snapshot.strokes.filter(isInk);

  // --- Ramki: rysunku z grubością kresek i ścieżki każdej kreski. ---
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  const boxes = strokes.map(({ points }) => pathBox(points));
  strokes.forEach(({ lineWidth }, i) => {
    const pad = lineWidth / 2;
    minX = Math.min(minX, boxes[i].minX - pad);
    minY = Math.min(minY, boxes[i].minY - pad);
    maxX = Math.max(maxX, boxes[i].maxX + pad);
    maxY = Math.max(maxY, boxes[i].maxY + pad);
  });
  const bounds = { minX, minY, maxX, maxY, diag: Math.hypot(maxX - minX, maxY - minY) };

  // --- Znaki oczu (D-34): własne oko to kreska tuszu, gotowe — tylko miejsce. ---
  const ownMarks = [];
  strokes.forEach(({ role, lineWidth }, index) => {
    if (role === 'eye') ownMarks.push({ index, box: boxes[index], half: lineWidth / 2, ready: false });
  });
  const readyMarks = snapshot.strokes
    .filter((stroke) => !isInk(stroke))
    .map(({ points, lineWidth }) => ({ index: -1, box: pathBox(points), half: lineWidth / 2, ready: true }));

  // --- Środek ciężkości i kowariancja tuszu, ważone długością (gęstość punktów zależy od tempa
  // rysowania, więc same punkty ważyłyby wolno rysowane kreski mocniej). Kropka waży tyle, ile
  // jej średnica — jest plamką tuszu, nie zerem. ---
  let weightSum = 0;
  for (const { points, lineWidth } of strokes) {
    for (let p = 0; p < points.length; p += 2) weightSum += pointWeight(points, p, lineWidth);
  }
  // Migawka z sieci może składać się wyłącznie z wielopunktowych kresek zerowej długości
  // (walidacja K-1 przy wczytaniu nie wyklucza powtórzonych punktów): wagi długością tuszu są
  // wtedy zerowe, więc każdy punkt waży tyle samo — zamiast dzielenia przez zero i stworka z NaN.
  const weightOf = weightSum > 0 ? pointWeight : () => 1;
  if (weightSum <= 0) {
    weightSum = 0;
    for (const { points } of strokes) weightSum += points.length / 2;
  }
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < strokes.length; i += 1) {
    const { points, lineWidth } = strokes[i];
    for (let p = 0; p < points.length; p += 2) {
      const w = weightOf(points, p, lineWidth);
      cx += w * points[p];
      cy += w * points[p + 1];
    }
  }
  cx /= weightSum;
  cy /= weightSum;
  let sxx = 0;
  let sxy = 0;
  let syy = 0;
  for (let i = 0; i < strokes.length; i += 1) {
    const { points, lineWidth } = strokes[i];
    for (let p = 0; p < points.length; p += 2) {
      const w = weightOf(points, p, lineWidth);
      const dx = points[p] - cx;
      const dy = points[p + 1] - cy;
      sxx += w * dx * dx;
      sxy += w * dx * dy;
      syy += w * dy * dy;
    }
  }

  // --- Kierunek osi: wektor własny większej wartości własnej kowariancji 2×2. Wydłużoność to
  // pierwiastek stosunku wartości własnych (stosunek rozrzutów wzdłuż/w poprzek). ---
  const mean = (sxx + syy) / 2;
  const spread = Math.hypot((sxx - syy) / 2, sxy);
  const major = mean + spread;
  const minor = mean - spread;
  // Rysunek-punkt (major ~ 0) jest „okrągły”; idealna linia (minor ~ 0) — nieskończenie wydłużona.
  const elongation = major <= 0 ? 1 : minor <= 0 ? Infinity : Math.sqrt(major / minor);
  let dirX = 0;
  let dirY = 1;
  if (elongation >= config.parser.minElongation) {
    const angle = 0.5 * Math.atan2(2 * sxy, sxx - syy);
    dirX = Math.cos(angle);
    dirY = Math.sin(angle);
  }

  // --- Zasięg tuszu wzdłuż osi wyznacza końce; za krótka oś rośnie symetrycznie do minimum,
  // żeby kropka też miała kręgosłup. Oś sięga też środka gotowych oczu: oko postawione nad głową
  // byłoby inaczej przycięte do jej czubka i wylądowałoby nie tam, gdzie wskazał gracz. ---
  let tMin = Infinity;
  let tMax = -Infinity;
  for (const { points } of strokes) {
    for (let p = 0; p < points.length; p += 2) {
      const t = (points[p] - cx) * dirX + (points[p + 1] - cy) * dirY;
      if (t < tMin) tMin = t;
      if (t > tMax) tMax = t;
    }
  }
  for (const { box } of readyMarks) {
    const t = ((box.minX + box.maxX) / 2 - cx) * dirX + ((box.minY + box.maxY) / 2 - cy) * dirY;
    tMin = Math.min(tMin, t);
    tMax = Math.max(tMax, t);
  }
  if (tMax - tMin < config.parser.minSpineLength) {
    const mid = (tMin + tMax) / 2;
    tMin = mid - config.parser.minSpineLength / 2;
    tMax = mid + config.parser.minSpineLength / 2;
  }
  const endAX = cx + dirX * tMin;
  const endAY = cy + dirY * tMin;
  const endBX = cx + dirX * tMax;
  const endBY = cy + dirY * tMax;

  const length = tMax - tMin;

  // --- Oczy przed głową: u leżącego stworka to one ją wskazują. ---
  const markedEyes = eyesFromMarks([...ownMarks, ...readyMarks], config.eyes);
  // Stworek pionowy ma głowę u góry, gdziekolwiek ma oczy: stoi na podłodze, a taniec i przysiad ruszają głową nad
  // stopami. U poziomego wskazują ją oczy, a bez nich jest nią lewy koniec.
  let headIsA = Math.abs(dirY) >= Math.abs(dirX) ? endAY <= endBY : endAX <= endBX;
  if (markedEyes.length > 0 && Math.abs(dirY) < Math.abs(dirX)) {
    let tEye = 0;
    for (const { x, y } of markedEyes) tEye += (x - cx) * dirX + (y - cy) * dirY;
    tEye /= markedEyes.length;
    headIsA = tEye - tMin <= tMax - tEye;
  }
  const headX = headIsA ? endAX : endBX;
  const headY = headIsA ? endAY : endBY;
  const tailX = headIsA ? endBX : endAX;
  const tailY = headIsA ? endBY : endAY;
  const axisDirX = (tailX - headX) / length;
  const axisDirY = (tailY - headY) / length;
  const normX = -axisDirY;
  const normY = axisDirX;

  // --- Kręgosłup: węzły równo rozłożone od głowy do ogona (łuki nada mu fizyka, nie parser). ---
  const spine = [];
  const nodes = config.parser.spinePoints;
  for (let i = 0; i < nodes; i += 1) {
    const f = i / (nodes - 1);
    spine.push(headX + (tailX - headX) * f, headY + (tailY - headY) * f);
  }

  // --- Przypięcie: współrzędne każdego punktu względem osi. Zasięg osi obejmuje wszystkie punkty,
  // więc s mieści się w [0, 1]; przycięcie chroni tylko przed błędem zaokrągleń. ---
  const described = pinStrokes(strokes, { headX, headY, dirX: axisDirX, dirY: axisDirY, normX, normY, length });

  // --- Masy węzłów kręgosłupa z rozkładu tuszu wzdłuż osi (E5-03): każdy punkt oddaje swoją wagę
  // (jak przy kowariancji — długość tuszu, kropka: średnicę) dwóm najbliższym węzłom trójkątnym
  // jądrem po s. Normalizacja do średniej 1 i widełki (§4.5): fizyka dostaje bezwładność „gęsto
  // narysowane = ciężkie”, a węzeł bez tuszu w pobliżu nie dostaje masy ~0, która psułaby krok.
  const spineMasses = new Array(nodes).fill(0);
  for (let i = 0; i < strokes.length; i += 1) {
    const { points, lineWidth } = strokes[i];
    const { pins } = described[i];
    for (let p = 0; p < points.length; p += 2) {
      const t = pins[p] * (nodes - 1);
      let j = Math.floor(t);
      if (j > nodes - 2) j = nodes - 2;
      const f = t - j;
      const w = weightOf(points, p, lineWidth);
      spineMasses[j] += w * (1 - f);
      spineMasses[j + 1] += w * f;
    }
  }
  let massSum = 0;
  for (const mass of spineMasses) massSum += mass;
  const { massMin, massMax } = config.spine;
  for (let i = 0; i < nodes; i += 1) {
    spineMasses[i] = Math.min(massMax, Math.max(massMin, (spineMasses[i] * nodes) / massSum));
  }

  // --- Oczy we współrzędnych skierowanej osi: przypięcie (s, d) jak punkty kresek, żeby oko jechało
  // za szkieletem razem z tuszem. ---
  const eyes = markedEyes.map(({ strokeIndex, x, y, radius, pupils, inner, pupilRadius }) => {
    const relX = x - headX;
    const relY = y - headY;
    return {
      strokeIndex,
      x,
      y,
      radius,
      pupils,
      inner,
      pupilRadius,
      s: Math.min(1, Math.max(0, (relX * axisDirX + relY * axisDirY) / length)),
      d: relX * normX + relY * normY,
    };
  });

  return {
    bounds,
    axis: { headX, headY, tailX, tailY, length, dirX: axisDirX, dirY: axisDirY, normX, normY, elongation },
    spine,
    spineMasses,
    strokes: described,
    eyes,
  };
}

/**
 * Przypięcie kresek do osi (s, d): s — położenie wzdłuż osi od głowy w ułamkach jej długości (przycięte
 * do [0, 1]), d — odsunięcie w poprzek. Jedno dla parsera i dla lustra u gościa, które przypina tę samą
 * migawkę do osi ze szkieletu hosta (E6-06): obie strony deformują rysunek z tych samych przypięć.
 * @param {ReadonlyArray<{ id: number, points: ReadonlyArray<number>, lineWidth: number }>} strokes
 * @param {{ headX: number, headY: number, dirX: number, dirY: number, normX: number, normY: number, length: number }} axis
 * @returns {Array<{ id: number, lineWidth: number, points: ReadonlyArray<number>, pins: number[] }>}
 */
function pinStrokes(strokes, { headX, headY, dirX, dirY, normX, normY, length }) {
  return strokes.map(({ id, points, lineWidth }) => {
    const pins = new Array(points.length);
    for (let p = 0; p < points.length; p += 2) {
      const relX = points[p] - headX;
      const relY = points[p + 1] - headY;
      const t = relX * dirX + relY * dirY;
      pins[p] = Math.min(1, Math.max(0, t / length));
      pins[p + 1] = relX * normX + relY * normY;
    }
    return { id, lineWidth, points, pins };
  });
}

/**
 * Szkielet stworka do wysłania gościowi (E6-06, D-02): to, co w opisie postaci wynika z analizy rysunku,
 * a nie z samych punktów — węzły spoczynkowe osi od głowy do ogona i oczy zaznaczone przez gracza (strokeIndex —
 * numer kreski tuszu, bez znaków gotowych oczu, albo −1 dla gotowego oka). Z migawki i szkieletu lustro buduje tego samego stworka (describeWithSkeleton), także
 * gdy jego parser liczyłby inaczej (inna wersja aplikacji). Zwykły obiekt, gotowy do JSON (K-2).
 * @param {CreatureDescription} description
 * @returns {{ spine: number[], eyes: Array<{ strokeIndex: number, s: number, d: number, radius: number,
 *   pupils: number[], inner: number, pupilRadius: number }> }}
 */
export function skeletonOf(description) {
  return {
    spine: [...description.spine],
    eyes: description.eyes.map(({ strokeIndex, s, d, radius, pupils = [], inner = 0, pupilRadius = 0 }) => ({
      strokeIndex,
      s,
      d,
      radius,
      pupils: [...pupils],
      inner,
      pupilRadius,
    })),
  };
}

/**
 * Opis postaci do rysowania z migawki i szkieletu hosta (E6-06, lustro u gościa, D-02): oś z końców
 * kręgosłupa, przypięcia kresek do niej (pinStrokes — jak w parserze) i oczy ze szkieletu — bez analizy
 * rysunku i bez danych fizyki (masy, ramka tuszu), których lustro nie liczy. Szkielet przychodzi z sieci,
 * więc niespójny (zła długość, wartości nieskończone, oko spoza kresek) to TypeError.
 * @param {{ strokes: ReadonlyArray<{ id: number, points: ReadonlyArray<number>, lineWidth: number, role?: string }> }} snapshot
 *   migawka K-1, z której host zrobił stworka
 * @param {ReturnType<typeof skeletonOf>} skeleton
 * @returns {Pick<CreatureDescription, 'spine' | 'strokes' | 'eyes'> & { axis: Omit<CreatureDescription['axis'], 'elongation'> }}
 */
export function describeWithSkeleton(snapshot, skeleton) {
  const strokes = snapshot.strokes.filter(isInk);
  const spine = skeleton?.spine;
  if (!Array.isArray(spine) || spine.length < 4 || spine.length % 2 !== 0 || !spine.every(Number.isFinite)) {
    throw new TypeError('Szkielet stworka: kręgosłup musi mieć co najmniej dwa węzły o skończonych współrzędnych.');
  }
  const headX = spine[0];
  const headY = spine[1];
  const tailX = spine[spine.length - 2];
  const tailY = spine[spine.length - 1];
  const length = Math.hypot(tailX - headX, tailY - headY);
  if (!(length > 0) || !Number.isFinite(length)) throw new TypeError('Szkielet stworka: oś bez długości.');
  const dirX = (tailX - headX) / length;
  const dirY = (tailY - headY) / length;
  const axis = { headX, headY, tailX, tailY, length, dirX, dirY, normX: -dirY, normY: dirX };

  const isStroke = (index) => Number.isInteger(index) && index >= 0 && index < strokes.length;
  const eyes = skeleton.eyes;
  if (!Array.isArray(eyes)) throw new TypeError('Szkielet stworka: oczy muszą być listą.');
  for (const eye of eyes) {
    const valid =
      (eye?.strokeIndex === -1 || isStroke(eye?.strokeIndex)) &&
      eye.s >= 0 &&
      eye.s <= 1 &&
      Number.isFinite(eye.d) &&
      eye.radius > 0 &&
      Number.isFinite(eye.radius) &&
      Array.isArray(eye.pupils) &&
      eye.pupils.every(isStroke) &&
      eye.inner >= 0 &&
      Number.isFinite(eye.inner) &&
      eye.pupilRadius >= 0 &&
      Number.isFinite(eye.pupilRadius);
    if (!valid) throw new TypeError('Szkielet stworka: oko spoza kresek migawki albo z błędnymi wymiarami.');
  }
  return {
    axis,
    spine: [...spine],
    strokes: pinStrokes(strokes, axis),
    eyes: eyes.map(({ strokeIndex, s, d, radius, pupils, inner, pupilRadius }) => ({
      strokeIndex,
      s,
      d,
      radius,
      pupils: [...pupils],
      inner,
      pupilRadius,
    })),
  };
}

/**
 * Waga punktu kreski: połowa długości sąsiednich odcinków (przybliżenie gęstości tuszu),
 * a dla kropki — jej średnica.
 * @param {ReadonlyArray<number>} points
 * @param {number} index położenie x punktu w płaskiej liście
 * @param {number} lineWidth
 */
function pointWeight(points, index, lineWidth) {
  if (points.length === 2) return lineWidth;
  let w = 0;
  if (index > 0) w += Math.hypot(points[index] - points[index - 2], points[index + 1] - points[index - 1]) / 2;
  if (index < points.length - 2) {
    w += Math.hypot(points[index + 2] - points[index], points[index + 3] - points[index + 1]) / 2;
  }
  return w;
}
