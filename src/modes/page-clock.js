// Zegar strony (E7-00, E12-06): klatki i takty, które nie stają, gdy okna nie widać. Stworka liczy okno hosta (D-02),
// a przeglądarka w karcie w tle i w oknie całkiem zasłoniętym innym wstrzymuje requestAnimationFrame i zwalnia
// setInterval do jednego razu na sekundę. Stworek wtedy zamierał: polecenia gościa dochodziły i jego przyciski się
// zaznaczały, a obraz u gościa stał (zgłoszenie użytkownika 2026-12-17). Wątku w tle przeglądarka nie usypia, więc
// przy ukrytej stronie to on podaje takt.
// Wątek działa tylko wtedy, gdy strony nie widać i ktoś czeka na klatkę albo takt. Przy widocznej stronie wszystko
// idzie jak dotąd, w rytmie ekranu.

// Takt w tle: 30 razy na sekundę wystarcza fizyce (krok stały, creature-config.js) i pozom dla gościa.
const TICK_MS = 33;
const TICKER_SOURCE = `setInterval(() => postMessage(0), ${TICK_MS});`;

/** Wątek w tle, który co TICK_MS woła callback; zwraca zatrzymanie. Bez wątków zostaje zwolniony setInterval. */
function startTicker(callback) {
  try {
    const url = URL.createObjectURL(new Blob([TICKER_SOURCE], { type: 'text/javascript' }));
    const worker = new Worker(url);
    URL.revokeObjectURL(url);
    worker.onmessage = callback;
    return () => worker.terminate();
  } catch {
    const id = setInterval(callback, TICK_MS);
    return () => clearInterval(id);
  }
}

/**
 * @param {{
 *   page?: Pick<Document, 'visibilityState' | 'addEventListener'>,
 *   frames?: { request: (callback: (time: number) => void) => number, cancel: (id: number) => void },
 *   timers?: { set: (callback: () => void, ms: number) => unknown, clear: (id: any) => void },
 *   now?: () => number,
 *   ticker?: (callback: () => void) => () => void,
 * }} [environment] przeglądarka; w testach atrapy
 * @returns {{
 *   every: (ms: number, callback: () => void) => () => void,
 *   nextFrame: (callback: (time: number) => void) => () => void,
 * }} every — takt co ms, nextFrame — jedna najbliższa klatka z czasem strony; oba zwracają odwołanie
 */
export function createPageClock({
  page = document,
  frames = { request: (callback) => requestAnimationFrame(callback), cancel: (id) => cancelAnimationFrame(id) },
  timers = { set: (callback, ms) => setInterval(callback, ms), clear: (id) => clearInterval(id) },
  now = () => performance.now(),
  ticker = startTicker,
} = {}) {
  const waiting = new Set(); // klatki, na które ktoś czeka
  const beats = new Set(); // takty every
  let stopTicker = null;

  const hidden = () => page.visibilityState === 'hidden';

  /** Wątek w tle działa dokładnie wtedy, gdy jest potrzebny. */
  function tune() {
    const needed = hidden() && waiting.size + beats.size > 0;
    if (needed && stopTicker === null) stopTicker = ticker(onTick);
    else if (!needed && stopTicker !== null) {
      stopTicker();
      stopTicker = null;
    }
  }

  function onTick() {
    const time = now();
    for (const beat of [...beats]) beat(time);
    // Klatka zwykle od razu prosi o następną: ta czeka na kolejny takt.
    for (const run of [...waiting]) run(time);
    tune(); // ostatnia klatka bez następnej: nikt już nie czeka, więc wątek staje
  }

  page.addEventListener('visibilitychange', tune);

  return {
    every(ms, callback) {
      let last = now();
      const beat = (time) => {
        // Zapas ćwierci taktu: wątek drży o milisekundy, a takt pominięty o włos czekałby na następny (pomiar: pozy szły
        // 10 zamiast 15 razy na sekundę).
        if (time - last < ms - TICK_MS / 4) return;
        last = time;
        callback();
      };
      const id = timers.set(() => {
        // Przy ukrytej stronie takt podaje wątek, a zwolniony zegar przeglądarki tylko by go dublował.
        if (stopTicker !== null) return;
        last = now();
        callback();
      }, ms);
      beats.add(beat);
      tune();
      return () => {
        timers.clear(id);
        beats.delete(beat);
        tune();
      };
    },
    nextFrame(callback) {
      const finish = () => {
        frames.cancel(id);
        waiting.delete(run);
      };
      const run = (time) => {
        if (!waiting.has(run)) return;
        finish();
        callback(time);
      };
      const id = frames.request(run);
      waiting.add(run);
      tune();
      return () => {
        finish();
        tune();
      };
    },
  };
}
