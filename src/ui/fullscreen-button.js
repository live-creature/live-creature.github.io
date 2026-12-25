// Przycisk pełnego ekranu (E3-11, E20-05) — wspólny dla paska gościa, panelu hosta i ekranu walki na komputerze.
// Pełny ekran chowa pasek adresu i paski systemu, więc kartka, stworek i arena mają więcej miejsca (pusta kartka sama się
// do niego dopasuje, D-14). Obejmuje całą stronę, a nie sam widok, żeby okna potwierdzenia też było widać.
// Nazwa jest stała, a stan podaje aria-pressed; ikona pokazuje, co zrobi kliknięcie. Stan idzie za przeglądarką, bo pełny
// ekran kończy też gest „wstecz” i klawisz Esc. Gdzie strona go nie dostanie (Safari na iPhonie, ramka bez zgody),
// przycisku nie ma.

import { t } from '../i18n/i18n.js';
import { logger } from '../utils/logger.js';

// Odmowa przeglądarki zostawia zwykły widok — niczemu to nie szkodzi, wystarczy ślad w logu.
const failed = (error) => logger.warn('fullscreen', error);

/**
 * @param {{ className: string }} options className — klasa widoku, który wstawia przycisk
 * @returns {{ element: HTMLButtonElement, leave: () => void, destroy: () => void }}
 *   leave — kończy pełny ekran, jeśli trwa: widok, który znika, oddaje następnemu zwykłe okno; destroy — przycisk
 *   przestaje śledzić przeglądarkę
 */
export function createFullscreenButton({ className }) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = `button button--small fullscreen-button ${className}`;
  button.setAttribute('aria-label', t('fullscreen.toggle'));
  button.title = t('fullscreen.toggle');
  button.innerHTML = `
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2"
      stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path class="fullscreen-enter" d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5" />
      <path class="fullscreen-exit" d="M9 4v5H4M15 4v5h5M20 15h-5v5M4 15h5v5" />
    </svg>`;
  button.hidden = !document.fullscreenEnabled;
  const show = () => button.setAttribute('aria-pressed', String(Boolean(document.fullscreenElement)));
  button.addEventListener('click', () => {
    const change = document.fullscreenElement
      ? document.exitFullscreen()
      : document.documentElement.requestFullscreen({ navigationUI: 'hide' });
    change.catch(failed);
  });
  document.addEventListener('fullscreenchange', show);
  show();

  return {
    element: button,
    leave() {
      if (document.fullscreenElement) document.exitFullscreen().catch(failed);
    },
    destroy: () => document.removeEventListener('fullscreenchange', show),
  };
}
