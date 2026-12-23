// Profil tuszu wzdłuż osi części (E14-02): jak daleko w poprzek sięga tusz w każdym miejscu osi i jak duże koło
// mieści się tam w narysowanym kształcie. Z profilu wynika, gdzie stanąć węzłem (środek głowy na długiej szyi)
// i jaki promień kolizji może mieć węzeł, żeby koło nie wystawało poza rysunek: sam zasięg w poprzek to za mało, bo
// koło tuż przed głową sięgałoby na boki tak jak ona, choć obok szyi jest pusto.
//
// Sposób: oś dzieli się na krótkie komórki, a tusz — próbkowany gęsto wzdłuż kresek — trafia do komórki najbliższego
// miejsca osi ze swoją odległością od niej. Z każdej komórki zostaje jedna próbka brzegu: ta, w której odległości
// mieści się podana część tuszu komórki (usta w głowie i szyja wchodząca w koło nie są brzegiem). Próbki brzegu
// połączone w łamaną to obrys części widziany z osi, a koło o środku na osi mieści się w kształcie, gdy do tej
// łamanej nie sięga. Osią jest łamana: przy szukaniu miejsc węzłów oś tuszu, a przy promieniach sam łańcuch, bo to
// od jego odcinków liczy się kształt kolizji. Czysta funkcja bez DOM; używa jej fighter-parser.js.

// Komórka z tuszem krótszym niż ta część jej długości nie mówi nic o kształcie (pojedynczy ślad, przerwa w kresce).
const MIN_FILL = 0.5;
// Próbki tuszu na długość komórki.
const SAMPLES_PER_CELL = 2;
// Tusz komórki w pomiarze pokrycia (spill): tyle próbek równej wagi, od najbliższej osi do najdalszej. Koszt pomiaru
// nie zależy wtedy od ilości tuszu, a zamazana część liczy się tak samo jak obrys.
const SHARES_PER_CELL = 8;

const byReach = (a, b) => a.reach - b.reach;

/**
 * Próbka, w której zasięgu mieści się podana część tuszu; bez tuszu null.
 * @template {{ reach: number, weight: number }} T
 * @param {ReadonlyArray<T>} sorted próbki od najmniejszego zasięgu
 * @param {number} share 0…1
 * @returns {T | null}
 */
function edgeOf(sorted, share) {
  let total = 0;
  for (const { weight } of sorted) total += weight;
  let passed = 0;
  for (const sample of sorted) {
    passed += sample.weight;
    if (passed >= share * total) return sample;
  }
  return null;
}

/**
 * Zasięg, w którym mieści się podana część tuszu; bez tuszu zero.
 * @param {ReadonlyArray<{ reach: number, weight: number }>} ink
 * @param {number} share 0…1
 */
export function inkReach(ink, share) {
  return edgeOf([...ink].sort(byReach), share)?.reach ?? 0;
}

/**
 * @param {ReadonlyArray<number>} line oś części [x0, y0, …]: co najmniej dwa punkty, o długości większej od zera
 * @param {ReadonlyArray<{ points: ReadonlyArray<number>, lineWidth: number }>} strokes tusz części
 * @param {{ step: number, share: number }} options step — długość komórki (najwyżej; komórki dzielą oś równo);
 *   share — część tuszu komórki, którą obejmuje jej zasięg
 * @returns {{ length: number, before: number, after: number, mouth: number, room: (at: number) => number,
 *   spill: (places: ReadonlyArray<number>, radii: ReadonlyArray<number>) => { area: number, depth: number } }} length —
 *   długość osi; before, after — o ile tusz wystaje za jej początek i koniec; mouth — połowa szerokości otwarcia
 *   części przy początku: odległość od osi tuszu, który sięga najdalej wstecz (obrys ręki zaczyna się dwoma końcami
 *   po bokach osi, kreska i zamknięte koło — na osi, więc zero); room — promień największego koła o środku w miejscu
 *   `at` (odległość od początku wzdłuż osi), które mieści się w zasięgu tuszu razem z grubością kreski; Infinity,
 *   gdy tusz nic nie mówi; spill — ile części zostaje poza kształtem kolizji z kół o środkach w miejscach
 *   `places` (rosnąco; także za końcami osi) i promieniach `radii`, z odcinkami między nimi jak w grze: area —
 *   długość tuszu razy to, jak daleko wystaje (głowa waży więcej niż dwie kreski czułków, choć te sięgają szerzej),
 *   depth — najdalsze wystawanie brzegu
 */
export function createInkProfile(line, strokes, { step, share }) {
  const last = line.length / 2 - 1;
  const starts = new Float64Array(last + 1);
  for (let k = 1; k <= last; k += 1) {
    starts[k] = starts[k - 1] + Math.hypot(line[2 * k] - line[2 * k - 2], line[2 * k + 1] - line[2 * k - 1]);
  }
  const length = starts[last];
  const count = Math.max(1, Math.ceil(length / step));
  const cell = length / count;
  const cells = Array.from({ length: count }, () => []);
  const fills = new Float64Array(count);
  const [startX, startY] = directionOf(line, 0);
  const [endX, endY] = directionOf(line, last - 1);
  let [before, after] = [0, 0];
  const rear = []; // tusz przy początku osi: [miejsce wzdłuż osi (ujemne — za początkiem), odległość w poprzek, pół grubości]

  /** Próbka tuszu: do komórki najbliższego miejsca osi, z odległością od niej. */
  const add = (x, y, half, weight) => {
    let [least, at] = [Infinity, 0];
    for (let k = 0; k < last; k += 1) {
      const [ax, ay] = [line[2 * k], line[2 * k + 1]];
      const [dx, dy] = [line[2 * k + 2] - ax, line[2 * k + 3] - ay];
      const square = dx * dx + dy * dy;
      const t = square > 0 ? Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / square)) : 0;
      const away = (x - ax - dx * t) ** 2 + (y - ay - dy * t) ** 2;
      if (away >= least) continue;
      least = away;
      at = starts[k] + t * (starts[k + 1] - starts[k]);
    }
    // Tusz za końcem osi: o ile wystaje, mówią before i after, a zasięgiem jest sama odległość w poprzek.
    let away = Math.sqrt(least);
    if (at <= 0) {
      const behind = (line[0] - x) * startX + (line[1] - y) * startY;
      if (behind > 0) away = Math.abs((x - line[0]) * startY - (y - line[1]) * startX);
      before = Math.max(before, behind);
      rear.push(-behind, away, half);
    } else if (at <= cell) rear.push(at, away, half);
    if (at >= length) {
      const ahead = (x - line[2 * last]) * endX + (y - line[2 * last + 1]) * endY;
      if (ahead > 0) away = Math.abs((x - line[2 * last]) * endY - (y - line[2 * last + 1]) * endX);
      after = Math.max(after, ahead);
    }
    const index = Math.min(count - 1, Math.floor(at / cell));
    cells[index].push({ reach: away + half, weight, at, away, half });
    fills[index] += weight;
  };
  for (const { points, lineWidth } of strokes) {
    const half = lineWidth / 2;
    let drawn = 0;
    for (let i = 2; i < points.length; i += 2) {
      const [dx, dy] = [points[i] - points[i - 2], points[i + 1] - points[i - 1]];
      const span = Math.hypot(dx, dy);
      if (span === 0) continue;
      drawn += span;
      const pieces = Math.ceil((span * SAMPLES_PER_CELL) / cell);
      for (let k = 0; k < pieces; k += 1) {
        add(points[i - 2] + (dx * (k + 0.5)) / pieces, points[i - 1] + (dy * (k + 0.5)) / pieces, half, span / pieces);
      }
      // Końce odcinka: to one wystają najdalej za koniec osi.
      add(points[i], points[i + 1], half, 0);
    }
    // Pierwszy punkt kreski; kropka waży tyle, ile jej średnica (jak w masie węzła).
    add(points[0], points[1], half, drawn === 0 ? lineWidth : 0);
  }

  // Brzeg: jedna próbka z każdej komórki, która ma dość tuszu, w kolejności wzdłuż osi.
  for (const ink of cells) ink.sort(byReach);
  const outline = cells.map((ink, i) => (fills[i] >= MIN_FILL * cell ? edgeOf(ink, share) : null)).filter((sample) => sample !== null);
  // Tusz do pomiaru pokrycia: [miejsce, zasięg, waga, …].
  const shares = [];
  cells.forEach((ink, i) => {
    for (let k = 0; k < SHARES_PER_CELL && fills[i] > 0; k += 1) {
      const { at, reach } = edgeOf(ink, (k + 0.5) / SHARES_PER_CELL);
      shares.push(at, reach, fills[i] / SHARES_PER_CELL);
    }
  });

  // Otwarcie: tusz w pasie jednej komórki od miejsca, do którego część sięga wstecz. Tusz bliżej osi niż grubość
  // kreski albo odstęp próbek leży na niej — to zamknięty koniec, nie otwarcie.
  let [backmost, mouth] = [Infinity, 0];
  for (let i = 0; i < rear.length; i += 3) backmost = Math.min(backmost, rear[i]);
  if (rear.length > 0) {
    mouth = Infinity;
    for (let i = 0; i < rear.length; i += 3) {
      if (rear[i] > backmost + cell) continue;
      mouth = Math.min(mouth, rear[i + 1] > Math.max(rear[i + 2], cell / SAMPLES_PER_CELL) ? rear[i + 1] : 0);
    }
  }

  return {
    length,
    before,
    after,
    mouth,
    room(at) {
      if (outline.length === 0) return Infinity;
      const [first] = outline;
      let room = Math.sqrt((at - first.at) ** 2 + first.away ** 2) + first.half;
      for (let i = 1; i < outline.length; i += 1) {
        const [from, to] = [outline[i - 1], outline[i]];
        const [dx, dy] = [to.at - from.at, to.away - from.away];
        const square = dx * dx + dy * dy;
        const t = square > 0 ? Math.min(1, Math.max(0, ((at - from.at) * dx - from.away * dy) / square)) : 0;
        room = Math.min(room, Math.sqrt((from.at + dx * t - at) ** 2 + (from.away + dy * t) ** 2) + Math.min(from.half, to.half));
      }
      // Przed pierwszą i za ostatnią próbką brzeg biegnie dalej na tej samej wysokości.
      const end = outline.at(-1);
      if (at < first.at) room = Math.min(room, first.away + first.half);
      if (at > end.at) room = Math.min(room, end.away + end.half);
      return room;
    },
    spill(places, radii) {
      /** O ile punkt w miejscu `at`, odległy od osi o `reach`, wystaje poza kształt; ujemne — leży w nim. */
      const gapOf = (at, reach) => {
        let gap = Infinity;
        for (let i = 1; i < places.length; i += 1) {
          const span = places[i] - places[i - 1];
          const t = span > 0 ? Math.min(1, Math.max(0, (at - places[i - 1]) / span)) : 0;
          const along = at - places[i - 1] - span * t;
          gap = Math.min(gap, Math.sqrt(along * along + reach * reach) - (radii[i - 1] + (radii[i] - radii[i - 1]) * t));
        }
        return gap;
      };
      let [area, depth] = [0, 0];
      for (let i = 0; i < shares.length; i += 3) area += Math.max(0, gapOf(shares[i], shares[i + 1])) * shares[i + 2];
      for (const { at, away, half } of outline) depth = Math.max(depth, gapOf(at, away + half));
      return { area, depth };
    },
  };
}

/** Jednostkowy kierunek odcinka osi; odcinek bez długości bierze kierunek całej osi. */
function directionOf(line, segment) {
  let [dx, dy] = [line[2 * segment + 2] - line[2 * segment], line[2 * segment + 3] - line[2 * segment + 1]];
  if (dx === 0 && dy === 0) [dx, dy] = [line.at(-2) - line[0], line.at(-1) - line[1]];
  const span = Math.hypot(dx, dy);
  return [dx / span, dy / span];
}
