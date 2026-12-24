// Otoczenie ciała (E12-02, E12-05, E19-07): gdzie leży podłoga i co zatrzymuje ciało w pokoju. Styk zamienia w ruch
// ground.js.
// Platforma (arena Pojedynku) to sama góra od krawędzi do krawędzi. Ścian nie ma (D-42): gdy były, zawodnik przewieszony
// przez narożnik wisiał na nim nawet 3 s, a co druga szarża spod krawędzi kończyła się na ścianie (pomiar E19-07).
// Rozstrzyga więc środek masy całego ciała:
//   - nad platformą: ciało na niej stoi, a punkt wystający za krawędź zwisa;
//   - za krawędzią: nie trzyma go nic, nawet stopa, która jest jeszcze nad górą — spada swobodnie przed platformą;
//   - wraca nad górę: punkt, który został pod nią, jest podciągany. Podłogę dostaje tam, gdzie jest, a ta podnosi się tak,
//     jak punkt leciałby w skoku na tę wysokość: zwalnia razem z grawitacją, więc nie szarpie i nie wyrzuca w górę;
//   - podciąganie zaczynają mięśnie, więc wiotkie ciało tylko zwisa, a gdy jego środek zejdzie wyraźnie pod górę, zsuwa się
//     całe. Kto wiotczeje w trakcie, kończy je: inaczej leżałby już na platformie, a głowa zapadałaby się w nią.
// Bez krawędzi to zwykła podłoga, która trzyma każdy punkt.
// Pokój (scena Zabawy) to wnętrze prostokąta: podłoga, sufit i ściany, które zatrzymują stworka w kadrze. W rogu punkt
// dotyka naraz podłogi i ściany, więc pion i poziom to dwa osobne pytania — wspólne wybierałoby raz jedno, raz drugie
// i ciało drżałoby w rogu.
// Bez alokacji w kroku (§4.4) i bez DOM (D-16).

/**
 * @typedef {{ minX: number, minY: number, maxX: number, maxY: number }} Room wnętrze pokoju: maxY to podłoga
 * @typedef {{ gap: number, normalX: number, normalY: number }} Touch
 *   gap — odległość brzegu ciała od powierzchni (ujemna — głębokość pod nią); normal — jednostkowy kierunek, w którym
 *   powierzchnia wypycha ciało
 */

/**
 * Platforma: kogo trzyma i gdzie jest podłoga każdego punktu podparcia ciała.
 * @param {number} count ile punktów podparcia ma ciało
 * @param {{ gravity: number, dt: number, touchGap: number, slipDepth: number }} options grawitacja i długość podkroku;
 *   touchGap — tak płytko pod górą punkt nadal na niej stoi; slipDepth — o tyle środek trzymanego ciała może zejść pod
 *   górę, zanim ciało się zsunie
 * @returns {{
 *   floors: Float64Array,
 *   set: (platform: { y: number, minX?: number, maxX?: number } | null) => void,
 *   release: () => void,
 *   hasEdges: () => boolean,
 *   holds: (x: number, y: number) => boolean,
 *   rest: (i: number, x: number, bottom: number, tone: number) => void,
 * }} floors — wysokość podłogi pod każdym punktem (oś y w dół), Infinity — nie ma jej; set — góra i krawędzie, bez
 *   krawędzi podłoga bez końca, null — nie ma jej wcale; release — zapomina, że trzyma ciało, po jego przestawieniu;
 *   hasEdges — tylko wtedy trzeba w każdym podkroku pytać dalej: holds — czy platforma trzyma ciało o środku masy (x, y),
 *   a jeśli tak, rest wyznacza podłogę każdego punktu: bottom — jego najniższe miejsce, tone — napięcie mięśni 0…1
 */
export function createPlatform(count, { gravity, dt, touchGap, slipDepth }) {
  const floors = new Float64Array(count).fill(Infinity);
  let top = Infinity;
  let minX = -Infinity;
  let maxX = Infinity;
  let isHeld = false;

  const hasEdges = () => minX !== -Infinity || maxX !== Infinity;

  function release() {
    isHeld = false;
    floors.fill(hasEdges() ? Infinity : top);
  }

  return {
    floors,
    set(next) {
      top = next?.y ?? Infinity;
      minX = next?.minX ?? -Infinity;
      maxX = next?.maxX ?? Infinity;
      release();
    },
    release,
    hasEdges,
    holds(x, y) {
      isHeld = x >= minX && x <= maxX && y < top + (isHeld ? slipDepth : 0);
      if (!isHeld) floors.fill(Infinity);
      return isHeld;
    },
    rest(i, x, bottom, tone) {
      const floor = floors[i];
      if (x < minX || x > maxX) floors[i] = Infinity;
      else if (bottom <= top + touchGap) floors[i] = top;
      else if (floor !== Infinity) floors[i] = Math.max(top, Math.min(bottom, floor - Math.sqrt(2 * gravity * (floor - top)) * dt));
      else if (tone > 0) floors[i] = bottom;
    },
  };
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

/** Koło nad podłogą leżącą na wysokości floor. */
export function touchFloor(floor, y, radius, out) {
  write(out, floor - y - radius, 0, -1);
}

function write(out, gap, normalX, normalY) {
  out.gap = gap;
  out.normalX = normalX;
  out.normalY = normalY;
}
