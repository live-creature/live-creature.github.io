// Testy zwrotu zawodnika (E16-06): odbicie ciała nie zmienia ruchu, każdy patrzy na przeciwnika, nic nie migocze.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createFacing, drawnFacing } from '../../src/fight/facing.js';
import { FIGHT_CONFIG } from '../../src/fight/fight-config.js';
import { createFightWorld } from '../../src/fight/fight-world.js';
import { createFighterBody } from '../../src/fight/fighter-body.js';
import { parseFighter } from '../../src/fight/fighter-parser.js';
import { createFighterSkin } from '../../src/fight/fighter-skin.js';
import { measureBody } from './body-measure.js';
import { drawingOf, FIGHTER_DRAWINGS, line, oval } from '../../src/fight/fighter-drawings.js';

const { turn: TURN } = FIGHT_CONFIG;
const SIZE = FIGHT_CONFIG.arena.fighterSize;
const { stickman, squat, dragon } = Object.fromEntries(['stickman', 'squat', 'dragon'].map((name) => [name, parseFighter(FIGHTER_DRAWINGS[name]).fighter]));
const near = (value, expected, margin, what) => assert.ok(Math.abs(value - expected) <= margin, `${what}: ${value} zamiast ${expected}`);

test('strona, w którą patrzy rysunek: z oczu przesuniętych w głowie; bez oczu i od przodu — w prawo', () => {
  const withEye = (x) => drawingOf(['spine', line(500, 345, 500, 760)], ['head', oval(500, 260, 85)], ['leg', line(500, 760, 400, 1120)], ['eye-spot', [x, 250]]);
  const facingOf = (drawing) => parseFighter(drawing).fighter.facing;
  assert.equal(facingOf(withEye(540)), 1);
  assert.equal(facingOf(withEye(500)), 1);
  assert.equal(facingOf(withEye(460)), -1);
  assert.equal(stickman.facing, 1);
  assert.equal(dragon.facing, -1, 'trzy głowy smoka patrzą w lewo');
  assert.equal(parseFighter(FIGHTER_DRAWINGS.noArms).fighter.facing, 1);
  assert.equal(drawnFacing([{ role: 'spine', strokes: [], eyes: [{ x: -5 }] }], 100), 1, 'oko bez tuszu nie ma się do czego odnieść');
});

test('gdy oczy nie mówią, w którą stronę patrzy, mówi to głowa przed tułowiem, a potem dłuższe kończyny (E18-01)', () => {
  const flip = ({ strokes, ...rest }) => ({ ...rest, strokes: strokes.map((stroke) => ({ ...stroke, points: stroke.points.map((value, i) => (i % 2 === 0 ? 1000 - value : value)) })) });
  const body = [['spine', line(500, 345, 500, 760)], ['leg', line(500, 760, 440, 1120)], ['leg', line(500, 760, 560, 1120)]];
  const head = ['head', oval(500, 260, 85)];
  const oneArm = drawingOf(head, ...body, ['arm', line(500, 430, 180, 520)]);
  const beast = drawingOf(['spine', line(300, 500, 700, 500)], ['head', oval(210, 420, 90)], ['leg', line(320, 500, 320, 800)], ['leg', line(680, 500, 680, 800)]);
  // Oko na prawo od środka głowy rozstrzyga wcześniej niż kończyny.
  const looksBack = drawingOf(head, ...body, ['arm', line(500, 430, 180, 520)], ['eye-spot', [540, 250]]);
  for (const [drawing, side] of [[oneArm, -1], [beast, -1], [looksBack, 1]]) {
    assert.equal(parseFighter(drawing).fighter.facing, side);
    assert.equal(parseFighter(flip(drawing)).fighter.facing, -side, 'odbity patrzy w drugą stronę');
  }
  // Krzywo narysowany patyczak dalej jest postacią od przodu.
  const crooked = drawingOf(['head', oval(470, 262, 85)], ...body, ['arm', line(500, 430, 330, 600)], ['arm', line(500, 430, 640, 590)]);
  assert.equal(parseFighter(crooked).fighter.facing, 1);
});

test('odwrócenie ciała: lustrzana poza z ruchem, ta sama wysokość każdego węzła i lot całego ciała', () => {
  for (const fighter of [stickman, squat, dragon]) {
    const body = createFighterBody(fighter);
    body.setGround(null);
    body.place(30, -400, 0.2);
    body.poke(body.centerX() + 20, body.centerY() + 40, { reach: SIZE, strength: 1.5 });
    for (let i = 0; i < 6; i += 1) body.step();
    const before = { positions: [...body.positions], velocities: [...body.velocities], x: body.centerX(), angle: body.angle() };
    const flight = () => body.masses.reduce(([x, y], mass, i) => [x + mass * body.velocities[2 * i], y + mass * body.velocities[2 * i + 1]], [0, 0]);
    const [flyX, flyY] = flight();
    body.turn();
    assert.equal(body.facing(), -1);
    near(body.centerX(), before.x, 1e-9, 'środek masy');
    near(body.angle(), -before.angle, 1e-12, 'przechył w drugą stronę');
    for (let i = 0; i < before.positions.length; i += 2) {
      near(body.positions[i], 2 * before.x - before.positions[i], 1e-9, 'położenie');
      assert.equal(body.positions[i + 1], before.positions[i + 1]);
      assert.equal(body.velocities[i + 1], before.velocities[i + 1]);
    }
    near(flight()[0], flyX, 1e-6, 'pęd w poziomie');
    near(flight()[1], flyY, 1e-6, 'pęd w pionie');
    body.turn();
    assert.equal(body.facing(), 1);
    before.positions.forEach((value, i) => near(body.positions[i], value, 1e-9, 'dwa odwrócenia to nic'));
    before.velocities.forEach((value, i) => near(body.velocities[i], value, 1e-9, 'prędkość po dwóch odwróceniach'));
  }
});

test('odwrócony stoi, dostaje szturchnięcia i wstaje jak odbity pierwowzór, a nowe miejsce zachowuje stronę', () => {
  for (const fighter of [stickman, squat, dragon]) {
    const [plain, turned] = [0, 1].map(() => createFighterBody(fighter));
    [plain, turned].forEach((body) => body.setGround({ y: 0 }));
    turned.turn();
    turned.place(0, 0);
    assert.equal(turned.facing(), -1);
    const [axis, mirror] = [plain.centerX(), turned.centerX()];
    for (let step = 0; step < 500; step += 1) {
      if (step === 20 || step === 260) {
        const [x, y] = [0.15 * SIZE, plain.centerY() + 0.1 * SIZE];
        plain.poke(axis + (plain.centerX() - axis) + x, y, { reach: SIZE, strength: 2 });
        turned.poke(mirror - (plain.centerX() - axis) - x, y, { reach: SIZE, strength: 2 });
      }
      if (step === 120) [plain, turned].forEach((body) => body.stun(0.4));
      plain.step();
      turned.step();
    }
    // Rachunek w lustrze zaokrągla się inaczej, więc zgodność jest w pomiarze, a nie co do bitu.
    for (let i = 0; i < plain.positions.length; i += 2) {
      near(turned.positions[i] - mirror, -(plain.positions[i] - axis), 0.02 * SIZE, 'x');
      near(turned.positions[i + 1], plain.positions[i + 1], 0.02 * SIZE, 'y');
    }
    const measure = measureBody(fighter, turned);
    assert.ok(measure.deformation() < 0.03 && measure.jointGap() < 0.01 && measure.fastest() < 0.05, `${measure.deformation()} ${measure.jointGap()} ${measure.fastest()}`);
  }
});

test('na ekranie: tusz odwróconego to odbicie rysunku, a obrót zaczyna się od postaci sprzed niego i zwęża ją do kreski', () => {
  const body = createFighterBody(squat);
  body.setGround({ y: 0 });
  const skin = createFighterSkin(squat);
  const inkOf = (share) => {
    body.show(skin, share);
    skin.pose();
    return { points: skin.strokes.flatMap(({ points }) => [...points]), eyes: skin.eyes.flatMap(({ x, y }) => [x, y]) };
  };
  const center = body.centerX();
  const drawn = inkOf(1);
  const isSame = (now, share, margin = 1e-6) => {
    for (const list of ['points', 'eyes']) {
      now[list].forEach((value, i) => near(value, i % 2 === 0 ? center + share * (drawn[list][i] - center) : drawn[list][i], margin, `${list}, część szerokości ${share}`));
    }
  };
  body.turn(TURN.showS);
  isSame(inkOf(1), 1); // pierwsza klatka obrotu: jeszcze jak przed nim
  let narrowest = Infinity;
  const steps = Math.ceil((1000 * TURN.showS) / body.stepMs);
  for (let i = 0; i < steps; i += 1) {
    body.step();
    for (const share of [0, 0.5, 1]) {
      const xs = inkOf(share).points.filter((_, k) => k % 2 === 0);
      narrowest = Math.min(narrowest, Math.max(...xs) - Math.min(...xs));
    }
  }
  assert.ok(narrowest < 0.1 * SIZE, `najwęższa ${narrowest}`);
  isSame(inkOf(1), -1, 0.01 * SIZE); // przez ten czas ciało trochę osiadło na nogach
  body.turn();
  isSame(inkOf(1), 1, 0.01 * SIZE); // bez obrotu na ekranie od razu nowa strona
});

/** Świat, w którym można ustawić ciała i patrzeć, co robi zwrot. */
function stage(first = stickman, second = squat) {
  const world = createFightWorld([first, second]);
  const [a, b] = world.fighters;
  const run = (seconds, watch = () => {}) => {
    for (let i = 0; i < (1000 * seconds) / a.body.stepMs; i += 1) {
      world.update(a.body.stepMs);
      watch();
    }
  };
  const looks = () => [a, b].map(({ fighter, body }) => fighter.facing * body.facing());
  return { world, a, b, run, looks };
}

test('na miejscach startu zawodnicy patrzą na siebie, a gdy ktoś przeskoczy na drugą stronę, stojący odwracają się', () => {
  for (const pair of [[stickman, squat], [dragon, stickman], [stickman, dragon]]) {
    const { world, a, b, run, looks } = stage(...pair);
    assert.deepEqual(looks(), [1, -1]);
    run(0.3);
    a.body.place(world.arena.starts[1].x, 0);
    b.body.place(world.arena.starts[0].x, 0);
    assert.deepEqual(looks(), [1, -1], 'samo ustawienie nie odwraca');
    run(0.1);
    assert.deepEqual(looks(), [-1, 1]);
    world.reset();
    assert.deepEqual(looks(), [1, -1]);
  }
});

test('nie odwraca się ten, kto leci, leży albo jest ogłuszony, ani gdy przeciwnik jest prawie w tym samym miejscu', () => {
  const { a, b, run, looks } = stage();
  a.body.place(0.5 * SIZE, -2 * SIZE);
  b.body.place(-0.9 * SIZE, 0);
  run(0.1);
  assert.equal(looks()[0], 1, 'w locie');
  run(1.5);
  assert.equal(looks()[0], -1, 'po wylądowaniu');

  const lying = stage();
  lying.a.body.place(0.6 * SIZE, -0.2 * SIZE, Math.PI / 2);
  lying.b.body.place(-1.2 * SIZE, 0);
  lying.a.body.stun(1);
  lying.run(0.9);
  assert.equal(lying.looks()[0], 1, 'ogłuszony');
  let least = Infinity;
  lying.run(4, () => {
    if (lying.looks()[0] === 1) least = Math.min(least, Math.abs(lying.a.body.angle()));
  });
  assert.equal(lying.looks()[0], -1, 'po wstaniu');
  assert.ok(least > 0.9 * TURN.maxTilt, `odwrócił się dopiero prawie stojąc, przy przechyle ${least}`);

  const body = (x) => ({ centerX: () => x, size: SIZE, stepMs: 8, facing: () => 1, isStunned: () => false, grounded: () => true, angle: () => 0, turn: () => assert.fail('za blisko') });
  createFacing([{ fighter: stickman, body: body(0) }, { fighter: { ...squat, facing: -1 }, body: body(-0.9 * TURN.gap * SIZE) }], () => true).step();
  // Dalej, ale bez miejsca na odbite ciało: czeka.
  createFacing([{ fighter: stickman, body: body(0) }, { fighter: { ...squat, facing: -1 }, body: body(-2 * TURN.gap * SIZE) }], () => false).step();
});

test('zwrot przy krawędzi nie szarpie: noga, która zwisała za nią, po odbiciu jest pod górą i podciąga się płynnie (D-42)', () => {
  /** Najszybszy węzeł zawodnika stojącego przy krawędzi z opuszczoną zewnętrzną nogą, gdy przeciwnik jest w foeX. */
  const swing = (foeX, foeY) => {
    const { world, a, b, run, looks } = stage();
    const { maxX } = world.arena.platform;
    a.body.place(maxX - 0.05 * SIZE, 0);
    b.body.place(maxX + foeX * SIZE, foeY * SIZE);
    const leg = a.body.chains.findLast((_, i) => a.fighter.chains[i].role === 'leg' && a.body.chains[i].positions.at(-2) > maxX);
    for (let k = 1; k < leg.count; k += 1) leg.positions[2 * k + 1] += (0.25 * SIZE * k) / (leg.count - 1);
    const [before] = looks();
    let [fastest, turnedAt] = [0, Infinity];
    run(2, () => {
      if (looks()[0] !== before) turnedAt = Math.min(turnedAt, world.time());
      for (let i = 0; i < a.body.velocities.length; i += 2) fastest = Math.max(fastest, Math.hypot(a.body.velocities[i], a.body.velocities[i + 1]) / SIZE);
    });
    assert.ok(a.body.grounded() && Math.abs(a.body.angle()) < 0.12, 'stoi prosto');
    return { fastest, turnedAt };
  };
  const turned = swing(-2, 0);
  const still = swing(2, -3); // przeciwnik po tej stronie, w którą zawodnik już patrzy
  assert.ok(turned.turnedAt < 0.05 && still.turnedAt === Infinity, `zwrot w chwili, gdy noga jest nisko: ${turned.turnedAt}`);
  // Wypchnięcie nogi z takiej głębi w jednym podkroku dałoby kilkadziesiąt wielkości na sekundę.
  assert.ok(turned.fastest < still.fastest + 0.5, `ze zwrotem ${turned.fastest}, bez niego ${still.fastest} wielkości/s`);
});

test('bez migotania: przeciwnik przerzucany z boku na bok co 0,1 s odwraca zawodnika najwyżej raz na przerwę', () => {
  const { world, a, b, run, looks } = stage();
  a.body.place(0, 0);
  let last = -Infinity;
  let turns = 0;
  for (let i = 0; i < 60; i += 1) {
    b.body.place((i % 2 === 0 ? -1.3 : 1.3) * SIZE, 0);
    let [before] = looks();
    run(0.1, () => {
      const [now] = looks();
      if (now === before) return;
      assert.ok(world.time() - last > TURN.waitS - 1e-6, `przerwa ${world.time() - last}`);
      last = world.time();
      before = now;
      turns += 1;
    });
  }
  assert.ok(turns > 5, `zwrotów ${turns}`);
});

test('sam na arenie patrzy tak, jak go narysowano', () => {
  const world = createFightWorld([dragon]);
  for (let i = 0; i < 50; i += 1) world.update(16);
  assert.equal(world.fighters[0].body.facing(), 1);
});
