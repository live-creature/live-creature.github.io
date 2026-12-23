// Testy podążania (E6-03; od E12-05 po podłodze): stworek idzie za punktem i staje obok niego, drobne ruchy go nie
// ruszają, wysokość punktu nie każe iść, puszczenie wejścia, punkt za ścianą, punkt pod nogami i rzut szturchnięciem.
// Prawdziwy rig, menedżer i rejestr; atrapa tylko oczu.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBehaviorManager } from '../../src/creature/animation/behavior-manager.js';
import { BEHAVIORS } from '../../src/creature/animation/behaviors/registry.js';
import { CREATURE_CONFIG } from '../../src/creature/creature-config.js';
import { parseDrawing } from '../../src/creature/creature-parser.js';
import { createRig } from '../../src/creature/rig.js';
import { FIGHTER_DRAWINGS } from '../../src/fight/fighter-drawings.js';

const STEP_MS = CREATURE_CONFIG.physics.stepMs;
const { reachAxes, startAxes } = CREATURE_CONFIG.follower;
const ARRIVE = CREATURE_CONFIG.walk.arriveAxes;

function setup({ side = 2 } = {}) {
  const description = parseDrawing(FIGHTER_DRAWINGS.stickman);
  const rig = createRig(description);
  const unit = description.axis.length;
  const { minX, maxX, maxY } = description.bounds;
  rig.setBounds(minX - side * unit, -3000, maxX + side * unit, maxY);
  const eyes = { target: null, lookAt: (x, y) => (eyes.target = { x, y }), lookAhead: () => (eyes.target = null) };
  const errors = [];
  const manager = createBehaviorManager({
    rig, eyes, description, behaviors: BEHAVIORS, random: () => 0.5, log: { error: (where, error) => errors.push(`${where}: ${error.message}`) },
  });
  assert.equal(manager.select('follower'), true);
  const middle = (description.axis.headX + description.axis.tailX) / 2;
  const creature = {
    rig, place: rig.place, eyes, errors, manager, description, unit,
    run(seconds, watch = () => {}) {
      for (let i = 0; i < Math.round((seconds * 1000) / STEP_MS); i += 1) {
        rig.update(STEP_MS, manager.step);
        watch((i * STEP_MS) / 1000);
      }
    },
    /** Wskazuje punkt `x` osi od środka rysunku, na wysokości głowy albo podanej. */
    point: (x, y = description.axis.headY) => manager.input('point', { x: middle + x * unit, y }),
    axes: () => rig.place.x() / unit,
  };
  creature.run(1);
  return creature;
}

test('bez wskazanego punktu stworek stoi ze wzrokiem wolnym', () => {
  const creature = setup();
  creature.run(5);
  assert.ok(Math.abs(creature.axes()) < 0.05);
  assert.equal(creature.eyes.target, null);
  assert.deepEqual(creature.errors, []);
});

test('idzie do punktu z obu stron, staje reachAxes od niego i patrzy na punkt', () => {
  const creature = setup();
  for (const x of [1.6, -1.2]) {
    creature.point(x);
    creature.run(6);
    const gap = Math.abs(x - creature.axes());
    assert.ok(Math.abs(gap - reachAxes) < ARRIVE + 0.05, `punkt ${x}: stoi ${gap} osi od niego`);
    assert.ok(Math.abs(creature.place.speed()) < 0.05 * creature.unit, 'stoi');
    assert.ok(Math.abs(creature.eyes.target.x - (creature.description.axis.headX + x * creature.unit)) < 1);
  }
  assert.deepEqual(creature.errors, []);
});

test('próg ruszania: drobny ruch punktu nie rusza stworka, dalszy tak', () => {
  const creature = setup();
  creature.point(1.2);
  creature.run(5);
  const stood = creature.axes();
  creature.point(1.2 + 0.6 * startAxes);
  creature.run(3);
  assert.ok(Math.abs(creature.axes() - stood) < 0.04, `drepcze: ${creature.axes() - stood}`);
  creature.point(1.2 + 2 * startAxes);
  creature.run(3);
  assert.ok(creature.axes() - stood > startAxes, `ruszył o ${creature.axes() - stood}`);
});

test('punkt nad głową: stworek nie idzie ani nie podskakuje, tylko patrzy w górę', () => {
  const creature = setup();
  creature.point(0.1, -2000);
  creature.run(4);
  assert.ok(Math.abs(creature.axes()) < 0.05);
  assert.ok(creature.place.standing());
  assert.equal(creature.eyes.target.y, -2000);
});

test('puszczenie wejścia: dochodzi do ostatniego punktu i zwalnia wzrok — stuknięcie „chodź tu”', () => {
  const creature = setup();
  creature.point(1.5);
  creature.run(0.1);
  creature.manager.input('point', null);
  creature.run(6);
  assert.ok(Math.abs(1.5 - creature.axes() - reachAxes) < ARRIVE + 0.05, `stoi ${1.5 - creature.axes()} osi od punktu`);
  assert.equal(creature.eyes.target, null);
});

test('punkt za ścianą: idzie, ile może, i stamtąd patrzy, bez dreptania', () => {
  const creature = setup();
  creature.point(9);
  creature.run(8);
  const stood = creature.axes();
  const limit = creature.place.limits.high / creature.unit - CREATURE_CONFIG.walk.edgeInsetAxes;
  assert.ok(Math.abs(stood - limit) < ARRIVE + 0.06, `stoi na ${stood}, brzeg zakresu ${limit}`);
  let farthest = 0;
  creature.run(4, () => (farthest = Math.max(farthest, Math.abs(creature.axes() - stood))));
  assert.ok(farthest < 0.06, `drepcze o ${farthest}`);
  assert.ok(creature.eyes.target !== null);
});

test('punkt, który podszedł pod nogi w czasie marszu: stworek staje od razu', () => {
  const creature = setup();
  creature.point(3);
  creature.run(1.2);
  assert.ok(creature.place.speed() > 0.4 * creature.unit, 'idzie');
  const from = creature.axes();
  creature.point(from + 0.2);
  creature.run(2);
  assert.ok(creature.axes() - from < 0.25, `przeszedł jeszcze ${creature.axes() - from} osi`);
});

test('odruchy wygrywają: rzucony ląduje i staje, a potem wraca do punktu (K-4)', () => {
  const creature = setup();
  creature.point(1);
  creature.run(4);
  assert.equal(creature.rig.poke(creature.rig.chain.positions[6] + 10, creature.rig.chain.positions[7], 40, 'push'), true);
  creature.run(0.1);
  assert.equal(creature.place.thrown(), true);
  assert.equal(creature.eyes.target, null, 'w locie wzrok wolny');
  let farthest = 0;
  creature.run(7, () => (farthest = Math.max(farthest, 1 - creature.axes())));
  assert.ok(farthest > reachAxes + startAxes, `rzut odsunął go na ${farthest} osi od punktu`);
  assert.ok(Math.abs(1 - creature.axes() - reachAxes) < ARRIVE + 0.05, `wrócił na ${1 - creature.axes()} osi`);
  assert.deepEqual(creature.errors, []);
});
