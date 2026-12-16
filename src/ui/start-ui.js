// Ekran startowy: wybór roli — utworzenie pokoju w wybranym trybie (host) albo wpisanie kodu (gość).

import { t } from '../i18n/i18n.js';
import { connectionNotice } from './status-ui.js';

// Kafle trybów (D-22, E10-04): nazwa i jedno zdanie opisu. Kafel Zabawy ma klasę `.start__create` — tę samą co
// dawny przycisk „Utwórz pokój”, więc scenariusze i test podstawowy tworzą pokój Zabawy jak przed etapem 10.
const MODE_TILES = Object.freeze({
  play: { name: 'start.play.name', text: 'start.play.text', className: 'start__mode--play start__create' },
  duel: { name: 'start.duel.name', text: 'start.duel.text', className: 'start__mode--duel' },
});

const invalidCodeHint = () => {
  const { title, text } = connectionNotice('guest', 'invalid-code');
  return `${title}. ${text}`;
};

const CREATURE_ICON = `
  <svg class="start__icon" viewBox="0 0 32 32" aria-hidden="true">
    <path d="M6 20c0-7 4.5-13 10-13s10 6 10 13c0 4-3 6-10 6S6 24 6 20z" fill="currentColor"/>
    <circle cx="12.5" cy="16" r="2.2" fill="var(--bg)"/>
    <circle cx="19.5" cy="16" r="2.2" fill="var(--bg)"/>
  </svg>`;

/**
 * @param {HTMLElement} container
 * @param {{
 *   modes: string[],
 *   onCreateRoom: (mode: string) => void,
 *   onJoin: (code: string) => void,
 *   readCode: (text: string) => string | null,
 *   code?: string,
 *   codeInvalid?: boolean,
 * }} options
 *   modes — tryby z kaflem, w tej kolejności (klucze MODE_TILES); onCreateRoom dostaje tryb wybranego kafla.
 *   readCode — poprawny kod z tekstu pola (wpisanego kodu albo wklejonego linku) albo null; onJoin dostaje
 *   już sprawdzony kod. code — kod wpisany na start (do poprawienia), codeInvalid — czy od razu powiedzieć,
 *   że jest zły (np. zły kod z linku).
 * @returns {{ destroy: () => void }}
 */
export function createStartView(container, { modes, onCreateRoom, onJoin, readCode, code = '', codeInvalid = false }) {
  const view = document.createElement('section');
  view.className = 'start';
  view.innerHTML = `
    <header class="start__header">
      ${CREATURE_ICON}
      <h1 class="start__title">Live Creature</h1>
      <p class="start__tagline"></p>
    </header>

    <div class="start__block start__new">
      <p class="start__label" id="start-create-label"></p>
      <div class="start__modes" role="group" aria-labelledby="start-create-label"></div>
      <p class="start__note"></p>
    </div>

    <p class="start__divider"><span></span></p>

    <form class="start__block start__join" novalidate>
      <label class="start__label" for="room-code"></label>
      <div class="start__row">
        <input id="room-code" class="input start__code" name="room" type="text"
          autocomplete="off" autocapitalize="characters"
          spellcheck="false" enterkeyhint="go" aria-describedby="room-code-hint">
        <button type="submit" class="button start__join-button"></button>
      </div>
      <p id="room-code-hint" class="start__hint" aria-live="polite"></p>
    </form>`;

  const tiles = view.querySelector('.start__modes');
  const form = view.querySelector('.start__join');
  const input = view.querySelector('.start__code');
  const hint = view.querySelector('.start__hint');
  // Napisy ze słownika (D-33) trafiają na stronę jako tekst, nie jako HTML.
  view.querySelector('.start__tagline').textContent = t('start.tagline');
  view.querySelector('#start-create-label').textContent = t('start.create');
  view.querySelector('.start__note').textContent = t('start.createNote');
  // Kafel to jeden przycisk: nazwa trybu jest jego nazwą dla czytnika ekranu, a zdanie opisu — opisem
  // (aria-describedby), więc czytnik nie odczytuje całego kafla jako jednej długiej nazwy.
  for (const mode of modes) {
    const tile = MODE_TILES[mode];
    if (!tile) throw new Error(`Ekran startowy: brak kafla trybu „${mode}”.`);
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `start__mode ${tile.className}`;
    button.dataset.mode = mode;
    button.innerHTML = `
      <span class="start__mode-name" id="start-mode-${mode}"></span>
      <span class="start__mode-text" id="start-mode-${mode}-text"></span>`;
    button.setAttribute('aria-labelledby', `start-mode-${mode}`);
    button.setAttribute('aria-describedby', `start-mode-${mode}-text`);
    button.querySelector('.start__mode-name').textContent = t(tile.name);
    button.querySelector('.start__mode-text').textContent = t(tile.text);
    tiles.append(button);
  }
  view.querySelector('.start__divider span').textContent = t('start.or');
  view.querySelector('.start__join .start__label').textContent = t('start.codeLabel');
  input.placeholder = t('start.codePlaceholder');
  view.querySelector('.start__join-button').textContent = t('start.join');

  const showHint = (text) => {
    hint.textContent = text;
    input.setAttribute('aria-invalid', 'true');
    input.focus();
  };
  // Jeden nasłuchiwacz na grupie kafli: kliknięty kafel podaje swój tryb.
  const handleCreate = (event) => {
    const tile = event.target.closest('.start__mode');
    if (tile) onCreateRoom(tile.dataset.mode);
  };
  // Format kodu sprawdzamy od razu, bez łączenia: literówka nie kosztuje czekania na sieć.
  // Czy pokój istnieje, powie dopiero sieć — w widoku gościa.
  const handleSubmit = (event) => {
    event.preventDefault();
    const text = input.value.trim();
    if (!text) {
      showHint(t('start.emptyCode'));
      return;
    }
    const roomCode = readCode(text);
    if (!roomCode) {
      showHint(invalidCodeHint());
      return;
    }
    onJoin(roomCode);
  };
  const clearHint = () => {
    hint.textContent = '';
    input.removeAttribute('aria-invalid');
  };

  tiles.addEventListener('click', handleCreate);
  form.addEventListener('submit', handleSubmit);
  input.addEventListener('input', clearHint);
  container.append(view);
  input.value = code;
  if (codeInvalid) showHint(invalidCodeHint());
  else if (code) input.focus();

  return {
    destroy() {
      tiles.removeEventListener('click', handleCreate);
      form.removeEventListener('submit', handleSubmit);
      input.removeEventListener('input', clearHint);
      view.remove();
    },
  };
}
