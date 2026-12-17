// Testy kołysania nad stopami (E12-05): kierunek pchnięcia, obrót dokładnie wokół stóp, uzupełnianie zamiast
// dodawania, gasnące wahadło, brak działania w locie, a na prawdziwym ciele — stworek zostaje na swoim miejscu.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRocking } from '../../src/creature/physics/rocking.js';
import { createBody } from '../../src/creature/body.js';
import { CREATURE_CONFIG } from '../../src/creature/creature-config.js';

const OPTIONS = Object.freeze({ spin: 0.5, hz: 1.2, damping: 0.35, dt: 0.004 });

/** Ciało-atrapa: środek masy 100 nad stopami w (0, 0). */
function setup({ standing = true, options = OPTIONS } = {}) {
  const motion = {
    x: 0,
    y: -100,
    velocityX: 0,
    velocityY: 0,
    spin: 0,
    measure() {},
    add(vx, vy, spin) {
      motion.velocityX += vx;
      motion.velocityY += vy;
      motion.spin += spin;
    },
  };
  const feet = { standing: () => standing, footX: () => 0, footY: () => 0 };
  return { motion, rocking: createRocking(motion, feet, options) };
}

test('pchnięcie w prawo obraca ciało w prawo dokładnie wokół stóp', () => {
  const { motion, rocking } = setup();
  rocking.push(1, 0, 1);
  // Oś y w dół: dodatni obrót przenosi górę ciała w prawo.
  assert.ok(Math.abs(motion.spin - 0.5) < 1e-12);
  // Prędkość stóp: prędkość środka plus obrót razy ramię (0, 100) — zero.
  assert.ok(Math.abs(motion.velocityX - motion.spin * 100) < 1e-9);
  assert.ok(Math.abs(motion.velocityY) < 1e-9);
  assert.equal(rocking.turning(), motion.spin);
});

test('liczy się kierunek: w poprzek linii od stóp do środka pełny obrót, na ukos część, wzdłuż niej żaden — i nie hamuje trwającego ruchu', () => {
  const spinOf = (pushX, pushY) => {
    const { motion, rocking } = setup();
    rocking.push(pushX, pushY, 1);
    return motion.spin;
  };
  assert.ok(Math.abs(spinOf(-1, 0) + 0.5) < 1e-12);
  assert.ok(Math.abs(spinOf(0.5, -Math.sqrt(0.75)) - 0.5 * 0.75) < 1e-12);
  assert.ok(Math.abs(spinOf(0, -1)) < 1e-12);
  const moving = setup();
  moving.motion.spin = 0.3;
  moving.motion.velocityX = 30;
  moving.rocking.push(0, 1, 1);
  assert.deepEqual([moving.motion.spin, moving.motion.velocityX], [0.3, 30]);
});

test('kolejne pchnięcie uzupełnia ruch do zadanego, zamiast go dodawać, i nie hamuje szybszego', () => {
  const { motion, rocking } = setup();
  for (let n = 0; n < 10; n += 1) rocking.push(1, 0, 1);
  assert.ok(Math.abs(motion.spin - 0.5) < 1e-12);
  assert.ok(Math.abs(motion.velocityX - 50) < 1e-9);
  // Równowaga zgasiła sam obrót: prędkość w bok zostaje taka, jaka była.
  motion.spin = 0;
  rocking.push(1, 0, 1);
  assert.ok(Math.abs(motion.velocityX - 50) < 1e-9, 'prędkość w bok nie narasta');
  motion.spin = 3;
  rocking.push(1, 0, 1);
  assert.equal(motion.spin, 3);
});

test('wahadło gaśnie: przechył w stronę pchnięcia, mniejsze wahnięcie z powrotem i spokój', () => {
  const { rocking } = setup();
  rocking.push(1, 0, 1);
  const angles = [];
  for (let n = 0; n < 3 / OPTIONS.dt; n += 1) {
    rocking.step();
    angles.push(rocking.angle());
  }
  const most = Math.max(...angles);
  const back = -Math.min(...angles);
  assert.ok(most > 0.03 && most < 0.07, `przechył ${most} rad`);
  assert.ok(back > 0.1 * most && back < 0.5 * most, `wahnięcie z powrotem ${back} rad`);
  assert.ok(Math.abs(angles.at(-1)) < 0.02 * most);
});

test('w locie stuknięcie nie kołysze, a kołysanie stojącego kończy się z oderwaniem od podłogi i po stop', () => {
  const flying = setup({ standing: false });
  flying.rocking.push(1, 0, 1);
  assert.equal(flying.motion.spin, 0);
  assert.equal(flying.rocking.turning(), 0);

  let standing = true;
  const { motion } = setup();
  const rocking = createRocking(motion, { standing: () => standing, footX: () => 0, footY: () => 0 }, OPTIONS);
  rocking.push(1, 0, 1);
  rocking.step();
  assert.ok(rocking.angle() > 0);
  standing = false;
  rocking.step();
  assert.equal(rocking.angle(), 0);
  assert.equal(rocking.turning(), 0);
  standing = true;
  rocking.push(1, 0, 1);
  rocking.step();
  rocking.stop();
  assert.equal(rocking.angle(), 0);
  assert.equal(rocking.turning(), 0);
});

test('prawdziwe ciało: stukane 4 razy na sekundę kołysze się i zostaje w miejscu', () => {
  const pins = [];
  for (let k = 0; k <= 20; k += 1) pins.push(k / 20, -40, k / 20, 40);
  const supports = [0, 0.5, 1].flatMap((s) => [-40, 40].map((d) => ({ s, d, radius: 4 })));
  const body = createBody({
    size: 400,
    chains: [
      {
        nodes: [0, -400, 0, -300, 0, -200, 0, -100, 0, 0],
        masses: [1, 1, 1, 1, 1],
        stiffnessHz: 2.5,
        axis: { dirX: 0, dirY: 1, length: 400 },
        strokes: [{ lineWidth: 8, pins }],
        supports,
      },
    ],
  });
  body.setGround({ y: 4 });
  const steps = (n) => {
    for (let step = 0; step < n; step += 1) body.step();
  };
  steps(125);
  const start = body.centerX();
  // Jedno stuknięcie: ciało idzie za wahadłem (0,083 rad), a nie tylko drga od samego pchnięcia (0,062 rad).
  assert.equal(body.poke(body.positions[0] - 45, body.positions[1] + 60, { reach: 30, whole: 0, sway: 1 }), 0);
  let single = 0;
  for (let n = 0; n < 250; n += 1) {
    body.step();
    single = Math.max(single, Math.abs(body.angle()));
  }
  assert.ok(single > 0.072, `przechył po jednym stuknięciu ${single.toFixed(4)} rad`);
  let widest = 0;
  for (let tap = 0; tap < 20; tap += 1) {
    const [x, y] = body.positions;
    assert.equal(body.poke(x - 45, y + 60, { reach: 30, whole: 0, sway: 1 }), 0);
    for (let n = 0; n < 31; n += 1) {
      body.step();
      widest = Math.max(widest, Math.abs(body.angle()));
    }
  }
  assert.ok(widest > 0.04 && widest < 0.35, `największy przechył ${widest.toFixed(3)} rad`);
  steps(250);
  assert.ok(Math.abs(body.angle()) < 0.02, `stoi prosto: ${body.angle().toFixed(3)} rad`);
  assert.ok(Math.abs(body.centerX() - start) < 0.03 * 400, `odszedł o ${(body.centerX() - start).toFixed(1)}`);
  assert.equal(CREATURE_CONFIG.body.rockSpin > 0, true);
});
