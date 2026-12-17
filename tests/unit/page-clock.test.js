// Testy zegara strony (E12-06): przy widocznej stronie klatki ekranu i zwykły takt, przy ukrytej — takt wątku w tle;
// odwołania, brak podwójnych wywołań i wątek tylko wtedy, gdy jest potrzebny.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createPageClock } from '../../src/modes/page-clock.js';

/** Atrapa przeglądarki: klatki, zegar, widoczność i wątek ruszane ręcznie. */
function setup() {
  const state = { time: 1000, tick: null, started: 0, stopped: 0 };
  const requested = new Map();
  const intervals = new Map();
  let nextId = 1;
  let onVisibility = () => {};
  const page = { visibilityState: 'visible', addEventListener: (type, listener) => (onVisibility = listener) };
  const clock = createPageClock({
    page,
    frames: {
      request: (callback) => {
        requested.set(nextId, callback);
        return nextId++;
      },
      cancel: (id) => requested.delete(id),
    },
    timers: {
      set: (callback, ms) => {
        intervals.set(nextId, { callback, ms });
        return nextId++;
      },
      clear: (id) => intervals.delete(id),
    },
    now: () => state.time,
    ticker: (callback) => {
      state.started += 1;
      state.tick = callback;
      return () => {
        state.stopped += 1;
        state.tick = null;
      };
    },
  });
  return {
    clock,
    state,
    requested,
    intervals,
    show(visible) {
      page.visibilityState = visible ? 'visible' : 'hidden';
      onVisibility();
    },
    /** Klatka ekranu: przeglądarka woła wszystkie czekające. */
    paint() {
      for (const [id, callback] of [...requested]) {
        requested.delete(id);
        callback(state.time);
      }
    },
    tick(ms = 33) {
      state.time += ms;
      state.tick?.();
    },
  };
}

test('widoczna strona: klatki idą z ekranu, takt z zegara, a wątku w tle nie ma', () => {
  const { clock, state, intervals, paint } = setup();
  const times = [];
  clock.nextFrame((time) => times.push(time));
  paint();
  paint();
  assert.deepEqual(times, [1000], 'jedna prośba to jedna klatka');
  let beats = 0;
  clock.every(66, () => (beats += 1));
  const [{ callback, ms }] = intervals.values();
  assert.equal(ms, 66);
  callback();
  assert.equal(beats, 1);
  assert.equal(state.started, 0);
});

test('ukryta strona: pętla klatek idzie dalej taktem wątku, także gdy prosi o następną klatkę w trakcie', () => {
  const { clock, state, show, tick, requested } = setup();
  const times = [];
  const loop = (time) => {
    times.push(time);
    clock.nextFrame(loop);
  };
  clock.nextFrame(loop);
  show(false);
  assert.equal(state.started, 1);
  tick();
  tick();
  tick();
  assert.deepEqual(times, [1033, 1066, 1099]);
  assert.equal(requested.size, 1, 'czeka jedna klatka, a nie po jednej z każdego taktu');
  // Powrót: wątek staje, a pętla wraca do ekranu bez podwójnej klatki.
  show(true);
  assert.equal(state.stopped, 1);
  tick();
  assert.equal(times.length, 3);
});

test('po powrocie na ekran klatka przychodzi raz, z ekranu', () => {
  const { clock, show, paint } = setup();
  let frames = 0;
  clock.nextFrame(() => (frames += 1));
  show(false);
  show(true);
  paint();
  paint();
  assert.equal(frames, 1);
});

test('ukryta strona: takt co zadany czas z wątku, a zwolniony zegar przeglądarki go nie dubluje', () => {
  const { clock, state, show, tick, intervals } = setup();
  const at = [];
  clock.every(66, () => at.push(state.time));
  show(false);
  for (let i = 0; i < 6; i += 1) tick();
  assert.deepEqual(at, [1066, 1132, 1198]);
  for (const { callback } of intervals.values()) callback();
  assert.equal(at.length, 3);
});

test('ukryta strona: po ostatniej klatce, gdy nikt nie prosi o następną, wątek staje', () => {
  const { clock, state, show, tick } = setup();
  let frames = 0;
  clock.nextFrame(() => (frames += 1));
  show(false);
  assert.equal(state.started, 1);
  tick();
  assert.equal(frames, 1);
  assert.equal(state.stopped, 1);
});

test('odwołanie: klatka i takt nie przychodzą, a wątek staje, gdy nikt nie czeka', () => {
  const { clock, state, show, tick, requested, intervals } = setup();
  let calls = 0;
  show(false);
  assert.equal(state.started, 0, 'nikt nie czeka');
  const cancelFrame = clock.nextFrame(() => (calls += 1));
  const cancelBeat = clock.every(66, () => (calls += 1));
  assert.equal(state.started, 1);
  cancelFrame();
  assert.equal(state.stopped, 0);
  cancelBeat();
  assert.equal(state.stopped, 1);
  tick(500);
  assert.equal(calls, 0);
  assert.equal(requested.size + intervals.size, 0);
});
