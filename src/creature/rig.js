// Szkielet stworka (E4-03, D-13; od E12-05 na wspólnym ciele, D-32): kręgosłup z przypiętym rysunkiem, który stoi na
// podłodze sceny. Ruch liczy wspólny silnik (body.js) — grawitacja, podłoga, ściany, powrót do kształtu, równowaga —
// a rig dokłada to, co czyni z niego żywego stworka: falowanie (animation/sway.js) i oddech (animation/breathing.js)
// w tempie życia z wielkości rysunku (E5-03), squash & stretch (E5-05), marsz dla trybów (physics/stride.js)
// i szturchnięcie z energią (physics/energy.js). Prowadzi fizykę stałym krokiem z akumulatorem i limitem skoku czasu
// (§4.4), a `pose()` przelicza zdeformowane kreski skórą (skin.js, E6-06); pierwsza poza odtwarza rysunek co do punktu.
// Tą samą skórą lustro u gościa rysuje pozę z silnika hosta (D-02).
// Podparciem stworka jest obrys jego tuszu (physics/supports.js): nogi i brzuch to kreski z boku osi, a nie węzły.
// Gdy ciało grubieje (tryb, oddech), podparcia rozsuwają się razem z tuszem, więc nie wchodzi w podłogę.
// Zachowania (K-4, E6-01) sterują ciałem przez pokrętła rig-a — siłę falowania i oddechu oraz własny mnożnik grubości
// — i przez krok zachowań wołany przed każdym krokiem fizyki; bez nich rig faluje i oddycha pełną siłą, jak
// spoczywający stworek. Cała grubość ciała ma jedne widełki. Bez DOM (D-16), bez alokacji w klatce: zdeformowane kreski
// są pisane w miejsce prealokowanych tablic (§4.4).

import { createSkin } from './skin.js';
import { createBreathing } from './animation/breathing.js';
import { createSquashStretch } from './animation/squash-stretch.js';
import { createSway } from './animation/sway.js';
import { lifeTempo } from './animation/tempo.js';
import { createBody } from './body.js';
import { createAim } from './physics/aim.js';
import { CREATURE_CONFIG } from './creature-config.js';
import { createEnergy } from './physics/energy.js';
import { createStride } from './physics/stride.js';
import { inkGirth } from './physics/poke.js';
import { outlineSupports } from './physics/supports.js';

/**
 * @param {import('./creature-parser.js').CreatureDescription} description opis postaci z parsera
 * @param {typeof CREATURE_CONFIG} [config]
 * @returns {{
 *   update: (elapsedMs: number, onStep?: (dt: number) => void) => number,
 *   pose: () => void,
 *   locate: (s: number, d: number, target: { x: number, y: number }) => void,
 *   poke: (x: number, y: number, slop: number, mode?: string, shift?: { x: number, y: number } | null) => boolean,
 *   setBounds: (minX: number, minY: number, maxX: number, maxY: number) => boolean,
 *   frameFor: (girth: number, out?: { minX: number, minY: number, maxX: number, maxY: number }) =>
 *     { minX: number, minY: number, maxX: number, maxY: number },
 *   time: () => number,
 *   strokes: Array<{ id: number, lineWidth: number, points: Float64Array }>,
 *   nodes: Float64Array,
 *   widths: Float64Array,
 *   chain: { count: number, positions: Float64Array, velocities: Float64Array, restPose: Float64Array },
 *   controls: { sway: number, breath: number, girth: Float64Array },
 *   energy: () => number,
 *   pokes: () => number,
 *   place: ReturnType<typeof createStride>['place'],
 * }} strokes — zdeformowane kreski w kolejności rysowania (points aktualizuje pose());
 *   nodes, widths — węzły i grubość ciała, z których pose() policzył kreski (tylko do odczytu): poza
 *   dla lustra u gościa (E6-06, pose.js), który z tych samych dwóch tablic odtwarza te same kreski;
 *   locate — punkt (s, d) na bieżącym łańcuchu (np. środek oka) i lokalny kierunek kręgosłupa,
 *   pisane do target bez alokacji;
 *   poke — szturchnięcie w punkcie (jednostki rysunku) z zapasem slop wokół sylwetki: true — trafione. Tryb 'push'
 *   rzuca stworkiem w stronę odepchnięcia (od dołu to skok) i kosztuje energię, każdy inny tylko ugina go i kołysze
 *   w miejscu (D-20, D-32); shift — droga ciała od pozy, na której wskazano punkt (lustro gościa, body-trail.js);
 *   setBounds — widoczna scena w jednostkach rysunku: jej dół to podłoga, a boki i góra to ściany i sufit; przed
 *   pierwszym wywołaniem stworek stoi na podłodze pod rysunkiem;
 *   frameFor — ramka tuszu ciała o danym mnożniku grubości w miejscu z rysunku; silnik bierze ją dla najgrubszego ciała, żeby kamera (camera.js, E8-05)
 *   trzymała stworka w scenie w każdym trybie;
 *   time — czas symulacji w sekundach (staje razem z animacją);
 *   chain — kręgosłup: positions/velocities wolno zaburzać (zachowania przez widok łańcucha
 *   z menedżera, testy); restPose — poza z rysunku, stała;
 *   controls — pokrętła dla zachowań (K-4), czytane w każdym kroku fizyki: sway i breath — siła
 *   falowania i oddechu 0…1 (domyślnie 1), girth — mnożnik grubości ciała w każdym węźle
 *   (domyślnie 1, w widełkach squash & stretch); wartości spoza zakresu rig przycina, a NaN
 *   zastępuje domyślnymi; całą grubość (squash & stretch × oddech × girth) trzyma w tych samych
 *   widełkach;
 *   energy — ile energii zostało na pchnięcia, 0…1 (physics/energy.js); pokes — ile szturchnięć dotąd trafiło: po tym
 *   oczy poznają, że mają mrugnąć;
 *   place — miejsce stworka na podłodze dla zachowań (physics/stride.js), obiekt zamrożony: marsz, przechył, przesunięcie
 *   względem rysunku i zakres między ścianami.
 */
export function createRig(description, config = CREATURE_CONFIG) {
  // Cel szturchnięcia to tusz i gotowe oczy (D-34): mogą leżeć poza tuszem, a to najbardziej oczywisty cel dla palca.
  // Wpisane jako punkty brzegu koła, gęściej niż pasma sylwetki, z zerową
  // grubością kreski — grubość wydłużałaby sylwetkę za głową i ogonem.
  const targets = [...description.strokes];
  const readyEyes = description.eyes.filter(({ strokeIndex }) => strokeIndex < 0);
  for (const eye of readyEyes) {
    const pins = [];
    for (let k = -4; k <= 4; k += 1) {
      const s = eye.s + (k / 4) * (eye.radius / description.axis.length);
      const half = eye.radius * Math.sqrt(1 - (k / 4) ** 2);
      if (s >= 0 && s <= 1) pins.push(s, eye.d - half, s, eye.d + half);
    }
    targets.push({ pins, lineWidth: 0 });
  }
  // Wielkość stworka to przekątna rysunku; kropka ma kręgosłup dłuższy od siebie, więc wtedy długość osi.
  const size = Math.max(description.bounds.diag, description.axis.length);
  const { stiffnessHz, springStrength, springRestS, springWeakest, aim: aiming, maxInkFanning, maxBendDegrees, ...softness } = config.play;
  const reach = inkGirth(description.strokes, config.physics.girthPercentile) / description.axis.length;
  const maxBend = Math.min(
    (maxBendDegrees * Math.PI) / 180,
    (maxInkFanning - 1) / (2 * (description.spineMasses.length - 1) * Math.max(reach, 1e-9)),
  );
  const body = createBody(
    {
      size,
      chains: [
        {
          nodes: description.spine,
          masses: description.spineMasses,
          stiffnessHz,
          axis: description.axis,
          strokes: targets,
          supports: outlineSupports(description.strokes, config.body.supports),
          // Gotowe oczy wystają poza tusz: bez tego przy ścianie brzeg sceny je ucinał (pomiar E12-05).
          guards: readyEyes,
          maxBend,
        },
      ],
    },
    softness,
    config,
  );
  body.setGround({ y: description.bounds.maxY });
  const chain = Object.freeze({
    count: body.masses.length,
    positions: body.positions,
    velocities: body.velocities,
    restPose: Float64Array.from(description.spine),
  });
  const energy = createEnergy(config.energy);
  let pokes = 0; // ile szturchnięć trafiło — odruch mrugania (blinking.js)
  let springReady = 1; // część pełnego ugięcia gotowa na następne stuknięcie sprężyste
  const stride = createStride(body, description.bounds, {
    accel: config.stride.accelAxes * description.axis.length,
    maxSpeed: config.stride.maxSpeedAxes * description.axis.length,
    stopSpeed: config.stride.stopSpeedAxes * description.axis.length,
    margin: config.stride.edgeMarginAxes * description.axis.length,
    holdRate: config.stride.holdRate,
    settleS: config.stride.settleS,
    strayed: config.stride.strayedAxes * description.axis.length,
    lost: config.stride.lostAxes * description.axis.length,
    gravity: config.body.gravity * size,
  });
  // Skóra (skin.js): rysunek przypięty do kręgosłupa i jego deformacja. Rig pisze jej węzły (poza
  // z fizyki — settlePose niżej) i grubość ciała w węzłach — kanał, przez który mnoży odsunięcie
  // punktów w poprzek osi; fizyki to nie dotyka. Na grubość składają się squash & stretch (E5-05:
  // odpowiedź na rozciąganie i ściskanie kręgosłupa), oddychanie (E5-06) i mnożnik zachowania (K-4),
  // przeliczane po każdym kroku symulacji.
  const skin = createSkin(description);
  const squashStretch = createSquashStretch(chain, config.squashStretch);
  const widthScales = skin.widths;

  const stepS = config.physics.stepMs / 1000;
  let accumulator = 0;
  let time = 0;

  // Wygładzenie między krokiem fizyki a klatką (testy etapu 5): krok ma stałą długość, więc klatki
  // dostają na przemian różną liczbę kroków (przy 60 Hz dwa albo trzy, przy 144 Hz zero albo jeden)
  // i ruch rysowany wprost ze stanu fizyki drobno szarpie. Poza liczy się więc z węzłów cofniętych
  // o tę część ostatniego kroku, której czas klatki jeszcze nie dogonił — przesuwa się równo z czasem,
  // a opóźnienie nie przekracza jednego kroku. Zapis wprost do chain.positions widać w pozie od razu.
  // Węzły pozy to węzły skóry: z nich skóra liczy kreski i punkty (pose, locate).
  const stepStart = new Float64Array(chain.count * 2);
  const stepDelta = new Float64Array(chain.count * 2);
  const posed = skin.nodes;

  // Tusz nad podłogą (E12-05): fizyka podpiera prosty odcinek kręgosłupa, a skóra rysuje gładką krzywą, więc przy
  // lądowaniu brzeg szerokiego, zgiętego ciała schodził w podłoże do 8% osi. O tyle poza jest podniesiona — razem
  // z oczami i węzłami dla lustra; w spoczynku to zero.
  let floorY = description.bounds.maxY;
  let lift = 0;
  const aimAt = createAim(skin.strokes, aiming);
  const aim = { x: 0, y: -1 };

  /** Węzły, z których liczy się poza: bieżący stan fizyki bez niedogonionej części ostatniego kroku, nad podłogą. */
  function settlePose() {
    const lag = 1 - accumulator / config.physics.stepMs;
    const p = chain.positions;
    for (let i = 0; i < posed.length; i += 2) {
      posed[i] = p[i] - stepDelta[i] * lag;
      posed[i + 1] = p[i + 1] - stepDelta[i + 1] * lag - lift;
    }
  }

  /** Podnosi policzoną pozę, gdy jej najniższy tusz jest pod podłogą. */
  function liftPose() {
    let lowest = -Infinity;
    for (let s = 0; s < skin.strokes.length; s += 1) {
      const { points, lineWidth } = skin.strokes[s];
      for (let i = 1; i < points.length; i += 2) {
        const y = points[i] + lineWidth / 2;
        if (y > lowest) lowest = y;
      }
    }
    const under = lowest - floorY;
    if (!(under > FLOOR_TOLERANCE)) return;
    lift = under;
    for (let i = 1; i < posed.length; i += 2) posed[i] -= lift;
    for (let s = 0; s < skin.strokes.length; s += 1) {
      const { points } = skin.strokes[s];
      for (let i = 1; i < points.length; i += 2) points[i] -= lift;
    }
  }

  // Tempo życia (E5-03): mały stworek trzepocze i oddycha szybciej, duży kołysze się i oddycha wolniej
  // (animation/tempo.js — tym samym wzorem odkrywca liczy rytm kroków).
  const tempo = lifeTempo(description.axis.length, config.idle);
  const sway = createSway(chain, { stiffnessHz, axis: description.axis, tempo }, config);
  const breathing = createBreathing({ masses: description.spineMasses, tempo }, config.breathing);
  // Pokrętła ciała dla zachowań (K-4): domyślnie pełne falowanie i oddech oraz grubość z rysunku —
  // sam rig żyje jak spoczywający stworek. Zachowanie pisze je w swoim kroku, rig czyta w każdym
  // kroku fizyki i pilnuje zakresów: błąd zachowania nie zatruje pozy ani nie nadmucha ciała.
  const controls = { sway: 1, breath: 1, girth: new Float64Array(chain.count).fill(1) };
  const { minScale, maxScale } = config.squashStretch;

  // Wspólny limit grubości (E6-04): widełki squash & stretch obowiązują całą grubość ciała — squash × oddech × mnożnik
  // trybu — a nie tylko każdy czynnik z osobna: iloczyn sięgał 2,2 rysunku. Ramka tuszu dla największego mnożnika trybu
  // wyznacza, jak blisko ściany wolno dojść (stride.js); podłogę i ściany pilnują same podparcia.
  // Zasięg tuszu w poprzek osi, rzutowany na osie sceny: o tyle na jednostkę mnożnika ponad 1
  // przesuwa się najdalszy tusz po każdej stronie.
  let reachLowX = 0;
  let reachHighX = 0;
  let reachLowY = 0;
  let reachHighY = 0;
  for (const { pins } of description.strokes) {
    for (let i = 1; i < pins.length; i += 2) {
      const shiftX = pins[i] * description.axis.normX;
      const shiftY = pins[i] * description.axis.normY;
      if (-shiftX > reachLowX) reachLowX = -shiftX;
      if (shiftX > reachHighX) reachHighX = shiftX;
      if (-shiftY > reachLowY) reachLowY = -shiftY;
      if (shiftY > reachHighY) reachHighY = shiftY;
    }
  }
  let fittedGirth = 1; // mnożnik trybu, dla którego liczona jest bieżąca ramka
  const fittedFrame = { minX: 0, minY: 0, maxX: 0, maxY: 0 }; // bez alokacji w kroku fizyki (§4.4)

  /**
   * Ramka ciała o mnożniku grubości `girth` (1 — ciało z rysunku) w miejscu z rysunku: tusz odsunięty w poprzek
   * osi rośnie o (girth − 1) swojego zasięgu, w każdą stronę osobno, a gotowe oczy, które mogą wystawać poza niego,
   * odsuwają się razem z nim. Pisana do out.
   */
  function frameFor(girth, out = { minX: 0, minY: 0, maxX: 0, maxY: 0 }) {
    const extra = girth - 1;
    const { bounds } = description;
    out.minX = bounds.minX - extra * reachLowX;
    out.minY = bounds.minY - extra * reachLowY;
    out.maxX = bounds.maxX + extra * reachHighX;
    out.maxY = bounds.maxY + extra * reachHighY;
    const { headX, headY, dirX, dirY, normX, normY, length } = description.axis;
    for (let i = 0; i < readyEyes.length; i += 1) {
      const { s, d, radius } = readyEyes[i];
      const x = headX + s * length * dirX + d * girth * normX;
      const y = headY + s * length * dirY + d * girth * normY;
      out.minX = Math.min(out.minX, x - radius);
      out.minY = Math.min(out.minY, y - radius);
      out.maxX = Math.max(out.maxX, x + radius);
      out.maxY = Math.max(out.maxY, y + radius);
    }
    return out;
  }

  /** Ramka tuszu dla największego mnożnika grubości trybu, gdy się zmienił. */
  function fitGirth() {
    let widest = 1;
    for (let i = 0; i < chain.count; i += 1) {
      const scale = within(controls.girth[i], minScale, maxScale, 1);
      if (scale > widest) widest = scale;
    }
    if (widest === fittedGirth) return;
    fittedGirth = widest;
    fitWalk(widest);
  }

  /** Zakres marszu dla ciała o tym mnożniku grubości. */
  function fitWalk(girth) {
    frameFor(girth, fittedFrame);
    stride.setFrame(fittedFrame.minX, fittedFrame.maxX, fittedFrame.maxY - fittedFrame.minY);
  }
  fitWalk(1);

  // Falowanie tylko odkształca ciało (body.flex): nie przesuwa go ani nie przechyla. Poziom pokrętła idzie przez
  // zmienną, żeby krok nie tworzył funkcji (§4.4).
  let swayLevel = 0;
  const applySway = () => sway.apply(stepS, time, swayLevel);

  /**
   * Przesuwa fizykę o miniony czas: stały krok, reszta czeka w akumulatorze.
   * @param {number} elapsedMs czas od poprzedniej klatki; skok ponad limit jest przycinany,
   *   żeby powrót z nieaktywnej karty nie nadrabiał minut jednym razem (§4.4); wartość ujemna
   *   albo NaN to zero — NaN w akumulatorze zatrzymałby fizykę na zawsze
   * @param {(dt: number) => void} [onStep] krok zachowań (K-4), wołany przed każdym krokiem fizyki
   *   z jego długością w sekundach: siły i pokrętła ustawione w nim działają już w tym kroku
   * @returns {number} liczba węzłów, które w tej klatce naprawił bezpiecznik wartości
   *   nieskończonych (zwykle zero) — wołający wpisuje to do dziennika
   */
  function update(elapsedMs, onStep) {
    const { stepMs, maxFrameDeltaMs } = config.physics;
    accumulator += elapsedMs > 0 ? Math.min(elapsedMs, maxFrameDeltaMs) : 0;
    const dt = stepS;
    let repaired = 0;
    while (accumulator >= stepMs) {
      stepStart.set(chain.positions);
      if (onStep) onStep(dt);
      fitGirth();
      stride.step(dt);
      energy.step(dt, body.grounded());
      springReady = Math.min(1, springReady + dt / springRestS);
      swayLevel = within(controls.sway, 0, 1, 1);
      body.flex(applySway);
      repaired += body.step();
      // Przesunięcie węzłów w tym kroku — do wygładzenia pozy; wartość nieskończona (stan zatruty
      // przed bezpiecznikiem ograniczeń) nie wchodzi do pozy.
      for (let i = 0; i < stepDelta.length; i += 1) {
        const moved = chain.positions[i] - stepStart[i];
        stepDelta[i] = Number.isFinite(moved) ? moved : 0;
      }
      squashStretch.update(dt);
      breathing.update(dt);
      // Grubość ciała: squash & stretch × oddech (jego część ponad rysunek razy pokrętło) × mnożnik
      // zachowania, razem w widełkach squash & stretch (wspólny limit, E6-04). Przy pokrętłach
      // domyślnych to squash & stretch × oddech — mnożenie przez 1 niczego nie zmienia, a widełki
      // tną najwyżej skrajne przestrzelenie squash & stretch na szczycie wdechu.
      const breath = within(controls.breath, 0, 1, 1);
      for (let i = 0; i < chain.count; i += 1) {
        const scale =
          squashStretch.scales[i] *
          (1 + (breathing.scales[i] - 1) * breath) *
          within(controls.girth[i], minScale, maxScale, 1);
        widthScales[i] = within(scale, minScale, maxScale, 1);
      }
      body.widths.set(widthScales);
      time += dt;
      accumulator -= stepMs;
    }
    return repaired;
  }

  /** Przelicza zdeformowane punkty kresek z bieżącego kształtu kręgosłupa (raz na klatkę). */
  function pose() {
    lift = 0;
    settlePose();
    skin.pose();
    liftPose();
  }

  /**
   * Punkt (s, d) na bieżącym łańcuchu (np. środek oka) pisany do target — bez alokacji. Razem
   * z położeniem zapisuje jednostkową styczną kręgosłupa w tym miejscu (dirX, dirY — kierunek
   * głowa→ogon): po niej widać, jak ta część ciała jest teraz obrócona (E5-07: powieki obracają
   * się razem z głową).
   * @param {number} s położenie wzdłuż osi 0…1
   * @param {number} d odsunięcie w poprzek
   * @param {{ x: number, y: number, dirX?: number, dirY?: number }} target
   */
  function locate(s, d, target) {
    settlePose();
    skin.locate(s, d, target);
  }

  /**
   * Szturchnięcie (E6-00, D-32). W trybie 'push' całe ciało leci od palca, na ile starcza energii, a marsz przepada:
   * tryb zobaczy obcą siłę. Chybione stuknięcie nic nie kosztuje.
   */
  function poke(x, y, slop, mode, shift = null) {
    const pushes = mode === 'push';
    const reach = slop > 0 && Number.isFinite(slop) ? slop : 0;
    pose(); // kierunek liczy się z widocznych kresek
    // Palec w podłożu pod stopami to stuknięcie od dołu: pas jest wyższy niż zasięg palca, więc niżej by chybiał.
    // Najpierw podłoga, potem droga ciała: gość stuknął pod stopami, a one są już wyżej — sama przesunięta wysokość
    // chybiała przy szybkiej serii od dołu. Po przesunięciu jeszcze raz: pod podłogą nigdy nie ma tuszu.
    const tapX = shift === null ? x : x + shift.x;
    let tapY = reach > 0 ? Math.min(y, floorY) : y;
    if (shift !== null) {
      tapY += shift.y;
      if (reach > 0) tapY = Math.min(tapY, floorY);
    }
    aimAt(tapX, tapY, reach, aim);
    const share = pushes ? energy.preview(body.grounded()) : 0;
    const strength = pushes ? 1 : springStrength * Math.max(springWeakest, springReady);
    // Punkt wskazano na narysowanej pozie, a ta może być podniesiona nad podłogę.
    if (body.poke(tapX, tapY + lift, { reach, strength, whole: share, sway: pushes ? 0 : 1, aim }) < 0) return false;
    pokes += 1;
    if (pushes) {
      energy.spend(body.grounded());
      stride.toss();
    } else {
      springReady = 0;
    }
    return true;
  }

  pose(); // kreski gotowe od pierwszej klatki — w spoczynku są dokładnie rysunkiem

  /** Widoczna scena: podłoga, sufit i ściany. Błędny prostokąt zostawia poprzednią. */
  function setBounds(minX, minY, maxX, maxY) {
    if (!Number.isFinite(minX + minY + maxX + maxY) || maxX < minX || maxY < minY) return false;
    body.setRoom(minX, minY, maxX, maxY);
    floorY = maxY;
    stride.setRoom(minX, maxX, maxY - minY);
    return true;
  }

  return {
    update,
    pose,
    locate,
    poke,
    setBounds,
    frameFor,
    time: () => time,
    strokes: skin.strokes,
    nodes: skin.nodes,
    widths: skin.widths,
    chain,
    controls,
    energy: energy.level,
    pokes: () => pokes,
    place: stride.place,
  };
}

// Zaokrąglenia: tusz stojący dokładnie na podłodze nie jest pod nią.
const FLOOR_TOLERANCE = 1e-6;

/**
 * Wartość w widełkach [low, high]; NaN (błąd w pokrętle) daje wartość domyślną.
 * @param {number} value @param {number} low @param {number} high @param {number} fallback
 */
function within(value, low, high, fallback) {
  if (value >= low) return value <= high ? value : high;
  return value < low ? low : fallback;
}
