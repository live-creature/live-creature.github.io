// Opóźnienie zamiarów hosta (E17-04): kiedy i w jakiej kolejności dochodzą do meczu i jaką niosą chwilę.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FIGHT_CONFIG } from '../../src/fight/fight-config.js';
import { createFightWorld } from '../../src/fight/fight-world.js';
import { createIntentDelay } from '../../src/fight/intent-delay.js';
import { rosterFighter } from '../../src/fight/roster.js';

const { maxDelayMs } = FIGHT_CONFIG.fairness;
const PRESS = { type: 'guard', down: true };
const RELEASE = { type: 'guard', down: false };
const FRAME = 10;

// Mecz, który tylko zapisuje: { at — ile czasu minęło, type, down, seenAt }.
function setup() {
  let now = 0;
  const done = [];
  const delay = createIntentDelay({ time: () => now / 1000, act: (index, { type, down, seenAt }) => done.push({ index, at: now, type, down, seenAt }) > 0 });
  return {
    delay,
    done,
    run(ms) {
      for (let i = 0; i < ms; i += FRAME) {
        now += FRAME;
        delay.update(FRAME);
      }
    },
  };
}

test('zamiar czeka tyle, ile droga do gościa, i niesie chwilę naciśnięcia', () => {
  const { delay, done, run } = setup();
  delay.setTrip(60);
  run(100);
  assert.equal(delay.act(0, PRESS), false, 'jeszcze nie zadziałał');
  run(50);
  assert.deepEqual(done, []);
  run(10);
  assert.deepEqual(done, [{ index: 0, at: 160, type: 'guard', down: true, seenAt: 0.1 }]);
});

test('bez pomiaru zamiar działa w najbliższej klatce, a na bardzo wolnym łączu czeka najwyżej tyle, ile w ustawieniach', () => {
  const { delay, done, run } = setup();
  delay.act(0, PRESS);
  run(FRAME);
  delay.setTrip(5000);
  delay.act(0, RELEASE);
  run(2 * maxDelayMs);
  assert.deepEqual(done.map(({ at }) => at), [FRAME, FRAME + maxDelayMs]);
});

test('gdy droga się skraca, następny zamiar nie wyprzedza czekającego', () => {
  const { delay, done, run } = setup();
  delay.setTrip(100);
  delay.act(0, PRESS);
  run(20);
  delay.setTrip(20);
  delay.act(0, RELEASE);
  run(100);
  assert.deepEqual(done.map(({ at, down }) => [at, down]), [[100, true], [100, false]]);
});

test('opóźnione stuknięcie w prawdziwej walce rusza zawodnika tak samo, tylko później', () => {
  const jump = (trip) => {
    const world = createFightWorld([rosterFighter('panda'), rosterFighter('panda')]);
    const { body } = world.fighters[0];
    for (let i = 0; i < 60; i += 1) world.update(1000 / 60);
    const delay = createIntentDelay(world);
    delay.setTrip(trip);
    delay.act(0, { type: 'tap', x: body.centerX(), y: body.centerY() + 20, power: 1 });
    const start = body.centerY();
    let [top, movedAt] = [0, null];
    for (let i = 1; i <= 90; i += 1) {
      delay.update(1000 / 60);
      world.update(1000 / 60);
      top = Math.max(top, start - body.centerY());
      if (movedAt === null && start - body.centerY() > 2) movedAt = i;
    }
    return { top, movedAt };
  };
  const [now, late] = [jump(0), jump(95)];
  assert.equal(late.movedAt - now.movedAt, 5, 'pierwsza klatka po 95 ms jest szósta');
  assert.ok(Math.abs(late.top - now.top) < 0.05 * now.top, `skok ${now.top.toFixed(1)} i ${late.top.toFixed(1)}`);
});
