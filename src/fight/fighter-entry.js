// Wejście do walki (E15-05): z tego rysunku da się walczyć i mieści się on w tuszu, który mają obaj gracze. Kartka
// pilnuje obu rzeczy sama, ale rysunek gościa przychodzi z sieci, więc host sprawdza go jeszcze raz tą samą miarą.

import { APP_CONFIG } from '../config/app-config.js';
import { strokeInk } from '../drawing/ink.js';
import { parseFighter } from './fighter-parser.js';

// Zapas na zaokrąglenia, w jednostkach rysunku: gumka tnie kreskę w punktach zaokrąglonych (K-1), więc części pełnego
// rysunku mogą mieć razem o ułamek jednostki więcej tuszu niż on sam.
const INK_SLACK = 1;

/**
 * @param {Parameters<typeof parseFighter>[0]} snapshot migawka rysunku (K-1)
 * @returns {boolean} czy rysunek jest zawodnikiem i mieści się w limicie tuszu
 */
export function canFight(snapshot) {
  const ink = snapshot.strokes.reduce((sum, stroke) => sum + strokeInk(stroke), 0);
  return ink <= APP_CONFIG.fighterInkLimit + INK_SLACK && parseFighter(snapshot).fighter !== null;
}
