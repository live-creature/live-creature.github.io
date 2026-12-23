// Opóźnienie zamiarów hosta (E17-04). Gość widzi walkę później niż host i jego zamiary dochodzą później, więc ten sam gracz
// po stronie hosta zdąży zrobić więcej: na łączu komórkowym bot hosta wygrywał z takim samym botem gościa 68% rund. Host
// czeka więc ze swoimi zamiarami tyle, ile trwa droga do gościa i z powrotem.
// Bufora lustra (mirror.delayMs) to nie wyrównuje: czekanie dłuższe o niego dało jeszcze 4 punkty, a byłoby je czuć w każdym
// ruchu, także na dobrym Wi-Fi, na którym przewagi nie widać.
// Zamiar niesie chwilę naciśnięcia tak jak u gościa (K-6, seenAt), więc działa na ciało, które gracz widział. Bez DOM.

import { FIGHT_CONFIG } from './fight-config.js';

/**
 * @param {Pick<ReturnType<typeof import('./match.js').createMatch>, 'act' | 'time'>} match
 * @param {typeof FIGHT_CONFIG} [config]
 * @returns {{
 *   act: (index: number, intent: import('./controls.js').Intent) => boolean,
 *   update: (elapsedMs: number) => void,
 *   setTrip: (ms: number) => void,
 * }} act — jak w meczu, ale zadziała później, więc zawsze oddaje false, jak lustro; że zawodnik ruszył, mówi onMove;
 *   update — klatka hosta, przed match.update: oddaje meczowi zamiary, na które przyszła pora; setTrip — ile trwa teraz
 *   droga do gościa i z powrotem
 */
export function createIntentDelay(match, config = FIGHT_CONFIG) {
  const waiting = []; // { due, index, intent } w kolejności naciśnięć
  let now = 0;
  let delayMs = 0;

  return {
    act(index, intent) {
      // Krótsza droga nie pozwala wyprzedzić zamiaru, który już czeka: obrona puszczona przed naciśnięciem trwałaby dalej.
      const due = Math.max(now + delayMs, waiting.at(-1)?.due ?? 0);
      waiting.push({ due, index, intent: { ...intent, seenAt: match.time() } });
      return false;
    },
    update(elapsedMs) {
      now += elapsedMs;
      while (waiting.length > 0 && waiting[0].due <= now) {
        const { index, intent } = waiting.shift();
        match.act(index, intent);
      }
    },
    setTrip(ms) {
      delayMs = Math.min(ms, config.fairness.maxDelayMs);
    },
  };
}
