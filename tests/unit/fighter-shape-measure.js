// Pomiar kształtu kolizji zawodnika (E14-02) dla testów opisu i testów etapu walki: jak koła węzłów i odcinki między
// nimi (K-5: nodes, radii) pasują do narysowanego tuszu. Kształt liczy się tak jak w grze — odległość od odcinka
// łańcucha pomniejszona o promień w najbliższym jego miejscu (controls.js, contacts.js) — a pomiar nie zna parsera,
// którego pilnuje. Wyniki w wielkościach postaci. Plik nie jest testem (nazwa bez `.test`).

// Odstęp próbek tuszu i brzegu kształtu, w wielkościach postaci.
const INK_STEP = 0.005;
const EDGE_STEP = 0.01;
const CIRCLE_SAMPLES = 32;
// Brzeg kształtu to miejsca, które nie leżą w głębi innej części tej samej postaci.
const INSIDE = 1e-6;

/**
 * @param {import('../../src/fight/fighter-parser.js').Fighter} fighter opis zawodnika w pozie z rysunku
 * @returns {{
 *   uncovered: number, overshoot: number,
 *   uncoveredBy: (share: number) => number,
 *   gap: (x: number, y: number) => number,
 *   widest: (chain: number) => { x: number, y: number, radius: number },
 * }} uncovered — najdalej, jak tusz wystaje poza kształt; uncoveredBy — jak daleko wystaje tusz, gdy pominąć podaną
 *   część długości kresek wystającą najdalej (cienkie ozdoby: czułki, włosy); overshoot — najdalej, jak brzeg kształtu
 *   odstaje od tuszu całej postaci (koło w pustym miejscu); gap — odległość punktu areny od kształtu (ujemna
 *   w środku); widest — największe koło części: miejsce na kartce (jednostki rysunku) i promień w wielkościach postaci
 */
export function measureShape(fighter) {
  const { size, scale, origin, chains } = fighter;
  const bones = [];
  for (const { nodes, radii } of chains) {
    for (let k = 0; k + 1 < radii.length; k += 1) {
      bones.push([nodes[2 * k], nodes[2 * k + 1], nodes[2 * k + 2], nodes[2 * k + 3], radii[k], radii[k + 1]]);
    }
  }
  const gap = (x, y) => {
    let least = Infinity;
    for (const [ax, ay, bx, by, from, to] of bones) {
      const [dx, dy] = [bx - ax, by - ay];
      const square = dx * dx + dy * dy;
      const t = square > 0 ? Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / square)) : 0;
      least = Math.min(least, Math.hypot(x - ax - dx * t, y - ay - dy * t) - (from + (to - from) * t));
    }
    return least;
  };

  // Tusz: próbki wzdłuż kresek, każda z połową grubości kreski; kropka to jedna próbka.
  const ink = [];
  for (const { strokes } of chains) {
    for (const { points, lineWidth } of strokes) {
      ink.push([points[0], points[1], lineWidth / 2, 0]);
      for (let i = 2; i < points.length; i += 2) {
        const [dx, dy] = [points[i] - points[i - 2], points[i + 1] - points[i - 1]];
        const length = Math.hypot(dx, dy);
        const count = Math.max(1, Math.ceil(length / (INK_STEP * size)));
        for (let k = 1; k <= count; k += 1) ink.push([points[i - 2] + (dx * k) / count, points[i - 1] + (dy * k) / count, lineWidth / 2, length / count]);
      }
    }
  }
  const overs = ink.map(([x, y, half, weight]) => ({ over: Math.max(0, gap(x, y) + half), weight })).sort((a, b) => b.over - a.over);
  const total = overs.reduce((sum, { weight }) => sum + weight, 0);

  // Brzeg kształtu: okręgi węzłów i boki odcinków, bez miejsc w głębi innych części.
  const toInk = (x, y) => {
    let least = Infinity;
    for (const [inkX, inkY, half] of ink) least = Math.min(least, Math.hypot(x - inkX, y - inkY) - half);
    return least;
  };
  let overshoot = 0;
  const probe = (x, y) => {
    if (gap(x, y) < -INSIDE * size) return;
    overshoot = Math.max(overshoot, toInk(x, y));
  };
  for (const { nodes, radii } of chains) {
    radii.forEach((radius, k) => {
      for (let i = 0; i < CIRCLE_SAMPLES; i += 1) {
        const angle = (2 * Math.PI * i) / CIRCLE_SAMPLES;
        probe(nodes[2 * k] + radius * Math.cos(angle), nodes[2 * k + 1] + radius * Math.sin(angle));
      }
    });
  }
  for (const [ax, ay, bx, by, from, to] of bones) {
    const length = Math.hypot(bx - ax, by - ay);
    const count = Math.max(1, Math.ceil(length / (EDGE_STEP * size)));
    for (let k = 0; k <= count; k += 1) {
      const t = k / count;
      const radius = from + (to - from) * t;
      const [x, y] = [ax + (bx - ax) * t, ay + (by - ay) * t];
      probe(x - ((by - ay) / length) * radius, y + ((bx - ax) / length) * radius);
      probe(x + ((by - ay) / length) * radius, y - ((bx - ax) / length) * radius);
    }
  }

  return {
    uncovered: overs[0].over / size,
    uncoveredBy(share) {
      let passed = 0;
      for (const { over, weight } of overs) {
        passed += weight;
        if (passed > share * total) return over / size;
      }
      return 0;
    },
    overshoot: overshoot / size,
    gap,
    widest(chain) {
      const { nodes, radii } = chains[chain];
      const k = radii.indexOf(Math.max(...radii));
      return { x: origin.x + nodes[2 * k] / scale, y: origin.y + nodes[2 * k + 1] / scale, radius: radii[k] / size };
    },
  };
}
