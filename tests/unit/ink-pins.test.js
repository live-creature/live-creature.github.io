import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSkin } from '../../src/creature/skin.js';
import { coverPoints, createPinner } from '../../src/fight/ink-pins.js';
import { line, oval } from '../../src/fight/fighter-drawings.js';

const BENT = [100, 100, 200, 100, 280, 160, 290, 260, 240, 340]; // zgięta ręka: pięć węzłów po łuku
const AXIS = { dirX: 1, dirY: 0 };
const pinAll = (nodes, points) => {
  const pin = createPinner(nodes);
  const pins = [];
  for (let i = 0; i < points.length; i += 2) {
    const { s, d } = pin(points[i], points[i + 1]);
    pins.push(s, d);
  }
  return pins;
};

test('przypięcie to odwrotność skóry: punkty po obu stronach zgiętego łańcucha wracają na miejsce', () => {
  const points = [150, 80, 150, 130, 260, 100, 240, 170, 330, 220, 250, 250, 300, 330, 235, 300];
  const pins = pinAll(BENT, points);
  const skin = createSkin({ spine: BENT, axis: AXIS, strokes: [{ id: 1, lineWidth: 5, points, pins }] });
  skin.pose();
  skin.strokes[0].points.forEach((value, i) => assert.ok(Math.abs(value - points[i]) < 1e-6, `${i}: ${value}`));
  assert.ok(pins.every((value, i) => i % 2 === 1 || (value >= 0 && value <= 1)));
});

test('punkt na łańcuchu ma odsunięcie zero, a strony łańcucha różnią się znakiem', () => {
  const pin = createPinner([0, 0, 100, 0, 200, 0]);
  const on = pin(50, 0);
  assert.ok(Math.abs(on.s - 0.25) < 1e-6 && Math.abs(on.d) < 1e-9 && on.beyond === 0);
  assert.ok(Math.abs(pin(50, 20).d - 20) < 1e-9);
  assert.ok(Math.abs(pin(50, -20).d + 20) < 1e-9);
});

test('punkt za końcem: przypięcie mówi, o ile wystaje, a wydłużony łańcuch obejmuje wszystko', () => {
  const nodes = [0, 0, 100, 0, 200, 0];
  const pin = createPinner(nodes);
  assert.deepEqual([pin(-30, 5).s, pin(-30, 5).beyond], [0, 30]);
  assert.deepEqual([pin(245, 5).s, pin(245, 5).beyond], [1, 45]);
  const covered = coverPoints(nodes, [[-30, 5, 50, 10], [245, 5]]);
  assert.deepEqual(covered.slice(2, 4), [100, 0], 'środek bez zmian');
  assert.ok(Math.abs(covered[0] + 30) < 0.05 && Math.abs(covered[4] - 245) < 0.05, covered.join(' '));
});

test('koło na końcu zgiętego łańcucha i tusz za jego początkiem wracają na miejsce po wydłużeniu', () => {
  const lines = [oval(225, 365, 40), line(60, 110, 100, 100), line(100, 80, 260, 120)];
  const nodes = coverPoints(BENT, lines);
  const strokes = lines.map((points, id) => ({ id, lineWidth: 5, points, pins: pinAll(nodes, points) }));
  const skin = createSkin({ spine: nodes, axis: AXIS, strokes });
  skin.pose();
  skin.strokes.forEach((stroke, i) => {
    stroke.points.forEach((value, k) => assert.ok(Math.abs(value - lines[i][k]) < 0.02, `kreska ${i}: ${Math.abs(value - lines[i][k])}`));
  });
  assert.deepEqual(coverPoints(nodes, lines), nodes, 'łańcuch, który wszystko obejmuje, się nie zmienia');
});
