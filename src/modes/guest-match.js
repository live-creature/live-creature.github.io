// Mecz u gościa (E17-03, D-02): walkę liczy host, a gość ogląda jej lustro (fight/fight-mirror.js) na tym samym ekranie, co
// w meczu z botem i u hosta (match-screen.js). Zamiary gościa idą do hosta; od razu widać tylko ładowanie i celowanie.
// Osobny moduł, wczytywany przez import(): kartkę gość dostaje od razu, a dane gotowych zawodników dochodzą w tle.
// Nic nie robi przy imporcie (§4.1).

import { createFightMirror } from '../fight/fight-mirror.js';
import { unpackFighter } from '../fight/fighter-wire.js';
import { openMatchScreen } from './match-screen.js';

const GUEST = 1;

/**
 * @param {HTMLElement} root
 * @param {{
 *   fighters: readonly [object, object],
 *   arena: string | undefined,
 *   sound: Parameters<typeof openMatchScreen>[1]['sound'],
 *   act: (intent: import('../fight/controls.js').Intent, seenAt: number) => boolean,
 *   onAgain: () => void,
 *   onExit: () => void,
 * }} options fighters — zapisy K-5 z sieci; arena — nazwa areny od hosta; sound — dźwięk ekranu z app.js; act — wysyła
 *   zamiar gościa z chwilą obrazu, na który patrzył; onAgain, onExit — wybory gracza
 * @returns {import('../network/match-link.js').GuestArena} rzuca, gdy zawodnika albo areny nie da się pokazać
 */
export function openGuestMatch(root, { fighters, arena, sound, act, onAgain, onExit }) {
  const known = fighters.map((fighter) => unpackFighter(fighter));
  if (known.includes(null)) throw new Error('Host przysłał zawodnika, którego ta wersja aplikacji nie pokaże.');
  const mirror = createFightMirror(known, { arena, send: act, onPaused: (paused) => screen.setPaused(paused) });
  const screen = openMatchScreen(root, { match: mirror.match, player: GUEST, foe: 'player', sound, onAgain, onExit });
  return { show: mirror.state, pose: mirror.pose, event: mirror.event, destroy: screen.destroy };
}
