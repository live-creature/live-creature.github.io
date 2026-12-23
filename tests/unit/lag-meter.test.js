// Pomiar drogi do gościa (E17-04): jak długo czeka najstarszy ping bez odpowiedzi i jak stare jest to, co gość już dostał.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createLagMeter } from '../../src/network/lag-meter.js';

test('opóźnienie rośnie od najstarszego pinga bez odpowiedzi, a odpowiedź przesuwa je na następny', () => {
  const lag = createLagMeter();
  assert.equal(lag.lagMs(1000), 0, 'nic nie wyszło');
  const seqs = [1000, 1033, 1066].map((now) => lag.start(now));
  assert.deepEqual(seqs, [0, 1, 2]);
  assert.equal(lag.lagMs(1100), 100);
  lag.answer(0, 1050);
  assert.equal(lag.lagMs(1100), 67);
  lag.answer(2, 1050); // kanał jest uporządkowany: na wcześniejszy odpowiedź już nie przyjdzie
  assert.equal(lag.lagMs(1500), 0);
});

test('odpowiedź bez pytania i powtórzona nic nie zmienia, a zegar cofnięty nie daje ujemnego opóźnienia', () => {
  const lag = createLagMeter();
  const first = lag.start(1000);
  lag.answer(7, 1050);
  assert.equal(lag.lagMs(1200), 200);
  lag.answer(first, 1050);
  lag.start(1300);
  lag.answer(first, 1050);
  assert.equal(lag.lagMs(1350), 50);
  assert.equal(lag.lagMs(900), 0);
});

test('answeredMs: wiek najnowszego potwierdzonego pinga; bez odpowiedzi nieskończony, a obca i powtórzona go nie zmienia', () => {
  const lag = createLagMeter();
  assert.equal(lag.answeredMs(1000), Infinity);
  const [first, second] = [1000, 1033].map((now) => lag.start(now));
  assert.equal(lag.answeredMs(1050), Infinity, 'wysłany to jeszcze nie dostarczony');
  lag.answer(7, 1050);
  assert.equal(lag.answeredMs(1050), Infinity);
  lag.answer(second, 1050);
  assert.equal(lag.answeredMs(1100), 67);
  lag.answer(first, 1050);
  assert.equal(lag.answeredMs(1100), 67, 'spóźniona odpowiedź nie cofa pomiaru');
  assert.equal(lag.answeredMs(900), 0);
});

test('tripMs: środkowa z ostatnich dróg; zacięcie jej nie zmienia, a trwała zmiana łącza — tak', () => {
  const lag = createLagMeter();
  let now = 0;
  const send = (count, trip) => {
    for (let i = 0; i < count; i += 1) {
      now += 1000;
      lag.answer(lag.start(now), now + trip);
    }
  };
  assert.equal(lag.tripMs(), null);
  lag.start(0);
  assert.equal(lag.tripMs(), null, 'bez odpowiedzi nie wiadomo');
  send(20, 40);
  assert.equal(lag.tripMs(), 40);
  send(5, 700);
  assert.equal(lag.tripMs(), 40);
  send(40, 90);
  assert.equal(lag.tripMs(), 90, 'dawne pomiary wypadają');
  lag.answer(999, now + 5000);
  assert.equal(lag.tripMs(), 90, 'odpowiedź bez pytania');
});
