// Falowanie spoczynkowe (E4-05, E5-03; wydzielone z rig.js w E6-01): boczna fala wędrująca od głowy
// do ogona. Siła to powrót do pozy przesunięty o cel wychylenia węzła w poprzek ciała — ta sama sztywność, z jaką
// ciało trzyma kształt (physics/pose-match.js), więc amplituda odpowiada ~swayFraction osi niezależnie od ustawień.
// Rig odejmuje od fali ruch całego ciała (body.flex, E12-05): stworek stoi na nogach, więc faluje reszta.
// Liczona w każdym kroku fizyki z czasu symulacji, więc nie zależy od klatek i jest deterministyczna;
// dwie niewspółmierne częstotliwości nie powtarzają się jak metronom. Dynamika dopasowana do rysunku
// (E5-03): tempo życia z wielkości stworka (to samo co oddechu — liczy je rig), wydłużony stworek
// faluje wyraźniejszą falą wędrującą niż okrągły.
// Kierunek „w poprzek” to normalna bieżącego ciała w węźle, nie osi rysunku (E6-01): zgięte albo
// obrócone ciało (szturchnięcie, zachowania) dalej faluje na boki — stała normalna osi pchałaby
// zgiętą część wzdłuż niej i rozciągała segmenty (pomiar E6-01). Na prostym ciele obie są tym samym.
// Siłą falowania sterują zachowania (K-4): poziom 0…1 z pokręteł rig-a, więc tryb może falowanie
// wyciszyć. Moduł nie ma stanu — wynik zależy od czasu, poziomu i bieżącego kształtu łańcucha.
// Czysta logika bez DOM (D-16), bez alokacji w kroku (§4.4); parametry w grupie idle (§4.5).

// Krótszy wektor kierunku znaczy węzły w jednym punkcie (ta sama granica co w skin.js).
const DEGENERATE = 1e-9;

/**
 * @param {{ count: number, positions: Float64Array, velocities: Float64Array }} chain
 *   kręgosłup — z położeń węzłów bierze bieżący kierunek ciała, do prędkości dolicza siłę
 * @param {{
 *   stiffnessHz: number,
 *   axis: { length: number, normX: number, normY: number, elongation: number },
 *   tempo: number,
 * }} body stiffnessHz — jak szybko ciało wraca do kształtu (grupa play); axis — oś rysunku (jej normalna to kierunek
 *   zapasowy, gdy węzły chwilowo nie wyznaczają kierunku ciała); tempo — mnożnik częstotliwości
 *   z wielkości stworka (rig: mały żyje szybciej)
 * @param {{ idle: { swayFraction: number, frequencyHz: number, secondFrequencyRatio: number,
 *   secondAmplitude: number, wavePhase: number, headCalm: number, referenceElongation: number,
 *   waveScaleMin: number, waveScaleMax: number } }} config
 * @returns {{ apply: (dt: number, time: number, level: number) => void }} apply — dolicza siłę
 *   falowania do prędkości węzłów przed krokiem fizyki: dt — krok (s), time — zegar symulacji (s),
 *   level — siła falowania 0…1 (1 — pełne falowanie, 0 — żadnego)
 */
export function createSway(chain, { stiffnessHz, axis, tempo }, config) {
  const { idle } = config;
  const swayAmplitude = idle.swayFraction * axis.length;
  const { normX, normY } = axis;
  const segments = chain.count - 1;
  // Przesunięcie fazy między węzłami mnoży się przez wydłużoność (widełki ją ucinają — może być
  // nieskończona): wąż faluje wyraźną falą wędrującą, okrągły kleks kołysze się w całości.
  const waveScale = Math.min(idle.waveScaleMax, Math.max(idle.waveScaleMin, axis.elongation / idle.referenceElongation));
  const gain = (2 * Math.PI * stiffnessHz) ** 2 / (1 + idle.secondAmplitude);

  function apply(dt, time, level) {
    const amplitude = swayAmplitude * level;
    if (amplitude === 0) return;
    const { frequencyHz, secondFrequencyRatio, secondAmplitude, wavePhase, headCalm } = idle;
    const base = 2 * Math.PI * frequencyHz * tempo * time;
    const second = base * secondFrequencyRatio;
    const phase = wavePhase * waveScale;
    const p = chain.positions;
    const v = chain.velocities;
    for (let i = 0; i < chain.count; i += 1) {
      const wave =
        Math.sin(base + phase * i) + secondAmplitude * Math.sin(second + phase * secondFrequencyRatio * i);
      // Głowa spokojniejsza od ogona: wychylenie rośnie wzdłuż ciała.
      const target = amplitude * (headCalm + ((1 - headCalm) * i) / segments) * wave;
      // Kierunek ciała w węźle: różnica sąsiadów, na końcach jednostronna — jak styczna ramki w rig.js.
      // Normalna leży po tej samej stronie co normalna osi rysunku (parser: (−dirY, dirX)).
      const prev = i > 0 ? i - 1 : 0;
      const next = i < segments ? i + 1 : segments;
      const tx = p[2 * next] - p[2 * prev];
      const ty = p[2 * next + 1] - p[2 * prev + 1];
      const length = Math.hypot(tx, ty);
      let nx = normX;
      let ny = normY;
      // Węzły w jednym punkcie albo wartość nieskończona (stan przed bezpiecznikiem ograniczeń)
      // nie wyznaczają kierunku — wtedy normalna osi rysunku.
      if (length > DEGENERATE && length < Infinity) {
        nx = -ty / length;
        ny = tx / length;
      }
      v[2 * i] += nx * target * gain * dt;
      v[2 * i + 1] += ny * target * gain * dt;
    }
  }

  return { apply };
}
