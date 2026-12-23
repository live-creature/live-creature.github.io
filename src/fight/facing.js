// Zwrot zawodnika (E16-06, D-35): w którą stronę patrzy rysunek i kiedy zawodnik odwraca się do przeciwnika.
// Odwrócenie to lustrzane odbicie ciała (body.turn), a na ekranie krótki obrót (fighter-body.js), więc wystarcza jeden
// widok postaci. Odwraca się tylko ten, kto stoi: w locie odbicie zmieniłoby stronę, w którą się obraca, a leżący
// przeskakiwałby z boku na bok. Musi mieć na to miejsce: odbita ręka, która pojawiłaby się w przeciwniku albo po drugiej
// stronie jego ręki, splatałaby oba ciała (pomiar E16-06: do 2,6% czasu walki), więc zwrot czeka, aż się rozsuną.
// Przeciwnik musi być wyraźnie po drugiej stronie, a po obrocie jest przerwa: bez tego zawodnicy zaczepieni o siebie
// w jednym miejscu migotaliby co krok.
// Liczy się to na krokach świata, więc zwrot nie zależy od liczby klatek. Bez DOM (D-16); parametry w fight-config.js
// (grupa turn).

import { FIGHT_CONFIG } from './fight-config.js';

/**
 * Strona, w którą patrzy narysowany zawodnik: ta, w którą oczy są przesunięte od środka tuszu swojej głowy.
 * @param {ReadonlyArray<{ strokes: ReadonlyArray<{ points: ArrayLike<number> }>, eyes: ReadonlyArray<{ x: number }> }>} chains
 *   łańcuchy opisu (K-5)
 * @param {typeof FIGHT_CONFIG} [config]
 * @returns {1 | -1} 1 — w prawo: także postać od przodu i bez oczu, której odbicie i tak wygląda prawie tak samo
 */
export function drawnFacing(chains, { turn } = FIGHT_CONFIG) {
  let lean = 0; // suma przesunięć oczu, każde w szerokościach swojej części
  for (const { strokes, eyes } of chains) {
    if (eyes.length === 0) continue;
    let [min, max] = [Infinity, -Infinity];
    for (const { points } of strokes) {
      for (let i = 0; i < points.length; i += 2) {
        min = Math.min(min, points[i]);
        max = Math.max(max, points[i]);
      }
    }
    if (!(max > min)) continue;
    for (const { x } of eyes) lean += (x - (min + max) / 2) / (max - min) / eyes.length;
  }
  return lean < -turn.eyeShift ? -1 : 1;
}

/**
 * @param {ReadonlyArray<{ fighter: import('./fighter-parser.js').Fighter,
 *   body: ReturnType<typeof import('./fighter-body.js').createFighterBody> }>} entries zawodnicy świata; sam na arenie
 *   patrzy tak, jak go narysowano
 * @param {(index: number) => boolean} canTurn czy odbite ciało tego zawodnika zmieści się obok drugiego (contacts.js)
 * @param {typeof FIGHT_CONFIG} [config]
 * @returns {{ reset: () => void, step: () => void }} reset — ciała postawiono na nowo: każdy od razu zwraca się do
 *   przeciwnika, bez obrotu na ekranie; step — początek kroku świata, przed krokiem ciał
 */
export function createFacing(entries, canTurn, { turn } = FIGHT_CONFIG) {
  const waits = entries.map(() => 0); // ile czasu zostało do następnego możliwego zwrotu
  let first = 0; // kto w tym kroku pierwszy sprawdza miejsce
  const isAway = (index, gap) => {
    const { fighter, body } = entries[index];
    const distance = entries[1 - index].body.centerX() - body.centerX();
    return distance * fighter.facing * body.facing() < -gap * body.size;
  };

  return {
    reset() {
      waits.fill(0);
      first = 0;
      if (entries.length < 2) return;
      for (let i = 0; i < 2; i += 1) if (isAway(i, 0)) entries[i].body.turn(0);
    },
    step() {
      if (entries.length < 2) return;
      // Gdy obaj chcą się odwrócić w jednym kroku, drugi mierzy miejsce obok już odbitego pierwszego. Pierwszeństwo idzie
      // więc na zmianę: kolejność zawodników nie może dawać przewagi (§3.6).
      first = 1 - first;
      for (let n = 0; n < 2; n += 1) {
        const i = n === 0 ? first : 1 - first;
        const { body } = entries[i];
        if (waits[i] > 0) waits[i] -= body.stepMs / 1000;
        if (waits[i] > 0 || !isAway(i, turn.gap)) continue;
        if (body.isStunned() || !body.grounded() || Math.abs(body.angle()) > turn.maxTilt) continue;
        waits[i] = canTurn(i) ? turn.waitS : turn.retryS;
        if (waits[i] === turn.waitS) body.turn(turn.showS);
      }
    },
  };
}
