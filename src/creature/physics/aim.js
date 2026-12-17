// Kierunek szturchnięcia stworka Zabawy (E12-05): dokąd poleci od palca. Liczy się z tego, co widać, bo stworek ma jeden
// kręgosłup, a nogi i głowa to tusz z boku osi: kierunek do kręgosłupa zawodził daleko od niej — czworonóg stuknięty
// z lewej w nogę leciał w lewo. Zawodnik ma osobne części, więc jego kierunek liczy poke.js. Dwie składowe:
//   - miejsce palca w ramce stworka, w jego własnych proporcjach: z lewej w prawo, od dołu w górę, przy rogach na ukos;
//   - strona, po której palec dotknął najbliższego tuszu: u chudego, pochylonego stworka ramka nie mówi, czy palec jest
//     po lewej, a pod stopą na brzegu ramki rzucałaby go głównie w bok zamiast w górę.
// Czysta logika bez DOM (D-16) i bez alokacji przy stuknięciu (§4.4).

/**
 * @param {ReadonlyArray<{ points: ArrayLike<number>, lineWidth: number }>} strokes kreski w bieżącej pozie (skin.js)
 * @param {{ nearWeight: number, thinnest: number }} options grupa play.aim w creature-config.js
 * @returns {(x: number, y: number, reach: number, out: { x: number, y: number }) => void} kierunek długości 1 pisany do
 *   out; reach — zasięg palca (0 — sam punkt); palec dokładnie w środku ramki — w górę
 */
export function createAim(strokes, { nearWeight, thinnest }) {
  return function aim(x, y, reach, out) {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    let nearest = Infinity;
    let nearX = 0;
    let nearY = 0;
    for (let s = 0; s < strokes.length; s += 1) {
      const { points, lineWidth } = strokes[s];
      const half = lineWidth / 2;
      for (let i = 0; i < points.length; i += 2) {
        const px = points[i];
        const py = points[i + 1];
        minX = Math.min(minX, px - half);
        maxX = Math.max(maxX, px + half);
        minY = Math.min(minY, py - half);
        maxY = Math.max(maxY, py + half);
        // Najbliższy punkt odcinka od poprzedniego punktu kreski (pierwszy — sam punkt).
        const fromX = i > 0 ? points[i - 2] : px;
        const fromY = i > 0 ? points[i - 1] : py;
        const dx = px - fromX;
        const dy = py - fromY;
        const length2 = dx * dx + dy * dy;
        const t = length2 > 0 ? Math.min(1, Math.max(0, ((x - fromX) * dx + (y - fromY) * dy) / length2)) : 0;
        const offX = fromX + t * dx - x;
        const offY = fromY + t * dy - y;
        const distance = Math.hypot(offX, offY);
        if (distance >= nearest) continue;
        nearest = distance;
        nearX = offX;
        nearY = offY;
      }
    }
    const longer = Math.max(maxX - minX, maxY - minY);
    out.x = (minX + maxX - 2 * x) / Math.max(maxX - minX, thinnest * longer);
    out.y = (minY + maxY - 2 * y) / Math.max(maxY - minY, thinnest * longer);
    if (nearest < reach) {
      const share = (nearWeight * (1 - nearest / reach)) / reach;
      out.x += share * nearX;
      out.y += share * nearY;
    }
    const length = Math.hypot(out.x, out.y);
    if (length > 1e-6) {
      out.x /= length;
      out.y /= length;
    } else {
      out.x = 0;
      out.y = -1;
    }
  };
}
