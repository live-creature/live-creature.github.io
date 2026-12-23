// Oś tuszu jednej części ciała (E11-02): łamana biegnąca środkiem narysowanej części, od miejsca zaczepienia do jej
// końca. Gracz rysuje część jedną kreską, obrysem, zamazaniem albo kilkoma kawałkami, a szkielet potrzebuje zawsze
// tego samego — linii, wzdłuż której część się zgina.
//
// Sposób: odległość każdego miejsca tuszu od zaczepienia liczona wzdłuż tuszu, a nie w linii prostej. Punkty osi to
// środki miejsc o tej samej odległości: przy jednej kresce jest to ona sama, przy obrysie — środek między jego
// bokami (obie strony oddalają się od ciała równo), a dłoń z palcami i głowa z czułkami mają oś pośrodku.
// Czysta funkcja bez DOM i bez wiedzy o rolach; używa jej fighter-parser.js.

/**
 * @typedef {{ x: number, y: number, weight: number, links: Array<{ to: number, length: number }> }} InkNode
 */

/**
 * Tusz jako graf: komórki siatki zajęte przez tusz (środek i ilość tuszu w każdej), połączone z sąsiednimi. Komórki
 * ograniczają koszt — zamazana część ma tyle węzłów, ile zajmuje miejsca, a nie ile ma punktów.
 * @param {ReadonlyArray<ReadonlyArray<number>>} lines kreski części: listy [x0, y0, …]
 * @param {{ cell: number, link: number }} options cell — bok komórki; link — do tylu odległe komórki są połączone
 *   (co najmniej trzy boki, żeby kreska nie rozpadła się na kawałki)
 * @returns {InkNode[]} graf jest zawsze spójny: osobne kawałki (usta w głowie) łączy najkrótsza przerwa
 */
export function createInkGraph(lines, { cell, link }) {
  const cells = new Map();
  const add = (x, y) => {
    const key = `${Math.floor(x / cell)},${Math.floor(y / cell)}`;
    const found = cells.get(key);
    if (found) {
      found.x += x;
      found.y += y;
      found.weight += 1;
    } else cells.set(key, { x, y, weight: 1, column: Math.floor(x / cell), row: Math.floor(y / cell) });
  };
  for (const points of lines) {
    add(points[0], points[1]);
    for (let i = 2; i < points.length; i += 2) {
      const [dx, dy] = [points[i] - points[i - 2], points[i + 1] - points[i - 1]];
      const count = Math.ceil(Math.hypot(dx, dy) / (cell / 2));
      for (let k = 1; k <= count; k += 1) add(points[i - 2] + (dx * k) / count, points[i - 1] + (dy * k) / count);
    }
  }
  const occupied = [...cells.values()];
  const nodes = occupied.map(({ x, y, weight }) => ({ x: x / weight, y: y / weight, weight, links: [] }));
  const numbers = new Map([...cells.keys()].map((key, i) => [key, i]));
  const reach = Math.ceil(link / cell) + 1;
  const connect = (a, b, length) => {
    nodes[a].links.push({ to: b, length });
    nodes[b].links.push({ to: a, length });
  };
  occupied.forEach(({ column, row }, a) => {
    for (let dx = -reach; dx <= reach; dx += 1) {
      for (let dy = -reach; dy <= reach; dy += 1) {
        const b = numbers.get(`${column + dx},${row + dy}`);
        if (b === undefined || b <= a) continue;
        const length = distance(nodes[a], nodes[b]);
        if (length <= link) connect(a, b, length);
      }
    }
  });
  bridgeGaps(nodes, connect);
  return nodes;
}

const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

/** Łączy osobne kawałki tuszu najkrótszymi przerwami (drzewo rozpinające, jak w algorytmie Prima). */
function bridgeGaps(nodes, connect) {
  const joined = new Uint8Array(nodes.length);
  const nearest = nodes.map(() => ({ from: -1, length: Infinity }));
  let left = nodes.length;
  const collect = (start) => {
    const found = [start];
    joined[start] = 1;
    for (let i = 0; i < found.length; i += 1) {
      for (const { to } of nodes[found[i]].links) {
        if (joined[to]) continue;
        joined[to] = 1;
        found.push(to);
      }
    }
    left -= found.length;
    return found;
  };
  let added = collect(0);
  while (left > 0) {
    let next = -1;
    for (let i = 0; i < nodes.length; i += 1) {
      if (joined[i]) continue;
      for (const from of added) {
        const length = distance(nodes[from], nodes[i]);
        if (length < nearest[i].length) nearest[i] = { from, length };
      }
      if (next < 0 || nearest[i].length < nearest[next].length) next = i;
    }
    const { from, length } = nearest[next];
    added = collect(next); // przed dodaniem połączenia: przez nie wróciłoby się do już dołączonych
    connect(from, next, length);
  }
}

/**
 * Odległość każdego węzła grafu od najbliższego punktu startu, liczona wzdłuż tuszu (Dijkstra).
 * @param {InkNode[]} graph
 * @param {ReadonlyArray<number>} starts numery węzłów
 * @returns {Float64Array}
 */
export function inkDistances(graph, starts) {
  const distances = new Float64Array(graph.length).fill(Infinity);
  const heap = [];
  const push = (node, value) => {
    distances[node] = value;
    let i = heap.push({ node, value }) - 1;
    while (i > 0) {
      const up = (i - 1) >> 1;
      if (heap[up].value <= heap[i].value) break;
      [heap[up], heap[i]] = [heap[i], heap[up]];
      i = up;
    }
  };
  const pop = () => {
    const top = heap[0];
    const last = heap.pop();
    if (heap.length === 0) return top;
    heap[0] = last;
    for (let i = 0; ; ) {
      const [left, right] = [2 * i + 1, 2 * i + 2];
      let least = i;
      if (left < heap.length && heap[left].value < heap[least].value) least = left;
      if (right < heap.length && heap[right].value < heap[least].value) least = right;
      if (least === i) return top;
      [heap[least], heap[i]] = [heap[i], heap[least]];
      i = least;
    }
  };
  for (const start of starts) push(start, 0);
  while (heap.length > 0) {
    const { node, value } = pop();
    if (value > distances[node]) continue;
    for (const { to, length } of graph[node].links) if (value + length < distances[to]) push(to, value + length);
  }
  return distances;
}

/** Węzeł najbliższy punktowi. */
export function nearestNode(graph, x, y) {
  let nearest = 0;
  graph.forEach((node, i) => {
    if (distance(node, { x, y }) < distance(graph[nearest], { x, y })) nearest = i;
  });
  return nearest;
}

/** Węzeł najdalszy według odległości wzdłuż tuszu. */
export function farthestNode(distances) {
  let farthest = 0;
  for (let i = 1; i < distances.length; i += 1) if (distances[i] > distances[farthest]) farthest = i;
  return farthest;
}

/**
 * Oś części: łamana od punktów startu do najdalszego miejsca tuszu. Końce są środkami skrajnego tuszu, więc sam tusz
 * może trochę wystawać — łańcuch obejmie go w całości dopiero przy przypinaniu (coverPoints w ink-pins.js).
 * @param {InkNode[]} graph
 * @param {ReadonlyArray<number>} starts numery węzłów, od których oś się zaczyna
 * @param {{ step: number }} options step — odstęp punktów osi przed wygładzeniem
 * @returns {number[]} [x0, y0, …] — co najmniej jeden punkt; tusz-kropka daje jeden
 */
export function traceAxis(graph, starts, { step }) {
  const distances = inkDistances(graph, starts);
  const length = distances[farthestNode(distances)];
  if (length === 0) return [graph[starts[0]].x, graph[starts[0]].y];
  const levels = Math.max(2, Math.round(length / step));
  const sums = Array.from({ length: levels + 1 }, () => ({ x: 0, y: 0, weight: 0 }));
  graph.forEach(({ x, y, weight }, i) => {
    const level = (distances[i] / length) * levels;
    const low = Math.min(levels - 1, Math.floor(level));
    for (const [at, share] of [[low, low + 1 - level], [low + 1, level - low]]) {
      sums[at].x += x * weight * share;
      sums[at].y += y * weight * share;
      sums[at].weight += weight * share;
    }
  });
  // Poziom bez tuszu to przerwa między kawałkami — oś przechodzi przez nią prosto.
  let line = sums.filter(({ weight }) => weight > 1e-9).map(({ x, y, weight }) => ({ x: x / weight, y: y / weight }));
  for (let pass = 0; pass < 2; pass += 1) {
    line = line.map((point, i) =>
      i === 0 || i === line.length - 1
        ? point
        : { x: (line[i - 1].x + 2 * point.x + line[i + 1].x) / 4, y: (line[i - 1].y + 2 * point.y + line[i + 1].y) / 4 },
    );
  }
  return line.flatMap(({ x, y }) => [x, y]);
}

/** Długość łamanej. */
export function lineLength(line) {
  let length = 0;
  for (let i = 2; i < line.length; i += 2) length += Math.hypot(line[i] - line[i - 2], line[i + 1] - line[i - 1]);
  return length;
}

/**
 * Łamana o podanej liczbie punktów rozłożonych równo wzdłuż danej łamanej; końce zostają.
 * @param {ReadonlyArray<number>} line co najmniej dwa różne punkty
 * @param {number} count co najmniej 2
 */
export function resampleLine(line, count) {
  const total = lineLength(line);
  return pointsAlong(line, Array.from({ length: count - 2 }, (_, k) => (total * (k + 1)) / (count - 1)));
}

/**
 * Oba końce łamanej, a między nimi jej punkty w podanych odległościach od początku, liczonych wzdłuż niej.
 * @param {ReadonlyArray<number>} line co najmniej dwa różne punkty
 * @param {ReadonlyArray<number>} places odległości w kolejności rosnącej, między zerem a długością łamanej
 */
export function pointsAlong(line, places) {
  const result = [line[0], line[1]];
  let passed = 0;
  let i = 2;
  for (const target of places) {
    let segment = Math.hypot(line[i] - line[i - 2], line[i + 1] - line[i - 1]);
    while (passed + segment < target && i < line.length - 2) {
      passed += segment;
      i += 2;
      segment = Math.hypot(line[i] - line[i - 2], line[i + 1] - line[i - 1]);
    }
    const f = segment > 0 ? (target - passed) / segment : 0;
    result.push(line[i - 2] + (line[i] - line[i - 2]) * f, line[i - 1] + (line[i + 1] - line[i - 1]) * f);
  }
  result.push(line.at(-2), line.at(-1));
  return result;
}
