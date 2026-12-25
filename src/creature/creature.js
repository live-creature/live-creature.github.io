// Publiczne API silnika stworka (kontrakt K-3) — jedyne wejście do creature/: modułów silnika nie
// importuje się spoza niego. Silnik dostaje migawkę rysunku (K-1, z drawing.snapshot()) na własność —
// późniejsze rysowanie i ścieranie gościa zmienia tablice żywego modelu, ale nie migawkę — oraz kontener
// sceny. Nie zna sieci ani interfejsu (D-02, §3.3), więc działa tak samo u hosta i w piaskownicy
// dev/sandbox.html. Silnik: parser (opis postaci) → rig (kręgosłup z fizyką, D-13) → jedna pętla
// requestAnimationFrame na stworka (§4.4): update stałym krokiem, pose, jedno przerysowanie sceny.
// Renderer rysuje zdeformowane kreski z rig.strokes tą samą funkcją co kartka (K-1).
// Wersja 2 kontraktu (E6-00): przeliczenie punktów ekranu na jednostki rysunku i szturchnięcie
// w dwóch trybach (D-20): sprężystym i przesuwającym — w tym drugim stworek sunie po widocznej
// scenie, więc silnik przelicza jej granice na jednostki rysunku przy każdej zmianie rozmiaru.
// Zdarzenia wskaźnika obsługuje strona (piaskownica, widok hosta) — silnik dostaje tylko punkt.
// Zachowania (K-4, E6-01): menedżer trybów z rejestru woła wybrany tryb przed każdym krokiem fizyki
// i składa pokrętła ciała rig-a; setBehavior tylko wybiera tryb.
// Wersja 3 (E6-03): wejście trybów input(name, value) — kanały z nazwą, które czyta wybrany tryb:
// punkt wskazany kursorem lub palcem ('point', podążanie), później np. takt muzyki (E8-04). Nowy
// kanał to nowa nazwa, nie nowa metoda — skąd przychodzi wartość, silnik nie wie.
// Wersja 4 (E6-05): tryb do pokazania — odczyt behavior(), zdarzenie zmiany przez subscribe (także
// powrót do spoczynku po błędzie trybu) i lista nazw BEHAVIOR_NAMES. Panel hosta i stan u gościa
// (E6-06) pokazują tryb, w którym stworek naprawdę jest, a nie ten, który ktoś kliknął.
// Wersja 5 (E6-06, D-02): lustro u gościa. Stworek hosta oddaje szkielet (oś i oczy z analizy rysunku)
// i pozę z ostatniej klatki (węzły, grubość, powieki, wzrok, kadr — pose.js); createCreatureMirror
// rysuje je u gościa na tej samej migawce, bez fizyki i zachowań. Silnik dalej nie zna sieci: szkielet
// i pozy przenosi sesja stworka (network/creature-session.js).
// Wersja 6 (E6-07, D-21): stery gościa. Lustro przelicza stuknięcie na punkt rysunku z zasięgiem trafienia
// w skali ekranu gościa i chwilą pozy, którą gość widział (pokeTarget); poke przyjmuje oba, a punkt
// przesuwa o drogę ciała od tamtej chwili (body-trail.js) — lustro pokazuje stworka z opóźnieniem.
// Wersja 7 (E8-05): wielkość stworka — setScale, scale() i zdarzenie 'scale'. Zmienia ją kamera sceny
// (camera.js): prostokąt rysunku wpisywany w scenę zamiast kartki, a z niego podłoga i ściany, kadr dla
// lustra i przeliczanie punktów. Fizyka i pozy zostają w jednostkach rysunku, a lustro gościa wpisuje
// kadr hosta, więc pokazuje tę samą wielkość bez zmian w protokole. Przy 100% wszystko jak w wersji 6.
// Wersja 8 (E12-01, D-23): createBody — wspólne ciało z grawitacją i podłożem, bez DOM i bez własnej pętli. Krokuje
// je właściciel: scena walki liczy obu zawodników w jednej pętli, a od E12-05 porusza nim także stworek Zabawy.
// Wersja 9 (E12-05, D-32): scena z podłogą. Stworek zaczyna w miejscu z rysunku i spada na pas podłoża na dole sceny;
// podłoga ma to samo miejsce ekranu przy każdej wielkości i jest ta sama w lustrze gościa, które wylicza ją z kadru.
// Górę pasa silnik pisze kontenerowi w zmiennej CSS --ground-top (render/scene-ground.js), a rysuje go styl strony.
// Wersja 10 (E14-02): fazy kroku ciała — prepare, begin, settle, finish — dla właściciela, który prowadzi kilka ciał
// naraz (świat walki): zderzenie zawodników wchodzi między przebiegi poprawek. step() i ruch stworka bez zmian.
// Wersja 11 (E15-06, D-34): oczy tylko tam, gdzie zaznaczył je gracz (drawing/eye-marks.js) — własne albo gotowe,
// które w szkielecie mają strokeIndex −1. Znak gotowego oka nie jest tuszem, a stworek bez znaków nie ma oczu.
// Wersja 15 (E20-09, D-47): followHead — głowa na scenie w każdej klatce, u stworka i w lustrze (head.js). Idzie za nią
// dymek z wiadomością, który rysuje strona: silnik nie zna tekstu, a dymek nie potrzebuje własnej pętli (§4.4).

import { createCanvas, sheetScale } from '../drawing/canvas.js';
import { isInk } from '../drawing/ink.js';
import { logger } from '../utils/logger.js';
import { createBodyTrail } from './body-trail.js';
import { cameraHold, inkHeight, maxCameraScale, placeCamera, sceneGround, visibleScene } from './camera.js';
import { CREATURE_CONFIG } from './creature-config.js';
import { parseDrawing, skeletonOf } from './creature-parser.js';
import { createHeadFollow } from './head.js';
import { capturePose } from './pose.js';
import { createRig } from './rig.js';
import { createBehaviorManager } from './animation/behavior-manager.js';
import { BEHAVIORS } from './animation/behaviors/registry.js';
import { createEyes } from './animation/blinking.js';
import { createCreatureRenderer } from './render/creature-renderer.js';
import { createSceneGround } from './render/scene-ground.js';
import { frameToScene, sceneToFrame } from './mirror.js';

// Domyślny rytm: klatki ekranu. Strona hosta daje własny zegar (modes/page-clock.js), który nie staje, gdy jej okna nie
// widać — inaczej gość patrzyłby na zamarłe lustro (E12-06).
const SCREEN_CLOCK = Object.freeze({
  nextFrame(callback) {
    const id = requestAnimationFrame(callback);
    return () => cancelAnimationFrame(id);
  },
});

// Tryby szturchnięcia (D-20, D-32): sprężysty — stworek ugina się i kołysze w miejscu, w którym stoi;
// przesuwający — leci od palca, a stuknięty od dołu podskakuje.
const POKE_MODES = Object.freeze(new Set(['spring', 'push']));

/**
 * Nazwy zachowań (K-3 wersja 4, K-4) w kolejności rejestru — z nich panel hosta buduje przyciski
 * trybów, także przed pierwszym OŻYW. Rejestr jest wspólny dla wszystkich stworków, więc lista nie
 * zależy od rysunku: tryb, który na danym rysunku nie wejdzie, zostaje na liście, a jego wybór
 * kończy się w spoczynku (bez zdarzenia zmiany).
 */
export const BEHAVIOR_NAMES = Object.freeze(BEHAVIORS.map(({ name }) => name));

/**
 * Lustro stworka hosta u gościa (K-3 wersja 5, D-02): createCreatureMirror(snapshot, { container,
 * skeleton }) z push(pose) / start / stop / isRunning / followHead / destroy — opis w mirror.js.
 */
export { createMirror as createCreatureMirror } from './mirror.js';

/**
 * Ciało wspólnego silnika (K-3 wersja 8, D-23): createBody({ size, chains }, changes) ze step / poke / setGround —
 * opis w body.js. Bez sceny i bez pętli: rysuje i krokuje je właściciel, całym krokiem albo jego fazami (wersja 10).
 */
export { createBody } from './body.js';

/** Energia pchnięć wspólna obu trybom (K-3 wersja 8, E12-05): opis w physics/energy.js. */
export { createEnergy } from './physics/energy.js';

/**
 * Tworzy stworka z migawki rysunku i osadza jego scenę (płótno) w kontenerze.
 * Wszystkie metody uchwytu są idempotentne; po `destroy()` każda jest pustą operacją (K-3).
 * @param {{ width: number, height: number, strokes: Array<{ points: number[], lineWidth: number }> }} snapshot
 *   migawka K-1 z co najmniej jedną kreską tuszu — same znaki gotowych oczu (D-34) nie wystarczą — mniej to błąd programisty (OŻYW sprawdza przed wywołaniem)
 * @param {{ container: HTMLElement, config?: typeof CREATURE_CONFIG,
 *   clock?: { nextFrame: (callback: (time: number) => void) => () => void } }} options
 *   container — element sceny (rozmiar z CSS strony); config — parametry, wstrzykiwane w testach; clock — rytm pętli,
 *   domyślnie klatki ekranu (modes/page-clock.js nie staje w zasłoniętym oknie)
 * @returns {{ start: () => void, stop: () => void, setBehavior: (name: string) => void,
 *   behavior: () => string,
 *   setScale: (value: number) => boolean,
 *   scale: () => { value: number, min: number, max: number },
 *   subscribe: (listener: (event: { type: 'behavior', name: string }
 *     | { type: 'scale', value: number, min: number, max: number }) => void) => () => void,
 *   isRunning: () => boolean, destroy: () => void,
 *   clientToDrawing: (clientX: number, clientY: number) => ({ x: number, y: number } | null),
 *   drawingToClient: (x: number, y: number) => ({ x: number, y: number } | null),
 *   poke: (x: number, y: number, mode?: 'spring' | 'push', options?: { reach?: number, seenAt?: number }) => boolean,
 *   input: (name: string, value: Readonly<Record<string, number>> | null) => boolean,
 *   followHead: (listener: (head: import('./head.js').HeadView) => void) => () => void,
 *   skeleton: () => (ReturnType<typeof skeletonOf> | null),
 *   pose: () => (import('./pose.js').Pose | null) }}
 */
export function createCreature(snapshot, { container, config = CREATURE_CONFIG, clock = SCREEN_CLOCK } = {}) {
  if (!Array.isArray(snapshot?.strokes) || !snapshot.strokes.some(isInk)) {
    throw new TypeError('Stworek potrzebuje rysunku z co najmniej jedną kreską tuszu (K-3).');
  }
  if (!container) throw new TypeError('Stworek potrzebuje kontenera sceny (K-3).');

  let running = false;
  let destroyed = false;

  const description = parseDrawing(snapshot, config);
  const rig = createRig(description, config);
  const eyes = createEyes(description, rig, config);
  // Tryby powstają tu raz (K-4); stworek zaczyna w spoczynku.
  const behaviors = createBehaviorManager({ rig, eyes, description, behaviors: BEHAVIORS, config });

  // Słuchacze zdarzeń stworka (K-3 wersja 4) — na razie jedno: zmiana wybranego zachowania.
  const listeners = new Set();
  let announcing = false;
  /**
   * Ogłasza zmianę trybu, jeśli zaszła: po setBehavior i po klatce (powrót do spoczynku po błędzie
   * trybu zachodzi w kroku fizyki — słuchacz dostaje go dopiero po nim). Słuchacz, który sam
   * przełącza tryb, nie zagnieżdża ogłoszeń: jego zmianę ogłasza ta sama pętla po bieżącej, więc
   * każdy słuchacz widzi zmiany w kolejności, w jakiej zaszły. Błąd słuchacza nie zatrzymuje
   * pozostałych ani animacji (§4.1).
   */
  function announceBehavior() {
    if (announcing) return;
    announcing = true;
    try {
      for (let name = behaviors.takeChange(); name !== null; name = behaviors.takeChange()) {
        const event = Object.freeze({ type: 'behavior', name });
        for (const listener of listeners) {
          try {
            listener(event);
          } catch (error) {
            logger.error('creature', error);
          }
        }
      }
    } finally {
      announcing = false;
    }
  }

  // Ten sam atrament co kartka (zmienna --ink z miejsca osadzenia): stworek ma wyglądać jak ożywiony
  // rysunek gościa, nie jak nowy obiekt w innym kolorze.
  const strokeStyle = {
    color: getComputedStyle(container).getPropertyValue('--ink').trim() || config.scene.fallbackInk,
  };

  // Scena rysuje bieżącą pozę stworka; createCanvas woła draw też po zmianie rozmiaru i odzyskaniu
  // kontekstu, więc zatrzymany stworek nie znika z ekranu (ostatnia klatka zostaje — K-3).
  const sheet = { width: snapshot.width, height: snapshot.height };
  // Kamera (E8-05, camera.js): prostokąt rysunku wpisywany w scenę zamiast kartki — przy 100% to kartka,
  // więc obraz, przeliczanie punktów i granice są wtedy dokładnie takie jak przed E8-05.
  const view = { x: 0, y: 0, width: sheet.width, height: sheet.height };
  const renderer = createCreatureRenderer({
    width: sheet.width,
    height: sheet.height,
    strokes: rig.strokes,
    style: strokeStyle,
    eyes: eyes.eyes,
    frame: view,
  });
  const head = createHeadFollow({ description, strokes: rig.strokes, locate: rig.locate, frame: view });
  // Rozmiar sceny z ostatniego rysowania (piksele CSS; createCanvas podaje ten sam obiekt aż do zmiany
  // rozmiaru, więc zapamiętanie niczego nie alokuje): w niego kamera wpisuje rysunek, więc według niego
  // przeliczamy punkty ekranu. Przed pierwszym rysowaniem — brak. Sceny bez rozmiaru createCanvas
  // nie rysuje, więc po ukryciu zostaje ostatni niezerowy rozmiar; ukrytą scenę rozpoznaje sceneRect.
  let sceneSize = null;
  // Pokój stworka (D-32): do pierwszego rysowania kartka, potem cała widoczna scena nad podłożem — pas obok wpisanego
  // rysunku też jest sceną. Stworek zaczyna w miejscu z rysunku i stąd spada na podłogę.
  rig.setBounds(0, 0, sheet.width, sheet.height);
  const ink = inkHeight(snapshot.strokes);
  const groundView = createSceneGround(container);
  // Płótno bez etykiety dostępności: napisy zna tylko słownik (D-33), więc nazwę sceny daje kontener widoku.
  const scene = createCanvas(container, {
    draw: (ctx, size) => {
      if (size !== sceneSize) {
        sceneSize = size;
        resizeCamera();
      }
      renderer.draw(ctx, size);
      head.show(size);
    },
  });

  // Kadr dla lustra u gościa (pose): widoczna scena w jednostkach rysunku — ten sam prostokąt co pokój
  // stworka; do pierwszego rysowania kartka.
  const frame = { x: 0, y: 0, width: sheet.width, height: sheet.height };
  // Środek ciała w ostatnich klatkach — dla szturchnięć z lustra gościa (seenAt w poke).
  const trail = createBodyTrail(config.poke.trailFrames);

  // Wielkość stworka (K-3 wersja 7): wybrana (setScale), docelowa — wybrana przycięta do zakresu dla tej
  // sceny — i pokazana, która w pętli animacji dochodzi do docelowej. Kamera trzyma w scenie ramkę tuszu
  // najgrubszego ciała z zapasem (cameraHold).
  const camera = config.camera;
  const { frame: cameraFrame, margin: cameraMargin } = cameraHold(rig, description.axis.length, config);
  // Ustawienie kamery i widoczna scena — po jednym obiekcie: przejście wielkości przelicza kamerę w każdej klatce (§4.4).
  const cameraSetup = { sheet, frame: cameraFrame, margin: cameraMargin, ground: null, size: null, scale: 1, maxScale: 1 };
  const visible = { minX: 0, minY: 0, maxX: 0, maxY: 0 };
  let requestedScale = 1;
  // Do pierwszego rysowania granica jest nieznana (scena bez rozmiaru) — wtedy górna z ustawień, a pierwsze
  // rysowanie przycina wielkość do granicy sceny i ogłasza zmianę.
  let scaleMax = camera.maxScale;
  let targetScale = 1;
  let shownScale = 1;
  let announcedScale = targetScale;
  let announcedMax = scaleMax;
  let announcingScale = false;

  /** Docelowa wielkość: wybrana, przycięta do zakresu dla bieżącej sceny. */
  function retarget() {
    targetScale = Math.min(scaleMax, Math.max(camera.minScale, requestedScale));
  }

  /** Kamera dla pokazanej wielkości, a z niej widoczna scena → podłoga, ściany i kadr; stworek wraca w kadr. */
  function updateCamera() {
    cameraSetup.size = sceneSize;
    cameraSetup.scale = shownScale;
    cameraSetup.maxScale = scaleMax;
    placeCamera(view, cameraSetup);
    visibleScene(view, sceneSize, visible);
    const floor = cameraSetup.ground.y;
    // Sufit to góra sceny, ale nigdy niżej, niż sięga stojący stworek: inaczej by go zgniatał.
    rig.setBounds(visible.minX, Math.min(visible.minY, floor - (1 + camera.headroom) * ink), visible.maxX, floor);
    frame.x = visible.minX;
    frame.y = visible.minY;
    frame.width = visible.maxX - visible.minX;
    frame.height = visible.maxY - visible.minY;
  }

  /** Nowy rozmiar sceny: nowa granica wielkości i od razu docelowa wielkość — zmienia się cały obraz, bez przejścia. */
  function resizeCamera() {
    scaleMax = maxCameraScale(sheet, cameraFrame, cameraMargin, sceneSize, camera.maxScale);
    const ground = sceneGround(sheet, ink, sceneSize, camera);
    cameraSetup.ground = ground;
    // Na ekranie pas ma tę samą wysokość przy każdej wielkości, więc wystarczy ustawić go raz.
    groundView.show(sceneSize.height - ground.strip * sheetScale(sheet, sceneSize));
    retarget();
    shownScale = targetScale;
    updateCamera();
    announceScale();
  }

  /** Pokazana wielkość dochodzi do docelowej ze stałą czasową camera.easeS, a kamera idzie za nią. */
  function easeScale(elapsedMs) {
    shownScale += (targetScale - shownScale) * (1 - Math.exp(-elapsedMs / 1000 / camera.easeS));
    if (Math.abs(targetScale - shownScale) < camera.snap) shownScale = targetScale;
    if (sceneSize !== null) updateCamera();
  }

  /**
   * Ogłasza wielkość (zdarzenie 'scale'), gdy docelowa albo granica się zmieniły — jak zmianę trybu:
   * słuchacz, który sam zmienia wielkość, nie zagnieżdża ogłoszeń, tylko dostaje kolejne zdarzenie po
   * bieżącym, a jego błąd nie zatrzymuje pozostałych ani animacji (§4.1).
   */
  function announceScale() {
    if (announcingScale) return;
    announcingScale = true;
    try {
      while (!destroyed && (targetScale !== announcedScale || scaleMax !== announcedMax)) {
        announcedScale = targetScale;
        announcedMax = scaleMax;
        const event = Object.freeze({ type: 'scale', value: announcedScale, min: camera.minScale, max: announcedMax });
        for (const listener of listeners) {
          try {
            listener(event);
          } catch (error) {
            logger.error('creature', error);
          }
        }
      }
    } finally {
      announcingScale = false;
    }
  }

  /** Prostokąt płótna sceny na ekranie — null, gdy scena nie ma rozmiaru albo stworka zniszczono. */
  function sceneRect() {
    if (destroyed || sceneSize === null) return null;
    const rect = scene.canvas.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0 ? rect : null;
  }

  // Jedna pętla requestAnimationFrame na stworka (§4.4): fizyka stałym krokiem w rig.update
  // (akumulator i limit skoku czasu tam) z krokiem zachowań przed każdym krokiem fizyki, potem poza
  // i jedno pełne przerysowanie sceny.
  let cancelFrame = () => {};
  let lastFrameTime = 0;
  // Chwila ostatniej narysowanej klatki (zegar strony, jak czas klatki requestAnimationFrame) — czas pozy
  // dla lustra. Do pierwszej klatki: chwila utworzenia, poza spoczynkowa.
  let shownAt = performance.now();
  const onFrame = (time) => {
    cancelFrame = clock.nextFrame(onFrame);
    // Pierwsza klatka po starcie i po wznowieniu nie ma poprzedniej — bez skoku czasu.
    const elapsed = lastFrameTime === 0 ? 0 : time - lastFrameTime;
    // Kamera przed fizyką: nowa podłoga i ściany obowiązują już w tym kroku.
    if (shownScale !== targetScale) easeScale(elapsed);
    const repaired = rig.update(elapsed, behaviors.step);
    // Zdrowy stan nie potrzebuje napraw: wartość nieskończona w łańcuchu to błąd kodu, który go
    // ruszał (np. zachowania), więc ma zostawić ślad (§4.1); logger sam tłumi powtórki.
    if (repaired > 0) logger.warn('creature', `wartości nieskończone w łańcuchu — naprawione węzły: ${repaired}`);
    lastFrameTime = time;
    // Zmiana trybu z kroku (powrót do spoczynku po błędzie) — ogłoszona po nim; słuchacz mógł przy
    // tym zniszczyć stworka, a zniszczony już nie rysuje.
    announceBehavior();
    if (destroyed) return;
    rig.pose();
    // Oczy i mruganie idą za zegarem symulacji: zatrzymany stworek nie mruga.
    eyes.update(rig.time());
    scene.redraw();
    shownAt = time;
    trail.record(time, rig.nodes);
  };

  return {
    /** Uruchamia albo wznawia animację. */
    start() {
      if (destroyed || running) return;
      running = true;
      lastFrameTime = 0;
      cancelFrame = clock.nextFrame(onFrame);
    },
    /** Zatrzymuje animację; ostatnia klatka zostaje na płótnie. */
    stop() {
      running = false;
      cancelFrame();
    },
    /**
     * Przełącza zachowanie (K-4) — płynnie, przez config.behaviors.blendS. Nieznana nazwa to wpis
     * do dziennika, zachowanie bez zmian. Zatrzymany stworek zmienia tryb, a przejście rusza po
     * wznowieniu. Zmianę słuchacze dostają od razu, przed powrotem z tej metody (subscribe).
     */
    setBehavior(name) {
      if (destroyed) return;
      if (!behaviors.select(name)) logger.warn('creature', `nieznane zachowanie: ${String(name)}`);
      announceBehavior();
    },
    /**
     * Nazwa wybranego zachowania (K-3 wersja 4): początkowo 'idle'; po wyborze trybu, który nie
     * wszedł, i po błędzie trybu — znów 'idle'. Po destroy() — ostatnia.
     */
    behavior: () => behaviors.current(),
    /**
     * Wielkość stworka (K-3 wersja 7, E8-05) względem rysunku: 1 — kartka wpisana w scenę, jak w wersji 6.
     * Wartość spoza zakresu jest przycinana: od camera.minScale do największej wielkości, w której stworek
     * z tego rysunku mieści się w scenie (scale().max). Wybrana wartość zostaje — po zmianie rozmiaru sceny
     * wielkość przycina się do nowej granicy. Żywy stworek dochodzi do nowej wielkości płynnie, zatrzymany
     * i jeszcze nienarysowany — od razu. Zmianę słuchacze dostają przed powrotem z metody (subscribe).
     * Nie-liczba, wartość nieskończona albo niedodatnia — wpis do dziennika i false, wielkość bez zmian.
     * @param {number} value
     * @returns {boolean} czy przyjęto
     */
    setScale(value) {
      if (destroyed) return false;
      if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
        logger.warn('creature', `błędna wielkość stworka: ${String(value)}`);
        return false;
      }
      requestedScale = value;
      retarget();
      if (!running || sceneSize === null) {
        shownScale = targetScale;
        if (sceneSize !== null) {
          updateCamera();
          scene.redraw();
        }
      }
      announceScale();
      return true;
    },
    /**
     * Wielkość (K-3 wersja 7): value — docelowa (wybrana, przycięta do zakresu), min i max — zakres dla
     * bieżącej sceny; przed pierwszym rysowaniem max to górna granica z ustawień. Po destroy() — ostatnia.
     */
    scale: () => Object.freeze({ value: targetScale, min: camera.minScale, max: scaleMax }),
    /**
     * Zdarzenia stworka (K-3 wersja 4): { type: 'behavior', name } — zmiana wybranego zachowania.
     * Przychodzi po setBehavior (synchronicznie) i po powrocie do spoczynku po błędzie trybu (po klatce,
     * w której zaszedł); nieudany wybór — nieznana nazwa albo tryb, który nie wszedł — zmianą nie jest.
     * Wersja 7 (E8-05): { type: 'scale', value, min, max } — zmiana docelowej wielkości albo jej granicy:
     * po setScale (synchronicznie) i po zmianie rozmiaru sceny, także przy pierwszym rysowaniu. Słuchacz
     * sprawdza `type` — kolejne wersje mogą dodać zdarzenia.
     * Błąd słuchacza trafia do dziennika. Po destroy() zdarzeń już nie ma.
     * @param {(event: { type: 'behavior', name: string }
     *   | { type: 'scale', value: number, min: number, max: number }) => void} listener
     * @returns {() => void} wypisanie się
     */
    subscribe(listener) {
      if (typeof listener !== 'function') throw new TypeError('Słuchacz stworka musi być funkcją (K-3).');
      if (destroyed) return () => {};
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    /** Czy animacja trwa (po `destroy()` zawsze false). */
    isRunning: () => running,
    /**
     * Punkt w pikselach CSS okna (clientX/clientY zdarzenia wskaźnika) → jednostki rysunku (K-3).
     * Poza kartką wartości wychodzą poza jej wymiary. Null — scena bez rozmiaru, wartość
     * nieskończona, stworek zniszczony.
     */
    clientToDrawing(clientX, clientY) {
      const rect = sceneRect();
      if (rect === null) return null;
      // Płótno pokazuje obraz narysowany w rozmiarze sceny, rozciągnięty na swój prostokąt na ekranie
      // (różnią się np. o obramowanie kontenera), więc położenie przenosimy ułamkami prostokąta.
      const point = sceneToFrame(
        view,
        sceneSize,
        ((clientX - rect.left) / rect.width) * sceneSize.width,
        ((clientY - rect.top) / rect.height) * sceneSize.height,
      );
      return Number.isFinite(point.x) && Number.isFinite(point.y) ? point : null;
    },
    /** Jednostki rysunku → piksele CSS okna; odwrotność clientToDrawing, null w tych samych sytuacjach. */
    drawingToClient(x, y) {
      const rect = sceneRect();
      if (rect === null) return null;
      const inScene = frameToScene(view, sceneSize, x, y);
      const point = {
        x: rect.left + (inScene.x / sceneSize.width) * rect.width,
        y: rect.top + (inScene.y / sceneSize.height) * rect.height,
      };
      return Number.isFinite(point.x) && Number.isFinite(point.y) ? point : null;
    },
    /**
     * Szturchnięcie w punkcie (jednostki rysunku): gdy trafia w sylwetkę stworka w bieżącej pozie
     * (z zapasem config.poke.hitSlopPx pikseli ekranu), ciało odskakuje od palca i ściska się wokół
     * miejsca dotknięcia. Tryb 'spring' (domyślny): stworek kołysze się i zostaje w miejscu, w którym stał;
     * 'push': leci w stronę odepchnięcia (stuknięty od dołu podskakuje, dopóki starcza energii), ląduje i staje
     * w nowym miejscu, w granicach widocznej sceny (D-20, D-32). Nieznany tryb to wpis do dziennika bez szturchnięcia. Zatrzymany
     * stworek nie reaguje — impuls nie czeka na wznowienie.
     * Opcje (K-3 wersja 6, E6-07) — stuknięcie z lustra gościa (mirror.pokeTarget): `reach` — zasięg
     * trafienia w jednostkach rysunku zamiast zapasu w skali tej sceny (gość ma inny ekran); `seenAt` —
     * chwila pozy (czas z pose()), w której wskazano punkt: punkt przesuwa się o drogę środka ciała od
     * tamtej chwili, więc trafia w to miejsce ciała, które gość dotknął w opóźnionym lustrze. Błędna
     * opcja (zasięg ujemny, wartość nieskończona) to wpis do dziennika bez szturchnięcia.
     * @returns {boolean} czy trafiło
     */
    poke(x, y, mode = 'spring', options = undefined) {
      if (destroyed) return false;
      if (!POKE_MODES.has(mode)) {
        logger.warn('creature', `nieznany tryb szturchnięcia: ${String(mode)}`);
        return false;
      }
      const reach = options?.reach;
      const seenAt = options?.seenAt;
      if ((reach !== undefined && !(Number.isFinite(reach) && reach >= 0)) || (seenAt !== undefined && !Number.isFinite(seenAt))) {
        logger.warn('creature', 'błędne opcje szturchnięcia');
        return false;
      }
      if (!running) return false;
      // Zapas trafienia w pikselach ekranu przeliczony na jednostki rysunku w skali sceny z ostatniego
      // rysowania (także sceny już ukrytej) i bieżącej kamery; przed pierwszym rysowaniem — bez zapasu.
      const pixelsPerUnit = sceneSize === null ? 0 : sheetScale(view, sceneSize);
      const slop = reach ?? (pixelsPerUnit > 0 ? config.poke.hitSlopPx / pixelsPerUnit : 0);
      return rig.poke(x, y, slop, mode, seenAt === undefined ? null : trail.shiftSince(seenAt));
    },
    /**
     * Wejście trybów (K-3 wersja 3, K-4): nowa wartość kanału o nazwie jak tryb — zwykły obiekt
     * z kilkoma skończonymi liczbami — albo null, gdy wejścia już nie ma. Kanał 'point' to punkt
     * wskazany kursorem lub palcem: { x, y } w jednostkach rysunku (z clientToDrawing); idzie za nim
     * podążanie (E6-03). Silnik tylko przechowuje wartość, a czyta ją wybrany tryb w każdym kroku —
     * zatrzymany stworek zastanie ją po wznowieniu. Błędna nazwa albo wartość to wpis do dziennika
     * i false, kanał zostaje bez zmian. @returns {boolean} czy przyjęto
     */
    input(name, value) {
      if (destroyed) return false;
      if (behaviors.input(name, value)) return true;
      logger.warn('creature', `błędne wejście trybu: ${String(name)}`);
      return false;
    },
    /**
     * Głowa stworka na scenie (K-3 wersja 15): słuchacz dostaje ją od razu, jeśli scena jest już narysowana, a potem
     * w każdej narysowanej klatce — położenie w pikselach CSS sceny i odczyty, gdzie jest tusz (head.js). To wciąż ten
     * sam obiekt, więc liczby trzeba czytać na miejscu. Błąd słuchacza trafia do dziennika. Po destroy() — nic.
     * @returns {() => void} wypisanie się
     */
    followHead: (listener) => (destroyed ? () => {} : head.follow(listener)),
    /**
     * Szkielet dla lustra u gościa (K-3 wersja 11): węzły spoczynkowe osi i oczy zaznaczone przez gracza —
     * zwykły obiekt gotowy do JSON, stały przez całe życie stworka. Null po destroy().
     */
    skeleton() {
      return destroyed ? null : skeletonOf(description);
    },
    /**
     * Poza z ostatniej narysowanej klatki dla lustra u gościa (K-3 wersja 5, pose.js): nowy obiekt gotowy
     * do JSON. Czas to chwila tej klatki — zatrzymany stworek oddaje wciąż tę samą pozę z tym samym
     * czasem. Kadr to widoczna scena w jednostkach rysunku. Null po destroy().
     */
    pose() {
      if (destroyed) return null;
      return capturePose({
        time: shownAt,
        nodes: rig.nodes,
        widths: rig.widths,
        // Powieki wszystkich oczu zamykają się razem (blinking.js) — jedno otwarcie wystarczy.
        open: eyes.openness(),
        lookX: eyes.gazeX(),
        lookY: eyes.gazeY(),
        frame,
      });
    },
    /** Zatrzymuje animację i usuwa scenę z kontenera. Ponowne ożywienie to nowy `createCreature`. */
    destroy() {
      if (destroyed) return;
      destroyed = true;
      running = false;
      cancelFrame();
      listeners.clear();
      head.clear();
      groundView.clear();
      scene.destroy();
    },
  };
}
