// Wejście do walki (E15-05, E17-05): z tego rysunku da się walczyć i mieści się on w tuszu, który mają obaj gracze, albo
// to nazwa gotowego zawodnika. Kartka pilnuje tego sama, ale wybór gościa przychodzi z sieci, więc host sprawdza go
// jeszcze raz tą samą miarą.

import { APP_CONFIG } from '../config/app-config.js';
import { strokeInk } from '../drawing/ink.js';
import { parseFighter } from './fighter-parser.js';
import { ROSTER_NAMES } from './roster-names.js';

// Zapas na zaokrąglenia, w jednostkach rysunku: gumka tnie kreskę w punktach zaokrąglonych (K-1), więc części pełnego
// rysunku mogą mieć razem o ułamek jednostki więcej tuszu niż on sam.
const INK_SLACK = 1;

/**
 * @param {Parameters<typeof parseFighter>[0]} snapshot migawka rysunku (K-1)
 * @returns {ReturnType<typeof parseFighter>['fighter']} zawodnik z rysunku albo null, gdy rysunek nim nie jest lub nie
 *   mieści się w limicie tuszu
 */
export function fighterFrom(snapshot) {
  const ink = snapshot.strokes.reduce((sum, stroke) => sum + strokeInk(stroke), 0);
  return ink <= APP_CONFIG.fighterInkLimit + INK_SLACK ? parseFighter(snapshot).fighter : null;
}

/** Czy rysunkiem (migawka K-1) wolno walczyć. */
export const canFight = (snapshot) => fighterFrom(snapshot) !== null;

/**
 * Kim gra gracz: gotowym zawodnikiem albo własnym rysunkiem.
 * @typedef {{ name: string } | { drawing: Parameters<typeof parseFighter>[0] }} FighterChoice
 *   name — nazwa gotowego (D-35), także nieznana, gdy przyszła z sieci; drawing — migawka kartki (K-1)
 */

/**
 * @param {FighterChoice} choice
 * @returns {boolean} czy tym wyborem wolno walczyć; gotowego nie ogranicza limit tuszu
 */
export const canEnter = ({ name, drawing }) => (name === undefined ? canFight(drawing) : ROSTER_NAMES.includes(name));
