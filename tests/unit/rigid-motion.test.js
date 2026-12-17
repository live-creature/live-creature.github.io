// Testy ruchu całego ciała (E12-01): środek, prędkość i obrót z pomiaru, dokładanie ruchu bryły, ciało w punkcie.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRigidMotion } from '../../src/creature/physics/rigid-motion.js';

const near = (value, expected, what) => assert.ok(Math.abs(value - expected) < 1e-9, `${what}: ${value}, oczekiwane ${expected}`);

test('pomiar: środek masy, jego prędkość i obrót ciężkiego i lekkiego węzła', () => {
  // Masy 3 i 1 na odcinku 0…4: środek w x = 1; obrót 2 rad/s wokół niego i przesunięcie (5, −1).
  const nodes = { positions: Float64Array.of(0, 10, 4, 10), velocities: Float64Array.of(5, -3, 5, 5), masses: Float64Array.of(3, 1) };
  const motion = createRigidMotion(nodes);
  motion.measure();
  near(motion.mass, 4, 'masa');
  near(motion.x, 1, 'środek x');
  near(motion.y, 10, 'środek y');
  near(motion.velocityX, 5, 'prędkość x');
  near(motion.velocityY, -1, 'prędkość y');
  near(motion.spin, 2, 'obrót');
  near(motion.inertia, 3 * 1 + 1 * 9, 'moment bezwładności');
});

test('dołożony ruch bryły widać w następnym pomiarze, a kształt prędkości względem niego zostaje', () => {
  const nodes = { positions: Float64Array.of(0, 0, 4, 1, 2, 6), velocities: Float64Array.of(1, 2, -3, 4, 0, 1), masses: Float64Array.of(1, 2, 3) };
  const motion = createRigidMotion(nodes);
  motion.measure();
  const before = { ...motion };
  motion.add(7, -2, 0.5);
  motion.measure();
  near(motion.velocityX, before.velocityX + 7, 'prędkość x');
  near(motion.velocityY, before.velocityY - 2, 'prędkość y');
  near(motion.spin, before.spin + 0.5, 'obrót');
});

test('wszystkie węzły w jednym punkcie: obrót to zero, a nie NaN', () => {
  const motion = createRigidMotion({ positions: Float64Array.of(3, 3, 3, 3), velocities: Float64Array.of(1, 0, -1, 0), masses: Float64Array.of(1, 1) });
  motion.measure();
  assert.equal(motion.spin, 0);
});
