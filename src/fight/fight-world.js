// Świat walki (E12-02, kontrakt K-6): arena i zawodnicy liczeni razem stałym krokiem (§4.4), niezależnie od liczby
// klatek. Nie zna DOM, sieci ani wejścia: scena (fight-scene.js) pyta go o pozy, zamiary graczy przyjmuje jako dane
// (act, E13-01), a ciosy dołoży E14. Dzięki temu ten sam świat działa w grze u hosta, w testach etapu i w pojedynku botów.

import { logger } from '../utils/logger.js';
import { createArena, isOut } from './arena.js';
import { createControls } from './controls.js';
import { FIGHT_CONFIG } from './fight-config.js';
import { createFighterBody } from './fighter-body.js';

/**
 * @param {ReadonlyArray<import('./fighter-parser.js').Fighter>} fighters zawodnicy (K-5) w kolejności miejsc startu
 * @param {typeof FIGHT_CONFIG} [config]
 * @returns {{
 *   arena: import('./arena.js').Arena,
 *   fighters: ReadonlyArray<{ fighter: import('./fighter-parser.js').Fighter,
 *     body: ReturnType<typeof createFighterBody>, isOut: () => boolean, controls: Pick<ReturnType<typeof createControls>,
 *     'striking' | 'dashing' | 'dashWait' | 'guard' | 'guardWait' | 'parried' | 'energy'> }>,
 *   act: (index: number, intent: import('./controls.js').Intent) => boolean,
 *   update: (elapsedMs: number) => number,
 *   show: (index: number, skin: ReturnType<typeof import('./fighter-skin.js').createFighterSkin>) => void,
 *   reset: () => void,
 *   time: () => number,
 * }} fighters — controls: stan sterowania zawodnika do odczytu i zgłoszenie sparowanego ciosu (controls.js) —
 *   zamiary przyjmuje tylko act, a krok i reset sterowania prowadzi świat; isOut: zawodnik wypadł z areny; spada dalej,
 *   bo na wysokim ekranie widać jeszcze miejsce pod kadrem, ale do gry już nie wraca; act — zamiar gracza (K-6) dla
 *   jego zawodnika o tym numerze: true, gdy zadziałał; kto wypadł, już nie steruje; update — przesuwa świat o miniony czas
 *   i zwraca liczbę wykonanych kroków; show — wpisuje do skóry pozę zawodnika na tę chwilę (między krokami ruch jest
 *   równy także na ekranie 144 Hz); reset — wszyscy na miejscach startu, w pozie z rysunku; time — czas świata w
 *   sekundach
 */
export function createFightWorld(fighters, config = FIGHT_CONFIG) {
  const arena = createArena(config.arena);
  if (fighters.length === 0 || fighters.length > arena.starts.length) {
    throw new TypeError(`Świat walki ma od 1 do ${arena.starts.length} zawodników, a nie ${fighters.length}.`);
  }
  const out = fighters.map(() => false);
  // Pełne sterowanie zostaje w świecie; na zewnątrz idą same odczyty i zgłoszenie parowania. Zamiar podany wprost
  // ominąłby regułę „kto wypadł, nie steruje”, a dodatkowy krok przyspieszyłby zegar przerw.
  const steering = [];
  const entries = fighters.map((fighter, index) => {
    const body = createFighterBody(fighter, config);
    body.setGround(arena.platform);
    const controls = createControls(fighter, body, config);
    steering.push(controls);
    const { striking, dashing, dashWait, guard, guardWait, parried, energy } = controls;
    const state = Object.freeze({ striking, dashing, dashWait, guard, guardWait, parried, energy });
    return Object.freeze({ fighter, body, controls: state, isOut: () => out[index] });
  });
  const { stepMs } = entries[0].body;
  let accumulator = 0;
  let time = 0;

  function reset() {
    entries.forEach(({ body }, index) => {
      body.place(arena.starts[index].x, arena.starts[index].y);
      steering[index].reset();
      out[index] = false;
    });
    accumulator = 0;
  }
  reset();

  function step() {
    for (let i = 0; i < entries.length; i += 1) {
      const { body } = entries[i];
      steering[i].step();
      const repaired = body.step();
      // Zdrowe ciało nie wymaga napraw: to błąd kodu, który je ruszał, więc ma zostawić ślad (§4.1).
      if (repaired > 0) logger.warn('fight', `wartości nieskończone w ciele zawodnika ${i} — naprawione węzły: ${repaired}`);
      if (isOut(arena, body.centerX(), body.centerY())) out[i] = true;
    }
    time += stepMs / 1000;
  }

  return {
    arena,
    fighters: Object.freeze(entries),
    act(index, intent) {
      if (!Number.isInteger(index) || index < 0 || index >= entries.length) {
        logger.warn('fight', `zamiar dla zawodnika, którego nie ma: ${typeof index === 'number' ? index : typeof index}`);
        return false;
      }
      return !out[index] && steering[index].act(intent);
    },
    update(elapsedMs) {
      // Powrót z nieaktywnej karty nie nadrabia minut jednym razem (§4.4), a błędny czas klatki to zero.
      accumulator += elapsedMs > 0 ? Math.min(elapsedMs, config.world.maxFrameMs) : 0;
      let steps = 0;
      while (accumulator >= stepMs) {
        step();
        accumulator -= stepMs;
        steps += 1;
      }
      return steps;
    },
    show(index, skin) {
      entries[index].body.show(skin, accumulator / stepMs);
    },
    reset,
    time: () => time,
  };
}
