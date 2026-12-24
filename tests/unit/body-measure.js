// Pomiary wspólnego ciała (E12-04) dla testów modułów i testów etapu walki: wszystko w wielkościach postaci, więc próg
// znaczy to samo dla małej i dużej. Pomiar czyta tylko położenia i prędkości — nie zna wnętrza silnika, którego pilnuje.
// Plik nie jest testem (nazwa bez `.test`).

/**
 * @param {{ size: number, chains: ReadonlyArray<object> }} description opis, z którego powstało ciało (body.js)
 * @param {{ positions: Float64Array, velocities: Float64Array, masses: Float64Array, facing?: () => number,
 *   chains: ReadonlyArray<{ count: number, positions: Float64Array }> }} body odwrócone (E16-06) mierzy się względem odbitej
 *   pozy z rysunku
 * @param {number} [floor] wysokość podłoża
 */
export function measureBody({ size, chains }, body, floor = 0) {
  const { positions, velocities, masses } = body;
  const rest = Float64Array.from(chains.flatMap(({ nodes }) => [...nodes]));
  const mass = masses.reduce((sum, value) => sum + value, 0);
  const starts = [];
  chains.reduce((start, chain) => (starts.push(start), start + chain.masses.length), 0);
  const center = (values) => {
    let [x, y] = [0, 0];
    masses.forEach((value, i) => {
      x += (value * values[2 * i]) / mass;
      y += (value * values[2 * i + 1]) / mass;
    });
    return [x, y];
  };
  const [restX, restY] = center(rest);
  const side = () => body.facing?.() ?? 1;
  let isOver = false; // część ciała wyszła za krawędź platformy i nie wróciło ono jeszcze całe nad jej górę

  return {
    /** Środek masy [x, y]. */
    center: () => center(positions).map((value) => value / size),
    /** Największa odległość węzła od jego miejsca w pozie z rysunku (najlepszy obrót według mas). */
    deformation() {
      const [x, y] = center(positions);
      let [along, across] = [0, 0];
      masses.forEach((value, i) => {
        const [ax, ay, bx, by] = [side() * (rest[2 * i] - restX), rest[2 * i + 1] - restY, positions[2 * i] - x, positions[2 * i + 1] - y];
        along += value * (ax * bx + ay * by);
        across += value * (ax * by - ay * bx);
      });
      const length = Math.hypot(along, across);
      const [cos, sin] = [along / length, across / length];
      let worst = 0;
      masses.forEach((_, i) => {
        const [ax, ay] = [side() * (rest[2 * i] - restX), rest[2 * i + 1] - restY];
        worst = Math.max(worst, Math.hypot(x + cos * ax - sin * ay - positions[2 * i], y + sin * ax + cos * ay - positions[2 * i + 1]));
      });
      return worst / size;
    },
    /** Prędkość najszybszego węzła. */
    fastest: () => masses.reduce((top, _, i) => Math.max(top, Math.hypot(velocities[2 * i], velocities[2 * i + 1])), 0) / size,
    /** Energia kinetyczna i potencjalna na jednostkę masy przy danej grawitacji (wielkości/s²); zero na podłożu w spoczynku. */
    energy(gravity) {
      let kinetic = 0;
      masses.forEach((value, i) => (kinetic += (value * (velocities[2 * i] ** 2 + velocities[2 * i + 1] ** 2)) / 2));
      return kinetic / mass / size ** 2 + (gravity * (floor - center(positions)[1])) / size;
    },
    /** Jak głęboko pod podłożem jest najniższe podparcie: koło węzła albo punkt obrysu. */
    depth() {
      let lowest = -Infinity;
      chains.forEach((chain, index) => {
        const p = body.chains[index].positions;
        if (chain.supports) {
          for (const { s, d, radius } of chain.supports) {
            const i = Math.min(chain.masses.length - 2, Math.floor(s * (chain.masses.length - 1)));
            const f = s * (chain.masses.length - 1) - i;
            const [dx, dy] = [p[2 * i + 2] - p[2 * i], p[2 * i + 3] - p[2 * i + 1]];
            lowest = Math.max(lowest, p[2 * i + 1] + f * dy + (side() * d * dx) / Math.hypot(dx, dy) + radius);
          }
        }
        chain.radii?.forEach((radius, i) => (lowest = Math.max(lowest, p[2 * i + 1] + radius)));
      });
      return (lowest - floor) / size;
    },
    /**
     * Jak głęboko pod górą platformy jest oś ciała: próbki wzdłuż każdego odcinka każdej części. Co wyszło za krawędź, może
     * zwisać przed platformą (D-42), więc ciało nie liczy się od tej chwili, dopóki nie wróci nad górę całe, z grubością.
     * Wołane co krok.
     */
    boneDepth({ y, minX, maxX }) {
      let deepest = 0;
      let isInside = true;
      let isUp = true;
      for (const [c, { count, positions: p }] of body.chains.entries()) {
        for (let i = 0; i < count; i += 1) if (p[2 * i + 1] + chains[c].radii[i] > y + 0.0025 * size) isUp = false;
        for (let i = 0; i < 2 * count - 2; i += 2) {
          for (let f = 0; f <= 1; f += 0.125) {
            const [px, py] = [p[i] + (p[i + 2] - p[i]) * f, p[i + 1] + (p[i + 3] - p[i + 1]) * f];
            if (px < minX || px > maxX) isInside = false;
            deepest = Math.max(deepest, py - y);
          }
        }
      }
      if (!isInside) isOver = true;
      else if (isUp) isOver = false;
      return isOver ? 0 : deepest / size;
    },
    /** Największe względne wydłużenie albo skrócenie odcinka. */
    stretch() {
      let worst = 0;
      chains.forEach(({ masses: { length } }, index) => {
        for (let i = starts[index] + 1; i < starts[index] + length; i += 1) {
          const now = Math.hypot(positions[2 * i] - positions[2 * i - 2], positions[2 * i + 1] - positions[2 * i - 1]);
          const drawn = Math.hypot(rest[2 * i] - rest[2 * i - 2], rest[2 * i + 1] - rest[2 * i - 1]);
          worst = Math.max(worst, Math.abs(now / drawn - 1));
        }
      });
      return worst;
    },
    /** Największe rozejście stawu: odległość początku części od jej miejsca na części, z której wyrasta. */
    jointGap() {
      let worst = 0;
      chains.forEach(({ parent, joint }, index) => {
        if (parent === undefined || parent === null) return;
        const last = chains[parent].masses.length - 2;
        const a = 2 * (starts[parent] + Math.min(last, Math.floor(joint.s * (last + 1))));
        const c = 2 * starts[index];
        const place = (p) => [p[a + 2] - p[a], p[a + 3] - p[a + 1], p[c] - p[a], p[c + 1] - p[a + 1]];
        const [rx, ry, qx, qy] = place(rest);
        const [dx, dy, px, py] = place(positions);
        const [drawn, now] = [Math.hypot(rx, ry), Math.hypot(dx, dy)];
        const along = (qx * rx + qy * ry) / drawn ** 2;
        const across = (side() * (qy * rx - qx * ry)) / drawn;
        worst = Math.max(worst, Math.hypot(along * dx - (across * dy) / now - px, along * dy + (across * dx) / now - py));
      });
      return worst / size;
    },
  };
}

/** Powtarzalna losowość 0…1 o stałym ziarnie. */
export function seeded(seed) {
  let state = seed;
  return () => (state = (state * 16807) % 2147483647) / 2147483647;
}

/**
 * Ten sam zawodnik o przeciętnych cechach: walczy dokładnie tak, jak mówią ustawienia, więc test reguł walki nie zależy od
 * proporcji rysunku (fighter-traits.js).
 */
export const average = (fighter) => ({ ...fighter, traits: { reach: 0.5, power: 0.5, weight: 0.5, jump: 0.5, sight: 0.5 } });
