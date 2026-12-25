// Poczekalnia Pojedynku (E10-05): widoki hosta i gościa z pokojem, stanem połączenia i tą samą kartką zawodnika z paletą
// części (E15); rysunku przeciwnika nie widzi żadna strona (D-37). Układ i klasy jak w widokach Zabawy (host.css,
// guest.css): panel pokoju hosta, pasek gościa, stan i komunikat wyglądają w obu trybach tak samo, a scenariusze czytają
// je tymi samymi selektorami. Własne są kartka hosta obok panelu i paleta, na komputerze pod panelem (fight.css).

import { t } from '../i18n/i18n.js';
import { createFighterSheet } from './fighter-sheet-ui.js';
import { createFullscreenButton } from './fullscreen-button.js';
import { createRoomPanel } from './room-ui.js';
import { createNotice, createStatusIndicator } from './status-ui.js';

/**
 * To, co kartka zawodnika bierze z trybu (fight-mode.js) — opis przy createFighterSheet.
 * @typedef {Pick<Parameters<typeof createFighterSheet>[0], 'drawing' | 'preview' | 'loadPick' | 'onReady'>} FighterOptions
 */

// Co robi połączony przeciwnik — w miejscu napisu „połączono”, który nic więcej już nie mówi.
const OPPONENT = Object.freeze({ drawing: 'duel.opponent.drawing', ready: 'duel.opponent.ready' });

/**
 * Wskaźnik stanu poczekalni: stan połączenia, a gdy przeciwnik jest — co robi. Napis podany przez app.js (droga
 * połączenia w trybie diagnostycznym) ma pierwszeństwo.
 * @param {'host' | 'guest'} role
 */
function createLobbyStatus(role) {
  const indicator = createStatusIndicator(role);
  let connection = { state: 'idle', label: '' };
  let opponent = 'absent';
  const show = () => {
    const { state, label } = connection;
    const doing = state === 'connected' && Object.hasOwn(OPPONENT, opponent) ? t(OPPONENT[opponent]) : '';
    indicator.set(state, label || doing);
  };
  return {
    element: indicator.element,
    set(state, label = '') {
      connection = { state, label };
      show();
    },
    showOpponent(next) {
      if (next === opponent) return;
      opponent = next;
      show();
    },
  };
}

/**
 * Poczekalnia hosta: panel pokoju jak w Zabawie (tytuł trybu, stan, komunikat, kod, QR i link), a obok kartka, na której
 * host rysuje swojego zawodnika. Pod pokojem jest wejście do meczu z botem: na gościa można poczekać, grając.
 * @param {HTMLElement} container
 * @param {{ onFightBot: () => Promise<void> } & FighterOptions} options onFightBot — „Fight a bot”; do końca obietnicy
 *   przycisk nie działa drugi raz
 * @returns {{
 *   setStatus: (state: string, label?: string) => void,
 *   setRoom: (room: { code: string, link: string } | null) => void,
 *   setRoomVisible: (visible: boolean) => void,
 *   showNotice: ReturnType<typeof createNotice>['show'],
 *   hideNotice: () => void,
 *   focus: () => void,
 *   showLobby: ReturnType<typeof createFighterSheet>['showLobby'],
 *   showLeft: () => void,
 *   setCovered: (covered: boolean) => void,
 *   showLoadFailed: () => void,
 *   destroy: () => void,
 * }} jak w widoku hosta Zabawy (host-ui.js): setRoomVisible(false) chowa kod, QR i link, gdy pokoju nie ma;
 *   showLobby — własna gotowość i stan przeciwnika; showLeft — przeciwnik wyszedł z walki; setCovered — poczekalnię
 *   zakrywa arena, więc nie łapie fokusu ani klawiszy; po meczu z botem fokus wraca na „Fight a bot”; showLoadFailed —
 *   mecz się nie wczytał
 */
export function createLobbyHostView(container, { onFightBot, ...options }) {
  const view = document.createElement('section');
  view.className = 'host host--lobby';
  view.setAttribute('aria-label', t('host.view'));
  // Napisy ze słownika (D-33) to czysty tekst bez znaczników, więc wolno je wpisać w szablon.
  view.innerHTML = `
    <div class="host__scene" aria-hidden="true"></div>
    <div class="host__side">
      <aside class="host__panel">
        <header class="host__panel-header">
          <h1 class="host__title" tabindex="-1">${t('duel.title')}</h1>
          <div class="host__status"></div>
        </header>
      </aside>
    </div>
    <div class="lobby">
      <div class="lobby__stage"></div>
      <div class="lobby__tools" role="toolbar" aria-label="${t('guest.tools')}"></div>
    </div>`;
  const notice = createNotice();
  const roomPanel = createRoomPanel({ whenFree: (change) => fighter.whenFree('fold', change) });
  // Wejście do meczu z botem ma dwa miejsca, a style pokazują jedno: pod pokojem albo — na telefonie w pionie, gdzie panel
  // jest niski i się przewija — obok „Gotowy”.
  const botButtons = ['lobby__bot lobby__bot--panel', 'lobby__bot lobby__bot--tools'].map((className) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `button ${className}`;
    button.textContent = t('bot.title');
    return button;
  });
  view.querySelector('.host__panel').append(notice.element, roomPanel.element, botButtons[0]);
  const status = createLobbyStatus('host');
  view.querySelector('.host__status').append(status.element);
  const fullscreen = createFullscreenButton({ className: 'host__fullscreen' });
  view.querySelector('.host__status').before(fullscreen.element);
  container.append(view);
  const title = view.querySelector('.host__title');
  const fighter = createFighterSheet({
    view,
    stage: view.querySelector('.lobby__stage'),
    tools: view.querySelector('.lobby__tools'),
    ...options,
  });
  view.querySelector('.lobby__tools').append(botButtons[1]);
  const setBotDisabled = (disabled) => {
    for (const button of botButtons) button.disabled = disabled;
  };
  const openBot = async () => {
    setBotDisabled(true);
    try {
      await onFightBot();
    } finally {
      setBotDisabled(false);
      for (const button of botButtons) button.focus(); // schowany fokusu nie przyjmie
    }
  };
  // Drugi palec może właśnie rysować: walczy postać ze skończoną kreską.
  for (const button of botButtons) button.addEventListener('click', () => fighter.whenFree('bot', openBot));

  return {
    setStatus: status.set,
    // Na telefonie w pionie panel stoi nad kartką, więc wszystko, co zmienia jego wysokość, czeka na koniec kreski.
    setRoom: (room) => fighter.whenFree('room', () => roomPanel.setRoom(room)),
    setRoomVisible: (visible) =>
      fighter.whenFree('room-visible', () => {
        roomPanel.element.hidden = !visible;
      }),
    showNotice: (content) => fighter.whenFree('notice', () => notice.show(content)),
    hideNotice: () => fighter.whenFree('notice', () => notice.hide()),
    focus: () => title.focus(),
    showLobby(state) {
      status.showOpponent(state.opponent);
      fighter.showLobby(state);
    },
    showLeft: fighter.showLeft,
    setCovered: (covered) => {
      view.inert = covered;
    },
    showLoadFailed: () =>
      fighter.whenFree('notice', () => notice.show({ title: t('notice.mode-load.title'), text: t('notice.mode-load.text') })),
    destroy() {
      fullscreen.leave(); // następny ekran zaczyna w zwykłym oknie
      fullscreen.destroy();
      fighter.destroy();
      roomPanel.destroy();
      view.remove();
    },
  };
}

/**
 * Poczekalnia gościa: pasek jak w Zabawie i w widoku dołączania (kod pokoju i stan), komunikat pod nim, a niżej
 * kartka zawodnika z paletą części i narzędziami.
 * @param {HTMLElement} container
 * @param {{ roomCode: string } & FighterOptions} options roomCode — poprawny kod pokoju
 * @returns {{
 *   setStatus: (state: string, label?: string) => void,
 *   showNotice: ReturnType<typeof createNotice>['show'],
 *   hideNotice: () => void,
 *   showLobby: ReturnType<typeof createFighterSheet>['showLobby'],
 *   showRefused: () => void,
 *   showLeft: () => void,
 *   setCovered: (covered: boolean) => void,
 *   showLoadFailed: () => void,
 *   showOtherVersion: () => void,
 *   destroy: () => void,
 * }} showRefused — host odrzucił zawodnika, więc kartka mówi dlaczego; showOtherVersion — host ma inną wersję gry, więc
 *   meczu nie da się tu pokazać; reszta jak u hosta
 */
export function createLobbyGuestView(container, { roomCode, ...options }) {
  const view = document.createElement('section');
  view.className = 'guest guest--lobby';
  view.setAttribute('aria-label', t('guest.view'));
  view.innerHTML = `
    <header class="guest__bar">
      <p class="guest__room"><span class="guest__room-label">${t('guest.room')} </span><strong class="guest__code"></strong></p>
      <div class="guest__status"></div>
    </header>
    <div class="guest__stage"></div>
    <div class="guest__tools" role="toolbar" aria-label="${t('guest.tools')}"></div>`;
  // Kod pochodzi z adresu, więc trafia na stronę wyłącznie jako tekst.
  view.querySelector('.guest__code').textContent = roomCode;
  const status = createLobbyStatus('guest');
  view.querySelector('.guest__status').append(status.element);
  const fullscreen = createFullscreenButton({ className: 'guest__fullscreen' });
  view.querySelector('.guest__room').after(fullscreen.element);
  const notice = createNotice();
  notice.element.classList.add('guest__notice');
  view.querySelector('.guest__bar').after(notice.element);
  container.append(view);
  const fighter = createFighterSheet({
    view,
    stage: view.querySelector('.guest__stage'),
    tools: view.querySelector('.guest__tools'),
    ...options,
  });

  return {
    setStatus: status.set,
    // Komunikat ma własny rząd nad kartką, więc przesuwa ją — w trakcie kreski czeka na jej koniec (jak w guest-ui.js).
    showNotice: (content) => fighter.whenFree('notice', () => notice.show(content)),
    hideNotice: () => fighter.whenFree('notice', () => notice.hide()),
    showLobby(state) {
      status.showOpponent(state.opponent);
      fighter.showLobby(state);
    },
    showRefused: fighter.showRefused,
    showLeft: fighter.showLeft,
    setCovered: (covered) => {
      view.inert = covered;
    },
    showLoadFailed: () =>
      fighter.whenFree('notice', () => notice.show({ title: t('notice.mode-load.title'), text: t('notice.mode-load.text') })),
    showOtherVersion: () =>
      fighter.whenFree('notice', () => notice.show({ title: t('notice.protocol.title'), text: t('notice.protocol.text') })),
    destroy() {
      fullscreen.leave();
      fullscreen.destroy();
      fighter.destroy();
      view.remove();
    },
  };
}
