// Testy świata walki (E12-02): stały krok niezależny od klatek, miejsca startu, nic nie przenika przez platformę przy
// największej prędkości, spadanie z krawędzi i wypadnięcie, wspólna symulacja dwóch zawodników.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CREATURE_CONFIG } from '../../src/creature/creature-config.js';
import { FIGHT_CONFIG } from '../../src/fight/fight-config.js';
import { createFightWorld } from '../../src/fight/fight-world.js';
import { parseFighter } from '../../src/fight/fighter-parser.js';
import { createFighterSkin } from '../../src/fight/fighter-skin.js';
import { measureBody, seeded } from './body-measure.js';
import { FIGHTER_DRAWINGS } from './fighter-drawings.js';

const FIGHTERS = Object.fromEntries(
  Object.entries(FIGHTER_DRAWINGS)
    .map(([name, drawing]) => [name, parseFighter(drawing).fighter])
    .filter(([, fighter]) => fighter !== null),
);
const { stickman, squat } = FIGHTERS;
const STEP_MS = CREATURE_CONFIG.physics.stepMs;
const SIZE = FIGHT_CONFIG.arena.fighterSize;

test('zawodnicy stają na swoich miejscach, w pozie z rysunku, a reset ich tam przywraca', () => {
  const world = createFightWorld([stickman, squat]);
  const { starts } = world.arena;
  const atStart = () =>
    world.fighters.forEach(({ fighter, body }, i) => {
      assert.ok(Math.abs(body.centerX() - starts[i].x) < 1e-6, `środek masy zawodnika ${i}: ${body.centerX()}`);
      const drawn = fighter.chains.flatMap(({ nodes }) => [...nodes]);
      body.positions.forEach((value, k) => assert.ok(Math.abs(value - drawn[k] - (k % 2 === 0 ? starts[i].x : 0)) < 1e-9));
    });
  atStart();
  world.fighters[0].body.poke(starts[0].x, -200, { reach: 200, strength: 3 });
  for (let i = 0; i < 100; i += 1) world.update(16);
  world.reset();
  atStart();
  assert.ok(world.fighters.every(({ body }) => body.velocities.every((value) => value === 0)));
});

test('stały krok: podział czasu na klatki nie zmienia wyniku, a długa przerwa nie nadrabia minut', () => {
  const states = [[STEP_MS * 5, 30], [STEP_MS / 2, 300], [STEP_MS, 150]].map(([elapsed, frames]) => {
    const world = createFightWorld([stickman]);
    world.fighters[0].body.poke(world.arena.starts[0].x, -150, { reach: 200 });
    let steps = 0;
    for (let i = 0; i < frames; i += 1) steps += world.update(elapsed);
    assert.equal(steps, 150);
    assert.ok(Math.abs(world.time() - (150 * STEP_MS) / 1000) < 1e-9);
    return [...world.fighters[0].body.positions];
  });
  assert.deepEqual(states[0], states[1]);
  assert.deepEqual(states[0], states[2]);
  const world = createFightWorld([stickman]);
  assert.equal(world.update(60_000), Math.floor(FIGHT_CONFIG.world.maxFrameMs / STEP_MS));
  for (const wrong of [NaN, -5, undefined]) assert.equal(world.update(wrong), 0);
});

test('poza między krokami: ruch na ekranie jest równy, choć klatka nie trafia w krok', () => {
  const world = createFightWorld([stickman]);
  const { body } = world.fighters[0];
  body.place(0, -3 * SIZE);
  const skin = createFighterSkin(stickman);
  const heights = [];
  for (let i = 0; i < 40; i += 1) {
    world.update(STEP_MS * 0.6);
    world.show(0, skin);
    heights.push(skin.chains[0].nodes[1]);
  }
  // W swobodnym spadaniu kolejne klatki dają coraz dłuższą drogę; bez wygładzania co druga klatka stałaby w miejscu.
  for (let i = 4; i < heights.length; i += 1) {
    const [before, now] = [heights[i - 1] - heights[i - 2], heights[i] - heights[i - 1]];
    assert.ok(now > 0.5 * before && now > 0, `klatka ${i}: droga ${now} po ${before}`);
  }
});

test('nic nie przenika przez platformę: rzuty z największą prędkością w górę, w krawędź i w ścianę', () => {
  const random = seeded(11);
  const speed = CREATURE_CONFIG.body.maxSpeed * SIZE;
  for (const [name, fighter] of Object.entries(FIGHTERS)) {
    const world = createFightWorld([fighter]);
    const { body } = world.fighters[0];
    const { platform } = world.arena;
    const { boneDepth } = measureBody(fighter, body);
    for (let trial = 0; trial < 24; trial += 1) {
      const side = trial % 2 === 0 ? 1 : -1;
      const wall = trial % 3 === 2; // co trzeci rzut z boku, w ścianę; pozostałe z góry: w środek i w krawędź
      const target = trial % 3 === 0 ? random() * platform.maxX : platform.maxX + (random() - 0.5) * 0.5 * SIZE;
      const way = wall ? Math.PI + (random() - 0.5) * 0.4 : Math.PI / 2 + (random() - 0.5);
      const [dirX, dirY] = [side * Math.cos(way), Math.sin(way)];
      world.reset();
      body.place(side * target - dirX * 2 * SIZE, (wall ? 1.2 * SIZE : 0) - dirY * 2 * SIZE);
      if (boneDepth(platform) > 0) continue; // ukośny start trafił w blok
      body.velocities.forEach((_, i) => (body.velocities[i] = speed * (i % 2 === 0 ? dirX : dirY)));
      for (let step = 0; step < 150; step += 1) {
        world.update(STEP_MS);
        const depth = boneDepth(platform);
        assert.ok(depth < 0.002, `${name}, rzut ${trial}, krok ${step}: ${depth} wielkości postaci w platformie`);
      }
    }
  }
});

test('zawodnik postawiony za krawędzią spada obok platformy i wypada na stałe, a drugi gra dalej', () => {
  const world = createFightWorld([stickman, squat]);
  const [falling, standing] = world.fighters;
  falling.body.place(world.arena.platform.maxX + 0.6 * SIZE, 0);
  assert.equal(falling.isOut(), false);
  for (let i = 0; i < 200; i += 1) world.update(STEP_MS);
  assert.equal(falling.isOut(), true);
  assert.equal(standing.isOut(), false, 'drugi zawodnik zostaje w grze');
  const depth = falling.body.centerY();
  world.update(50);
  assert.ok(falling.body.centerY() > depth, 'spada dalej: na wysokim ekranie widać miejsce pod kadrem');
  falling.body.place(0, 0);
  world.update(50);
  assert.equal(falling.isOut(), true, 'wypadnięcia nie cofa powrót nad platformę');
  world.reset();
  assert.equal(falling.isOut(), false);
});

test('oparcie o ścianę to nie stanie: pchany na nią zawodnik zjeżdża w dół i nie liczy się jako stojący', () => {
  const world = createFightWorld([squat]);
  const { body } = world.fighters[0];
  const { platform } = world.arena;
  // Cały pod górą platformy, lewym brzegiem tuż przy prawej ścianie.
  const left = Math.min(...squat.chains.flatMap(({ nodes, radii }) => radii.map((radius, i) => nodes[2 * i] - radius)));
  body.place(platform.maxX - left + 1, 1.05 * SIZE);
  const push = 0.1 * SIZE; // słabiej, niż niosą nogi: ściana zatrzymuje całe ciało
  const from = body.centerX();
  for (let i = 0; i < 40; i += 1) {
    for (let k = 0; k < body.velocities.length; k += 2) body.velocities[k] = -push;
    world.update(STEP_MS);
    assert.equal(body.grounded(), false, `krok ${i}`);
  }
  const free = 40 * push * (STEP_MS / 1000);
  assert.ok(from - body.centerX() < 0.5 * free, `ściana trzyma: przesunięcie ${from - body.centerX()} zamiast ${free}`);
});

test('przewieszony przez krawędź zsuwa się z niej albo zostaje w spokoju, ale nie drga', () => {
  for (const [name, fighter] of Object.entries(FIGHTERS)) {
    for (const over of [-0.2, 0, 0.2]) {
      const world = createFightWorld([fighter]);
      const { body, isOut } = world.fighters[0];
      body.place(world.arena.platform.maxX + over * SIZE, -0.5 * SIZE);
      for (let i = 0; i < 1500; i += 1) world.update(STEP_MS);
      if (isOut()) continue;
      let fastest = 0;
      for (let i = 0; i < 250; i += 1) {
        world.update(STEP_MS);
        for (let k = 0; k < body.velocities.length; k += 2) fastest = Math.max(fastest, Math.hypot(body.velocities[k], body.velocities[k + 1]) / SIZE);
      }
      assert.ok(isOut() || fastest < 0.05, `${name}, ${over}: ${fastest} wielkości/s`);
    }
  }
});

test('od jednego do dwóch zawodników', () => {
  assert.throws(() => createFightWorld([]), TypeError);
  assert.throws(() => createFightWorld([stickman, squat, stickman]), TypeError);
});
