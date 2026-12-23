// Dopasowanie do pozy z rysunku (E12-01): pamięć kształtu ciała, które swobodnie lata i obraca się. Stworek z etapu 4
// miał pozę przybitą do sceny (sprężyny), a ciało z grawitacją nosi ją ze sobą: w każdym kroku szukamy miejsca
// i obrotu, w którym rysunek najlepiej pasuje do bieżących węzłów, i ciągniemy każdy węzeł do jego miejsca w tej pozie.
// Środek i obrót waży się siłą, z jaką węzeł wraca do pozy, a nie samą masą. Kręgosłup trzyma pozę sztywniej niż
// kończyny, więc przy wagach z masy siły nie znosiłyby się: odkształcone ciało samo by sunęło i się obracało (pomiar
// E12-01: 0,5 j. na sekundę i narastający obrót; przy wagach z siły — zero z dokładnością zaokrągleń).
// Powrót jest niejawny: część drogi do celu w jednym kroku to k/(1 + k), k = (2π·Hz·dt)², więc nawet bardzo sztywna
// część dochodzi do celu i nigdy go nie przeskakuje. Czysta logika bez alokacji w kroku (§4.4) i bez DOM (D-16).

/**
 * @param {{ positions: Float64Array, masses: Float64Array }} nodes węzły ciała; poza z chwili wywołania to poza
 *   z rysunku, do której ciało wraca
 * @param {{ stiffnessHz: ArrayLike<number>, dt: number }} options stiffnessHz — jak szybko węzeł wraca do pozy:
 *   częstotliwość drgań w Hz, niezależna od masy węzła; dt — czas jednego kroku w sekundach
 * @returns {{
 *   goals: Float64Array,
 *   aim: () => void,
 *   pull: (tone: number) => void,
 *   mirror: () => void,
 *   angle: () => number,
 * }} goals — miejsca węzłów w dopasowanej pozie [x0, y0, …], pisze je aim(); aim — dopasowuje pozę do bieżących
 *   węzłów; pull — przesuwa węzły w stronę goals; tone — napięcie mięśni 0…1 (wspólny
 *   mnożnik wszystkich części, więc siły dalej się znoszą); mirror — odtąd pozą jest lustrzane odbicie dotychczasowej
 *   w poziomie, razem z jej obrotem: węzły odbija wołający; angle — obrót pozy z ostatniego aim() w radianach, −π…π
 *   (0 — jak na rysunku)
 */
export function createPoseMatch({ positions, masses }, { stiffnessHz, dt }) {
  const count = masses.length;
  const share = new Float64Array(count); // część drogi do celu w jednym kroku
  const weights = new Float64Array(count); // siła powrotu węzła: waga w środku i obrocie pozy
  let total = 0;
  for (let i = 0; i < count; i += 1) {
    const k = (2 * Math.PI * stiffnessHz[i] * dt) ** 2;
    share[i] = k / (1 + k);
    weights[i] = masses[i] * share[i];
    total += weights[i];
  }
  // Poza z rysunku względem swojego środka — liczona raz, bo wagi są stałe.
  const rest = new Float64Array(2 * count);
  let spread = 0; // rozrzut pozy: miara, od której obrót jest wiarygodny
  {
    let x = 0;
    let y = 0;
    for (let i = 0; i < count; i += 1) {
      x += (weights[i] * positions[2 * i]) / total;
      y += (weights[i] * positions[2 * i + 1]) / total;
    }
    for (let i = 0; i < count; i += 1) {
      rest[2 * i] = positions[2 * i] - x;
      rest[2 * i + 1] = positions[2 * i + 1] - y;
      spread += weights[i] * (rest[2 * i] ** 2 + rest[2 * i + 1] ** 2);
    }
  }
  const goals = Float64Array.from(positions);
  let cos = 1;
  let sin = 0;

  function aim() {
    let x = 0;
    let y = 0;
    for (let i = 0; i < count; i += 1) {
      x += weights[i] * positions[2 * i];
      y += weights[i] * positions[2 * i + 1];
    }
    x /= total;
    y /= total;
    let along = 0;
    let across = 0;
    for (let i = 0; i < count; i += 1) {
      const restX = rest[2 * i];
      const restY = rest[2 * i + 1];
      const nowX = positions[2 * i] - x;
      const nowY = positions[2 * i + 1] - y;
      along += weights[i] * (restX * nowX + restY * nowY);
      across += weights[i] * (restX * nowY - restY * nowX);
    }
    const length = Math.hypot(along, across);
    // Ciało zgniecione tak, że obrót jest nieokreślony (sam szum zaokrągleń), zostaje przy poprzednim.
    if (length > 1e-9 * spread) {
      cos = along / length;
      sin = across / length;
    }
    for (let i = 0; i < count; i += 1) {
      goals[2 * i] = x + cos * rest[2 * i] - sin * rest[2 * i + 1];
      goals[2 * i + 1] = y + sin * rest[2 * i] + cos * rest[2 * i + 1];
    }
  }

  function pull(tone) {
    for (let i = 0; i < count; i += 1) {
      positions[2 * i] += tone * share[i] * (goals[2 * i] - positions[2 * i]);
      positions[2 * i + 1] += tone * share[i] * (goals[2 * i + 1] - positions[2 * i + 1]);
    }
  }

  function mirror() {
    for (let i = 0; i < 2 * count; i += 2) rest[i] = -rest[i];
    sin = -sin;
  }

  return { goals, aim, pull, mirror, angle: () => Math.atan2(sin, cos) };
}
