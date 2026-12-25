// Paleta na kartce: gracz najpierw wybiera, co rysuje, a potem to rysuje. Pojedynek ma w niej części ciała (E15-02, D-24)
// i ozdoby (E20-06), Zabawa — ciało stworka i oczy (E15-06, D-34); w obu są gotowe oczy, które stawia się stuknięciem.
// Paleta zna tylko wybór — kreski rysuje kartka (sheet-ui.js), a co z nich wynika, wie silnik. Wygląd: styles/sheet.css.

import { APP_CONFIG } from '../config/app-config.js';

/**
 * @param {{
 *   label: string,
 *   parts: ReadonlyArray<{ name: string, label: string, color?: string }>,
 *   chosen?: string,
 *   onChoose?: (part: string) => void,
 * }} options label — nazwa palety dla czytnika ekranu; parts — pozycje w kolejności: nazwa, napis i kolor kreski
 *   (domyślnie tusz), a gotowe oczy (`APP_CONFIG.eyeSpotRole`) mają zamiast kreski parę oczu; chosen — wybrana na
 *   początku, domyślnie żadna; onChoose — gracz wybrał pozycję (także tę samą drugi raz)
 * @returns {{
 *   element: HTMLElement,
 *   chosen: () => string | null,
 *   choose: (part: string) => void,
 *   ask: () => void,
 *   destroy: () => void,
 * }} chosen — nazwa wybranej pozycji albo null; choose — wybór bez gracza (bez onChoose); ask — zwraca uwagę na
 *   paletę: gracz próbował rysować, a nic nie jest wybrane
 */
export function createPartPalette({ label, parts, chosen, onChoose }) {
  const element = document.createElement('div');
  element.className = 'palette';
  element.setAttribute('role', 'group');
  element.setAttribute('aria-label', label);
  let part = null;
  const buttons = parts.map(({ name, label: text, color = 'var(--ink)' }) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'palette__part';
    button.dataset.part = name;
    button.style.setProperty('--part', color);
    button.setAttribute('aria-pressed', 'false');
    const sample = document.createElement('span');
    sample.className = name === APP_CONFIG.eyeSpotRole ? 'palette__sample palette__sample--eyes' : 'palette__sample';
    button.append(sample, text);
    return button;
  });
  element.append(...buttons);

  const choose = (name) => {
    part = name;
    for (const button of buttons) button.setAttribute('aria-pressed', String(button.dataset.part === name));
    element.classList.remove('palette--ask');
  };
  if (chosen !== undefined) choose(chosen);
  const onClick = (event) => {
    const button = event.target.closest('.palette__part');
    if (!button) return;
    choose(button.dataset.part);
    onChoose?.(part);
  };
  // Mrugnięcie palety kończy się samo; kolejna próba bez wyboru zaczyna je od nowa.
  const onAnimationEnd = () => element.classList.remove('palette--ask');
  element.addEventListener('click', onClick);
  element.addEventListener('animationend', onAnimationEnd);

  return {
    element,
    chosen: () => part,
    choose,
    ask() {
      element.classList.remove('palette--ask');
      void element.offsetWidth; // bez przeliczenia układu przeglądarka nie zauważy, że klasa zniknęła i wróciła
      element.classList.add('palette--ask');
    },
    destroy() {
      element.removeEventListener('click', onClick);
      element.removeEventListener('animationend', onAnimationEnd);
      element.remove();
    },
  };
}
