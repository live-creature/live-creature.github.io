// Chód stworka (E6-03; od E12-05 po podłodze): wspólny dla trybów, które prowadzą stworka po scenie — odkrywcy
// i podążania. Tryb wybiera cel, a chód dochodzi do niego zawsze tak samo: w każdym kroku prosi ciało o prędkość marszu
// (place.walk, physics/stride.js), a resztę — rozpęd, hamowanie, potknięcia — robią nogi i tarcie.
// Marsz ma rytm kroków: prędkość pulsuje, a ciało kołysze się z nogi na nogę i lekko pochyla w stronę marszu, w tempie
// życia stworka (tempo.js: mały drepcze, duży kroczy). Przed celem stworek hamuje tak, że rozpędu starcza dokładnie do
// celu. Cel leży między ścianami sceny (place.limits) z odstępem i jest przycinany w każdym kroku, więc zmiana rozmiaru
// sceny nie zostawi go za ścianą. Falowanie przycicha z prędkością: w marszu rytm kroków czyta się wyraźniej (level).
// Moduł ma stan jednego stworka i jednego trybu — każdy tryb tworzy własny chód (createWalk w create).
// Bez alokacji w kroku (§4.4), bez DOM (D-16); parametry w grupie walk, prędkość w grupie trybu (§4.5).

import { lifeTempo } from './tempo.js';

const TAU = 2 * Math.PI;

/**
 * @param {import('./behavior-manager.js').BehaviorBody} body kontekst ciała trybu (K-4): oś i miejsce na podłodze
 * @param {typeof import('../creature-config.js').CREATURE_CONFIG} config grupa walk i tempo życia (grupa idle)
 * @param {number} speedAxes średnia prędkość marszu trybu w osiach na sekundę
 * @returns {{
 *   range: { readonly low: number, readonly high: number },
 *   speed: number,
 *   arrive: number,
 *   measure: () => void,
 *   aim: (x: number) => void,
 *   target: () => number,
 *   approach: () => number,
 *   start: () => void,
 *   drive: (dt: number, weight: number) => void,
 *   level: () => number,
 * }} range — zakres celów z ostatniego measure (zamrożony widok); speed i arrive — prędkość marszu i odległość dojścia
 *   w jednostkach rysunku; measure — zakres z bieżących ścian: z odstępem od nich, bez ścian — wolny zakres wokół
 *   rysunku; aim — nowy cel (przesunięcie względem rysunku); target — cel po ostatnim przycięciu; approach — przycina
 *   cel do bieżącego zakresu i zwraca drogę do niego ze znakiem strony (|droga| ≤ arrive: stworek doszedł); start —
 *   początek marszu: rytm od początku kroku; drive — krok marszu do celu z ostatniego approach, z wagą przejścia trybu
 *   (K-4); level — poziom falowania dla bieżącej prędkości
 */
export function createWalk(body, config, speedAxes) {
  const { axis, place } = body;
  const { limits } = place;
  const settings = config.walk;
  const unit = axis.length;
  const rate = lifeTempo(unit, config.idle) / settings.strideS; // kroków na sekundę
  const speed = speedAxes * unit;
  const brake = settings.brakeAxes * unit;
  const arrive = settings.arriveAxes * unit;
  const free = settings.freeRangeAxes * unit;
  const inset = settings.edgeInsetAxes * unit;

  let low = 0;
  let high = 0;
  let goal = 0;
  let way = 0; // droga do celu z ostatniego approach, ze znakiem strony
  let phase = 0; // faza kroku 0…1

  const range = Object.freeze({
    get low() {
      return low;
    },
    get high() {
      return high;
    },
  });

  function measure() {
    const start = Number.isFinite(limits.low) ? limits.low : -free;
    const end = Number.isFinite(limits.high) ? limits.high : free;
    // Zakres węższy niż dwa odstępy zwęża się do swojego środka.
    low = end - start >= 2 * inset ? start + inset : (start + end) / 2;
    high = end - start >= 2 * inset ? end - inset : low;
  }

  return {
    range,
    speed,
    arrive,
    measure,
    aim(x) {
      goal = x;
    },
    target: () => goal,
    approach() {
      measure();
      goal = goal < low ? low : goal > high ? high : goal;
      way = goal - place.x();
      return way;
    },
    start() {
      phase = 0;
    },
    drive(dt, weight) {
      phase = (phase + dt * rate) % 1;
      const side = Math.sign(way);
      const rhythm = 1 - settings.strideDepth * Math.cos(TAU * phase);
      place.walk(side * weight * Math.min(speed * rhythm, Math.sqrt(2 * brake * Math.abs(way))));
      // Kołysanie z nogi na nogę, w rytmie kroków, do tego stałe pochylenie w stronę marszu.
      const pace = Math.min(1, Math.abs(place.speed()) / speed);
      const sway = settings.waddle * weight * pace;
      const turn = TAU * phase;
      place.lean(side * settings.forward * weight * pace + sway * Math.sin(turn), sway * TAU * rate * Math.cos(turn));
    },
    level() {
      return 1 - (1 - settings.walkSway) * Math.min(1, Math.abs(place.speed()) / speed);
    },
  };
}
