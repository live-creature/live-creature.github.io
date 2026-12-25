// Sesja stworka (E7-00): reguły, według których host dzieli się stworkiem z gościem — co i kiedy wysłać (K-2 `creature`,
// `pose`, `control`), polecenia gościa ze sterami (D-21), pompa punktu palca gościa, wiadomości w dymku (K-2 `say`, D-47)
// oraz stery przy zerwaniu i powitaniu. Bez DOM i bez efektów ubocznych przy imporcie (§4.1): stworka i lustro tworzą
// fabryki, a zegar i widok podaje tryb Zabawy (modes/play-mode.js; w testach — atrapy). Silnika moduł nie importuje —
// dostaje jego uchwyty (K-3) — a z sieci zna tylko `state`, `subscribe`, `send` i `sendLatest` sesji hosta i połączenia
// gościa (network.js), więc testy podstawiają za nie atrapę.

import { APP_CONFIG } from '../config/app-config.js';
import { logger } from '../utils/logger.js';
import { cleanSpeech } from '../utils/speech.js';
import { createAttachment, trySend } from './attachment.js';

const { poseIntervalMs } = APP_CONFIG.network;

/**
 * Dymek idzie za głową (K-3 wersja 15), a stworek pod nim może się zmienić: kolejne OŻYW i odbudowane lustro to nowy obiekt.
 * Kto raz poprosił o głowę, dostaje ją także od następnego stworka.
 */
function createHeadRelay() {
  let source = null;
  let listener = null;
  let stop = () => {};
  const link = () => {
    stop();
    stop = (listener && source?.followHead(listener)) || (() => {});
  };
  return {
    /** @param {{ followHead: (listener: Function) => () => void } | null} next stworek albo lustro; null — nie ma żadnego */
    setSource(next) {
      source = next;
      link();
    },
    /** @param {Function} next słuchacz jak w followHead silnika; naraz jest jeden, bo dymek jest jeden */
    follow(next) {
      listener = next;
      link();
      return () => {
        if (listener !== next) return;
        listener = null;
        link();
      };
    },
  };
}

/**
 * Zegar strony, wstrzykiwany: w przeglądarce `setInterval` i `requestAnimationFrame` (podaje je tryb Zabawy),
 * w testach zegar ręczny. now — czas w ms tam, gdzie sesja go potrzebuje; bez niego liczy się czas strony.
 * @typedef {{
 *   every: (ms: number, callback: () => void) => () => void,
 *   nextFrame: (callback: (time: number) => void) => () => void,
 *   now?: () => number,
 * }} Clock
 *   every — callback co ms, zwraca zatrzymanie; nextFrame — callback raz, w następnej klatce, z jej czasem w ms
 *   (jak requestAnimationFrame), zwraca odwołanie
 */

/** Wysyła wiadomość (K-2 `say`); pusta nie idzie. @returns {boolean} czy poszła */
function sendSpeech(network, text) {
  if (cleanSpeech(text) === '') return false;
  return trySend(() => network.current?.send({ type: 'say', text }));
}

/**
 * Sesja stworka u hosta: stworek z OŻYW, jego stan i pozy dla lustra gościa (E6-06, D-02) oraz stery (E6-07,
 * D-21). Stworek jest jeden: kolejne OŻYW podmienia go w całości, a wybrany tryb przechodzi na nowego. Stery
 * domyślnie ma host; oddane gościowi trwają tyle, co jego połączenie — rozłączenie i każde powitanie (nowy gość,
 * odświeżenie, powrót po zerwaniu) oddają je hostowi, a gość po powitaniu sam zaczyna bez nich (K-2). Przy sterach
 * u gościa do stworka dochodzą tylko jego polecenia: panel i kursor hosta nie sterują — poza wielkością stworka,
 * którą ustawia tylko host (E8-05). OŻYW zostaje u hosta, a stery przechodzą na nowego stworka.
 * @param {{
 *   createCreature: (snapshot: object) => ReturnType<typeof import('../creature/creature.js').createCreature>,
 *   clock: Pick<Clock, 'every'>,
 *   showBehavior: (name: string) => void,
 *   showControl: (control: { available: boolean, granted: boolean }) => void,
 *   showScale: (scale: { value: number, min: number, max: number }) => void,
 *   showSpeech: (text: string) => void,
 * }} options
 *   createCreature — silnik w scenie hosta (K-3; rzuca, gdy nie przyjmie rysunku); clock — takt póz;
 *   showBehavior — tryb, w którym stworek naprawdę jest (wciśnięty przycisk panelu); showControl — stery:
 *   available — jest połączony gość, któremu można je oddać, granted — steruje gość; showScale — wielkość
 *   stworka z silnika (K-3 wersja 7): docelowa i zakres dla tego rysunku i sceny (suwak panelu); showSpeech — wiadomość
 *   do pokazania w dymku: własna, która poszła do gościa, albo od gościa ze sterami
 */
export function createHostCreatureSession({ createCreature, clock, showBehavior, showControl, showScale, showSpeech }) {
  let creature = null;
  const head = createHeadRelay();
  // Tryb stworka (E6-05): nowy stworek startuje w spoczynku (K-3), więc wybrany tryb przechodzi na każdego
  // kolejnego z OŻYW. Pamiętany jest tryb, w którym stworek naprawdę jest (zdarzenie silnika), a nie kliknięty —
  // po błędzie trybu panel pokazuje spoczynek i kolejne OŻYW startuje w spoczynku.
  let behavior = 'idle';
  // Wielkość stworka (E8-05): nowy stworek startuje w 100% (K-3), więc wybrana suwakiem przechodzi na każdego
  // kolejnego z OŻYW, jak tryb. Pamiętana jest wybrana, a nie przycięta przez silnik: granica zależy od rysunku
  // i sceny, więc stworek z innego rysunku albo w większej scenie dostaje tyle, ile host wybrał. Gość jej nie
  // dostaje osobno — lustro wpisuje kadr hosta z pozy, więc pokazuje tę samą wielkość.
  let scale = 1;
  // Stan dla gościa (K-2): numer rośnie z każdym OŻYW tej strony — po nowym numerze gość pokazuje stworka
  // zamiast kartki, a pozy innego stworka odrzuca.
  let creatureNumber = 0;
  let creatureDrawing = null; // migawka, z której powstał stworek — lustro gościa rysuje tę samą
  let creatureSkeleton = null;
  let sentPoseTime = null; // czas ostatniej wysłanej pozy: stojący stworek oddaje wciąż tę samą
  let guestSteers = false;
  let destroyed = false;

  const network = createAttachment((event) => onSessionEvent(event));
  const guestPresent = () => network.current?.state === 'connected';
  const showSteering = () => showControl({ available: guestPresent(), granted: guestSteers });
  const adoptBehavior = (name) => {
    behavior = name;
    showBehavior(name);
  };

  // Stan stworka dla gościa (K-2 `creature`): pełny niesie migawkę i szkielet, zmiana trybu — tylko tryb;
  // bez stworka — sam brak życia. Bez gościa sesja niczego nie wysyła.
  const sendCreature = (full) => {
    const message = creature
      ? {
          type: 'creature',
          alive: true,
          number: creatureNumber,
          behavior,
          ...(full ? { drawing: creatureDrawing, skeleton: creatureSkeleton } : {}),
        }
      : { type: 'creature', alive: false };
    trySend(() => network.current?.send(message));
  };

  // Poza dla lustra gościa (K-2 `pose`) co poseIntervalMs: tylko przy gościu i tylko nowa — zatrzymany
  // stworek oddaje wciąż tę samą. Przy zatkanym łączu poza przepada
  // (sendLatest), a następny takt wysyła świeższą.
  const sendPose = () => {
    if (!creature || !guestPresent()) return;
    const pose = creature.pose();
    if (pose.time === sentPoseTime) return;
    if (trySend(() => network.current.sendLatest({ type: 'pose', number: creatureNumber, ...pose }))) {
      sentPoseTime = pose.time;
    }
  };

  // Każda zmiana sterów kasuje punkt (wejście 'point'): nowy sternik podaje swój z następnym ruchem, a punkt
  // poprzedniego nie zostaje celem podążania — także punkt gościa, który się rozłączył. Zwraca, czy stery
  // się zmieniły.
  const changeSteering = (granted) => {
    if (granted === guestSteers) return false;
    guestSteers = granted;
    creature?.input('point', null);
    return true;
  };

  // Polecenia gościa ze sterami (K-2): tryb, szturchnięcie i punkt w jednostkach rysunku — to samo, co panel
  // i pole stworka hosta. Szturchnięcie niesie zasięg trafienia w skali ekranu gościa i chwilę pozy, którą
  // gość widział (K-3 wersja 6). Polecenia bez sterów, także spóźnione po ich odebraniu, przepadają.
  const obeyGuest = (message) => {
    if (!guestSteers || !creature) return;
    if (message.type === 'behavior-request') {
      creature.setBehavior(message.name);
    } else if (message.type === 'poke') {
      creature.poke(message.x, message.y, message.mode, { reach: message.reach, seenAt: message.seenAt });
    } else if (message.type === 'point') {
      creature.input('point', message.x === undefined ? null : { x: message.x, y: message.y });
    } else if (message.type === 'say') {
      showSpeech(message.text);
    }
  };

  function onSessionEvent(event) {
    if (event.type === 'welcome') {
      // Przyjęty gość zaczyna od zera (nowy, po odświeżeniu, po zerwaniu): bez sterów, z pełnym stanem
      // stworka, a z najbliższym taktem poza — także taka, którą wysłano już poprzedniemu połączeniu.
      changeSteering(false);
      showSteering();
      sentPoseTime = null;
      sendCreature(true);
    } else if (event.type === 'message') {
      obeyGuest(event.message);
    } else if (event.type === 'state') {
      if (event.state !== 'connected') changeSteering(false); // gość odszedł — stery wracają do hosta
      showSteering();
    }
  }

  // Inna sieć (podpięcie albo odpięcie) bez połączonego gościa oddaje stery hostowi, jak jego odejście;
  // przełącznik zmienia się tylko wtedy, gdy stery naprawdę wróciły.
  const followNetwork = () => {
    if (!guestPresent() && changeSteering(false)) showSteering();
  };

  const stopPoses = clock.every(poseIntervalMs, sendPose);

  return {
    /**
     * Podpina sesję hosta (network.js) w miejsce poprzedniej — ponowna próba po błędzie pokoju to nowa sesja.
     * @param {import('./attachment.js').NetworkSession} next
     * @returns {() => void} odpięcie: koniec słuchania tej sesji i wysyłania przez nią
     */
    attach(next) {
      if (destroyed) return () => {};
      const detach = network.attach(next);
      followNetwork();
      return () => {
        if (detach()) followNetwork();
      };
    },

    /**
     * OŻYW (K-3): stworek z migawki rysunku — gość może rysować dalej, a kolejne OŻYW podmienia stworka
     * w całości (nowy, potem zniszczenie starego), więc szybkie klikanie jest bezpieczne. Nowy powstaje
     * pierwszy: gdy silnik odrzuci rysunek, zostaje dotychczasowy stworek zamiast pustej sceny, a błąd trafia
     * do dziennika (§4.1).
     * @param {object} snapshot migawka K-1 z co najmniej jedną kreską; silnik przejmuje ją na własność
     * @returns {boolean} czy powstał nowy stworek
     */
    animate(snapshot) {
      if (destroyed) return false;
      let next;
      try {
        next = createCreature(snapshot);
      } catch (error) {
        logger.error('creature', error);
        return false;
      }
      creature?.destroy(); // razem ze słuchaczami — stary stworek nie zmieni już panelu
      creature = next;
      head.setSource(creature);
      creatureNumber += 1;
      creatureDrawing = snapshot;
      creatureSkeleton = creature.skeleton();
      // Poza sprzed pierwszej klatki nie wychodzi: do pierwszego rysowania sceny kadr to jeszcze kartka (K-3), a lustro
      // pokazałoby w nim stworka do następnej pozy (ok. 0,2 s) — w złej wielkości przy wielkości innej niż 100% albo
      // w scenie o innych proporcjach niż kartka (audyt E8). Pierwsza klatka i pierwsze rysowanie sceny idą w tym
      // samym kroku odświeżania strony, więc następna poza ma już kadr sceny.
      sentPoseTime = creature.pose().time;
      // Tryb i wielkość przechodzą na nowego stworka, zanim zapisze się słuchacz: gość dostaje tryb w pełnym
      // stanie niżej, a nie osobną zmianą trybu przed stanem stworka, którego jeszcze nie zna.
      creature.setBehavior(behavior);
      creature.setScale(scale);
      creature.subscribe((event) => {
        if (event.type === 'behavior') {
          adoptBehavior(event.name);
          sendCreature(false);
        } else if (event.type === 'scale') {
          // Granica wielkości dla sceny (pierwsze rysowanie, zmiana rozmiaru) albo nowa wielkość z suwaka.
          showScale({ value: event.value, min: event.min, max: event.max });
        }
      });
      // Tryb, który na tym rysunku nie wszedł, nie daje zdarzenia — panel bierze stan z odczytu; wielkość też,
      // bo do pierwszego rysowania sceny silnik nie zna jej granicy (zdarzenie przyjdzie wtedy).
      adoptBehavior(creature.behavior());
      const shown = creature.scale();
      showScale({ value: shown.value, min: shown.min, max: shown.max });
      creature.start();
      sendCreature(true);
      return true;
    },

    /**
     * Przycisk zachowania (D-06): prośba do silnika — wciśnięty przycisk przełącza dopiero zdarzenie zmiany
     * (K-3), więc tryb, który nie wszedł, nie zostaje wciśnięty. Przy sterach u gościa — nic.
     * @param {string} name
     */
    requestBehavior(name) {
      if (!guestSteers) creature?.setBehavior(name);
    },

    /**
     * Suwak wielkości (E8-05): wielkość względem rysunku (1 — 100%) dla stworka i kolejnych z OŻYW — także przy
     * sterach u gościa, bo wielkość ustawia tylko host. Silnik przycina ją do granicy dla rysunku i sceny, a suwak
     * pokazuje wynik ze zdarzenia (showScale). Bez stworka — nic, jak przycisk trybu; wartość, której silnik nie
     * przyjął (wpis w dzienniku), nie zostaje zapamiętana.
     * @param {number} value
     */
    setScale(value) {
      if (creature?.setScale(value)) scale = value;
    },

    /**
     * Stuknięcie w pole stworka (E6-00, K-3): punkt ekranu w jednostkach rysunku i szturchnięcie w trybie
     * wybranym w widoku (D-20); stuknięcie obok stworka nie trafia w jego sylwetkę i niczego nie robi — tak samo
     * jak każde stuknięcie hosta przy sterach u gościa.
     * @param {number} clientX
     * @param {number} clientY
     * @param {'spring' | 'push'} mode
     */
    poke(clientX, clientY, mode) {
      if (guestSteers) return;
      const point = creature?.clientToDrawing(clientX, clientY);
      if (point) creature.poke(point.x, point.y, mode);
    },

    /**
     * Kursor i palec nad polem stworka (E6-05, D-06): punkt w jednostkach rysunku to wejście 'point' (K-3)
     * w każdym trybie — podążanie (E6-03) ma go od razu po wybraniu, pozostałe tryby go nie czytają. Punkt,
     * którego scena nie przeliczy (null), kasuje wejście; nowy stworek z OŻYW startuje bez wejść i dostaje
     * punkt z następnym ruchem nad polem. Przy sterach u gościa kursor hosta niczego nie wskazuje ani nie
     * kasuje — punkt należy do gościa.
     * @param {number} clientX
     * @param {number} clientY
     */
    point(clientX, clientY) {
      if (creature && !guestSteers) creature.input('point', creature.clientToDrawing(clientX, clientY));
    },

    /** Wskaźnik zszedł z pola stworka: wejście 'point' znika (przy sterach u gościa — nic). */
    pointGone() {
      if (!guestSteers) creature?.input('point', null);
    },

    /**
     * Przełącznik sterów (E6-07, D-21): oddać można tylko połączonemu gościowi; gość dowiaduje się o zmianie
     * z wiadomości `control` (K-2), a przełącznik pokazuje stan dopiero z showControl.
     * @param {boolean} granted true — oddaj gościowi, false — odbierz
     */
    grantControl(granted) {
      if (destroyed || (granted && !guestPresent())) return;
      if (changeSteering(granted)) trySend(() => network.current?.send({ type: 'control', granted }));
      showSteering();
    },

    /**
     * Wiadomość hosta w dymku (D-47): tylko przy żywym stworku, sterach u hosta i gościu, który ją dostanie. Własny dymek
     * pokazuje się dopiero, gdy wiadomość poszła.
     * @param {string} text
     * @returns {boolean} czy poszła
     */
    say(text) {
      if (guestSteers || !creature || !sendSpeech(network, text)) return false;
      showSpeech(text);
      return true;
    },

    /** Położenie głowy stworka w scenie co klatkę (K-3 wersja 15) — także następnego z OŻYW; w wyniku wypisanie się. */
    followHead: head.follow,

    /** Koniec ekranu hosta: takt póz, stworek (jego pętla animacji, §4.4) i podpięta sesja. Potem metody są puste. */
    destroy() {
      if (destroyed) return;
      destroyed = true;
      stopPoses();
      network.release();
      head.setSource(null);
      creature?.destroy();
      creature = null;
    },
  };
}

/**
 * Sesja stworka u gościa: lustro stworka hosta w miejscu kartki (E6-06, D-02) i stery od hosta (E6-07, D-21).
 * Lustro powstaje z pełnego stanu `creature` (migawka i szkielet hosta), a pozy dostaje z wiadomości `pose`
 * (K-2). Jego pętla działa tylko, gdy lustro widać i jest połączenie — po zerwaniu zamiera na ostatniej klatce,
 * a po powitaniu host przysyła stan od nowa. Stery żyją tyle, co połączenie: każde zerwanie kończy je od razu,
 * a nowe połączenie zaczyna bez nich (host po powitaniu też steruje sam) — bez wiadomości, która mogłaby nie
 * dojść. Bez sterów polecenia gościa nigdzie nie idą.
 * @param {{
 *   createMirror: (drawing: object, skeleton: object) => ReturnType<typeof import('../creature/creature.js').createCreatureMirror>,
 *   clock: Pick<Clock, 'nextFrame'>,
 *   showCreature: () => void,
 *   showSheet: () => void,
 *   showBehavior: (name: string) => void,
 *   showControl: (granted: boolean) => void,
 *   announceCreature: () => void,
 *   showSpeech: (text: string) => void,
 * }} options
 *   createMirror — lustro na migawce i szkielecie hosta (K-3; rzuca, gdy szkielet nie pasuje do migawki);
 *   clock — klatki pompy punktu; showCreature — lustro zamiast kartki (widok może je odłożyć do końca kreski);
 *   showSheet — kartka; showBehavior — tryb stworka hosta; showControl — stery od hosta; announceCreature —
 *   OŻYW hosta, które gość przeżywa na żywo (dźwięk ożywienia, E8-02); showSpeech — wiadomość do pokazania w dymku: od
 *   hosta albo własna, która do niego poszła. Widok zgłasza pokazanie i schowanie lustra przez setMirrorShown — także
 *   w środku showCreature i showSheet.
 */
export function createGuestCreatureSession({
  createMirror,
  clock,
  showCreature,
  showSheet,
  showBehavior,
  showControl,
  announceCreature,
  showSpeech,
}) {
  let mirror = null;
  const head = createHeadRelay();
  let mirrorNumber = 0; // numer stworka w lustrze (K-2); 0 — lustra nie ma
  let mirrorShown = false;
  let connected = false;
  // Stan stworka z powitania tego połączenia już przyszedł (host wysyła go zaraz po welcome, K-2). Dopiero
  // późniejszy nowy numer to OŻYW na żywo — tamten tylko odtwarza, co host już ma.
  let welcomeStateSeen = false;
  let steering = false;
  let destroyed = false;

  const network = createAttachment((event) => onConnectionEvent(event));

  const runMirror = () => {
    if (mirrorShown && connected) mirror?.start();
    else mirror?.stop();
  };
  const dropMirror = () => {
    head.setSource(null);
    mirror?.destroy();
    mirror = null;
    mirrorNumber = 0;
  };

  // Palec gościa ze sterami (K-2 `point`, jednostki rysunku z lustra): najwyżej jeden punkt co poseIntervalMs,
  // tyle, ile póz lustra — chód stworka gęstszego nie potrzebuje, a rzadsze wiadomości oszczędzają
  // łącze. Wysyłkę sprawdza pętla klatek, a punkt przelicza lustro w chwili wysyłki, przez kadr, który gość
  // właśnie widzi. Punkt idzie przez sendLatest — przy zatkanym łączu czeka, a nowszy go zastępuje. Zniknięcie
  // palca idzie zwykłym send, bo nie może przepaść — stworek szedłby za palcem, którego już nie ma. Host kasuje
  // punkt gościa sam, gdy odbiera stery albo gość się rozłącza.
  let pointX = 0;
  let pointY = 0;
  let pointWaiting = false; // jest punkt do wysłania
  let cancelFrame = null; // odwołanie czekającej klatki pompy
  let pointSentAt = -Infinity; // czas klatki ostatniej wysyłki
  let pointHeld = false; // host ma od gościa punkt, którego jeszcze nie skasował
  const sendPoint = (frameTime) => {
    cancelFrame = null;
    if (!pointWaiting) return;
    if (frameTime - pointSentAt < poseIntervalMs) {
      cancelFrame = clock.nextFrame(sendPoint);
      return;
    }
    const point = mirror?.clientToDrawing(pointX, pointY);
    if (!point) {
      pointWaiting = false;
      return;
    }
    if (trySend(() => network.current?.sendLatest({ type: 'point', x: point.x, y: point.y }))) {
      pointWaiting = false;
      pointHeld = true;
      pointSentAt = frameTime;
    } else if (connected) {
      cancelFrame = clock.nextFrame(sendPoint);
    } else {
      pointWaiting = false;
    }
  };
  const cancelPoint = () => {
    cancelFrame?.();
    cancelFrame = null;
    pointWaiting = false;
  };
  // Koniec wskazywania. Punkt, który jeszcze czeka (stuknięcie, odstęp między punktami, zatkane łącze), idzie
  // najpierw zwykłym send: podążanie czyta stuknięcie jako „chodź tu” i dochodzi do ostatniego punktu — jak po
  // stuknięciu hosta, dla którego punkt ustawia już samo wciśnięcie.
  const dropPoint = () => {
    if (pointWaiting && steering) {
      const point = mirror?.clientToDrawing(pointX, pointY);
      if (point && trySend(() => network.current?.send({ type: 'point', x: point.x, y: point.y }))) pointHeld = true;
    }
    cancelPoint();
    if (pointHeld && steering) trySend(() => network.current?.send({ type: 'point' }));
    pointHeld = false;
  };
  const setSteering = (granted) => {
    if (granted === steering) return;
    steering = granted;
    // Odebrane stery kasują punkt po stronie hosta; tu przepada tylko to, co czekało na wysyłkę.
    cancelPoint();
    pointHeld = false;
    showControl(granted);
    // Oddane stery gość ma zobaczyć (E6-07): przy kartce po „Rysuj dalej” wraca do lustra stworka — jak po
    // OŻYW, dopiero po skończonej kresce. Inaczej nikt by nie sterował: host oddał stery, a gość ich nie widzi.
    if (granted && mirror) showCreature();
  };

  // Stan stworka hosta (K-2 `creature`). Pełny buduje nowe lustro (najpierw nowe, potem zniszczenie starego,
  // jak OŻYW u hosta): nowy numer — kolejne OŻYW — pokazuje stworka zamiast kartki, a ten sam (ponowne
  // powitanie) tylko odbudowuje lustro i zostawia gościa przy tym, co oglądał. Bez stworka u hosta — kartka.
  // Dźwięk ożywienia gra przy nowym numerze w trakcie połączenia, nie przy stanie z powitania — także wtedy, gdy
  // host ożywił nowego stworka w czasie zerwania: spóźniony o całe zerwanie dźwięk nie zgadzałby się z niczym.
  // Gra od razu, choć widok może odłożyć lustro do końca kreski — oznajmia OŻYW, które u hosta już się stało.
  const showHostCreature = (message) => {
    const fromWelcome = !welcomeStateSeen;
    welcomeStateSeen = true;
    if (!message.alive) {
      dropMirror();
      showSheet();
      return;
    }
    if (message.drawing) {
      let next;
      try {
        next = createMirror(message.drawing, message.skeleton);
      } catch (error) {
        // Szkielet, który nie pasuje do migawki, to błąd programu po stronie hosta: zostaje kartka.
        logger.error('creature', error);
        dropMirror();
        showSheet();
        return;
      }
      const isNew = message.number !== mirrorNumber;
      mirror?.destroy();
      mirror = next;
      head.setSource(mirror);
      mirrorNumber = message.number;
      if (isNew) showCreature();
      runMirror();
      if (isNew && !fromWelcome) announceCreature();
    }
    if (message.number === mirrorNumber && message.behavior) showBehavior(message.behavior);
  };

  // Wiadomości hosta poza rysunkiem: stan stworka i pozy dla lustra — poza innego stworka przepada — stery i dymki.
  const onHostMessage = (message) => {
    if (message.type === 'creature') showHostCreature(message);
    else if (message.type === 'pose' && message.number === mirrorNumber) mirror?.push(message);
    else if (message.type === 'control') setSteering(message.granted);
    else if (message.type === 'say' && mirror) showSpeech(message.text);
  };

  // Stan połączenia — z jego zdarzeń, a także przy podpięciu i odpięciu sieci (bez sieci: brak połączenia).
  const followState = (state) => {
    connected = state === 'connected';
    if (!connected) {
      setSteering(false); // zerwanie kończy stery, a następne powitanie zaczyna bez nich
      welcomeStateSeen = false; // następne połączenie zacznie od stanu z powitania (network.js: welcome → connected)
    }
    runMirror();
  };

  function onConnectionEvent(event) {
    if (event.type === 'state') followState(event.state);
    else if (event.type === 'message') onHostMessage(event.message);
  }

  return {
    /**
     * Podpina połączenie gościa (network.js) w miejsce poprzedniego.
     * @param {import('./attachment.js').NetworkSession} next
     * @returns {() => void} odpięcie: koniec słuchania tego połączenia i wysyłania przez nie
     */
    attach(next) {
      if (destroyed) return () => {};
      const detach = network.attach(next);
      followState(next.state);
      return () => {
        if (detach()) followState(null);
      };
    },

    /**
     * Widok pokazał albo schował lustro (także „Rysuj dalej”): pętla lustra działa tylko, gdy je widać,
     * a schowane lustro kończy wskazywanie palcem — palec nic już nie wskazuje.
     * @param {boolean} shown
     */
    setMirrorShown(shown) {
      if (destroyed) return;
      mirrorShown = shown;
      runMirror();
      if (!shown) dropPoint();
    },

    /**
     * Przycisk zachowania w sterach (K-2 `behavior-request`): prośba do hosta — wciśnięty przycisk przełącza
     * dopiero stan stworka od hosta.
     * @param {string} name
     */
    requestBehavior(name) {
      if (destroyed || !steering) return;
      trySend(() => network.current?.send({ type: 'behavior-request', name }));
    },

    /**
     * Stuknięcie w lustro (K-2 `poke`): punkt, zasięg i chwila pozy z lustra (pokeTarget, K-3 wersja 6) —
     * trafienie liczy host.
     * @param {number} clientX
     * @param {number} clientY
     * @param {'spring' | 'push'} mode
     */
    poke(clientX, clientY, mode) {
      if (destroyed || !steering) return;
      const target = mirror?.pokeTarget(clientX, clientY);
      if (target) {
        const { x, y, reach, seenAt } = target;
        trySend(() => network.current?.send({ type: 'poke', x, y, mode, reach, seenAt }));
      }
    },

    /**
     * Palec lub kursor nad lustrem: punkt dla podążania — wyśle go pompa punktu w najbliższej klatce, w której
     * minął odstęp.
     * @param {number} clientX
     * @param {number} clientY
     */
    point(clientX, clientY) {
      if (destroyed || !steering) return;
      pointX = clientX;
      pointY = clientY;
      pointWaiting = true;
      if (cancelFrame === null) cancelFrame = clock.nextFrame(sendPoint);
    },

    /** Wskazanego punktu już nie ma (palec lub kursor zszedł z lustra). */
    pointGone() {
      if (!destroyed) dropPoint();
    },

    /**
     * Wiadomość gościa ze sterami w dymku (D-47); własny dymek pokazuje się dopiero, gdy poszła do hosta.
     * @param {string} text
     * @returns {boolean} czy poszła
     */
    say(text) {
      if (destroyed || !steering || !mirror || !sendSpeech(network, text)) return false;
      showSpeech(text);
      return true;
    },

    /** Położenie głowy w lustrze co klatkę (K-3 wersja 15) — także w następnym lustrze; w wyniku wypisanie się. */
    followHead: head.follow,

    /** Koniec ekranu gościa: połączenie, czekająca klatka i lustro (jego pętla, §4.4). Potem metody są puste. */
    destroy() {
      if (destroyed) return;
      destroyed = true;
      network.release();
      cancelPoint();
      dropMirror();
    },
  };
}
