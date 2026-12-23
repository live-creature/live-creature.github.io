// Bramka zamiarów gościa (E17-01): sama bramka na ręcznym zegarze i to, co z zalewu zostaje w prawdziwej walce.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { APP_CONFIG } from '../../src/config/app-config.js';
import { createFightWorld } from '../../src/fight/fight-world.js';
import { ROSTER_NAMES } from '../../src/fight/roster-names.js';
import { rosterFighter } from '../../src/fight/roster.js';
import { createIntentGate } from '../../src/network/intent-gate.js';

const { intentsPerSecond, intentBurst } = APP_CONFIG.network;
const TAP = { type: 'tap', x: 0, y: 0, power: 0 };
const DASH = { type: 'dash', x: 0, y: 0 };
const PRESS = { type: 'guard', down: true };
const RELEASE = { type: 'guard', down: false };

function setup(options) {
  const clock = { ms: 5000 };
  const gate = createIntentGate({ ...options, now: () => clock.ms });
  const passed = (intent, count) => Array.from({ length: count }, () => gate(intent)).filter(Boolean).length;
  return { clock, gate, passed };
}

test('naraz przechodzi tylko zapas, a po przerwie znowu tyle samo — długa cisza go nie powiększa', () => {
  const { clock, passed } = setup();
  assert.equal(passed(TAP, 50), intentBurst);
  clock.ms += 60_000;
  assert.equal(passed(TAP, 50), intentBurst);
});

test('zalew przez 10 s: przechodzi zapas i tyle na sekundę, ile w ustawieniach', () => {
  const { clock, gate } = setup();
  let count = 0;
  for (let i = 0; i < 10_000; i += 1) {
    if (gate(TAP)) count += 1;
    clock.ms += 1;
  }
  assert.ok(Math.abs(count - (intentBurst + 10 * intentsPerSecond)) <= 1, `przeszło ${count}`);
});

test('zwykłe szybkie stukanie przechodzi całe, także gdy sieć dowozi je nierówno', () => {
  const { clock, gate } = setup();
  // 8 stuknięć na sekundę; co drugie dochodzi 120 ms później, prawie razem z następnym.
  for (let i = 0; i < 40; i += 1) {
    clock.ms = 5000 + i * 125 + (i % 2 === 0 ? 120 : 0);
    assert.equal(gate(TAP), true, `stuknięcie ${i}`);
  }
});

test('puszczenie obrony i każda zmiana marszu przechodzą także w zalewie', () => {
  const { gate, passed } = setup();
  for (const intent of [TAP, DASH, PRESS]) passed(intent, 100);
  for (const intent of [RELEASE, { type: 'walk', x: 1 }, { type: 'walk', x: 0 }, { type: 'walk', x: -0.5 }]) {
    for (let i = 0; i < 100; i += 1) assert.equal(gate(intent), true);
  }
});

test('każde działanie ma własny zapas: zalew stuknięć nie zabiera obrony ani szarży', () => {
  const { gate, passed } = setup();
  passed(TAP, 100);
  assert.equal(gate(PRESS), true);
  assert.equal(gate(DASH), true);
  assert.equal(gate(TAP), false);
});

test('cofnięty zegar nie blokuje bramki', () => {
  const { clock, gate, passed } = setup();
  passed(TAP, 100);
  clock.ms -= 3_600_000;
  assert.equal(gate(TAP), false);
  clock.ms += 1000;
  assert.equal(gate(TAP), true);
});

test('stuknięcia, które po zatorze doszły w jednej klatce, nie wyrzucają zawodnika z areny; bez bramki — tak', () => {
  const isThrownOut = (name, gate) => {
    const world = createFightWorld([rosterFighter(name)]);
    const [{ fighter, body, isOut }] = world.fighters;
    for (let i = 0; i < 60; i += 1) world.update(1000 / 60);
    // Naładowane do pełna, z boku: najgorszy przypadek dla stojącego.
    const tap = { type: 'tap', x: body.centerX() - 0.4 * fighter.size, y: body.centerY() + 0.1 * fighter.size, power: 1 };
    for (let i = 0; i < 8; i += 1) if (gate(tap)) world.act(0, tap);
    for (let i = 0; i < 120; i += 1) world.update(1000 / 60);
    return isOut();
  };
  for (const name of ROSTER_NAMES) {
    assert.equal(isThrownOut(name, () => true), true, `${name} bez bramki`);
    assert.equal(isThrownOut(name, setup().gate), false, `${name} z bramką`);
  }
});
