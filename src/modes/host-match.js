// Mecz hosta z gościem (E17-02): arena, na której host gra zawodnikiem numer 0, a zawodnikiem gościa ruszają zamiary
// z sieci. Walkę liczy ta strona (D-02), więc sesja pojedynku (network/fight-session.js) bierze stąd wszystko, co wysyła
// gościowi — już w zapisie K-5 i K-2, bo network/ nie zna walki (§3.3).
// Osobny moduł, wczytywany przez import() po pierwszym „Gotowy”: razem z danymi gotowych zawodników waży tyle, co reszta
// Pojedynku. Nic nie robi przy imporcie (§4.1).

import { pickArena } from '../fight/arena.js';
import { FIGHT_CONFIG } from '../fight/fight-config.js';
import { createFightPoseCapture, packFightEvent } from '../fight/fight-pose.js';
import { createFightWorld } from '../fight/fight-world.js';
import { parseFighter } from '../fight/fighter-parser.js';
import { packFighter } from '../fight/fighter-wire.js';
import { createIntentDelay } from '../fight/intent-delay.js';
import { createMatch } from '../fight/match.js';
import { rosterFighter } from '../fight/roster.js';
import { openMatchScreen } from './match-screen.js';

const HOST = 0;

/**
 * Otwiera arenę z meczem przed odliczaniem; zaczyna go sesja, zgłaszając gotowość obu.
 * @param {HTMLElement} root
 * @param {{
 *   choices: [import('../fight/fighter-entry.js').FighterChoice, import('../fight/fighter-entry.js').FighterChoice],
 *   sound: Parameters<typeof openMatchScreen>[1]['sound'],
 *   onExit: () => void,
 * }} options choices — kim gra host i kim gość; sound — dźwięk ekranu z app.js; onExit — host wychodzi z walki
 * @returns {import('../network/match-link.js').HostArena}
 */
export function openHostMatch(root, { choices, sound, onExit }) {
  const fighters = choices.map(({ name, drawing }) => (name === undefined ? parseFighter(drawing).fighter : rosterFighter(name)));
  if (fighters.includes(null)) throw new Error('Z wyboru nie powstał zawodnik, choć gotowość została przyjęta.');
  const match = createMatch(createFightWorld(fighters, FIGHT_CONFIG, pickArena()));
  const capture = createFightPoseCapture(match);
  const delay = createIntentDelay(match);
  let isPaused = false;
  let frameAt = null; // chwila ostatniej klatki na zegarze strony; gdy mecz stoi, nie ma nowej pozy do wysłania
  const screen = openMatchScreen(root, {
    match: { ...match, act: delay.act }, // tylko zamiary hosta czekają; gościa idą prosto do meczu
    player: HOST,
    foe: 'player',
    sound,
    // Inaczej niż z botem walka idzie dalej, gdy host nie widzi areny: przeciwnik nie może czekać na jego namysł.
    update(elapsedMs) {
      delay.update(elapsedMs);
      const steps = match.update(elapsedMs);
      if (!isPaused) frameAt = performance.now();
      return steps;
    },
    onAgain: () => match.setReady(HOST, true),
    onExit,
  });
  return {
    name: match.arena.name,
    fighters: fighters.map(packFighter),
    state: match.state,
    setReady: match.setReady,
    act: match.act,
    onChange: match.onChange,
    subscribe(listener) {
      const stops = [
        match.subscribe((event) => listener(packFightEvent(event))),
        match.onMove((move) => listener({ type: 'move', ...move })),
      ];
      return () => stops.forEach((stop) => stop());
    },
    pose: () => (frameAt === null ? null : capture(frameAt)),
    setPaused(paused) {
      isPaused = paused;
      match.setPaused(paused);
      screen.setPaused(paused);
    },
    setTrip: delay.setTrip,
    destroy: screen.destroy,
  };
}
