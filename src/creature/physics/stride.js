// Miejsce stworka na podłodze (E12-05, K-4): jak tryb prowadzi ciało z grawitacją. Dawniej tryby przesuwały ruchomą
// kotwicę — pozę przybitą do sceny, która sunęła w obu kierunkach. Teraz tryb mówi tylko, w którą stronę i jak szybko
// iść (walk) i jak się przechylić (lean), a ciało robi to nogami: stopy rozpędza tarcie (ground.js), przechył trzyma
// równowaga (balance.js), a skok (jump, E12-06) to wybicie całego ciała. Prośba działa jeden krok — tryb, który przestaje prosić, zostawia stworka stojącego prosto.
// Odruchy wygrywają (K-4): rzucony szturchnięciem stworek (thrown) nie idzie, dopóki nie wyląduje i nie stanie.
// Stojący stworek trzyma miejsce, w którym stanął: falowanie i oddech przesuwałyby go po trochu na nogach.
// Logika bez DOM (D-16) i bez alokacji w kroku (§4.4); parametry w grupie stride.

/**
 * @param {ReturnType<typeof import('../body.js').createBody>} body ciało stworka w pozie z rysunku
 * @param {{ minX: number, maxX: number, minY: number, maxY: number }} frame ramka tuszu w pozie z rysunku
 * @param {{ accel: number, maxSpeed: number, stopSpeed: number, margin: number, holdRate: number, settleS: number,
 *   strayed: number, lost: number, gravity: number }} options accel — największe przyspieszenie marszu; maxSpeed — limit prędkości marszu; stopSpeed — poniżej tej prędkości stworek
 *   stoi; margin — zapas tuszu od ściany (jednostki rysunku); holdRate — jak szybko stojący wraca na swoje miejsce (1/s);
 *   settleS — przez ile sekund po zatrzymaniu ustala, gdzie stoi;
 *   strayed — odejście od miejsca, powyżej którego wraca szybciej, lost — powyżej którego
 *   zostaje w nowym miejscu (jednostki rysunku);
 *   gravity — grawitacja ciała (jednostki rysunku/s²), z której wynika prędkość wybicia
 * @returns {{
 *   place: {
 *     x: () => number,
 *     speed: () => number,
 *     walk: (speed: number) => boolean,
 *     lean: (angle: number, turning?: number) => boolean,
 *     jump: (distance: number, height: number) => boolean,
 *     standing: () => boolean,
 *     still: () => boolean,
 *     thrown: () => boolean,
 *     limits: { readonly low: number, readonly high: number, readonly up: number },
 *   },
 *   step: (dt: number) => void,
 *   toss: () => void,
 *   setRoom: (minX: number, maxX: number, height: number) => void,
 *   setFrame: (minX: number, maxX: number, height: number) => void,
 * }} place — zamrożone, dla trybów: x — przesunięcie środka masy w poziomie względem rysunku; speed — jego prędkość;
 *   walk — prędkość marszu na ten krok (w prawo dodatnia), lean — przechył w radianach i prędkość jego zmiany, oba:
 *   false dla wartości nieskończonych; jump — skok o drogę w poziomie (ze znakiem strony) i wysokość w jednostkach rysunku,
 *   false, gdy stworek nie stoi albo został rzucony; standing — stoi na podłodze; still — stoi i się nie przesuwa; thrown — rzucony
 *   i jeszcze nie stanął; limits — zakres x, w którym tusz nie dotyka ścian, i up: ile miejsca jest nad głową stojącego; step — przed każdym krokiem ciała; toss —
 *   stworek właśnie został rzucony; setRoom, setFrame — ściany i wysokość sceny oraz ramka tuszu i jej wysokość
 *   (np. grubszego ciała)
 */
export function createStride(body, frame, { accel, maxSpeed, stopSpeed, margin, holdRate, settleS, strayed, lost, gravity }) {
  const homeX = body.centerX();
  let pace = 0; // prędkość marszu w tym kroku
  let wantedPace = 0;
  let leanAngle = 0;
  let leanTurning = 0;
  let tossed = false;
  let fresh = false; // rzucony albo wybity przed chwilą: ciało jeszcze nie zrobiło ani kroku, więc z drogi wynika, że stoi
  let lastX = homeX;
  let speed = 0; // prawdziwa prędkość środka masy: droga ostatniego kroku
  let standX = NaN; // gdzie stworek stanął; NaN — nie stoi
  let standS = 0; // od ilu sekund stoi
  let wallLow = -Infinity;
  let wallHigh = Infinity;
  let frameLow = frame.minX;
  let frameHigh = frame.maxX;
  let roomHeight = Infinity;
  let frameHeight = frame.maxY - frame.minY;

  const still = () => body.grounded() && pace === 0 && Math.abs(speed) < stopSpeed;

  const place = Object.freeze({
    x: () => body.centerX() - homeX,
    speed: () => speed,
    walk(value) {
      if (!Number.isFinite(value)) return false;
      wantedPace = Math.min(maxSpeed, Math.max(-maxSpeed, value));
      return true;
    },
    lean(angle, turning = 0) {
      if (!Number.isFinite(angle) || !Number.isFinite(turning)) return false;
      leanAngle = angle;
      leanTurning = turning;
      return true;
    },
    jump(distance, height) {
      if (!Number.isFinite(distance) || !(height > 0 && Number.isFinite(height)) || tossed || !body.grounded()) return false;
      // Rzut ukośny: tyle w górę, żeby wznieść się na wysokość, i tyle w bok, żeby w czasie lotu przebyć drogę.
      const up = Math.sqrt(2 * gravity * height);
      // Daleki skok o znikomej wysokości dałby dowolną prędkość w bok, więc ma ona limit marszu: wtedy ląduje bliżej.
      const aside = (distance * gravity) / (2 * up);
      body.launch(Math.min(maxSpeed, Math.max(-maxSpeed, aside)), -up);
      pace = 0;
      fresh = true; // bez tego zapamiętałby miejsce wybicia i po krótkim skoku wracał do niego o ćwierć drogi
      standX = NaN; // nowe miejsce znajdzie po lądowaniu
      return true;
    },
    standing: body.grounded,
    still,
    thrown: () => tossed,
    limits: Object.freeze({
      // Zakres zawsze obejmuje miejsce z rysunku: scena ciaśniejsza od stworka nie przesuwa go.
      get low() {
        return Math.min(0, wallLow + margin - frameLow);
      },
      get high() {
        return Math.max(0, wallHigh - margin - frameHigh);
      },
      get up() {
        return Math.max(0, roomHeight - frameHeight);
      },
    }),
  });

  return {
    place,
    step(dt) {
      const x = body.centerX();
      speed = (x - lastX) / dt;
      lastX = x;
      if (tossed && !fresh && still()) tossed = false;
      const launched = fresh;
      fresh = false;
      const goal = tossed || !body.grounded() ? 0 : wantedPace;
      const change = accel * dt;
      pace = Math.abs(goal - pace) <= change ? goal : pace + Math.sign(goal - pace) * change;
      if (!body.grounded()) pace = 0;
      // Stoi, gdy nie idzie i się zatrzymał. Przez settleS ustala swoje miejsce: wygładzone położenie, w którym najwięcej
      // ważą ostatnie chwile. Punkt samego zatrzymania to często skraj wahnięcia po lądowaniu (pełzał do niego do 10%
      // osi), a na zupełny bezruch chudy stworek nie doczeka się nigdy, bo wciąż faluje.
      if (pace !== 0 || tossed || launched) {
        standX = NaN;
      } else if (!body.grounded()) {
        // Nie rzucony, a w powietrzu: stopy oderwało na chwilę samo ugięcie (stuknięcie sprężyste) — miejsce zostaje.
      } else if (Number.isNaN(standX)) {
        if (Math.abs(speed) < stopSpeed) {
          standX = x;
          standS = 0;
        }
      } else if (standS < settleS) {
        standS += dt;
        standX += ((x - standX) * 3 * dt) / settleS; // po settleS z pierwszego punktu zostaje e⁻³, czyli 5%
      }
      // Wraca na nie powoli, poniżej progu marszu, a gdy odszedł dalej niż przy falowaniu i tańcu — tym szybciej.
      // Przestawiony daleko (ściana, która się przysunęła, obca siła) nie wraca wcale: biegłby przez scenę bez powodu.
      if (Math.abs(standX - x) > lost) standX = NaN;
      const away = Number.isNaN(standX) ? 0 : standX - x;
      const fastest = stopSpeed + holdRate * Math.max(0, Math.abs(away) - strayed);
      body.walk(pace + Math.min(fastest, Math.max(-fastest, holdRate * away)));
      body.lean(leanAngle, leanTurning);
      wantedPace = 0;
      leanAngle = 0;
      leanTurning = 0;
    },
    toss() {
      tossed = true;
      fresh = true;
      pace = 0;
      standX = NaN;
    },
    setRoom(minX, maxX, height) {
      wallLow = minX;
      wallHigh = maxX;
      roomHeight = height;
    },
    setFrame(minX, maxX, height) {
      frameLow = minX;
      frameHigh = maxX;
      frameHeight = height;
    },
  };
}
