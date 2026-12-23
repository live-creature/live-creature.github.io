// Ciało (E12-01, D-23, D-32): wspólny silnik obu trybów. Jedno ciało to dowolna liczba łańcuchów — kręgosłup stworka
// Zabawy albo cały zawodnik z głowami, rękami i nogami — z grawitacją, podłożem i pamięcią kształtu. Wariant pozycyjny
// wybrany pomiarem (§3.6): krok przesuwa węzły, poprawia ich położenia, a prędkość bierze z drogi, którą naprawdę
// przebyły. Poprawka nie może więc dodać energii, której nie widać w ruchu, i żadna sztywność nie rozsadza ciała.
// Podkrok: grawitacja → kontakt z podłożem (prędkości) → ruch → powrót do pozy → przebiegi poprawek (połączenia,
// podłoże) → prędkość z drogi → tłumienie drgań.
// Podkrok ma trzy fazy (E14-02, K-3 wersja 10): begin — wszystko do powrotu do pozy, settle — jeden przebieg własnych
// poprawek, finish — prędkość z drogi i tłumienie. step() składa je sam, a świat walki prowadzi nimi dwa ciała naraz
// i między przebiegami dokłada zderzenie zawodników: poprawka od drugiego ciała trafia wtedy do tej samej pętli co
// połączenia i podłoże, zamiast psuć gotowy krok.
// Ciało nie zna ról ani trybu: opis dostaje od parsera stworka albo zawodnika, a krokuje je właściciel — scena walki
// liczy obu zawodników w jednej pętli (§4.4). Bez DOM (D-16) i bez alokacji w kroku.

import { CREATURE_CONFIG } from './creature-config.js';
import { createBalance } from './physics/balance.js';
import { createBodyPoke } from './physics/body-poke.js';
import { createRocking } from './physics/rocking.js';
import { createGround } from './physics/ground.js';
import { createLinks } from './physics/links.js';
import { createPoseMatch } from './physics/pose-match.js';
import { createRigidMotion } from './physics/rigid-motion.js';

/**
 * @typedef {{
 *   nodes: ArrayLike<number>,
 *   masses: ArrayLike<number>,
 *   stiffnessHz: number,
 *   radii?: ArrayLike<number>,
 *   supports?: ReadonlyArray<{ s: number, d: number, radius: number }>,
 *   guards?: ReadonlyArray<{ s: number, d: number, radius: number }>,
 *   maxBend?: number,
 *   parent?: number | null,
 *   joint?: { s: number } | null,
 *   axis?: { dirX: number, dirY: number, length: number },
 *   strokes?: ReadonlyArray<{ lineWidth: number, pins: ReadonlyArray<number> }>,
 * }} BodyChain
 *   nodes — węzły w pozie z rysunku [x0, y0, …], co najmniej dwa; masses — masa każdego węzła (> 0); stiffnessHz —
 *   jak szybko część wraca do pozy; podparcie to koła węzłów (radii) i punkty obrysu (supports, jak w
 *   supports.js: samo, a w skrzydle zawodnika obok kół), część bez obu nie dotyka podłoża; guards — punkty, które zatrzymują ściany i sufit pokoju, ale nie
 *   podłoga (gotowe oczy obok tuszu); maxBend — największe zgięcie między sąsiednimi odcinkami prostego łańcucha (radiany),
 *   bez niego — dowolne; parent — numer wcześniejszego łańcucha, z którego ten wyrasta,
 *   i joint.s — miejsce na nim 0…1; bez parent łańcuch jest swobodny; axis i strokes — oś i tusz części, jak
 *   w skórze: część, która je ma, da się szturchnąć. Łańcuch opisu zawodnika (K-5) pasuje bez zmian
 */

/**
 * @param {{ size: number, chains: ReadonlyArray<BodyChain> }} description size — wielkość postaci w jej jednostkach:
 *   długości i prędkości w ustawieniach są jej ułamkami
 * @param {Partial<typeof CREATURE_CONFIG.body>} [changes] parametry ciała inne niż wyjściowe (grupa body)
 * @param {typeof CREATURE_CONFIG} [config] parametry wyjściowe, stały krok symulacji i szturchnięcie
 * @returns {{
 *   size: number,
 *   stepMs: number,
 *   positions: Float64Array,
 *   velocities: Float64Array,
 *   masses: Float64Array,
 *   widths: Float64Array,
 *   chains: ReadonlyArray<{ count: number, positions: Float64Array, velocities: Float64Array, masses: Float64Array,
 *     widths: Float64Array }>,
 *   step: () => number,
 *   substeps: number,
 *   passes: number,
 *   previous: Float64Array,
 *   prepare: () => number,
 *   begin: () => void,
 *   settle: () => void,
 *   finish: () => void,
 *   disturb: () => void,
 *   poke: (x: number, y: number, options?: { reach?: number, strength?: number, whole?: number, sway?: number,
 *     aim?: { x: number, y: number } | null, seen?: { positions: Float64Array, widths: Float64Array } | null }) => number,
 *   setGround: (platform: { y: number, minX?: number, maxX?: number } | null) => void,
 *   setRoom: (minX: number, minY: number, maxX: number, maxY: number) => void,
 *   place: (x: number, y: number, angle?: number) => void,
 *   turn: () => void,
 *   facing: () => number,
 *   setTone: (tone: number) => void,
 *   walk: (speed: number) => void,
 *   lean: (angle: number, turning?: number) => void,
 *   flex: (apply: () => void) => void,
 *   launch: (speedX: number, speedY: number) => void,
 *   grounded: () => boolean,
 *   angle: () => number,
 *   centerX: () => number,
 *   centerY: () => number,
 * }} stepMs — długość kroku; positions, velocities, masses — wszystkie węzły, łańcuch po łańcuchu; położenia i prędkości wolno zaburzać
 *   między krokami; widths — grubość ciała w każdym węźle (na starcie 1), pisze ją właściciel: rozsuwa punkty podparcia
 *   obrysu; chains — te same dane widziane osobno dla każdego łańcucha, w kolejności opisu; step — jeden stały
 *   krok, zwraca liczbę węzłów naprawionych po wartości nieskończonej (zwykle 0 — wołający wpisuje to do dziennika);
 *   fazy kroku dla właściciela, który prowadzi kilka ciał naraz (E14-02) — step() to dokładnie prepare, a potem
 *   substeps razy: begin, passes razy settle, finish: prepare — początek kroku: naprawa węzłów, zwraca ich liczbę;
 *   begin — początek podkroku: siły, kontakt z podłożem, ruch i powrót do pozy; settle — jeden przebieg poprawek
 *   połączeń i podłoża; finish — prędkość z przebytej drogi i tłumienie; między settle właściciel może poprawiać
 *   położenia (zderzenie z drugim ciałem), a prędkość wyniknie z nich sama; previous — położenia z początku podkroku,
 *   od których finish liczy prędkość: poprawka, która nie ma nadać prędkości, zmienia tak samo positions i previous;
 *   disturb — zgłoszenie, że w tym podkroku węzły poprawiło coś spoza ciała: w locie finish nie przywraca wtedy
 *   obrotu sprzed ruchu (zachowuje go tylko ciało, którego nic nie dotknęło);
 *   poke — szturchnięcie w punkcie (body-poke.js): numer trafionego łańcucha albo −1; reach — jak daleko obok ciała
 *   jeszcze trafia, strength — mnożnik siły, whole — osobny mnożnik ruchu całego ciała (0 — tylko
 *   dotknięta część), sway — kołysanie stojącego ciała nad stopami (domyślnie 0), aim — kierunek długości 1 zamiast kierunku od
 *   palca do osi części, seen — wcześniejsza poza (kopie positions i widths), na której wskazano punkt; setGround — platforma: góra (oś y w dół) i ściany, bez nich podłoga bez końca, null — bez podłoża, tak jest na starcie; setRoom — pokój zamiast platformy: podłoga na
 *   maxY, sufit i ściany (wolno zmieniać wymiary w każdej klatce); place — stawia ciało w pozie z rysunku, przesuniętej o
 *   (x, y) i obróconej o angle radianów wokół środka masy, bez prędkości i w tę stronę, w którą ciało teraz patrzy;
 *   turn — odwraca ciało (E16-06): od razu staje się swoim lustrzanym odbiciem względem pionu przez środek masy, razem
 *   z ruchem węzłów i pozą, do której wraca, a lot całego ciała i wysokość każdego punktu nad podłożem zostają; wołane
 *   między krokami; facing — 1: jak na rysunku, −1: odbite; odbitemu ciału odsunięcia od osi zmieniają stronę, więc
 *   jego widths są ujemne — kto je pisze i odwraca ciało, zachowuje ich znak; setTone — napięcie mięśni 0…1 (na starcie 1): przy 1 ciało trzyma pozę i równowagę,
 *   a leżące wstaje, przy 0 jest wiotkie jak szmaciana lalka; walk — prędkość marszu po podłożu w prawo (jednostki/s, ujemna — w lewo),
 *   zostaje do zmiany; lean — przechył, który trzyma równowaga (radiany względem rysunku, na starcie 0), i prędkość jego
 *   zmiany (rad/s), gdy zmienia się płynnie, jak w tańcu; flex — zmiana prędkości węzłów, która ma tylko odkształcić ciało: pęd i obrót, które przy tym
 *   powstały, są odejmowane (falowanie spoczynkowe nie może przesuwać stworka); launch — wybicie: całe ciało dostaje dokładnie
 *   tę prędkość i przestaje się obracać, a odkształcenie zostaje; grounded — czy ciało stoi na platformie (oparcie o ścianę się nie liczy); angle — obrót względem rysunku w radianach, −π…π;
 *   centerX, centerY — środek masy po ostatnim kroku
 */
export function createBody({ size, chains: described }, changes = {}, config = CREATURE_CONFIG) {
  const settings = { ...config.body, ...changes };
  const { stepMs } = config.physics;
  const starts = [];
  let count = 0;
  for (const { masses } of described) {
    starts.push(count);
    count += masses.length;
  }
  const positions = new Float64Array(2 * count);
  const velocities = new Float64Array(2 * count);
  const masses = new Float64Array(count);
  const widths = new Float64Array(count).fill(1);
  const stiffnessHz = new Float64Array(count);
  const segments = [];
  const joints = [];
  const supports = [];
  const guards = [];
  const bends = []; // węzły łańcucha z limitem zgięcia
  const bones = []; // odcinki, które mogą oprzeć się środkiem o narożnik platformy
  const chains = described.map((chain, index) => {
    const start = starts[index];
    const length = chain.masses.length;
    positions.set(chain.nodes, 2 * start);
    masses.set(chain.masses, start);
    stiffnessHz.fill(chain.stiffnessHz, start, start + length);
    for (let i = 1; i < length; i += 1) segments.push([start + i - 1, start + i]);
    if (chain.maxBend > 0) for (let i = 1; i < length - 1; i += 1) bends.push({ node: start + i, most: chain.maxBend });
    const pin = ({ s, d, radius }) => {
      const [from, along] = segmentAt(s, length);
      return { from: start + from, to: start + from + 1, along, across: d, radius };
    };
    if (chain.guards) guards.push(...chain.guards.map(pin));
    if (chain.supports) supports.push(...chain.supports.map(pin));
    if (chain.radii) {
      for (let i = 0; i < length; i += 1) {
        supports.push({ from: start + i, to: start + i, along: 0, across: 0, radius: chain.radii[i] });
        if (i > 0) bones.push({ from: start + i - 1, to: start + i, radiusFrom: chain.radii[i - 1], radiusTo: chain.radii[i] });
      }
    }
    if (chain.parent !== undefined && chain.parent !== null) {
      const [from] = segmentAt(chain.joint.s, described[chain.parent].masses.length);
      joints.push({ node: start, from: starts[chain.parent] + from, to: starts[chain.parent] + from + 1 });
    }
    return Object.freeze({
      count: length,
      positions: positions.subarray(2 * start, 2 * (start + length)),
      velocities: velocities.subarray(2 * start, 2 * (start + length)),
      masses: masses.subarray(start, start + length),
      widths: widths.subarray(start, start + length),
    });
  });

  const dt = stepMs / 1000 / settings.substeps;
  const gravity = settings.gravity * size;
  const maxSpeed = settings.maxSpeed * size;
  const keep = 1 / (1 + settings.damping * dt); // część drgań, która zostaje po podkroku
  const drawn = Float64Array.from(positions);
  const previous = Float64Array.from(positions);
  const nodes = { positions, velocities, masses, previous, widths };
  const motion = createRigidMotion(nodes);
  motion.locate();
  const pose = createPoseMatch(nodes, { stiffnessHz, dt });
  const links = createLinks(nodes, { segments, joints, bends, stretch: settings.stretch });
  const ground = createGround(nodes, motion, pose.goals, { supports, bones, guards }, {
    gravity,
    dt,
    carryWeights: settings.carryWeights,
    liftRate: settings.liftRate,
    friction: settings.friction,
    leaningGrip: settings.leaningGrip,
    restitution: settings.restitution,
    bounceSpeed: settings.bounceSpeed * size,
    touchGap: settings.touchGap * size,
    releaseGap: settings.releaseGap * size,
    maxTurn: settings.maxTurn,
    iterations: settings.contactIterations,
  });

  const balance = createBalance(motion, {
    dt,
    turnRate: settings.balanceRate,
    maxSpin: settings.balanceSpin,
    response: settings.balanceResponse,
    push: settings.carryWeights * motion.mass * gravity * dt,
  });
  const rocking = createRocking(motion, ground, {
    spin: settings.rockSpin,
    hz: settings.rockHz,
    damping: settings.rockDamping,
    dt,
  });
  let tone = 1;
  let side = 1; // −1: ciało odbite w lustrze (turn)
  let leanAngle = 0;
  let leanTurning = 0;
  /** Zmiana prędkości bez ruchu całego ciała (opis: flex). */
  function flex(apply) {
    motion.measure();
    const { velocityX, velocityY, spin } = motion;
    apply();
    motion.measure();
    motion.add(velocityX - motion.velocityX, velocityY - motion.velocityY, spin - motion.spin);
  }

  const poke = createBodyPoke(motion, flex, chains, described, { standing: ground.standing, rocking }, {
    ...config.poke,
    girthPercentile: config.physics.girthPercentile,
    wholeSpeed: settings.pokeSpeed * size,
    spinShare: settings.pokeSpin,
    localShare: settings.pokeLocal,
    lift: settings.pokeLift,
    sideShare: settings.pokeSide,
  });

  /**
   * Węzeł z wartością nieskończoną (błąd kodu, który pisał do ciała) wraca tam, gdzie był, i staje: jeden taki
   * węzeł zatrułby w następnym podkroku całą postać i zabrał ją z ekranu na stałe.
   */
  function repair() {
    let repaired = 0;
    for (let i = 0; i < 2 * count; i += 2) {
      if (Number.isFinite(positions[i] + positions[i + 1] + velocities[i] + velocities[i + 1])) continue;
      positions[i] = previous[i];
      positions[i + 1] = previous[i + 1];
      velocities[i] = 0;
      velocities[i + 1] = 0;
      repaired += 1;
    }
    return repaired;
  }

  /** Grawitacja i limit prędkości — bezpiecznik, który trzyma drogę węzła w jednym podkroku w ryzach. */
  function accelerate() {
    for (let i = 0; i < 2 * count; i += 2) {
      velocities[i + 1] += gravity * dt;
      const speed = Math.hypot(velocities[i], velocities[i + 1]);
      if (speed <= maxSpeed) continue;
      velocities[i] *= maxSpeed / speed;
      velocities[i + 1] *= maxSpeed / speed;
    }
  }

  /**
   * Gasi ruch węzłów względem całego ciała; lot i obrót zostają.
   * @param {number} turning moment pędu, który ciało ma zachować, albo NaN — gdy zmieniło go podłoże. W locie nic
   *   z zewnątrz ciała nie obraca, a liczenie prędkości z drogi zjadało szybkiemu obrotowi nawet połowę w 2 s.
   */
  function damp(turning) {
    motion.measure();
    const { x, y, velocityX, velocityY, inertia } = motion;
    const lost = Number.isNaN(turning) ? 0 : turning / inertia - motion.spin;
    const spin = motion.spin + lost;
    for (let i = 0; i < 2 * count; i += 2) {
      const rx = positions[i] - x;
      const ry = positions[i + 1] - y;
      const wholeX = velocityX - spin * ry;
      const wholeY = velocityY + spin * rx;
      velocities[i] = wholeX + (velocities[i] - lost * ry - wholeX) * keep;
      velocities[i + 1] = wholeY + (velocities[i + 1] + lost * rx - wholeY) * keep;
    }
  }

  // Moment pędu, który ciało w locie ma zachować w tym podkroku (opis: damp); NaN — coś go zmieniło.
  let turning = NaN;

  /** Początek podkroku: siły, kontakt z podłożem na prędkościach, ruch i powrót do pozy. */
  function begin() {
    accelerate();
    pose.aim();
    if (tone > 0 && ground.standing()) {
      const lean = leanAngle + rocking.angle();
      balance(pose.angle() - lean, tone, ground.footX(), ground.footY(), ground.footReach(), leanTurning + rocking.turning());
    }
    rocking.step();
    ground.contact(tone);
    turning = NaN;
    if (ground.touching() === 0) {
      motion.measure();
      turning = motion.spin * motion.inertia;
    }
    previous.set(positions);
    for (let i = 0; i < 2 * count; i += 1) positions[i] += velocities[i] * dt;
    pose.aim();
    pose.pull(Math.max(tone, settings.limpTone));
  }

  /** Jeden przebieg własnych poprawek położeń: połączenia i podłoże. */
  function settle() {
    links.settle();
    if (ground.settle()) turning = NaN;
  }

  /** Koniec podkroku: prędkość z drogi, którą węzły naprawdę przebyły, i tłumienie drgań. */
  function finish() {
    for (let i = 0; i < 2 * count; i += 1) velocities[i] = (positions[i] - previous[i]) / dt;
    damp(turning);
  }

  function step() {
    const repaired = repair();
    for (let part = 0; part < settings.substeps; part += 1) {
      begin();
      for (let pass = 0; pass < settings.passes; pass += 1) settle();
      finish();
    }
    return repaired;
  }

  return {
    size,
    stepMs,
    positions,
    velocities,
    masses,
    widths,
    chains: Object.freeze(chains),
    step,
    substeps: settings.substeps,
    passes: settings.passes,
    previous,
    prepare: repair,
    begin,
    settle,
    finish,
    disturb() {
      turning = NaN;
    },
    poke,
    setGround: ground.setPlatform,
    setRoom: ground.setRoom,
    place(x, y, angle = 0) {
      positions.set(drawn);
      motion.locate();
      const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
      const [centerX, centerY] = [motion.x, motion.y];
      for (let i = 0; i < 2 * count; i += 2) {
        const [rx, ry] = [side * (drawn[i] - centerX), drawn[i + 1] - centerY];
        positions[i] = centerX + x + cos * rx - sin * ry;
        positions[i + 1] = centerY + y + sin * rx + cos * ry;
      }
      previous.set(positions);
      velocities.fill(0);
      motion.locate();
      ground.release();
      rocking.stop();
    },
    turn() {
      motion.measure();
      const { x, velocityX } = motion;
      for (let i = 0; i < 2 * count; i += 2) {
        positions[i] = 2 * x - positions[i];
        previous[i] = 2 * x - previous[i];
        velocities[i] = 2 * velocityX - velocities[i];
      }
      for (let i = 0; i < count; i += 1) widths[i] = -widths[i];
      pose.mirror();
      links.mirror();
      rocking.stop();
      leanAngle = -leanAngle;
      leanTurning = -leanTurning;
      side = -side;
    },
    facing: () => side,
    setTone(value) {
      tone = value > 0 ? Math.min(1, value) : 0;
    },
    walk: ground.walk,
    lean(angle, turning = 0) {
      leanAngle = angle;
      leanTurning = turning;
    },
    flex,
    launch(speedX, speedY) {
      motion.measure();
      motion.add(speedX - motion.velocityX, speedY - motion.velocityY, -motion.spin);
    },
    grounded: ground.standing,
    angle: pose.angle,
    centerX: () => motion.x,
    centerY: () => motion.y,
  };
}

/** Miejsce s (0…1) na łańcuchu o podanej liczbie węzłów: numer odcinka i ułamek na nim. */
function segmentAt(s, length) {
  const at = s * (length - 1);
  const index = Math.min(length - 2, Math.max(0, Math.floor(at)));
  return [index, at - index];
}
