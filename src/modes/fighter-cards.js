// Zawodnicy na kartach wyboru (E16-06, E17-05), wspólni dla okna przed botem (bot-fight.js) i okna po „Ready”
// (fighter-pick.js): własny rysunek z kartki, jeśli da się nim walczyć, i gotowi. Ciągnie dane gotowych zawodników
// (ok. 80 KB), więc wczytują go tylko moduły, które same przychodzą przez import().

import { fighterFrom } from '../fight/fighter-entry.js';
import { createPortrait } from '../fight/fighter-portrait.js';
import { ROSTER_NAMES } from '../fight/roster-names.js';
import { rosterFighter } from '../fight/roster.js';

/** Karta własnego rysunku; gotowi zawodnicy mają na kartach swoje nazwy. */
export const DRAWN = '@drawn';

/**
 * @param {{ snapshot: () => object, isEmpty: boolean }} drawing kartka gracza
 * @returns {ReturnType<typeof fighterFrom>} zawodnik z kartki albo null, gdy nie da się nim jeszcze walczyć
 */
export const drawnFighter = (drawing) => (drawing.isEmpty ? null : fighterFrom(drawing.snapshot()));

/**
 * @param {string} name nazwa gotowego zawodnika
 * @param {string} ink kolor gracza na arenie
 */
export const readyPortrait = (name, ink) => createPortrait(rosterFighter(name), ink);

/**
 * @param {string} ink kolor gracza na arenie
 * @returns {import('../ui/fighter-pick-ui.js').FighterCard[]} karty gotowych zawodników
 */
export const readyCards = (ink) =>
  ROSTER_NAMES.map((name) => ({
    value: name,
    label: name[0].toUpperCase() + name.slice(1), // imię, nie napis ze słownika: nowy zawodnik to same dane (E16-05)
    draw: readyPortrait(name, ink),
  }));
