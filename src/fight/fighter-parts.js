// Rozpoznanie części ciała zawodnika (E11-02): kreski z rolami (K-1, D-24) → które z nich tworzą jedną głowę, rękę,
// nogę i oko. Rolę zna gracz, ale nie liczbę: kreska „ręka” przeciągnięta przez tułów to dwie ręce, a ręka z dłonią
// i palcami to kilka kresek jednej ręki. Głów, rąk i nóg może być dowolnie dużo (smok, pająk — D-24).
//
// Zasada: postać jest połączona, a części wyrastają z ciała. Ciało to tusz kręgosłupa i nieobowiązkowego tułowia
// z wnętrzem ich obrysu. Szkielet ciała daje sam kręgosłup, a tułów tylko się z nim porusza: dodaje masę i rozmiar.
//   1. Kreska dzieli się tam, gdzie przechodzi przez ciało — każdy odcinek na zewnątrz to osobna gałąź.
//   2. Gałęzie tej samej roli łączą się, gdy koniec jednej dotyka drugiej (dłoń), gdy biegną tuż obok siebie (kilka
//      pociągnięć) albo gdy razem są obrysem jednej części. Nogi, które stykają się tylko w biodrze, i kreski, które
//      się tylko przecinają, zostają osobno.
//   3. Każda część dotyka ciała albo innej części. Oderwana to powód odmowy, a nie domyślanie się połączenia.
//   4. Oczy są tylko tam, gdzie gracz je zaznaczył (D-34): narysował własne albo wskazał miejsce gotowych.
//   5. Ozdoby (E20-06) tylko się poruszają z częścią, której dotykają, i nigdy nie są powodem odmowy. To kreski z rolą
//      `detail`, a także tułów narysowany na głowie, ręce albo nodze: włosy i kolce, a nie oderwany tułów.
// Wynik nie zależy od kolejności kresek (gumka i „Cofnij” ją zmieniają). Czysta funkcja bez DOM; progi
// w fight-config.js. Szkielet z części buduje fighter-parser.js.

import { APP_CONFIG } from '../config/app-config.js';
import { eyesFromMarks } from '../drawing/eye-marks.js';
import { FIGHT_CONFIG } from './fight-config.js';

const EYE_SPOT = APP_CONFIG.eyeSpotRole;
const { defaultLineWidth } = APP_CONFIG.drawing;
const BRANCH_ROLES = Object.freeze(['head', 'arm', 'leg']);
const DETAIL = 'detail';
const PART_ROLES = Object.freeze(['spine', 'body', ...BRANCH_ROLES, 'eye', EYE_SPOT, DETAIL]);

/**
 * @typedef {{ strokeIndex: number, points: number[] }} InkPiece kreska migawki albo jej odcinek: [x0, y0, …]
 * @typedef {InkPiece & { hold: [number, number] }} PartDetail ozdoba: cała kreska i miejsce części, którego się trzyma;
 *   ozdoby trzymające się jednej (pompon na kapeluszu) mają je wspólne — tę samą tablicę
 * @typedef {{ role: 'spine' | 'head' | 'arm' | 'leg', parent: number | null, roots: number[], pieces: InkPiece[],
 *   carried: InkPiece[], details: PartDetail[] }} FighterPart
 *   parent — numer części, z której ta wyrasta (0 — kręgosłup, null — sam kręgosłup); roots — miejsca jej tuszu,
 *   w których styka się z tamtą [x0, y0, …]: obrys ma dwa; pieces — tusz, z którego powstaje szkielet części;
 *   carried — tusz, który tylko się z nią porusza: tułów (na kręgosłupie), drobne ślady innej roli i części ponad
 *   limit kosztu; details — ozdoby: też się z nią poruszają, ale nie liczą się do wielkości ani do masy
 * @typedef {{ strokeIndex: number, x: number, y: number, radius: number, pupils: number[], inner: number,
 *   pupilRadius: number, part: number }} FighterEye
 *   oko zaznaczone przez gracza: środek, promień, kreski źrenic, promień wnętrza i największej źrenicy — jak oczy
 *   z parsera stworka, więc strokeIndex −1 to gotowe oko, które rysuje aplikacja; part — numer części, z którą oko
 *   się porusza
 * @typedef {{ type: 'missing', part: 'spine' | 'head' | 'limb' }
 *   | { type: 'detached', part: 'spine' | 'body' | 'head' | 'arm' | 'leg' | 'eye', strokes: number[] }
 *   | { type: 'no-role', strokes: number[] }} FighterProblem
 *   powód, dla którego z rysunku nie powstaje zawodnik: brak kręgosłupa, głowy albo jakiejkolwiek ręki lub nogi
 *   (tylko one zadają ciosy, D-31); część oderwana od reszty; kreska bez roli Pojedynku. strokes — numery kresek
 *   migawki, żeby kartka mogła je pokazać
 */

/**
 * @param {{ strokes: ReadonlyArray<{ points: ReadonlyArray<number>, lineWidth: number, role?: string }> }} snapshot
 *   migawka rysunku (K-1)
 * @param {typeof FIGHT_CONFIG} [config]
 * @returns {{ parts: FighterPart[], eyes: FighterEye[], problems: FighterProblem[], size: number }} parts — kręgosłup
 *   (jeden, pierwszy, z tułowiem), potem pozostałe części, każda po tej, z której wyrasta; size — wielkość postaci
 *   do progów rozpoznania w jednostkach rysunku; problems — powody odmowy, pusta lista znaczy komplet. Przy powodach
 *   parts ma to, co już jest połączone (bez kręgosłupa — głowy, ręce i nogi, jak je narysowano) — dla podglądu na kartce
 */
export function findParts(snapshot, config = FIGHT_CONFIG) {
  return recognise(snapshot.strokes.map(measureStroke), config);
}

/** Rozpoznanie z kresek z miarami, jeszcze bez próbek (measureStroke); wynik jak z findParts. */
function recognise(strokes, config) {
  const settings = config.parts;
  const ofRole = (role) => strokes.filter((stroke) => stroke.role === role);
  const [spines, torsos, details] = [ofRole('spine'), ofRole('body'), ofRole(DETAIL)];
  // Ozdoby nie wchodzą do miary ani do próbek reszty: postać z nimi ma mieć te same części co bez nich.
  const figure = strokes.filter((stroke) => stroke.role !== DETAIL);
  const scale = figureScale(figure, [...spines, ...torsos], settings);
  sampleStrokes(figure, scale, settings);

  /** @type {FighterProblem[]} */
  const problems = [];
  const report = (part, indexes) => problems.push({ type: 'detached', part, strokes: [...new Set(indexes)].sort((a, b) => a - b) });
  const unknown = strokes.filter((stroke) => !PART_ROLES.includes(stroke.role));
  if (unknown.length > 0) problems.push({ type: 'no-role', strokes: unknown.map((stroke) => stroke.index) });
  const drawn = new Set(strokes.map((stroke) => stroke.role));
  if (!drawn.has('spine')) problems.push({ type: 'missing', part: 'spine' });
  if (!drawn.has('head')) problems.push({ type: 'missing', part: 'head' });
  if (!drawn.has('arm') && !drawn.has('leg')) problems.push({ type: 'missing', part: 'limb' });

  // Sam tułów nie jest ciałem: bez kręgosłupa nie wiadomo, jak postać się zgina, więc powodem jest jego brak.
  const { body, loose } = findBody(spines, spines.length > 0 ? torsos : [], scale, settings);
  const distanceToBody = bodyDistance(body, scale, settings);
  const groups = BRANCH_ROLES.flatMap((role) => {
    const branches = ofRole(role).flatMap((stroke) => splitAtBody(stroke, distanceToBody, scale, settings));
    return groupBranches(branches, role, scale, settings);
  });

  const whole = (stroke) => ({ strokeIndex: stroke.index, points: stroke.points.slice() });
  const bodyInk = (role) => body.filter((stroke) => stroke.role === role).map(whole);
  const trunk = {
    role: 'spine',
    parent: null,
    roots: [],
    pieces: bodyInk('spine'),
    carried: bodyInk('body'),
    details: [],
    ink: body.flatMap((stroke) => stroke.samples),
  };
  // Bez kręgosłupa nie ma do czego się łączyć: podgląd pokazuje rozpoznane części, a powodem jest sam brak.
  const { found, detached } =
    body.length > 0
      ? connectGroups(groups, trunk, distanceToBody, scale, settings)
      : { found: groups.map((group) => createPart(group, null)), detached: [] };
  const everyPart = [...(body.length > 0 ? [trunk] : []), ...found];
  const holdOn = body.length > 0 ? createHold(everyPart, distanceToBody, scale * settings.joinGap) : null;
  // Tułów, który dotyka tylko innej części, to jej ozdoba. Liczył się do wielkości i próbek, więc rozpoznanie idzie od nowa.
  const touches = ({ samples }) => samples.some((sample) => holdOn(sample).touches);
  const isWorn = (cluster) => holdOn !== null && cluster.every(({ role }) => role === 'body') && cluster.some(touches);
  const decor = loose.filter(isWorn).flat();
  if (decor.length > 0) {
    const roleOf = (stroke) => (decor.includes(stroke) ? DETAIL : stroke.role);
    return recognise(strokes.map((stroke) => ({ ...stroke, role: roleOf(stroke), samples: [] })), config);
  }

  for (const role of ['spine', 'body']) {
    const apart = loose.flat().filter((stroke) => stroke.role === role);
    if (apart.length > 0) report(role, apart.map((stroke) => stroke.index));
  }
  for (const group of detached) report(group.role, group.branches.map(({ stroke }) => stroke.index));

  // Oczy i ozdoby przed limitem: te na części, która się w nim nie zmieści, poruszają się z tą, która niesie jej tusz.
  sampleStrokes(details, scale, settings);
  const worn = holdOn === null ? [] : wearDetails(details, holdOn, scale * settings.joinGap);
  const eyeStrokes = [...ofRole('eye'), ...ofRole(EYE_SPOT)];
  const { eyes, loose: looseEyes } = findEyes(eyeStrokes, everyPart, worn, distanceToBody, scale, config);
  if (looseEyes.length > 0 && body.length > 0) report('eye', looseEyes);
  const kept = limitParts(found, settings.maxParts);
  const carrier = (part) => (part === trunk || kept.has(part) ? part : carrier(part.parent));
  for (const { stroke, part, hold } of worn) carrier(part).details.push({ ...whole(stroke), hold });

  // Numery części nie zależą od kolejności rysowania. Najpierw części z ciała, potem wyrastające z nich — kto liczy
  // łańcuchy po kolei, ma rodzica zawsze przed dzieckiem — a w jednym piętrze rolami, od lewej do prawej (środkami).
  const depthOf = (part) => (part.parent === null ? 0 : 1 + depthOf(part.parent));
  const ordered = [...kept].map((part) => {
    const box = boxOf(part.ink.flatMap(({ x, y }) => [x, y]));
    return { part, depth: depthOf(part), x: box.minX + box.maxX, y: box.minY + box.maxY };
  });
  ordered.sort(
    (a, b) => a.depth - b.depth || BRANCH_ROLES.indexOf(a.part.role) - BRANCH_ROLES.indexOf(b.part.role) || a.x - b.x || a.y - b.y,
  );
  const all = [...(body.length > 0 ? [trunk] : []), ...ordered.map(({ part }) => part)];

  return {
    parts: all.map(({ role, parent, roots, pieces, carried, details: own }) => ({
      role,
      parent: parent === null ? null : all.indexOf(parent),
      roots,
      pieces,
      carried,
      details: own,
    })),
    eyes: eyes.map((eye) => ({ ...eye, part: all.indexOf(carrier(eye.part)) })),
    problems,
    size: scale,
  };
}

// --- Kreski i próbki ---------------------------------------------------------------------------------------------

/** Kreska z miarami: położenie każdego punktu wzdłuż kreski (at), długość i ramka osi. */
function measureStroke({ points, lineWidth = defaultLineWidth, role }, index) {
  const at = [0];
  for (let i = 2; i < points.length; i += 2) {
    at.push(at.at(-1) + Math.hypot(points[i] - points[i - 2], points[i + 1] - points[i - 1]));
  }
  return { index, points, role, half: lineWidth / 2, at, length: at.at(-1), box: boxOf(points), samples: [] };
}

function boxOf(points) {
  const box = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  for (let i = 0; i < points.length; i += 2) grow(box, points[i], points[i + 1]);
  return box;
}

function grow(box, x, y) {
  box.minX = Math.min(box.minX, x);
  box.minY = Math.min(box.minY, y);
  box.maxX = Math.max(box.maxX, x);
  box.maxY = Math.max(box.maxY, y);
}

const diagonal = (box) => (box.maxX >= box.minX ? Math.hypot(box.maxX - box.minX, box.maxY - box.minY) : 0);

function joinBoxes(boxes) {
  const all = boxOf([]);
  for (const box of boxes) {
    grow(all, box.minX, box.minY);
    grow(all, box.maxX, box.maxY);
  }
  return all;
}

/** Wielkość postaci — jednostka wszystkich progów (opis w fight-config.js). Nigdy zero: kropka ma swoją grubość. */
function figureScale(strokes, bodyStrokes, settings) {
  const ink = diagonal(joinBoxes(strokes.map((stroke) => stroke.box)));
  const body = diagonal(joinBoxes(bodyStrokes.map((stroke) => stroke.box)));
  const limited = bodyStrokes.length > 0 ? Math.min(ink, body * settings.maxSpinesPerFigure) : ink;
  const thickest = strokes.reduce((most, stroke) => Math.max(most, 2 * stroke.half), 1);
  return Math.max(limited, ink * settings.minFigureShare, thickest * settings.minFigureWidths);
}

/** Punkt kreski w odległości `distance` od jej początku. */
function pointAlong({ points, at }, distance) {
  let i = 1;
  while (i < at.length - 1 && at[i] < distance) i += 1;
  if (at.length === 1) return [points[0], points[1]];
  const span = at[i] - at[i - 1];
  const f = span > 0 ? Math.min(1, Math.max(0, (distance - at[i - 1]) / span)) : 0;
  return [
    points[2 * i - 2] + (points[2 * i] - points[2 * i - 2]) * f,
    points[2 * i - 1] + (points[2 * i + 1] - points[2 * i - 1]) * f,
  ];
}

/** Próbki równo co krok wzdłuż każdej kreski: gęstość punktów rysunku zależy od tempa ręki, a próbek nie. */
function sampleStrokes(strokes, scale, settings) {
  const total = strokes.reduce((sum, stroke) => sum + stroke.length, 0);
  const step = Math.max(scale * settings.sampleStep, total / settings.maxSamples);
  for (const stroke of strokes) {
    const count = Math.ceil(stroke.length / step);
    for (let i = 0; i <= count; i += 1) {
      const at = count === 0 ? 0 : (stroke.length * i) / count;
      const [x, y] = pointAlong(stroke, at);
      stroke.samples.push({ x, y, at, half: stroke.half });
    }
  }
}

/** Przerwa między brzegami tuszu dwóch próbek (0 — stykają się). */
const gapBetween = (a, b) => Math.max(0, Math.hypot(a.x - b.x, a.y - b.y) - a.half - b.half);

function nearestGap(sample, samples) {
  let nearest = Infinity;
  for (const other of samples) nearest = Math.min(nearest, gapBetween(sample, other));
  return nearest;
}

function smallestGap(a, b) {
  let smallest = Infinity;
  for (const sample of a) smallest = Math.min(smallest, nearestGap(sample, b));
  return smallest;
}

const boxesApart = (a, b, reach) =>
  a.minX > b.maxX + reach || b.minX > a.maxX + reach || a.minY > b.maxY + reach || b.minY > a.maxY + reach;

/**
 * Zbiory elementów 0…count−1 połączonych parami, które zgłasza `connect` (join, find — także w trakcie łączenia).
 * @returns {number[][]} zbiory w kolejności najmniejszego numeru
 */
function linkedSets(count, connect) {
  const parent = Array.from({ length: count }, (_, i) => i);
  const find = (i) => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  connect((a, b) => {
    const [low, high] = [find(a), find(b)].sort((p, q) => p - q);
    parent[high] = low;
  }, find);
  const sets = new Map();
  for (let i = 0; i < count; i += 1) sets.set(find(i), [...(sets.get(find(i)) ?? []), i]);
  return [...sets.values()];
}

// --- Ciało -------------------------------------------------------------------------------------------------------

/**
 * Kręgosłup jest jeden (D-24): ciało to największy zbiór stykających się kresek, w którym jest kręgosłup, razem
 * z tułowiem narysowanym dookoła niego i z tym, co leży we wnętrzu obrysu (cieniowanie brzucha). Reszta jest oderwana.
 * @returns {{ body: object[], loose: object[][] }} w ciele zawsze jest kręgosłup, jeśli go narysowano; loose — oderwane
 *   skupiska kresek
 */
function findBody(spines, torsos, scale, settings) {
  const strokes = [...spines, ...torsos];
  const reach = scale * settings.joinGap;
  const links = linkedSets(strokes.length, (join) => {
    for (let a = 0; a < strokes.length; a += 1) {
      for (let b = a + 1; b < strokes.length; b += 1) {
        const [p, q] = [strokes[a], strokes[b]];
        if (!boxesApart(p.box, q.box, reach + p.half + q.half) && smallestGap(p.samples, q.samples) <= reach) join(a, b);
      }
    }
  });
  // Od największego skupiska; stabilne sortowanie zostawia równe w kolejności rysowania.
  const boxOfAll = (cluster) => joinBoxes(cluster.map((stroke) => stroke.box));
  const clusters = links
    .map((members) => members.map((i) => strokes[i]))
    .sort((a, b) => diagonal(boxOfAll(b)) - diagonal(boxOfAll(a)));
  const inside = (cluster, distance) =>
    cluster.every((stroke) => stroke.samples.some((sample) => distance(sample) <= reach));

  const core = clusters.find((cluster) => cluster.some((stroke) => stroke.role === 'spine')) ?? [];
  // Tułów bywa owalem, którego kręgosłup nigdzie nie dotyka: łączy ich to, że kręgosłup leży w środku.
  const around = clusters.find(
    (cluster) =>
      cluster !== core &&
      cluster.some((stroke) => stroke.role === 'body') &&
      surrounds(boxOfAll(cluster), boxOfAll(core)) &&
      inside(core, bodyDistance(cluster, scale, settings)),
  );
  const main = around ? [...core, ...around] : core;
  const distance = bodyDistance(main, scale, settings);
  const within = (cluster) => cluster === core || cluster === around || inside(cluster, distance);
  return {
    body: clusters.filter(within).flat().sort((a, b) => a.index - b.index),
    loose: clusters.filter((cluster) => !within(cluster)),
  };
}

const surrounds = (outer, inner) =>
  outer.minX <= inner.minX && outer.minY <= inner.minY && outer.maxX >= inner.maxX && outer.maxY >= inner.maxY;

/**
 * Odległość próbki od ciała: od tuszu kręgosłupa i tułowia, a we wnętrzu ich zamkniętego obrysu (owal albo kilka
 * kresek) — zero. Wnętrze znajduje zalanie siatki od zewnątrz, więc obrys może mieć drobne przerwy i dowolny kształt.
 */
function bodyDistance(bodyStrokes, scale, settings) {
  const ink = bodyStrokes.flatMap((stroke) => stroke.samples);
  if (ink.length === 0) return () => Infinity;
  const wall = (scale * settings.linkGap) / 2;
  const cell = wall;
  const box = joinBoxes(bodyStrokes.map((stroke) => stroke.box));
  // Margines dwóch komórek poza najgrubszą ścianą: zalanie musi obejść ciało z każdej strony.
  const margin = wall + ink.reduce((most, sample) => Math.max(most, sample.half), 0) + 2 * cell;
  const left = box.minX - margin;
  const top = box.minY - margin;
  const columns = Math.ceil((box.maxX - box.minX + 2 * margin) / cell) + 1;
  const rows = Math.ceil((box.maxY - box.minY + 2 * margin) / cell) + 1;
  const FREE = 0;
  const WALL = 1;
  const OUTSIDE = 2;
  const cells = new Uint8Array(columns * rows);
  for (const { x, y, half } of ink) {
    const reach = wall + half;
    for (let row = Math.ceil((y - reach - top) / cell); row <= (y + reach - top) / cell; row += 1) {
      for (let column = Math.ceil((x - reach - left) / cell); column <= (x + reach - left) / cell; column += 1) {
        if (Math.hypot(left + column * cell - x, top + row * cell - y) <= reach) cells[row * columns + column] = WALL;
      }
    }
  }
  const queue = [0];
  cells[0] = OUTSIDE;
  while (queue.length > 0) {
    const at = queue.pop();
    const column = at % columns;
    const around = [at - columns, at + columns, column > 0 ? at - 1 : -1, column < columns - 1 ? at + 1 : -1];
    for (const next of around) {
      if (next < 0 || next >= cells.length || cells[next] !== FREE) continue;
      cells[next] = OUTSIDE;
      queue.push(next);
    }
  }
  return (sample) => {
    const column = Math.round((sample.x - left) / cell);
    const row = Math.round((sample.y - top) / cell);
    const onGrid = column >= 0 && column < columns && row >= 0 && row < rows;
    if (onGrid && cells[row * columns + column] === FREE) return 0;
    return nearestGap(sample, ink);
  };
}

// --- Gałęzie ----------------------------------------------------------------------------------------------------

/**
 * Dzieli kreskę na gałęzie: odcinki poza ciałem, każdy z przyległą połową drogi przez ciało.
 * @returns {Array<{ stroke: object, from: number, to: number, samples: object[], roots: object[], tips: object[], seam: boolean }>}
 *   from, to — odcinek kreski (odległość od jej początku); roots — końce na ciele; tips — wolne końce: nie na ciele
 *   i nie domknięte w pętlę; seam — gałąź kończy się szwem pętli, który leży poza ciałem
 */
function splitAtBody(stroke, distanceToBody, scale, settings) {
  const { samples, length } = stroke;
  const contact = scale * settings.contactGap;
  const distances = samples.map(distanceToBody);
  const nearest = Math.min(...distances);
  const last = samples.length - 1;
  // Kreska domknięta w pętlę (koło głowy, owal rękawa): jej początek i koniec to to samo miejsce, a nie dwa końce.
  const extent = diagonal(stroke.box);
  const loop = extent > 0 && length >= settings.loopRatio * extent && gapBetween(samples[0], samples[last]) <= scale * settings.linkGap;
  const branch = (from, to, startOnBody, endOnBody) => {
    const own = samples.filter((sample) => sample.at >= from && sample.at <= to);
    const ends = [own[0], own.at(-1)];
    const onBody = [startOnBody, endOnBody];
    const isWhole = from === 0 && to === length;
    return {
      stroke,
      from,
      to,
      samples: own,
      roots: ends.filter((_, i) => onBody[i]),
      tips: loop && isWhole ? [] : ends.filter((_, i) => !onBody[i]),
      seam: loop && !isWhole && ((from === 0 && !startOnBody) || (to === length && !endOnBody)),
    };
  };
  if (nearest > scale * settings.joinGap) return [branch(0, length, false, false)];

  // Odcinki poza ciałem [pierwsza próbka, ostatnia]; krótkie zawijasy przy ciele liczą się jak droga przez nie.
  const runs = [];
  let crossed = true; // od ostatniego odcinka na zewnątrz kreska dotknęła ciała, a nie tylko się zbliżyła
  distances.forEach((distance, i) => {
    if (distance <= nearest + contact) {
      crossed ||= distance <= nearest + contact * settings.crossingShare;
      return;
    }
    if (crossed || runs.length === 0) runs.push([i, i]);
    else runs.at(-1)[1] = i;
    crossed = false;
  });
  const runLength = ([first, end]) => samples[end].at - samples[first].at;
  const longest = runs.reduce((most, run) => Math.max(most, runLength(run)), 0);
  const kept = runs.filter((run) => runLength(run) >= Math.max(contact, settings.shortRun * longest));
  if (kept.length === 0) return [branch(0, length, true, true)]; // cała na ciele, np. ręka na tle tułowia
  return kept.map(([first, end], i) => {
    const middle = (a, b) => (samples[a].at + samples[b].at) / 2;
    const from = i === 0 ? 0 : middle(kept[i - 1][1], first);
    const to = i === kept.length - 1 ? length : middle(end, kept[i + 1][0]);
    return branch(from, to, first > 0, end < last);
  });
}

/** Odcinek kreski jako punkty: końce odcinka i oryginalne punkty pomiędzy. */
function cutStroke(stroke, from, to) {
  const { points, at, length } = stroke;
  if (from <= 0 && to >= length) return points.slice();
  const piece = pointAlong(stroke, from);
  for (let i = 0; i < at.length; i += 1) if (at[i] > from && at[i] < to) piece.push(points[2 * i], points[2 * i + 1]);
  piece.push(...pointAlong(stroke, to));
  return piece;
}

const piecesOf = (group) =>
  group.branches.map(({ stroke, from, to }) => ({ strokeIndex: stroke.index, points: cutStroke(stroke, from, to) }));

// --- Łączenie gałęzi w części ------------------------------------------------------------------------------------

/** Jak blisko siebie biegną dwa zbiory próbek: przerwy próbek krótszego do dłuższego, rosnąco. */
function gapsAlong(a, b) {
  const [shorter, longer] = a.length <= b.length ? [a, b] : [b, a];
  return shorter.map((sample) => nearestGap(sample, longer)).sort((x, y) => x - y);
}

/** Łączy gałęzie jednej roli w części. @returns {Array<{ role: string, branches: object[], rooted: boolean, size: number }>} */
function groupBranches(branches, role, scale, settings) {
  const isHead = role === 'head';
  const link = scale * settings.linkGap;
  const lengthOf = (branch) => branch.to - branch.from;
  const boxes = branches.map((branch) => boxOf(branch.samples.flatMap(({ x, y }) => [x, y])));
  const apart = (a, b) => boxesApart(boxes[a], boxes[b], link + branches[a].stroke.half + branches[b].stroke.half);
  const isRooted = (branch) => branch.roots.length > 0;
  // Czy dwie gałęzie wychodzące z ciała są obrysem jednej części; tipToTip — stykają się końcami, a nie przez coś
  // trzeciego (dłoń, linia podłogi). Miarą jest największy odstęp w środkowej części drogi: przy ciele i przy dłoni
  // kreski i tak są blisko siebie.
  const isOutline = (a, b, tipToTip) => {
    if (isHead) return true;
    const [p, q] = lengthOf(branches[a]) <= lengthOf(branches[b]) ? [branches[a], branches[b]] : [branches[b], branches[a]];
    const middle = p.samples.filter(({ at }) => Math.abs(at - (p.from + p.to) / 2) <= (lengthOf(p) * settings.outlineMiddle) / 2);
    const apartBy = Math.max(0, ...middle.map((sample) => nearestGap(sample, q.samples)));
    const reach = Math.hypot(p.samples[0].x - p.samples.at(-1).x, p.samples[0].y - p.samples.at(-1).y);
    const parallel = smallestGap(p.roots, q.roots) >= settings.outlineRootShare * apartBy;
    if (parallel) return apartBy <= settings.outlineSpread * reach;
    return tipToTip && apartBy <= settings.narrowSpread * reach;
  };
  const tipGap = (a, b) => Math.min(Infinity, ...branches[a].tips.map((tip) => nearestGap(tip, branches[b].samples)));

  const connect = (join, find) => {
    /** @type {Array<{ float: number, root: number, gap: number, tipToTip: boolean }>} wolny kawałek przy gałęzi z ciała */
    const bridges = [];
    for (let a = 0; a < branches.length; a += 1) {
      for (let b = a + 1; b < branches.length; b += 1) {
        if (apart(a, b)) continue;
        // Pętla, która nie zaczyna się przy ciele, dzieli się na nim na dwie gałęzie — to jeden ciągły odcinek, bo
        // w miejscu szwu kreska tylko się zaczęła.
        if (branches[a].seam && branches[b].seam && branches[a].stroke === branches[b].stroke) {
          join(a, b);
          continue;
        }
        const [rootedA, rootedB] = [isRooted(branches[a]), isRooted(branches[b])];
        const gaps = gapsAlong(branches[a].samples, branches[b].samples);
        const alongside = gaps.filter((gap) => gap <= link).length >= settings.alongsideShare * gaps.length;
        const spreadTips = rootedA && rootedB && Math.min(tipGap(a, b), tipGap(b, a)) > link && branches[a].tips.length + branches[b].tips.length > 0;
        if (alongside && !spreadTips) {
          join(a, b);
          continue;
        }
        const tipToTip = smallestGap(branches[a].tips, branches[b].tips) <= link;
        if (rootedA && rootedB) {
          if (tipToTip && isOutline(a, b, true)) join(a, b);
          continue;
        }
        const gap = Math.min(tipGap(a, b), tipGap(b, a));
        if (gap > link) continue;
        if (rootedA || rootedB) bridges.push({ float: rootedA ? b : a, root: rootedA ? a : b, gap, tipToTip });
        else join(a, b);
      }
    }

    // Wolny kawałek (dłoń, koło głowy na szyi) należy do najbliższej gałęzi, której dotyka. Dotyka kilku — łączy je
    // tylko wtedy, gdy są obrysem jednej części; linia podłogi pod stopami nie skleja nóg.
    const byFloat = new Map();
    for (const bridge of bridges) byFloat.set(find(bridge.float), [...(byFloat.get(find(bridge.float)) ?? []), bridge]);
    for (const found of byFloat.values()) {
      found.sort((p, q) => p.gap - q.gap);
      const [first, ...others] = found;
      for (const { root, tipToTip } of others) {
        if (find(root) !== find(first.root) && isOutline(first.root, root, tipToTip && first.tipToTip)) join(first.root, root);
      }
      join(first.float, first.root);
    }
  };

  return linkedSets(branches.length, connect).map((members) => {
    const own = members.map((i) => branches[i]);
    return {
      role,
      branches: own,
      rooted: own.some(isRooted),
      size: diagonal(joinBoxes(members.map((i) => boxes[i]))),
      ink: own.flatMap((branch) => branch.samples),
    };
  });
}

// --- Połączenie w jedną postać -----------------------------------------------------------------------------------

function createPart(group, parent) {
  // Część z ciała zaczyna się końcami swoich kresek, a wyrastająca z innej części — miejscem, którym jej dotyka.
  // Tak samo część, która sięga ciała tylko przez drobny ślad niesiony przez nie.
  let roots = group.branches.flatMap((branch) => branch.roots);
  if (parent !== null && (parent.role !== 'spine' || roots.length === 0)) {
    const gaps = group.ink.map((sample) => nearestGap(sample, parent.ink));
    roots = [group.ink[gaps.indexOf(Math.min(...gaps))]];
  }
  return {
    role: group.role,
    parent,
    roots: roots.flatMap(({ x, y }) => [x, y]),
    pieces: piecesOf(group),
    carried: [],
    details: [],
    ink: group.ink.slice(),
    size: group.size,
  };
}

/**
 * Łączy grupy kresek w postać, zaczynając od ciała: w każdym kroku dołącza grupę, która dotyka czegoś już
 * połączonego. Kreska tej samej roli (przedramię, usta w głowie) uzupełnia część, której dotyka; drobny ślad innej
 * roli tylko się z nią porusza; większa grupa to nowa część, która z niej wyrasta — także ręka z głowy albo druga
 * głowa obok pierwszej. Grupy, do których nic nie dochodzi, są oderwane.
 */
function connectGroups(allGroups, trunk, distanceToBody, scale, settings) {
  const reach = scale * settings.joinGap;
  const groups = growStubs(allGroups, reach, settings);
  const largest = new Map();
  for (const { role, size } of groups) largest.set(role, Math.max(largest.get(role) ?? 0, size));
  const isDetail = ({ role, size, rooted }) => size < largest.get(role) * (rooted ? settings.rootedDetailSize : settings.detailSize[role]);

  // Usta tuż nad szyją dotykają kręgosłupa, ale należą do głowy, w której leżą.
  const heads = groups.filter((group) => group.role === 'head');
  const isInner = (group) =>
    group.role === 'head' && heads.some((head) => head.size > group.size && shareInside(group.ink, head.ink) >= settings.insideShare);
  const grows = new Set(groups.filter((group) => group.rooted && !isDetail(group) && !isInner(group)));
  const found = [...grows].map((group) => createPart(group, trunk));
  let waiting = groups.filter((group) => !grows.has(group));

  // Najbliższa część, której grupa dotyka; przerwy liczone raz i poprawiane tylko o dołączony tusz.
  const contacts = new Map(waiting.map((group) => [group, new Map()]));
  const measure = (group, part, ink) => {
    const known = contacts.get(group).get(part) ?? { gap: Infinity, inside: false };
    const gap = Math.min(known.gap, smallestGap(group.ink, ink));
    const inside = known.inside || (part.role === 'head' && shareInside(group.ink, ink) >= settings.insideShare);
    contacts.get(group).set(part, { gap, inside });
  };
  for (const group of waiting) {
    contacts.get(group).set(trunk, { gap: Math.min(...group.ink.map(distanceToBody)), inside: false });
    for (const part of found) measure(group, part, part.ink);
  }
  for (;;) {
    let best = null;
    for (const group of waiting) {
      for (const [part, { gap, inside }] of contacts.get(group)) {
        if (gap > reach && !inside) continue;
        const candidate = { group, part, inside, sameRole: part.role === group.role, gap: inside ? 0 : gap };
        const better = best === null || (candidate.sameRole !== best.sameRole ? candidate.sameRole : candidate.gap < best.gap);
        if (better) best = candidate;
      }
    }
    if (best === null) return { found, detached: waiting };
    const { group, part, inside, sameRole } = best;
    waiting = waiting.filter((other) => other !== group);
    let grown = part;
    if (sameRole && (group.role !== 'head' || inside || isDetail(group))) part.pieces.push(...piecesOf(group));
    else if (isDetail(group)) part.carried.push(...piecesOf(group));
    else found.push((grown = createPart(group, part)));
    if (grown === part) part.ink.push(...group.ink);
    for (const other of waiting) measure(other, grown, group.ink);
  }
}

/**
 * Łączy kawałki przeciętej części (gumka zostawia przerwę większą niż linkGap), zanim kikut przy ciele zostanie
 * uznany za drobiazg: wolny kawałek dołącza do najbliższej gałęzi z ciała tej samej roli, której dotyka. Głowa
 * dołącza tylko do kikuta szyi — obok całej głowy jest drugą głową.
 */
function growStubs(groups, reach, settings) {
  const grown = groups.map((group) => ({ ...group, branches: [...group.branches], ink: [...group.ink] }));
  const largest = new Map();
  for (const { role, size } of grown) largest.set(role, Math.max(largest.get(role) ?? 0, size));
  const takes = ({ role, size, rooted }) => rooted && (role !== 'head' || size < largest.get(role) * settings.rootedDetailSize);
  let floats = grown.filter((group) => !group.rooted);
  const seeds = grown.filter(takes);
  const gaps = new Map(
    floats.map((float) => [float, new Map(seeds.filter((seed) => seed.role === float.role).map((seed) => [seed, smallestGap(float.ink, seed.ink)]))]),
  );
  for (;;) {
    let best = null;
    for (const float of floats) {
      for (const [seed, gap] of gaps.get(float)) if (gap <= reach && (best === null || gap < best.gap)) best = { float, seed, gap };
    }
    if (best === null) break;
    const { float, seed } = best;
    floats = floats.filter((other) => other !== float);
    seed.branches.push(...float.branches);
    seed.ink.push(...float.ink);
    seed.size = diagonal(boxOf(seed.ink.flatMap(({ x, y }) => [x, y])));
    for (const other of floats) {
      const known = gaps.get(other);
      if (known.has(seed)) known.set(seed, Math.min(known.get(seed), smallestGap(other.ink, float.ink)));
    }
  }
  return grown.filter((group) => group.rooted || floats.includes(group));
}

/**
 * Części w limicie kosztu: wypadają od najmniejszych, z których nic nie wyrasta, a ich tusz niesie część, z której
 * wyrastały; ostatnia głowa i ostatnia kończyna zostają.
 * @returns {Set<object>}
 */
function limitParts(parts, maxParts) {
  const kept = new Set(parts);
  const kindOf = (part) => (part.role === 'head' ? 'head' : 'limb');
  const left = { head: 0, limb: 0 };
  const children = new Map(parts.map((part) => [part, 0]));
  for (const part of parts) {
    left[kindOf(part)] += 1;
    if (children.has(part.parent)) children.set(part.parent, children.get(part.parent) + 1);
  }
  while (kept.size > maxParts) {
    let smallest = null;
    for (const part of kept) {
      if (children.get(part) === 0 && left[kindOf(part)] > 1 && (smallest === null || part.size < smallest.size)) smallest = part;
    }
    if (smallest === null) break;
    kept.delete(smallest);
    left[kindOf(smallest)] -= 1;
    if (children.has(smallest.parent)) children.set(smallest.parent, children.get(smallest.parent) - 1);
    smallest.parent?.carried.push(...smallest.pieces, ...smallest.carried);
  }
  return kept;
}

/** Ułamek próbek leżących w otoczce wypukłej tuszu. */
function shareInside(samples, ink) {
  const hull = convexHull(ink);
  return samples.filter((sample) => isInHull(sample, hull)).length / samples.length;
}

const isInHull = (sample, hull) =>
  hull.length >= 3 && hull.every((corner, i) => turn(corner, hull[(i + 1) % hull.length], sample) >= 0);

const turn = (a, b, c) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);

function convexHull(points) {
  const sorted = [...points].sort((a, b) => a.x - b.x || a.y - b.y);
  const chain = (list) => {
    const line = [];
    for (const point of list) {
      while (line.length >= 2 && turn(line.at(-2), line.at(-1), point) <= 0) line.pop();
      line.push(point);
    }
    return line.slice(0, -1);
  };
  return [...chain(sorted), ...chain(sorted.reverse())];
}

// --- Ozdoby -----------------------------------------------------------------------------------------------------

// Kto trzyma ozdobę, która dotyka kilku części naraz: broda dotyka głowy i szyi, a ogon — kręgosłupa i nogi.
const HOLDERS = Object.freeze(['head', 'spine', 'arm', 'leg']);

/**
 * Szuka części, z którą porusza się ozdoba dotykająca postaci w danym miejscu: tej, na której tuszu leży, potem tej,
 * w której wnętrzu (nos w głowie, guzik na brzuchu), a na końcu najbliższej.
 * @returns {(sample: object) => { part: object, rank: number, touches: boolean, hold: [number, number] }} rank — jak pewnie
 *   się trzyma, mniejsza liczba wygrywa; touches — dotyka części albo jest w jej zasięgu; hold — najbliższy tusz części
 */
function createHold(parts, distanceToBody, reach) {
  const holders = parts.map((part) => ({
    part,
    order: HOLDERS.indexOf(part.role),
    hull: part.role === 'head' ? convexHull(part.ink) : [],
  }));
  return (sample) => {
    let best = null;
    for (const { part, order, hull } of holders) {
      // Ujemna w głębi tuszu: dwie ręce dotknięte naraz rozróżnia tak samo w każdej kolejności rysowania.
      let gap = Infinity;
      let nearest = null;
      for (const ink of part.ink) {
        const distance = Math.hypot(sample.x - ink.x, sample.y - ink.y) - sample.half - ink.half;
        if (distance < gap) [gap, nearest] = [distance, ink];
      }
      const isInside = gap > 0 && (part.role === 'spine' ? distanceToBody(sample) === 0 : isInHull(sample, hull));
      const rank = gap <= 0 ? 0 : isInside ? 1 : 2 + gap;
      const before = best === null ? -1 : rank - best.rank || order - best.order || gap - best.gap;
      if (before < 0) best = { part, order, gap, rank, hold: [nearest.x, nearest.y] };
    }
    return { part: best.part, rank: best.rank, touches: best.rank <= 2 + reach, hold: best.hold };
  };
}

/**
 * Część, której trzyma się każda ozdoba. Decyduje koniec kreski: włosy rysuje się od głowy, a miecz od dłoni, choć po drodze
 * mijają inne części. Dotyka ich oba końce — wygrywa głowa (długie włosy sięgające ramion), a potem ten, od którego gracz
 * zaczął. Kreska z końcami w powietrzu (rondo kapelusza) trzyma się tego, czego dotyka po drodze, a taka, która niczego nie
 * dotyka, porusza się z ozdobą, do której dochodzi (pompon na kapeluszu), albo z najbliższą częścią (aureola).
 * @returns {Array<{ stroke: object, part: object, hold: [number, number] }>} w kolejności rysowania
 */
function wearDetails(strokes, holdOn, reach) {
  const worn = [];
  const waiting = new Map(); // wolna ozdoba → najbliższa z tych, które już się trzymają, a bez niej najbliższa część
  const wear = (link) => {
    worn.push(link);
    waiting.delete(link.stroke);
    for (const [stroke, known] of waiting) {
      if (boxesApart(stroke.box, link.stroke.box, reach + stroke.half + link.stroke.half)) continue;
      const gap = smallestGap(stroke.samples, link.stroke.samples);
      if (gap <= reach && gap < known.gap) waiting.set(stroke, { ...known, gap, part: link.part, hold: link.hold });
    }
  };
  const centerOf = ({ box, half }) => ({ x: (box.minX + box.maxX) / 2, y: (box.minY + box.maxY) / 2, half });
  const held = [];
  for (const stroke of strokes) {
    const { samples } = stroke;
    const ends = endHold(holdOn(samples[0]), holdOn(samples.at(-1)));
    const found = ends ?? samples.map(holdOn).find(({ touches }) => touches);
    if (found !== undefined) held.push({ stroke, part: found.part, hold: found.hold });
    else waiting.set(stroke, { ...holdOn(centerOf(stroke)), gap: Infinity });
  }
  // Wolna ozdoba, która dotyka dwóch innych naraz (wstążka od kapelusza do miecza), idzie za tą z głowy, a nie za
  // narysowaną wcześniej.
  const rankOf = ({ part }) => HOLDERS.indexOf(part.role);
  held.sort((a, b) => rankOf(a) - rankOf(b) || a.hold[0] - b.hold[0] || a.hold[1] - b.hold[1]);
  held.forEach(wear);
  while (waiting.size > 0) {
    let next = null;
    for (const [stroke, known] of waiting) {
      const isNearer = next === null || known.gap < next.gap || (known.gap === next.gap && known.rank < next.rank);
      if (isNearer) next = { ...known, stroke };
    }
    wear({ stroke: next.stroke, part: next.part, hold: next.hold });
  }
  return worn.sort((a, b) => a.stroke.index - b.stroke.index);
}

/** Który koniec ozdoby się trzyma; null, gdy oba wiszą w powietrzu. */
function endHold(start, end) {
  if (!start.touches || !end.touches) return start.touches ? start : end.touches ? end : null;
  const isHead = ({ part }) => part.role === 'head';
  const endWins = isHead(start) === isHead(end) ? end.rank < start.rank : isHead(end);
  return endWins ? end : start;
}

// --- Oczy -------------------------------------------------------------------------------------------------------

/**
 * Oczy z kresek „oczy”: kreska leżąca w innej to jej źrenica. Oko w obrysie głowy porusza się z tą głową, a każde
 * inne — z częścią, której dotyka: oko na czułku, na brzuchu albo na dłoni to wybór gracza. Czułek bywa ozdobą: oko,
 * które dotyka tylko jej, porusza się z częścią, która ją nosi. Oko obok postaci jest oderwane. Znak gotowego oka daje
 * miejsce i wielkość, a jego kreska nie jest tuszem postaci.
 * @returns {{ eyes: object[], loose: number[] }} eyes — jak FighterEye, ale part to sama część, a nie jej numer
 */
function findEyes(strokes, parts, worn, distanceToBody, scale, { parts: settings, eyes: eyeSettings }) {
  const marks = strokes.map(({ index, box, half, role }) => ({ index, box, half, ready: role === EYE_SPOT }));
  const samplesOf = new Map(strokes.map(({ index, samples }) => [index, samples]));
  const gapTo = (samples, part) =>
    Math.min(...samples.map((sample) => (part.role === 'spine' ? distanceToBody(sample) : nearestGap(sample, part.ink))));
  const eyes = [];
  const loose = [];
  for (const { index, ...eye } of eyesFromMarks(marks, eyeSettings)) {
    const samples = samplesOf.get(index);
    const candidates = parts.map((part) => ({
      part,
      gap: gapTo(samples, part),
      inHead: part.role === 'head' && shareInside([eye], part.ink) === 1,
    }));
    const nearest = (list) => list.reduce((best, next) => (best === null || next.gap < best.gap ? next : best), null);
    const touched = (list) => nearest(list.filter(({ gap }) => gap <= scale * settings.joinGap));
    const onDetails = () => worn.map(({ stroke, part }) => ({ part, gap: smallestGap(samples, stroke.samples) }));
    const home = nearest(candidates.filter(({ inHead }) => inHead)) ?? touched(candidates) ?? touched(onDetails());
    if (home === null) {
      loose.push(index, ...eye.pupils);
      continue;
    }
    eyes.push({ ...eye, part: home.part });
  }
  return { eyes, loose };
}
