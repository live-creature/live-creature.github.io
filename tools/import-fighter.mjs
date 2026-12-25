// Gotowi zawodnicy (E16-05, D-35): zamienia obrazki z assets/fighters/<nazwa>/ na dane w src/fight/roster-data.js.
// Obrazek to czarny kontur na białym tle, a mapa obok (<nazwa>.json) mówi, co na nim jest czym: łańcuch węzłów każdej
// części. Nowy zawodnik to nowy folder z obrazkiem i mapą oraz uruchomienie narzędzia — bez zmian w kodzie.
// Tylko wbudowane moduły Node — projekt nie ma zależności (D-07, D-09), dlatego obrazek to PNG w odcieniach szarości.
//
// Użycie (z folderu projektu):
//   node tools/import-fighter.mjs             wszyscy zawodnicy → src/fight/roster-data.js, potem node tools/stamp-assets.mjs
//   node tools/import-fighter.mjs --podglad   to samo, a do tego obrazy do sprawdzenia mapy w .cache/import-fighter/:
//                                             kreski w kolorach części, na nich węzły i koła kolizji
//
// Mapa (JSON), wszystkie współrzędne w pikselach obrazka:
//   { "size": 280, "facing": "left", "minStroke": 4, "outline": 3, "detail": 1.6,
//     "parts": [ { "name": "tulow", "role": "spine", "nodes": [[x, y, promień], …] },
//                { "name": "ogon", "role": "tail", "parent": "tulow", "nodes": […], "strikes": false, "front": 1,
//                  "areas": [[[x, y], …]], "tips": [[x, y], …] } ],
//     "eyes": [ { "part": "glowa", "x": 0, "y": 0, "radius": 9 } ], "erase": [[[x, y], …]] }
//   size — wielkość zawodnika na arenie (D-40): przekątna ramki tuszu bez skrzydeł; facing — w którą stronę patrzy na
//   obrazku, bo gotowy zawodnik patrzy zawsze w prawo; minStroke — kreski krótsze (w jednostkach areny) przepadają, bo na
//   telefonie byłyby plamką; outline, detail — grubość kreski na sylwetce i w środku, w jednostkach areny;
//   parts — pierwsza to kręgosłup od miednicy do szyi, a każda następna po tej, z której wyrasta; nodes — węzły od
//   zaczepienia do końca, co najmniej trzy, z promieniem kolizji: koło ma się mieścić w narysowanej części; front — przy
//   nakładaniu się części kreska należy do tej z większą liczbą; areas — obszary, których kreski należą do tej części na
//   pewno; tips — końce błony skrzydła, którymi opiera się ona o podłoże; strikes — czy część zadaje ciosy (bez tego:
//   ręce, nogi i ogon, D-31); eyes — miejsca gotowych oczu aplikacji: tusz obrazka w środku koła znika;
//   erase — obszary obrazka do pominięcia; boost — dodatek do cech z rysunku, np. { "power": 0.2 }, gdy sam kształt jest
//   za słaby: pasek cechy ma 0…1 (fighter-traits.js), a ile trzeba, mówią walki botów (tools/fight-stage-tests.mjs)

import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync, inflateSync } from 'node:zlib';

const PROJECT_ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const SOURCE_DIR = join(PROJECT_ROOT, 'assets', 'fighters');
const DATA_FILE = join(PROJECT_ROOT, 'src', 'fight', 'roster-data.js');
const PREVIEW_DIR = join(PROJECT_ROOT, '.cache', 'import-fighter');

const ROLES = Object.freeze(['spine', 'head', 'arm', 'leg', 'tail', 'wing']);
const STRIKING = Object.freeze(['arm', 'leg', 'tail']);
// Ciemniejszy piksel to tusz (0 — czarny, 255 — biały).
const INK_LEVEL = 140;
// Dwie kreski spotykające się w jednym miejscu to jedna, gdy skręcają na nim najwyżej o tyle stopni.
const MAX_TURN = 50;
// Kreska, której grubość zmienia się więcej razy, dzieli się na kawałki o własnej grubości (plama w masce pandy).
const WIDTH_STEP = 1.8;
// Najdłuższy fragment kreski, który może należeć do innej części niż oba jego sąsiedztwa, zanim go wchłoną (piksele).
const SHORT_RUN = 14;

// --- PNG ---------------------------------------------------------------------------------------------------------

/**
 * Piksele obrazka PNG w odcieniach szarości, 8 bitów, bez przeplotu.
 * @param {Buffer} file
 * @returns {{ width: number, height: number, data: Uint8Array }}
 */
export function decodePng(file) {
  if (file.length < 33 || file.readUInt32BE(0) !== 0x89504e47) throw new Error('to nie jest plik PNG');
  const [width, height] = [file.readUInt32BE(16), file.readUInt32BE(20)];
  const [depth, color, , , interlace] = file.subarray(24, 29);
  if (depth !== 8 || color !== 0 || interlace !== 0) throw new Error('obrazek ma być w odcieniach szarości, 8 bitów, bez przeplotu');
  const parts = [];
  for (let at = 8; at < file.length; ) {
    const length = file.readUInt32BE(at);
    if (file.toString('latin1', at + 4, at + 8) === 'IDAT') parts.push(file.subarray(at + 8, at + 8 + length));
    at += length + 12;
  }
  const raw = inflateSync(Buffer.concat(parts));
  const data = new Uint8Array(width * height);
  for (let y = 0; y < height; y += 1) {
    const filter = raw[y * (width + 1)];
    for (let x = 0; x < width; x += 1) {
      const value = raw[y * (width + 1) + 1 + x];
      const left = x > 0 ? data[y * width + x - 1] : 0;
      const up = y > 0 ? data[(y - 1) * width + x] : 0;
      const corner = x > 0 && y > 0 ? data[(y - 1) * width + x - 1] : 0;
      data[y * width + x] = value + [0, left, up, (left + up) >> 1, paeth(left, up, corner)][filter];
    }
  }
  return { width, height, data };
}

function paeth(left, up, corner) {
  const guess = left + up - corner;
  const [a, b, c] = [Math.abs(guess - left), Math.abs(guess - up), Math.abs(guess - corner)];
  return a <= b && a <= c ? left : b <= c ? up : corner;
}

/** PNG w kolorze (RGB), do podglądu. @param {Uint8Array} data trzy bajty na piksel */
export function encodePng(width, height, data) {
  const table = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const chunk = (type, body) => {
    const out = Buffer.alloc(body.length + 12);
    out.writeUInt32BE(body.length, 0);
    out.write(type, 4, 'latin1');
    body.copy(out, 8);
    let crc = 0xffffffff;
    for (const byte of out.subarray(4, body.length + 8)) crc = table[(crc ^ byte) & 255] ^ (crc >>> 8);
    out.writeUInt32BE((crc ^ 0xffffffff) >>> 0, body.length + 8);
    return out;
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 2, 0, 0, 0], 8);
  const rows = Buffer.alloc(height * (3 * width + 1));
  for (let y = 0; y < height; y += 1) Buffer.from(data.buffer, data.byteOffset + 3 * y * width, 3 * width).copy(rows, y * (3 * width + 1) + 1);
  return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', header), chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0))]);
}

// --- Tusz → linie środkowe -----------------------------------------------------------------------------------------

/**
 * Pocienianie Zhanga–Suena: z grubej kreski zostaje linia o grubości jednego piksela, biegnąca jej środkiem.
 * @param {Uint8Array} ink 1 — tusz
 * @returns {Uint8Array}
 */
export function thin(ink, width, height) {
  const out = Uint8Array.from(ink);
  const around = [-width, -width + 1, 1, width + 1, width, width - 1, -1, -width - 1];
  let active = [];
  for (let y = 1; y < height - 1; y += 1) for (let x = 1; x < width - 1; x += 1) if (out[y * width + x]) active.push(y * width + x);
  for (let changed = true; changed; ) {
    changed = false;
    for (const side of [0, 1]) {
      const gone = [];
      for (const at of active) {
        let [count, turns] = [0, 0];
        for (let k = 0; k < 8; k += 1) {
          const here = out[at + around[k]];
          count += here;
          if (!here && out[at + around[(k + 1) % 8]]) turns += 1;
        }
        if (count < 2 || count > 6 || turns !== 1) continue;
        const [up, right, down, left] = [out[at + around[0]], out[at + around[2]], out[at + around[4]], out[at + around[6]]];
        if (side === 0 ? (up && right && down) || (right && down && left) : (up && right && left) || (up && down && left)) continue;
        gone.push(at);
      }
      for (const at of gone) out[at] = 0;
      if (gone.length > 0) changed = true;
    }
    if (changed) active = active.filter((at) => out[at]);
  }
  return out;
}

/** Odległość każdego piksela tuszu od najbliższego białego (przybliżenie 3-4). */
function depthOf(ink, width, height) {
  const depth = Float32Array.from(ink, (value) => (value ? 1e6 : 0));
  const relax = (at, from, by) => {
    if (depth[from] + by < depth[at]) depth[at] = depth[from] + by;
  };
  for (let y = 1; y < height; y += 1) {
    for (let x = 1; x < width - 1; x += 1) {
      const at = y * width + x;
      relax(at, at - 1, 1);
      relax(at, at - width, 1);
      relax(at, at - width - 1, 4 / 3);
      relax(at, at - width + 1, 4 / 3);
    }
  }
  for (let y = height - 2; y >= 0; y -= 1) {
    for (let x = width - 2; x > 0; x -= 1) {
      const at = y * width + x;
      relax(at, at + 1, 1);
      relax(at, at + width, 1);
      relax(at, at + width + 1, 4 / 3);
      relax(at, at + width - 1, 4 / 3);
    }
  }
  return depth;
}

/** Tło wokół postaci: biel, do której da się dojść z brzegu obrazka. Reszta bieli jest w środku sylwetki. */
function outsideOf(ink, width, height) {
  const outside = new Uint8Array(ink.length);
  const queue = [0];
  outside[0] = 1;
  while (queue.length > 0) {
    const at = queue.pop();
    const x = at % width;
    for (const [next, ok] of [[at - 1, x > 0], [at + 1, x < width - 1], [at - width, at >= width], [at + width, at < width * (height - 1)]]) {
      if (!ok || outside[next] || ink[next]) continue;
      outside[next] = 1;
      queue.push(next);
    }
  }
  return outside;
}

/**
 * Linie środkowe jako łamane: od rozwidlenia do rozwidlenia albo końca, a potem połączone tam, gdzie biegną prosto przez
 * rozwidlenie. Odnogi krótsze niż grubość kreski to ślad pocieniania, a nie rysunek.
 * @returns {Array<Array<[number, number]>>}
 */
export function traceLines(line, width, depth) {
  const steps = [-width, 1, width, -1, -width + 1, width + 1, width - 1, -width - 1];
  // Sąsiad po skosie liczy się tylko wtedy, gdy nie prowadzi do niego droga przez bok: bez tego schodek byłby rozwidleniem.
  const neighbors = (at) => {
    const sides = steps.slice(0, 4).filter((step) => line[at + step]);
    const corners = steps.slice(4).filter((step) => line[at + step] && !sides.some((side) => isNextTo(side, step, width)));
    return [...sides, ...corners].map((step) => at + step);
  };
  const degree = new Map();
  for (let at = 0; at < line.length; at += 1) if (line[at]) degree.set(at, neighbors(at));
  const isKnot = (at) => degree.get(at).length !== 2;

  const used = new Set();
  const edges = [];
  const walk = (from, to) => {
    const path = [from, to];
    used.add(`${from}>${to}`);
    let [before, at] = [from, to];
    while (!isKnot(at) && at !== from) {
      const next = degree.get(at).find((one) => one !== before);
      [before, at] = [at, next];
      path.push(at);
    }
    used.add(`${at}>${before}`);
    edges.push(path);
  };
  for (const [at, next] of degree) if (isKnot(at)) for (const to of next) if (!used.has(`${at}>${to}`)) walk(at, to);
  const seen = new Set(edges.flat());
  for (const [at, next] of degree) {
    if (seen.has(at) || next.length !== 2) continue;
    walk(at, next[0]); // zamknięta pętla bez rozwidleń
    for (const one of edges.at(-1)) seen.add(one);
  }

  // Rozwidlenie to często kilka sąsiednich pikseli — razem są jednym węzłem.
  const knotOf = new Map();
  const knots = [];
  for (const [at, next] of degree) {
    if (next.length < 3 || knotOf.has(at)) continue;
    const queue = [at];
    knotOf.set(at, knots.length);
    while (queue.length > 0) {
      for (const one of degree.get(queue.pop())) {
        if (degree.get(one).length < 3 || knotOf.has(one)) continue;
        knotOf.set(one, knots.length);
        queue.push(one);
      }
    }
    knots.push([]);
  }
  let lines = edges
    .filter((path) => !(knotOf.has(path[0]) && knotOf.get(path[0]) === knotOf.get(path.at(-1)) && path.length < 6))
    .filter((path) => {
      const [first, last] = [knotOf.has(path[0]), knotOf.has(path.at(-1))];
      return first === last || path.length > 1.5 * depth[first ? path[0] : path.at(-1)] + 1;
    })
    .map((path) => ({ path, ends: [knotOf.get(path[0]) ?? -1, knotOf.get(path.at(-1)) ?? -1] }));

  // Kierunek, w którym kreska wychodzi z rozwidlenia.
  const heading = ({ path }, end) => {
    const [from, to] = end === 0 ? [path[0], path[Math.min(path.length - 1, 9)]] : [path.at(-1), path[Math.max(0, path.length - 10)]];
    const [dx, dy] = [(to % width) - (from % width), Math.floor(to / width) - Math.floor(from / width)];
    const length = Math.hypot(dx, dy) || 1;
    return [dx / length, dy / length];
  };
  for (let knot = 0; knot < knots.length; knot += 1) {
    for (;;) {
      const here = lines.flatMap((one) => [0, 1].filter((end) => one.ends[end] === knot).map((end) => ({ one, end, way: heading(one, end) })));
      let best = null;
      for (let i = 0; i < here.length; i += 1) {
        for (let k = i + 1; k < here.length; k += 1) {
          if (here[i].one === here[k].one) continue;
          const straight = -(here[i].way[0] * here[k].way[0] + here[i].way[1] * here[k].way[1]);
          if (straight > Math.cos((MAX_TURN * Math.PI) / 180) && (best === null || straight > best.straight)) best = { straight, a: here[i], b: here[k] };
        }
      }
      if (best === null) break;
      const { a, b } = best;
      const head = a.end === 1 ? a.one.path : [...a.one.path].reverse();
      const tail = b.end === 0 ? b.one.path : [...b.one.path].reverse();
      const joined = { path: [...head, ...tail], ends: [a.one.ends[1 - a.end], b.one.ends[1 - b.end]] };
      lines = [...lines.filter((one) => one !== a.one && one !== b.one), joined];
    }
  }
  return lines.map(({ path }) => path.map((at) => [at % width, Math.floor(at / width)]));
}

/** Czy narożny sąsiad styka się z bocznym. */
function isNextTo(side, corner, width) {
  const gap = Math.abs(corner - side);
  return gap === 1 || gap === width;
}

/** Średnia ruchoma punktów; końce zostają na miejscu. */
function smooth(points, reach) {
  return points.map((point, i) => {
    const by = Math.min(reach, i, points.length - 1 - i);
    if (by === 0) return point;
    const near = points.slice(i - by, i + by + 1);
    return [near.reduce((sum, [x]) => sum + x, 0) / near.length, near.reduce((sum, [, y]) => sum + y, 0) / near.length];
  });
}

/** Uproszczenie Ramera–Douglasa–Peuckera: numery punktów, które zostają. */
export function simplify(points, tolerance) {
  const kept = new Set([0, points.length - 1]);
  const stack = [[0, points.length - 1]];
  while (stack.length > 0) {
    const [from, to] = stack.pop();
    let [far, at] = [tolerance, -1];
    for (let i = from + 1; i < to; i += 1) {
      const away = toSegment(points[i], points[from], points[to]).distance;
      if (away > far) [far, at] = [away, i];
    }
    if (at < 0) continue;
    kept.add(at);
    stack.push([from, at], [at, to]);
  }
  return [...kept].sort((a, b) => a - b);
}

function toSegment([x, y], [ax, ay], [bx, by]) {
  const [dx, dy] = [bx - ax, by - ay];
  const square = dx * dx + dy * dy;
  const t = square > 0 ? Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / square)) : 0;
  return { t, distance: Math.hypot(x - ax - dx * t, y - ay - dy * t) };
}

function isInside([x, y], polygon) {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i, i += 1) {
    const [[ax, ay], [bx, by]] = [polygon[i], polygon[j]];
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside;
  }
  return inside;
}

// --- Części --------------------------------------------------------------------------------------------------------

/** Numer części, do której należy punkt obrazka: z obszaru, a bez niego — ta, w której kształcie leży najgłębiej. */
function partAt(point, parts) {
  let [best, least, front] = [0, Infinity, -Infinity];
  for (let i = 0; i < parts.length; i += 1) {
    const { nodes, areas, front: level } = parts[i];
    if (areas.some((area) => isInside(point, area))) return i;
    let away = Infinity;
    for (let k = 1; k < nodes.length; k += 1) {
      const { t, distance } = toSegment(point, nodes[k - 1], nodes[k]);
      away = Math.min(away, distance - (nodes[k - 1][2] + (nodes[k][2] - nodes[k - 1][2]) * t));
    }
    // Między częściami, w których punkt leży, rozstrzyga front; poza wszystkimi — odległość od brzegu.
    const inside = away <= 0;
    const better = inside && least <= 0 ? level > front || (level === front && away < least) : away < least;
    if (better) [best, least, front] = [i, away, inside ? level : -Infinity];
  }
  return best;
}

/** Przydział punktów kreski do części, bez krótkich wtrąceń: [{ part, from, to }]. */
function runsOf(points, parts) {
  const owners = points.map((point) => partAt(point, parts));
  const runs = [];
  owners.forEach((part, i) => {
    if (runs.at(-1)?.part === part) runs.at(-1).to = i;
    else runs.push({ part, from: i, to: i });
  });
  for (;;) {
    const at = runs.findIndex(({ from, to }) => runs.length > 1 && to - from < SHORT_RUN);
    if (at < 0) return runs;
    const [before, after] = [runs[at - 1], runs[at + 1]];
    const winner = !after || (before && before.to - before.from >= after.to - after.from) ? before : after;
    winner.from = Math.min(winner.from, runs[at].from);
    winner.to = Math.max(winner.to, runs[at].to);
    runs.splice(at, 1);
    for (let i = runs.length - 1; i > 0; i -= 1) {
      if (runs[i].part !== runs[i - 1].part) continue;
      runs[i - 1].to = runs[i].to;
      runs.splice(i, 1);
    }
  }
}

const round = (value) => Math.round(10 * value) / 10;

function readMap(name, map) {
  const fail = (what) => {
    throw new Error(`mapa „${name}”: ${what}`);
  };
  if (!(map.size > 0)) fail('brakuje wielkości (size)');
  if (!Array.isArray(map.parts) || map.parts[0]?.role !== 'spine') fail('pierwszą częścią ma być kręgosłup (spine)');
  const names = map.parts.map((part) => part.name);
  map.parts.forEach(({ name: own, role, parent, nodes }, i) => {
    if (!ROLES.includes(role)) fail(`część „${own}” ma nieznaną rolę „${role}”`);
    if (!Array.isArray(nodes) || nodes.length < 3) fail(`część „${own}” ma mieć co najmniej trzy węzły`);
    if (i > 0 && !names.slice(0, i).includes(parent)) fail(`część „${own}” wyrasta z „${parent}”, której przed nią nie ma`);
  });
  return names;
}

/**
 * @param {string} name
 * @param {{ width: number, height: number, data: Uint8Array }} image
 * @param {object} map mapa części (opis u góry pliku)
 * @returns {{ data: object, preview: object }} data — zawodnik do roster-data.js (opis: roster.js), w jednostkach areny:
 *   x = 0 pośrodku kręgosłupa, y = 0 na najniższym brzegu tuszu; preview — to samo w pikselach, do podglądu
 */
export function importFighter(name, image, map) {
  const { width, height } = image;
  const names = readMap(name, map);
  const isFlipped = map.facing === 'left';
  // Dalej wszystko dzieje się na obrazku odbitym tak, żeby postać patrzyła w prawo.
  const flip = ([x, y, ...rest]) => [isFlipped ? width - 1 - x : x, y, ...rest];
  const parts = map.parts.map((part) => ({
    front: 0,
    strikes: STRIKING.includes(part.role),
    ...part,
    nodes: part.nodes.map(flip),
    areas: (part.areas ?? []).map((area) => area.map(flip)),
    tips: (part.tips ?? []).map(flip),
  }));
  const eyes = (map.eyes ?? []).map((eye) => ({ ...eye, x: flip([eye.x, eye.y])[0] }));
  const erase = (map.erase ?? []).map((area) => area.map(flip));

  const ink = new Uint8Array(width * height);
  for (let y = 1; y < height - 1; y += 1) {
    for (let x = 1; x < width - 1; x += 1) {
      if (image.data[y * width + (isFlipped ? width - 1 - x : x)] >= INK_LEVEL) continue;
      if (eyes.some((eye) => Math.hypot(x - eye.x, y - eye.y) < eye.radius)) continue;
      if (erase.some((area) => isInside([x, y], area))) continue;
      ink[y * width + x] = 1;
    }
  }
  const depth = depthOf(ink, width, height);
  const outside = outsideOf(ink, width, height);
  const lines = traceLines(thin(ink, width, height), width, depth);

  // Wielkość: przekątna ramki tuszu bez skrzydeł — inaczej rozpięte skrzydła pomniejszałyby samą postać.
  const pieces = lines.flatMap((points) => runsOf(points, parts).map(({ part, from, to }) => ({ part, points: points.slice(from, to + 2) })));
  let [minX, minY, maxX, maxY, ground] = [Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  for (const { part, points } of pieces) {
    for (const [x, y] of points) {
      if (parts[part].role !== 'wing') [minX, minY, maxX, maxY] = [Math.min(minX, x), Math.min(minY, y), Math.max(maxX, x), Math.max(maxY, y)];
      if (parts[part].role === 'leg') ground = Math.max(ground, y);
    }
  }
  const scale = map.size / Math.hypot(maxX - minX, maxY - minY);
  const { minStroke = 4, outline = 3, detail = 1.6, tolerance = 0.35 } = map;

  // Kreska na sylwetce jest gruba, a w środku cienka: z daleka widać postać, z bliska — rysunek.
  const reach = Math.round(1.5 / scale);
  const isOnEdge = ([x, y]) => {
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      const [px, py] = [Math.round(x + dx * (depth[Math.round(y) * width + Math.round(x)] + 1.5)), Math.round(y + dy * (depth[Math.round(y) * width + Math.round(x)] + 1.5))];
      if (px < 0 || py < 0 || px >= width || py >= height || outside[py * width + px]) return true;
    }
    return false;
  };
  const strokes = parts.map(() => []);
  for (const { part, points } of pieces) {
    const length = points.reduce((sum, [x, y], i) => (i === 0 ? 0 : sum + Math.hypot(x - points[i - 1][0], y - points[i - 1][1])), 0);
    const widest = Math.max(...points.map(([x, y]) => depth[y * width + x]));
    if (length * scale < minStroke && 2 * widest * scale < minStroke) continue;
    // Kawałki o podobnej grubości: plama to kilka coraz grubszych kresek, a nie jedna cienka przez jej środek.
    const edge = points.filter(isOnEdge).length / points.length > 0.5;
    const plain = edge ? outline : detail;
    const wide = points.map(([x, y]) => Math.max(plain, 2 * depth[y * width + x] * scale));
    const smoothed = smooth(points, Math.max(1, reach));
    let from = 0;
    for (let i = 1; i <= points.length; i += 1) {
      const span = wide.slice(from, i + 1);
      if (i < points.length && Math.max(...span) <= WIDTH_STEP * Math.min(...span)) continue;
      const some = smoothed.slice(from, Math.min(points.length, i + 1));
      const sorted = wide.slice(from, i).sort((a, b) => a - b);
      const lineWidth = sorted[Math.floor(sorted.length / 2)];
      from = i;
      if (some.length < 2) continue;
      strokes[part].push({ lineWidth: lineWidth > 1.5 * plain ? lineWidth : plain, points: simplify(some, tolerance / scale).map((k) => some[k]) });
    }
  }

  const spine = parts[0].nodes;
  const origin = [spine.reduce((sum, [x]) => sum + x, 0) / spine.length, ground + outline / 2 / scale];
  const place = ([x, y]) => [round((x - origin[0]) * scale), round((y - origin[1]) * scale)];
  return {
    data: {
      name,
      size: map.size,
      ...(map.boost && { boost: map.boost }),
      chains: parts.map(({ role, parent, nodes, strikes, tips }, i) => ({
        role,
        parent: i === 0 ? null : names.indexOf(parent),
        strikes,
        nodes: nodes.flatMap(place),
        radii: nodes.map(([, , radius]) => round(radius * scale)),
        ...(tips.length > 0 && { tips: tips.flatMap(place) }),
        strokes: strokes[i].map(({ lineWidth, points }) => [round(lineWidth), ...points.flatMap(place)]),
      })),
      eyes: eyes.map(({ part, x, y, radius }) => ({ chain: names.indexOf(part), at: place([x, y]), radius: round(radius * scale) })),
    },
    preview: { width, height, scale, parts, strokes, eyes },
  };
}

// --- Podgląd -------------------------------------------------------------------------------------------------------

const PREVIEW_COLORS = [[27, 29, 34], [214, 40, 40], [31, 119, 208], [0, 150, 90], [230, 130, 0], [140, 60, 200], [0, 170, 190], [200, 60, 140], [120, 110, 0], [90, 90, 255], [160, 80, 40], [90, 160, 0]];

/** Kreski w kolorach części, węzły i koła kolizji. */
function drawPreview({ width, height, scale, parts, strokes, eyes }) {
  const pixels = new Uint8Array(3 * width * height).fill(255);
  const dot = (x, y, radius, color, alpha = 1) => {
    for (let py = Math.max(0, Math.floor(y - radius)); py <= Math.min(height - 1, y + radius); py += 1) {
      for (let px = Math.max(0, Math.floor(x - radius)); px <= Math.min(width - 1, x + radius); px += 1) {
        if (Math.hypot(px - x, py - y) > radius) continue;
        const at = 3 * (py * width + px);
        for (let k = 0; k < 3; k += 1) pixels[at + k] = pixels[at + k] * (1 - alpha) + color[k] * alpha;
      }
    }
  };
  const segment = ([ax, ay], [bx, by], radius, color) => {
    const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay)));
    for (let i = 0; i <= steps; i += 1) dot(ax + ((bx - ax) * i) / steps, ay + ((by - ay) * i) / steps, radius, color);
  };
  parts.forEach(({ nodes }, i) => nodes.forEach(([x, y, radius]) => dot(x, y, radius, PREVIEW_COLORS[i % PREVIEW_COLORS.length], 0.12)));
  strokes.forEach((some, i) =>
    some.forEach(({ lineWidth, points }) => points.slice(1).forEach((point, k) => segment(points[k], point, lineWidth / 2 / scale, PREVIEW_COLORS[i % PREVIEW_COLORS.length]))),
  );
  parts.forEach(({ nodes, tips }, i) => {
    nodes.slice(1).forEach((node, k) => segment(nodes[k], node, 1, PREVIEW_COLORS[i % PREVIEW_COLORS.length]));
    for (const [x, y] of nodes) dot(x, y, 5, PREVIEW_COLORS[i % PREVIEW_COLORS.length]);
    for (const [x, y] of tips) dot(x, y, 8, PREVIEW_COLORS[i % PREVIEW_COLORS.length], 0.6);
  });
  for (const { x, y, radius } of eyes) dot(x, y, radius, [255, 210, 0], 0.6);
  return encodePng(width, height, pixels);
}

// --- Wszyscy zawodnicy ---------------------------------------------------------------------------------------------

/** Nazwy zawodników: foldery z obrazkiem i mapą, alfabetycznie. */
export function fighterSources(dir = SOURCE_DIR) {
  return readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && existsSync(join(dir, entry.name, `${entry.name}.json`)))
    .map((entry) => entry.name)
    .sort();
}

/** Skrót źródeł (obrazki, mapy i to narzędzie): test sprawdza nim, czy dane są aktualne, bez importu od nowa. */
export function sourcesVersion(dir = SOURCE_DIR) {
  const hash = createHash('sha256');
  const text = (path) => readFileSync(path, 'utf8').replaceAll('\r\n', '\n');
  for (const name of fighterSources(dir)) hash.update(name).update(readFileSync(join(dir, name, `${name}.png`))).update(text(join(dir, name, `${name}.json`)));
  return hash.update(text(fileURLToPath(import.meta.url))).digest('hex').slice(0, 12);
}

function main(options) {
  const withPreview = options.includes('--podglad');
  if (withPreview) mkdirSync(PREVIEW_DIR, { recursive: true });
  const fighters = fighterSources().map((name) => {
    const image = decodePng(readFileSync(join(SOURCE_DIR, name, `${name}.png`)));
    const { data, preview } = importFighter(name, image, JSON.parse(readFileSync(join(SOURCE_DIR, name, `${name}.json`), 'utf8')));
    const lines = data.chains.flatMap((chain) => chain.strokes);
    const points = lines.reduce((sum, line) => sum + (line.length - 1) / 2, 0);
    console.log(`${name}: ${data.chains.length} części, ${lines.length} kresek, ${points} punktów, ${(JSON.stringify(data).length / 1024).toFixed(0)} KB`);
    if (withPreview) writeFileSync(join(PREVIEW_DIR, `${name}.png`), drawPreview(preview));
    return data;
  });
  const body = fighters.map((fighter) => `  ${JSON.stringify(fighter)},`).join('\n');
  writeFileSync(
    DATA_FILE,
    `// Gotowi zawodnicy (E16-05, D-35) — plik wygenerowany przez tools/import-fighter.mjs z obrazków i map części
// w assets/fighters/. Nie zmieniaj go ręcznie: popraw mapę i uruchom narzędzie. Opis pól: roster.js.

export const ROSTER_SOURCES = '${sourcesVersion()}';

export const ROSTER_DATA = Object.freeze([
${body}
]);
`,
  );
  console.log('zapisano src/fight/roster-data.js — teraz node tools/stamp-assets.mjs');
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main(process.argv.slice(2));
