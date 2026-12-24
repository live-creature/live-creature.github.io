// Testy tańca zwycięzcy (E18-03): każdy zawodnik tańczy w takt, nie przewraca się i nie schodzi z platformy, nikogo nie
// rani, a po tańcu stoi jak na rysunku.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FIGHT_CONFIG } from '../../src/fight/fight-config.js';
import { FIGHTER_DRAWINGS } from '../../src/fight/fighter-drawings.js';
import { createFightWorld } from '../../src/fight/fight-world.js';
import { parseFighter } from '../../src/fight/fighter-parser.js';
import { ROSTER_NAMES } from '../../src/fight/roster-names.js';
import { rosterFighter } from '../../src/fight/roster.js';
import { createVictoryDance } from '../../src/fight/victory-dance.js';
import { BALANCE_DRAWINGS } from './balance-drawings.js';

const { beatS, hop, leap } = FIGHT_CONFIG.finale.dance;
const STEP_MS = 8;
const FIGHTERS = [
  ...Object.entries({ ...FIGHTER_DRAWINGS, ...BALANCE_DRAWINGS }).map(([name, drawing]) => [name, parseFighter(drawing).fighter]),
  ...ROSTER_NAMES.map((name) => [`gotowy ${name}`, rosterFighter(name)]),
].filter(([, fighter]) => fighter !== null);

/** Zawodnik sam na arenie, stojący w miejscu x. */
function alone(fighter, x = 0) {
  const world = createFightWorld([fighter]);
  const entry = world.fighters[0];
  entry.body.place(x, 0);
  const run = (seconds, each = () => {}) => {
    for (let i = 0; i < Math.round((1000 * seconds) / STEP_MS); i += 1) {
      world.update(STEP_MS);
      each();
    }
  };
  run(0.6);
  return { world, ...entry, run };
}

test('każdy zawodnik podskakuje w takt, nie przewraca się i schodzi od krawędzi, a nie z platformy', () => {
  for (const [name, fighter] of FIGHTERS) {
    const { world, body, controls, isOut, run } = alone(fighter, 400);
    const base = body.centerY();
    world.celebrate(0);
    let [hops, highest, tilted, wasUp] = [0, 0, 0, false];
    const seconds = 8;
    run(seconds, () => {
      const height = (base - body.centerY()) / body.size;
      highest = Math.max(highest, height);
      if (body.grounded()) wasUp = false;
      else if (!wasUp && height > 0.03) [wasUp, hops] = [true, hops + 1];
      if (Math.abs(body.angle()) > 0.6) tilted += STEP_MS / 1000;
      assert.ok(fighter.chains.every((_, chain) => !controls.striking(chain)), 'taniec nie rani');
    });
    assert.ok(hops >= (0.4 * seconds) / beatS && hops <= seconds / beatS + 1, `${name}: ${hops} podskoków`);
    assert.ok(highest > hop ** 2 / 12 && highest < leap ** 2 / 4, `${name}: najwyżej ${highest}`);
    assert.ok(tilted < 0.2 * seconds, `${name}: przechylony przez ${tilted} s`);
    assert.ok(!isOut() && body.centerX() < 300, `${name}: x ${body.centerX()}`);
  }
});

test('zwycięzca macha rękami, a po tańcu wraca do pozy z rysunku', () => {
  const fighter = FIGHTERS.find(([name]) => name === 'longArms')[1];
  const { world, body, run } = alone(fighter);
  const arm = body.chains[fighter.chains.findIndex(({ role }) => role === 'arm')];
  const angle = () => Math.atan2(arm.positions[2 * arm.count - 1] - arm.positions[1], arm.positions[2 * arm.count - 2] - arm.positions[0]) - body.angle();
  const rest = angle();
  let [least, most] = [Infinity, -Infinity];
  world.celebrate(0);
  run(4, () => ([least, most] = [Math.min(least, angle()), Math.max(most, angle())]));
  assert.ok(most - least > 0.15, `ręka macha o ${most - least} rad`);
  world.reset();
  body.place(0, 0);
  run(1.5);
  assert.ok(Math.abs(angle() - rest) < 0.02 && Math.abs(body.angle()) < 0.02, 'stoi jak przed tańcem');
  assert.ok(body.velocities.every((speed) => Math.abs(speed) < 0.02 * body.size));
});

test('ogłuszony zwycięzca zaczyna, gdy wstanie, a bez rozpoczęcia nic się nie dzieje', () => {
  const [, fighter] = FIGHTERS[0];
  const { world, body, run } = alone(fighter);
  const launches = [];
  const spy = { ...body, launch: (x, y) => launches.push([x, y]) };
  const dance = createVictoryDance({ fighter, body: spy }, 0);
  dance.step();
  dance.stop();
  assert.equal(launches.length, 0);
  body.stun(0.5);
  dance.start();
  run(0.4, dance.step);
  assert.equal(launches.length, 0, 'ogłuszony');
  run(1, dance.step);
  assert.ok(launches.length > 0 && launches.every(([, up]) => up < 0));
  assert.equal(world.time() > 0, true);
});
