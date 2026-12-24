// Mecz lokalny Pojedynku (E16-07): gracz przeciw botowi na jednym urządzeniu. Własny zawodnik ma numer 0 i stoi z lewej,
// bot — numer 1. Ekran jest wspólny z meczem z gościem (match-screen.js); tu jest tylko to, co wynika z bota: rusza się
// przed każdym krokiem świata, zawsze chce grać jeszcze raz, a gdy gracz nie widzi areny — walka czeka, bo nikomu
// innemu to nie przeszkadza. Nic nie robi przy imporcie (§4.1).

import { pickArena } from '../fight/arena.js';
import { createBot } from '../fight/bot.js';
import { FIGHT_CONFIG } from '../fight/fight-config.js';
import { createFightWorld } from '../fight/fight-world.js';
import { createMatch } from '../fight/match.js';
import { openMatchScreen } from './match-screen.js';

const [ME, BOT] = [0, 1];

/**
 * Otwiera ekran walki i od razu zaczyna mecz (odliczanie).
 * @param {HTMLElement} root
 * @param {{
 *   fighters: [import('../fight/fighter-parser.js').Fighter, import('../fight/fighter-parser.js').Fighter],
 *   level: 'easy' | 'normal' | 'hard',
 *   sound: Parameters<typeof openMatchScreen>[1]['sound'],
 *   onExit: () => void,
 * }} options fighters — opisy K-5: własny i bota; level — poziom bota; sound — dźwięk ekranu z app.js; onExit — gracz
 *   wychodzi z walki; ekran zamyka dopiero destroy
 * @returns {{ destroy: () => void }}
 */
export function openLocalMatch(root, { fighters, level, sound, onExit }) {
  const match = createMatch(createFightWorld(fighters, FIGHT_CONFIG, pickArena()));
  const screen = openMatchScreen(root, {
    match,
    player: ME,
    foe: 'bot',
    sound,
    update(elapsedMs) {
      if (screen.isCovered()) return 0;
      bot.step();
      return match.update(elapsedMs);
    },
    onAgain: () => match.setReady(ME, true),
    onExit,
  });
  const bot = createBot(match, BOT, { level });
  // Zapisany po ekranie: wynik meczu ekran pokazuje, zanim zmieni go gotowość bota.
  match.onChange((state) => {
    if (state.phase === 'over' && !state.ready[BOT]) match.setReady(BOT, true);
  });
  match.setReady(BOT, true);
  match.setReady(ME, true);
  return { destroy: screen.destroy };
}
