// Widok gościa Zabawy: pasek statusu z przełącznikiem pełnego ekranu i wyciszeniem oraz kartka z narzędziami
// (wspólna z Pojedynkiem — sheet-ui.js) — razem na ekranie telefonu. Paleta przy kartce (E15-06, D-34) wybiera, co
// rysuje palec: ciało stworka, własne oczy albo gotowe oczy.
// Po OŻYW u hosta (E6-06, D-02) w miejscu kartki staje lustro stworka hosta, a pasek narzędzi ma tylko
// „Rysuj dalej”, który wraca do kartki. Lustrem zarządza play-mode.js — widok daje mu kontener i mówi, kiedy
// lustro widać. Gdy host odda stery (E6-07, D-21), przy lustrze pojawiają się przyciski zachowań
// i szturchnięcia (na telefonie w panelu wysuwanym z lewej, E8-03), a widok zgłasza stuknięcia i palec
// na lustrze — co z nich idzie do hosta, decyduje play-mode.js. Lustro jest na telefonie zawsze w poziomie (E18-05, D-38):
// w pionie stoi w jego miejscu prośba o obrót, a w poziomie lustro ma cały ekran (klasa guest--live, guest.css). Kartka
// działa w obu orientacjach.
// Wiadomość od hosta (E20-09, D-47) stoi w dymku przy głowie stworka, a gdy gość rysuje — u góry kartki. Ze sterami gość
// pisze sam: przycisk w rogu lustra (message-box.js, speech-bubble.js).

import { APP_CONFIG } from '../config/app-config.js';
import { hasEyes } from '../drawing/eye-marks.js';
import { isInk } from '../drawing/ink.js';
import { t } from '../i18n/i18n.js';
import { createDrawer } from './drawer.js';
import { createFullscreenButton } from './fullscreen-button.js';
import { createLandscape } from './landscape.js';
import { createMessageBox } from './message-box.js';
import { behaviorLabel, createModeButton, POKE_MODES, pressMode } from './mode-buttons.js';
import { createMuteButton } from './mute-button.js';
import { createPartPalette } from './part-palette.js';
import { createRotatePrompt } from './rotate-prompt.js';
import { createSheet } from './sheet-ui.js';
import { createSpeechBubble } from './speech-bubble.js';
import { createNotice, createStatusIndicator } from './status-ui.js';

// Ciało stworka to kreski bez roli (D-03): silnik sam rozpoznaje w nich postać, a rolę mają tylko oczy.
const BODY = 'body';

/**
 * @param {HTMLElement} container
 * @param {{
 *   roomCode: string,
 *   drawing: ReturnType<typeof import('../drawing/strokes.js').createDrawing>,
 *   behaviors?: ReadonlyArray<string>,
 *   onCreatureShown?: (shown: boolean) => void,
 *   onBehavior?: (name: string) => void,
 *   onPoke?: (clientX: number, clientY: number, mode: 'push' | 'spring') => void,
 *   onPoint?: (clientX: number, clientY: number) => void,
 *   onPointGone?: () => void,
 *   onSay?: (text: string) => boolean,
 *   followHead?: Parameters<typeof createSpeechBubble>[0]['followHead'],
 *   canMute?: boolean,
 *   onMute?: (muted: boolean) => void,
 * }} options
 *   drawing — model rysunku (K-1), który tworzy play-mode.js; behaviors — nazwy zachowań stworka w kolejności
 *   przycisków sterów (z silnika, K-3); onCreatureShown — lustro stworka pojawiło się albo zniknęło (play-mode.js
 *   uruchamia wtedy albo zatrzymuje jego pętlę); onBehavior — kliknięcie przycisku zachowania w sterach;
 *   onPoke — stuknięcie w lustro (piksele CSS okna i tryb szturchnięcia wybrany w sterach); onPoint — punkt
 *   wskazany palcem lub kursorem nad lustrem; onPointGone — wskazanego punktu już nie ma. Stuknięcia i punkt
 *   widok zgłasza zawsze — play-mode.js wysyła je hostowi tylko przy sterach; onSay — wiadomość napisana do hosta (E20-09):
 *   play-mode.js wysyła ją i mówi, czy poszła; followHead — położenie głowy stworka w lustrze, za którym idzie dymek;
 *   canMute — przeglądarka ma dźwięk,
 *   więc pasek ma przycisk wyciszenia (E8-03); onMute — jego kliknięcie: true — wycisz, false — przywróć dźwięk
 *   (play-mode.js zmienia dźwięk i pokazuje go przez setMuted)
 * @returns {{
 *   setStatus: (state: string, label?: string) => void,
 *   showNotice: ReturnType<typeof createNotice>['show'],
 *   hideNotice: () => void,
 *   creatureMount: HTMLElement,
 *   showCreature: () => void,
 *   showSheet: () => void,
 *   setCreatureBehavior: (name: string) => void,
 *   setControl: (granted: boolean) => void,
 *   setMuted: (muted: boolean) => void,
 *   showSpeech: (text: string) => void,
 *   destroy: () => void,
 * }} komunikat o połączeniu stoi nad kartką i nie blokuje rysowania — rysunek czeka na połączenie;
 *   w trakcie kreski zmiana komunikatu czeka na jej koniec. creatureMount — kontener sceny lustra (K-3);
 *   showCreature — lustro zamiast kartki, w trakcie kreski albo starcia dopiero po jego końcu; showSheet —
 *   kartka od razu (odwołuje czekające lustro); setCreatureBehavior — tryb stworka hosta (atrybut
 *   data-behavior pola lustra i wciśnięty przycisk sterów); setControl — stery od hosta (E6-07): przyciski
 *   sterów (na telefonie uchwyt ich panelu) widać przy sterach i przy stworku; setMuted — dźwięk ekranu
 *   wyciszony albo nie (wciśnięty przycisk wyciszenia); showSpeech — wiadomość do pokazania w dymku
 */
export function createGuestView(
  container,
  {
    roomCode,
    drawing,
    behaviors = [],
    onCreatureShown,
    onBehavior,
    onPoke,
    onPoint,
    onPointGone,
    onSay = () => false,
    followHead = () => () => {},
    canMute = false,
    onMute,
  },
) {
  const view = document.createElement('section');
  view.className = 'guest';
  view.setAttribute('aria-label', t('guest.view'));
  // Napisy ze słownika (D-33): czysty tekst bez znaczników, więc wolno je wpisać w szablon.
  view.innerHTML = `
    <header class="guest__bar">
      <p class="guest__room"><span class="guest__room-label">${t('guest.room')} </span><strong class="guest__code"></strong></p>
      <div class="guest__status"></div>
    </header>
    <div class="guest__stage">
      <div class="guest__creature creature-scene" role="img" aria-label="${t('guest.creatureLabel')}" hidden></div>
    </div>
    <div class="guest__steer" id="guest-steer" role="group" aria-label="${t('controls.label')}" hidden>
      <div class="guest__steer-group" role="group" aria-labelledby="guest-behavior-label">
        <span id="guest-behavior-label" class="guest__steer-label">${t('behavior.title')}</span>
        <div class="guest__steer-buttons guest__behavior"></div>
      </div>
      <div class="guest__steer-group" role="group" aria-labelledby="guest-poke-label">
        <span id="guest-poke-label" class="guest__steer-label">${t('poke.title')}</span>
        <div class="guest__steer-buttons guest__poke"></div>
      </div>
    </div>
    <p class="visually-hidden guest__steer-news" role="status"></p>
    <div class="guest__tools" role="toolbar" aria-label="${t('guest.tools')}">
      <button type="button" class="button button--primary guest__draw" hidden>${t('guest.keepDrawing')}</button>
    </div>`;
  // Kod pochodzi z adresu, więc trafia na stronę wyłącznie jako tekst.
  view.querySelector('.guest__code').textContent = roomCode;
  const status = createStatusIndicator('guest');
  view.querySelector('.guest__status').append(status.element);
  const notice = createNotice();
  notice.element.classList.add('guest__notice');
  view.querySelector('.guest__bar').after(notice.element);
  container.append(view);

  // Pełny ekran (E3-11, decyzja użytkownika) tuż za kodem pokoju.
  const fullscreen = createFullscreenButton({ className: 'guest__fullscreen' });
  view.querySelector('.guest__room').after(fullscreen.element);

  // Wyciszenie (E8-03, decyzja użytkownika): tuż za pełnym ekranem — dwa kwadratowe przełączniki obok kodu pokoju.
  // Na iPhonie, gdzie pełnego ekranu nie ma, zostaje samo wyciszenie.
  const mute = canMute ? createMuteButton({ className: 'guest__mute', onToggle: (muted) => onMute?.(muted) }) : null;
  if (mute) fullscreen.element.after(mute.element);

  // Paleta stoi między kartką a piórami (w poziomie z lewej), w miejscu, które przy stworku zajmują stery. Wybór
  // w trakcie ścierania wraca do pióra — jak na kartce zawodnika.
  const stage = view.querySelector('.guest__stage');
  // Stworek bez zaznaczonych oczu ich nie ma (D-34), więc po przerwie w rysowaniu kartka o nich przypomina. Znika
  // z następną kreską albo wyborem z palety i niczego nie blokuje.
  let eyesTimer = 0;
  const remindLater = () => {
    eyesTimer = setTimeout(() => {
      if (drawing.strokes.some(isInk) && !hasEyes(drawing.strokes)) sheet.say(t('sheet.noEyes'));
    }, APP_CONFIG.drawing.eyesReminderMs);
  };
  const { creatureRoleColors, eyeSpotRole } = APP_CONFIG;
  const palette = createPartPalette({
    label: t('guest.parts'),
    parts: [
      { name: BODY, label: t('guest.part.body') },
      { name: 'eye', label: t('guest.part.eye'), color: creatureRoleColors.eye },
      { name: eyeSpotRole, label: t('guest.part.readyEyes') },
    ],
    chosen: BODY,
    onChoose: (part) => {
      clearTimeout(eyesTimer);
      sheet.usePen();
      sheet.say(part === eyeSpotRole ? t('sheet.readyEyes') : '');
    },
  });
  palette.element.classList.add('guest__parts');
  stage.after(palette.element);
  view.classList.add('guest--sheet');
  // Kartka z narzędziami — po wstawieniu widoku na stronę, bo od razu mierzy wolne miejsce na scenie.
  const sheet = createSheet({
    name: 'guest',
    stage,
    tools: view.querySelector('.guest__tools'),
    dialogParent: view,
    drawing,
    label: t('guest.sheetLabel'),
    hint: t('guest.sheetHint'),
    roles: {
      colors: creatureRoleColors,
      next: () => (palette.chosen() === BODY ? undefined : palette.chosen()),
    },
  });
  // Zdanie o gotowych oczach znika z pierwszą kreską. Na wyczyszczonej kartce powstaje nowy stworek, więc zaczyna się od
  // ciała: inaczej kto skończył na oczach, narysowałby całą postać jako jedno mrugające oko.
  const unsubscribe = drawing.subscribe(({ type }) => {
    if (type === 'stroke-points' || type === 'sheet') return;
    clearTimeout(eyesTimer);
    if (type === 'stroke-start' || drawing.isEmpty) sheet.say('');
    if (type === 'clear') palette.choose(BODY);
    if (type !== 'stroke-start') remindLater();
  });
  remindLater(); // rysunek z pamięci karty wrócił, zanim powstała kartka

  // Stworek hosta w miejscu kartki (E6-06): kartka i lustro dzielą scenę, widać jedno z nich. Pióro, gumka,
  // Cofnij i Wyczyść mają sens tylko przy kartce, „Rysuj dalej” — tylko przy stworku. Lustro, które przyszło
  // w trakcie kreski albo starcia, czeka na jego koniec (whenFree kartki): kartka nie może zniknąć spod
  // palca w pół kreski.
  const creatureMount = view.querySelector('.guest__creature');
  const drawButton = view.querySelector('.guest__draw');
  let creatureShown = false;
  // Fokus na schowanym przycisku albo w zamkniętym okienku spadłby na <body>, a czytnik ekranu zgubiłby miejsce — przechodzi
  // na główny przycisk widoku: „Rysuj dalej” przy stworku albo wybrane pióro przy kartce.
  const keepFocus = (focused) => {
    if (!view.contains(focused) || !focused.closest('[hidden], dialog:not([open])')) return;
    (creatureShown ? drawButton : sheet).focus();
  };
  const setCreatureShown = (shown) => {
    if (shown === creatureShown) return;
    creatureShown = shown;
    // Kartka działa w obu orientacjach, więc „Rysuj dalej” oddaje telefonowi obrót i pełny ekran z prośby o obrót.
    if (!shown) landscape.release();
    const focused = document.activeElement;
    sheet.setVisible(!shown);
    palette.element.hidden = shown;
    view.classList.toggle('guest--sheet', !shown);
    view.classList.toggle('guest--live', shown);
    creatureMount.hidden = !shown;
    rotatePrompt.hidden = !shown;
    drawButton.hidden = !shown;
    showSteer();
    speech.refresh();
    keepFocus(focused);
    onCreatureShown?.(shown);
  };
  const showSheetAgain = () => setCreatureShown(false);
  drawButton.addEventListener('click', showSheetAgain);

  // Stery od hosta (E6-07, D-21): przyciski zachowań i szturchnięcia przy lustrze, widoczne tylko przy sterach
  // i przy stworku — przed oddaniem sterów gość ich nie widzi (niespodzianka). Na większym ekranie w pionie stoją
  // między lustrem a „Rysuj dalej”, w poziomie obok lustra (klasa guest--steer przestawia siatkę, guest.css);
  // na telefonie — w panelu wysuwanym (niżej). Wciśnięte
  // zachowanie to tryb stworka hosta (setCreatureBehavior), więc kliknięcie tylko prosi play-mode.js o zmianę;
  // tryb szturchnięcia należy do gościa jak pióro i idzie z każdym stuknięciem.
  const steerPanel = view.querySelector('.guest__steer');
  const steerNews = view.querySelector('.guest__steer-news');
  const behaviorButtons = behaviors.map((name) =>
    createModeButton({ className: 'guest__behavior-mode', key: 'behavior', value: name, label: behaviorLabel(name) }),
  );
  view.querySelector('.guest__behavior').append(...behaviorButtons);
  const onBehaviorClick = (event) => onBehavior?.(event.currentTarget.dataset.behavior);
  for (const button of behaviorButtons) button.addEventListener('click', onBehaviorClick);
  let pokeMode = POKE_MODES[0].mode;
  const pokeButtons = POKE_MODES.map(({ mode, label }) =>
    createModeButton({ className: 'guest__poke-mode', key: 'mode', value: mode, label: t(label), pressed: mode === pokeMode }),
  );
  view.querySelector('.guest__poke').append(...pokeButtons);
  const onPokeMode = (event) => {
    pokeMode = event.currentTarget.dataset.mode;
    pressMode(pokeButtons, 'mode', pokeMode);
  };
  for (const button of pokeButtons) button.addEventListener('click', onPokeMode);
  // Panel wysuwany (E8-03): na telefonie stery nie zabierają lustru miejsca — stoją w panelu z lewej, a uchwyt
  // „Stery” w lewym górnym rogu lustra (w kolejności czytania po lustrze). Wybór zachowania albo szturchnięcia
  // od razu działa i zamyka panel; odebranie sterów zamyka go razem z przyciskami. Na większym ekranie uchwytu
  // nie ma, a stery stoją przy lustrze jak dotąd.
  const drawer = createDrawer({
    root: view,
    panel: steerPanel,
    title: t('controls.title'),
    className: 'guest__drawer-handle',
    choices: '.mode-button',
  });
  // Wiadomość do hosta (E20-09): pod uchwytem, bo to też sterowanie stworkiem.
  const messageBox = createMessageBox(view, { onSend: onSay });
  const corner = document.createElement('div');
  corner.className = 'creature-corner';
  corner.append(drawer.handle, messageBox.button);
  stage.after(corner);
  // Prośba o obrót telefonu (E18-05) leży na lustrze i jego uchwycie; „Rysuj dalej” zostaje pod ręką.
  const landscape = createLandscape();
  const rotatePrompt = createRotatePrompt({ className: 'rotate--creature', text: t('rotate.creature'), landscape });
  rotatePrompt.hidden = true;
  const speech = createSpeechBubble({ className: 'guest__speech', scene: creatureMount, followHead });
  corner.after(rotatePrompt, speech.element);
  let steerGranted = false;
  function showSteer() {
    const visible = steerGranted && creatureShown;
    drawer.setAvailable(visible);
    messageBox.setAvailable({ visible, enabled: true }); // stery trwają tyle co połączenie, więc jest do kogo pisać
    view.classList.toggle('guest--steer', visible);
  }

  // Stuknięcie i palec na lustrze (E6-07): widok podaje tylko miejsce na ekranie i tryb szturchnięcia —
  // punkt rysunku liczy lustro, a trafienie silnik hosta. Jak u hosta (host-ui.js): wciśnięcie głównym
  // przyciskiem szturcha, główny wskaźnik wskazuje punkt (podążanie), a zejście z pola, oderwanie palca
  // (po pointerup dotyku przychodzi pointerleave) i przerwany dotyk go kasują.
  const onMirrorPoke = (event) => {
    if (event.button === 0) onPoke?.(event.clientX, event.clientY, pokeMode);
  };
  const onMirrorPoint = (event) => {
    if (event.isPrimary) onPoint?.(event.clientX, event.clientY);
  };
  const onMirrorPointGone = (event) => {
    if (event.isPrimary) onPointGone?.();
  };
  const mirrorEvents = [
    ['pointerdown', onMirrorPoke],
    ['pointerdown', onMirrorPoint],
    ['pointermove', onMirrorPoint],
    ['pointerleave', onMirrorPointGone],
    ['pointercancel', onMirrorPointGone],
  ];
  for (const [type, listener] of mirrorEvents) creatureMount.addEventListener(type, listener);
  // Jak na kartce (drawing/input.js): przytrzymany palec nie otwiera menu kontekstowego, które anulowałoby
  // wskaźnik (punkt „chodź tu” by przepadł), a odrzucony touchstart wyłącza gesty przeglądarki na lustrze —
  // sam touch-action: none nie wystarcza: Chrome bierze szybkie przeciągnięcie za przewijanie z rozpędem,
  // a następne stuknięcie (np. w przycisk sterów) za zatrzymanie rozpędu, bez kliknięcia. Zdarzenia
  // wskaźnika przychodzą dalej. Odrzucenie wymaga nasłuchu niepasywnego.
  const preventDefault = (event) => event.preventDefault();
  creatureMount.addEventListener('contextmenu', preventDefault);
  creatureMount.addEventListener('touchstart', preventDefault, { passive: false });

  // Komunikat ma własny rząd nad kartką, więc jego pojawienie się i zniknięcie przesuwa kartkę. W trakcie
  // kreski kartka przesunęłaby się pod palcem i kreska by „skoczyła” — dlatego zmiana czeka na jej koniec
  // (albo na koniec starcia). Czeka tylko najnowsza: liczy się ostatni stan połączenia, a nie droga do niego.
  const setNotice = (content) =>
    sheet.whenFree('notice', () => (content ? notice.show(content) : notice.hide()));

  return {
    setStatus: status.set,
    showNotice: (content) => setNotice(content),
    hideNotice: () => setNotice(null),
    creatureMount,
    // Oba pod jednym kluczem: kartka wezwana w trakcie kreski odwołuje lustro, które czekało na jej koniec.
    showCreature: () => sheet.whenFree('creature', () => setCreatureShown(true)),
    showSheet: () => sheet.whenFree('creature', () => setCreatureShown(false)),
    setCreatureBehavior(name) {
      creatureMount.dataset.behavior = name;
      pressMode(behaviorButtons, 'behavior', name);
    },
    // Zmiana sterów ma też zapowiedź dla czytnika ekranu: przyciski pojawiają się nagle (niespodzianka)
    // i równie nagle znikają.
    setControl(granted) {
      if (granted === steerGranted) return;
      steerGranted = granted;
      const focused = document.activeElement;
      showSteer();
      keepFocus(focused);
      steerNews.textContent = t(granted ? 'controls.granted' : 'controls.returned');
    },
    setMuted: (muted) => mute?.set(muted),
    showSpeech: speech.say,
    destroy() {
      drawButton.removeEventListener('click', showSheetAgain);
      for (const button of behaviorButtons) button.removeEventListener('click', onBehaviorClick);
      for (const button of pokeButtons) button.removeEventListener('click', onPokeMode);
      drawer.destroy();
      messageBox.destroy();
      speech.destroy();
      for (const [type, listener] of mirrorEvents) creatureMount.removeEventListener(type, listener);
      creatureMount.removeEventListener('contextmenu', preventDefault);
      creatureMount.removeEventListener('touchstart', preventDefault);
      mute?.destroy();
      // Pełny ekran — z prośby o obrót albo z przycisku — należy do widoku gościa: następny ekran zaczyna w zwykłym oknie.
      if (!landscape.release()) fullscreen.leave();
      fullscreen.destroy();
      clearTimeout(eyesTimer);
      unsubscribe();
      sheet.destroy();
      palette.destroy();
      view.remove();
    },
  };
}
