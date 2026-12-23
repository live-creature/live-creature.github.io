// Pomiar zderzenia dwóch zawodników (E14-02) dla testów modułów i testów etapu walki: czy części dwóch ciał się krzyżują
// i jak głęboko w siebie wchodzą. Sprawdza każdą parę odcinków wprost, bez wiedzy o tym, które styki znalazł
// contacts.js — pilnuje go, więc nie może mu ufać. Skrzydła się nie zderzają (E16-05), więc nie liczą się i tutaj.
// Plik nie jest testem (nazwa bez `.test`).

/** Numery węzłów, odcinki (numer pierwszego węzła, drugi jest następny) i promienie wszystkich węzłów. */
function shapeOf({ chains }) {
  const bones = [];
  const nodes = [];
  let start = 0;
  for (const { role, radii } of chains) {
    if (role !== 'wing') {
      nodes.push(...radii.map((_, i) => start + i));
      for (let i = 0; i + 1 < radii.length; i += 1) bones.push(start + i);
    }
    start += radii.length;
  }
  return { nodes, bones, radii: chains.flatMap(({ radii }) => [...radii]) };
}

const side = (x, y, p, q) => (p[q + 2] - p[q]) * (y - p[q + 1]) - (p[q + 3] - p[q + 1]) * (x - p[q]);

/** Najgłębsze nałożenie kół jednego ciała na odcinki drugiego. */
function deepest(points, { nodes, radii }, line, { bones, radii: thick }) {
  let worst = 0;
  for (const i of nodes) {
    for (const bone of bones) {
      const q = 2 * bone;
      const [dx, dy] = [line[q + 2] - line[q], line[q + 3] - line[q + 1]];
      const [x, y] = [points[2 * i] - line[q], points[2 * i + 1] - line[q + 1]];
      const t = Math.min(1, Math.max(0, (x * dx + y * dy) / (dx * dx + dy * dy)));
      worst = Math.max(worst, radii[i] + thick[bone] + t * (thick[bone + 1] - thick[bone]) - Math.hypot(x - t * dx, y - t * dy));
    }
  }
  return worst;
}

/**
 * @param {{ size: number, chains: ReadonlyArray<{ radii: ReadonlyArray<number> }> }} first opisy zawodników (K-5)
 * @param {{ size: number, chains: ReadonlyArray<{ radii: ReadonlyArray<number> }> }} second
 * @param {{ positions: Float64Array, velocities: Float64Array, masses: Float64Array }} bodyA ich ciała
 * @param {{ positions: Float64Array, velocities: Float64Array, masses: Float64Array }} bodyB
 * @returns {{ crossings: () => number, depth: () => number, momentum: () => [number, number], kinetic: () => number }}
 *   crossings — ile par odcinków dwóch ciał się przecina (osiami); depth — najgłębsze nałożenie kształtów w wielkościach
 *   postaci; momentum, kinetic — pęd i energia ruchu obu ciał razem
 */
export function measureOverlap(first, second, bodyA, bodyB) {
  const [a, b] = [shapeOf(first), shapeOf(second)];
  const [u, v] = [bodyA.positions, bodyB.positions];
  return {
    crossings() {
      let count = 0;
      for (const i of a.bones) {
        for (const k of b.bones) {
          const [p, q] = [2 * i, 2 * k];
          if (side(u[p], u[p + 1], v, q) * side(u[p + 2], u[p + 3], v, q) >= 0) continue;
          if (side(v[q], v[q + 1], u, p) * side(v[q + 2], v[q + 3], u, p) < 0) count += 1;
        }
      }
      return count;
    },
    depth: () => Math.max(deepest(u, a, v, b), deepest(v, b, u, a)) / first.size,
    momentum() {
      let [x, y] = [0, 0];
      for (const { masses, velocities } of [bodyA, bodyB]) {
        masses.forEach((mass, i) => {
          x += mass * velocities[2 * i];
          y += mass * velocities[2 * i + 1];
        });
      }
      return [x, y];
    },
    kinetic() {
      let sum = 0;
      for (const { masses, velocities } of [bodyA, bodyB]) {
        masses.forEach((mass, i) => (sum += (mass * (velocities[2 * i] ** 2 + velocities[2 * i + 1] ** 2)) / 2));
      }
      return sum;
    },
  };
}
