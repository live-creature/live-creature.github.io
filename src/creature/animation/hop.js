// Skok stworka (E12-06, D-32): przysiad, wybicie, lot i lądowanie — wspólny dla trybów, które skaczą (odkrywca). Tryb
// wybiera, jak daleko i jak wysoko, a skok wygląda zawsze tak samo. Przysiad zapowiada ruch (ciało ściska się i pochyla
// w stronę skoku), a po wybiciu samo się rozciąga: to squash & stretch z fizyki, a nie udawany. Lot, lądowanie
// i równowaga to już ciało (physics/): skok tylko prosi je o wybicie (place.jump).
// Odruchy wygrywają (K-4): rzucony szturchnięciem stworek nie kończy skoku, tylko leci od palca.
// Moduł ma stan jednego stworka i jednego trybu. Bez alokacji w kroku (§4.4), bez DOM (D-16); parametry w grupie hop.

import { createSqueeze } from './squeeze.js';

const NONE = 0;
const CROUCH = 1; // przysiad
const FLIGHT = 2; // od wybicia do lądowania
const LAND = 3; // chwila po lądowaniu: ciało ugina się i prostuje

/**
 * @param {import('./behavior-manager.js').BehaviorBody} body kontekst ciała trybu (K-4)
 * @param {typeof import('../creature-config.js').CREATURE_CONFIG} config
 * @returns {{
 *   start: (distance: number, height: number) => void,
 *   step: (dt: number) => boolean,
 *   stop: () => void,
 *   active: () => boolean,
 *   rising: () => boolean,
 * }} start — początek skoku: droga w poziomie ze znakiem strony i wysokość (jednostki rysunku); step — krok skoku,
 *   false po jego końcu (także gdy ciało nie mogło się wybić albo skok przerwano); stop — przerywa; active — skok trwa;
 *   rising — stworek przysiada albo leci, czyli jeszcze nie wylądował
 */
export function createHop(body, config) {
  const { place } = body;
  const settings = config.hop;
  const squeeze = createSqueeze(body, config);
  const depth = settings.crouchAxes * body.axis.length;

  let state = NONE;
  let time = 0; // czas bieżącego stanu (s)
  let distance = 0;
  let height = 0;

  function enter(next) {
    state = next;
    time = 0;
  }

  return {
    start(way, up) {
      distance = way;
      height = up;
      enter(CROUCH);
    },
    step(dt) {
      if (state !== NONE && place.thrown()) enter(NONE);
      time += dt;
      if (state === CROUCH) {
        // Przysiad: pół kosinusa od postoju do pełnej głębokości, z zerową prędkością na końcach.
        const omega = Math.PI / settings.crouchS;
        const angle = omega * Math.min(time, settings.crouchS);
        const down = 0.5 - 0.5 * Math.cos(angle);
        squeeze(depth * down, 0.5 * depth * omega * Math.sin(angle), 0.5 * depth * omega * omega * Math.cos(angle), dt);
        place.lean(Math.sign(distance) * settings.lean * down, 0.5 * Math.sign(distance) * settings.lean * omega * Math.sin(angle));
        if (time >= settings.crouchS) enter(place.jump(distance, height) ? FLIGHT : NONE);
      } else if (state === FLIGHT) {
        // Tuż po wybiciu stopy jeszcze dotykają podłogi, więc lądowanie liczy się dopiero po chwili.
        if ((time > settings.takeoffS && place.standing()) || time > settings.flightMaxS) enter(LAND);
      } else if (state === LAND && time >= settings.landS) {
        enter(NONE);
      }
      return state !== NONE;
    },
    stop() {
      enter(NONE);
    },
    active: () => state !== NONE,
    rising: () => state === CROUCH || state === FLIGHT,
  };
}
