// Testy kierunku szturchnięcia (E12-05, D-32): od palca przez środek stworka, w jego proporcjach, ze stroną najbliższego
// tuszu; chude i pochylone postacie, nogi daleko od osi, palec dokładnie w środku.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createAim } from '../../src/creature/physics/aim.js';
import { CREATURE_CONFIG } from '../../src/creature/creature-config.js';

const REACH = 48;

function segment(x0, y0, x1, y1, n = 13) {
  const points = [];
  for (let i = 0; i < n; i += 1) points.push(x0 + ((x1 - x0) * i) / (n - 1), y0 + ((y1 - y0) * i) / (n - 1));
  return { points, lineWidth: 8 };
}

function aimOf(strokes, x, y, reach = REACH) {
  const out = { x: NaN, y: NaN };
  createAim(strokes, CREATURE_CONFIG.play.aim)(x, y, reach, out);
  assert.ok(Math.abs(Math.hypot(out.x, out.y) - 1) < 1e-9, 'kierunek ma długość 1');
  return out;
}

/** Ludzik 130 × 370: tułów i dwie rozstawione nogi. */
const PERSON = [segment(500, 100, 500, 300), segment(500, 300, 435, 470), segment(500, 300, 565, 470)];
/** Czworonóg 400 × 250 na czterech nogach, oś w poziomie. */
const ANIMAL = [segment(300, 250, 700, 250), ...[320, 440, 560, 680].map((x) => segment(x, 250, x, 500))];

test('z boku w bok, od dołu w górę, z góry w dół', () => {
  for (const [strokes, centerY] of [[PERSON, 285], [ANIMAL, 375]]) {
    const xs = strokes.flatMap(({ points }) => points.filter((_, i) => i % 2 === 0));
    const left = Math.min(...xs);
    const right = Math.max(...xs);
    const fromLeft = aimOf(strokes, left - 20, centerY);
    assert.ok(fromLeft.x > 0.9, `z lewej: ${fromLeft.x}`);
    const fromRight = aimOf(strokes, right + 20, centerY);
    assert.ok(fromRight.x < -0.9, `z prawej: ${fromRight.x}`);
    const middle = (left + right) / 2;
    assert.ok(aimOf(strokes, middle, 520).y < -0.9, 'od dołu');
    assert.ok(aimOf(strokes, middle, 60).y > 0.9, 'z góry');
  }
});

test('noga daleko od osi: czworonóg stuknięty z lewej w nogę leci w prawo i trochę w górę, a nie w lewo', () => {
  const { x, y } = aimOf(ANIMAL, 310, 450);
  assert.ok(x > 0.6, `w prawo: ${x}`);
  assert.ok(y < 0, `w górę: ${y}`);
});

test('pod stopą na brzegu: głównie w górę, choć palec jest przy rogu ramki', () => {
  const { x, y } = aimOf(PERSON, 565, 485);
  assert.ok(y < -0.8, `w górę: ${y}`);
  assert.ok(x < 0, `i w stronę środka: ${x}`);
});

test('chuda, pochylona kreska: o stronie decyduje tusz, po którego stronie jest palec, a nie ramka', () => {
  const leaning = [segment(480, 100, 530, 700)];
  // Na wysokości 600 kreska ma x ≈ 522, więc palec w 512 jest po jej lewej, choć w prawej połowie ramki.
  assert.ok(aimOf(leaning, 512, 600).x > 0.2);
  assert.ok(aimOf(leaning, 532, 600).x < -0.2);
  // Pionowa kreska nie ma lewej połowy: 3 jednostki w bok na samym dole to dalej stuknięcie od dołu.
  assert.ok(aimOf([segment(500, 100, 500, 700)], 503, 690, 0).y < -0.95);
});

test('palec wewnątrz obrysu blisko jego lewej strony: w prawo, a nie ku najbliższej kresce', () => {
  const ring = [{ points: Array.from({ length: 98 }, (_, i) => 500 + 200 * (i % 2 === 0 ? Math.cos : Math.sin)((Math.PI * Math.floor(i / 2)) / 24)), lineWidth: 8 }];
  for (const inside of [8, 16, 24, 32, 47, 60]) {
    const { x } = aimOf(ring, 300 + inside, 500);
    assert.ok(x > 0.9, `${inside} j. od obrysu: ${x}`);
  }
});

test('bez zasięgu liczy się sama ramka, a palec w samym środku rzuca w górę', () => {
  const ring = [{ points: Array.from({ length: 98 }, (_, i) => 500 + 200 * (i % 2 === 0 ? Math.cos : Math.sin)((Math.PI * Math.floor(i / 2)) / 24)), lineWidth: 8 }];
  const middle = aimOf(ring, 500, 500, 0);
  assert.ok(Math.abs(middle.x) < 1e-6 && Math.abs(middle.y + 1) < 1e-6, `${middle.x}, ${middle.y}`);
  const side = aimOf(ring, 400, 500, 0);
  assert.ok(side.x > 0.999);
});

test('kropka i punkt na tuszu: kierunek jest skończony', () => {
  const dot = [{ points: [500, 500], lineWidth: 20 }];
  assert.ok(aimOf(dot, 490, 500).x > 0.9);
  aimOf(dot, 500, 500);
  aimOf(PERSON, 500, 200);
});
