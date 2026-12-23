// Podłoże (E12-01, E12-02, E12-05): kontakt ciała z platformą albo z wnętrzem pokoju — ciężar, odbicie, tarcie i brak
// przenikania. Gdzie i w którą stronę otoczenie wypycha ciało, mówi platform.js; tutaj styk zamienia się w ruch. Ciało dotyka platformy punktami
// podparcia — kołem węzła (zawodnik) albo punktem obrysu tuszu z dala od osi (nogi stworka Zabawy, który ma tylko
// kręgosłup) — a przy krawędzi także środkiem odcinka opartym o narożnik. Uderzenie rozkłada się na dwie części:
//   1. nogi niosą ciało: reakcja podłoża do kilku ciężarów działa na całe ciało jak na bryłę. Gdyby działała tylko na
//      lekką stopę, reszta postaci wisiałaby na sprężystości nóg i zapadała się (pomiar E12-01: ugięcie w staniu do
//      24% wielkości postaci, z niesieniem do 1% przez chwilę i poniżej 0,5% potem). Niesienie znosi grawitację
//      i unosi ciało, które siedzi za nisko — tym szybciej, im niżej; samo zerowanie prędkości kasowało powolne
//      podnoszenie się i po upadku nogi zostawały rozjechane na 20–40 s;
//   2. resztę dostaje miękko sam punkt styku, więc mocne lądowanie ugina ciało.
// Tarcie trzyma stopę, dopóki wystarcza siły docisku, a w marszu ciągnie ją z zadaną prędkością (walk): ciało odpycha
// się od podłoża, więc rusza i hamuje najwyżej tak ostro, jak pozwala tarcie, a w powietrzu nie idzie. Trzyma — ale tylko tam, gdzie da się stać. Ściana i sufit nie trzymają:
// postać oparta o brzeg zjeżdża i się prostuje, zamiast zawisnąć na nim w przechyle. Z tego samego powodu stopy ciała
// opartego o ścianę prawie się ślizgają: przy pełnym tarciu stało jak drabina i prostowało się o pół stopnia na sekundę.
// Z podłoża stopa wychodzi sama, a punkt obrysu wyprowadza całe ciało, bez nadawania prędkości: punkt daleko od osi ma
// długie ramię i zamieniałby małą poprawkę w wystrzał (pomiar: 12 000 j./s przy limicie 4000).
// Czysta logika bez alokacji w kroku (§4.4) i bez DOM (D-16); wszystkie długości w jednostkach ciała.

import { touchCeiling, touchCorner, touchPlatform, touchRoom } from './platform.js';

/**
 * @typedef {{ from: number, to: number, along: number, across: number, radius: number }} Support
 *   punkt podparcia na odcinku from–to: along — miejsce na odcinku 0…1, across — odsunięcie w poprzek, radius —
 *   promień; from równe to znaczy środek węzła
 * @typedef {{ from: number, to: number, radiusFrom: number, radiusTo: number }} Bone
 *   odcinek ciała, który może oprzeć się środkiem o narożnik platformy, z promieniami na końcach
 */

/**
 * @param {{ positions: Float64Array, velocities: Float64Array, masses: Float64Array, previous: Float64Array,
 *   widths: Float64Array }} nodes
 *   węzły ciała; widths — grubość ciała w każdym węźle (mnożnik odsunięcia tuszu od osi, jak w skórze): napuszony
 *   stworek stoi na swoich rozsuniętych nogach, a nie w podłodze; previous — położenia z początku kroku, z których body.js liczy prędkość: przesunięcie, które nie ma
 *   nadać prędkości, zmienia obie tablice
 * @param {ReturnType<typeof import('./rigid-motion.js').createRigidMotion>} motion ruch całego ciała
 * @param {Float64Array} goals miejsca węzłów w pozie z rysunku (pose-match.js)
 * @param {{ supports: ReadonlyArray<Support>, bones: ReadonlyArray<Bone>, guards?: ReadonlyArray<Support> }} shape czym
 *   ciało dotyka platformy; guards — punkty, które w pokoju zatrzymują ściany i sufit, ale nie podłoga
 * @param {{ gravity: number, dt: number, carryWeights: number, liftRate: number, friction: number, leaningGrip: number,
 *   restitution: number, bounceSpeed: number, touchGap: number, releaseGap: number, maxTurn: number, iterations: number }} options
 *   opis parametrów: grupa body w creature-config.js; tutaj prędkości i długości są już w jednostkach ciała
 * @returns {{
 *   setPlatform: (platform: { y: number, minX?: number, maxX?: number } | null) => void,
 *   setRoom: (minX: number, minY: number, maxX: number, maxY: number) => void,
 *   walk: (speed: number) => void,
 *   release: () => void,
 *   contact: (tone: number) => void,
 *   settle: () => boolean,
 *   touching: () => number,
 *   standing: () => boolean,
 *   footX: () => number,
 *   footY: () => number,
 *   footReach: () => number,
 * }} setPlatform — góra platformy (oś y w dół) i jej ściany, bez ścian — podłoga bez końca, null — bez podłoża;
 *   setRoom — pokój zamiast platformy: podłoga na maxY, sufit i ściany; zmiana wymiarów w trakcie nie odrywa stojącego
 *   ciała, więc wolno ją wołać w każdej klatce; walk — prędkość marszu w prawo po podłodze (ujemna — w lewo), zostaje do zmiany;
 *   release — zapomina styki po przestawieniu ciała; contact — poprawia prędkości przed ruchem, tone — napięcie mięśni 0…1: wiotkie nogi nie niosą
 *   ciała; settle — wyprowadza ciało z platformy, w każdym przebiegu poprawek:
 *   true — coś poprawił; touching — ile punktów dotyka platformy; standing — czy któryś stoi na niej od góry;
 *   footX, footY — środek tych, które stoją (ma sens tylko, gdy standing), footReach — odległość najdalszego z nich
 *   od środka masy
 */
export function createGround({ positions, velocities, masses, previous, widths }, motion, goals, { supports, bones, guards = [] }, options) {
  const nodeCount = masses.length;
  const supportCount = supports.length;
  // Styki o stałych numerach — dzięki temu styk pamięta z kroku na krok, czy trzymał. Najpierw podparcia, a za nimi
  // zależnie od otoczenia: na platformie każdy odcinek wobec lewego i prawego narożnika, w pokoju te same podparcia
  // drugi raz, wobec ścian, i za nimi punkty bez podłogi (guards): raz wobec ścian i raz wobec sufitu.
  const roomed = [...supports, ...guards, ...guards];
  const ceilingFrom = 2 * supportCount + guards.length;
  const count = supportCount + Math.max(2 * bones.length, roomed.length);
  const from = new Int32Array(count);
  const to = new Int32Array(count);
  const along = new Float64Array(count);
  const across = new Float64Array(count);
  const radius = new Float64Array(count);
  const describe = (i, support) => {
    from[i] = support.from;
    to[i] = support.to;
    along[i] = support.along ?? 0;
    across[i] = support.across ?? 0;
    radius[i] = support.radius ?? 0;
  };
  supports.forEach((support, i) => describe(i, support));
  const { gravity, dt, friction } = options;
  const carryLimit = options.carryWeights * motion.mass * gravity * dt; // największy impuls niesienia w kroku

  let platform = null;
  let room = null;
  let total = 0; // ile styków ma bieżące otoczenie; zero — nie ma żadnego
  const touching = new Uint8Array(count);
  const active = new Int32Array(count); // numery styków, które trzymają w tym kroku
  let activeCount = 0;
  let isStanding = false;
  let footX = 0;
  let footY = 0;
  let footReach = 0;
  let pace = 0; // zadana prędkość marszu
  let grip = friction; // tarcie w tym kroku: słabsze, gdy ciało opiera się o ścianę
  const normalX = new Float64Array(count);
  const normalY = new Float64Array(count);
  const spotX = new Float64Array(count); // punkt styku na brzegu ciała
  const spotY = new Float64Array(count);
  const approach = new Float64Array(count); // prędkość, z jaką punkt tuż nad platformą dojdzie do niej w tym kroku
  const sunk = new Float64Array(count); // jak głęboko w platformie leży miejsce punktu w pozie z rysunku
  const pressed = new Float64Array(count); // impuls docisku i tarcia niesienia w tym kroku
  const rubbed = new Float64Array(count);
  const touch = { gap: Infinity, normalX: 0, normalY: -1, along: 0 };
  let placedX = 0;
  let placedY = 0;

  /** Środek podparcia i w podanym ułożeniu węzłów — wynik w placedX, placedY. */
  function place(i, points) {
    const a = 2 * from[i];
    if (from[i] === to[i]) {
      placedX = points[a];
      placedY = points[a + 1];
      return;
    }
    const b = 2 * to[i];
    const dx = points[b] - points[a];
    const dy = points[b + 1] - points[a + 1];
    const length = Math.hypot(dx, dy) || 1;
    const aside = reachOf(i) / length;
    placedX = points[a] + along[i] * dx - aside * dy;
    placedY = points[a + 1] + along[i] * dy + aside * dx;
  }

  /** Odsunięcie podparcia od osi przy bieżącej grubości ciała. */
  function reachOf(i) {
    const start = widths[from[i]];
    return across[i] * (start + (widths[to[i]] - start) * along[i]);
  }

  /** Mierzy styk i w bieżącej pozie (touch, placedX, placedY); false — nie ma czego mierzyć. */
  function measure(i) {
    if (room !== null) {
      // Oczy niskiego, szerokiego stworka wystają nad tusz bardziej niż zapas sceny: stojącego sufit dociskałby bez końca.
      if (i >= ceilingFrom && isStanding) return false;
      place(i, positions);
      if (i >= ceilingFrom) touchCeiling(room, placedY, radius[i], touch);
      else touchRoom(room, i < supportCount, placedX, placedY, radius[i], touch);
      return true;
    }
    if (i < supportCount) {
      // Punkt wysoko nad platformą — a w skoku takie są wszystkie — odpada bez liczenia drogi.
      place(i, positions);
      if (placedY + radius[i] + options.releaseGap < platform.y) return false;
      place(i, previous);
      const earlierX = placedX;
      const earlierY = placedY;
      place(i, positions);
      touchPlatform(platform, placedX, placedY, radius[i], earlierX, earlierY, touch);
      return true;
    }
    const { radiusFrom, radiusTo } = bones[(i - supportCount) >> 1];
    const a = 2 * from[i];
    const b = 2 * to[i];
    // Odcinek cały nad platformą albo cały z dala od narożnika — prawie zawsze, więc odpada bez liczenia.
    const reach = Math.max(radiusFrom, radiusTo) + options.releaseGap;
    const side = (i - supportCount) % 2 === 0 ? -1 : 1;
    const cornerX = side < 0 ? platform.minX : platform.maxX;
    if (Math.max(positions[a + 1], positions[b + 1]) < platform.y - reach) return false;
    if (Math.max(positions[a], positions[b]) < cornerX - reach || Math.min(positions[a], positions[b]) > cornerX + reach) return false;
    if (
      !touchCorner(
        platform, side,
        positions[a], positions[a + 1], positions[b], positions[b + 1],
        radiusFrom, radiusTo, touch,
      )
    ) return false;
    along[i] = touch.along;
    radius[i] = radiusFrom + (radiusTo - radiusFrom) * touch.along;
    place(i, positions);
    return true;
  }

  function contact(tone) {
    activeCount = 0;
    isStanding = false;
    grip = friction;
    let feet = 0;
    let sumX = 0;
    let sumY = 0;
    let farthest = 0;
    for (let i = 0; i < total; i += 1) {
      // Punkt, który już stoi, odrywa się dopiero wyraźnie dalej — inaczej styk migotałby i ciało drżało.
      const reach = touching[i] ? options.releaseGap : options.touchGap;
      touching[i] = measure(i) && touch.gap < reach ? 1 : 0;
      if (!touching[i]) continue;
      active[activeCount] = i;
      activeCount += 1;
      normalX[i] = touch.normalX;
      normalY[i] = touch.normalY;
      spotX[i] = placedX - touch.normalX * radius[i];
      spotY[i] = placedY - touch.normalY * radius[i];
      if (touch.normalY < -0.5) {
        isStanding = true;
        feet += 1;
        sumX += spotX[i];
        sumY += spotY[i];
        farthest = Math.max(farthest, (spotX[i] - motion.x) ** 2 + (spotY[i] - motion.y) ** 2);
      } else if (Math.abs(touch.normalX) > 0.5) grip = friction * options.leaningGrip;
      approach[i] = Math.max(0, touch.gap) / dt;
      const nowX = placedX;
      const nowY = placedY;
      place(i, goals);
      sunk[i] = Math.max(0, -touch.gap - (placedX - nowX) * touch.normalX - (placedY - nowY) * touch.normalY);
    }
    if (feet > 0) {
      footX = sumX / feet;
      footY = sumY / feet;
      footReach = Math.sqrt(farthest);
    }
    if (activeCount === 0) return;
    carry(tone * carryLimit);
    cushion();
  }

  /** Niesienie: kolejne impulsy w punktach styku na prędkości bryły, razem najwyżej limit. */
  function carry(limit) {
    motion.measure();
    const { mass, inertia } = motion;
    let { velocityX, velocityY, spin } = motion;
    pressed.fill(0);
    rubbed.fill(0);
    let total = 0;
    for (let pass = 0; pass < options.iterations; pass += 1) {
      for (let k = 0; k < activeCount; k += 1) {
        const i = active[k];
        const nx = normalX[i];
        const ny = normalY[i];
        const rx = spotX[i] - motion.x;
        const ry = spotY[i] - motion.y;
        const arm = rx * ny - ry * nx;
        // Prędkość od platformy, jaką punkt miał przed grawitacją tego kroku, zostaje — ale tylko, gdy ciało siedzi
        // za nisko.
        const leaving = motion.velocityX * nx + (motion.velocityY - gravity * dt) * ny + motion.spin * arm;
        const wanted = approach[i] > 0 ? -approach[i] : Math.min(Math.max(0, leaving), options.liftRate * sunk[i]);
        const before = pressed[i];
        const push = (wanted - velocityX * nx - velocityY * ny - spin * arm) / (1 / mass + (arm * arm) / inertia);
        pressed[i] = Math.min(Math.max(0, before + push), Math.max(0, limit - (total - before)));
        const lift = pressed[i] - before;
        total += lift;
        velocityX += (lift * nx) / mass;
        velocityY += (lift * ny) / mass;
        spin += (arm * lift) / inertia;
        // Tarcie wzdłuż powierzchni: kierunek (−ny, nx).
        const slideArm = rx * nx + ry * ny;
        const slide = -velocityX * ny + velocityY * nx + spin * slideArm + pace * ny;
        const rubbedBefore = rubbed[i];
        rubbed[i] = clamp(
          rubbedBefore - slide / (1 / mass + (slideArm * slideArm) / inertia),
          grip * Math.max(0, -ny) * pressed[i],
        );
        const brake = rubbed[i] - rubbedBefore;
        velocityX -= (brake * ny) / mass;
        velocityY += (brake * nx) / mass;
        spin += (slideArm * brake) / inertia;
      }
    }
    motion.add(velocityX - motion.velocityX, velocityY - motion.velocityY, spin - motion.spin);
  }

  /**
   * Reszta uderzenia: zatrzymuje albo odbija sam punkt styku, a resztę ciała pociągną połączenia i poza. Punkt obrysu
   * porusza się też razem z obrotem odcinka; zatrzymywanie samej osi kazało stworkowi kiwać się wokół niej bez końca.
   * Im dalej punkt jest od osi, tym większą część uderzenia bierze całe ciało zamiast jednego odcinka: dłoń albo łapa
   * z boku stworka działała jak długa dźwignia i przy lądowaniu łamała kręgosłup o 70° (pomiar E12-05).
   */
  function cushion() {
    for (let k = 0; k < activeCount; k += 1) {
      const i = active[k];
      lever(i, normalX[i], normalY[i]);
      const hit = -leverSpeed() - approach[i];
      const stop = hit > 0 ? hit * (1 + (hit > options.bounceSpeed ? options.restitution : 0)) : 0;
      const hold = grip * Math.max(0, -normalY[i]) * (stop + gravity * dt);
      const own = ownShare(i);
      if (stop > 0) {
        leverPush((own * stop) / leverInverse);
        if (own < 1) wholePush(i, normalX[i], normalY[i], stop - (hit + approach[i] + leverSpeed()));
      }
      lever(i, -normalY[i], normalX[i]);
      const slide = clamp(-pace * normalY[i] - leverSpeed(), hold);
      const before = leverSpeed();
      leverPush((own * slide) / leverInverse);
      if (own < 1) wholePush(i, -normalY[i], normalX[i], slide - (leverSpeed() - before));
    }
  }

  /** Część uderzenia, którą bierze sam odcinek: cała, gdy punkt leży na osi, i coraz mniejsza w bok od niej. */
  function ownShare(i) {
    if (from[i] === to[i] || across[i] === 0) return 1;
    const a = 2 * from[i];
    const b = 2 * to[i];
    const dx = positions[b] - positions[a];
    const dy = positions[b + 1] - positions[a + 1];
    const square = dx * dx + dy * dy || 1;
    return square / (square + reachOf(i) ** 2);
  }

  /** Zmienia prędkość punktu styku w kierunku (x, y) o `speed` ruchem całego ciała. */
  function wholePush(i, x, y, speed) {
    const arm = (spotX[i] - motion.x) * y - (spotY[i] - motion.y) * x;
    const impulse = speed / (1 / motion.mass + (arm * arm) / motion.inertia);
    motion.add((impulse * x) / motion.mass, (impulse * y) / motion.mass, (impulse * arm) / motion.inertia);
  }

  // Dźwignia punktu styku w kierunku (x, y): udział obu końców odcinka w jego ruchu i odwrotność masy, którą czuje
  // impuls w tym punkcie. Zmienne zamiast obiektu (§4.4).
  let leverFrom = 0;
  let leverTo = 0;
  let fromX = 0;
  let fromY = 0;
  let toX = 0;
  let toY = 0;
  let leverInverse = 0;

  function lever(i, x, y) {
    leverFrom = 2 * from[i];
    leverTo = 2 * to[i];
    fromX = x;
    fromY = y;
    toX = 0;
    toY = 0;
    if (from[i] !== to[i]) {
      const dx = positions[leverTo] - positions[leverFrom];
      const dy = positions[leverTo + 1] - positions[leverFrom + 1];
      const square = dx * dx + dy * dy || 1;
      // Obrót odcinka o kąt przesuwa punkt wzdłuż niego o odsunięcie razy ten kąt.
      const turn = (reachOf(i) * (dx * x + dy * y)) / (square * Math.sqrt(square));
      toX = along[i] * x + turn * dy;
      toY = along[i] * y - turn * dx;
      fromX = x - toX;
      fromY = y - toY;
    }
    leverInverse = (fromX * fromX + fromY * fromY) / masses[from[i]] + (toX * toX + toY * toY) / masses[to[i]];
  }

  /** Prędkość punktu styku w kierunku dźwigni. */
  function leverSpeed() {
    return (
      fromX * velocities[leverFrom] +
      fromY * velocities[leverFrom + 1] +
      toX * velocities[leverTo] +
      toY * velocities[leverTo + 1]
    );
  }

  function leverPush(impulse) {
    const start = impulse / masses[leverFrom / 2];
    const end = impulse / masses[leverTo / 2];
    velocities[leverFrom] += start * fromX;
    velocities[leverFrom + 1] += start * fromY;
    velocities[leverTo] += end * toX;
    velocities[leverTo + 1] += end * toY;
  }

  function settle() {
    let moved = false;
    for (let i = 0; i < total; i += 1) {
      if (!measure(i) || !(touch.gap < 0)) continue;
      moved = true;
      const depth = -touch.gap;
      const nx = touch.normalX;
      const ny = touch.normalY;
      if (from[i] === to[i]) {
        positions[2 * from[i]] += depth * nx;
        positions[2 * from[i] + 1] += depth * ny;
      } else if (room === null && i >= supportCount) {
        // Narożnik pod środkiem odcinka: oba końce według odległości od styku i mas.
        const end = along[i];
        const start = 1 - end;
        const share = depth / ((start * start) / masses[from[i]] + (end * end) / masses[to[i]]);
        const moveFrom = (share * start) / masses[from[i]];
        const moveTo = (share * end) / masses[to[i]];
        positions[2 * from[i]] += moveFrom * nx;
        positions[2 * from[i] + 1] += moveFrom * ny;
        positions[2 * to[i]] += moveTo * nx;
        positions[2 * to[i] + 1] += moveTo * ny;
      } else {
        motion.locate();
        const arm = (placedX - motion.x) * ny - (placedY - motion.y) * nx;
        const lift = depth / (1 / motion.mass + (arm * arm) / motion.inertia);
        shift((lift * nx) / motion.mass, (lift * ny) / motion.mass, clamp((arm * lift) / motion.inertia, options.maxTurn));
      }
    }
    return moved;
  }

  /** Przesuwa i obraca całe ciało wokół środka z ostatniego pomiaru, bez nadawania prędkości. */
  function shift(dx, dy, turn) {
    const cos = Math.cos(turn) - 1;
    const sin = Math.sin(turn);
    for (let i = 0; i < nodeCount; i += 1) {
      const x = 2 * i;
      const rx = positions[x] - motion.x;
      const ry = positions[x + 1] - motion.y;
      const moveX = dx + cos * rx - sin * ry;
      const moveY = dy + sin * rx + cos * ry;
      positions[x] += moveX;
      positions[x + 1] += moveY;
      previous[x] += moveX;
      previous[x + 1] += moveY;
    }
  }

  /** Ciało przestawione albo platforma zmieniona: styki z poprzedniego kroku już nic nie znaczą. */
  function release() {
    touching.fill(0);
    activeCount = 0;
    isStanding = false;
  }

  return {
    walk(speed) {
      pace = speed;
    },
    release,
    setPlatform(next) {
      room = null;
      platform = next === null ? null : { y: next.y, minX: next.minX ?? -Infinity, maxX: next.maxX ?? Infinity };
      const hasCorners = platform !== null && (Number.isFinite(platform.minX) || Number.isFinite(platform.maxX));
      if (hasCorners) for (let i = 0; i < 2 * bones.length; i += 1) describe(supportCount + i, bones[i >> 1]);
      total = platform === null ? 0 : supportCount + (hasCorners ? 2 * bones.length : 0);
      release();
    },
    setRoom(minX, minY, maxX, maxY) {
      if (room === null) {
        platform = null;
        room = { minX, minY, maxX, maxY };
        roomed.forEach((support, i) => describe(supportCount + i, support));
        total = supportCount + roomed.length;
        release();
        return;
      }
      room.minX = minX;
      room.minY = minY;
      room.maxX = maxX;
      room.maxY = maxY;
    },
    contact,
    settle,
    touching: () => activeCount,
    standing: () => isStanding,
    footX: () => footX,
    footY: () => footY,
    footReach: () => footReach,
  };
}

/** Wartość w widełkach −limit…limit. */
function clamp(value, limit) {
  return value > limit ? limit : value < -limit ? -limit : value;
}
