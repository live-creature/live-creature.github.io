// Pisanie wiadomości do drugiej osoby (D-47, E20-09): przycisk na polu stworka i okienko z polem tekstowym. Pisze ten, kto ma
// stery — kiedy przycisk widać, mówi widok. Enter zaczyna nową linię, czyli następny dymek, więc wysyła tylko „Send”.
// Okienko to natywny <dialog> przy górnej krawędzi ekranu: na telefonie dół zajmuje klawiatura.

import { APP_CONFIG } from '../config/app-config.js';
import { t } from '../i18n/i18n.js';
import { cleanSpeech } from '../utils/speech.js';

/**
 * @param {HTMLElement} container widok, w którym staje okienko
 * @param {{ onSend: (text: string) => boolean }} options onSend — wiadomość do wysłania; false, gdy nie poszła: tekst zostaje
 * @returns {{
 *   button: HTMLButtonElement,
 *   setAvailable: (available: { visible: boolean, enabled: boolean }) => void,
 *   destroy: () => void,
 * }} button — do wstawienia w układ widoku; setAvailable: visible — ta osoba może pisać (schowanie zamyka okienko, a tekst
 *   czeka w nim na powrót sterów), enabled — jest do kogo
 */
export function createMessageBox(container, { onSend }) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'button button--small message-open';
  button.hidden = true;
  button.innerHTML = `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="M12 4c5 0 8.5 3 8.5 7s-3.5 7-8.5 7c-1.1 0-2.1-.1-3-.4L4.5 20l1-3.6C4.2 15 3.5 13.1 3.5 11c0-4 3.5-7 8.5-7z" />
    </svg>${t('message.open')}`;

  const dialog = document.createElement('dialog');
  dialog.className = 'message';
  dialog.setAttribute('aria-labelledby', 'message-title');
  // Napisy ze słownika (D-33): czysty tekst bez znaczników, więc wolno je wpisać w szablon.
  dialog.innerHTML = `
    <form class="message__body">
      <h2 class="message__title" id="message-title">${t('message.open')}</h2>
      <button type="button" class="button button--small message__close" aria-label="${t('drawer.close')}" title="${t('drawer.close')}">
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
          <path d="M6 6l12 12M18 6L6 18" />
        </svg>
      </button>
      <textarea class="input message__text" rows="3" maxlength="${APP_CONFIG.speech.maxLength}" autofocus autocomplete="off"
        enterkeyhint="enter" placeholder="${t('message.placeholder')}" aria-labelledby="message-title"
        aria-describedby="message-hint"></textarea>
      <button type="submit" class="button button--primary message__send">${t('message.send')}</button>
      <p class="message__hint" id="message-hint">${t('message.hint')}</p>
    </form>`;
  container.append(dialog);
  const text = dialog.querySelector('.message__text');
  const send = dialog.querySelector('.message__send');

  let isEnabled = false;
  const showSend = () => {
    send.disabled = !isEnabled || cleanSpeech(text.value) === '';
  };

  let openedAt = 0;
  button.addEventListener('click', () => {
    dialog.showModal();
    openedAt = performance.now();
  });
  // Stuknięcie w tło (cel to sam <dialog>, bo treść wypełnia go w całości) zamyka okienko, ale nie tuż po otwarciu: tam
  // trafia drugie stuknięcie podwójnego naciśnięcia przycisku.
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog && performance.now() - openedAt >= APP_CONFIG.dialog.backdropCloseDelayMs) dialog.close();
  });
  dialog.querySelector('.message__close').addEventListener('click', () => dialog.close());
  text.addEventListener('input', showSend);
  dialog.querySelector('form').addEventListener('submit', (event) => {
    event.preventDefault();
    if (!onSend(text.value)) return;
    text.value = '';
    showSend();
    dialog.close();
  });
  showSend();

  return {
    button,
    setAvailable({ visible, enabled }) {
      isEnabled = enabled;
      button.disabled = !enabled;
      showSend();
      if (!visible && dialog.open) dialog.close();
      button.hidden = !visible;
    },
    destroy: () => dialog.remove(),
  };
}
