// Prośba o obrót telefonu (D-36, D-38): walka i żywy stworek są na telefonie zawsze w poziomie, a w pionie zamiast nich stoi
// ta prośba. Gdzie przeglądarka umie sama obrócić ekran (landscape.js), ma też przycisk — potrzebny, gdy telefon ma
// wyłączone samo obracanie. Czy prośbę widać i co zasłania, decyduje CSS widoku: skrypt nie musi śledzić orientacji.

import { t } from '../i18n/i18n.js';

/**
 * @param {{
 *   className: string,
 *   text: string,
 *   landscape: ReturnType<typeof import('./landscape.js').createLandscape>,
 *   buttons?: ReadonlyArray<HTMLElement>,
 * }} options className — klasa, która ustawia prośbę w układzie widoku i mówi, kiedy ją widać; buttons — dodatkowe
 *   wyjścia, np. „Leave” walki
 * @returns {HTMLElement}
 */
export function createRotatePrompt({ className, text, landscape, buttons = [] }) {
  const prompt = document.createElement('div');
  prompt.className = `rotate ${className}`;
  prompt.innerHTML = `
    <svg viewBox="0 0 48 48" width="64" height="64" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <rect x="8" y="6" width="16" height="28" rx="3" /><path d="M30 12a14 14 0 0 1 10 14M36 24l4 3 3-4" /><rect x="16" y="30" width="28" height="14" rx="3" stroke-dasharray="3 4" />
    </svg>
    <p></p>
    <div class="rotate__buttons"></div>`;
  prompt.querySelector('p').textContent = text;
  const row = prompt.querySelector('.rotate__buttons');
  if (landscape.canTurn) {
    const turn = document.createElement('button');
    turn.type = 'button';
    turn.className = 'button button--primary rotate__turn';
    turn.textContent = t('rotate.turn');
    turn.addEventListener('click', () => landscape.enter());
    row.append(turn);
  }
  row.append(...buttons);
  return prompt;
}
