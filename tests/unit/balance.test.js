// Testy równowagi (E12-03): obrót w stronę pozy z rysunku, górna granica prędkości, uspokojenie w pionie i napięcie
// mięśni. Wstawanie całych postaci sprawdza body.test.js.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBalance } from '../../src/creature/physics/balance.js';
import { createRigidMotion } from '../../src/creature/physics/rigid-motion.js';

const OPTIONS = Object.freeze({ dt: 0.004, turnRate: 6, maxSpin: 5, response: 0.08, push: 1e9 });

function make(spin = 0, push = OPTIONS.push) {
  const nodes = { positions: Float64Array.of(-10, 0, 10, 0, 0, 30), velocities: new Float64Array(6), masses: Float64Array.of(1, 1, 2) };
  const motion = createRigidMotion(nodes);
  motion.locate();
  motion.add(40, -7, spin);
  const balance = createBalance(motion, { ...OPTIONS, push });
  return {
    run(angle, tone, steps = 1, [footX, footY] = [motion.x, motion.y], reach = 10) {
      for (let i = 0; i < steps; i += 1) balance(angle, tone, footX, footY, reach);
      motion.measure();
      return motion;
    },
  };
}

test('przechył prostuje się w swoją stronę, a lot ciała zostaje bez zmian', () => {
  const motion = make().run(0.3, 1);
  assert.ok(motion.spin < 0, 'przechył w prawo prostuje obrót w lewo');
  assert.ok(make().run(-0.3, 1).spin > 0);
  assert.ok(Math.abs(motion.velocityX - 40) < 1e-9 && Math.abs(motion.velocityY + 7) < 1e-9);
});

test('zadana prędkość: proporcjonalna do przechyłu, a z daleka najwyżej maxSpin', () => {
  assert.ok(Math.abs(make().run(0.2, 1, 2000).spin + OPTIONS.turnRate * 0.2) < 1e-6);
  assert.ok(Math.abs(make().run(3, 1, 2000).spin + OPTIONS.maxSpin) < 1e-6);
});

test('w pionie wygasza obrót, zamiast go odwracać; napięcie zero niczego nie rusza', () => {
  const spins = [1, 5, 20, 100].map((steps) => make(4).run(0, 1, steps).spin);
  spins.forEach((spin, i) => assert.ok(spin >= 0 && spin < (spins[i - 1] ?? 4), `${spins}`));
  assert.ok(Math.abs(make(4).run(1, 0, 50).spin - 4) < 1e-9);
  assert.ok(make().run(1, 0.5).spin > make().run(1, 1).spin, 'słabsze mięśnie obracają wolniej');
});

test('im dalej stopy od środka masy, tym mocniej mięśnie obracają ciało, ale nigdy szybciej niż zadana prędkość (E12-05)', () => {
  const at = (distance) => make().run(0.3, 1, 1, [0, 15 + distance]).spin;
  assert.ok(at(60) < 2 * at(0), `z ramieniem ${at(60)}, bez ${at(0)}`);
  assert.ok(Math.abs(at(1e4) + OPTIONS.turnRate * 0.3) < 1e-9, 'najwyżej zadana prędkość w jednym kroku');
});

test('nacisk mięśni ma granicę: najwyżej push na ramieniu najdalszej stopy (E12-05)', () => {
  const push = 5;
  const spin = make(0, push).run(1, 1, 1, undefined, 20).spin;
  const { inertia } = make().run(0, 0);
  assert.ok(Math.abs(spin + (push * 20) / inertia) < 1e-9, `obrót ${spin}, granica ${(push * 20) / inertia}`);
});
