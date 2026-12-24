// Paski cech na kartce zawodnika (E18-01, D-27): co jego rysunek daje w walce, od pierwszych kresek. Cechy liczy
// fight/fighter-traits.js, a tu jest sam obraz. Pasek ma kolor części, od której zależy, na tle w kolorze kartki — jak
// próbki w palecie — bo na ciemnym tle strony kolorów części prawie nie widać.

import { t } from '../i18n/i18n.js';

/** Cecha → napis i część, od której zależy, w kolejności na kartce; te same cechy co TRAIT_NAMES (fighter-traits.js). */
export const TRAIT_BARS = Object.freeze({
  reach: { label: 'duel.trait.reach', part: 'arm' },
  power: { label: 'duel.trait.power', part: 'arm' },
  weight: { label: 'duel.trait.weight', part: 'body' },
  jump: { label: 'duel.trait.jump', part: 'leg' },
  sight: { label: 'duel.trait.sight', part: 'head' },
});

/** Jeden pasek: napis nad torem. */
function createBar(label, color) {
  const element = document.createElement('div');
  element.className = 'trait';
  element.setAttribute('role', 'meter');
  element.setAttribute('aria-label', label);
  element.setAttribute('aria-valuemin', '0');
  element.setAttribute('aria-valuemax', '100');
  const track = document.createElement('span');
  track.className = 'trait__track';
  const fill = document.createElement('span');
  fill.className = 'trait__fill';
  fill.style.background = color;
  track.append(fill);
  element.append(label, track);
  let shown = null;
  return {
    element,
    show(level) {
      const percent = Math.round(level * 100);
      if (percent === shown) return;
      shown = percent;
      fill.style.width = `${percent}%`;
      element.setAttribute('aria-valuenow', String(percent));
    },
  };
}

/**
 * @param {{ colors: Readonly<Record<string, string>> }} options colors — kolory części ciała
 * @returns {{ element: HTMLElement, show: (traits: Readonly<Record<string, number>> | null) => void }} show — cechy
 *   zawodnika 0…1; null — nie ma jeszcze z czego ich policzyć, więc paski są puste
 */
export function createTraitBars({ colors }) {
  const element = document.createElement('div');
  element.className = 'traits';
  element.setAttribute('role', 'group');
  element.setAttribute('aria-label', t('duel.traits'));
  const bars = Object.entries(TRAIT_BARS).map(([name, { label, part }]) => ({ name, bar: createBar(t(label), colors[part]) }));
  element.append(...bars.map(({ bar }) => bar.element));
  const show = (traits) => {
    for (const { name, bar } of bars) bar.show(traits === null ? 0 : traits[name]);
  };
  show(null);
  return { element, show };
}
