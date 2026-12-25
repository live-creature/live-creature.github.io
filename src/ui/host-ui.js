// Widok hosta: scena-tło na całe okno, panel pokoju (w nagłówku stan, pełny ekran i wyciszenie), panel trybów, kartka
// gościa, pole stworka i OŻYW.
// Kartka gościa stoi w wolnej części ekranu obok panelu i pojawia się z pierwszym rysunkiem od gościa
// (migawka po połączeniu) — wcześniej nie wiadomo, jakie ma proporcje (D-14). Po OŻYW kartka się chowa,
// a stworek staje w jej polu siatki (decyzja E4-06): dostaje całą wolną przestrzeń i nic na niego nie
// nachodzi; kolejne OŻYW podmienia stworka na aktualny rysunek, więc kartka nie musi wracać sama.
// Panel trybów (E6-05, D-06) stoi pod panelem pokoju, poza paskiem OŻYW — na telefonie w poziomie
// pasek akcji zostawiał stworkowi ok. 90 px wysokości. Na telefonie panel trybów wysuwa się z lewej (E8-03,
// ui/drawer.js) spod uchwytu w rogu pola stworka, więc nie zabiera stworkowi miejsca. Ostatni w panelu stoi
// suwak wielkości stworka (E8-05). Żywy stworek jest na telefonie zawsze w poziomie (E18-05, D-38): w pionie w jego polu
// stoi prośba o obrót, a w poziomie scena ma cały ekran (klasa host--live, host.css).
// Silnikiem stworka zarządza play-mode.js (cykl życia ekranu) — widok tylko zgłasza kliknięcie OŻYW,
// wybór zachowania, stuknięcie w pole stworka (E6-00: szturchnięcie, z wybranym trybem — D-20),
// punkt wskazany nad nim kursorem lub palcem (E6-05: podążanie), przełącznik sterów (E6-07, D-21) i suwak
// wielkości (E8-05), pokazuje tryb, stery i wielkość, które podaje play-mode.js, oraz przełącza pola (§3.3: ui bez
// fizyki). O tym, czyje polecenia dochodzą do stworka, decyduje play-mode.js — widok przy sterach u gościa tylko
// wyłącza swoje przyciski trybów.
// Kto ma stery, może też napisać do drugiej osoby (E20-09, D-47): przycisk stoi w rogu pola stworka, a dymek z wiadomością
// — przy głowie stworka u obu (message-box.js, speech-bubble.js).

import { APP_CONFIG } from '../config/app-config.js';
import { createCanvas, drawStrokes } from '../drawing/canvas.js';
import { hasEyes } from '../drawing/eye-marks.js';
import { isInk } from '../drawing/ink.js';
import { t } from '../i18n/i18n.js';
import { createDrawer } from './drawer.js';
import { createFullscreenButton } from './fullscreen-button.js';
import { createLandscape } from './landscape.js';
import { createMessageBox } from './message-box.js';
import { behaviorLabel, createModeButton, POKE_MODES, pressMode } from './mode-buttons.js';
import { createMuteButton } from './mute-button.js';
import { createRoomPanel } from './room-ui.js';
import { createRotatePrompt } from './rotate-prompt.js';
import { createSpeechBubble } from './speech-bubble.js';
import { createNotice, createStatusIndicator } from './status-ui.js';

/**
 * @param {HTMLElement} container
 * @param {{
 *   drawing: ReturnType<typeof import('../drawing/strokes.js').createDrawing>,
 *   behaviors?: ReadonlyArray<string>,
 *   onAnimate?: () => void,
 *   onBehavior?: (name: string) => void,
 *   onPoke?: (clientX: number, clientY: number, mode: 'push' | 'spring') => void,
 *   onPoint?: (clientX: number, clientY: number) => void,
 *   onPointGone?: () => void,
 *   onControl?: (granted: boolean) => void,
 *   onScale?: (value: number) => void,
 *   onSay?: (text: string) => boolean,
 *   followHead?: Parameters<typeof createSpeechBubble>[0]['followHead'],
 *   canMute?: boolean,
 *   onMute?: (muted: boolean) => void,
 * }} options
 *   drawing — rysunek gościa u hosta (K-1), który tworzy play-mode.js, a wypełnia sesja sieci;
 *   behaviors — nazwy zachowań stworka w kolejności przycisków (z silnika, K-3);
 *   onAnimate — kliknięcie czynnego OŻYW (play-mode.js ożywia wtedy aktualną migawkę rysunku);
 *   onBehavior — kliknięcie przycisku zachowania (play-mode.js przełącza wtedy stworka, K-3);
 *   onPoke — stuknięcie w pole stworka, punkt w pikselach CSS okna i tryb szturchnięcia wybrany
 *   w panelu trybów (play-mode.js szturcha wtedy stworka, K-3);
 *   onPoint — punkt wskazany nad polem stworka, w pikselach CSS okna (play-mode.js podaje go silnikowi
 *   jako wejście 'point', K-3); onPointGone — wskazanego punktu już nie ma;
 *   onControl — kliknięcie przełącznika sterów (E6-07, D-21): true — oddaj gościowi, false — odbierz
 *   (play-mode.js zmienia stery i pokazuje je przez setControl);
 *   onScale — przesunięcie suwaka wielkości (E8-05): wielkość względem rysunku, 1 to 100% (play-mode.js zmienia
 *   wtedy stworka, K-3, a suwak pokazuje wielkość z silnika przez setScale);
 *   onSay — wiadomość napisana do gościa (E20-09): play-mode.js wysyła ją i mówi, czy poszła; followHead — położenie głowy
 *   stworka w jego polu, za którym idzie dymek;
 *   canMute — przeglądarka ma dźwięk, więc nagłówek panelu ma przycisk wyciszenia (E8-03); onMute — jego
 *   kliknięcie: true — wycisz, false — przywróć dźwięk (play-mode.js zmienia dźwięk i pokazuje go przez setMuted)
 * @returns {{
 *   setStatus: (state: string, label?: string) => void,
 *   setRoom: (room: { code: string, link: string } | null) => void,
 *   setRoomVisible: (visible: boolean) => void,
 *   setCreatureVisible: (visible: boolean) => void,
 *   setBehavior: (name: string) => void,
 *   setControl: (control: { available: boolean, granted: boolean }) => void,
 *   setScale: (scale: { value: number, min: number, max: number }) => void,
 *   setMuted: (muted: boolean) => void,
 *   showSpeech: (text: string) => void,
 *   creatureMount: HTMLElement,
 *   showNotice: ReturnType<typeof createNotice>['show'],
 *   hideNotice: () => void,
 *   focus: () => void,
 *   destroy: () => void,
 * }} komunikat o połączeniu stoi w panelu pod stanem, którego dotyczy; setRoomVisible(false) chowa
 *   dane pokoju (kod, QR, link), gdy pokoju nie ma i nie będzie bez działania użytkownika;
 *   creatureMount — kontener sceny stworka (K-3), setCreatureVisible przełącza kartkę ↔ stworka
 *   (z panelem trybów); setBehavior — zachowanie, w którym stworek jest (wciśnięty przycisk);
 *   setControl — stery (E6-07): available — jest połączony gość, któremu można je oddać, granted — steruje
 *   gość (przyciski zachowań i szturchnięcia wyłączone, wciśnięty zostaje bieżący tryb); setScale — wielkość
 *   stworka z silnika i jej zakres dla tego rysunku i sceny (suwak i podpis w procentach); setMuted — dźwięk
 *   ekranu wyciszony albo nie (wciśnięty przycisk wyciszenia); showSpeech — wiadomość do pokazania w dymku
 */
export function createHostView(
  container,
  {
    drawing,
    behaviors = [],
    onAnimate,
    onBehavior,
    onPoke,
    onPoint,
    onPointGone,
    onControl,
    onScale,
    onSay = () => false,
    followHead = () => () => {},
    canMute = false,
    onMute,
  },
) {
  const view = document.createElement('section');
  view.className = 'host';
  view.setAttribute('aria-label', t('host.view'));
  // Napisy ze słownika (D-33): czysty tekst bez znaczników, więc wolno je wpisać w szablon.
  view.innerHTML = `
    <div class="host__scene" role="img" aria-label="${t('host.stage')}"></div>
    <div class="host__side">
      <aside class="host__panel">
        <header class="host__panel-header">
          <h1 class="host__title" tabindex="-1">Live Creature</h1>
          <div class="host__status"></div>
        </header>
      </aside>
      <div class="host__modes" id="host-modes" hidden>
        <div class="host__mode-group host__control" role="group" aria-labelledby="host-control-label">
          <span id="host-control-label" class="host__mode-label">${t('controls.title')}</span>
          <div class="host__mode-buttons">
            <button type="button" class="mode-button host__control-mode" data-steer="host" aria-pressed="true">${t('controls.host')}</button>
            <button type="button" class="mode-button host__control-mode" data-steer="guest" aria-pressed="false" disabled>${t('controls.guest')}</button>
          </div>
        </div>
        <div class="host__mode-group" role="group" aria-labelledby="host-behavior-label">
          <span id="host-behavior-label" class="host__mode-label">${t('behavior.title')}</span>
          <div class="host__mode-buttons host__behavior"></div>
        </div>
        <div class="host__mode-group host__poke" role="group" aria-labelledby="host-poke-label">
          <span id="host-poke-label" class="host__mode-label">${t('poke.title')}</span>
          <div class="host__mode-buttons host__poke-buttons"></div>
        </div>
        <div class="host__mode-group host__size">
          <label class="host__mode-label" for="host-size">${t('host.size')}</label>
          <div class="host__size-control">
            <input type="range" id="host-size" class="host__size-slider" step="1">
            <span class="host__size-value" aria-hidden="true"></span>
          </div>
        </div>
      </div>
    </div>
    <div class="host__stage" hidden>
      <div class="host__sheet">
        <p class="host__sheet-hint">${t('host.sheetHint')}</p>
      </div>
    </div>
    <div class="host__creature creature-scene" role="img" aria-label="${t('host.creatureLabel')}" hidden></div>
    <div class="host__actions">
      <button type="button" class="button button--primary host__animate" disabled
        aria-describedby="host-animate-hint">${t('host.animate')}</button>
      <p id="host-animate-hint" class="host__hint">${t('host.animateWaiting')}</p>
    </div>`;

  const panel = view.querySelector('.host__panel');
  const notice = createNotice();
  const roomPanel = createRoomPanel();
  panel.append(notice.element, roomPanel.element);
  const status = createStatusIndicator('host');
  view.querySelector('.host__status').append(status.element);
  // Pełny ekran (E20-05) i wyciszenie (E8-03) tuż przed stanem połączenia: nagłówek panelu to odpowiednik paska gościa.
  const fullscreen = createFullscreenButton({ className: 'host__fullscreen' });
  const mute = canMute ? createMuteButton({ className: 'host__mute', onToggle: (muted) => onMute?.(muted) }) : null;
  view.querySelector('.host__status').before(fullscreen.element, ...(mute ? [mute.element] : []));
  container.append(view);

  const title = view.querySelector('.host__title');

  // Te same kreski co u gościa: kolor tuszu z motywu, a grubość każdej kreski z rysunku (K-1) — na większej
  // kartce hosta kreska jest proporcjonalnie tak samo gruba jak u gościa.
  const strokeStyle = {
    color: getComputedStyle(view).getPropertyValue('--ink').trim(),
    roleColors: APP_CONFIG.creatureRoleColors,
  };
  const stage = view.querySelector('.host__stage');
  const sheetHint = view.querySelector('.host__sheet-hint');
  const sheet = createCanvas(view.querySelector('.host__sheet'), {
    label: t('host.sheetLabel'),
    draw: (ctx, size) => drawStrokes(ctx, drawing, size, strokeStyle),
  });

  // Pole stworka i OŻYW: kartka i stworek dzielą jedno pole siatki, widać dokładnie jedno z nich.
  const creatureMount = view.querySelector('.host__creature');
  const animateButton = view.querySelector('.host__animate');
  const animateHint = view.querySelector('.host__hint');
  let creatureShown = false;
  let stageReady = false; // kartka ma sens dopiero od pierwszej migawki gościa (proporcje, D-14)
  const showStage = () => {
    stage.hidden = creatureShown || !stageReady;
  };

  // Podpowiedź tylko na pustej kartce; atrybut zmieniany tylko przy zmianie stanu, nie przy każdym punkcie.
  let shownEmpty = null;
  const showEmptiness = () => {
    if (drawing.isEmpty === shownEmpty) return;
    shownEmpty = drawing.isEmpty;
    sheetHint.hidden = !shownEmpty;
  };

  // OŻYW i jego podpowiedź idą za stanem rysunku i stworka; tekst zmieniany tylko przy zmianie
  // stanu, nie przy każdym punkcie kreski. Przy widocznym stworku tekst stoi także po „Wyczyść”
  // u gościa: na wąskim ekranie krótszy tekst to wiersz mniej, a pole stworka rosłoby i malało
  // razem z kartką gościa (stworek w innej skali przy każdym czyszczeniu). Z tego samego powodu
  // podpowiedź przy stworku ma dwa warianty w jednej komórce siatki (E6-07: steruje host albo gość) —
  // widać jeden, a miejsce zajmuje dłuższy, więc oddanie sterów nie zmienia rozmiaru pola stworka.
  let animateState = '';
  let guestSteers = false;
  const hintVariant = (text) => {
    const span = document.createElement('span');
    span.textContent = text;
    return span;
  };
  const hostSteersHint = hintVariant(t('host.hostSteers', { animate: t('host.animate') }));
  const guestSteersHint = hintVariant(t('host.guestSteers', { animate: t('host.animate') }));
  // Same znaki gotowych oczu to jeszcze nie stworek (D-34).
  const canAnimate = () => drawing.strokes.some(isInk);
  // Rysunek bez oczu też ożywa: podpowiedź tylko o tym mówi, póki gość może je jeszcze dorysować (D-34).
  const readyHint = () => (hasEyes(drawing.strokes) ? 'host.animateReady' : 'host.animateNoEyes');
  const showAnimateState = () => {
    const ready = canAnimate();
    const hint = ready ? readyHint() : 'host.animateWaiting';
    const next = `${hint}|${creatureShown}|${guestSteers}`;
    if (next === animateState) return;
    animateState = next;
    animateButton.disabled = !ready;
    if (!creatureShown) {
      animateHint.textContent = t(hint);
      return;
    }
    if (hostSteersHint.parentNode !== animateHint) animateHint.replaceChildren(hostSteersHint, guestSteersHint);
    hostSteersHint.classList.toggle('host__hint-off', guestSteers);
    guestSteersHint.classList.toggle('host__hint-off', !guestSteers);
  };
  animateButton.addEventListener('click', () => {
    if (canAnimate()) onAnimate?.();
  });

  // Panel trybów (E6-05, D-06), widoczny tylko przy stworku. Wciśnięty przycisk zachowania to tryb,
  // w którym stworek naprawdę jest: kliknięcie tylko prosi play-mode.js o zmianę, a przycisk przełącza
  // dopiero setBehavior z trybem ogłoszonym przez silnik (K-3) — tryb, który nie wszedł, albo powrót
  // do spoczynku po błędzie widać w panelu tak, jak na scenie.
  const modes = view.querySelector('.host__modes');
  const behaviorButtons = behaviors.map((name) =>
    createModeButton({ className: 'host__behavior-mode', key: 'behavior', value: name, label: behaviorLabel(name) }),
  );
  view.querySelector('.host__behavior').append(...behaviorButtons);
  const onBehaviorClick = (event) => onBehavior?.(event.currentTarget.dataset.behavior);
  for (const button of behaviorButtons) button.addEventListener('click', onBehaviorClick);

  // Tryb szturchnięcia (D-20) w panelu trybów (POKE_MODES: `push` — domyślny, `spring`). Wybór należy
  // do widoku i zostaje przy kolejnym OŻYW.
  let pokeMode = POKE_MODES[0].mode;
  const pokeButtons = POKE_MODES.map(({ mode, label }) =>
    createModeButton({ className: 'host__poke-mode', key: 'mode', value: mode, label: t(label), pressed: mode === pokeMode }),
  );
  view.querySelector('.host__poke-buttons').append(...pokeButtons);
  const onPokeMode = (event) => {
    pokeMode = event.currentTarget.dataset.mode;
    pressMode(pokeButtons, 'mode', pokeMode);
  };
  for (const button of pokeButtons) button.addEventListener('click', onPokeMode);

  // Stery (E6-07, D-21): para przycisków jak pozostałe grupy panelu — wciśnięty mówi, kto steruje.
  // Kliknięcie tylko prosi play-mode.js o zmianę; przyciski przełącza dopiero setControl, bo stery zależą
  // też od połączenia (rozłączenie i nowy gość oddają je hostowi). „gość” jest czynny tylko przy
  // połączonym gościu; przy sterach u gościa przyciski zachowań i szturchnięcia są wyłączone, a tryb
  // wybrany przez gościa i tak widać jako wciśnięty.
  const controlButtons = [...view.querySelectorAll('.host__control-mode')];
  const guestControlButton = view.querySelector('.host__control-mode[data-steer=guest]');
  const onControlClick = (event) => onControl?.(event.currentTarget.dataset.steer === 'guest');
  for (const button of controlButtons) button.addEventListener('click', onControlClick);

  // Wielkość stworka (E8-05, decyzja użytkownika 2026-12-12): suwak w pełnych procentach wielkości z rysunku, od
  // najmniejszej do największej, w której stworek z tego rysunku mieści się w scenie — zakres i wielkość podaje
  // silnik przez play-mode.js (setScale), więc suwak pokazuje wielkość, w którą stworek naprawdę idzie. Przesuwanie od razu
  // zmienia stworka, także przy sterach u gościa: wielkość ustawia tylko host.
  const sizeSlider = view.querySelector('.host__size-slider');
  const sizeValue = view.querySelector('.host__size-value');
  const onSizeInput = () => onScale?.(Number(sizeSlider.value) / 100);
  sizeSlider.addEventListener('input', onSizeInput);

  // Panel wysuwany (E8-03): na telefonie uchwyt „Tryby” stoi w lewym górnym rogu pola stworka — w kolejności
  // czytania po polu, a przed OŻYW — a wybór sterów, zachowania albo szturchnięcia od razu działa i zamyka panel.
  // Suwak wielkości panelu nie zamyka (E8-05): to nie wybór jednej opcji — wielkość dobiera się kilkoma ruchami.
  // Na komputerze uchwytu nie ma, a panel stoi pod panelem pokoju jak dotąd.
  const drawer = createDrawer({
    root: view,
    panel: modes,
    title: t('host.modes'),
    className: 'host__drawer-handle',
    choices: '.mode-button',
  });
  // Wiadomość do gościa (E20-09): pod uchwytem, bo to też sterowanie stworkiem — tyle że do ręki jednym stuknięciem.
  const messageBox = createMessageBox(view, { onSend: onSay });
  const corner = document.createElement('div');
  corner.className = 'creature-corner';
  corner.append(drawer.handle, messageBox.button);
  creatureMount.after(corner);
  let guestPresent = false;
  const showMessageButton = () =>
    messageBox.setAvailable({ visible: creatureShown && !guestSteers, enabled: guestPresent });

  // Prośba o obrót telefonu (E18-05) leży na polu stworka i jego uchwycie; panel pokoju i OŻYW zostają pod ręką.
  const landscape = createLandscape();
  const rotatePrompt = createRotatePrompt({ className: 'rotate--creature', text: t('rotate.creature'), landscape });
  rotatePrompt.hidden = true;
  const speech = createSpeechBubble({ className: 'host__speech', scene: creatureMount, followHead });
  corner.after(rotatePrompt, speech.element);

  // Stuknięcie w pole stworka (E6-00): widok podaje tylko miejsce na ekranie i tryb, a trafienie
  // i szturchnięcie liczy silnik. Wciśnięcie, nie kliknięcie: stworek reaguje od razu, także
  // na palec przytrzymany dłużej. Główny przycisk: lewy myszy, palec albo czubek pióra.
  const onCreaturePointer = (event) => {
    if (event.button === 0) onPoke?.(event.clientX, event.clientY, pokeMode);
  };
  creatureMount.addEventListener('pointerdown', onCreaturePointer);

  // Punkt wskazany nad polem stworka (E6-05, D-06): kursor myszy bez wciskania albo palec w czasie
  // dotyku — play-mode.js robi z niego wejście 'point' trybów (K-3), za którym idzie podążanie (E6-03).
  // Zejście kursora z pola i oderwanie palca (po pointerup dotyku przychodzi pointerleave) albo
  // przerwany dotyk kasują punkt. Liczy się główny wskaźnik: drugi palec nie przestawia punktu.
  const onPointerAt = (event) => {
    if (event.isPrimary) onPoint?.(event.clientX, event.clientY);
  };
  const onPointerGone = (event) => {
    if (event.isPrimary) onPointGone?.();
  };
  creatureMount.addEventListener('pointerdown', onPointerAt);
  creatureMount.addEventListener('pointermove', onPointerAt);
  creatureMount.addEventListener('pointerleave', onPointerGone);
  creatureMount.addEventListener('pointercancel', onPointerGone);
  // Host na telefonie (P12) — jak kartka gościa (drawing/input.js): bez menu kontekstowego, które przy
  // przytrzymanym palcu anuluje wskaźnik, i bez gestów przeglądarki na polu stworka — sam touch-action: none
  // nie wystarcza: szybkie przeciągnięcie Chrome bierze za przewijanie z rozpędem, a następne stuknięcie
  // (np. w przycisk trybu) za zatrzymanie rozpędu, bez kliknięcia. Odrzucenie wymaga nasłuchu niepasywnego.
  const preventDefault = (event) => event.preventDefault();
  creatureMount.addEventListener('contextmenu', preventDefault);
  creatureMount.addEventListener('touchstart', preventDefault, { passive: false });

  // Rysunek hosta zmienia tylko sieć: migawka (`load`) niesie kartkę gościa, zmiany — kreski.
  const unsubscribe = drawing.subscribe((change) => {
    if (change.type === 'load') {
      view.style.setProperty('--sheet-aspect', String(drawing.width / drawing.height));
      stageReady = true;
      showStage();
    }
    showEmptiness();
    showAnimateState();
    sheet.requestRedraw();
  });
  showEmptiness();
  showAnimateState();

  return {
    setStatus: status.set,
    setRoom: roomPanel.setRoom,
    setRoomVisible: (visible) => {
      roomPanel.element.hidden = !visible;
    },
    setCreatureVisible: (visible) => {
      creatureShown = visible;
      view.classList.toggle('host--live', visible);
      creatureMount.hidden = !visible;
      rotatePrompt.hidden = !visible;
      drawer.setAvailable(visible); // stery, zachowanie i szturchnięcie mają sens tylko przy stworku
      showMessageButton();
      speech.refresh();
      showStage();
      animateState = ''; // wymuś odświeżenie podpowiedzi OŻYW
      showAnimateState();
    },
    setBehavior: (name) => pressMode(behaviorButtons, 'behavior', name),
    setControl: ({ available, granted }) => {
      guestSteers = granted;
      guestPresent = available;
      showMessageButton();
      pressMode(controlButtons, 'steer', granted ? 'guest' : 'host');
      guestControlButton.disabled = !available;
      for (const button of [...behaviorButtons, ...pokeButtons]) button.disabled = granted;
      showAnimateState();
    },
    setScale: ({ value, min, max }) => {
      // Granica silnika w pełnych procentach (np. 125,9% → 126): wartość ponad nią silnik i tak przytnie, a suwak
      // dojdzie wtedy do końca. Zapis bez zmiany wartości pomijamy — nie przeszkadza w przeciąganiu.
      const percent = String(Math.round(value * 100));
      sizeSlider.min = String(Math.round(min * 100));
      sizeSlider.max = String(Math.round(max * 100));
      if (sizeSlider.value !== percent) sizeSlider.value = percent;
      sizeSlider.setAttribute('aria-valuetext', `${percent}%`);
      sizeValue.textContent = `${percent}%`;
    },
    setMuted: (muted) => mute?.set(muted),
    showSpeech: speech.say,
    creatureMount,
    showNotice: notice.show,
    hideNotice: notice.hide,
    focus: () => title.focus(),
    destroy() {
      unsubscribe();
      creatureMount.removeEventListener('pointerdown', onCreaturePointer);
      creatureMount.removeEventListener('pointerdown', onPointerAt);
      creatureMount.removeEventListener('pointermove', onPointerAt);
      creatureMount.removeEventListener('pointerleave', onPointerGone);
      creatureMount.removeEventListener('pointercancel', onPointerGone);
      creatureMount.removeEventListener('contextmenu', preventDefault);
      creatureMount.removeEventListener('touchstart', preventDefault);
      for (const button of behaviorButtons) button.removeEventListener('click', onBehaviorClick);
      for (const button of pokeButtons) button.removeEventListener('click', onPokeMode);
      for (const button of controlButtons) button.removeEventListener('click', onControlClick);
      sizeSlider.removeEventListener('input', onSizeInput);
      drawer.destroy();
      messageBox.destroy();
      speech.destroy();
      if (!landscape.release()) fullscreen.leave(); // jak u gościa: następny ekran zaczyna w zwykłym oknie
      fullscreen.destroy();
      mute?.destroy();
      sheet.destroy();
      roomPanel.destroy();
      view.remove();
    },
  };
}
