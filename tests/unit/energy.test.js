// Testy energii pchnięć (E12-05, D-32, E13-02): koszt, powrót na podłożu i w powietrzu, słabe pchnięcie bez energii,
// a na całym ciele — że stukaniem nie da się latać bez końca.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBody } from '../../src/creature/body.js';
import { CREATURE_CONFIG } from '../../src/creature/creature-config.js';
import { parseDrawing } from '../../src/creature/creature-parser.js';
import { createEnergy } from '../../src/creature/physics/energy.js';
import { outlineSupports } from '../../src/creature/physics/supports.js';
import { parseFighter } from '../../src/fight/fighter-parser.js';
import { FIGHTER_DRAWINGS } from '../../src/fight/fighter-drawings.js';

const OPTIONS = Object.freeze({ pushCost: 0.4, groundRate: 0.5, airRate: 0.1, weakPush: 0.2 });
const near = (value, expected) => assert.ok(Math.abs(value - expected) < 1e-9, `${value}, oczekiwane ${expected}`);

test('pełna energia starcza na pełne pchnięcia, ostatnie jest tym słabsze, im mniej jej zostało', () => {
  const energy = createEnergy(OPTIONS);
  assert.equal(energy.spend(false), 1);
  assert.equal(energy.spend(false), 1);
  near(energy.level(), 0.2);
  near(energy.spend(false), 0.5);
  assert.equal(energy.level(), 0);
});

test('bez energii: na podłożu pchnięcie słabe, w powietrzu żadne', () => {
  const energy = createEnergy(OPTIONS);
  energy.spend(true, 10);
  assert.equal(energy.level(), 0);
  assert.equal(energy.spend(true), OPTIONS.weakPush);
  assert.equal(energy.spend(false), 0);
});

test('energia wraca na podłożu szybciej niż w powietrzu, najwyżej do pełnej', () => {
  const energy = createEnergy(OPTIONS);
  energy.spend(true, 2.5);
  energy.step(1, false);
  near(energy.level(), 0.1);
  energy.step(1, true);
  near(energy.level(), 0.6);
  energy.step(10, true);
  assert.equal(energy.level(), 1);
  energy.spend(true);
  energy.refill();
  assert.equal(energy.level(), 1);
});

test('koszt działania jest wielokrotnością zwykłego pchnięcia, a darmowe nic nie zabiera', () => {
  const energy = createEnergy(OPTIONS);
  assert.equal(energy.spend(true, 2), 1);
  near(energy.level(), 0.2);
  for (const free of [0, -1, NaN]) assert.equal(energy.spend(true, free), 1);
  near(energy.level(), 0.2);
});

test('stukaniem od dołu nie da się latać: ani stworkiem, ani zawodnikiem, przy każdym tempie', () => {
  const drawing = FIGHTER_DRAWINGS.squat;
  const { fighter } = parseFighter(drawing);
  const { bounds, spine, spineMasses, strokes, axis } = parseDrawing(drawing);
  const bodies = {
    zawodnik: { size: fighter.size, floor: 0, chains: fighter.chains.map((chain) => ({ ...chain, stiffnessHz: 3.5 })) },
    stworek: { size: bounds.diag, floor: bounds.maxY, chains: [{ nodes: spine, masses: spineMasses, stiffnessHz: 2.5, axis, strokes, supports: outlineSupports(strokes, CREATURE_CONFIG.body.supports) }] },
  };
  const stepS = CREATURE_CONFIG.physics.stepMs / 1000;
  for (const [name, { size, floor, chains }] of Object.entries(bodies)) {
    for (const every of [5, 12, 40]) {
      const body = createBody({ size, chains });
      body.setGround({ y: floor });
      for (let step = 0; step < 60; step += 1) body.step();
      const from = body.centerY();
      const energy = createEnergy();
      let [flight, longest, highest] = [0, 0, 0];
      for (let step = 0; step < 30 / stepS; step += 1) {
        energy.step(stepS, body.grounded());
        if (step % every === 0) body.poke(body.centerX(), body.centerY() + size, { reach: 2 * size, whole: energy.spend(body.grounded()) });
        body.step();
        flight = body.grounded() ? 0 : flight + stepS;
        longest = Math.max(longest, flight);
        highest = Math.max(highest, (from - body.centerY()) / size);
      }
      assert.ok(longest < 2.2, `${name}, stuknięcie co ${every} kroków: ${longest} s w powietrzu`);
      assert.ok(highest > 0.3 && highest < 2, `${name}, stuknięcie co ${every} kroków: ${highest} wielkości nad podłożem`);
    }
  }
});
