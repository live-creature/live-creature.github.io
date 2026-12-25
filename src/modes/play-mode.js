// Tryb Zabawa (D-22): złożenie dotychczasowej aplikacji — widoki hosta i gościa, rysunek, sesja stworka i dźwięk
// ożywienia. Pokój (sesja sieci, stan połączenia, kod i link), trasy, pamięć karty i dźwięk ekranu zostają w app.js,
// wspólne dla obu trybów: app.js podaje trybowi dźwięk ekranu i pamięć karty, a tryb oddaje mu ekran — rysunek, który
// sesja pokoju wymienia z gościem, miejsca na stan pokoju w swoim widoku i podpięcie sesji stworka do sesji pokoju.
// Ekran zamyka się w dwóch krokach, bo liczy się kolejność: stop() kończy sesję stworka, zanim app.js zamknie pokój
// (zamknięcie nie rusza już sterów ani lustra), a destroy() — widok, gdy pokoju już nie ma (kreska przerwana
// zamknięciem widoku nie idzie do hosta). Nic nie robi przy imporcie (§4.1).

import { playAnimate } from '../audio/sounds.js';
import { isInk } from '../drawing/ink.js';
import { createDrawing } from '../drawing/strokes.js';
import { BEHAVIOR_NAMES, createCreature, createCreatureMirror } from '../creature/creature.js';
import { createGuestCreatureSession, createHostCreatureSession } from '../network/creature-session.js';
import { createGuestView } from '../ui/guest-ui.js';
import { createHostView } from '../ui/host-ui.js';
import { createPageClock } from './page-clock.js';
import { keepInTab } from './tab-drawing.js';

// Rysunek gościa Zabawy w pamięci karty; zawodnicy Pojedynku mają własne klucze (fight-mode.js).
const DRAWING_KEY = 'live-creature.guestDrawing';

// Zegar strony dla stworka i jego sesji (E7-00): klatki silnika, takt póz hosta i klatki pompy punktu gościa. Nie staje,
// gdy okna nie widać (page-clock.js, E12-06). Sesja stworka i silnik nie znają przeglądarki — dostają go stąd, a w testach
// atrapę.
// Powstaje przy otwarciu pierwszego ekranu, a nie przy wczytaniu modułu, i jest jeden na stronę.
let sharedClock = null;
const pageClock = () => (sharedClock ??= createPageClock());

/**
 * Dźwięk ekranu z app.js (openScreenSound): menedżer, czy jest co wyciszać, i wyciszenie zapisywane w pamięci karty.
 * @typedef {{
 *   audio: ReturnType<typeof import('../audio/audio-manager.js').createAudioManager>,
 *   canMute: boolean,
 *   setMuted: (muted: boolean) => void,
 * }} ScreenSound
 */

/**
 * Ekran hosta Zabawy: widok z kartką gościa, OŻYW i stworkiem, a stworka widzi też gość (E6-06, D-02) — dostaje jego
 * stan i pozy, a gdy host odda mu stery (E6-07, D-21), steruje nim zamiast panelu i kursora hosta. Reguły stworka
 * przy gościu zna sesja stworka (creature-session.js); ekran łączy ją z widokiem, zegarem strony i sesją pokoju,
 * którą podpina app.js — po błędzie i ponownej próbie nową.
 * @param {HTMLElement} root
 * @param {{ sound: ScreenSound }} options
 * @returns {{
 *   drawing: ReturnType<typeof createDrawing>,
 *   attach: (session: object) => () => void,
 *   setStatus: (state: string, label?: string) => void,
 *   setRoom: (room: { code: string, link: string } | null) => void,
 *   setRoomVisible: (visible: boolean) => void,
 *   showNotice: (content: object) => void,
 *   hideNotice: () => void,
 *   focus: () => void,
 *   stop: () => void,
 *   destroy: () => void,
 * }} drawing — rysunek gościa: sesja pokoju go wypełnia, a widok pokazuje — nowa sesja dostaje ten sam model, bo gość
 *   i tak zaczyna od migawki; attach — sesja stworka słucha sesji pokoju i przez nią wysyła (odpięcie w wyniku);
 *   setStatus, setRoom, setRoomVisible, showNotice, hideNotice — stan pokoju w panelu (podaje app.js); stop — koniec
 *   sesji stworka przed zamknięciem pokoju; destroy — koniec widoku
 */
export function openHost(root, { sound }) {
  const drawing = createDrawing();
  // Widok powstaje pierwszy: jego przyciski i pole stworka sięgają po sesję stworka dopiero przy zdarzeniu.
  const view = createHostView(root, {
    drawing,
    behaviors: BEHAVIOR_NAMES,
    // OŻYW (K-3): stworek z migawki aktualnego rysunku; pole stworka odsłania się dopiero, gdy stworek
    // powstał — rysunek, którego silnik nie przyjął, zostawia scenę bez zmian. Nowy stworek wita się dźwiękiem
    // ożywienia (E8-02): kliknięcie OŻYW jest gestem, więc zagra nawet jako pierwszy dźwięk na ekranie.
    onAnimate: () => {
      if (!drawing.strokes.some(isInk) || !creatures.animate(drawing.snapshot())) return;
      view.setCreatureVisible(true);
      playAnimate(sound.audio);
    },
    // Panel, pole stworka i przełącznik sterów: co z nich dochodzi do stworka (przy sterach u gościa — nic),
    // rozstrzyga sesja stworka.
    onBehavior: (name) => creatures.requestBehavior(name),
    onPoke: (clientX, clientY, mode) => creatures.poke(clientX, clientY, mode),
    onPoint: (clientX, clientY) => creatures.point(clientX, clientY),
    onPointGone: () => creatures.pointGone(),
    onControl: (granted) => creatures.grantControl(granted),
    onScale: (value) => creatures.setScale(value),
    // Wiadomość do gościa i dymek przy głowie stworka (E20-09, D-47); u gościa niżej tak samo.
    onSay: (text) => creatures.say(text),
    followHead: (listener) => creatures.followHead(listener),
    // Wyciszenie (E8-03): przycisk pokazuje stan menedżera dźwięku, a nie samo kliknięcie.
    canMute: sound.canMute,
    onMute: (muted) => {
      sound.setMuted(muted);
      view.setMuted(sound.audio.muted());
    },
  });
  view.setMuted(sound.audio.muted());
  const creatures = createHostCreatureSession({
    createCreature: (snapshot) => createCreature(snapshot, { container: view.creatureMount, clock: pageClock() }),
    clock: pageClock(),
    showBehavior: (name) => view.setBehavior(name),
    showControl: (control) => view.setControl(control),
    showScale: (scale) => view.setScale(scale),
    showSpeech: (text) => view.showSpeech(text),
  });

  return {
    drawing,
    attach: (session) => creatures.attach(session),
    setStatus: view.setStatus,
    setRoom: view.setRoom,
    setRoomVisible: view.setRoomVisible,
    showNotice: view.showNotice,
    hideNotice: view.hideNotice,
    focus: view.focus,
    // Takt póz i stworek (jego pętla animacji, §4.4) kończą się, zanim zniknie widok, a sesja zamknięta przez
    // własny koniec nie rusza już przełącznika sterów.
    stop: () => creatures.destroy(),
    destroy: () => view.destroy(),
  };
}

/**
 * Ekran gościa Zabawy: widok z kartką. Rysunek żyje dłużej niż pojedyncza sesja pokoju — po zerwaniu połączenie samo
 * tworzy nowe (network.js), a kreski zostają (§1.2) i każda nowa sesja wysyła je hostowi; po odświeżeniu strony
 * wraca z pamięci karty (D-05). Stworek hosta pokazuje się w miejscu kartki jako lustro (E6-06, D-02), a ze sterami
 * od hosta (E6-07, D-21) gość nim steruje: tryb, szturchnięcie i palec idą do hosta. Lustro, stery i palec prowadzi
 * sesja stworka (creature-session.js); ekran łączy ją z widokiem, zegarem strony i połączeniem, które podpina app.js.
 * @param {HTMLElement} root
 * @param {{ roomCode: string, storage: Storage | null, sound: ScreenSound }} options
 *   roomCode — poprawny kod pokoju; storage — pamięć karty z app.js (null, gdy przeglądarka jej nie daje)
 * @returns {{
 *   drawing: ReturnType<typeof createDrawing>,
 *   attach: (connection: object) => () => void,
 *   setStatus: (state: string, label?: string) => void,
 *   showNotice: (content: object) => void,
 *   hideNotice: () => void,
 *   stop: () => void,
 *   destroy: () => void,
 * }} drawing — rysunek gościa, który połączenie wysyła hostowi; attach — sesja stworka słucha połączenia i przez nie
 *   wysyła (odpięcie w wyniku); setStatus, showNotice, hideNotice — stan połączenia nad kartką (podaje app.js);
 *   stop — koniec sesji stworka, przed zamknięciem połączenia; destroy — ostatni zapis rysunku i koniec widoku
 */
export function openGuest(root, { roomCode, storage, sound }) {
  const drawing = createDrawing();
  // Rysunek tej karty sprzed odświeżenia (D-05) — zanim powstanie widok i połączenie, które wyśle go hostowi.
  const kept = keepInTab(drawing, { key: DRAWING_KEY, roomCode, storage });

  // Widok powstaje pierwszy: lustro i stery sięgają po sesję stworka dopiero przy zdarzeniu.
  const view = createGuestView(root, {
    roomCode,
    drawing,
    behaviors: BEHAVIOR_NAMES,
    // Lustro pokazane albo schowane („Rysuj dalej”) i polecenia ze sterami: co z nich idzie do hosta (bez sterów
    // — nic), rozstrzyga sesja stworka.
    onCreatureShown: (shown) => creatures.setMirrorShown(shown),
    onBehavior: (name) => creatures.requestBehavior(name),
    onPoke: (clientX, clientY, mode) => creatures.poke(clientX, clientY, mode),
    onPoint: (clientX, clientY) => creatures.point(clientX, clientY),
    onPointGone: () => creatures.pointGone(),
    onSay: (text) => creatures.say(text),
    followHead: (listener) => creatures.followHead(listener),
    canMute: sound.canMute,
    onMute: (muted) => {
      sound.setMuted(muted);
      view.setMuted(sound.audio.muted());
    },
  });
  view.setMuted(sound.audio.muted());
  const creatures = createGuestCreatureSession({
    createMirror: (snapshot, skeleton) => createCreatureMirror(snapshot, { container: view.creatureMount, skeleton }),
    clock: pageClock(),
    showCreature: () => view.showCreature(),
    showSheet: () => view.showSheet(),
    showBehavior: (name) => view.setCreatureBehavior(name),
    showControl: (granted) => view.setControl(granted),
    showSpeech: (text) => view.showSpeech(text),
    // Dźwięk ożywienia u gościa (E8-02, D-17) wyzwala wiadomość z sieci, nie gest: zagra, jeśli gość dotknął już
    // strony (rysował) — bez tego przeglądarka nie pozwala uruchomić dźwięku, a menedżer po cichu go pomija.
    announceCreature: () => playAnimate(sound.audio),
  });

  return {
    drawing,
    attach: (connection) => creatures.attach(connection),
    setStatus: view.setStatus,
    showNotice: view.showNotice,
    hideNotice: view.hideNotice,
    stop() {
      // Czekająca klatka pompy i lustro (jego pętla, §4.4) kończą się, zanim zniknie widok, a sesja zamknięta przez
      // własny koniec nie rusza już widoku.
      creatures.destroy();
    },
    destroy() {
      kept.destroy();
      view.destroy();
    },
  };
}
