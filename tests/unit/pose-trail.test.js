// Ślad póz zawodnika (E17-04): ciało z minionej chwili — między krokami, przed zwrotem i spoza śladu.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createPoseTrail } from '../../src/fight/pose-trail.js';

/** Ciało z jednym węzłem i środkiem masy w nim. */
function fakeBody() {
  const body = { stepMs: 10, positions: new Float64Array(2), widths: new Float64Array(1).fill(1), side: 1, facing: () => body.side, centerX: () => body.positions[0], centerY: () => body.positions[1] };
  return body;
}
const look = (seen) => seen && [...seen.positions, ...seen.widths, seen.centerX, seen.centerY];

function moved(seconds) {
  const body = fakeBody();
  const trail = createPoseTrail(body, seconds);
  const step = (time, x, side = 1) => {
    body.positions.set([x, 2 * x]);
    body.side = side;
    trail.record(time);
  };
  return { trail, step };
}

test('oddaje pozę z podanej chwili, także między krokami; chwila bieżąca, przyszła i błędna to null', () => {
  const { trail, step } = moved(1);
  assert.equal(trail.at(0), null, 'pusty ślad');
  step(1, 0);
  step(2, 10);
  step(3, 30);
  assert.deepEqual(look(trail.at(2)), [10, 20, 1, 10, 20]);
  assert.deepEqual(look(trail.at(2.25)), [15, 30, 1, 15, 30]);
  assert.deepEqual(look(trail.at(-5)), [0, 0, 1, 0, 0], 'sprzed śladu — najstarsza');
  for (const time of [3, 4, NaN, undefined]) assert.equal(trail.at(time), null);
});

test('zwrot nie miesza odbić: do niego obowiązuje poza sprzed zwrotu, ze stroną w grubościach', () => {
  const { trail, step } = moved(1);
  step(1, 0, -1);
  step(2, 10, 1);
  step(3, 20, 1);
  assert.deepEqual(look(trail.at(1.9)), [0, 0, -1, 0, 0]);
  assert.deepEqual(look(trail.at(2)), [10, 20, 1, 10, 20]);
});

test('ślad trzyma tylko podany czas, a po wyczyszczeniu nie sięga do poprzedniej rundy', () => {
  const { trail, step } = moved(0.05); // 5 kroków po 10 ms
  for (let k = 0; k <= 20; k += 1) step(k / 100, k);
  assert.deepEqual(look(trail.at(0)).slice(0, 2), [15, 30]);
  assert.deepEqual(look(trail.at(0.175)).slice(0, 2).map(Math.round), [18, 35]);
  trail.clear();
  assert.equal(trail.at(0.1), null);
  step(0.3, 99);
  step(0.31, 100);
  assert.deepEqual(look(trail.at(0.1)).slice(0, 2), [99, 198]);
});
