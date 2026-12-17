// Podążanie (K-4, E6-03; od E12-05 po podłodze): stworek idzie za punktem wskazanym kursorem albo palcem — wejście
// 'point' (K-3 input: { x, y } w jednostkach rysunku). Idzie wspólnym chodem stworka (animation/walk.js) i staje, gdy
// punkt jest w poziomie reachAxes od środka jego osi: kursor zostaje przy brzegu ciała, nie w środku stworka. Rusza
// znowu, gdy punkt odejdzie dalej o startAxes, więc drobne ruchy ręki nie każą mu dreptać w miejscu. Wysokość punktu nie
// każe iść — stworek nie lata — ale oczy patrzą na punkt, dopóki jest wejście (lookAt, E5-07).
// Gdy wejście znika (kursor zszedł ze sceny, palec się podniósł), stworek dochodzi do ostatniego punktu i stoi ze
// wzrokiem wolnym — stuknięcie znaczy „chodź tu”. Do punktu za ścianą idzie, ile może, i stamtąd patrzy. Gdy punkt
// podejdzie w czasie marszu, stworek staje od razu.
// Odruchy wygrywają (K-4): rzucony szturchnięciem stworek czeka, aż wyląduje i stanie; potem znowu za punktem.
// Bez alokacji w kroku (§4.4), bez DOM (D-16); parametry w grupie follower, chód w grupie walk (§4.5).

import { createWalk } from '../walk.js';

// Stany podążania.
const STAND = 0; // stoi
const WALK = 1; // idzie do punktu — bieżącego albo ostatniego wskazanego
const TUMBLE = 2; // rzucony szturchnięciem: czekanie, aż stanie

/** @type {import('../behavior-manager.js').Behavior} */
export const FOLLOWER = Object.freeze({
  name: 'follower',
  create(body, config) {
    const { axis, place } = body;
    const settings = config.follower;
    const unit = axis.length;
    const walk = createWalk(body, config, settings.speedAxes);
    const reach = settings.reachAxes * unit;
    const restart = (settings.reachAxes + settings.startAxes) * unit;
    // Środek osi z rysunku: ten punkt stworka idzie do wskazanego miejsca (przesunięty razem z nim).
    const middle = (axis.headX + axis.tailX) / 2;

    let state = STAND;
    let timer = 0; // czas czekania na zatrzymanie (s)
    let pointX = 0; // bieżący albo ostatni wskazany punkt (jednostki rysunku)
    let pointY = 0;
    let watching = false; // wzrok na punkcie (lookAt), a nie wolny

    /** Droga w poziomie od środka osi stworka do punktu, ze znakiem strony. */
    const gap = () => pointX - middle - place.x();

    /** Cel: środek osi staje reach przed punktem. False, gdy punkt jest bliżej — celu wtedy nie ma. */
    function aim() {
      const distance = gap();
      if (Math.abs(distance) <= reach) return false;
      walk.aim(place.x() + distance - Math.sign(distance) * reach);
      return true;
    }

    function tumble() {
      state = TUMBLE;
      timer = config.walk.driftMaxS;
      body.lookAhead();
      watching = false;
    }

    const self = {
      sway: 1,
      breath: 1,
      girth: null,
      enter() {
        walk.start();
        watching = false;
        state = STAND;
        self.sway = walk.level();
      },
      update(dt, weight) {
        if (!(dt > 0)) return;
        if (state !== TUMBLE && place.thrown()) tumble();
        const point = body.input('point');
        const live = point !== null && Number.isFinite(point.x) && Number.isFinite(point.y);
        if (live) {
          pointX = point.x;
          pointY = point.y;
        }
        if (state === TUMBLE) {
          timer -= dt;
          if (!place.thrown() || timer <= 0) state = STAND;
        }
        // Rusza, gdy punkt odszedł dalej niż reach + start i jest dokąd iść (punkt za ścianą, przy której stworek już
        // stoi, nie każe mu ruszać co krok).
        if (state === STAND && live && Math.abs(gap()) > restart && place.standing()) {
          aim();
          if (Math.abs(walk.approach()) > walk.arrive) {
            state = WALK;
            walk.start();
          }
        }
        if (state === WALK) {
          // Cel w każdym kroku z bieżącego punktu albo — bez wejścia — z ostatniego wskazanego. Bez prośby o marsz
          // stworek hamuje sam, z przyspieszeniem marszu (stride.js).
          if (aim() && Math.abs(walk.approach()) > walk.arrive) walk.drive(dt, weight);
          else if (place.still()) state = STAND;
        }
        if (state !== TUMBLE) {
          if (live || state === WALK) {
            body.lookAt(pointX, pointY);
            watching = true;
          } else if (watching) {
            body.lookAhead();
            watching = false;
          }
        }
        // Falowanie przycicha z prędkością stworka: w marszu rytm kroków czyta się wyraźniej.
        self.sway = walk.level();
      },
      exit() {},
    };

    return self;
  },
});
