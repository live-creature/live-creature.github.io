// Testy plam tuszu (E18-03): ile kropel daje cios, dokąd lecą, co zostaje na platformie i że rysowanie dostaje tylko
// skończone liczby.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createArena } from '../../src/fight/arena.js';
import { FIGHT_CONFIG } from '../../src/fight/fight-config.js';
import { createInkSplash } from '../../src/fight/ink-splash.js';
import { seeded } from './body-measure.js';

const { capacity, stainS, radius } = FIGHT_CONFIG.scene.splash;
const ARENA = createArena();
const COLORS = ['#111111', '#222222'];
const blow = (changes) => ({ x: 0, y: -100, victim: 1, damage: 0.12, life: 0.5, ...changes });

/** Tusz i kontekst, który zapisuje narysowane elipsy. */
function setup(seed = 1) {
  const splash = createInkSplash(ARENA, { random: seeded(seed) });
  let time = 10;
  splash.step(time);
  const draw = (layer) => {
    const ellipses = [];
    let color = null;
    const ctx = {
      beginPath() {},
      fill() {},
      moveTo: (x, y) => assert.ok(Number.isFinite(x + y)),
      ellipse(...values) {
        assert.ok(values.every(Number.isFinite), `elipsa ${values}`);
        const [x, y, radiusX, radiusY] = values;
        assert.ok(radiusX > 0 && radiusY > 0);
        ellipses.push({ x, y, radiusX, radiusY, color });
      },
      set fillStyle(value) {
        color = value;
      },
    };
    splash[layer](ctx, COLORS);
    return ellipses;
  };
  const run = (seconds, dt = 1 / 60) => {
    for (let left = seconds; left > 1e-9; left -= dt) splash.step((time += Math.min(left, dt)));
  };
  return { splash, draw, run, jump: (seconds) => splash.step((time += seconds)) };
}

test('mocniejszy cios wybija więcej kropel, z szarży trochę więcej, a ostatni jeszcze więcej; ponad limit ustępują najstarsze', () => {
  const dropsOf = (changes) => {
    const { splash } = setup();
    splash.burst(blow(changes), 1);
    return splash.count().drops;
  };
  const [light, heavy, last] = [dropsOf({ damage: 0.05 }), dropsOf({ damage: 0.25 }), dropsOf({ damage: 0.25, life: 0 })];
  assert.ok(light > 0 && light < heavy && heavy < last && last <= capacity, `${light}, ${heavy}, ${last}`);
  const dash = dropsOf({ damage: 0.25, dash: true });
  assert.ok(dash > heavy && dash < 1.5 * heavy, `szarża: ${dash} zamiast ${heavy}`);
  const { splash, draw } = setup();
  for (let i = 0; i < 20; i += 1) splash.burst(blow({ damage: 0.4, victim: i % 2 }), 1);
  assert.deepEqual(splash.count(), { drops: capacity, stains: 0 });
  assert.equal(draw('drawDrops').length, capacity);
});

test('tusz ma kolor trafionego i leci od atakującego', () => {
  for (const [side, victim] of [[1, 1], [-1, 0]]) {
    const { splash, draw, run } = setup(3);
    for (let i = 0; i < 4; i += 1) splash.burst(blow({ victim, damage: 0.2 }), side);
    run(0.15);
    const drops = draw('drawDrops');
    assert.ok(drops.length > 20 && drops.every(({ color }) => color === COLORS[victim]));
    const away = drops.filter(({ x }) => side * x > 0).length / drops.length;
    assert.ok(away > 0.75, `w stronę ciosu leci ${away}`);
    assert.ok(drops.every(({ radiusX, radiusY }) => radiusX >= radiusY && radiusX <= 2 * radius[1]));
  }
});

test('krople spadają na platformę, zostają plamami, wysychają i znikają, a te obok platformy spadają', () => {
  const { splash, draw, run } = setup(5);
  splash.burst(blow({ damage: 0.4 }), 1);
  const all = splash.count().drops;
  run(2);
  const { drops, stains } = splash.count();
  assert.ok(drops === 0 && stains > 0.6 * all, `plam ${stains} z ${all}`);
  const wet = draw('drawStains');
  assert.ok(wet.every(({ x, y }) => y === ARENA.platform.y && x >= ARENA.platform.minX && x <= ARENA.platform.maxX));
  assert.equal(draw('drawDrops').length, 0);
  run(stainS - 1);
  const dry = draw('drawStains');
  assert.ok(dry.length > 0 && Math.max(...dry.map(({ radiusX }) => radiusX)) < Math.max(...wet.map(({ radiusX }) => radiusX)), 'schnie');
  run(stainS);
  assert.deepEqual(splash.count(), { drops: 0, stains: 0 });
  assert.equal(draw('drawStains').length, 0);

  const edge = setup(5);
  edge.splash.burst(blow({ x: ARENA.platform.maxX + 50 }), 1);
  edge.run(3);
  assert.deepEqual(edge.splash.count(), { drops: 0, stains: 0 }, 'obok platformy nie ma na czym zostać');
});

test('tusz stoi razem z walką, a po przerwie w obrazie nie przeskakuje przez platformę', () => {
  const { splash, draw, jump, run } = setup(7);
  splash.burst(blow({ damage: 0.3 }), 1);
  run(0.1);
  const before = draw('drawDrops');
  for (const seconds of [0, 0, 5]) jump(seconds);
  assert.deepEqual(draw('drawDrops'), before);
  jump(1 / 60);
  assert.notDeepEqual(draw('drawDrops'), before);
});
