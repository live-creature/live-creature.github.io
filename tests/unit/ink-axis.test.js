import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createInkGraph, farthestNode, inkDistances, lineLength, nearestNode, pointsAlong, resampleLine, traceAxis } from '../../src/fight/ink-axis.js';
import { line, oval } from '../../src/fight/fighter-drawings.js';

const GRID = { cell: 9, link: 32 };
/** Oś tuszu od miejsca (x, y), punkty jako pary. */
function axisFrom(lines, ...starts) {
  const graph = createInkGraph(lines, GRID);
  const axis = traceAxis(graph, starts.map(([x, y]) => nearestNode(graph, x, y)), { step: 22 });
  const points = [];
  for (let i = 0; i < axis.length; i += 2) points.push([axis[i], axis[i + 1]]);
  return points;
}
const near = ([x, y], [wantedX, wantedY], tolerance, message) =>
  assert.ok(Math.hypot(x - wantedX, y - wantedY) <= tolerance, `${message}: ${x.toFixed(0)}, ${y.toFixed(0)}`);

test('jedna kreska: oś biegnie po niej od zaczepienia do drugiego końca, w kierunku od startu', () => {
  const axis = axisFrom([line(300, 300, 500, 300, 600, 500)], [300, 300]);
  // Końce osi to środki skrajnego tuszu: do samego końca kreski łańcuch wydłuża dopiero przypinanie (ink-pins.js).
  near(axis[0], [300, 300], 10, 'początek');
  near(axis.at(-1), [600, 500], 10, 'koniec');
  const reversed = axisFrom([line(300, 300, 500, 300, 600, 500)], [600, 500]);
  near(reversed[0], [600, 500], 10, 'początek z drugiej strony');
  assert.ok(axis.slice(0, 5).every(([, y]) => Math.abs(y - 300) < 5));
});

test('obrys: oś idzie środkiem między bokami, a koło od dołu — pionowo przez środek', () => {
  const sleeve = axisFrom([line(300, 300, 560, 300, 600, 340, 560, 380, 300, 380)], [300, 300], [300, 380]);
  for (const [, y] of sleeve) assert.ok(Math.abs(y - 340) < 5, `środek rękawa: ${y.toFixed(0)}`);
  near(sleeve.at(-1), [600, 340], 8, 'koniec rękawa');
  const circle = axisFrom([oval(500, 300, 90)], [500, 390]);
  for (const [x] of circle) assert.ok(Math.abs(x - 500) < 6, `środek koła: ${x.toFixed(0)}`);
  near(circle.at(-1), [500, 210], 10, 'czubek koła');
});

test('zamazanie i kilka pociągnięć: oś jak przy jednej kresce, a palce na końcu jej nie skręcają', () => {
  const scribble = [];
  for (let i = 0; i < 7; i += 1) scribble.push(300, 300 + i * 10, 600, 300 + i * 10);
  for (const [, y] of axisFrom([line(...scribble)], [300, 330])) assert.ok(Math.abs(y - 330) < 12, `środek zamazania: ${y.toFixed(0)}`);
  const hand = axisFrom([line(300, 300, 500, 300), line(500, 300, 560, 260), line(500, 300, 570, 300), line(500, 300, 560, 340)], [300, 300]);
  for (const [, y] of hand) assert.ok(Math.abs(y - 300) < 6, `oś dłoni z palcami: ${y.toFixed(0)}`);
});

test('kawałki z przerwą są jednym grafem, a każdy węzeł ma skończoną odległość od startu', () => {
  const graph = createInkGraph([line(300, 300, 400, 300), line(460, 300, 560, 300), [700, 300]], GRID);
  const distances = inkDistances(graph, [nearestNode(graph, 300, 300)]);
  assert.ok(distances.every(Number.isFinite));
  near([graph[farthestNode(distances)].x, 300], [700, 300], 5, 'najdalszy węzeł');
  assert.ok(Math.abs(distances[farthestNode(distances)] - 400) < 12, 'odległość razem z przerwami');
});

test('kropka daje jeden punkt; łamana dzieli się równo i zachowuje końce', () => {
  assert.deepEqual(axisFrom([[400, 400]], [0, 0]), [[400, 400]]);
  const bent = [0, 0, 30, 0, 30, 10, 100, 10];
  const even = resampleLine(bent, 5);
  assert.equal(even.length, 10);
  assert.deepEqual([even.slice(0, 2), even.slice(-2)], [[0, 0], [100, 10]]);
  assert.equal(lineLength(bent), 110);
  assert.deepEqual(resampleLine(bent, 2), [0, 0, 100, 10]);
  near(even.slice(2, 4), [27.5, 0], 1e-9, 'ćwierć długości');
  near(even.slice(6, 8), [72.5, 10], 1e-9, 'trzy czwarte długości');
});

test('punkty w podanych odległościach wzdłuż łamanej: końce zostają, równe odstępy dają to samo co resampleLine', () => {
  const bent = [0, 0, 30, 0, 30, 10, 100, 10];
  assert.deepEqual(pointsAlong(bent, [27.5, 35, 60]), [0, 0, 27.5, 0, 30, 5, 50, 10, 100, 10]);
  assert.deepEqual(pointsAlong(bent, []), [0, 0, 100, 10]);
  assert.deepEqual(pointsAlong(bent, [27.5, 55, 82.5]), resampleLine(bent, 5));
});
