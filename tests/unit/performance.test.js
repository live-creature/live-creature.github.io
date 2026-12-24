import { test } from 'node:test';
import assert from 'node:assert/strict';
import { APP_CONFIG } from '../../src/config/app-config.js';
import { createPerformanceMeter } from '../../src/utils/performance.js';

const FRAME_MS = 1000 / 60;

/** Okno z ręcznymi klatkami i zegarem: praca klatki to przesunięcie zegara w jej wywołaniu. */
function setup(config = {}) {
  let time = 0;
  let waiting = [];
  const listeners = [];
  const page = {
    requestAnimationFrame(callback) {
      waiting.push(callback);
      return 700 + waiting.length;
    },
    document: { addEventListener: (type, listener) => listeners.push([type, listener]) },
  };
  const meter = createPerformanceMeter({ config: { ...APP_CONFIG.performance, ...config }, now: () => time });
  return {
    page,
    meter,
    advance: (ms) => (time += ms),
    /** Klatka o czasie `at`: wszystkie czekające wywołania dostają ten sam czas, jak w przeglądarce. */
    frame(at) {
      time = Math.max(time, at);
      const callbacks = waiting;
      waiting = [];
      for (const callback of callbacks) callback(at);
    },
    /** Pętla, której każda klatka trwa workOf(numer) ms. */
    loop(workOf) {
      let index = 0;
      const run = () => {
        page.requestAnimationFrame(run);
        time += workOf(index);
        index += 1;
      };
      page.requestAnimationFrame(run);
    },
    returnToPage: () => listeners.filter(([type]) => type === 'visibilitychange').forEach(([, listener]) => listener()),
  };
}
const near = (value, expected, tolerance = 0.01) => assert.ok(Math.abs(value - expected) <= tolerance, `${value} zamiast ${expected}`);

test('wyłączony miernik niczego nie zbiera i nie rusza requestAnimationFrame', () => {
  const { page, meter } = setup();
  const original = page.requestAnimationFrame;
  meter.sent('pose', 300);
  meter.received('ping', 60);
  assert.equal(meter.report(), null);
  assert.equal(page.requestAnimationFrame, original);
});

test('pętla: praca, odstępy, klatki na sekundę i zgubione klatki', () => {
  const { page, meter, frame, loop } = setup();
  meter.start(page);
  // Sto klatek po 2 ms, a w nich dziesięć po 9 ms i jedna 40 ms — po niej obraz przychodzi o dwie klatki później.
  loop((i) => (i === 50 ? 40 : i % 10 === 0 ? 9 : 2));
  for (let i = 0; i < 100; i += 1) frame((i > 50 ? i + 2 : i) * FRAME_MS);
  const { frames } = meter.report();
  assert.equal(frames.count, 100);
  near(frames.work.median, 2);
  near(frames.work.p95, 9);
  near(frames.work.max, 40);
  near(frames.gap.median, FRAME_MS);
  near(frames.gap.max, 3 * FRAME_MS);
  near(frames.lateShare, 1 / 99, 1e-9);
  near(frames.perSecond, (1000 * 99) / (101 * FRAME_MS));
});

test('ekran 120 Hz, który gubi co drugą klatkę, wciąż ma 60 na sekundę: to nie spóźnienie', () => {
  const { page, meter, frame, loop } = setup();
  meter.start(page);
  loop(() => 1);
  let at = 0;
  for (let i = 0; i < 60; i += 1) frame((at += i % 2 === 0 ? FRAME_MS / 2 : FRAME_MS));
  assert.equal(meter.report().frames.lateShare, 0);
});

test('kilka pętli w jednej klatce to jedna klatka z sumą ich pracy', () => {
  const { page, meter, frame, loop } = setup();
  meter.start(page);
  loop(() => 3);
  loop(() => 4);
  for (let i = 0; i < 10; i += 1) frame(i * FRAME_MS);
  const { frames } = meter.report();
  assert.equal(frames.count, 10);
  near(frames.work.median, 7);
  near(frames.gap.max, FRAME_MS);
});

test('rysowanie na żądanie: jest praca, a odstępów nie ma, bo mówiłyby o palcu, a nie o płynności', () => {
  const { page, meter, frame, advance } = setup();
  meter.start(page);
  for (let i = 0; i < 5; i += 1) {
    page.requestAnimationFrame(() => advance(6));
    frame(i * 500);
  }
  const { frames } = meter.report();
  assert.equal(frames.count, 5);
  near(frames.work.median, 6);
  assert.equal(frames.gap, null);
  assert.equal(frames.perSecond, null);
  assert.equal(frames.lateShare, null);
});

test('powrót z ukrytej karty: przerwa nie jest zacięciem, a następne odstępy liczą się dalej', () => {
  const { page, meter, frame, loop, returnToPage } = setup();
  meter.start(page);
  loop(() => 1);
  for (let i = 0; i < 5; i += 1) frame(i * FRAME_MS);
  returnToPage();
  for (let i = 0; i < 5; i += 1) frame(30_000 + i * FRAME_MS);
  const { frames } = meter.report();
  assert.equal(frames.count, 10);
  near(frames.gap.max, FRAME_MS);
});

test('klatka z wyjątkiem też jest zmierzona, wyjątek idzie dalej, a numer prośby zostaje do odwołania', () => {
  const { page, meter, frame, advance } = setup();
  meter.start(page);
  const id = page.requestAnimationFrame(() => {
    advance(5);
    throw new Error('błąd pętli');
  });
  assert.equal(id, 701);
  assert.throws(() => frame(0), /błąd pętli/);
  near(meter.report().frames.work.max, 5);
  // Po błędzie prośba spoza klatki nie udaje pętli.
  page.requestAnimationFrame(() => {});
  frame(900);
  assert.equal(meter.report().frames.gap, null);
});

test('drugie włączenie nic nie zmienia: klatka liczy się raz, a dane zostają', () => {
  const { page, meter, frame, loop } = setup();
  meter.start(page);
  loop(() => 2);
  frame(0);
  meter.start(page);
  frame(FRAME_MS);
  const { frames } = meter.report();
  assert.equal(frames.count, 2);
  near(frames.work.max, 2);
});

test('wiadomości: osobno wysłane i odebrane, po typie, od najcięższego', () => {
  const { page, meter, advance } = setup();
  meter.start(page);
  for (let i = 0; i < 20; i += 1) {
    meter.sent('pose', 300);
    if (i % 5 === 0) meter.sent('ping', 60);
    meter.received('pong', 61);
    advance(100);
  }
  const { seconds, frames, out, in: incoming } = meter.report();
  near(seconds, 2);
  assert.equal(frames, null);
  assert.deepEqual(out.types, [
    { type: 'pose', messages: 20, bytes: 6000 },
    { type: 'ping', messages: 4, bytes: 240 },
  ]);
  assert.equal(out.messages, 24);
  assert.equal(out.bytes, 6240);
  near(out.messagesPerSecond, 12);
  near(out.bytesPerSecond, 3120);
  assert.deepEqual(incoming.types, [{ type: 'pong', messages: 20, bytes: 1220 }]);
});

test('najgorsza sekunda to okno, które sunie: zryw na granicy pełnych sekund liczy się w całości', () => {
  const { page, meter, advance } = setup();
  meter.start(page);
  advance(700);
  for (let i = 0; i < 6; i += 1) {
    meter.sent('stroke-points', 1000);
    advance(100);
  }
  advance(5000);
  meter.sent('stroke-points', 1000);
  const { out } = meter.report();
  assert.equal(out.peakBytes, 6000);
  assert.equal(out.bytes, 7000);
});

test('okno pomiaru: liczą się tylko ostatnie klatki i wiadomości', () => {
  const { page, meter, frame, loop, advance } = setup();
  meter.start(page);
  loop((i) => (i < 60 ? 12 : 2));
  meter.sent('snapshot', 50_000);
  for (let i = 0; i < 120; i += 1) frame(i * FRAME_MS);
  meter.sent('pose', 300);
  advance(10);
  const { seconds, frames, out } = meter.report(500);
  near(seconds, 0.5);
  near(frames.work.max, 2);
  assert.deepEqual(out.types, [{ type: 'pose', messages: 1, bytes: 300 }]);
});

test('pamięć ma koniec: najstarsze próbki przepadają, a tempo liczy się z czasu, który został', () => {
  const { page, meter, frame, loop, advance } = setup({ keptFrames: 50, keptMessages: 10 });
  meter.start(page);
  loop((i) => (i < 100 ? 12 : 2));
  for (let i = 0; i < 160; i += 1) frame(i * FRAME_MS);
  for (let i = 0; i < 40; i += 1) {
    advance(200);
    meter.sent('pose', 500);
  }
  const { frames, out } = meter.report();
  assert.equal(frames.count, 50);
  near(frames.work.max, 2);
  // Zostało 10 wiadomości z ostatnich 1,8 s: dalej 5 na sekundę (z najstarszą na samym początku okna — 5,6).
  assert.equal(out.messages, 10);
  near(out.messagesPerSecond, 10 / 1.8);
});
