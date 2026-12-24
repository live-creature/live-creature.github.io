// Poza walki dla lustra gościa (E17-01, D-02): to, co host pokazał w jednej klatce — węzły obu zawodników, strona, w którą
// patrzą, paski i stany — jako zwykły obiekt do JSON (K-2).
// Ma dwa czasy, bo zegar świata staje po ciosie, a obraz gościa ma wtedy dalej iść równo: `time` to klatka hosta i według
// niej bufor odtwarza pozy, a `world` to czas świata, w którym mówią zdarzenia walki i `seenAt` zamiarów (K-6).
// Rozmiar liczy się co do bajtu: kanał jest uporządkowany (R-12), więc każdy dodatkowy pakiet to dodatkowa szansa, że jeden
// zgubiony wstrzyma wszystkie następne pozy. Dlatego węzły idą jako różnice od poprzedniego węzła, w dziesiątych
// jednostki areny, a ze stanów tylko te, które trwają: także u najcięższej pary gotowych zawodników prawie każda poza mieści się
// w jednym pakiecie (pomiar E17-01: zapisana wprost miała 1,7 KB). Dokładność 0,1 jednostki przesuwa tusz najwyżej o ok. 1 px.
// Zdarzenia walki idą osobno (packFightEvent), przed pozą swojej klatki, więc lustro pokazuje je razem z nią (fight-mirror.js).
// Czysta logika bez DOM.

const NODE = 10;
const TIME = 10;
const WORLD = 10_000;
const LEFT = 100;
const BAR = 100;
const EVENT_SCALES = Object.freeze({ time: WORLD, since: WORLD, x: NODE, y: NODE, speed: 100, damage: 1000, life: 1000 });
const round = (value, scale) => Math.round(value * scale) / scale;

// Kto wypadł z areny, spada dalej, także po meczu. Tak daleko od kadru niczego już nie widać, więc poza go tam zatrzymuje,
// zamiast z czasem przekroczyć zakres, który przyjmuje gość.
const MAX_NODE = 1e5 * NODE;
const STATES = Object.freeze(['grounded', 'stunned', 'out', 'parry', 'block']);

/**
 * @typedef {'grounded' | 'stunned' | 'out' | 'parry' | 'block'} FighterState stoi na platformie, ogłuszony, wypadł z areny,
 *   otwarte okno parowania, blok
 * @typedef {{ side: 1 | -1, bars: number[], states: FighterState[], nodes: number[] }} FighterPose
 *   side — jak body.facing() (K-3): −1 to ciało odbite; bars — [życie, energia, przerwa po szarży, przerwa po obronie],
 *   każde 0…1 jak w K-6; states — stany, które teraz trwają; nodes — węzły wszystkich części po kolei, czyta je readNodes
 * @typedef {{ time: number, world: number, round: number, left: number, fighters: [FighterPose, FighterPose] }} FightPose
 *   time — chwila klatki hosta w ms (jego zegar strony); world — czas świata w s; round — numer rundy: na początku nowej
 *   zawodnicy przeskakują na miejsca startu, więc nie wolno wygładzać ruchu między pozami dwóch rund; left — sekundy do
 *   dogrywki
 */

/**
 * @param {Pick<ReturnType<typeof import('./match.js').createMatch>, 'fighters' | 'show' | 'time' | 'state' | 'timeLeft'>} match
 * @returns {(time: number) => FightPose} poza na chwilę klatki `time` (performance.now hosta), nowy obiekt; wołać po
 *   `update` tej klatki
 */
export function createFightPoseCapture(match) {
  // Poza bierze węzły tą samą drogą co ekran hosta (show), a nie z ciała: ciało stoi na ostatnim kroku symulacji, a klatka
  // wypada między krokami, więc pozy szarpałyby o część kroku.
  const recorders = match.fighters.map(({ body }) => {
    const nodes = new Float64Array(body.positions.length);
    let from = 0;
    const chains = body.chains.map(({ count }) => {
      const own = nodes.subarray(from, from + 2 * count);
      from += 2 * count;
      return { nodes: own, widths: new Float64Array(count) };
    });
    return { nodes, chains, fold() {} }; // obrót przy zmianie strony lustro rysuje samo
  });
  return (time) => ({
    time: round(time, TIME),
    world: round(match.time(), WORLD),
    round: match.state().round,
    left: round(match.timeLeft(), LEFT),
    fighters: match.fighters.map(({ body, controls, life, isOut }, index) => {
      match.show(index, recorders[index]);
      const guard = controls.guard();
      const isNow = { grounded: body.grounded(), stunned: body.isStunned(), out: isOut(), parry: guard === 'parry', block: guard === 'block' };
      return {
        side: body.facing(),
        bars: [life(), controls.energy(), controls.dashWait(), controls.guardWait()].map((value) => round(value, BAR)),
        states: STATES.filter((state) => isNow[state]),
        nodes: packNodes(recorders[index].nodes),
      };
    }),
  });
}

/**
 * Zdarzenie walki do wysłania: te same pola co w K-6, liczby zaokrąglone — czas z dokładnością czasu świata z pozy, żeby
 * zdarzenie nigdy nie wyglądało na późniejsze od obrazu, który je pokazuje.
 * @param {import('./hits.js').FightEvent} event
 * @returns {object} nowy obiekt gotowy do JSON
 */
export function packFightEvent(event) {
  const packed = { ...event };
  for (const [key, scale] of Object.entries(EVENT_SCALES)) if (key in packed) packed[key] = round(packed[key], scale);
  // Zero znaczy ostatni cios (K-6), więc resztka życia nie może się do niego zaokrąglić.
  if (event.life > 0) packed.life = Math.max(packed.life, 1 / EVENT_SCALES.life);
  return packed;
}

/** Węzły jako liczby całkowite: dwie pierwsze to miejsce pierwszego węzła, następne — różnice od poprzedniego. */
function packNodes(nodes) {
  const tenths = Array.from(nodes, (value) => Math.max(-MAX_NODE, Math.min(MAX_NODE, Math.round(value * NODE))));
  return tenths.map((value, i) => (i < 2 ? value : value - tenths[i - 2]));
}

/**
 * Węzły z pozy w jednostkach areny. Różnice są całkowite, więc sumowanie nie gubi dokładności.
 * @param {ReadonlyArray<number>} nodes pole nodes sprawdzonej pozy
 * @param {Float64Array} out [x0, y0, …] tej samej długości
 */
export function readNodes(nodes, out) {
  let x = 0;
  let y = 0;
  for (let i = 0; i < nodes.length; i += 2) {
    x += nodes[i];
    y += nodes[i + 1];
    out[i] = x / NODE;
    out[i + 1] = y / NODE;
  }
}

const isIn = (value, low, high) => typeof value === 'number' && value >= low && value <= high;

/** Lista podanej długości, z której każda wartość spełnia warunek. Pętla po indeksach: dziura też jest błędem. */
function isList(value, length, check) {
  if (!Array.isArray(value) || value.length !== length) return false;
  for (let i = 0; i < length; i += 1) if (!check(value[i])) return false;
  return true;
}

/**
 * Czy wartość z sieci to poza tej pary zawodników: zła liczba węzłów pomieszałaby części, a wartość bez końca zatrułaby
 * rysowanie.
 * @param {unknown} pose
 * @param {readonly [number, number]} counts ile węzłów ma każdy zawodnik (wszystkie części razem)
 * @returns {pose is FightPose}
 */
export function isFightPose(pose, counts) {
  if (typeof pose !== 'object' || pose === null) return false;
  const { time, world, round: number, left, fighters } = pose;
  return (
    isIn(time, 0, Number.MAX_SAFE_INTEGER) &&
    isIn(world, 0, Number.MAX_SAFE_INTEGER) &&
    Number.isSafeInteger(number) &&
    number >= 0 &&
    isIn(left, 0, Number.MAX_SAFE_INTEGER) &&
    isList(fighters, 2, (fighter) => typeof fighter === 'object' && fighter !== null) &&
    fighters.every(
      ({ side, bars, states, nodes }, index) =>
        (side === 1 || side === -1) &&
        isList(bars, 4, (value) => isIn(value, 0, 1)) &&
        Array.isArray(states) &&
        states.length <= STATES.length &&
        isList(states, states.length, (state) => STATES.includes(state)) &&
        isList(nodes, 2 * counts[index], (value) => Number.isInteger(value) && Math.abs(value) <= 2 * MAX_NODE),
    )
  );
}
