// Testy toru szarży (E20-07): łuk zgadza się z prawdziwym lotem i miejscem, w którym zawodnik staje, za krawędzią nie ma
// kółka, a rysowanie pokazuje, ile szarży jest już gotowe.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createArena } from '../../src/fight/arena.js';
import { dashVelocity } from '../../src/fight/controls.js';
import { createDashPath } from '../../src/fight/dash-path.js';
import { FIGHT_CONFIG } from '../../src/fight/fight-config.js';
import { createFightWorld } from '../../src/fight/fight-world.js';
import { FIGHTER_DRAWINGS } from '../../src/fight/fighter-drawings.js';
import { parseFighter } from '../../src/fight/fighter-parser.js';
import { rosterFighter } from '../../src/fight/roster.js';

const { aim } = FIGHT_CONFIG.scene;
const arenas = FIGHT_CONFIG.arena.list.map(({ name }) => createArena(name));
const { minPull, maxPull } = FIGHT_CONFIG.controls.dash;
const drawn = (name) => parseFighter(FIGHTER_DRAWINGS[name]).fighter;
const STEP_MS = 8;

/** Co narysował łuk: kropki pełne i blade, w kolejności, i kółko. */
function drawPath(path, ready = 1) {
  const dots = [];
  let ring = null;
  const ctx = {
    beginPath() {},
    fill() {},
    stroke() {},
    moveTo: (x, y) => assert.ok(Number.isFinite(x + y)),
    arc: (x, y, radius) => dots.push({ x, y, radius, isFull: ctx.globalAlpha === aim.alpha }),
    ellipse: (x, y, radiusX, radiusY) => (ring = { x, y, radiusX, radiusY, isFull: ctx.globalAlpha === aim.alpha }),
  };
  path.draw(ctx, '#123456', ready);
  return { dots, ring };
}

/** Zawodnik stojący w (x) wielkości od środka platformy i naciąg na jego szarżę: angle — stopnie nad poziomem, w stronę side. */
function setup(fighter, x, angle, power, side = 1, arena = arenas[0]) {
  const world = createFightWorld([fighter], FIGHT_CONFIG, arena.name);
  const [entry] = world.fighters;
  const { body } = entry;
  const { size } = fighter;
  body.place(x * size, 0);
  for (let i = 0; i < 40; i += 1) world.update(STEP_MS);
  const [fromX, fromY] = [body.centerX(), body.centerY()];
  const pull = (minPull * 1.02 + (maxPull - minPull * 1.02) * power) * size;
  const turn = (angle * Math.PI) / 180;
  const [pullX, pullY] = [-side * Math.cos(turn) * pull, Math.sin(turn) * pull];
  const shot = { x: 0, y: 0, power: 0, cost: 0 };
  assert.ok(dashVelocity(pullX, pullY, body.grounded(), size, shot));
  const path = createDashPath(fighter, world.arena);
  path.trace(fromX, fromY, shot.x, shot.y);
  const fire = () => assert.ok(world.act(0, { type: 'dash', x: fromX + pullX, y: fromY + pullY }), 'szarża ruszyła');
  return { world, entry, body, size, path, fire };
}

test('łuk to prawdziwy lot, a kółko to miejsce, w którym zawodnik staje: różne postacie, kąty i siły', () => {
  const misses = [];
  for (const fighter of [drawn('stickman'), drawn('roundBody'), drawn('longArms'), rosterFighter('panda'), rosterFighter('hydra')]) {
    for (const [angle, power, side] of [[0, 0, 1], [0, 1, 1], [35, 1, -1], [50, 0.5, 1], [75, 1, -1]]) {
      const { world, body, size, path, fire } = setup(fighter, -side * 1.3, angle, power, side);
      const label = `${fighter.name ?? 'z rysunku'} ${angle}° ${power}`;
      const { dots, ring } = drawPath(path);
      const route = [];
      fire();
      for (let i = 0; i < 300; i += 1) {
        world.update(STEP_MS);
        route.push([body.centerX(), body.centerY()]);
      }
      // Lot zgadza się co do setnej wielkości, a w poślizgu ciało się jeszcze kołysze.
      const landed = Math.max(...dots.map(({ y }) => y)) - 0.03 * size;
      for (const { x, y } of dots) {
        const away = Math.min(...route.map(([atX, atY]) => Math.hypot(atX - x, atY - y))) / size;
        assert.ok(away < (y < landed ? 0.02 : 0.12), `${label}: kropka ${away.toFixed(3)} od drogi`);
      }
      assert.ok(ring !== null && ring.x === path.standsAt(), `${label}: kółko`);
      misses.push(Math.abs(body.centerX() - ring.x) / size);
      assert.ok(misses.at(-1) < 0.13, `${label}: stanął ${misses.at(-1).toFixed(3)} od kółka`);
    }
  }
  const average = misses.reduce((sum, value) => sum + value, 0) / misses.length;
  assert.ok(average < 0.05, `średnio ${average.toFixed(3)} od kółka — po zmianie tarcia zmierz poślizg na nowo`);
});

test('na każdej arenie za krawędzią kółka nie ma, a zawodnik naprawdę spada; tuż przed nią jest i zawodnik stoi', () => {
  for (const [arena, fighter] of arenas.flatMap((one) => [[one, drawn('stickman')], [one, rosterFighter('dragon')]])) {
    const { size } = fighter;
    let [falls, stays] = [0, 0];
    for (const gap of [0.8, 1.6, 3.1]) {
      const { world, entry, body, path, fire } = setup(fighter, arena.platform.maxX / size - gap, 0, 1, 1, arena);
      const { dots, ring } = drawPath(path);
      fire();
      for (let i = 0; i < 300; i += 1) world.update(STEP_MS);
      const isFallen = entry.isOut() || body.centerY() > size;
      assert.equal(ring === null, isFallen, `${gap} wielkości od krawędzi`);
      assert.equal(Number.isNaN(path.standsAt()), isFallen);
      if (isFallen) falls += 1;
      else stays += 1;
      // Kropki spadającego dochodzą do dołu kadru, a stojącego zostają nad platformą.
      const lowest = Math.max(...dots.map(({ y }) => y));
      const bottom = arena.view.y + arena.view.height;
      assert.ok(isFallen ? lowest > bottom - 2 * aim.gap * size : lowest < 0, `najniższa kropka ${lowest.toFixed(0)}`);
    }
    assert.ok(falls > 0 && stays > 0);
  }
});

test('zza krawędzi: łuk, który wraca nad platformę, ma kółko, a skierowany w przepaść — nie', () => {
  const fighter = drawn('stickman');
  const { size } = fighter;
  for (const arena of arenas) {
    const path = createDashPath(fighter, arena);
    const from = [arena.platform.maxX + 0.5 * size, 0.2 * size]; // środek ciała już pod górą platformy
    path.trace(...from, -2.4 * size, -3 * size);
    assert.ok(path.standsAt() < arena.platform.maxX, `wraca: ${path.standsAt()}`);
    for (const speed of [[2, -3], [-3, 0], [0, -1]]) {
      path.trace(...from, speed[0] * size, speed[1] * size);
      assert.ok(Number.isNaN(path.standsAt()), `spada z prędkością ${speed}`);
    }
  }
});

test('leżący ląduje tak nisko, jak leżał, a nie od razu po oderwaniu', () => {
  const fighter = drawn('stickman');
  const { size } = fighter;
  const path = createDashPath(fighter, arenas[0]);
  path.trace(0, -0.12 * size, 2.8 * size, -0.8 * size);
  const flight = ((2 * 0.8) / FIGHT_CONFIG.motion.body.gravity) * 2.8 * size;
  assert.ok(path.standsAt() > flight, `stanął na ${path.standsAt()}, a leciał ${flight}`);
  assert.ok(Math.max(...drawPath(path).dots.map(({ y }) => y)) <= -0.12 * size + 1);
});

test('kropki zaczynają się za ciałem i maleją, a pełne jest tyle łuku, ile szarży już gotowe', () => {
  const { path, body, size } = setup(drawn('stickman'), -1.5, 35, 1);
  const { dots, ring } = drawPath(path);
  assert.ok(dots.length >= 8 && dots.length <= aim.capacity);
  assert.ok(Math.hypot(dots[0].x - body.centerX(), dots[0].y - body.centerY()) > 0.95 * aim.from * size);
  assert.ok(dots.every(({ radius }, i) => radius > 0 && radius <= aim.dot && (i === 0 || radius < dots[i - 1].radius)));
  assert.ok(ring.isFull && dots.every(({ isFull }) => isFull), 'gotowa: cały łuk');
  for (const [ready, count] of [[-0.2, 0], [0, 0], [0.5, Math.floor(dots.length / 2)], [0.999, dots.length - 1]]) {
    const waiting = drawPath(path, ready);
    assert.deepEqual(waiting.dots.map(({ isFull }) => isFull), dots.map((_, i) => i < count), `gotowe w ${ready}`);
    assert.equal(waiting.ring.isFull, false, 'kółko pełne dopiero na końcu');
  }
  // Krótszy tor nie zostawia kropek po dłuższym.
  path.trace(0, body.centerY(), 0, -0.5 * size);
  assert.ok(drawPath(path).dots.length < 3);
  assert.ok(Math.abs(path.standsAt()) < 1e-6, 'w górę i z powrotem w to samo miejsce');
});
