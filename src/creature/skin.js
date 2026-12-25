// Skóra stworka (E6-06): rysunek przypięty do kręgosłupa (D-13) i jego deformacja. Każdy punkt kreski
// ma przypięcie (s, d) z parsera — położenie wzdłuż osi i odsunięcie w poprzek — a w pozie leży na
// gładkiej krzywej Hermite'a (Catmulla-Roma) przez węzły kręgosłupa, odsunięty w poprzek o d wzdłuż
// ciągłej normalnej (E5-02), razy grubość ciała w tym miejscu. Na prostym, spoczynkowym kręgosłupie
// krzywa jest dokładnie prostą, a przy grubości 1 poza odtwarza rysunek co do punktu.
// Skóra nie zna fizyki: węzły i grubość pisze jej właściciel — rig u hosta (stan fizyki, squash &
// stretch, oddech i mnożnik trybu) albo lustro u gościa (poza z silnika hosta, D-02) — więc obie strony
// deformują rysunek tą samą funkcją. Bez DOM (D-16), bez alokacji w klatce: zdeformowane kreski są
// pisane w miejsce prealokowanych tablic (§4.4).

/**
 * @param {{
 *   spine: ReadonlyArray<number>,
 *   axis: { dirX: number, dirY: number },
 *   strokes: ReadonlyArray<{ id: number, lineWidth: number, points: ReadonlyArray<number>, pins: ReadonlyArray<number>,
 *     along?: ReadonlyArray<number> }>,
 * }} description opis postaci (parser): węzły spoczynkowe kręgosłupa [x0, y0, …] od głowy — ich liczba
 *   to liczba węzłów skóry — kierunek osi (zapasowa styczna) i kreski z przypięciami [s0, d0, …]; along — przesunięcie
 *   każdego punktu wzdłuż osi, dla tuszu, który wystaje za jej koniec (ozdoby zawodnika); brak znaczy zera
 * @returns {{
 *   nodes: Float64Array,
 *   widths: Float64Array,
 *   strokes: Array<{ id: number, lineWidth: number, points: Float64Array }>,
 *   pose: () => void,
 *   locate: (s: number, d: number, target: { x: number, y: number, dirX?: number, dirY?: number }) => void,
 * }} nodes — węzły [x0, y0, …], z których liczy się poza (na starcie spoczynkowe), i widths — grubość
 *   ciała w każdym węźle, mnożnik odsunięcia w poprzek (na starcie 1): pisze je właściciel przed pose
 *   i locate; strokes — zdeformowane kreski w kolejności rysowania (points aktualizuje pose(), kształt
 *   jak w drawStrokes: { points, lineWidth } bez danych fizyki); locate — punkt (s, d) na bieżącej pozie
 *   i jednostkowa styczna kręgosłupa w tym miejscu (dirX, dirY — kierunek głowa→ogon), pisane do target
 */
export function createSkin({ spine, axis, strokes: described }) {
  const count = spine.length / 2;
  const segments = count - 1;
  const nodes = Float64Array.from(spine);
  const widths = new Float64Array(count).fill(1);

  // Renderer dostaje dokładnie kształt, który rysuje drawStrokes ({ points, lineWidth }) — przypięcia są osobno.
  const strokes = described.map(({ id, lineWidth, points }) => ({
    id,
    lineWidth,
    points: Float64Array.from(points),
  }));

  // Przypięcie punktu nigdy się nie zmienia, więc jego odcinek łańcucha i ułamek na tym odcinku liczą się raz, a nie
  // w każdej klatce: gotowy zawodnik ma do 2,5 tysiąca punktów (E19-02). Punkty stoją po kolei, kreska za kreską;
  // ostatnie miejsce należy do locate.
  const total = described.reduce((sum, { pins }) => sum + pins.length / 2, 0);
  const segmentOf = new Int32Array(total + 1);
  const shares = new Float64Array(total + 1);
  const offsets = new Float64Array(total + 1);
  const leads = new Float64Array(total + 1);
  let pinned = 0;
  for (const { pins, along } of described) {
    for (let i = 0; i < pins.length; i += 2) {
      pin(pinned, pins[i], pins[i + 1]);
      if (along !== undefined) leads[pinned] = along[i / 2];
      pinned += 1;
    }
  }

  // Wyniki pośrednie w tablicach, a nie w zmiennych wspólnych dla funkcji: każdy zapis ułamka do takiej zmiennej tworzy
  // w V8 nowy obiekt, a klatka ma niczego nie tworzyć (§4.4).
  const tangents = new Float64Array(2 * count); // styczne węzłów [x0, y0, …]
  const spot = new Float64Array(2); // punkt z locate
  const direction = new Float64Array(2); // jednostkowa styczna w ostatnim punkcie z place (głowa→ogon)

  /** Zapisuje przypięcie (s, d) pod numerem k: położenie wzdłuż osi → odcinek łańcucha i ułamek na nim. */
  function pin(k, s, d) {
    const t = s * segments;
    const j = Math.min(Math.floor(t), segments - 1); // s=1 trafia w koniec ostatniego odcinka
    segmentOf[k] = j;
    shares[k] = t - j;
    offsets[k] = d;
  }

  /** Styczna węzła do ramki Hermite'a: połówkowa różnica sąsiadów (Catmull–Rom), na końcach jednostronna. */
  function measureTangent(i) {
    const prev = i > 0 ? i - 1 : i;
    const next = i < segments ? i + 1 : i;
    const scale = next - prev === 2 ? 0.5 : 1;
    tangents[2 * i] = (nodes[2 * next] - nodes[2 * prev]) * scale;
    tangents[2 * i + 1] = (nodes[2 * next + 1] - nodes[2 * prev + 1]) * scale;
  }

  /**
   * Punkty na bieżącym (zgiętym) łańcuchu, od przypięcia o numerze first, pisane kolejno do out. Pozycja i styczna
   * pochodzą z krzywej Hermite'a przez węzły (E5-02): ramka jest ciągła wzdłuż całego ciała,
   * więc punkt odsunięty o d nie skacze na granicach segmentów — stara ramka odcinkowa skakała
   * tam o 2·|d|·sin(Δθ/2) i fałdowała tusz po wewnętrznej stronie łuku (pomiar E5-01).
   * Na prostym kręgosłupie krzywa redukuje się do prostej (liniowa precyzja Catmulla-Roma).
   * Wcześniej trzeba policzyć styczne węzłów (measureTangent). Cała kreska naraz, bo funkcji wołanej dla każdego
   * punktu osobno V8 nie wkleja w pętlę.
   */
  function place(first, out) {
    let tx = 0;
    let ty = 0;
    for (let k = first, at = 0; at < out.length; k += 1, at += 2) {
      const j = segmentOf[k];
      const f = shares[k];
      const ax = nodes[2 * j];
      const ay = nodes[2 * j + 1];
      const bx = nodes[2 * j + 2];
      const by = nodes[2 * j + 3];
      const m0x = tangents[2 * j];
      const m0y = tangents[2 * j + 1];
      const m1x = tangents[2 * j + 2];
      const m1y = tangents[2 * j + 3];
      // Baza Hermite'a: pozycja na krzywej…
      const f2 = f * f;
      const f3 = f2 * f;
      const h00 = 2 * f3 - 3 * f2 + 1;
      const h10 = f3 - 2 * f2 + f;
      const h01 = -2 * f3 + 3 * f2;
      const h11 = f3 - f2;
      const cx = h00 * ax + h10 * m0x + h01 * bx + h11 * m1x;
      const cy = h00 * ay + h10 * m0y + h01 * by + h11 * m1y;
      // …i styczna z pochodnej — z niej ciągła normalna dla odsunięcia w poprzek.
      const d00 = 6 * f2 - 6 * f;
      const d10 = 3 * f2 - 4 * f + 1;
      const d11 = 3 * f2 - 2 * f;
      tx = d00 * (ax - bx) + d10 * m0x + d11 * m1x;
      ty = d00 * (ay - by) + d10 * m0y + d11 * m1y;
      const length = Math.sqrt(tx * tx + ty * ty); // Math.hypot jest wolniejszy i tworzy obiekty
      if (length > 1e-9) {
        tx /= length;
        ty /= length;
      } else {
        // Styczna chwilowo zerowa (skrajne zaburzenie): kierunek z osi spoczynkowej.
        tx = axis.dirX;
        ty = axis.dirY;
      }
      // Odsunięcie w poprzek osi razy grubość ciała w tym miejscu (squash & stretch i oddychanie),
      // liniowo między węzłami; w chwili ożywienia skala to dokładnie 1, więc pierwsza poza
      // odtwarza rysunek co do punktu.
      const across = offsets[k] * (widths[j] + (widths[j + 1] - widths[j]) * f);
      const lead = leads[k];
      out[at] = cx + tx * lead - ty * across;
      out[at + 1] = cy + ty * lead + tx * across;
    }
    direction[0] = tx;
    direction[1] = ty;
  }

  /** Przelicza zdeformowane punkty kresek z bieżących węzłów i grubości (raz na klatkę). */
  function pose() {
    for (let i = 0; i < count; i += 1) measureTangent(i);
    let first = 0;
    for (let s = 0; s < strokes.length; s += 1) {
      const { points } = strokes[s];
      place(first, points);
      first += points.length / 2;
    }
  }

  /**
   * Punkt (s, d) na bieżącej pozie (np. środek oka) pisany do target — bez alokacji. Razem
   * z położeniem zapisuje jednostkową styczną kręgosłupa w tym miejscu (dirX, dirY — kierunek
   * głowa→ogon): po niej widać, jak ta część ciała jest teraz obrócona (E5-07: powieki obracają
   * się razem z głową). Styczne swoich węzłów liczy sam, bo właściciel mógł je przesunąć po ostatnim pose.
   * @param {number} s położenie wzdłuż osi 0…1
   * @param {number} d odsunięcie w poprzek
   * @param {{ x: number, y: number, dirX?: number, dirY?: number }} target
   */
  function locate(s, d, target) {
    pin(total, s, d);
    const j = segmentOf[total];
    measureTangent(j);
    measureTangent(j + 1);
    place(total, spot);
    target.x = spot[0];
    target.y = spot[1];
    target.dirX = direction[0];
    target.dirY = direction[1];
  }

  return { nodes, widths, strokes, pose, locate };
}
