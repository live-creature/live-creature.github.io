// Szturchnięcie ciała z wielu części (E12-01): ta sama reakcja co w Zabawie (poke.js) na tej części, której dotknął
// palec — wygina się i odskakuje — a do tego ruch całego ciała, które nie jest już przybite do sceny. Sam impuls w ręce
// tylko nią machał: waży kilkanaście razy mniej niż postać, więc reszta prawie stała w miejscu.
// Część wybiera sylwetka: spośród trafionych wygrywa ta, której oś leży najbliżej palca (ręka przed brzuchem, a nie
// brzuch), a gdy palec jest obok ciała — część o najbliższym brzegu. Ciało ma prędkość od palca i obrót z ramienia
// uderzenia: trafione w dłoń obraca się, a w środek — tylko leci.
// Samo ugięcie części nie przesuwa ciała: jego pęd i obrót od razu się odejmuje. U stworka z jednym kręgosłupem
// dotknięta część to całe ciało, więc gęste stukanie od dołu unosiło go bez końca mimo braku energii (pomiar E12-05:
// minuta lotu). Za ruch całości odpowiada tylko druga część szturchnięcia, za którą płaci się energią (energy.js).
// Stuknięcie, które ma tylko zakołysać (sway), zamiast tego przechyla stojące ciało nad jego stopami (rocking.js).
// Logika bez DOM (D-16) i bez alokacji przy stuknięciu (§4.4); parametry w creature-config.js (grupy poke i body).

import { createSkin } from '../skin.js';
import { createPoke, inkGirth } from './poke.js';

/**
 * @param {ReturnType<typeof import('./rigid-motion.js').createRigidMotion>} motion ruch całego ciała
 * @param {(apply: () => void) => void} flex zmiana prędkości, która tylko odkształca ciało (body.js)
 * @param {ReadonlyArray<{ count: number, positions: Float64Array, velocities: Float64Array, masses: Float64Array, widths: Float64Array }>} chains
 *   węzły części (body.js)
 * @param {ReadonlyArray<import('../body.js').BodyChain>} described opis części w tej samej kolejności; część bez
 *   tuszu (strokes) nie ma sylwetki i nie da się jej trafić
 * @param {{ standing: () => boolean, rocking: ReturnType<typeof import('./rocking.js').createRocking> }} stance czy ciało
 *   stoi i jego kołysanie nad stopami
 * @param {typeof import('../creature-config.js').CREATURE_CONFIG.poke & { girthPercentile: number, wholeSpeed: number,
 *   spinShare: number, localShare: number, lift: number, sideShare: number }} options wholeSpeed — prędkość całego ciała po zwykłym stuknięciu w jednostkach ciała na
 *   sekundę; spinShare — część obrotu wynikającego z ramienia uderzenia; localShare — część ugięcia
 *   dotkniętej części; lift, sideShare — lot stojącego ciała łukiem (grupa body: pokeLift, pokeSide)
 * @returns {(x: number, y: number, options?: { reach?: number, strength?: number, whole?: number, sway?: number,
 *   aim?: { x: number, y: number } | null, seen?: { positions: Float64Array, widths: Float64Array } | null }) => number}
 *   szturchnięcie: numer trafionej części albo −1; reach — jak daleko od sylwetki jeszcze trafia (domyślnie 0),
 *   strength — mnożnik siły (domyślnie 1), whole — dodatkowy mnożnik ruchu całego ciała (domyślnie 1): mniej, gdy
 *   brakuje energii na skok (energy.js), a 0 — gdy ciało ma zostać w miejscu; sway —
 *   mnożnik kołysania nad stopami (domyślnie 0), działa tylko na stojące ciało; aim — kierunek długości 1 zamiast kierunku od palca do osi
 *   części (aim.js); seen — wcześniejsza poza tego ciała (węzły i grubości wszystkich części po kolei), na której wskazano
 *   punkt: w niej szuka się trafienia, a impuls dostaje to samo miejsce ciała tam, gdzie jest teraz — podaj wtedy aim, bo
 *   kierunek od punktu do bieżącej pozy nic nie znaczy; wartość nieskończona albo siła niedodatnia nie trafia
 */
export function createBodyPoke(motion, flex, chains, described, { standing, rocking }, { girthPercentile, wholeSpeed, spinShare, localShare, lift, sideShare, ...poke }) {
  const parts = [];
  let next = 0;
  described.forEach(({ nodes, axis, strokes }, index) => {
    const start = next; // pierwszy węzeł części wśród węzłów całego ciała
    next += chains[index].count;
    if (!strokes || strokes.length === 0) return;
    // Skóra bez kresek: samo miejsce (s, d) w bieżącej pozie, tą samą krzywą, która rysuje tusz.
    const frame = createSkin({ spine: nodes, axis, strokes: [] });
    const poker = createPoke(
      chains[index],
      {
        strokes,
        masses: chains[index].masses,
        axisLength: axis.length,
        girth: inkGirth(strokes, girthPercentile) / axis.length,
        place: frame.locate,
      },
      poke,
    );
    parts.push({ index, start, count: chains[index].count, frame, poker, positions: chains[index].positions, widths: chains[index].widths });
  });
  const spot = { x: 0, y: 0 };

  /** Bieżąca poza części; napuszone ciało trafia się tam, gdzie je widać. */
  function showNow({ frame, positions, widths }) {
    frame.nodes.set(positions);
    frame.widths.set(widths);
  }

  return function pokeBody(x, y, { reach = 0, strength = 1, whole = 1, sway = 0, aim = null, seen = null } = {}) {
    if (!(strength > 0 && Number.isFinite(strength) && whole >= 0 && Number.isFinite(whole) && sway >= 0 && Number.isFinite(sway))) return -1;
    let nearest = null;
    for (const part of parts) {
      const { frame, start, count } = part;
      if (seen === null) showNow(part);
      else {
        frame.nodes.set(seen.positions.subarray(2 * start, 2 * (start + count)));
        frame.widths.set(seen.widths.subarray(start, start + count));
      }
      if (!part.poker.hits(x, y, reach)) continue;
      if (nearest === null || isCloser(part.poker.hit, nearest.poker.hit)) nearest = part;
    }
    if (nearest === null) return -1;
    const { poker, frame, index } = nearest;
    if (seen !== null) showNow(nearest);
    flex(() => poker.kick(x, y, strength * localShare, aim));
    frame.locate(poker.hit[0], 0, spot);
    const pushX = poker.push[0];
    const pushY = poker.push[1];
    let flyX = pushX;
    let flyY = pushY;
    if (lift > 0 && standing()) {
      // Stojące ciało leci od palca łukiem: poziome pchnięcie zjadłoby tarcie, a w podłogę nie ma dokąd go wepchnąć —
      // stuknięcie z góry i z boku (w głowę) zamienia się więc w rzut w bok, tym słabszy, im bardziej jest z góry.
      if (pushY > 0) flyX = Math.sign(pushX) * Math.sqrt(Math.abs(pushX));
      flyY = Math.min(pushY, -lift * Math.abs(flyX));
      flyX *= sideShare;
    }
    const speedX = flyX * wholeSpeed * strength * whole;
    const speedY = flyY * wholeSpeed * strength * whole;
    const turn = (spot.x - motion.x) * speedY - (spot.y - motion.y) * speedX;
    motion.add(speedX, speedY, (spinShare * motion.mass * turn) / motion.inertia);
    rocking.push(pushX, pushY, strength * sway);
    return index;
  };
}

/** Trafienie [s, odległość od sylwetki, odległość od osi] bliższe od drugiego: najpierw sylwetka, potem oś. */
function isCloser(hit, other) {
  return hit[1] !== other[1] ? hit[1] < other[1] : hit[2] < other[2];
}
