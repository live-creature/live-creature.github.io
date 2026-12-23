// Połączenia ciała (E12-01): odcinki łańcuchów trzymają długość, a stawy — początek każdej części w miejscu, z którego
// wyrasta. Poprawki dotyczą położeń; prędkość wynika z nich potem sama (body.js), więc połączenie niczego nie odbija
// i nie dodaje energii. Każda poprawka dzieli się odwrotnie do mas i nie zmienia pędu ani obrotu ciała: gdyby zmieniała,
// machnięcie ręką w powietrzu przesuwałoby całą postać.
// Staw bywa odsunięty od osi części, z której wyrasta (bark na obrysie szerokiego tułowia). Takie miejsce porusza się
// także wtedy, gdy odcinek się obraca, więc poprawka obraca odcinek razem z przesunięciem — pominięcie tego
// nakręcałoby ciało.
// Zgięcie ma limit (E12-06): tusz daleko od kręgosłupa rozciąga się przy nim najmocniej, a po zwykłym stuknięciu szeroki
// czworonóg łamał się o 60° i jego kreski rozchodziły się szesnastokrotnie. Limit działa dopiero po przekroczeniu, więc
// falowania i odskoku nie usztywnia. Czysta logika bez alokacji w kroku (§4.4) i bez DOM (D-16).

// Poniżej tej długości kierunek odcinka jest nieokreślony.
const DEGENERATE = 1e-9;

/**
 * @param {{ positions: Float64Array, masses: Float64Array, widths: Float64Array }} nodes węzły ciała (widths — grubość
 *   ciała: grubsze zgina się mniej); długości i miejsca stawów biorą się
 *   z pozy z chwili wywołania
 * @param {{
 *   segments: ReadonlyArray<readonly [number, number]>,
 *   joints: ReadonlyArray<{ node: number, from: number, to: number }>,
 *   bends?: ReadonlyArray<{ node: number, most: number }>,
 *   stretch: number,
 * }} options segments — pary sąsiednich węzłów łańcucha; joints — węzeł node trzyma się odcinka from–to (miejsce
 *   na odcinku i odsunięcie od niego z pozy wyjściowej); bends — największe zgięcie (radiany) w węźle node między
 *   odcinkami do sąsiadów node − 1 i node + 1 łańcucha prostego na rysunku; stretch — swobodne wydłużenie i skrócenie
 *   odcinka (0,05 = ±5%)
 * @returns {{ settle: () => void, mirror: () => void }} settle — jeden przebieg poprawek po wszystkich stawach
 *   i odcinkach; mirror — ciało odbito w lustrze, więc stawy odsunięte od osi części leżą odtąd po jej drugiej stronie
 */
export function createLinks({ positions, masses, widths }, { segments, joints, bends = [], stretch }) {
  const inverse = Float64Array.from(masses, (mass) => 1 / mass);
  const segmentCount = segments.length;
  const starts = Int32Array.from(segments, ([start]) => start);
  const ends = Int32Array.from(segments, ([, end]) => end);
  const shortest = new Float64Array(segmentCount);
  const longest = new Float64Array(segmentCount);
  for (let i = 0; i < segmentCount; i += 1) {
    const length = Math.hypot(
      positions[2 * ends[i]] - positions[2 * starts[i]],
      positions[2 * ends[i] + 1] - positions[2 * starts[i] + 1],
    );
    shortest[i] = length * (1 - stretch);
    longest[i] = length * (1 + stretch);
  }

  const jointCount = joints.length;
  const held = Int32Array.from(joints, ({ node }) => node);
  const froms = Int32Array.from(joints, ({ from }) => from);
  const tos = Int32Array.from(joints, ({ to }) => to);
  const along = new Float64Array(jointCount); // miejsce wzdłuż odcinka w jego długościach (bywa tuż poza 0…1)
  const across = new Float64Array(jointCount); // odsunięcie w poprzek
  for (let i = 0; i < jointCount; i += 1) {
    const [a, b, c] = [2 * froms[i], 2 * tos[i], 2 * held[i]];
    const [dx, dy] = [positions[b] - positions[a], positions[b + 1] - positions[a + 1]];
    const [rx, ry] = [positions[c] - positions[a], positions[c + 1] - positions[a + 1]];
    const square = Math.max(dx * dx + dy * dy, DEGENERATE);
    along[i] = (rx * dx + ry * dy) / square;
    across[i] = (ry * dx - rx * dy) / Math.sqrt(square);
  }

  // Limit zgięcia: środkowy węzeł trójki równych odcinków odstaje od środka między sąsiadami o L·sin(kąt/2).
  const bendCount = bends.length;
  const middles = Int32Array.from(bends, ({ node }) => node);
  const mostAside = new Float64Array(bendCount);
  for (let i = 0; i < bendCount; i += 1) {
    const b = 2 * middles[i];
    const length = Math.hypot(positions[b + 2] - positions[b - 2], positions[b + 3] - positions[b - 1]) / 2;
    mostAside[i] = length * Math.sin(bends[i].most / 2);
  }

  /** Prostuje trójkę węzłów zgiętą ponad limit: środkowy wraca, sąsiedzi idą mu naprzeciw, pęd i obrót zostają. */
  function settleBend(i) {
    const b = 2 * middles[i];
    const a = b - 2;
    const c = b + 2;
    let asideX = positions[b] - (positions[a] + positions[c]) / 2;
    let asideY = positions[b + 1] - (positions[a + 1] + positions[c + 1]) / 2;
    const dx = positions[c] - positions[a];
    const dy = positions[c + 1] - positions[a + 1];
    const square = dx * dx + dy * dy;
    // Liczy się odstęp w poprzek: wzdłuż odstaje węzeł między odcinkami różnie ściśniętymi. Sąsiad bliższy temu miejscu
    // bierze większą część poprawki, inaczej obracałaby ciało. Trójka złożona na pół nie ma kierunku, więc wtedy
    // rozsuwa ją cały odstęp, po równo.
    let late = 0.5; // część poprawki sąsiada c, reszta dla a
    if (square > mostAside[i] ** 2) {
      const along = (asideX * dx + asideY * dy) / square;
      asideX -= along * dx;
      asideY -= along * dy;
      late = Math.min(1, Math.max(0, 0.5 + along));
    }
    const aside = Math.hypot(asideX, asideY);
    // Grubsze ciało zgina się mniej: tusz na jego brzegu leży dalej od kręgosłupa.
    const most = mostAside[i] / Math.max(1, widths[middles[i]]);
    if (aside <= most) return;
    const wa = inverse[middles[i] - 1];
    const wb = inverse[middles[i]];
    const wc = inverse[middles[i] + 1];
    const early = 1 - late;
    const move = (aside - most) / (aside * (wb + wa * early * early + wc * late * late));
    positions[b] -= move * wb * asideX;
    positions[b + 1] -= move * wb * asideY;
    positions[a] += move * wa * early * asideX;
    positions[a + 1] += move * wa * early * asideY;
    positions[c] += move * wc * late * asideX;
    positions[c + 1] += move * wc * late * asideY;
  }

  function settleJoint(i) {
    const a = 2 * froms[i];
    const b = 2 * tos[i];
    const c = 2 * held[i];
    const dx = positions[b] - positions[a];
    const dy = positions[b + 1] - positions[a + 1];
    const length = Math.hypot(dx, dy);
    if (length < DEGENERATE) return;
    const tx = dx / length;
    const ty = dy / length;
    const f = along[i];
    const d = across[i];
    // Rozejście stawu w układzie odcinka: wzdłuż (t) i w poprzek (n = (−ty, tx)).
    const gapX = positions[a] + f * dx - d * ty - positions[c];
    const gapY = positions[a + 1] + f * dy + d * tx - positions[c + 1];
    const gapT = gapX * tx + gapY * ty;
    const gapN = gapY * tx - gapX * ty;
    const wa = inverse[froms[i]];
    const wb = inverse[tos[i]];
    const wc = inverse[held[i]];
    const g = 1 - f;
    const k = d / length; // ile w poprzek rusza końce odcinka jego obrót o jednostkę w miejscu stawu
    const tt = wc + wa * (g * g + k * k) + wb * (f * f + k * k);
    const tn = k * (wa * g - wb * f);
    const nn = wc + wa * g * g + wb * f * f;
    const determinant = tt * nn - tn * tn;
    const forceT = (gapT * nn - gapN * tn) / determinant;
    const forceN = (gapN * tt - gapT * tn) / determinant;
    const aT = -wa * g * forceT;
    const aN = -wa * (g * forceN + k * forceT);
    const bT = -wb * f * forceT;
    const bN = -wb * (f * forceN - k * forceT);
    positions[a] += aT * tx - aN * ty;
    positions[a + 1] += aT * ty + aN * tx;
    positions[b] += bT * tx - bN * ty;
    positions[b + 1] += bT * ty + bN * tx;
    positions[c] += wc * (forceT * tx - forceN * ty);
    positions[c + 1] += wc * (forceT * ty + forceN * tx);
  }

  function settleSegment(i) {
    const a = 2 * starts[i];
    const b = 2 * ends[i];
    const dx = positions[b] - positions[a];
    const dy = positions[b + 1] - positions[a + 1];
    const length = Math.hypot(dx, dy);
    if (length < DEGENERATE) return; // kierunku nie ma — węzły rozsunie dopasowanie do pozy
    const target = length > longest[i] ? longest[i] : length < shortest[i] ? shortest[i] : length;
    if (target === length) return;
    const wa = inverse[starts[i]];
    const wb = inverse[ends[i]];
    const move = (length - target) / (length * (wa + wb));
    positions[a] += move * wa * dx;
    positions[a + 1] += move * wa * dy;
    positions[b] -= move * wb * dx;
    positions[b + 1] -= move * wb * dy;
  }

  return {
    settle() {
      for (let i = 0; i < jointCount; i += 1) settleJoint(i);
      for (let i = 0; i < bendCount; i += 1) settleBend(i);
      for (let i = 0; i < segmentCount; i += 1) settleSegment(i);
    },
    mirror() {
      for (let i = 0; i < jointCount; i += 1) across[i] = -across[i];
    },
  };
}
