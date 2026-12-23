// Miernik tuszu na kartce zawodnika (E15-03, D-27): pasek pokazuje, ile wspólnego limitu jeszcze zostało. Tusz liczy
// pióro (drawing/ink.js), a dlaczego kartka nie rysuje, mówi zdanie na kartce (fighter-sheet-ui.js) — tu jest sam obraz.

import { t } from '../i18n/i18n.js';

// Od tylu procent pasek ostrzega kolorem: starczy jeszcze na jedną–dwie kończyny.
const LOW_PERCENT = 15;

/** @returns {{ element: HTMLElement, show: (level: number) => void }} show — ile tuszu zostało, od 1 (pełno) do 0 */
export function createInkMeter() {
  const element = document.createElement('div');
  element.className = 'ink-meter';
  element.setAttribute('role', 'meter');
  element.setAttribute('aria-label', t('duel.inkLeft'));
  element.setAttribute('aria-valuemin', '0');
  element.setAttribute('aria-valuemax', '100');
  const track = document.createElement('span');
  track.className = 'ink-meter__track';
  const fill = document.createElement('span');
  fill.className = 'ink-meter__fill';
  track.append(fill);
  element.append(t('duel.ink'), track);
  let shown = null;

  return {
    element,
    show(level) {
      // Pełne procenty: poziom zmienia się z każdym punktem kreski, a strona ma się przeliczać tylko wtedy, gdy to widać.
      const percent = Math.floor(level * 100);
      if (percent === shown) return;
      shown = percent;
      fill.style.width = `${percent}%`;
      element.setAttribute('aria-valuenow', String(percent));
      element.classList.toggle('ink-meter--low', percent <= LOW_PERCENT);
    },
  };
}
