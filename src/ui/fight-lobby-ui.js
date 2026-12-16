// Poczekalnia Pojedynku (E10-05): widoki hosta i gościa z pokojem i stanem połączenia oraz miejscem na kartkę
// zawodnika i arenę, które wypełnią etapy 13–16 (§3.6). Układ i klasy jak w widokach Zabawy (host.css, guest.css):
// panel pokoju hosta, pasek gościa, stan i komunikat wyglądają w obu trybach tak samo, a scenariusze czytają je tymi
// samymi selektorami. Własne są tylko miejsca poczekalni (fight.css).

import { t } from '../i18n/i18n.js';
import { createRoomPanel } from './room-ui.js';
import { createNotice, createStatusIndicator } from './status-ui.js';

// Miejsca poczekalni: kartka zawodnika (rysunek — E15) i arena (walka — E16); na razie tytuł i zdanie, co tam będzie.
// Napisy ze słownika (D-33) to czysty tekst bez znaczników, więc wolno je wpisać w szablon.
function createPlaces() {
  const places = document.createElement('div');
  places.className = 'lobby';
  places.innerHTML = `
    <section class="lobby__place lobby__fighter" aria-labelledby="lobby-fighter-title">
      <h2 class="lobby__title" id="lobby-fighter-title">${t('duel.fighter')}</h2>
      <p class="lobby__hint">${t('duel.fighterHint')}</p>
    </section>
    <section class="lobby__place lobby__arena" aria-labelledby="lobby-arena-title">
      <h2 class="lobby__title" id="lobby-arena-title">${t('duel.arena')}</h2>
      <p class="lobby__hint">${t('duel.arenaHint')}</p>
    </section>`;
  return places;
}

/**
 * Poczekalnia hosta: panel pokoju jak w Zabawie (tytuł trybu, stan, komunikat, kod, QR i link), a obok miejsca
 * poczekalni.
 * @param {HTMLElement} container
 * @returns {{
 *   setStatus: (state: string, label?: string) => void,
 *   setRoom: (room: { code: string, link: string } | null) => void,
 *   setRoomVisible: (visible: boolean) => void,
 *   showNotice: ReturnType<typeof createNotice>['show'],
 *   hideNotice: () => void,
 *   focus: () => void,
 *   destroy: () => void,
 * }} jak w widoku hosta Zabawy (host-ui.js): setRoomVisible(false) chowa kod, QR i link, gdy pokoju nie ma
 */
export function createLobbyHostView(container) {
  const view = document.createElement('section');
  view.className = 'host host--lobby';
  view.setAttribute('aria-label', t('host.view'));
  view.innerHTML = `
    <div class="host__scene" aria-hidden="true"></div>
    <div class="host__side">
      <aside class="host__panel">
        <header class="host__panel-header">
          <h1 class="host__title" tabindex="-1">${t('duel.title')}</h1>
          <div class="host__status"></div>
        </header>
      </aside>
    </div>`;
  const notice = createNotice();
  const roomPanel = createRoomPanel();
  view.querySelector('.host__panel').append(notice.element, roomPanel.element);
  const status = createStatusIndicator('host');
  view.querySelector('.host__status').append(status.element);
  view.append(createPlaces());
  container.append(view);
  const title = view.querySelector('.host__title');

  return {
    setStatus: status.set,
    setRoom: roomPanel.setRoom,
    setRoomVisible: (visible) => {
      roomPanel.element.hidden = !visible;
    },
    showNotice: notice.show,
    hideNotice: notice.hide,
    focus: () => title.focus(),
    destroy() {
      roomPanel.destroy();
      view.remove();
    },
  };
}

/**
 * Poczekalnia gościa: pasek jak w Zabawie i w widoku dołączania (kod pokoju i stan), komunikat pod nim, a niżej
 * miejsca poczekalni.
 * @param {HTMLElement} container
 * @param {{ roomCode: string }} options roomCode — poprawny kod pokoju
 * @returns {{
 *   setStatus: (state: string, label?: string) => void,
 *   showNotice: ReturnType<typeof createNotice>['show'],
 *   hideNotice: () => void,
 *   destroy: () => void,
 * }}
 */
export function createLobbyGuestView(container, { roomCode }) {
  const view = document.createElement('section');
  view.className = 'guest guest--lobby';
  view.setAttribute('aria-label', t('guest.view'));
  view.innerHTML = `
    <header class="guest__bar">
      <p class="guest__room"><span class="guest__room-label">${t('guest.room')} </span><strong class="guest__code"></strong></p>
      <div class="guest__status"></div>
    </header>
    <div class="guest__stage"></div>`;
  // Kod pochodzi z adresu, więc trafia na stronę wyłącznie jako tekst.
  view.querySelector('.guest__code').textContent = roomCode;
  const status = createStatusIndicator('guest');
  view.querySelector('.guest__status').append(status.element);
  const notice = createNotice();
  notice.element.classList.add('guest__notice');
  view.querySelector('.guest__bar').after(notice.element);
  view.querySelector('.guest__stage').append(createPlaces());
  container.append(view);

  return {
    setStatus: status.set,
    showNotice: notice.show,
    hideNotice: notice.hide,
    destroy() {
      view.remove();
    },
  };
}
