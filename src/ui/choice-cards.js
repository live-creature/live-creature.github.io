// Karty wyboru (E16-06): grupa „wybierz jedno” — zawodnik z obrazkiem albo sam napis, jak poziom bota. W środku są
// zwykłe pola radio, więc strzałki, fokus i czytnik ekranu działają bez własnego kodu; kartą jest etykieta pola.
// Obrazek rysuje funkcja z zewnątrz, bo ui/ nie zna fight/ (§3.3). Wygląd: styles/fight.css.

import { createCanvas } from '../drawing/canvas.js';

let nextGroup = 1; // pola radio łączy wspólna nazwa, więc każda grupa na stronie ma własną

/**
 * @param {{
 *   label: string,
 *   choices: ReadonlyArray<{ value: string, label: string, disabled?: boolean,
 *     draw?: (ctx: CanvasRenderingContext2D, size: { width: number, height: number }) => void }>,
 *   chosen: string,
 *   note?: string,
 * }} options label — nazwa grupy; choices — karty w kolejności, draw — obrazek karty (bez niego sam napis); chosen —
 *   wybrana na początku; note — zdanie pod kartami, np. dlaczego jednej nie da się wybrać
 * @returns {{ element: HTMLFieldSetElement, chosen: () => string, destroy: () => void }}
 */
export function createChoiceCards({ label, choices, chosen, note = '' }) {
  const element = document.createElement('fieldset');
  element.className = 'choice';
  const name = `choice-${nextGroup++}`;
  element.innerHTML = '<legend class="choice__label"></legend><div class="choice__cards"></div>';
  element.querySelector('.choice__label').textContent = label;
  const canvases = [];
  for (const { value, label: text, disabled = false, draw } of choices) {
    const card = document.createElement('label');
    card.className = draw ? 'choice__card choice__card--picture' : 'choice__card';
    card.innerHTML = '<input type="radio" class="choice__input"><span class="choice__name"></span>';
    const input = card.querySelector('input');
    input.name = name;
    input.value = value;
    input.disabled = disabled;
    input.checked = value === chosen;
    card.querySelector('.choice__name').textContent = text;
    if (draw) {
      const picture = document.createElement('span');
      picture.className = 'choice__picture';
      card.querySelector('.choice__name').before(picture);
      canvases.push(createCanvas(picture, { draw }));
    }
    element.querySelector('.choice__cards').append(card);
  }
  if (note !== '') {
    const line = document.createElement('p');
    line.className = 'choice__note';
    line.textContent = note;
    element.append(line);
  }
  return {
    element,
    chosen: () => element.querySelector('input:checked')?.value ?? chosen,
    destroy() {
      for (const canvas of canvases) canvas.destroy();
      element.remove();
    },
  };
}
