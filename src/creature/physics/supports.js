// Punkty podparcia z obrysu tuszu (E12-01): stworek Zabawy ma tylko kręgosłup, a jego nogi, brzuch i uszy to tusz
// przypięty z boku osi. Podłoga i ściany muszą więc dotykać rysunku, a nie węzłów. Z całego tuszu wystarczy kilkadziesiąt
// punktów, a koszt kroku nie zależy od ich liczby w rysunku:
//   - najdalsze w kilkunastu kierunkach: na płaskim podłożu sztywne ciało w każdym obrocie leży na którymś z nich;
//   - najdalsze po obu stronach osi w kolejnych pasmach wzdłuż ciała: ciało się zgina, więc także środkowe łapy
//     czworonoga dotykają podłogi, choć żadna nie jest skrajna (pomiar E12-05: wchodziły w nią na 6% osi).
// Czysta funkcja bez DOM (D-16).

/**
 * @param {ReadonlyArray<{ lineWidth: number, points: ArrayLike<number>, pins: ArrayLike<number> }>} strokes kreski
 *   z przypięciami [s0, d0, …] do jednego łańcucha
 * @param {{ directions: number, bands: number }} options directions — w ilu kierunkach szukać najdalszych punktów;
 *   bands — w ilu pasmach wzdłuż osi
 * @returns {Array<{ s: number, d: number, radius: number }>} podparcia bez powtórzeń: miejsce na łańcuchu jak
 *   w przypięciach i promień — połowa grubości kreski
 */
export function outlineSupports(strokes, { directions, bands }) {
  const found = new Map();
  /** Dokłada punkt tuszu o największym zasięgu; zasięg −Infinity — punkt się nie liczy. */
  const addFarthest = (reachOf) => {
    let farthest = -Infinity;
    let key = '';
    let support = null;
    strokes.forEach((stroke, strokeIndex) => {
      for (let i = 0; i < stroke.points.length; i += 2) {
        const reach = reachOf(stroke, i);
        if (reach <= farthest) continue;
        farthest = reach;
        key = `${strokeIndex}:${i}`;
        support = { s: stroke.pins[i], d: stroke.pins[i + 1], radius: stroke.lineWidth / 2 };
      }
    });
    if (support !== null) found.set(key, support);
  };
  for (let k = 0; k < directions; k += 1) {
    const angle = (2 * Math.PI * k) / directions;
    const [dirX, dirY] = [Math.cos(angle), Math.sin(angle)];
    addFarthest(({ points, lineWidth }, i) => points[i] * dirX + points[i + 1] * dirY + lineWidth / 2);
  }
  for (let band = 0; band < bands; band += 1) {
    for (const side of [-1, 1]) {
      addFarthest(({ pins, lineWidth }, i) =>
        Math.min(bands - 1, Math.floor(pins[i] * bands)) === band ? side * pins[i + 1] + lineWidth / 2 : -Infinity,
      );
    }
  }
  return [...found.values()];
}
