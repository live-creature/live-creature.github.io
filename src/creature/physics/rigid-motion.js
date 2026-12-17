// Ruch ciała jako całości (E12-01): środek masy, jego prędkość i obrót wszystkich węzłów naraz. Galaretowate ciało
// porusza się jak bryła i dopiero na tym tle się odkształca, więc dwie rzeczy liczą się względem tego ruchu:
//   - tłumienie (body.js): gasi drgania, a nie lot — opór każdego węzła z osobna, jak dawniej w sprężynach Zabawy, hamuje lekkie
//     części mocniej niż ciężkie i pod grawitacją rozciąga ciało (pomiar E12-01: po 0,5 s spadania 45 i 228 j.);
//   - niesienie ciężaru (ground.js): podłoże podpiera całe ciało, a nie samą stopę.
// Czysta logika na tablicach węzłów, bez alokacji w kroku (§4.4) i bez DOM (D-16).

/**
 * @param {{ positions: Float64Array, velocities: Float64Array, masses: Float64Array }} nodes węzły ciała: płaskie
 *   listy [x0, y0, …] i masa każdego węzła (> 0)
 * @returns {{
 *   mass: number, x: number, y: number, velocityX: number, velocityY: number, spin: number, inertia: number,
 *   measure: () => void,
 *   locate: () => void,
 *   add: (velocityX: number, velocityY: number, spin: number) => void,
 * }} mass — masa ciała; pozostałe pola pisze measure(): środek masy, jego prędkość, prędkość obrotu w radianach na
 *   sekundę (dodatnia od osi x do osi y) i moment bezwładności; locate() odświeża tylko środek i moment
 *   bezwładności; add — dokłada wszystkim węzłom ruch bryły (przesunięcie i obrót wokół środka z ostatniego pomiaru),
 *   pól nie zmienia
 */
export function createRigidMotion({ positions, velocities, masses }) {
  const count = masses.length;
  let mass = 0;
  for (let i = 0; i < count; i += 1) mass += masses[i];

  const motion = { mass, x: 0, y: 0, velocityX: 0, velocityY: 0, spin: 0, inertia: 0, measure, locate, add };

  function locate() {
    let x = 0;
    let y = 0;
    for (let i = 0; i < count; i += 1) {
      x += masses[i] * positions[2 * i];
      y += masses[i] * positions[2 * i + 1];
    }
    x /= mass;
    y /= mass;
    let inertia = 0;
    for (let i = 0; i < count; i += 1) {
      const rx = positions[2 * i] - x;
      const ry = positions[2 * i + 1] - y;
      inertia += masses[i] * (rx * rx + ry * ry);
    }
    motion.x = x;
    motion.y = y;
    // Wszystkie węzły w jednym punkcie: obrotu nie ma, a dzielenie przez zero zatrułoby ciało.
    motion.inertia = inertia > 0 ? inertia : 1;
  }

  function measure() {
    locate();
    let velocityX = 0;
    let velocityY = 0;
    for (let i = 0; i < count; i += 1) {
      velocityX += masses[i] * velocities[2 * i];
      velocityY += masses[i] * velocities[2 * i + 1];
    }
    velocityX /= mass;
    velocityY /= mass;
    let angular = 0;
    for (let i = 0; i < count; i += 1) {
      const rx = positions[2 * i] - motion.x;
      const ry = positions[2 * i + 1] - motion.y;
      angular += masses[i] * (rx * (velocities[2 * i + 1] - velocityY) - ry * (velocities[2 * i] - velocityX));
    }
    motion.velocityX = velocityX;
    motion.velocityY = velocityY;
    motion.spin = angular / motion.inertia;
  }

  function add(velocityX, velocityY, spin) {
    for (let i = 0; i < count; i += 1) {
      velocities[2 * i] += velocityX - spin * (positions[2 * i + 1] - motion.y);
      velocities[2 * i + 1] += velocityY + spin * (positions[2 * i] - motion.x);
    }
  }

  return motion;
}
