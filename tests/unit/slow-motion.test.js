// Testy zwolnienia po ostatnim ciosie (E18-03): ile czasu walki mija, niezależnie od liczby klatek, i powrót do zwykłego tempa.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FIGHT_CONFIG } from '../../src/fight/fight-config.js';
import { createSlowMotion } from '../../src/fight/slow-motion.js';

const SETTINGS = FIGHT_CONFIG.finale.slow;
const { pace, holdS, returnS } = SETTINGS;
const near = (value, wanted, what) => assert.ok(Math.abs(value - wanted) < 1e-6, `${what}: ${value} zamiast ${wanted}`);

/** Czas walki po tylu sekundach gracza od ciosu, w klatkach tej długości. */
function played(seconds, frameMs) {
  const slow = createSlowMotion(SETTINGS);
  slow.start();
  let total = 0;
  for (let left = 1000 * seconds; left > 1e-9; left -= frameMs) total += slow.scale(Math.min(left, frameMs));
  return total / 1000;
}

test('bez ostatniego ciosu czas walki to czas gracza, a po nim płynie wolniej i wraca do zwykłego', () => {
  const slow = createSlowMotion(SETTINGS);
  assert.equal(slow.scale(16.7), 16.7);
  slow.start();
  near(slow.scale(1000 * holdS), 1000 * pace * holdS, 'zwolnienie');
  near(slow.scale(1000 * returnS), 500 * (1 + pace) * returnS, 'powrót: średnio w połowie drogi do zwykłego tempa');
  assert.equal(slow.scale(16.7), 16.7);
  assert.ok(pace > 0 && pace < 1);
});

test('tempo klatek nic nie zmienia, także gdy jedna klatka obejmuje całe zwolnienie', () => {
  for (const seconds of [0.3, holdS + 0.5 * returnS, holdS + returnS + 1]) {
    const smooth = played(seconds, 1);
    for (const frameMs of [1000 / 144, 1000 / 60, 100, 5000]) near(played(seconds, frameMs), smooth, `${seconds} s w klatkach ${frameMs} ms`);
  }
});

test('tempo nigdy nie jest szybsze od zwykłego i po zwolnieniu tylko rośnie', () => {
  const slow = createSlowMotion(SETTINGS);
  slow.start();
  let last = 0;
  for (let i = 0; i < 100 * (holdS + returnS) + 5; i += 1) {
    const share = slow.scale(10) / 10;
    assert.ok(share >= last - 1e-9 && share <= 1 + 1e-9, `klatka ${i}: ${share}`);
    last = share;
  }
  near(last, 1, 'na końcu');
});

test('cofnięty cios od razu przywraca zwykłe tempo, a następny zaczyna zwolnienie od nowa', () => {
  const slow = createSlowMotion(SETTINGS);
  slow.start();
  slow.scale(200);
  slow.stop();
  assert.equal(slow.scale(50), 50);
  slow.start();
  slow.scale(500 * holdS);
  slow.start();
  near(slow.scale(1000 * holdS), 1000 * pace * holdS, 'drugi ostatni cios');
});
