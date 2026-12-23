// Mecz z botem z poczekalni hosta (E16-07): okno wyboru, a po nim mecz lokalny (local-match.js) na całym ekranie.
// Zawodnikiem jest własny rysunek albo gotowy (E16-06): rysunek musi przejść to samo sprawdzenie co przed walką z gościem
// (canFight), a gotowego dał już program, więc nic go nie sprawdza. Bot gra gotowym albo jednym z rysunków z E11.
// Osobny moduł, bo razem z danymi gotowych zawodników waży tyle, co reszta Pojedynku: tryb wczytuje go przez import()
// dopiero po „Fight a bot”, a gość nigdy. Nic nie robi przy imporcie (§4.1).

import { FIGHT_CONFIG } from '../fight/fight-config.js';
import { FIGHTER_DRAWINGS } from '../fight/fighter-drawings.js';
import { parseFighter } from '../fight/fighter-parser.js';
import { createPortrait } from '../fight/fighter-portrait.js';
import { ROSTER_NAMES } from '../fight/roster-names.js';
import { rosterFighter } from '../fight/roster.js';
import { openBotSetup } from '../ui/bot-setup-ui.js';
import { DRAWN, drawnFighter, readyCards } from './fighter-cards.js';
import { openLocalMatch } from './local-match.js';

const DOODLE = '@doodle'; // karta rysunku bota, obok kart z fighter-cards.js
// Rysunki, którymi gra bot: kompletne i z oczami. Za każdym otwarciem okna losuje się jeden z nich. Nie ma tu narysowanego
// smoka, bo bot słabo nim walczy (§7.2 planu).
const DOODLES = Object.freeze(['stickman', 'squat', 'roundBody', 'longArms', 'fourArmsFourLegs']);
const LEVELS = Object.freeze(Object.keys(FIGHT_CONFIG.bot.levels));

/**
 * @param {HTMLElement} root
 * @param {{
 *   drawing: { snapshot: () => object, isEmpty: boolean },
 *   sound: Parameters<typeof openLocalMatch>[1]['sound'],
 *   onCover: (covered: boolean) => void,
 * }} options drawing — kartka hosta; sound — dźwięk ekranu z app.js; onCover — mecz zakrył poczekalnię albo ją odsłonił
 * @returns {{ open: () => Promise<void>, destroy: () => void }} open — okno wyboru, a po „Fight” mecz: obietnica kończy
 *   się razem z nimi, a odrzuca ją błąd ich otwarcia; drugie otwarcie w tym czasie nic nie robi; destroy — zamyka okno i mecz
 */
export function createBotFight(root, { drawing, sound, onCover }) {
  const [ownInk, foeInk] = FIGHT_CONFIG.scene.fighterInks;
  // Wybór zostaje na następny mecz w tym pokoju; własny rysunek jest pierwszy, bo po to tu jest kartka.
  let chosen = { own: DRAWN, foe: ROSTER_NAMES[0], level: 'normal' };
  let setup = null;
  let match = null;
  let leave = null; // kończy czekanie na wyjście z meczu
  let isOpen = false;
  let isDestroyed = false;

  async function run() {
    const drawn = drawnFighter(drawing);
    const doodle = parseFighter(FIGHTER_DRAWINGS[DOODLES[Math.floor(Math.random() * DOODLES.length)]]).fighter;
    setup = openBotSetup(root, {
      drawn: { value: DRAWN, draw: drawn && createPortrait(drawn, ownInk) },
      doodle: { value: DOODLE, draw: createPortrait(doodle, foeInk) },
      ready: { own: readyCards(ownInk), foe: readyCards(foeInk) },
      levels: LEVELS,
      chosen: { ...chosen, own: drawn === null && chosen.own === DRAWN ? ROSTER_NAMES[0] : chosen.own },
    });
    const answer = await setup.answer;
    setup = null;
    if (answer === null || isDestroyed) return;
    chosen = answer;
    const fighters = [
      answer.own === DRAWN ? drawn : rosterFighter(answer.own),
      answer.foe === DOODLE ? doodle : rosterFighter(answer.foe),
    ];
    onCover(true);
    try {
      await new Promise((resolve) => {
        leave = resolve;
        match = openLocalMatch(root, { fighters, level: answer.level, sound, onExit: resolve });
      });
    } finally {
      // Także po błędzie otwarcia: zakryta poczekalnia nie przyjmowałaby kliknięć.
      match?.destroy();
      match = null;
      if (!isDestroyed) onCover(false);
    }
  }

  return {
    async open() {
      if (isOpen || isDestroyed) return;
      isOpen = true;
      try {
        await run();
      } finally {
        isOpen = false;
      }
    },
    destroy() {
      isDestroyed = true;
      setup?.destroy();
      match?.destroy();
      match = null;
      leave?.();
    },
  };
}
