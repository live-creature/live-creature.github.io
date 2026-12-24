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
import { drawingOf, FIGHTER_DRAWINGS, line, oval } from '../../src/fight/fighter-drawings.js';
import { measureOverlap } from './overlap-measure.js';

const FIGHTERS = Object.fromEntries(
  Object.entries(FIGHTER_DRAWINGS)
    .map(([name, drawing]) => [name, parseFighter(drawing).fighter])
    .filter(([, fighter]) => fighter !== null),
);
const { stickman, squat } = FIGHTERS;
const STEP_MS = CREATURE_CONFIG.physics.stepMs;
const SIZE = FIGHT_CONFIG.arena.fighterSize;

test('zawodnicy stają na swoich miejscach, w pozie z rysunku, zwróceni do siebie, a reset ich tam przywraca', () => {
  const world = createFightWorld([stickman, squat]);
  const { starts } = world.arena;
  const atStart = () =>
    world.fighters.forEach(({ fighter, body }, i) => {
      assert.ok(Math.abs(body.centerX() - starts[i].x) < 1e-6, `środek masy zawodnika ${i}: ${body.centerX()}`);
      const drawn = fighter.chains.flatMap(({ nodes }) => [...nodes]);
      // Oba rysunki patrzą w prawo, więc drugi zawodnik stoi odbity.
      const side = i === 0 ? 1 : -1;
      assert.equal(body.facing(), side);
      body.positions.forEach((value, k) => assert.ok(Math.abs(value - (k % 2 === 0 ? starts[i].x + side * drawn[k] : drawn[k])) < 1e-9));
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

test('wspólna pętla faz (E14-02): dwóch zawodników, którzy się nie dotykają, idzie co do bitu tak, jak każdy osobno', () => {
  const pairs = [[stickman, squat], [FIGHTERS.dragon, FIGHTERS.longArms]];
  for (const [first, second] of pairs) {
    const together = createFightWorld([first, second]);
    // Osobne światy: drugi zawodnik też na drugim miejscu startu, zwrócony do środka, obok niego nikt.
    const alone = [createFightWorld([first]), createFightWorld([second])];
    alone[1].fighters[0].body.place(together.arena.starts[1].x, together.arena.starts[1].y);
    alone.forEach(({ fighters: [{ fighter, body }] }, i) => fighter.facing === (i === 0 ? 1 : -1) || body.turn());
    const random = seeded(31);
    for (let frame = 0; frame < 900; frame += 1) {
      const elapsed = 4 + 20 * random();
      together.update(elapsed);
      alone.forEach((world) => world.update(elapsed));
      const who = frame % 2;
      const { body } = together.fighters[who];
      // Zamiary i pchnięcia w miejscu, w którym zawodnik jest — te same w obu światach. Z dala od krawędzi wspólnej
      // połowy areny, więc zawodnicy się nie spotykają.
      if (frame % 45 === 10) {
        const intent = { type: 'tap', x: body.centerX() + (who === 0 ? 40 : -40), y: body.centerY() + 150, power: random() };
        assert.equal(together.act(who, intent), alone[who].act(0, intent));
      }
      if (frame % 120 === 60) [together.fighters[who].body, alone[who].fighters[0].body].forEach((one) => one.stun(0.4));
      for (const i of [0, 1]) {
        assert.deepEqual(together.fighters[i].body.positions, alone[i].fighters[0].body.positions, `zawodnik ${i}, klatka ${frame}`);
        assert.equal(together.fighters[i].controls.energy(), alone[i].fighters[0].controls.energy());
      }
    }
    assert.ok(Math.abs(together.time() - alone[0].time()) < 1e-9);
  }
});

test('zderzenie na arenie (E14-02): szarże naprzeciw siebie zatrzymują się na sobie, nikt nie przechodzi przez drugiego', () => {
  for (const [first, second] of [[stickman, squat], [FIGHTERS.dragon, stickman]]) {
    const world = createFightWorld([first, second]);
    const [a, b] = world.fighters.map(({ body }) => body);
    const overlap = measureOverlap(first, second, a, b);
    for (const [who, sign] of [[0, 1], [1, -1]]) {
      const { body } = world.fighters[who];
      assert.equal(world.act(who, { type: 'dash', x: body.centerX() - sign * 500, y: body.centerY() }), true);
    }
    let closest = Infinity;
    for (let i = 0; i < 250; i += 1) {
      world.update(STEP_MS);
      assert.equal(overlap.crossings(), 0);
      assert.ok(overlap.depth() < 0.01, `nałożenie ${overlap.depth()}`);
      closest = Math.min(closest, b.centerX() - a.centerX());
    }
    assert.ok(closest > 0 && closest < SIZE, `najbliżej ${closest}: spotkali się, ale się nie minęli`);
  }
});

test('długie ręce skrzyżowane na miejscach startu: zawodnicy rozsuwają się i stoją spokojnie', () => {
  // Zamazana, ciężka głowa z tułowiem przy brzegu kartki i długa ręka w stronę przeciwnika: od środka masy do dłoni jest
  // dalej niż do środka areny.
  // Obaj narysowani tak samo: drugi stoi na starcie odbity, więc jego ręka też sięga do środka.
  const heavy = () => {
    const x = (value) => 60 + value;
    const smear = (role, y, high) => Array.from({ length: 9 }, (_, i) => [role, oval(x(0), y, 60 - 3 * i, high - 3 * i)]);
    return parseFighter(
      drawingOf(...smear('head', 300, 60), ...smear('spine', 420, 60), ['arm', line(x(0), 420, x(760), 440)], ['leg', line(x(-10), 470, x(-20), 560)], ['leg', line(x(10), 470, x(20), 560)]),
    ).fighter;
  };
  const [left, right] = [heavy(), heavy()];
  // Miejsca startu bliżej siebie niż w grze, żeby ręce na pewno sięgały za środek.
  const { arena } = FIGHT_CONFIG;
  const world = createFightWorld([left, right], { ...FIGHT_CONFIG, arena: { ...arena, startOffset: 0.75 * arena.fighterSize } });
  const [a, b] = world.fighters.map(({ body }) => body);
  const overlap = measureOverlap(left, right, a, b);
  assert.ok(overlap.crossings() > 0, 'rysunki mają się krzyżować na starcie');
  let fastest = 0;
  const measures = [measureBody(left, a), measureBody(right, b)];
  for (let i = 0; i < 400; i += 1) {
    world.update(STEP_MS);
    fastest = Math.max(fastest, ...measures.map((measure) => measure.fastest()));
  }
  assert.equal(overlap.crossings(), 0);
  assert.ok(fastest < 1, `rozsuwanie bez wystrzału: ${fastest} wielkości/s`);
  assert.ok(measures.every((measure) => measure.fastest() < 0.05), 'na koniec stoją');
});

/**
 * Dwaj zawodnicy tuż obok siebie, w świecie, w którym każdy cios jest ostatni, a po ciosie walka nie staje. Atakuje pierwszy,
 * a przy areBoth — obaj naraz.
 */
function deadlyDuel(pair = [stickman, squat], areBoth = false) {
  const { hits } = FIGHT_CONFIG;
  const config = { ...FIGHT_CONFIG, hits: { ...hits, damagePerSpeed: 5, maxDamage: 1, pause: { perDamage: 0, maxS: 0 }, parry: { ...hits.parry, pauseS: 0 } } };
  const world = createFightWorld(pair, config);
  const [a, b] = world.fighters;
  a.body.place(-0.45 * SIZE, 0);
  b.body.place(0.45 * SIZE, 0);
  const events = [];
  world.subscribe((event) => events.push(event));
  for (let i = 0; i < 60; i += 1) world.update(STEP_MS);
  // Obaj stukają, zamiast szarżować: po szarży nie starczyłoby energii na obronę.
  if (areBoth) world.fighters.forEach(({ body }, i) => assert.equal(world.act(i, { type: 'tap', x: body.centerX() + (i === 0 ? -0.3 : 0.3) * SIZE, y: body.centerY(), power: 0 }), true));
  else assert.equal(world.act(0, { type: 'dash', x: a.body.centerX() - SIZE, y: a.body.centerY() }), true);
  while (events.length === 0 && world.time() < 3) world.update(STEP_MS);
  assert.deepEqual(events.map(({ type, life }) => [type, life]), Array(areBoth ? 2 : 1).fill(['hit', 0]));
  /** Ile czasu walki mija na sekundę zegara gracza. */
  const pace = (seconds) => {
    const from = world.time();
    for (let i = 0; i < Math.round(seconds * 100); i += 1) world.update(10);
    return (world.time() - from) / seconds;
  };
  return { world, events, pace };
}

test('ostatni cios zwalnia walkę i odsuwa ogłoszenie nokautu, a kroki pozostają te same (E18-03)', () => {
  const { pace: slow, holdS, returnS } = FIGHT_CONFIG.finale.slow;
  const { world, events, pace } = deadlyDuel();
  const { time } = events[0];
  assert.ok(Math.abs(pace(holdS) - slow) < 0.03, 'zwolnienie');
  assert.equal(events.length, 1, 'nokaut jeszcze nieogłoszony');
  pace(returnS);
  assert.ok(Math.abs(pace(1) - 1) < 0.03, 'zwykłe tempo');
  const ko = events.find(({ type }) => type === 'ko');
  assert.ok(ko.victim === 1 && ko.since === time && ko.time - time < FIGHT_CONFIG.controls.guard.rewindS + 0.02, 'okno korekty liczy się w czasie walki');
  world.reset();
  assert.ok(Math.abs(pace(0.5) - 1) < 0.03);
});

test('spóźnione parowanie, które cofa ostatni cios, od razu przywraca zwykłe tempo (E18-03)', () => {
  const { world, events, pace } = deadlyDuel();
  pace(0.2);
  assert.equal(world.act(1, { type: 'guard', down: true, seenAt: events[0].time - 0.05 }), true);
  assert.ok(Math.abs(pace(0.5) - 1) < 0.03, 'zwykłe tempo');
  assert.deepEqual([events[1].type, events[1].late, world.fighters[1].life()], ['parry', true, 1]);
});

test('po dwóch ostatnich ciosach naraz spóźnione parowanie ratuje jednego, a walka dalej płynie wolniej (E18-03)', () => {
  const { world, events, pace } = deadlyDuel([stickman, stickman], true);
  assert.equal(events[0].time, events[1].time);
  pace(0.2);
  assert.equal(world.act(1, { type: 'guard', down: true, seenAt: events[0].time - 0.05 }), true);
  assert.deepEqual(world.fighters.map(({ life }) => life()), [0, 1]);
  assert.ok(Math.abs(pace(0.3) - FIGHT_CONFIG.finale.slow.pace) < 0.05, 'dalej zwolnienie');
});

test('chwila obrazu rośnie równo z klatkami, także w zwolnieniu, choć czas świata skacze o cały krok (E18-03)', () => {
  const { pace: slow, holdS } = FIGHT_CONFIG.finale.slow;
  const { world } = deadlyDuel();
  const frameMs = 1000 / 60;
  let shown = world.shownTime();
  let still = 0;
  for (let i = 1; i * frameMs < 1000 * holdS; i += 1) {
    const time = world.time();
    world.update(frameMs);
    if (world.time() === time) still += 1;
    assert.ok(Math.abs(world.shownTime() - shown - (slow * frameMs) / 1000) < 1e-9, `klatka ${i}: ${world.shownTime() - shown} s`);
    assert.ok(world.shownTime() <= world.time() && world.time() - world.shownTime() <= STEP_MS / 1000 + 1e-9);
    shown = world.shownTime();
  }
  assert.ok(still > 5, `klatek bez kroku świata: ${still}`);
});

test('zwycięzca tańczy aż do resetu, a kto wypadł, ten tylko spada (E18-03)', () => {
  const height = (celebrates, x) => {
    const world = createFightWorld([stickman]);
    const { body } = world.fighters[0];
    body.place(x, 0);
    for (let i = 0; i < 400 && !world.fighters[0].isOut(); i += 1) world.update(STEP_MS);
    if (celebrates) world.celebrate(0);
    const measure = () => {
      let highest = -Infinity;
      for (let i = 0; i < 250; i += 1) {
        world.update(STEP_MS);
        highest = Math.max(highest, -body.centerY() / SIZE);
      }
      return highest;
    };
    const during = measure();
    world.reset();
    return [during, measure()];
  };
  const [still, dancing] = [height(false, 0), height(true, 0)];
  assert.ok(dancing[0] > still[0] + 0.2, `taniec ${dancing[0]}, stanie ${still[0]}`);
  assert.ok(Math.abs(dancing[1] - still[1]) < 0.01, 'po resecie stoi');
  const outside = 3 * FIGHT_CONFIG.arena.platformHalfWidth;
  assert.deepEqual(height(true, outside), height(false, outside));
});
