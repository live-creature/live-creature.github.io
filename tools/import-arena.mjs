// Rysunki aren (E19-07, D-42): zamienia pliki assets/arenas/<nazwa>.svg na dane w src/fight/arena-data.js. Dzięki temu
// arena jest częścią kodu gry: nie pobiera się osobno, nie może się nie wczytać i jest ostra w każdej wielkości.
// Nowa arena to nowy plik SVG, uruchomienie narzędzia i jej wymiary w fight-config.js (grupa arena).
// Tylko wbudowane moduły Node — projekt nie ma zależności (D-07, D-09), dlatego czyta sam prosty zapis SVG: grupy
// z identyfikatorem, a w nich <path>. Inny element, atrybut albo zapis zatrzymuje narzędzie, zamiast zniknąć po cichu.
//
// Użycie (z folderu projektu): node tools/import-arena.mjs, potem node tools/stamp-assets.mjs
//
// Grupy pliku, które mają znaczenie:
//   kartka — tło (wypełnienie), a na nim, jeśli jest, kratka (poziome i pionowe linie w równych odstępach); na ekranie
//     szerszym albo wyższym niż rysunek kratka biegnie dalej, więc w danych jest jej odstęp, a nie linie;
//   margines — jeśli jest, pionowa linia przez całą wysokość, tak samo przedłużana;
//   napis-gracz-1, napis-gracz-2 — wzór nakładki z punktami (ui/score-overlay.js), a nie część rysunku: podpis, a za nim
//     od lewej znaki rund. Z podpisu bierze się miejsce, wielkość i kolor gracza, a ze znaków gracza 1 ich wygląd:
//     pierwszy to runda wygrana, ostatni — jeszcze nie. Treść podpisu, wynik i liczbę znaków zna dopiero mecz;
//   każda inna — rysunek areny, w kolejności z pliku.

import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const PROJECT_ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const SOURCE_DIR = join(PROJECT_ROOT, 'assets', 'arenas');
const DATA_FILE = join(PROJECT_ROOT, 'src', 'fight', 'arena-data.js');

const ELEMENT = /<(\/?)([\w:]+)((?:\s+[\w:-]+="[^"]*")*)\s*(\/?)>/g;
const ATTRIBUTE = /([\w:-]+)="([^"]*)"/g;
const COLOR = /^#[0-9a-f]{6}$/i;
// Okrągłe zakończenia linii ma cały rysunek; ich brak w pliku na oko niczym się nie różni.
const LINE_ATTRIBUTES = ['stroke', 'stroke-width', 'stroke-dasharray', 'stroke-linecap', 'stroke-linejoin'];
const PATH_ATTRIBUTES = Object.freeze(['d', 'fill', ...LINE_ATTRIBUTES]);

/**
 * @typedef {{ d: string, fill?: string, stroke?: string, width?: number, dash?: number[] }} ArenaShape
 * @typedef {{ box: number[], shapes: ArenaShape[] }} ScoreMark box — viewBox znaku; „currentColor” to kolor gracza
 * @typedef {{
 *   size: number, step: number,
 *   players: Array<{ color: string, x: number, nameY: number, marksY: number }>,
 *   clock: { x: number, y: number },
 *   won: ScoreMark, empty: ScoreMark,
 * }} ArenaScore
 *   nakładka z punktami: size — wielkość pisma podpisów, step — odstęp znaków rund; x, nameY, marksY — środek podpisu
 *   i środek rzędu znaków pod nim; clock — miejsce zegara, pośrodku między znakami graczy; won, empty — znak rundy
 * @typedef {{
 *   name: string, width: number, height: number, paper: string,
 *   grid: { from: number, step: number, width: number, color: string } | null,
 *   margin: { x: number, width: number, color: string } | null,
 *   shapes: ArenaShape[],
 *   score: ArenaScore,
 * }} ArenaPicture
 *   wymiary i położenia w pikselach pliku; grid — pierwsza linia i odstęp, w poziomie i w pionie takie same
 */

/**
 * Czyta rysunek areny z tekstu SVG.
 * @param {string} name
 * @param {string} svg
 * @returns {ArenaPicture}
 */
export function readArena(name, svg) {
  const fail = (why) => {
    throw new Error(`${name}: ${why}`);
  };
  // Nazwa idzie siecią do gościa, a protokół przepuszcza tylko takie (protocol.js).
  if (!/^[a-z][a-z0-9-]{0,31}$/.test(name)) fail('nazwa pliku to małe litery, cyfry i łączniki, np. arena-2');
  const [, width, height] = /viewBox="0 0 (\d+) (\d+)"/.exec(svg) ?? fail('brak viewBox="0 0 szerokość wysokość"');
  // Metadane programu graficznego (podpis pochodzenia), tytuł i komentarze nie są rysunkiem.
  const drawing = svg.replace(/<metadata>[\s\S]*?<\/metadata>|<title>[^<]*<\/title>|<!--[\s\S]*?-->|<\?[\s\S]*?\?>/g, '');
  const unread = /<[^>]*>?/.exec(drawing.replace(ELEMENT, ''));
  if (unread !== null) fail(`nieczytelny znacznik ${unread[0].slice(0, 60)}`);
  const groups = new Map();
  let open = null;
  for (const [, closes, element, text] of drawing.matchAll(ELEMENT)) {
    if (element === 'svg') continue;
    const attributes = Object.fromEntries([...text.matchAll(ATTRIBUTE)].map(([, key, value]) => [key, value]));
    if (element === 'g') {
      if (closes === '' && open !== null) fail('grupa w grupie');
      open = closes === '' ? (attributes.id ?? fail('grupa bez identyfikatora')) : null;
      if (open !== null && Object.keys(attributes).length > 1) fail(`grupa ${open} ma atrybuty poza identyfikatorem`);
      if (open !== null) groups.set(open, []);
    } else if (element === 'path' && open !== null) {
      const unknown = Object.keys(attributes).find((key) => !PATH_ATTRIBUTES.includes(key));
      if (unknown !== undefined) fail(`nieznany atrybut ${unknown} w grupie ${open}`);
      groups.get(open).push(readShape(attributes, fail));
    } else fail(`nieznany element <${element}>`);
  }
  const [paper, grid] = groups.get('kartka') ?? fail('brak grupy „kartka”');
  const lines = [...(grid?.d ?? '').matchAll(/M0 (\d+(?:\.\d+)?)H/g)].map(([, y]) => Number(y));
  if (paper?.fill === undefined || (grid !== undefined && lines.length < 2)) {
    fail('„kartka” to wypełnienie tła i ewentualnie linie kratki „M0 yH…”');
  }
  const [edge] = groups.get('margines') ?? [];
  const [, edgeX] = edge === undefined ? [] : (/^M\s*([\d.]+)[ ,]/.exec(edge.d) ?? fail('„margines” to jedna pionowa linia „M x y L x y”'));
  const isDrawing = ([id]) => id !== 'kartka' && id !== 'margines' && !id.startsWith('napis-');
  const shapes = [...groups].filter(isDrawing).flatMap(([, list]) => list);
  if (shapes.length === 0) fail('pusty rysunek');
  return {
    name,
    width: Number(width),
    height: Number(height),
    paper: paper.fill,
    grid: grid === undefined ? null : { from: lines[0], step: lines[1] - lines[0], width: grid.width, color: grid.stroke },
    margin: edge === undefined ? null : { x: Number(edgeX), width: edge.width, color: edge.stroke },
    shapes,
    score: readScore(groups, fail),
  };
}

const round = (value) => Math.round(10 * value) / 10;

/** Prostokąt wokół ścieżki i jego środek; punkty sterujące krzywych liczą się jak zwykłe, co dla wzoru wystarcza. */
function boxOf(d, fail) {
  const [xs, ys] = [[], []];
  for (const [, command, text] of d.matchAll(/([a-z])([^a-z]*)/gi)) {
    const numbers = (text.match(/-?(?:\d+\.?\d*|\.\d+)/g) ?? []).map(Number);
    if (command === 'H') xs.push(...numbers);
    else if (command === 'V') ys.push(...numbers);
    else if ('MLQTCSZ'.includes(command)) numbers.forEach((value, i) => (i % 2 === 0 ? xs : ys).push(value));
    else fail(`wzór nakładki ma polecenie ścieżki ${command}, a miejsca czyta się tylko z bezwzględnych`);
  }
  const [left, right, top, bottom] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  return { left, right, x: (left + right) / 2, y: (top + bottom) / 2, height: bottom - top };
}

/** Nakładka z punktami ze wzoru w pliku: osobno od rysunku, bo jej treść zmienia się w trakcie meczu. */
function readScore(groups, fail) {
  const players = [1, 2].map((number) => {
    const id = `napis-gracz-${number}`;
    const [name, ...rest] = groups.get(id) ?? fail(`brak grupy „${id}”, wzoru nakładki z punktami`);
    const marks = [];
    for (const shape of rest) {
      const box = boxOf(shape.d, fail);
      const last = marks.at(-1);
      // Kształt narysowany na poprzednim (ptaszek w kółku) to ten sam znak.
      if (last !== undefined && box.x > last.box.left && box.x < last.box.right) last.shapes.push(shape);
      else marks.push({ box, shapes: [shape] });
    }
    if (name?.fill === undefined || marks.length < 2) fail(`„${id}” to podpis i za nim znaki co najmniej dwóch rund`);
    return { color: name.fill, name: boxOf(name.d, fail), marks };
  });
  const [{ color, name, marks }] = players;
  const step = marks[1].box.x - marks[0].box.x;
  const inPlayerColor = ([key, value]) => [key, value === color ? 'currentColor' : value];
  const markOf = ({ box, shapes }) => ({
    box: [box.x - step / 2, box.y - step / 2, step, step].map(round),
    shapes: shapes.map((shape) => Object.fromEntries(Object.entries(shape).map(inPlayerColor))),
  });
  const places = players.map((player) => ({
    color: player.color,
    x: round(player.name.x),
    nameY: round(player.name.y),
    marksY: round(player.marks[0].box.y),
  }));
  const mean = (pick) => round((pick(places[0]) + pick(places[1])) / 2);
  return {
    // Wielkie litery mają około 0,7 wielkości pisma, a wzór mierzy napis razem z ogonkami.
    size: round(1.2 * name.height),
    step: round(step),
    players: places,
    // W rzędzie znaków, a nie między nim a podpisami: długi podpis („Opponent”) sięga środka i stykałby się z zegarem.
    clock: { x: mean(({ x }) => x), y: mean(({ marksY }) => marksY) },
    won: markOf(marks[0]),
    empty: markOf(marks.at(-1)),
  };
}

/** Jedna ścieżka: kształt, wypełnienie i linia. */
function readShape(attributes, fail) {
  const { d, fill = 'none', stroke = 'none' } = attributes;
  const shape = { d: d.trim() };
  // Ścieżka trafia wprost do Path2D, a kolor na płótno: przepuszczamy tylko to, co na pewno nimi jest.
  if (!/^[MLHVCSQTAZ\d\s,.eE+-]+$/i.test(shape.d)) fail(`zła ścieżka ${shape.d.slice(0, 40)}`);
  // Bez „fill” SVG wypełnia czernią; tylko pojedynczy odcinek (margines) nie ma czego wypełnić.
  if (attributes.fill === undefined && !/^M[^a-z]*L[^a-z]*$/i.test(shape.d)) fail('ścieżka bez „fill”: kolor albo „none”');
  for (const [key, value] of [['fill', fill], ['stroke', stroke]]) {
    if (value === 'none') continue;
    if (!COLOR.test(value)) fail(`kolor ${value} nie ma postaci #rrggbb`);
    shape[key] = value.toLowerCase();
  }
  if (shape.stroke !== undefined) {
    shape.width = Number(attributes['stroke-width'] ?? 1);
    if (!(shape.width > 0)) fail(`grubość linii ${attributes['stroke-width']}`);
    if (attributes['stroke-dasharray'] !== undefined) shape.dash = attributes['stroke-dasharray'].split(/[\s,]+/).map(Number);
  }
  return shape;
}

/** Nazwy aren: pliki SVG w folderze, w kolejności alfabetycznej. */
export function arenaSources(dir = SOURCE_DIR) {
  return readdirSync(dir)
    .filter((file) => file.endsWith('.svg'))
    .map((file) => file.slice(0, -4))
    .sort();
}

const sourceOf = (name, dir = SOURCE_DIR) => readFileSync(join(dir, `${name}.svg`), 'utf8').replaceAll('\r\n', '\n');

/** Skrót źródeł (rysunki i to narzędzie): test sprawdza nim, czy dane są aktualne. */
export function sourcesVersion(dir = SOURCE_DIR) {
  const hash = createHash('sha256');
  for (const name of arenaSources(dir)) hash.update(name).update(sourceOf(name, dir));
  return hash.update(readFileSync(fileURLToPath(import.meta.url), 'utf8').replaceAll('\r\n', '\n')).digest('hex').slice(0, 12);
}

function main() {
  const arenas = arenaSources().map((name) => readArena(name, sourceOf(name)));
  for (const { name, shapes } of arenas) {
    console.log(`${name}: ${shapes.length} kształtów, ${(JSON.stringify(shapes).length / 1024).toFixed(0)} KB`);
  }
  writeFileSync(
    DATA_FILE,
    `// Rysunki aren (E19-07, D-42) — plik wygenerowany przez tools/import-arena.mjs z assets/arenas/. Nie zmieniaj go
// ręcznie: popraw plik SVG i uruchom narzędzie. Opis pól: tools/import-arena.mjs, rysowanie: arena-picture.js.

export const ARENA_SOURCES = '${sourcesVersion()}';

export const ARENA_DATA = Object.freeze([
${arenas.map((arena) => `  ${JSON.stringify(arena)},`).join('\n')}
]);
`,
  );
  console.log('zapisano src/fight/arena-data.js — teraz node tools/stamp-assets.mjs');
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
