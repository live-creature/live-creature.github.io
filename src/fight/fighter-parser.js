// Opis zawodnika z rysunku (E11-02, kontrakt K-5): części ciała z fighter-parts.js zamienione w szkielet z tuszem —
// osobny łańcuch węzłów dla kręgosłupa, każdej głowy, ręki i nogi. Łańcuch biegnie osią tuszu swojej części
// (ink-axis.js): kręgosłup od miednicy do szyi, a pozostałe od miejsca zaczepienia do czubka głowy, dłoni albo
// stopy. Do łańcucha przypięty jest tusz części (ink-pins.js), jej oczy i następne części, a ilość i rozrzut tuszu
// dają masy i promienie węzłów (§3.6). Opis jest w jednostkach areny: każda postać ma tę samą wielkość, niezależnie
// od tego, ile miejsca zajęła na kartce. Rysunek, z którego zawodnik nie powstaje, kończy się listą powodów, a nie
// wyjątkiem. Czysta funkcja bez DOM; parametry w fight-config.js.

import { APP_CONFIG } from '../config/app-config.js';
import { FIGHT_CONFIG } from './fight-config.js';
import { findParts } from './fighter-parts.js';
import { createInkGraph, farthestNode, inkDistances, lineLength, nearestNode, resampleLine, traceAxis } from './ink-axis.js';
import { coverPoints, createPinner } from './ink-pins.js';

// Ranią tylko ręce i nogi (D-31).
const STRIKING_ROLES = Object.freeze(['arm', 'leg']);

/**
 * @typedef {{ strokeIndex: number, x: number, y: number, s: number, d: number, radius: number, pupils: number[],
 *   inner: number, pupilRadius: number }} ChainEye
 *   oko jak w opisie stworka: strokeIndex i pupils — numery kresek tego łańcucha, −1 — gotowe oko aplikacji
 * @typedef {{
 *   role: 'spine' | 'head' | 'arm' | 'leg',
 *   parent: number | null,
 *   joint: { s: number, d: number } | null,
 *   strikes: boolean,
 *   nodes: number[],
 *   axis: { dirX: number, dirY: number, normX: number, normY: number, length: number },
 *   strokes: Array<{ id: number, lineWidth: number, points: number[], pins: number[] }>,
 *   masses: number[],
 *   radii: number[],
 *   eyes: ChainEye[],
 * }} FighterChain
 *   parent — numer łańcucha, z którego ten wyrasta (0 — kręgosłup, null — sam kręgosłup); joint — miejsce pierwszego
 *   węzła w przypięciu do tamtego łańcucha; strikes — część zadaje ciosy; nodes — węzły w pozie z rysunku
 *   [x0, y0, …]: co najmniej trzy, sąsiednie w różnych miejscach; axis — układ odniesienia skóry i oczu: kierunek
 *   łańcucha przy oczach, a bez nich od początku do końca, i długość łańcucha; strokes — tusz z przypięciami
 *   [s0, d0, …] jak w skórze; masses, radii — masa i promień kolizji w każdym węźle
 * @typedef {{ size: number, mass: number, scale: number, origin: { x: number, y: number }, chains: FighterChain[] }} Fighter
 *   size — wielkość postaci w jednostkach areny: przekątna ramki jej tuszu; mass — suma mas; chains — kręgosłup
 *   pierwszy, a każdy następny po tym, z którego wyrasta. Układ postaci: x = 0 pod środkiem masy, y = 0 na najniższym brzegu tuszu, oś y w dół, więc postać stoi
 *   na y = 0. Punkt kartki to origin + punkt / scale
 */

/**
 * @param {{ strokes: ReadonlyArray<{ id: number, points: ReadonlyArray<number>, lineWidth: number, role?: string }> }} snapshot
 *   migawka rysunku (K-1)
 * @param {typeof FIGHT_CONFIG} [config]
 * @returns {{ fighter: Fighter | null, problems: import('./fighter-parts.js').FighterProblem[] }} null z powodami
 */
export function parseFighter(snapshot, config = FIGHT_CONFIG) {
  const { parts, eyes, problems, size } = findParts(snapshot, config);
  if (problems.length > 0) return { fighter: null, problems };
  const axes = traceChains(parts, size, config.skeleton);
  const inks = parts.map((part, index) => inkOf(snapshot, part, eyes.filter((eye) => eye.part === index)));
  // Wielkość do areny to cały narysowany zawodnik. `size` z rozpoznania jest miarą progów: przy krótkim tułowiu bywa
  // mniejsza, a przeskalowana nią wielkogłowa postać byłaby na arenie większa od innych.
  const figure = inkDiagonal(inks.flatMap((ink) => ink.strokes));

  // Od końców do kręgosłupa: łańcuch obejmuje swój tusz i początki łańcuchów, które z niego wyrastają.
  const nodes = [];
  const settle = (index) => {
    const children = parts.map((_, i) => i).filter((i) => parts[i].parent === index);
    const joints = children.map((child) => settle(child).slice(0, 2));
    const eyeCenters = inks[index].eyes.map(({ x, y }) => [x, y]);
    nodes[index] = coverPoints(axes[index], [...inks[index].strokes.map((stroke) => stroke.points), ...eyeCenters, ...joints]);
    return nodes[index];
  };
  settle(0);

  const pinners = nodes.map(createPinner);
  const chains = parts.map(({ role, parent }, index) => {
    const pinned = pinInk(inks[index], pinners[index]);
    const joint = parent === null ? null : pinners[parent](nodes[index][0], nodes[index][1]);
    return {
      role,
      parent,
      joint: joint && { s: joint.s, d: joint.d },
      strikes: STRIKING_ROLES.includes(role),
      nodes: nodes[index],
      axis: frameOf(nodes[index], pinned.eyes),
      ...pinned,
      ...weighInk(pinned.strokes, nodes[index], figure, config.body),
    };
  });
  return { fighter: toArena(chains, figure, config.arena.fighterSize), problems };
}

// --- Osie łańcuchów ----------------------------------------------------------------------------------------------

/** Węzły każdego łańcucha na osi tuszu jego części, w jednostkach rysunku. */
function traceChains(parts, size, settings) {
  const graphOf = (part) =>
    createInkGraph(part.pieces.map((piece) => piece.points), { cell: size * settings.cell, link: size * settings.link });
  const step = size * settings.axisStep;
  const heads = parts.filter((part) => part.role === 'head' && part.parent === 0);
  const body = graphOf(parts[0]);
  const spine = toChain(traceSpine(body, heads.flatMap((head) => head.roots), step), body, 'spine', size, settings);
  const pelvis = spine.slice(0, 2);
  const neck = spine.slice(-2);
  return parts.map((part, index) => {
    if (index === 0) return spine;
    const graph = graphOf(part);
    const starts = chooseRoots(part, part.role === 'leg' ? pelvis : neck, settings).map(([x, y]) => nearestNode(graph, x, y));
    return toChain(traceAxis(graph, starts, { step }), graph, part.role, size, settings);
  });
}

/**
 * Oś ciała od miednicy do szyi. Szyja to koniec ciała bliższy głowom, a miednica — miejsce najdalsze od niej wzdłuż
 * tuszu: u patyczaka drugi koniec kreski, a w obrysie tułowia jego przeciwna strona, więc oś biegnie środkiem brzucha.
 * @param {ReadonlyArray<number>} headRoots miejsca zaczepienia głów [x0, y0, …]; bez nich szyją jest góra ciała
 */
function traceSpine(graph, headRoots, step) {
  const count = headRoots.length / 2;
  const top = graph.reduce((highest, node, i) => (node.y < graph[highest].y ? i : highest), 0);
  const mean = (offset) => headRoots.reduce((sum, value, i) => (i % 2 === offset ? sum + value : sum), 0) / count;
  const neck = count > 0 ? nearestNode(graph, mean(0), mean(1)) : top;
  const pelvis = farthestNode(inkDistances(graph, [neck]));
  return traceAxis(graph, [pelvis], { step });
}

/**
 * Miejsca, od których zaczyna się oś części. Część dotykająca ciała dwoma końcami to obrys (oba końce są barkiem,
 * a oś biegnie środkiem) albo ręka oparta na biodrze — wtedy barkiem jest koniec bliższy szyi, a u nogi biodrem
 * koniec bliższy miednicy.
 */
function chooseRoots({ roots, pieces }, [bodyX, bodyY], settings) {
  const points = [];
  for (let i = 0; i < roots.length; i += 2) points.push([roots[i], roots[i + 1]]);
  const toBody = ([x, y]) => Math.hypot(x - bodyX, y - bodyY);
  const main = points.reduce((nearest, point) => (toBody(point) < toBody(nearest) ? point : nearest));
  return points.filter((point) => {
    if (point === main) return true;
    const width = Math.hypot(point[0] - main[0], point[1] - main[1]);
    let depth = 0;
    for (const { points: ink } of pieces) {
      for (let i = 0; i < ink.length; i += 2) depth = Math.max(depth, distanceToSegment(ink[i], ink[i + 1], main, point));
    }
    return width <= settings.outlineRootWidth * depth;
  });
}

function distanceToSegment(x, y, [ax, ay], [bx, by]) {
  const [dx, dy] = [bx - ax, by - ay];
  const square = dx * dx + dy * dy;
  const t = square > 0 ? Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / square)) : 0;
  return Math.hypot(x - ax - dx * t, y - ay - dy * t);
}

// Kierunek części narysowanej kropką: głowa i szyja w górę, noga w dół, ręka w bok.
const DOT_DIRECTION = Object.freeze({ spine: [0, -1], head: [0, -1], arm: [1, 0], leg: [0, 1] });

/** Węzły łańcucha: równo na osi, tyle, ile zgięć potrzebuje jej długość; oś za krótka na łańcuch rośnie do minimum. */
function toChain(axis, graph, role, size, settings) {
  const shortest = size * settings.minLength;
  let line = straighten(axis, graph, settings);
  let length = lineLength(line);
  if (length < shortest) {
    const [x, y, endX, endY] = [line[0], line[1], line.at(-2), line.at(-1)];
    const span = Math.hypot(endX - x, endY - y);
    const [dirX, dirY] = span > 1e-6 ? [(endX - x) / span, (endY - y) / span] : DOT_DIRECTION[role];
    line = [x, y, x + dirX * shortest, y + dirY * shortest];
    length = shortest;
  }
  const wanted = Math.round(length / (size * settings.segment)) + 1;
  return resampleLine(line, Math.min(settings.maxNodes, Math.max(settings.minNodes[role], wanted)));
}

/** Prostuje oś szerokiej części w stronę odcinka między jej końcami (dlaczego — straightFrom w fight-config.js). */
function straighten(axis, graph, { straightInkShare, straightFrom, straightFull }) {
  const length = lineLength(axis);
  if (length === 0) return axis;
  const reaches = graph.map(({ x, y, weight }) => {
    let reach = Infinity;
    for (let i = 2; i < axis.length; i += 2) {
      reach = Math.min(reach, distanceToSegment(x, y, [axis[i - 2], axis[i - 1]], [axis[i], axis[i + 1]]));
    }
    return { reach, weight };
  });
  const share = Math.min(1, Math.max(0, (percentile(reaches, straightInkShare) / length - straightFrom) / (straightFull - straightFrom)));
  if (share === 0) return axis;
  const straight = resampleLine([axis[0], axis[1], axis.at(-2), axis.at(-1)], axis.length / 2);
  return axis.map((value, i) => value + (straight[i] - value) * share);
}

// --- Tusz na łańcuchu --------------------------------------------------------------------------------------------

/** Kreski poruszające się z częścią (jej tusz, drobiazgi i narysowane oczy) i oczy z numerami tych kresek. */
function inkOf(snapshot, part, partEyes) {
  const strokes = [...part.pieces, ...part.carried].map(({ strokeIndex, points }) => toStroke(snapshot, strokeIndex, points));
  const addWhole = (strokeIndex) => strokes.push(toStroke(snapshot, strokeIndex, snapshot.strokes[strokeIndex].points)) - 1;
  const eyes = partEyes.map(({ strokeIndex, x, y, radius, pupils, inner, pupilRadius }) => ({
    strokeIndex: strokeIndex < 0 ? -1 : addWhole(strokeIndex),
    x,
    y,
    radius,
    pupils: pupils.map(addWhole),
    inner,
    pupilRadius,
  }));
  return { strokes, eyes };
}

function toStroke(snapshot, strokeIndex, points) {
  const { id, lineWidth = APP_CONFIG.drawing.defaultLineWidth } = snapshot.strokes[strokeIndex]; // brak — domyślna (K-1)
  return { id, lineWidth, points: [...points] };
}

/** Przekątna ramki tuszu; postać z samych kropek ma co najmniej grubość kreski. */
function inkDiagonal(strokes) {
  let [minX, minY, maxX, maxY, thickest] = [Infinity, Infinity, -Infinity, -Infinity, 0];
  for (const { points, lineWidth } of strokes) {
    thickest = Math.max(thickest, lineWidth);
    for (let i = 0; i < points.length; i += 2) {
      minX = Math.min(minX, points[i]);
      maxX = Math.max(maxX, points[i]);
      minY = Math.min(minY, points[i + 1]);
      maxY = Math.max(maxY, points[i + 1]);
    }
  }
  return Math.max(thickest, Math.hypot(maxX - minX, maxY - minY));
}

function pinInk({ strokes, eyes }, pin) {
  const pinsOf = (points) => {
    const pins = [];
    for (let i = 0; i < points.length; i += 2) {
      const { s, d } = pin(points[i], points[i + 1]);
      pins.push(s, d);
    }
    return pins;
  };
  return {
    strokes: strokes.map((stroke) => ({ ...stroke, pins: pinsOf(stroke.points) })),
    eyes: eyes.map((eye) => {
      const { s, d } = pin(eye.x, eye.y);
      return { ...eye, s, d };
    }),
  };
}

/**
 * Układ odniesienia łańcucha. Oczy zapamiętują kierunek powiek względem ciała przy oku (blinking.js), więc na
 * zgiętej szyi liczy się kierunek właśnie w tym miejscu, a nie od nasady do czubka.
 */
function frameOf(nodes, eyes) {
  let [dirX, dirY] = [nodes.at(-2) - nodes[0], nodes.at(-1) - nodes[1]];
  if (eyes.length > 0) {
    const segments = nodes.length / 2 - 1;
    const s = eyes.reduce((sum, eye) => sum + eye.s, 0) / eyes.length;
    const i = 2 * Math.min(segments - 1, Math.floor(s * segments));
    [dirX, dirY] = [nodes[i + 2] - nodes[i], nodes[i + 3] - nodes[i + 1]];
  }
  const length = Math.hypot(dirX, dirY);
  // Łańcuch, który wraca do swojego początku, nie ma kierunku z końców — wystarczy dowolny.
  [dirX, dirY] = length > 1e-9 ? [dirX / length, dirY / length] : [0, 1];
  return { dirX, dirY, normX: -dirY, normY: dirX, length: lineLength(nodes) };
}

/**
 * Masa i promień każdego węzła z tuszu wokół niego. Masa to długość kresek (kropka waży tyle, ile jej średnica),
 * jak u stworka Zabawy; jednostką jest jeden odcinek łańcucha narysowany jedną kreską. Promień to rozrzut tuszu
 * w poprzek łańcucha razem z połową grubości kreski, ale najwyżej do końca łańcucha: tam tusz się kończy, więc
 * większe koło wystawałoby poza rysunek, a postać stałaby nad podłożem.
 */
function weighInk(strokes, nodes, size, settings) {
  const count = nodes.length / 2;
  const segments = count - 1;
  const masses = new Array(count).fill(0);
  const around = Array.from({ length: count }, () => []);
  const halfWidth = Math.min(...strokes.map((stroke) => stroke.lineWidth)) / 2;
  for (const { points, pins, lineWidth } of strokes) {
    for (let i = 0; i < points.length; i += 2) {
      const weight = pointWeight(points, i, lineWidth);
      const t = pins[i] * segments;
      const low = Math.min(segments - 1, Math.floor(t));
      masses[low] += weight * (low + 1 - t);
      masses[low + 1] += weight * (t - low);
      around[Math.round(t)].push({ reach: Math.abs(pins[i + 1]) + lineWidth / 2, weight });
    }
  }
  const unit = size * settings.massUnit;
  return {
    masses: masses.map((mass) => Math.min(settings.maxMass, Math.max(settings.minMass, mass / unit))),
    radii: around.map((ink, i) => {
      const toEnd = Math.min(lineLength(nodes.slice(0, 2 * i + 2)), lineLength(nodes.slice(2 * i)));
      return Math.max(halfWidth, Math.min(toEnd + halfWidth, percentile(ink, settings.radiusPercentile)));
    }),
  };
}

/** Waga punktu kreski: połowa sąsiednich odcinków; kreska bez długości waży w pierwszym punkcie tyle, ile jej średnica. */
function pointWeight(points, i, lineWidth) {
  const span = (a, b) => (a >= 0 && b < points.length ? Math.hypot(points[b] - points[a], points[b + 1] - points[a + 1]) : 0);
  const weight = (span(i - 2, i) + span(i, i + 2)) / 2;
  return i === 0 && lineLength(points) === 0 ? lineWidth : weight;
}

/** Zasięg, w którym mieści się podana część tuszu; bez tuszu zero. */
function percentile(ink, share) {
  const sorted = [...ink].sort((a, b) => a.reach - b.reach);
  const total = sorted.reduce((sum, { weight }) => sum + weight, 0);
  let passed = 0;
  for (const { reach, weight } of sorted) {
    passed += weight;
    if (passed >= share * total) return reach;
  }
  return 0;
}

// --- Jednostki areny ---------------------------------------------------------------------------------------------

/** Przelicza opis z jednostek rysunku na układ postaci w jednostkach areny (opis układu: typ Fighter). */
function toArena(chains, size, fighterSize) {
  const scale = fighterSize / size;
  let mass = 0;
  let center = 0;
  let ground = -Infinity;
  for (const { nodes, masses, strokes } of chains) {
    masses.forEach((value, i) => {
      mass += value;
      center += value * nodes[2 * i];
    });
    for (const { points, lineWidth } of strokes) {
      for (let i = 1; i < points.length; i += 2) ground = Math.max(ground, points[i] + lineWidth / 2);
    }
  }
  const origin = { x: center / mass, y: ground };
  const x = (value) => (value - origin.x) * scale;
  const y = (value) => (value - origin.y) * scale;
  const place = (points) => points.map((value, i) => (i % 2 === 0 ? x(value) : y(value)));
  const spread = (pins) => pins.map((value, i) => (i % 2 === 0 ? value : value * scale));
  return {
    size: fighterSize,
    mass,
    scale,
    origin,
    chains: chains.map((chain) => ({
      ...chain,
      joint: chain.joint && { s: chain.joint.s, d: chain.joint.d * scale },
      nodes: place(chain.nodes),
      axis: { ...chain.axis, length: chain.axis.length * scale },
      strokes: chain.strokes.map(({ id, lineWidth, points, pins }) => ({
        id,
        lineWidth: lineWidth * scale,
        points: place(points),
        pins: spread(pins),
      })),
      radii: chain.radii.map((radius) => radius * scale),
      eyes: chain.eyes.map((eye) => ({
        ...eye,
        x: x(eye.x),
        y: y(eye.y),
        d: eye.d * scale,
        radius: eye.radius * scale,
        inner: eye.inner * scale,
        pupilRadius: eye.pupilRadius * scale,
      })),
    })),
  };
}
