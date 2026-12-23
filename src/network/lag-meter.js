// Pomiar drogi do gościa z par ping → pong (E17-04). Po co osobno od kolejki kanału: `bufferedAmount` widzi tylko to, co
// jeszcze nie wyszło, a ok. 12 KB może być już w drodze. Na wolnym łączu to ponad sekunda starego obrazu, o której nadawca
// nie wie; mówi mu o niej dopiero odpowiedź, która nie wraca. Z tych samych par wiadomo też, jak stary jest najnowszy
// obraz, który gość na pewno dostał: kanał jest uporządkowany, więc odpowiedź przychodzi przed wszystkim, co gość zrobił
// po nim. Bez DOM i bez zegara: czas podaje wołający, w ms.

const TRIPS = 31; // w walce to ostatnia sekunda

/**
 * @returns {{
 *   start: (now: number) => number,
 *   answer: (seq: number, now: number) => void,
 *   lagMs: (now: number) => number,
 *   answeredMs: (now: number) => number,
 *   tripMs: () => number | null,
 * }} start — numer następnego pinga, wysyłanego teraz; answer — teraz przyszedł pong o tym numerze (nieznany nic nie zmienia);
 *   lagMs — jak długo najstarszy ping czeka na odpowiedź, 0 — żaden nie czeka. Cały czas, a nie nadwyżka ponad najszybszą
 *   drogę: na łączu zatkanym od początku najszybsza zmierzona droga też jest wydłużona i ukrywałaby zator; answeredMs — jak
 *   dawno wyszedł najnowszy ping, na który jest odpowiedź, Infinity — nie ma jeszcze żadnej; tripMs — ile trwa droga do gościa i z powrotem: środkowa
 *   z ostatnich odpowiedzi, więc pojedyncze zacięcie jej nie zmienia; null — nie wiadomo
 */
export function createLagMeter() {
  const waiting = []; // pingi bez odpowiedzi, od najstarszego: { seq, at }
  let nextSeq = 0;
  let answeredAt = -Infinity;
  const trips = []; // ostatnie zmierzone drogi w ms, od najstarszej

  return {
    start(now) {
      waiting.push({ seq: nextSeq, at: now });
      nextSeq += 1;
      return nextSeq - 1;
    },
    answer(seq, now) {
      // Kanał jest uporządkowany, więc na pingi wcześniejsze od tego odpowiedź już nie przyjdzie.
      const answered = waiting.splice(0, waiting.findIndex((ping) => ping.seq === seq) + 1);
      if (answered.length === 0) return;
      answeredAt = answered.at(-1).at;
      trips.push(Math.max(0, now - answeredAt));
      if (trips.length > TRIPS) trips.shift();
    },
    lagMs: (now) => (waiting.length === 0 ? 0 : Math.max(0, now - waiting[0].at)),
    answeredMs: (now) => Math.max(0, now - answeredAt),
    tripMs: () => (trips.length === 0 ? null : [...trips].sort((a, b) => a - b)[trips.length >> 1]),
  };
}
