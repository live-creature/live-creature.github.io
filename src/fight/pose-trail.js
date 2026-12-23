// Ślad póz zawodnika (E17-04): gdzie były wszystkie jego węzły w ostatnich krokach walki. Gość widzi walkę z opóźnieniem
// (§3.6), więc stuka i celuje w zawodnika, który u hosta jest już dalej, w innej pozie, a czasem odwrócony. Host cofa się
// do chwili, na którą gość patrzył, i bierze z niej to, co znaczył jego gest: dotkniętą część ciała i kierunek.
// Sam środek ciała, jak w Zabawie (creature/body-trail.js), nie wystarcza: tuż po odskoku ciało jest obrócone, a kończyny
// wyciągnięte, więc przesunięty punkt trafiał w inną część albo obok (pomiar E12-06).
// Bez DOM i bez alokacji w kroku (§4.4).

/**
 * @typedef {{ positions: Float64Array, widths: Float64Array, centerX: number, centerY: number }} SeenBody
 *   ciało zawodnika w minionej chwili: węzły i grubości jak w ciele (K-3) i środek masy
 */

/**
 * @param {Pick<ReturnType<typeof import('./fighter-body.js').createFighterBody>, 'positions' | 'widths' | 'centerX' | 'centerY' | 'facing' | 'stepMs'>} body
 * @param {number} seconds jak daleko wstecz sięga ślad
 * @returns {{
 *   record: (time: number) => void,
 *   at: (time: number) => SeenBody | null,
 *   clear: () => void,
 * }} record — zapisuje bieżącą pozę; czas świata tylko rośnie; at — ciało w tej chwili, zawsze w tym samym obiekcie: chwila
 *   starsza niż ślad to najstarsza poza, a null — chwila jest bieżąca, z przyszłości albo nieskończona, albo nie ma jeszcze
 *   żadnej pozy; clear — początek od nowa: zawodnik przeskoczył na inne miejsce
 */
export function createPoseTrail(body, seconds) {
  const capacity = Math.ceil((1000 * seconds) / body.stepMs) + 1;
  const records = Array.from({ length: capacity }, () => ({ time: 0, side: 1, centerX: 0, centerY: 0, positions: new Float64Array(body.positions.length) }));
  let first = 0; // najstarsza poza w pierścieniu
  let size = 0;
  const past = (index) => records[(first + index) % capacity];
  const seen = { positions: new Float64Array(body.positions.length), widths: new Float64Array(body.widths.length), centerX: 0, centerY: 0 };

  return {
    record(time) {
      if (size === capacity) first = (first + 1) % capacity;
      else size += 1;
      const record = past(size - 1);
      record.time = time;
      record.side = body.facing();
      record.centerX = body.centerX();
      record.centerY = body.centerY();
      record.positions.set(body.positions);
    },
    at(time) {
      if (size === 0 || !Number.isFinite(time) || time >= past(size - 1).time) return null;
      let index = size - 1;
      while (index > 0 && past(index).time > time) index -= 1;
      const from = past(index);
      const to = past(Math.min(index + 1, size - 1));
      // Zawodnik odwrócony między krokami przeskoczył w odbicie, więc obraz sprzed zwrotu jest cały z poprzedniego.
      const share = from.side === to.side && time > from.time ? (time - from.time) / (to.time - from.time) : 0;
      const mix = (before, after) => before + (after - before) * share;
      for (let i = 0; i < seen.positions.length; i += 1) seen.positions[i] = mix(from.positions[i], to.positions[i]);
      seen.widths.fill(from.side); // odbite ciało ma grubości ujemne, jak w skórze (fighter-body.js)
      seen.centerX = mix(from.centerX, to.centerX);
      seen.centerY = mix(from.centerY, to.centerY);
      return seen;
    },
    clear() {
      first = 0;
      size = 0;
    },
  };
}
