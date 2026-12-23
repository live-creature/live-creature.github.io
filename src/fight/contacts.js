// Zderzenia zawodników (E14-02): poprawki położeń, które nie pozwalają częściom dwóch ciał w siebie wchodzić. Kształt
// kolizji części to koła węzłów i odcinki między nimi (K-5: nodes, radii), a styk — koło węzła jednego zawodnika
// i odcinek drugiego, liczone w obie strony. Poprawki idą w tej samej pętli co połączenia i podłoże (§3.6), a prędkość
// wynika z drogi (body.js), więc zderzenie nie odbija i nie dodaje energii. Każda dzieli się odwrotnie do mas i działa
// z równą siłą na oba ciała: pęd zostaje, a lżejsza część ustępuje cięższej.
//
// Żaden zawodnik nie jest liczony pierwszy (§3.6): wszystkie styki przebiegu są mierzone w tym samym ułożeniu
// i nakładane naraz. Węzeł w kilku stykach naraz dzieli między nie swoją masę — bez tego dostałby poprawkę kilka razy
// za dużą i wystrzeliłby z tłoku.
//
// Przy największej prędkości dwa węzły zbliżają się w podkroku o osiem grubości ręki narysowanej kreską, więc samo
// ułożenie po ruchu nie mówi, że ręka przeszła przez rękę. Dlatego styk pamięta, po której stronie odcinka był węzeł na
// początku podkroku, i sprawdza drogę: kto przeciął odcinek, wraca na swoją stronę. Co nie zdąży wrócić w przebiegach
// (ciasny splot kończyn), kończy podkrok we wspólnej strefie: jej węzły przesuwają się razem, o średnią ważoną masą,
// więc względem siebie stoją jak na jego początku. Osie części nigdy się przez to nie krzyżują, a pęd zostaje;
// zatrzymanie samych splecionych węzłów w miejscu zjadało w zderzeniu do połowy pędu (pomiar E14-02). Skrzyżowane
// mogą być tylko z zewnątrz — przez ustawienie ciał jedno na drugim albo dwie długie ręce na miejscach startu — i przez
// staw: mocne uderzenie dokładnie w bark rozchyla go na chwilę, a cienka noga wchodzi w szparę i nie daje jej się zejść.
// Takie części się nie zderzają, a oba ciała powoli się rozsuwają, aż się rozplączą.
// Skrzydła gotowych zawodników (E16-05) się nie zderzają: to cienka błona nad plecami, a jej kości zatrzymywałyby
// przeciwnika daleko od ciała, którego nie mógłby wtedy dosięgnąć.
// Zderzenie nie wie, co jest ciosem: zapamiętuje tylko, które części się dotknęły, gdzie i jak szybko się zbliżały
// (collect), a obrażenia liczy z tego hits.js.
// Czysta logika bez DOM i bez alokacji w kroku (§4.4); parametry w fight-config.js (grupa contacts).

import { crosses, passedThrough, sideOfLine } from './crossing.js';

// Poniżej tej odległości kierunek od odcinka do węzła jest nieokreślony.
const DEGENERATE = 1e-9;
/**
 * Dane jednego ciała potrzebne stykom.
 * @param {{ fighter: import('./fighter-parser.js').Fighter,
 *   body: ReturnType<typeof import('./fighter-body.js').createFighterBody> }} entry
 */
function describe({ fighter, body }) {
  const { positions, previous, masses } = body;
  const starts = []; // pierwszy węzeł każdego odcinka; drugi jest następny
  const chainOf = [];
  const opening = []; // pierwszy odcinek łańcucha: do niego należą oba węzły, do pozostałych tylko drugi
  let node = 0;
  const isSolid = ({ role }) => role !== 'wing';
  fighter.chains.forEach((part, chain) => {
    const { radii } = part;
    // Węzeł zderza się razem ze swoim odcinkiem (gather), więc część bez odcinków nie dotyka niczego.
    for (let i = 0; isSolid(part) && i + 1 < radii.length; i += 1) {
      starts.push(node + i);
      chainOf.push(chain);
      opening.push(i === 0 ? 1 : 0);
    }
    node += radii.length;
  });
  const boneCount = starts.length;
  const joints = fighter.chains.flatMap((chain, index) => (chain.parent === null || !isSolid(chain) ? [] : [jointOf(fighter.chains, index)]));
  return {
    joints: Object.freeze(joints),
    body,
    positions,
    previous,
    nodeCount: masses.length,
    boneCount,
    chainCount: fighter.chains.length,
    mass: masses.reduce((sum, mass) => sum + mass, 0),
    masses,
    inverse: Float64Array.from(masses, (mass) => 1 / mass),
    radii: Float64Array.from(fighter.chains.flatMap(({ radii }) => [...radii])),
    starts: Int32Array.from(starts),
    chainOf: Int32Array.from(chainOf),
    chainAt: Int32Array.from(fighter.chains.flatMap(({ radii }, chain) => radii.map(() => chain))), // łańcuch każdego węzła
    opening: Uint8Array.from(opening),
    from: Float64Array.from(positions), // położenia z początku podkroku
    moved: Float64Array.from(positions), // położenia z chwili zebrania styków
    shares: new Int32Array(masses.length), // w ilu stykach tego przebiegu jest węzeł
    zones: new Int32Array(masses.length), // numer strefy, w której węzeł kończy podkrok; 0 — sam
    // Ramka drogi każdego odcinka w podkroku, z promieniem: [minX, minY, maxX, maxY, …], i całego ciała.
    boxes: new Float64Array(4 * boneCount),
    box: new Float64Array(4),
    near: new Int32Array(boneCount), // odcinki w zasięgu drugiego ciała
    nearCount: 0,
  };
}

/** Staw: pierwszy węzeł łańcucha i jego miejsce przy odcinku części, z której wyrasta — jak w links.js silnika. */
function jointOf(chains, index) {
  const starts = chains.map((_, i) => chains.slice(0, i).reduce((sum, { radii }) => sum + radii.length, 0));
  const { parent, joint, nodes, radii } = chains[index];
  const line = chains[parent].nodes;
  const last = chains[parent].radii.length - 1;
  const from = Math.min(last - 1, Math.max(0, Math.floor(joint.s * last)));
  const [dx, dy] = [line[2 * from + 2] - line[2 * from], line[2 * from + 3] - line[2 * from + 1]];
  const [rx, ry] = [nodes[0] - line[2 * from], nodes[1] - line[2 * from + 1]];
  const square = Math.max(dx * dx + dy * dy, DEGENERATE);
  return Object.freeze({
    chain: index,
    node: starts[index],
    bone: starts[parent] + from,
    along: (rx * dx + ry * dy) / square,
    across: (ry * dx - rx * dy) / square, // w długościach odcinka
    open: 2 * radii[0], // węższa szpara nikogo nie wpuści
  });
}

/**
 * @param {Parameters<typeof describe>[0]} first
 * @param {Parameters<typeof describe>[0]} second
 * @param {{ size: number, dt: number, iterations: number, releaseSpeed: number, partSpeed: number, reach: number,
 *   nearGap: number, turnDepth: number }} options
 *   size — wielkość postaci, dt — podkrok w sekundach; pozostałe: opis w fight-config.js, grupa contacts
 * @returns {{ begin: () => void, settle: () => void, finish: () => void, tangled: () => boolean, held: () => number,
 *   collect: (visit: (chainA: number, chainB: number, speed: number, x: number, y: number) => void) => void,
 *   canTurn: (index: number) => boolean, reset: () => void }}
 *   begin — po ruchu obu ciał w podkroku: szuka styków; settle — jeden przebieg poprawek; finish — po ostatnim
 *   przebiegu: łączy w strefy to, co mimo poprawek przeszło przez drugie ciało; tangled — czy ciała są skrzyżowane
 *   i właśnie się rozsuwają; held — ile węzłów skończyło ostatni podkrok w strefach (miara dla testów); collect —
 *   oddaje dotknięcia od poprzedniego wywołania i je zapomina: dla każdej pary części (numery łańcuchów pierwszego
 *   i drugiego ciała) najszybsze z nich — z jaką prędkością się zbliżały (jednostki/s wzdłuż kierunku styku, sprzed
 *   zderzenia; zero, gdy tylko się opierają) i gdzie; canTurn — czy ciało o tym numerze (0 albo 1), odbite w poziomie
 *   względem swojego środka, zmieści się obok drugiego; reset — ciała ustawiono od nowa: zapomina splot i dotknięcia
 */
export function createContacts(first, second, { size, dt, iterations, releaseSpeed, partSpeed, reach, nearGap, turnDepth }) {
  const sides = [describe(first), describe(second)];
  const [a, b] = sides;
  const release = releaseSpeed * size * dt; // o tyle w podkroku maleje zastane nałożenie
  const part = partSpeed * size * dt; // o tyle w podkroku rozsuwają się skrzyżowane ciała
  const margin = reach * size;
  const nearby = nearGap * size; // odstęp styku, który warto mierzyć w każdym przebiegu
  // Najwięcej styków, jakie są możliwe: każdy węzeł z każdym odcinkiem drugiego ciała.
  const capacity = a.nodeCount * b.boneCount + b.nodeCount * a.boneCount;
  const owner = new Uint8Array(capacity); // które ciało daje węzeł; odcinek jest z drugiego
  const nodes = new Int32Array(capacity);
  const bones = new Int32Array(capacity); // pierwszy węzeł odcinka
  const sideOf = new Float64Array(capacity); // strona odcinka, po której węzeł był na początku podkroku: 1 albo −1
  const target = new Float64Array(capacity); // odstęp, do którego styk rozsuwa: 0, a przy zastanym nałożeniu mniej
  const owed = new Float64Array(capacity); // ile zastanego nałożenia zostało do oddania w tym podkroku
  // Pomiar styku w bieżącym przebiegu.
  const normalX = new Float64Array(capacity);
  const normalY = new Float64Array(capacity);
  const along = new Float64Array(capacity);
  const missing = new Float64Array(capacity); // brakujący odstęp
  const active = new Int32Array(capacity); // styki, które w tym przebiegu nachodzą
  const hot = new Int32Array(capacity); // styki tak bliskie, że poprawki innych mogą je zaraz domknąć
  let hotCount = 0;
  const pairs = new Int32Array(2 * a.boneCount * b.boneCount); // pary odcinków, których ramki drogi zachodzą na siebie
  const crossed = new Uint8Array(a.chainCount * b.chainCount); // pary łańcuchów skrzyżowane na początku podkroku
  const slit = new Float64Array(4); // rozchylony staw jako odcinek
  const mirrored = new Float64Array(2 * Math.max(a.nodeCount, b.nodeCount)); // odbite węzły (canTurn)
  const whole = new Float64Array(4); // ramka drugiego ciała (canTurn): lewo, góra, prawo, dół
  // Dotknięcia zebrane od ostatniego collect, po jednym na parę łańcuchów: [prędkość, x, y].
  const isNoted = new Uint8Array(capacity); // styk już zapisany w tym podkroku
  const touched = new Uint8Array(a.chainCount * b.chainCount);
  const touchedPairs = new Int32Array(a.chainCount * b.chainCount);
  const touches = new Float64Array(3 * a.chainCount * b.chainCount);
  let touchedCount = 0;
  let count = 0;
  let isTangled = false;
  let heldNodes = 0;

  // Wynik measure: odległość węzła od osi odcinka, odstęp ich brzegów, kierunek od odcinka do węzła i miejsce na odcinku.
  let away = 0;
  let gap = 0;
  let towardX = 0;
  let towardY = 0;
  let place = 0;
  let aside = 0; // po której stronie prostej odcinka leży węzeł (znak) i jak daleko, razy długość odcinka
  const leastGap = -turnDepth * size; // tak głęboko odbite ciało może zachodzić na drugie (canTurn)

  /** canTurn: odcinek odbitego ciała poza ramką całego drugiego ciała nie dotknie żadnej jego części. */
  function isApart({ radii }, node) {
    const p = 2 * node;
    const r = Math.max(radii[node], radii[node + 1]);
    return Math.max(mirrored[p], mirrored[p + 2]) + r < whole[0] || Math.min(mirrored[p], mirrored[p + 2]) - r > whole[2]
      || Math.max(mirrored[p + 1], mirrored[p + 3]) + r < whole[1] || Math.min(mirrored[p + 1], mirrored[p + 3]) - r > whole[3];
  }

  /** canTurn: czy koło węzła mieści się obok odcinka drugiego ciała. */
  function isFree(side, points, node, other, line, bone) {
    measure(side, points, node, other, line, bone, 1);
    return gap >= leastGap;
  }

  /** Odstęp koła węzła od odcinka drugiego ciała w podanym ułożeniu; bez wiedzy o drodze. */
  function measure(own, points, node, other, line, bone, side) {
    const p = 2 * node;
    const q = 2 * bone;
    const dx = line[q + 2] - line[q];
    const dy = line[q + 3] - line[q + 1];
    const rx = points[p] - line[q];
    const ry = points[p + 1] - line[q + 1];
    const square = dx * dx + dy * dy;
    const f = square > 0 ? (rx * dx + ry * dy) / square : 0;
    place = f > 0 ? (f < 1 ? f : 1) : 0;
    aside = dx * ry - dy * rx;
    const awayX = rx - place * dx;
    const awayY = ry - place * dy;
    away = Math.sqrt(awayX * awayX + awayY * awayY);
    const thick = own.radii[node] + other.radii[bone] + place * (other.radii[bone + 1] - other.radii[bone]);
    gap = away - thick;
    if (away > DEGENERATE) {
      towardX = awayX / away;
      towardY = awayY / away;
    } else {
      const length = Math.sqrt(square) || 1;
      towardX = (-dy / length) * side;
      towardY = (dx / length) * side;
    }
  }

  /** Ramki drogi odcinków i całego ciała; zapas obejmuje ruch, który dołożą poprawki. */
  function sweep(side) {
    const { positions, from, starts, radii, boxes, box, boneCount } = side;
    box[0] = Infinity;
    box[1] = Infinity;
    box[2] = -Infinity;
    box[3] = -Infinity;
    for (let i = 0; i < boneCount; i += 1) {
      const p = 2 * starts[i];
      const thick = Math.max(radii[starts[i]], radii[starts[i] + 1]) + margin / 2;
      const o = 4 * i;
      boxes[o] = Math.min(positions[p], positions[p + 2], from[p], from[p + 2]) - thick;
      boxes[o + 1] = Math.min(positions[p + 1], positions[p + 3], from[p + 1], from[p + 3]) - thick;
      boxes[o + 2] = Math.max(positions[p], positions[p + 2], from[p], from[p + 2]) + thick;
      boxes[o + 3] = Math.max(positions[p + 1], positions[p + 3], from[p + 1], from[p + 3]) + thick;
      if (boxes[o] < box[0]) box[0] = boxes[o];
      if (boxes[o + 1] < box[1]) box[1] = boxes[o + 1];
      if (boxes[o + 2] > box[2]) box[2] = boxes[o + 2];
      if (boxes[o + 3] > box[3]) box[3] = boxes[o + 3];
    }
  }

  /** Odcinki, które wchodzą w ramkę drugiego ciała: reszty nie trzeba z niczym porównywać. */
  function shortlist(side, box) {
    const { boxes, near, boneCount } = side;
    side.nearCount = 0;
    for (let i = 0; i < boneCount; i += 1) {
      const o = 4 * i;
      if (boxes[o] > box[2] || boxes[o + 2] < box[0] || boxes[o + 1] > box[3] || boxes[o + 3] < box[1]) continue;
      near[side.nearCount] = i;
      side.nearCount += 1;
    }
  }

  /** Dopisuje styk węzła z odcinkiem drugiego ciała, jeśli mogą się w tym podkroku spotkać. */
  function add(which, node, boneIndex) {
    const own = sides[which];
    const other = sides[1 - which];
    const p = 2 * node;
    const o = 4 * boneIndex;
    const { boxes } = other;
    const thick = own.radii[node] + margin / 2;
    const { positions, from } = own;
    if (Math.max(positions[p], from[p]) + thick < boxes[o] || Math.min(positions[p], from[p]) - thick > boxes[o + 2]) return;
    if (Math.max(positions[p + 1], from[p + 1]) + thick < boxes[o + 1] || Math.min(positions[p + 1], from[p + 1]) - thick > boxes[o + 3]) return;
    const bone = other.starts[boneIndex];
    // Odległość od osi odcinka zmienia się w drodze najwyżej o tyle, o ile węzeł i odcinek przesuwają się względem
    // siebie, więc z odległości na jej początku i na końcu wiadomo, jak blisko mogli się minąć. Ramki ukośnych odcinków
    // tego nie widzą. Grubość odcinka bywa różna na jego długości, stąd większy z promieni.
    measure(own, positions, node, other, other.positions, bone, 1);
    const later = away;
    const q = 2 * bone;
    const line = other.positions;
    const start = other.from;
    const stepX = positions[p] - from[p];
    const stepY = positions[p + 1] - from[p + 1];
    const nearX = stepX - line[q] + start[q];
    const nearY = stepY - line[q + 1] + start[q + 1];
    const farX = stepX - line[q + 2] + start[q + 2];
    const farY = stepY - line[q + 3] + start[q + 3];
    const travel = Math.sqrt(Math.max(nearX * nearX + nearY * nearY, farX * farX + farY * farY));
    measure(own, from, node, other, start, bone, 1);
    if ((away + later - travel) / 2 - own.radii[node] - Math.max(other.radii[bone], other.radii[bone + 1]) > margin) return;
    owner[count] = which;
    nodes[count] = node;
    bones[count] = bone;
    sideOf[count] = aside < 0 ? -1 : 1;
    // Zastane nałożenie nie znika skokiem: przesunięcie o całą głębokość w jednym podkroku byłoby wystrzałem.
    target[count] = Math.min(0, gap + release);
    owed[count] = gap < 0 ? target[count] - gap : 0;
    isNoted[count] = 0;
    count += 1;
  }

  /** Mierzy styk w bieżącym ułożeniu, razem z drogą: węzeł po drugiej stronie odcinka ma wrócić na swoją. */
  function inspect(c) {
    const own = sides[owner[c]];
    const other = sides[1 - owner[c]];
    measure(own, own.positions, nodes[c], other, other.positions, bones[c], sideOf[c]);
    const q = 2 * bones[c];
    if (aside * sideOf[c] >= 0 || !passedThrough(own.from, own.positions, 2 * nodes[c], other.from, other.positions, q, true)) return;
    const dx = other.positions[q + 2] - other.positions[q];
    const dy = other.positions[q + 3] - other.positions[q + 1];
    const length = Math.sqrt(dx * dx + dy * dy);
    if (length < DEGENERATE) return;
    const thick = own.radii[nodes[c]] + other.radii[bones[c]] + place * (other.radii[bones[c] + 1] - other.radii[bones[c]]);
    towardX = (-dy / length) * sideOf[c];
    towardY = (dx / length) * sideOf[c];
    gap = -Math.abs(aside) / length - thick;
  }

  /** Rozsuwa skrzyżowane ciała w poziomie, całe i bez nadawania prędkości; wspólny środek masy zostaje. */
  function separate() {
    const direction = a.body.centerX() > b.body.centerX() ? 1 : -1;
    for (let k = 0; k < 2; k += 1) {
      const side = sides[k];
      const move = (k === 0 ? direction : -direction) * part * (sides[1 - k].mass / (a.mass + b.mass));
      for (let i = 0; i < 2 * side.nodeCount; i += 2) {
        side.positions[i] += move;
        side.previous[i] += move;
        side.from[i] += move;
      }
    }
  }

  // Strefa zbierana przez join: masa i pęd (masa razy droga w podkroku).
  let zoneMass = 0;
  let zoneX = 0;
  let zoneY = 0;

  /** Dolicza węzeł do zbieranej strefy, razem z całą strefą, w której już jest. */
  function join(side, node, zone) {
    const old = side.zones[node];
    if (old === zone) return;
    if (old === 0) {
      take(side, node, zone);
      return;
    }
    for (let k = 0; k < 2; k += 1) {
      const { zones, nodeCount } = sides[k];
      for (let i = 0; i < nodeCount; i += 1) if (zones[i] === old) take(sides[k], i, zone);
    }
  }

  function take({ zones, masses, positions, from }, node, zone) {
    zones[node] = zone;
    zoneMass += masses[node];
    zoneX += masses[node] * (positions[2 * node] - from[2 * node]);
    zoneY += masses[node] * (positions[2 * node + 1] - from[2 * node + 1]);
  }

  /** Przesuwa całą strefę o jej średnią drogę: względem siebie węzły stoją jak na początku podkroku. */
  function carry(zone) {
    const x = zoneX / zoneMass;
    const y = zoneY / zoneMass;
    for (let k = 0; k < 2; k += 1) {
      const { zones, positions, from, nodeCount } = sides[k];
      for (let i = 0; i < nodeCount; i += 1) {
        if (zones[i] !== zone) continue;
        positions[2 * i] = from[2 * i] + x;
        positions[2 * i + 1] = from[2 * i + 1] + y;
      }
    }
  }

  /** Czy poprawki przesunęły któryś węzeł dalej, niż sięga zapas, z którym zebrano styki — może mieć nowych sąsiadów. */
  function escaped({ positions, moved, nodeCount }) {
    for (let i = 0; i < 2 * nodeCount; i += 2) {
      if (Math.abs(positions[i] - moved[i]) + Math.abs(positions[i + 1] - moved[i + 1]) > margin / 2) return true;
    }
    return false;
  }

  /** Zapamiętuje parę łańcuchów skrzyżowaną na początku podkroku. */
  function tangle(chainA, chainB) {
    if (!isTangled) crossed.fill(0);
    crossed[chainA * b.chainCount + chainB] = 1;
    isTangled = true;
  }

  /** Szuka odcinków drugiego ciała, które siedzą w rozchylonym stawie: od węzła do jego miejsca. */
  function searchJoints(which) {
    const own = sides[which];
    const other = sides[1 - which];
    const { from } = own;
    const side = own.body.facing(); // odwrócone ciało ma staw po drugiej stronie osi
    for (let i = 0; i < own.joints.length; i += 1) {
      const { chain, node, bone, along: at, open } = own.joints[i];
      const across = side * own.joints[i].across;
      const q = 2 * bone;
      const dx = from[q + 2] - from[q];
      const dy = from[q + 3] - from[q + 1];
      slit[0] = from[2 * node];
      slit[1] = from[2 * node + 1];
      slit[2] = from[q] + at * dx - across * dy;
      slit[3] = from[q + 1] + at * dy + across * dx;
      if ((slit[2] - slit[0]) ** 2 + (slit[3] - slit[1]) ** 2 < open * open) continue;
      for (let k = 0; k < other.nearCount; k += 1) {
        const wedge = other.near[k];
        if (!crosses(slit, 0, other.from, 2 * other.starts[wedge])) continue;
        tangle(which === 0 ? chain : other.chainOf[wedge], which === 0 ? other.chainOf[wedge] : chain);
      }
    }
  }

  /** Czy ramki drogi dwóch odcinków zachodzą na siebie. */
  function close(boneA, boneB) {
    const o = 4 * boneA;
    const u = 4 * boneB;
    const p = a.boxes;
    const q = b.boxes;
    return p[o] <= q[u + 2] && p[o + 2] >= q[u] && p[o + 1] <= q[u + 3] && p[o + 3] >= q[u + 1];
  }

  /** Zbiera styki możliwe w tym podkroku: od jego początku do bieżących położeń. */
  function gather() {
    count = 0;
    isTangled = false;
    a.moved.set(a.positions);
    b.moved.set(b.positions);
    sweep(a);
    sweep(b);
    if (a.box[0] > b.box[2] || b.box[0] > a.box[2] || a.box[1] > b.box[3] || b.box[1] > a.box[3]) return;
    shortlist(a, b.box);
    shortlist(b, a.box);
    // Najpierw pary skrzyżowane: ich części nie zderzają się wcale, bo nie wiadomo, na którą stronę je wypychać.
    let pairCount = 0;
    for (let i = 0; i < a.nearCount; i += 1) {
      const boneA = a.near[i];
      for (let k = 0; k < b.nearCount; k += 1) {
        const boneB = b.near[k];
        if (!close(boneA, boneB)) continue;
        pairs[pairCount] = boneA;
        pairs[pairCount + 1] = boneB;
        pairCount += 2;
        if (crosses(a.from, 2 * a.starts[boneA], b.from, 2 * b.starts[boneB])) tangle(a.chainOf[boneA], b.chainOf[boneB]);
      }
    }
    if (pairCount === 0) return;
    searchJoints(0);
    searchJoints(1);
    for (let i = 0; i < pairCount; i += 2) {
      const boneA = pairs[i];
      const boneB = pairs[i + 1];
      if (isTangled && crossed[a.chainOf[boneA] * b.chainCount + b.chainOf[boneB]] === 1) continue;
      // Węzeł należy do jednego odcinka, więc styk nie powtarza się przy sąsiednim.
      add(0, a.starts[boneA] + 1, boneB);
      if (a.opening[boneA] === 1) add(0, a.starts[boneA], boneB);
      add(1, b.starts[boneB] + 1, boneA);
      if (b.opening[boneB] === 1) add(1, b.starts[boneB], boneA);
    }
  }

  /**
   * Zapisuje dotknięcie w styku c. Prędkości węzłów są jeszcze sprzed zderzenia: ciało policzy nowe dopiero na końcu
   * podkroku, z drogi.
   */
  function note(c) {
    isNoted[c] = 1;
    const own = sides[owner[c]];
    const other = sides[1 - owner[c]];
    const p = 2 * nodes[c];
    const q = 2 * bones[c];
    const u = own.body.velocities;
    const v = other.body.velocities;
    const late = along[c];
    const x = u[p] - v[q] - (v[q + 2] - v[q]) * late;
    const y = u[p + 1] - v[q + 1] - (v[q + 3] - v[q + 1]) * late;
    const speed = Math.max(0, -(x * normalX[c] + y * normalY[c]));
    const mine = own.chainAt[nodes[c]];
    const theirs = other.chainAt[bones[c]];
    const isFirst = owner[c] === 0;
    const pair = isFirst ? mine * b.chainCount + theirs : theirs * b.chainCount + mine;
    if (touched[pair] === 0) {
      touched[pair] = 1;
      touchedPairs[touchedCount] = pair;
      touchedCount += 1;
    } else if (speed <= touches[3 * pair]) return;
    const o = 3 * pair;
    touches[o] = speed;
    // Brzeg koła węzła od strony odcinka.
    touches[o + 1] = own.positions[p] - normalX[c] * own.radii[nodes[c]];
    touches[o + 2] = own.positions[p + 1] - normalY[c] * own.radii[nodes[c]];
  }

  /**
   * Jeden przebieg po stykach: pomiar w tym samym ułożeniu, potem poprawki.
   * @param {boolean} all true — wszystkie styki, przy okazji wybiera bliskie; false — tylko te bliskie
   * @returns {boolean} false — nic nie nachodzi
   */
  function push(all) {
    let activeCount = 0;
    a.shares.fill(0);
    b.shares.fill(0);
    const looked = all ? count : hotCount;
    if (all) hotCount = 0;
    for (let i = 0; i < looked; i += 1) {
      const c = all ? i : hot[i];
      inspect(c);
      if (all && gap < target[c] + nearby) {
        hot[hotCount] = c;
        hotCount += 1;
      }
      if (gap >= target[c]) continue;
      missing[c] = target[c] - gap;
      normalX[c] = towardX;
      normalY[c] = towardY;
      along[c] = place;
      if (isNoted[c] === 0) note(c);
      const { shares } = sides[1 - owner[c]];
      sides[owner[c]].shares[nodes[c]] += 1;
      if (place < 1) shares[bones[c]] += 1;
      if (place > 0) shares[bones[c] + 1] += 1;
      active[activeCount] = c;
      activeCount += 1;
    }
    if (activeCount === 0) return false;
    for (let i = 0; i < activeCount; i += 1) {
      const c = active[i];
      const own = sides[owner[c]];
      const other = sides[1 - owner[c]];
      const node = nodes[c];
      const bone = bones[c];
      const late = along[c];
      const early = 1 - late;
      const wp = own.inverse[node];
      const wa = other.inverse[bone] * early;
      const wb = other.inverse[bone + 1] * late;
      const whole = wp + wa * early + wb * late;
      const force = missing[c] / (wp * own.shares[node] + wa * early * other.shares[bone] + wb * late * other.shares[bone + 1]);
      const pushX = force * normalX[c];
      const pushY = force * normalY[c];
      const p = 2 * node;
      const q = 2 * bone;
      own.positions[p] += wp * pushX;
      own.positions[p + 1] += wp * pushY;
      other.positions[q] -= wa * pushX;
      other.positions[q + 1] -= wa * pushY;
      other.positions[q + 2] -= wb * pushX;
      other.positions[q + 3] -= wb * pushY;
      if (owed[c] <= 0) continue;
      // Część poprawki, która oddaje zastane nałożenie, przesuwa też początek drogi, więc nie nadaje prędkości.
      const moved = force * whole;
      const still = Math.min(1, owed[c] / moved);
      owed[c] -= still * moved;
      own.previous[p] += still * wp * pushX;
      own.previous[p + 1] += still * wp * pushY;
      other.previous[q] -= still * wa * pushX;
      other.previous[q + 1] -= still * wa * pushY;
      other.previous[q + 2] -= still * wb * pushX;
      other.previous[q + 3] -= still * wb * pushY;
    }
    a.body.disturb();
    b.body.disturb();
    return true;
  }

  return {
    begin() {
      heldNodes = 0;
      a.from.set(a.previous);
      b.from.set(b.previous);
      if (isTangled) separate();
      gather();
    },

    settle() {
      if (count === 0) return;
      for (let i = 0; i < iterations; i += 1) if (!push(i === 0)) break;
    },

    finish() {
      // Każda nowa strefa łączy co najmniej dwa węzły albo strefy, które były osobno, więc pętla się kończy: w ostateczności
      // wszystko przesuwa się razem i stoi jak na początku podkroku, gdzie nic się nie krzyżowało.
      let zone = 0;
      for (let again = true; again; ) {
        again = false;
        if (escaped(a) || escaped(b)) gather();
        for (let c = 0; c < count; c += 1) {
          const own = sides[owner[c]];
          const other = sides[1 - owner[c]];
          const p = 2 * nodes[c];
          const q = 2 * bones[c];
          const flipped = sideOfLine(own.positions[p], own.positions[p + 1], other.positions, q) * sideOf[c] < 0;
          if (!passedThrough(own.from, own.positions, p, other.from, other.positions, q, flipped)) continue;
          const together = own.zones[nodes[c]];
          if (together !== 0 && other.zones[bones[c]] === together && other.zones[bones[c] + 1] === together) continue;
          zone += 1;
          zoneMass = 0;
          zoneX = 0;
          zoneY = 0;
          join(own, nodes[c], zone);
          join(other, bones[c], zone);
          join(other, bones[c] + 1, zone);
          carry(zone);
          again = true;
        }
      }
      if (zone === 0) return;
      // Strefy żyją jeden podkrok: numer, który by został, w następnym udawałby, że węzły już są razem.
      for (let k = 0; k < 2; k += 1) {
        const { zones, nodeCount } = sides[k];
        for (let i = 0; i < nodeCount; i += 1) if (zones[i] !== 0) heldNodes += 1;
        zones.fill(0);
      }
      a.body.disturb();
      b.body.disturb();
    },

    collect(visit) {
      for (let i = 0; i < touchedCount; i += 1) {
        const pair = touchedPairs[i];
        const o = 3 * pair;
        const chainB = pair % b.chainCount;
        touched[pair] = 0;
        visit((pair - chainB) / b.chainCount, chainB, touches[o], touches[o + 1], touches[o + 2]);
      }
      touchedCount = 0;
    },

    canTurn(index) {
      const own = sides[index];
      const other = sides[1 - index];
      const twice = 2 * own.body.centerX();
      for (let i = 0; i < 2 * own.nodeCount; i += 2) {
        mirrored[i] = twice - own.positions[i];
        mirrored[i + 1] = own.positions[i + 1];
      }
      whole.fill(Infinity, 0, 2);
      whole.fill(-Infinity, 2, 4);
      for (let k = 0; k < other.boneCount; k += 1) {
        for (let node = other.starts[k]; node <= other.starts[k] + 1; node += 1) {
          const x = other.positions[2 * node];
          const y = other.positions[2 * node + 1];
          const r = other.radii[node];
          whole[0] = Math.min(whole[0], x - r);
          whole[1] = Math.min(whole[1], y - r);
          whole[2] = Math.max(whole[2], x + r);
          whole[3] = Math.max(whole[3], y + r);
        }
      }
      for (let i = 0; i < own.boneCount; i += 1) {
        const mine = own.starts[i];
        if (isApart(own, mine)) continue; // bez tego dwie postacie z wielu części mierzyłyby każdy odcinek z każdym
        for (let k = 0; k < other.boneCount; k += 1) {
          const theirs = other.starts[k];
          if (crosses(mirrored, 2 * mine, other.positions, 2 * theirs)) return false;
          if (!isFree(own, mirrored, mine + 1, other, other.positions, theirs) || !isFree(other, other.positions, theirs + 1, own, mirrored, mine)) return false;
          if (own.opening[i] === 1 && !isFree(own, mirrored, mine, other, other.positions, theirs)) return false;
          if (other.opening[k] === 1 && !isFree(other, other.positions, theirs, own, mirrored, mine)) return false;
        }
      }
      return true;
    },

    reset() {
      isTangled = false;
      touched.fill(0);
      touchedCount = 0;
    },

    tangled: () => isTangled,
    held: () => heldNodes,
  };
}
