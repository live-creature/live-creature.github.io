// Przyciski trybów stworka — wspólne dla panelu hosta (E6-05) i sterów gościa (E6-07, D-21): podpisy zachowań
// i trybów szturchnięcia oraz sam przycisk-przełącznik. Jedno źródło, więc oba widoki mówią o trybach tak samo.

import { t } from '../i18n/i18n.js';

// Podpisy zachowań (K-4) — klucze słownika (D-33). Listę nazw daje silnik (BEHAVIOR_NAMES, K-3) — tryb bez podpisu
// dostaje przycisk ze swoją nazwą, więc nowy tryb trafia do obu widoków bez zmian w nich.
const BEHAVIOR_LABELS = new Map([
  ['idle', 'behavior.idle'],
  ['explorer', 'behavior.explorer'],
  ['follower', 'behavior.follower'],
  ['party', 'behavior.party'],
]);

/**
 * Podpis przycisku zachowania.
 * @param {string} name nazwa zachowania z silnika
 */
export function behaviorLabel(name) {
  return BEHAVIOR_LABELS.has(name) ? t(BEHAVIOR_LABELS.get(name)) : name;
}

// Tryby szturchnięcia (D-20) w kolejności przycisków; pierwszy jest domyślny. `push` — stworek sunie i zostaje
// w nowym miejscu (docelowy), `spring` — odskakuje i wraca tam, gdzie stał. Nazwy trybów są te same co w poke
// silnika (K-3) i w wiadomości `poke` (K-2); `label` to klucz podpisu w słowniku.
export const POKE_MODES = Object.freeze([
  Object.freeze({ mode: 'push', label: 'poke.push' }),
  Object.freeze({ mode: 'spring', label: 'poke.spring' }),
]);

/**
 * Przycisk trybu: pigułka .mode-button (base.css) z klasą widoku, wartością w atrybucie data-* i stanem
 * w aria-pressed — wciśnięty to bieżący tryb.
 * @param {{ className: string, key: string, value: string, label: string, pressed?: boolean }} options
 *   key — nazwa atrybutu danych (np. 'behavior' → data-behavior)
 * @returns {HTMLButtonElement}
 */
export function createModeButton({ className, key, value, label, pressed = false }) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = `mode-button ${className}`;
  button.dataset[key] = value;
  button.setAttribute('aria-pressed', String(pressed));
  button.textContent = label;
  return button;
}

/**
 * Wciska w grupie przycisk z podaną wartością, a pozostałe zwalnia.
 * @param {ReadonlyArray<HTMLElement>} buttons
 * @param {string} key nazwa atrybutu danych, jak w createModeButton
 * @param {string} value
 */
export function pressMode(buttons, key, value) {
  for (const button of buttons) button.setAttribute('aria-pressed', String(button.dataset[key] === value));
}
