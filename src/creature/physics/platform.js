// Geometria podłoża (E12-02, E12-05): gdzie ciało dotyka otoczenia i w którą stronę ono je wypycha. Otoczenie to
// platforma albo pokój.
// Platforma (arena Pojedynku) to pionowy blok: płaska góra, dwie ściany i narożniki, w dół bez końca — pod krawędzią nie
// ma wnęki, w której dałoby się utknąć. Nieskończona szerokość daje zwykłą podłogę.
// Pokój (scena Zabawy) to wnętrze prostokąta: podłoga, sufit i ściany, które zatrzymują stworka w kadrze. W rogu punkt
// dotyka naraz podłogi i ściany, więc pion i poziom to dwa osobne pytania — wspólne wybierałoby raz jedno, raz drugie
// i ciało drżałoby w rogu. O platformę pyta się na dwa sposoby:
//   - koło (stopa, głowa, punkt obrysu): najbliższa ściana albo narożnik. Punkt, który w jednym kroku wpadł w środek
//     bloku, wychodzi tą stroną, którą wszedł — najbliższą ścianą wypadałby z boku każdy, kto mocno ląduje przy krawędzi;
//   - odcinek ciała wobec narożnika: postać przewieszona przez krawędź opiera się środkiem ręki albo tułowia, a węzły
//     ma po obu stronach i żaden z nich platformy nie dotyka. Bez tego narożnik przechodziłby przez ciało.
// Czyste funkcje, które piszą wynik do podanego obiektu, bez alokacji w kroku (§4.4) i bez DOM (D-16).

/**
 * @typedef {{ y: number, minX: number, maxX: number }} Platform góra bloku (oś y w dół) i jego ściany; ściana
 *   w nieskończoności to brak krawędzi
 * @typedef {{ minX: number, minY: number, maxX: number, maxY: number }} Room wnętrze pokoju: maxY to podłoga
 * @typedef {{ gap: number, normalX: number, normalY: number, along: number }} Touch
 *   gap — odległość brzegu ciała od platformy (ujemna — głębokość pod powierzchnią); normal — jednostkowy kierunek,
 *   w którym platforma wypycha ciało; along — miejsce na odcinku 0…1 (tylko touchCorner)
 */

/**
 * Koło wobec platformy.
 * @param {Platform} platform
 * @param {number} x środek koła
 * @param {number} y
 * @param {number} radius
 * @param {number} earlierX środek w poprzednim kroku: skąd koło przyszło, gdy jest już w bloku
 * @param {number} earlierY
 * @param {Touch} out
 */
export function touchPlatform(platform, x, y, radius, earlierX, earlierY, out) {
  const { minX, maxX } = platform;
  const depth = y - platform.y;
  const beyond = x < minX ? x - minX : x > maxX ? x - maxX : 0; // odległość od bloku w bok, ze znakiem strony
  if (beyond === 0) {
    const side = depth > 0 ? sideOfEntry(platform, x, y, earlierX, earlierY) : 0;
    if (side === 0) write(out, -depth - radius, 0, -1);
    else write(out, -(side < 0 ? x - minX : maxX - x) - radius, side, 0);
    return;
  }
  if (depth >= 0) {
    write(out, Math.abs(beyond) - radius, Math.sign(beyond), 0);
    return;
  }
  const distance = Math.hypot(beyond, depth);
  write(out, distance - radius, beyond / distance, depth / distance);
}

/** Którą stroną punkt wszedł do bloku: −1 — lewą ścianą, 1 — prawą, 0 — górą. */
function sideOfEntry({ y: top, minX, maxX }, x, y, earlierX, earlierY) {
  if (earlierX < minX || earlierX > maxX) {
    const wall = earlierX < minX ? minX : maxX;
    const share = (wall - earlierX) / (x - earlierX);
    return earlierY + share * (y - earlierY) <= top ? 0 : Math.sign(earlierX - x);
  }
  if (earlierY <= top) return 0;
  // Był w środku już wcześniej: najkrótsza droga na zewnątrz.
  const [left, right] = [x - minX, maxX - x];
  if (y - top <= Math.min(left, right)) return 0;
  return left < right ? -1 : 1;
}

/**
 * Odcinek ciała wobec narożnika platformy.
 * @param {Platform} platform
 * @param {number} side −1 — lewy narożnik, 1 — prawy
 * @param {number} ax początek odcinka
 * @param {number} ay
 * @param {number} bx koniec odcinka
 * @param {number} by
 * @param {number} radiusA promień ciała na początku i na końcu odcinka
 * @param {number} radiusB
 * @param {Touch} out
 * @returns {boolean} false — najbliżej narożnika jest koniec odcinka, więc stykiem zajmuje się jego własne koło
 */
export function touchCorner(platform, side, ax, ay, bx, by, radiusA, radiusB, out) {
  const cornerX = side < 0 ? platform.minX : platform.maxX;
  const cornerY = platform.y;
  const dx = bx - ax;
  const dy = by - ay;
  const square = dx * dx + dy * dy;
  if (!(square > 0)) return false;
  const along = ((cornerX - ax) * dx + (cornerY - ay) * dy) / square;
  if (!(along > 0 && along < 1)) return false;
  const radius = radiusA + (radiusB - radiusA) * along;
  const fromX = ax + along * dx - cornerX;
  const fromY = ay + along * dy - cornerY;
  const distance = Math.hypot(fromX, fromY);
  // Narożnik po drugiej stronie odcinka: odcinek przecina ścianę poniżej góry, więc biegnie przez wnętrze bloku.
  const crossing = (ax - cornerX) * (bx - cornerX) < 0 && ay + (dy * (cornerX - ax)) / dx > cornerY;
  out.along = along;
  if (distance < 1e-9) {
    // Narożnik dokładnie na osi: wypychamy w poprzek odcinka, w górę i na zewnątrz.
    const length = Math.sqrt(square);
    const turn = dx + dy * side >= 0 ? 1 : -1;
    write(out, -radius, (turn * dy) / length, (-turn * dx) / length);
    return true;
  }
  const sign = crossing ? -1 : 1;
  write(out, sign * distance - radius, (sign * fromX) / distance, (sign * fromY) / distance);
  return true;
}

/**
 * Koło wobec pokoju: w pionie podłoga albo sufit, w poziomie lewa albo prawa ściana — zawsze bliższe z dwojga.
 * @param {Room} room
 * @param {boolean} vertical true — podłoga i sufit, false — ściany
 * @param {number} x środek koła
 * @param {number} y
 * @param {number} radius
 * @param {Touch} out
 */
export function touchRoom(room, vertical, x, y, radius, out) {
  if (vertical) {
    const floor = room.maxY - y;
    const ceiling = y - room.minY;
    write(out, Math.min(floor, ceiling) - radius, 0, floor <= ceiling ? -1 : 1);
  } else {
    const left = x - room.minX;
    const right = room.maxX - x;
    write(out, Math.min(left, right) - radius, left < right ? 1 : -1, 0);
  }
}

/** Koło wobec samego sufitu pokoju: dla punktów, które podłogi nie dotykają. */
export function touchCeiling(room, y, radius, out) {
  write(out, y - room.minY - radius, 0, 1);
}

function write(out, gap, normalX, normalY) {
  out.gap = gap;
  out.normalX = normalX;
  out.normalY = normalY;
}
