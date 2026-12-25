// Testy oczu ze znaków gracza (E15-06, D-34): wspólna zasada Zabawy i Pojedynku — własne oko ze źrenicą, gotowe oko
// ze stuknięcia albo kółka, dwoje oczu obok siebie i kolejność znaków.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { APP_CONFIG } from '../../src/config/app-config.js';
import { eyesFromMarks, hasEyes, pathBox, readyEyeOf } from '../../src/drawing/eye-marks.js';

const OPTIONS = { pupilSizeRatio: 1.5 };
const { radius: READY_RADIUS } = APP_CONFIG.readyEye;
/** Znak w kształcie prostokąta ramki o środku (x, y); kreska grubości 10. */
const mark = (index, x, y, halfWidth = 0, halfHeight = halfWidth, ready = false) => ({
  index,
  box: { minX: x - halfWidth, minY: y - halfHeight, maxX: x + halfWidth, maxY: y + halfHeight },
  half: 5,
  ready,
});

test('bez znaków nie ma oczu', () => {
  assert.deepEqual(eyesFromMarks([], OPTIONS), []);
});

test('czy rysunek ma oczy: liczą się własne i gotowe, a nie inne części ani kreski bez roli', () => {
  const others = [{}, { role: 'head' }, { role: 'body' }];
  assert.equal(hasEyes([]), false);
  assert.equal(hasEyes(others), false);
  assert.equal(hasEyes([...others, { role: 'eye' }]), true);
  assert.equal(hasEyes([{ role: APP_CONFIG.eyeSpotRole }, ...others]), true);
});

test('kreska w oku jest jego źrenicą, a kreska podobnej wielkości obok — drugim okiem', () => {
  const [left, right, ...others] = eyesFromMarks([mark(3, 100, 100, 30), mark(5, 100, 105), mark(6, 160, 100, 25)], OPTIONS);
  assert.deepEqual(others, []);
  assert.deepEqual(left, { index: 3, strokeIndex: 3, x: 100, y: 100, radius: 35, pupils: [5], inner: 25, pupilRadius: 5 });
  assert.deepEqual(right, { index: 6, strokeIndex: 6, x: 160, y: 100, radius: 30, pupils: [], inner: 20, pupilRadius: 0 });
});

test('kółko w kółku z kropką to jedno oko: obie mniejsze kreski są jego źrenicami, licząc wnętrze wzdłuż krótszego boku', () => {
  const eyes = eyesFromMarks([mark(0, 50, 50), mark(1, 50, 50, 15), mark(2, 50, 50, 60, 40)], OPTIONS);
  assert.deepEqual(eyes, [{ index: 2, strokeIndex: 2, x: 50, y: 50, radius: 65, pupils: [0, 1], inner: 35, pupilRadius: 20 }]);
});

test('kreska prawie tak duża jak oko nie jest źrenicą, choć leży w środku', () => {
  assert.equal(eyesFromMarks([mark(0, 50, 50, 30), mark(1, 52, 50, 25)], OPTIONS).length, 2);
});

test('gotowe oko: stuknięcie ma najmniejszą wielkość, kółko swoją, a kreski rysunku nie wskazuje żadne', () => {
  const eyes = eyesFromMarks([mark(4, 10, 20, 0, 0, true), mark(7, 80, 20, 40, 30, true)], OPTIONS);
  assert.deepEqual(eyes.map(({ index, strokeIndex, radius, inner }) => [index, strokeIndex, radius, inner]), [
    [4, -1, READY_RADIUS, 0],
    [7, -1, 45, 0],
  ]);
});

test('gotowe oko nie jest źrenicą ani nie ma źrenic: stoi obok narysowanego nawet wtedy, gdy leży w nim', () => {
  const eyes = eyesFromMarks([mark(0, 50, 50, 60), mark(1, 50, 50, 0, 0, true), mark(2, 200, 50, 60, 60, true), mark(3, 200, 50)], OPTIONS);
  assert.deepEqual(eyes.map(({ index, pupils }) => [index, pupils]), [[0, []], [1, []], [2, []], [3, []]]);
});

test('oko na kartce to dokładnie to oko, które powstanie: po stuknięciu, z kółka i z przeciągnięcia', () => {
  for (const [points, expected] of [
    [[300, 200], { x: 300, y: 200, radius: READY_RADIUS }],
    [[300, 200, 304, 203], { x: 302, y: 201.5, radius: READY_RADIUS }], // drgnięcie palca przy stuknięciu
    [[300, 200, 330, 200], { x: 315, y: 200, radius: 20 }], // małe kółko powiększa oko od razu (E20-08)
    [[300, 200, 350, 200], { x: 325, y: 200, radius: 30 }], // tyle miało do E20-08 najmniejsze oko
    [[100, 100, 200, 60, 300, 100, 200, 160], { x: 200, y: 110, radius: 105 }],
    [[0, 0, 0, 200], { x: 0, y: 100, radius: 105 }],
  ]) {
    const stroke = { points, lineWidth: 10, role: 'eye-spot' };
    assert.deepEqual(readyEyeOf(stroke), expected);
    const [{ x, y, radius }] = eyesFromMarks([{ index: 0, box: pathBox(points), half: 5, ready: true }], OPTIONS);
    assert.deepEqual({ x, y, radius }, expected, 'silnik widzi to samo');
  }
});

test('rosnące kółko tylko powiększa oko: nigdy nie jest mniejsze niż po stuknięciu', () => {
  let last = 0;
  for (let steps = 1; steps <= 40; steps += 1) {
    const points = Array.from({ length: steps }, (_, i) => [500 + 90 * Math.cos(i / 6), 500 + 90 * Math.sin(i / 6)]).flat();
    const { radius } = readyEyeOf({ points, lineWidth: 9.5 });
    assert.ok(radius >= last && radius >= READY_RADIUS, `po ${steps} punktach: ${radius}`);
    last = radius;
  }
  assert.ok(last > 90);
});
