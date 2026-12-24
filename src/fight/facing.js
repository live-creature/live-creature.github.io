// Zwrot zawodnika (E16-06, D-35): w którą stronę patrzy rysunek i kiedy zawodnik odwraca się do przeciwnika.
// Odwrócenie to lustrzane odbicie ciała (body.turn), a na ekranie krótki obrót (fighter-body.js), więc wystarcza jeden
// widok postaci. Odwraca się tylko ten, kto stoi: w locie odbicie zmieniłoby stronę, w którą się obraca, a leżący
// przeskakiwałby z boku na bok. Musi mieć na to miejsce: odbita ręka, która pojawiłaby się w przeciwniku albo po drugiej
// stronie jego ręki, splatałaby oba ciała (pomiar E16-06: do 2,6% czasu walki), a przy krawędzi mogłaby wejść w platformę,
// więc zwrot czeka, aż miejsce się zrobi.
// Przeciwnik musi być wyraźnie po drugiej stronie, a po obrocie jest przerwa: bez tego zawodnicy zaczepieni o siebie
// w jednym miejscu migotaliby co krok.
// Liczy się to na krokach świata, więc zwrot nie zależy od liczby klatek. Bez DOM (D-16); parametry w fight-config.js
// (grupa turn).

import { FIGHT_CONFIG } from './fight-config.js';

/** Od lewego do prawego brzegu tuszu podanych części; bez tuszu min jest większe od max. */
function spanOf(chains) {
  let [min, max] = [Infinity, -Infinity];
  for (const { strokes } of chains) {
    for (const { points } of strokes) {
      for (let i = 0; i < points.length; i += 2) {
        min = Math.min(min, points[i]);
        max = Math.max(max, points[i]);
      }
    }
  }
  return { min, max };
}

/** Suma przesunięć oczu od środka tuszu swojej części, każde w jej szerokościach. */
function eyeLean(chains) {
  let lean = 0;
  for (const chain of chains) {
    if (chain.eyes.length === 0) continue;
    const { min, max } = spanOf([chain]);
    if (!(max > min)) continue;
    for (const { x } of chain.eyes) lean += (x - (min + max) / 2) / (max - min) / chain.eyes.length;
  }
  return lean;
}

/**
 * Strona, w którą patrzy narysowany zawodnik. Rozstrzyga pierwsza wyraźna wskazówka: oczy przesunięte w głowie, głowa
 * wysunięta przed tułów (zwierzę na czterech nogach), a na końcu kończyny, które z jednej strony sięgają dalej. Bez tych
 * dwóch ostatnich jednoręki z ręką po lewej stał do przeciwnika plecami i nie miał czym trafić (E18-01).
 * @param {ReadonlyArray<{ role: string, strokes: ReadonlyArray<{ points: ArrayLike<number> }>,
 *   eyes: ReadonlyArray<{ x: number }> }>} chains łańcuchy opisu (K-5)
 * @param {number} size wielkość postaci w tych samych jednostkach
 * @param {typeof FIGHT_CONFIG} [config]
 * @returns {1 | -1} 1 — w prawo: także postać od przodu, której odbicie i tak wygląda prawie tak samo
 */
export function drawnFacing(chains, size, { turn } = FIGHT_CONFIG) {
  const trunk = spanOf(chains.filter(({ role }) => role === 'spine'));
  const lean = (...roles) => {
    const { min, max } = spanOf(chains.filter(({ role }) => roles.includes(role)));
    return max >= min ? (min + max - trunk.min - trunk.max) / 2 / size : 0;
  };
  for (const [value, least] of [[eyeLean(chains), turn.eyeShift], [lean('head'), turn.headShift], [lean('arm', 'leg'), turn.limbShift]]) {
    if (Math.abs(value) > least) return value > 0 ? 1 : -1;
  }
  return 1;
}

/**
 * Czy odbite ciało zostanie nad platformą. Kto stoi przy krawędzi, miewa część ciała obok platformy, poniżej jej góry: po
 * odbiciu weszłaby w środek i platforma wypchnęłaby ją w jednym kroku. W 35 minutach bijatyki smoka z hydrą rozpędzało to
 * zawodnika do 40 wielkości na sekundę, a z tym warunkiem najwyżej do 10 (pomiar E18).
 * @param {{ fighter: { chains: ReadonlyArray<{ radii: ArrayLike<number> }> }, body: { centerX: () => number,
 *   chains: ReadonlyArray<{ positions: ArrayLike<number>, count: number }> } }} entry zawodnik świata
 * @param {{ y: number, minX: number, maxX: number }} platform
 * @param {number} depth tak głęboko stopa stojącego może być w platformie
 */
export function staysAbove({ fighter, body }, { y, minX, maxX }, depth) {
  const twice = 2 * body.centerX();
  for (let c = 0; c < body.chains.length; c += 1) {
    const { positions, count } = body.chains[c];
    const { radii } = fighter.chains[c];
    for (let i = 0; i < count; i += 1) {
      if (positions[2 * i + 1] + radii[i] <= y + depth) continue;
      const x = twice - positions[2 * i];
      if (x + radii[i] > minX && x - radii[i] < maxX) return false;
    }
  }
  return true;
}

/**
 * @param {ReadonlyArray<{ fighter: import('./fighter-parser.js').Fighter,
 *   body: ReturnType<typeof import('./fighter-body.js').createFighterBody> }>} entries zawodnicy świata; sam na arenie
 *   patrzy tak, jak go narysowano
 * @param {(index: number) => boolean} canTurn czy odbite ciało tego zawodnika zmieści się obok drugiego (contacts.js)
 *   i nad platformą (staysAbove)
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
