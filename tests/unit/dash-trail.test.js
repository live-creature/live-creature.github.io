// Testy smugi za szarżującym (E20-07): widać ją tylko w szarży, za ciałem i po jego drodze, jest cienka i znika, a rysowanie
// dostaje same skończone liczby.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDashTrail } from '../../src/fight/dash-trail.js';
import { FIGHT_CONFIG } from '../../src/fight/fight-config.js';

const { fromS, lifeS, line, streaks } = FIGHT_CONFIG.scene.trail;
const { maxSpeed } = FIGHT_CONFIG.controls.dash;
const SIZE = 230;

/** Kreski smugi: każda to zamknięty kształt z punktów brzegu. */
function drawTrail(trail) {
  const shapes = [];
  let fills = 0;
  const put = (x, y) => {
    assert.ok(Number.isFinite(x) && Number.isFinite(y), `punkt ${x}, ${y}`);
    shapes.at(-1).push([x, y]);
  };
  trail.draw(
    {
      beginPath() {},
      fill: () => (fills += 1),
      moveTo(x, y) {
        shapes.push([]);
        put(x, y);
      },
      lineTo: put,
    },
    '#123456',
  );
  assert.ok(fills <= 1, 'jedno wypełnienie na zawodnika');
  return shapes;
}

/** Pole wielokąta: ile tuszu ma kreska. */
const area = (points) => Math.abs(points.reduce((sum, [x, y], i) => sum + x * points.at(i - 1)[1] - points.at(i - 1)[0] * y, 0)) / 2;

/** Lot w prawo z pełną prędkością przez podany czas, w klatkach co dt. */
function fly(trail, seconds, { dt = 1 / 60, from = 10, x = 0, isDashing = true } = {}) {
  let time = from;
  for (; time <= from + seconds + 1e-9; time += dt) trail.follow(x + (time - from) * maxSpeed * SIZE, -100, time, isDashing);
  return { time: time - dt, x: x + (time - dt - from) * maxSpeed * SIZE };
}

test('smuga ciągnie się za szarżującym: cienkie kreski po drodze, z przerwą za ciałem', () => {
  for (const dt of [1 / 30, 1 / 60, 1 / 144]) {
    const trail = createDashTrail(SIZE);
    const { x } = fly(trail, 0.5, { dt });
    const shapes = drawTrail(trail);
    assert.equal(shapes.length, streaks.length);
    const step = maxSpeed * SIZE * Math.max(dt, 1 / 60); // jedna klatka drogi: z taką dokładnością wiadomo, gdzie jest brzeg
    shapes.forEach((points, i) => {
      const { offset, long } = streaks[i];
      assert.ok(area(points) > 0.2 * line * SIZE * lifeS, `kreska ${i} przy ${dt.toFixed(4)} s ma tusz`);
      for (const [atX, atY] of points) {
        assert.ok(Math.abs(atY + 100 - offset * SIZE) <= line / 2 + 1e-9, 'biegnie obok drogi, nie grubsza niż line');
        // Punkty przy ciele i za końcem kreski są, ale bez szerokości.
        const age = (x - atX) / (maxSpeed * SIZE);
        if (age < fromS - 1e-9 || age > lifeS * long + 1e-9) assert.ok(Math.abs(atY + 100 - offset * SIZE) < 1e-6, 'tu kreski nie ma');
        assert.ok(age <= lifeS + step, 'nie dłuższa niż lifeS');
      }
    });
  }
});

test('bez szarży smugi nie ma, a po niej znika', () => {
  const calm = createDashTrail(SIZE);
  fly(calm, 0.5, { isDashing: false });
  assert.deepEqual(drawTrail(calm), []);

  const trail = createDashTrail(SIZE);
  const { time, x } = fly(trail, 0.4);
  const full = drawTrail(trail).reduce((sum, points) => sum + area(points), 0);
  trail.follow(x + 20, -100, time + lifeS / 2, false);
  const half = drawTrail(trail).reduce((sum, points) => sum + area(points), 0);
  assert.ok(half > 0 && half < full, 'schnie');
  trail.follow(x + 40, -100, time + lifeS + 0.05, false);
  assert.deepEqual(drawTrail(trail), []);
});

test('stojąca walka i przeskok obrazu: smuga czeka albo zaczyna się od nowa', () => {
  const trail = createDashTrail(SIZE);
  const { time, x } = fly(trail, 0.4);
  const before = drawTrail(trail);
  for (let i = 0; i < 20; i += 1) trail.follow(x, -100, time, true); // zatrzymanie po ciosie: czas świata stoi
  assert.deepEqual(drawTrail(trail), before);
  // Gość dogania hosta: zawodnik jest nagle gdzie indziej, a stare ślady są już za stare.
  trail.follow(-500, -100, time + 1, true);
  assert.deepEqual(drawTrail(trail), []);
  fly(trail, 0.3, { from: time + 1.01, x: -500 });
  assert.ok(drawTrail(trail).flat().every(([atX]) => atX >= -500 - line));
});
