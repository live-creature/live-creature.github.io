// Testy narzędzia importu (E16-05): z małego obrazka i mapy powstaje zawodnik, którego przyjmuje roster.js.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deflateSync } from 'node:zlib';
import { buildFighter } from '../../src/fight/roster.js';
import { decodePng, encodePng, importFighter, simplify, thin } from '../../tools/import-fighter.mjs';

const [WIDTH, HEIGHT] = [120, 200];

/** Biały obrazek z czarnymi kreskami: odcinki [x0, y0, x1, y1] o grubości ok. 5 pikseli. */
function picture(lines) {
  const data = new Uint8Array(WIDTH * HEIGHT).fill(255);
  for (const [ax, ay, bx, by] of lines) {
    const steps = 2 * Math.ceil(Math.hypot(bx - ax, by - ay));
    for (let i = 0; i <= steps; i += 1) {
      const [x, y] = [ax + ((bx - ax) * i) / steps, ay + ((by - ay) * i) / steps];
      for (let dy = -2; dy <= 2; dy += 1) for (let dx = -2; dx <= 2; dx += 1) data[Math.round(y + dy) * WIDTH + Math.round(x + dx)] = 0;
    }
  }
  return { width: WIDTH, height: HEIGHT, data };
}

// Patyczak patrzący w lewo: tułów, głowa, noga i ręka wyciągnięta w lewo.
const IMAGE = picture([[60, 70, 60, 120], [60, 20, 60, 64], [60, 126, 60, 190], [54, 90, 15, 90]]);
const MAP = {
  size: 230,
  facing: 'left',
  parts: [
    { name: 'tulow', role: 'spine', nodes: [[60, 122, 6], [60, 95, 6], [60, 68, 6]] },
    { name: 'glowa', role: 'head', parent: 'tulow', nodes: [[60, 66, 5], [60, 45, 5], [60, 22, 5]] },
    { name: 'noga', role: 'leg', parent: 'tulow', nodes: [[60, 124, 5], [60, 155, 5], [60, 186, 5]] },
    { name: 'reka', role: 'arm', parent: 'tulow', nodes: [[58, 90, 5], [38, 90, 5], [17, 90, 5]] },
  ],
  eyes: [{ part: 'glowa', x: 60, y: 30, radius: 6 }],
};

test('PNG: odczyt odcieni szarości ze wszystkimi filtrami wierszy, a inny zapis to jasny błąd', () => {
  // Wiersz z każdym filtrem: brak, lewy, górny, średnia, Paeth.
  const rows = [[0, 10, 20, 30], [1, 10, 10, 10], [2, 5, 5, 5], [3, 1, 1, 1], [4, 1, 1, 1]];
  const color = encodePng(3, 5, new Uint8Array(45));
  assert.throws(() => decodePng(color), /odcieniach szarości/);
  assert.throws(() => decodePng(Buffer.from('to nie jest obrazek, tylko zwykły tekst')), /nie jest plik PNG/);
  const at = color.indexOf('IDAT') - 4;
  const header = Buffer.from(color.subarray(0, at));
  header[25] = 0; // kolor → szarość
  const body = deflateSync(Buffer.from(rows.flat()));
  const chunk = Buffer.alloc(body.length + 12);
  chunk.writeUInt32BE(body.length, 0);
  chunk.write('IDAT', 4, 'latin1');
  body.copy(chunk, 8);
  const { width, height, data } = decodePng(Buffer.concat([header, chunk]));
  assert.deepEqual([width, height], [3, 5]);
  assert.deepEqual([...data.subarray(0, 9)], [10, 20, 30, 10, 20, 30, 15, 25, 35]);
  assert.deepEqual([...data.subarray(9, 12)], [8, 17, 27], 'średnia lewego i górnego');
  assert.deepEqual([...data.subarray(12, 15)], [9, 18, 28], 'Paeth');
});

test('gruba kreska pocienia się do jednego piksela, a uproszczenie zostawia tylko zakręty', () => {
  const ink = Uint8Array.from(picture([[20, 50, 100, 50]]).data, (value) => (value < 140 ? 1 : 0));
  const line = thin(ink, WIDTH, HEIGHT);
  const count = line.reduce((sum, value) => sum + value, 0);
  assert.ok(count > 70 && count < 90, `${count} pikseli`);
  assert.deepEqual(simplify([[0, 0], [10, 0.1], [20, 0], [20, 10], [20, 20]], 0.5), [0, 2, 4]);
});

test('zawodnik z obrazka: odbity w prawo, w wielkości z mapy, na podłożu, a każda kreska przy swojej części', () => {
  const { data } = importFighter('patyk', IMAGE, MAP);
  assert.deepEqual(data.chains.map(({ role, parent, strikes }) => [role, parent, strikes]), [['spine', null, false], ['head', 0, false], ['leg', 0, true], ['arm', 0, true]]);
  const [, , , arm] = data.chains;
  assert.ok(arm.nodes.at(-2) > arm.nodes[0] + 30, 'na obrazku ręka w lewo, w danych w prawo');
  for (const { role, strokes } of data.chains) assert.ok(strokes.length > 0, role);
  const eye = data.eyes[0];
  assert.equal(eye.chain, 1);
  const head = data.chains[1].strokes.flatMap(([, ...points]) => points);
  for (let i = 0; i < head.length; i += 2) assert.ok(Math.hypot(head[i] - eye.at[0], head[i + 1] - eye.at[1]) > 0.7 * eye.radius, 'tusz spod oka znika');

  const fighter = buildFighter(data);
  assert.equal(fighter.size, 230);
  const xs = fighter.chains.flatMap(({ strokes }) => strokes.flatMap(({ points }) => points.filter((_, i) => i % 2 === 0)));
  const ys = fighter.chains.flatMap(({ strokes }) => strokes.flatMap(({ points }) => points.filter((_, i) => i % 2 === 1)));
  assert.ok(Math.abs(Math.hypot(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) - 230) < 5);
  assert.ok(Math.max(...ys) <= 0 && Math.max(...ys) > -5, 'stopa na podłożu');
});

test('błędna mapa: komunikat mówi, która część i co jest z nią nie tak', () => {
  const broken = (change) => () => importFighter('patyk', IMAGE, { ...MAP, ...change });
  const [spine, head, ...rest] = MAP.parts;
  assert.throws(broken({ size: 0 }), /patyk.*size/);
  assert.throws(broken({ parts: [head, spine] }), /kręgosłup/);
  assert.throws(broken({ parts: [spine, { ...head, role: 'horn' }] }), /glowa.*horn/);
  assert.throws(broken({ parts: [spine, { ...head, nodes: [[1, 1, 1]] }] }), /glowa.*trzy węzły/);
  assert.throws(broken({ parts: [spine, { ...head, parent: 'noga' }, ...rest] }), /glowa.*noga/);
});
