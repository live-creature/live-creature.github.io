// Przycisk wyciszenia (E8-03, D-17) — wspólny dla paska gościa i nagłówka panelu hosta: kwadratowy przycisk
// z ikoną głośnika, jak przełącznik pełnego ekranu u gościa. Nazwa jest stała, a stan podaje aria-pressed
// (wciśnięty — wyciszone). Ikona pokazuje stan dźwięku, jak w odtwarzaczach: głośnik z falami albo przekreślony.
// O wyciszeniu decyduje app.js (menedżer dźwięku ekranu) — przycisk zgłasza kliknięcie, a pokazuje to, co mu się
// poda, więc nie rozejdzie się z tym, co naprawdę słychać.

import { t } from '../i18n/i18n.js';

/**
 * @param {{ className: string, onToggle: (muted: boolean) => void }} options
 *   className — klasa widoku, który wstawia przycisk; onToggle — kliknięcie: prośba o stan przeciwny do pokazanego
 * @returns {{ element: HTMLButtonElement, set: (muted: boolean) => void, destroy: () => void }}
 */
export function createMuteButton({ className, onToggle }) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = `button button--small mute-button ${className}`;
  button.setAttribute('aria-pressed', 'false');
  button.setAttribute('aria-label', t('sound.mute'));
  button.title = t('sound.mute');
  button.innerHTML = `
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2"
      stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="M3 9.5v5h4l5 4v-13l-5 4z" />
      <path class="mute-button__waves" d="M15.5 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11" />
      <path class="mute-button__cross" d="M16 9.5l5 5M21 9.5l-5 5" />
    </svg>`;
  const onClick = () => onToggle(button.getAttribute('aria-pressed') !== 'true');
  button.addEventListener('click', onClick);
  return {
    element: button,
    set: (muted) => button.setAttribute('aria-pressed', String(Boolean(muted))),
    destroy: () => button.removeEventListener('click', onClick),
  };
}
