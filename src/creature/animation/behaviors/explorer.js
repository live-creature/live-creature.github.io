// Odkrywca (K-4, E6-02): stworek sam zwiedza scenę. Cykl: odpoczynek (wzrok wolny — zerknięcia
// i patrzenie za ruchem jak w spoczynku) → rozglądanie się (spojrzenie na jedno–dwa miejsca, do
// których mógłby pójść) → wyprawa do ostatniego z nich, marszem albo w podskokach (E12-06, D-32) → czasem skok w miejscu
// z radości → odpoczynek.
// Idzie wspólnym chodem stworka po podłodze (animation/walk.js): rytm kroków, kołysanie z nogi na nogę
// i hamowanie przed celem, z odstępem od ścian; skacze wspólnym skokiem (animation/hop.js). Tu jest tylko to, dokąd,
// kiedy i jak. Skoki nie kosztują energii szturchnięć: stuknięcie gościa tuż po skoku ma działać jak zawsze.
// Odruchy wygrywają (K-4): rzucony szturchnięciem stworek czeka, aż wyląduje i stanie, i zaczyna od
// nowa: odpoczynek, rozglądanie się, nowy cel. Scena za mała na wyprawę — odkrywca odpoczywa, patrzy po swojemu
// i czasem podskakuje w miejscu, jeśli nad głową jest na to miejsce.
// Bez alokacji w kroku (§4.4), bez DOM (D-16); parametry w grupie explorer, chód w grupie walk (§4.5).

import { createHop } from '../hop.js';
import { createWalk } from '../walk.js';

// Stany odkrywcy.
const REST = 0; // odpoczynek, wzrok wolny
const SCOUT = 1; // rozglądanie się: spojrzenie na możliwy cel
const WALK = 2; // marsz do celu
const TUMBLE = 3; // rzucony szturchnięciem: czekanie, aż stanie
const HOP = 4; // podskoki do celu
const LEAP = 5; // skok w miejscu po dojściu

/** @type {import('../behavior-manager.js').Behavior} */
export const EXPLORER = Object.freeze({
  name: 'explorer',
  create(body, config) {
    const { chain, axis, place } = body;
    const settings = config.explorer;
    const unit = axis.length;
    const walk = createWalk(body, config, settings.speedAxes);
    const { range } = walk;
    const hop = createHop(body, config);

    let state = REST;
    let timer = 0; // czas do końca odpoczynku, spojrzenia albo czekania (s)
    let looks = 0; // spojrzenia rozglądania, które jeszcze zostały
    let walked = 0; // czas bieżącej wyprawy (s)
    let tripLimit = 0; // bezpiecznik wyprawy (s)

    /** Losuje cel wyprawy (walk.aim); false — scena za ciasna na wyprawę. */
    function pickTarget() {
      walk.measure();
      const { low, high } = range;
      const from = place.x();
      const minTrip = settings.minTripAxes * unit;
      const maxTrip = settings.maxTripAxes * unit;
      let best = 0;
      let bestX = 0;
      for (let i = 0; i < settings.targetTries; i += 1) {
        let x = low + body.random() * (high - low);
        // Za daleko: cel w tę samą stronę, ale bliżej.
        if (Math.abs(x - from) > maxTrip) x = clamp(from + Math.sign(x - from) * maxTrip, low, high);
        const distance = Math.abs(x - from);
        if (distance >= minTrip) {
          walk.aim(x);
          return true;
        }
        if (distance > best) {
          best = distance;
          bestX = x;
        }
      }
      if (best < settings.tightTripAxes * unit) return false;
      walk.aim(bestX);
      return true;
    }

    function randomBetween(low, high) {
      return low + body.random() * (high - low);
    }

    function rest(duration) {
      state = REST;
      timer = duration;
      body.lookAhead();
    }

    function scout(weight) {
      // Scena za ciasna na wyprawę (np. rysunek na całą szerokość telefonu): stworek zostaje na miejscu i spróbuje znowu po
      // odpoczynku, a czasem podskoczy — inaczej tryb wyglądałby na wyłączony.
      if (!pickTarget()) {
        arrive(weight);
        return;
      }
      state = SCOUT;
      looks = Math.floor(body.random() * settings.scoutMaxLooks);
      timer = randomBetween(settings.scoutMinHoldS, settings.scoutMaxHoldS);
      lookAtTarget();
    }

    function tumble() {
      hop.stop();
      state = TUMBLE;
      timer = config.walk.driftMaxS;
      body.lookAhead();
    }

    /** Wysokość skoku przycięta do miejsca nad głową; 0 — za nisko, żeby skakać. */
    function roomFor(height) {
      const free = Math.min(height * unit, settings.headroomShare * place.limits.up);
      return free >= settings.minHopAxes * unit ? free : 0;
    }

    function startTrip(weight) {
      // W czasie przejścia między trybami tylko chód: prędkość rośnie z wagą, a skoku nie da się zacząć po trochu.
      const hops = body.random() < settings.hopShare && weight >= 1 && roomFor(settings.hopHeightAxes) > 0;
      state = hops ? HOP : WALK;
      walked = 0;
      walk.start();
      tripLimit = (settings.tripTimeFactor * Math.abs(walk.target() - place.x())) / walk.speed + settings.tripTimeExtraS;
    }

    /** Spojrzenie na cel: tam, gdzie będzie głowa (węzeł 0), gdy stworek do niego dojdzie. */
    function lookAtTarget() {
      body.lookAt(chain.positions[0] + walk.target() - place.x(), chain.positions[1]);
    }

    /** Koniec wyprawy (albo nie ma dokąd iść): odpoczynek, a czasem najpierw skok w miejscu. */
    function arrive(weight) {
      const height = body.random() < settings.leapShare && weight >= 1 ? roomFor(settings.leapHeightAxes) : 0;
      if (height === 0) {
        rest(randomBetween(settings.restMinS, settings.restMaxS));
        return;
      }
      state = LEAP;
      body.lookAhead();
      hop.start(0, height);
    }

    function march(dt, weight) {
      const distance = Math.abs(walk.approach());
      walked += dt;
      if (distance <= walk.arrive || walked > tripLimit) {
        arrive(weight);
        return;
      }
      walk.drive(dt, weight);
      lookAtTarget();
    }

    /** Podskoki: droga dzieli się na równe skoki, liczone od nowa po każdym lądowaniu. */
    function bounce(dt, weight) {
      walked += dt;
      if (!hop.active()) {
        const way = walk.approach();
        const height = roomFor(settings.hopHeightAxes);
        if (Math.abs(way) <= walk.arrive || walked > tripLimit || height === 0) {
          arrive(weight);
          return;
        }
        hop.start(way / Math.ceil(Math.abs(way) / (settings.hopAxes * unit)), height);
      }
      hop.step(dt);
      lookAtTarget();
    }

    const self = {
      sway: 1,
      breath: 1,
      girth: null,
      enter() {
        hop.stop();
        walk.start();
        rest(settings.firstRestS);
        self.sway = walk.level();
      },
      update(dt, weight) {
        if (!(dt > 0)) return;
        if (state !== TUMBLE && place.thrown()) tumble();
        timer -= dt;
        if (state === REST) {
          if (timer <= 0) scout(weight);
        } else if (state === SCOUT) {
          if (timer > 0) {
            lookAtTarget();
          } else if (looks > 0) {
            looks -= 1;
            // Nowe spojrzenie; w ciasnej scenie, gdy nie ma innego miejsca, zostaje poprzednie.
            pickTarget();
            timer = randomBetween(settings.scoutMinHoldS, settings.scoutMaxHoldS);
            lookAtTarget();
          } else if (place.standing()) {
            startTrip(weight);
          }
        } else if (state === TUMBLE) {
          if (!place.thrown() || timer <= 0) rest(randomBetween(settings.restMinS, settings.restMaxS));
        }
        if (state === WALK) march(dt, weight);
        else if (state === HOP) bounce(dt, weight);
        else if (state === LEAP && !hop.step(dt)) rest(randomBetween(settings.restMinS, settings.restMaxS));
        // Falowanie przycicha z prędkością stworka: w marszu rytm kroków czyta się wyraźniej.
        self.sway = walk.level();
      },
      exit() {
        hop.stop();
      },
    };

    return self;
  },
});

function clamp(value, low, high) {
  return value < low ? low : value > high ? high : value;
}
