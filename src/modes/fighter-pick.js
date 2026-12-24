// Okno po „Ready” w poczekalni obu graczy (E17-05): kim gram — własnym rysunkiem albo gotowym zawodnikiem (D-35). Osobny
// moduł, wczytywany przez import() przy pierwszym otwarciu, bo dane gotowych zawodników ważą tyle, co reszta Pojedynku.
// Nic nie robi przy imporcie (§4.1).

import { createPortrait } from '../fight/fighter-portrait.js';
import { ROSTER_NAMES } from '../fight/roster-names.js';
import { rosterFighter } from '../fight/roster.js';
import { openFighterPick } from '../ui/fighter-pick-ui.js';
import { DRAWN, drawnFighter, readyCards, readyPortrait } from './fighter-cards.js';

/**
 * @typedef {{ name: string | null, draw: import('../ui/fighter-pick-ui.js').Draw | null,
 *   traits: import('../fight/fighter-traits.js').Traits | null }} Picked name, draw, traits — gotowy zawodnik, jego obrazek
 *   i cechy; null — własny rysunek, który i tak jest na kartce
 */

/**
 * @param {HTMLElement} root
 * @param {{
 *   drawing: { snapshot: () => object, isEmpty: boolean, subscribe: (listener: () => void) => () => void },
 *   ink: string,
 * }} options drawing — kartka gracza; ink — jego kolor na arenie
 * @returns {{ open: (missing: string) => Promise<Picked | null>, destroy: () => void }} open — otwiera okno i czeka na
 *   wybór (null — rezygnacja); missing — czego brakuje rysunkowi, gdyby nie dało się nim walczyć; destroy — zamyka okno
 */
export function createFighterPick(root, { drawing, ink }) {
  // Wybór zostaje na następny mecz, ale kto po nim rysował, chce raczej zagrać rysunkiem.
  let lastReady = ROSTER_NAMES[0];
  let prefersReady = false;
  const unsubscribe = drawing.subscribe(() => {
    prefersReady = false;
  });
  let dialog = null;
  return {
    async open(missing) {
      const drawn = drawnFighter(drawing);
      dialog = openFighterPick(root, {
        drawn: { value: DRAWN, draw: drawn && createPortrait(drawn, ink) },
        ready: readyCards(ink),
        chosen: drawn === null || prefersReady ? lastReady : DRAWN,
        missing,
      });
      const answer = await dialog.answer;
      dialog = null;
      if (answer === null) return null;
      prefersReady = answer.own !== DRAWN;
      if (!prefersReady) return { name: null, draw: null, traits: null };
      lastReady = answer.own;
      return { name: lastReady, draw: readyPortrait(lastReady, ink), traits: rosterFighter(lastReady).traits };
    },
    destroy() {
      unsubscribe();
      dialog?.destroy();
    },
  };
}
