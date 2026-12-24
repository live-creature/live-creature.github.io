// Zwolnienie po ostatnim ciosie (E18-03): walka przez chwilę płynie wolniej, żeby było widać, co ją rozstrzygnęło.
// Zwalnia sam zegar świata, a nie fizyka: krok jest zawsze ten sam, tylko przychodzi rzadziej, więc wynik walki się nie
// zmienia. Gość widzi to samo bez osobnej wiadomości, bo pokazuje pozy hosta.
// Czysta logika bez DOM; parametry w fight-config.js (grupa finale).

/**
 * @param {{ pace: number, holdS: number, returnS: number }} settings tempo walki (część zwykłego), ile sekund na zegarze
 *   gracza trwa i przez ile wraca do zwykłego
 * @returns {{ start: () => void, stop: () => void, scale: (elapsedMs: number) => number }} start — ostatni cios padł; stop —
 *   od razu zwykłe tempo; scale — ile czasu walki przypada na tyle czasu gracza; wołane w każdej klatce, bo liczy czas
 */
export function createSlowMotion({ pace, holdS, returnS }) {
  const wholeS = holdS + returnS;
  let age = wholeS; // ile sekund na zegarze gracza minęło od ciosu; od wholeS tempo jest zwykłe

  /** Ile czasu walki mija przez pierwsze t sekund. Całka zamiast tempa klatki: podział czasu na klatki nic nie zmienia. */
  function played(t) {
    const back = Math.max(0, t - holdS);
    return pace * t + ((1 - pace) * back * back) / (2 * returnS);
  }

  return {
    start() {
      age = 0;
    },
    stop() {
      age = wholeS;
    },
    scale(elapsedMs) {
      if (age >= wholeS) return elapsedMs;
      const from = age;
      const to = from + elapsedMs / 1000;
      age = Math.min(wholeS, to);
      return 1000 * (played(age) - played(from) + (to - age));
    },
  };
}
