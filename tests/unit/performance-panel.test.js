// Pasek odczytu z trybu `?debug` (E19-01): liczby na ekranie i treść raportu. Wygląd, miejsce na ekranie i samo kopiowanie
// sprawdza tests/browser/debug.json.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createPerformanceMeter } from '../../src/utils/performance.js';
import { readingOf, reportText } from '../../src/ui/performance-panel.js';

const CONFIG = { lateFrameMs: 25, keptFrames: 100, keptMessages: 100 };

/** Prawdziwy miernik na atrapie strony: klatki i czas podaje test. */
function setup() {
  let [time, waiting] = [0, []];
  const page = {
    requestAnimationFrame: (callback) => waiting.push(callback),
    document: { addEventListener() {} },
  };
  const meter = createPerformanceMeter({ config: CONFIG, now: () => time });
  meter.start(page);
  return {
    meter,
    page,
    sleep: (ms) => (time += ms),
    /** Klatka po `gapMs` od poprzedniej: wołane jest wszystko, co o nią poprosiło. */
    frame(gapMs) {
      time += gapMs;
      const callbacks = waiting;
      waiting = [];
      const at = time;
      for (const callback of callbacks) callback(at);
    },
  };
}

test('pętla animacji: klatki na sekundę, czas kodu z p95 i ruch w KiB/s', () => {
  const { meter, page, sleep, frame } = setup();
  // Kod klatki trwa 2 ms, a w co dziesiątej — 8 ms: mediana by tego nie pokazała.
  let count = 0;
  const loop = () => {
    page.requestAnimationFrame(loop);
    count += 1;
    sleep(count % 10 === 0 ? 8 : 2);
  };
  page.requestAnimationFrame(loop);
  for (let i = 0; i < 60; i += 1) frame(20 - (i > 0 && i % 10 === 0 ? 8 : i > 0 ? 2 : 0));
  meter.sent('pose', 3 * 1024);
  meter.received('ping', 512);
  const report = meter.report();
  const reading = readingOf(report);
  assert.equal(reading.fps, '50');
  assert.equal(reading.work, '8.0');
  assert.equal(reading.out, (3 / report.seconds).toFixed(1));
  assert.equal(reading.in, (0.5 / report.seconds).toFixed(1));
});

test('samo rysowanie na żądanie ma czas kodu, ale nie ma klatek na sekundę; bez rysowania są kreski', () => {
  const { meter, page, sleep, frame } = setup();
  assert.deepEqual(readingOf(meter.report()), { fps: '–', work: '–', out: '0.0', in: '0.0' });
  for (let i = 0; i < 3; i += 1) {
    page.requestAnimationFrame(() => sleep(1.26));
    frame(50);
  }
  assert.deepEqual(readingOf(meter.report()), { fps: '–', work: '1.3', out: '0.0', in: '0.0' });
});

test('raport to JSON z liczbami skróconymi do trzech miejsc; braki urządzenia znikają, a braki pomiaru zostają', () => {
  const types = [{ type: 'pose', messages: 3, bytes: 900 }];
  const text = reportText({
    version: '8cc7b443',
    device: { cores: 8, memoryGiB: undefined },
    recent: { frames: null, out: { bytes: 123_456, bytesPerSecond: 1234.56789, types } },
    whole: { frames: { lateShare: 0.004_21 } },
  });
  assert.deepEqual(JSON.parse(text), {
    version: '8cc7b443',
    device: { cores: 8 },
    recent: { frames: null, out: { bytes: 123_456, bytesPerSecond: 1234.568, types } },
    whole: { frames: { lateShare: 0.004 } },
  });
});
