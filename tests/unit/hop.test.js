// Testy skoku (E12-06, D-32): przysiad przed wybiciem, jedno wybicie z zadaną drogą i wysokością, lądowanie, koniec;
// rzut, odmowa wybicia i bezpiecznik lotu. Miejsce stworka to atrapa; na prawdziwym ciele — skok wszystkich rysunków.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHop } from '../../src/creature/animation/hop.js';
import { CREATURE_CONFIG } from '../../src/creature/creature-config.js';
import { parseDrawing } from '../../src/creature/creature-parser.js';
import { createRig } from '../../src/creature/rig.js';
import { FIGHTER_DRAWINGS } from '../../src/fight/fighter-drawings.js';

const SETTINGS = CREATURE_CONFIG.hop;
const DT = CREATURE_CONFIG.physics.stepMs / 1000;

/** Stworek-atrapa: pionowa oś długości 100 i miejsce, które zapisuje prośby. */
function setup({ jumps = true } = {}) {
  const velocities = new Float64Array(6);
  const asked = { jumps: [], leans: [] };
  const state = { standing: true, thrown: false };
  const body = {
    chain: { count: 3, positions: new Float64Array(6), velocities },
    axis: { length: 100, dirX: 0, dirY: 1 },
    place: {
      standing: () => state.standing,
      thrown: () => state.thrown,
      lean: (angle) => asked.leans.push(angle),
      jump: (way, height) => {
        asked.jumps.push([way, height]);
        return jumps;
      },
    },
  };
  const hop = createHop(body, CREATURE_CONFIG);
  const run = (seconds) => {
    let active = true;
    for (let i = 0; i < Math.round(seconds / DT); i += 1) active = hop.step(DT);
    return active;
  };
  return { hop, run, asked, state, velocities };
}

test('przysiad w stronę skoku, potem jedno wybicie z zadaną drogą i wysokością', () => {
  const { hop, run, asked, velocities } = setup();
  hop.start(-45, 16);
  assert.ok(hop.active() && hop.rising());
  run(SETTINGS.crouchS / 2);
  assert.ok(velocities[1] > 0 && velocities[5] === 0, 'głowa schodzi, stopy stoją');
  assert.ok(asked.leans.at(-1) < 0, 'pochyla się w stronę skoku');
  assert.equal(asked.jumps.length, 0);
  run(SETTINGS.crouchS);
  assert.deepEqual(asked.jumps, [[-45, 16]]);
});

test('lot trwa do lądowania, potem chwila na podłodze i koniec', () => {
  const { hop, run, state } = setup();
  hop.start(45, 16);
  run(SETTINGS.crouchS + 0.02);
  assert.ok(hop.rising(), 'tuż po wybiciu stopy jeszcze dotykają podłogi, a to nie lądowanie');
  state.standing = false;
  run(0.5);
  assert.ok(hop.rising());
  state.standing = true;
  run(2 * DT);
  assert.ok(hop.active() && !hop.rising(), 'wylądował');
  assert.equal(run(SETTINGS.landS + 2 * DT), false);
  assert.equal(hop.active(), false);
});

test('rzucony przerywa skok; gdy ciało nie może się wybić, skok się kończy; lot bez podłogi ma limit', () => {
  const thrown = setup();
  thrown.hop.start(45, 16);
  thrown.run(0.1);
  thrown.state.thrown = true;
  assert.equal(thrown.hop.step(DT), false);
  assert.equal(thrown.asked.jumps.length, 0);

  const refused = setup({ jumps: false });
  refused.hop.start(45, 16);
  assert.equal(refused.run(SETTINGS.crouchS + 2 * DT), false);

  const lost = setup();
  lost.hop.start(45, 16);
  lost.state.standing = false;
  assert.equal(lost.run(SETTINGS.crouchS + SETTINGS.flightMaxS - 0.1), true);
  assert.equal(lost.run(SETTINGS.landS + 0.2), false);

  const stopped = setup();
  stopped.hop.start(45, 16);
  stopped.hop.stop();
  assert.equal(stopped.hop.step(DT), false);
});

test('prawdziwe ciało: ciało ściska się przed wybiciem, rozciąga w locie, a cztery skoki z rzędu trafiają w cel i kończą się prosto', () => {
  for (const name of ['stickman', 'squat', 'longArms', 'dragon', 'fourArmsFourLegs']) {
    const description = parseDrawing(FIGHTER_DRAWINGS[name]);
    const unit = description.axis.length;
    const { minX, maxX, maxY } = description.bounds;
    const rig = createRig(description);
    rig.setBounds(minX - 4 * unit, -5000, maxX + 4 * unit, maxY);
    for (let i = 0; i < 125; i += 1) rig.update(DT * 1000);
    const hop = createHop({ chain: rig.chain, axis: description.axis, place: rig.place }, CREATURE_CONFIG);
    const { positions: p, restPose: r, count } = rig.chain;
    const tail = 2 * count - 2;
    const angle = (points) => Math.atan2(points[1] - points[tail + 1], points[0] - points[tail]);
    const tilt = () => Math.abs(Math.atan2(Math.sin(angle(p) - angle(r)), Math.cos(angle(p) - angle(r))));
    let [shortest, longest, widest] = [1, 1, 0];
    for (let n = 0; n < 4; n += 1) {
      hop.start(0.45 * unit, 0.16 * unit);
      let active = true;
      for (let i = 0; i < 300 && active; i += 1) {
        rig.update(DT * 1000, (dt) => (active = hop.step(dt)));
        const length = Math.hypot(p[0] - p[tail], p[1] - p[tail + 1]) / unit;
        shortest = Math.min(shortest, length);
        longest = Math.max(longest, length);
        widest = Math.max(widest, tilt());
      }
      assert.equal(active, false, `${name}: skok ${n} się nie skończył`);
    }
    assert.ok(Math.abs(rig.place.x() / unit - 1.8) < 0.35, `${name}: po czterech skokach ${(rig.place.x() / unit).toFixed(2)} osi`);
    assert.ok(shortest < 0.95 && longest > 1.01, `${name}: długość ciała ${shortest.toFixed(3)}–${longest.toFixed(3)}`);
    assert.ok(widest < 0.3, `${name}: przechył ${widest.toFixed(2)} rad`);
    for (let i = 0; i < 250; i += 1) rig.update(DT * 1000);
    assert.ok(rig.place.standing() && tilt() < 0.08, `${name}: po skokach przechył ${tilt().toFixed(3)} rad`);
  }
});
