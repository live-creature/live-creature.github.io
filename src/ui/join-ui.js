// Widok dołączania gościa (E10-03): kod pokoju, stan połączenia i komunikat, zanim gość pozna tryb pokoju. Gość bez
// trybu w adresie (wpisany kod, link sprzed E10) nie wie, czy pokój to Zabawa, czy Pojedynek — tryb przychodzi
// dopiero w powitaniu hosta (K-2) — więc zamiast kartki trybu, który mógłby się okazać inny, widzi ten widok;
// po powitaniu zastępuje go ekran trybu (app.js). Układ i klasy jak w widoku gościa (guest.css), więc pasek,
// stan i komunikat wyglądają tak samo przed powitaniem i po nim.

import { t } from '../i18n/i18n.js';
import { createNotice, createStatusIndicator } from './status-ui.js';

/**
 * @param {HTMLElement} container
 * @param {{ roomCode: string }} options roomCode — poprawny kod pokoju
 * @returns {{
 *   setStatus: (state: string, label?: string) => void,
 *   showNotice: ReturnType<typeof createNotice>['show'],
 *   hideNotice: () => void,
 *   destroy: () => void,
 * }}
 */
export function createJoinView(container, { roomCode }) {
  const view = document.createElement('section');
  view.className = 'guest guest--joining';
  view.setAttribute('aria-label', t('guest.view'));
  // Napisy ze słownika (D-33): czysty tekst bez znaczników, więc wolno je wpisać w szablon.
  view.innerHTML = `
    <header class="guest__bar">
      <p class="guest__room"><span class="guest__room-label">${t('guest.room')} </span><strong class="guest__code"></strong></p>
      <div class="guest__status"></div>
    </header>
    <div class="guest__stage">
      <p class="guest__joining">${t('join.hint')}</p>
    </div>`;
  // Kod pochodzi z adresu, więc trafia na stronę wyłącznie jako tekst.
  view.querySelector('.guest__code').textContent = roomCode;
  const status = createStatusIndicator('guest');
  view.querySelector('.guest__status').append(status.element);
  const notice = createNotice();
  notice.element.classList.add('guest__notice');
  view.querySelector('.guest__bar').after(notice.element);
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
