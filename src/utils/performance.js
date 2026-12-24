// Miernik wydajności (E19-01): czas klatek i ruch w sieci, w obu trybach. Działa tylko w trybie diagnostycznym (`?debug`,
// §4.3 — włącza go app.js); wyłączony niczego nie zbiera, a pętli animacji w ogóle nie dotyka.
//
// Klatki mierzy jedno miejsce: requestAnimationFrame strony, podane w start(). Pętle stworka, lustra, walki i kartki nic
// o mierniku nie wiedzą, więc pomiar nie zmienia ich API ani kosztu, gdy jest wyłączony. Dwie liczby mówią co innego:
// `work` — ile trwał kod klatki, `gap` — co ile klatki naprawdę szły. Długie odstępy przy krótkim kodzie znaczą, że nie
// nadąża przeglądarka albo karta graficzna, a nie skrypt.
// Wiadomości zgłasza network.js: po typie K-2, w bajtach ramek kanału danych (bez narzutu WebRTC).

import { APP_CONFIG } from '../config/app-config.js';

const PEAK_WINDOW_MS = 1000;

/**
 * Ostatnie próbki w kolumnach liczb o stałej długości: dopisanie próbki nie tworzy obiektów, więc pomiar sam nie dokłada
 * klatce pracy dla odśmiecania. Pierwsza kolumna to chwila próbki, niemalejąca.
 * @param {number} capacity ile próbek pamiętać; dalsza zastępuje najstarszą
 * @param {number} columnCount
 */
function createSamples(capacity, columnCount) {
  const columns = Array.from({ length: columnCount }, () => new Float64Array(capacity));
  let count = 0;
  return {
    columns,
    isEmpty: () => count === 0,
    /** Miejsce ostatniej próbki w kolumnach. */
    last: () => (count - 1) % capacity,
    /** Miejsce na nową próbkę. */
    next() {
      count += 1;
      return (count - 1) % capacity;
    },
    /** Miejsca próbek nie wcześniejszych niż `from`, od najstarszej. */
    since(from) {
      const places = [];
      const oldest = Math.max(0, count - capacity);
      for (let i = count - 1; i >= oldest && columns[0][i % capacity] >= from; i -= 1) places.push(i % capacity);
      return places.reverse();
    },
    /** Od kiedy próbki są kompletne: chwila najstarszej, gdy starsze już przepadły. */
    completeFrom: () => (count > capacity ? columns[0][count % capacity] : -Infinity),
  };
}

/**
 * @typedef {{ median: number, p95: number, max: number }} Spread w milisekundach
 * @param {number[]} values
 * @returns {Spread | null} null — brak wartości
 */
function spreadOf(values) {
  if (values.length === 0) return null;
  const sorted = Float64Array.from(values).sort();
  const at = (share) => sorted[Math.min(sorted.length - 1, Math.floor(share * sorted.length))];
  return { median: at(0.5), p95: at(0.95), max: sorted[sorted.length - 1] };
}

/**
 * @typedef {{
 *   count: number,
 *   perSecond: number | null,
 *   lateShare: number | null,
 *   work: Spread,
 *   gap: Spread | null,
 * }} FrameReport
 *   count — ile klatek coś liczyło; work — kod wszystkich pętli w jednej klatce; gap — odstęp klatek pętli, która chodzi
 *   bez przerwy: perSecond — klatki na sekundę z tych odstępów, lateShare — jaka część przyszła za późno (lateFrameMs);
 *   null — były same klatki na żądanie (rysowanie na kartce)
 * @typedef {{
 *   messages: number,
 *   bytes: number,
 *   messagesPerSecond: number,
 *   bytesPerSecond: number,
 *   peakBytes: number,
 *   types: Array<{ type: string, messages: number, bytes: number }>,
 * }} TrafficReport
 *   peakBytes — najwięcej bajtów w dowolnej sekundzie; types — od typu, który zajął najwięcej
 * @typedef {{ seconds: number, frames: FrameReport | null, out: TrafficReport, in: TrafficReport }} PerformanceReport
 *   seconds — ile czasu obejmuje; frames — null, gdy w tym czasie nic się nie rysowało
 */

/**
 * @param {{ config?: typeof APP_CONFIG.performance, now?: () => number }} [options] now — zegar strony w ms, ten sam co
 *   czas klatek (w testach sterowany ręcznie)
 */
export function createPerformanceMeter({ config = APP_CONFIG.performance, now = () => performance.now() } = {}) {
  let startedAt = null; // null — wyłączony
  let frames = null;
  let traffic = null;
  /** typ i kierunek wiadomości → numer w kolumnie próbek */
  const kinds = [];
  let isInFrame = false;
  let isResumed = false;

  function addFrame(time, work, isLoop) {
    const [at, works, gaps] = frames.columns;
    const previous = frames.isEmpty() ? NaN : at[frames.last()];
    // Kilka pętli i przerysowań w jednej klatce ma ten sam czas: to wspólny budżet, więc ich praca się sumuje.
    if (time === previous) {
      works[frames.last()] += work;
      return;
    }
    const place = frames.next();
    at[place] = time;
    works[place] = work;
    gaps[place] = isLoop && !isResumed ? time - previous : NaN;
    isResumed = false;
  }

  function watchFrames(page) {
    const request = page.requestAnimationFrame.bind(page);
    page.requestAnimationFrame = (callback) => {
      // Pętla prosi o następną klatkę w środku bieżącej. Prośba spoza klatki to rysowanie na żądanie: odstęp od poprzedniej
      // mówi wtedy, kiedy użytkownik ruszył palcem, a nie czy strona nadąża.
      const isLoop = isInFrame;
      return request((time) => {
        const from = now();
        isInFrame = true;
        try {
          callback(time);
        } finally {
          isInFrame = false;
          addFrame(time, now() - from, isLoop);
        }
      });
    };
    // Ukryta strona nie dostaje klatek, więc pierwszy odstęp po powrocie to przerwa, a nie zacięcie.
    page.document.addEventListener('visibilitychange', () => {
      isResumed = true;
    });
  }

  function addMessage(direction, type, bytes) {
    if (startedAt === null) return;
    let kind = kinds.findIndex((known) => known.type === type && known.direction === direction);
    if (kind < 0) kind = kinds.push({ type, direction }) - 1;
    const [at, kindOf, sizes] = traffic.columns;
    const place = traffic.next();
    at[place] = now();
    kindOf[place] = kind;
    sizes[place] = bytes;
  }

  function reportFrames(from) {
    const [, works, gaps] = frames.columns;
    const places = frames.since(from);
    if (places.length === 0) return null;
    const running = places.map((place) => gaps[place]).filter((gap) => !Number.isNaN(gap));
    const total = running.reduce((sum, gap) => sum + gap, 0);
    return {
      count: places.length,
      perSecond: total > 0 ? (1000 * running.length) / total : null,
      lateShare: running.length > 0 ? running.filter((gap) => gap > config.lateFrameMs).length / running.length : null,
      work: spreadOf(places.map((place) => works[place])),
      gap: spreadOf(running),
    };
  }

  function reportTraffic(direction, from, end) {
    const [at, kindOf, sizes] = traffic.columns;
    const places = traffic.since(from).filter((place) => kinds[kindOf[place]].direction === direction);
    const types = new Map();
    let [bytes, peakBytes, second, oldest] = [0, 0, 0, 0];
    for (const place of places) {
      const { type } = kinds[kindOf[place]];
      const entry = types.get(type) ?? { type, messages: 0, bytes: 0 };
      entry.messages += 1;
      entry.bytes += sizes[place];
      types.set(type, entry);
      bytes += sizes[place];
      // Okno jednej sekundy sunie za każdą wiadomością, więc szczyt nie zależy od tego, gdzie wypadła granica sekundy.
      second += sizes[place];
      while (at[places[oldest]] <= at[place] - PEAK_WINDOW_MS) {
        second -= sizes[places[oldest]];
        oldest += 1;
      }
      peakBytes = Math.max(peakBytes, second);
    }
    const seconds = Math.max(end - from, PEAK_WINDOW_MS) / 1000;
    return {
      messages: places.length,
      bytes,
      messagesPerSecond: places.length / seconds,
      bytesPerSecond: bytes / seconds,
      peakBytes,
      types: [...types.values()].sort((a, b) => b.bytes - a.bytes),
    };
  }

  return {
    /**
     * Włącza pomiar do końca życia strony; kolejne wywołanie nic nie zmienia, bo każda klatka liczyłaby się dwa razy.
     * @param {{ requestAnimationFrame: (callback: (time: number) => void) => number,
     *   document: Pick<Document, 'addEventListener'> }} page okno strony
     */
    start(page) {
      if (startedAt !== null) return;
      startedAt = now();
      frames = createSamples(config.keptFrames, 3);
      traffic = createSamples(config.keptMessages, 3);
      watchFrames(page);
    },
    /** Wysłana wiadomość K-2; bytes — razem ze wszystkimi ramkami, na które się podzieliła. */
    sent: (type, bytes) => addMessage('out', type, bytes),
    /** Odebrana wiadomość K-2, liczona jak wysłana. */
    received: (type, bytes) => addMessage('in', type, bytes),
    /**
     * @param {number} [windowMs] ile ostatnich milisekund; bez tego — wszystko, co miernik pamięta
     * @returns {PerformanceReport | null} null — miernik wyłączony
     */
    report(windowMs = Infinity) {
      if (startedAt === null) return null;
      const end = now();
      const from = Math.max(startedAt, end - windowMs);
      const trafficFrom = Math.max(from, traffic.completeFrom());
      return {
        seconds: (end - from) / 1000,
        frames: reportFrames(from),
        out: reportTraffic('out', trafficFrom, end),
        in: reportTraffic('in', trafficFrom, end),
      };
    },
  };
}

/** Wspólny miernik strony. */
export const performanceMeter = createPerformanceMeter();
