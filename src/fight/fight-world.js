// Świat walki (E12-02, kontrakt K-6): arena i zawodnicy liczeni razem stałym krokiem (§4.4), niezależnie od liczby
// klatek. Nie zna DOM, sieci ani wejścia: scena (fight-scene.js) pyta go o pozy, a zamiary gracza i ciosy dołożą E13–E14.
// Dzięki temu ten sam świat działa w grze u hosta, w testach etapu i w pojedynku botów.

import { logger } from '../utils/logger.js';
import { createArena, isOut } from './arena.js';
import { FIGHT_CONFIG } from './fight-config.js';
import { createFighterBody } from './fighter-body.js';

/**
 * @param {ReadonlyArray<import('./fighter-parser.js').Fighter>} fighters zawodnicy (K-5) w kolejności miejsc startu
 * @param {typeof FIGHT_CONFIG} [config]
 * @returns {{
 *   arena: import('./arena.js').Arena,
 *   fighters: ReadonlyArray<{ fighter: import('./fighter-parser.js').Fighter,
 *     body: ReturnType<typeof createFighterBody>, isOut: () => boolean }>,
 *   update: (elapsedMs: number) => number,
 *   show: (index: number, skin: ReturnType<typeof import('./fighter-skin.js').createFighterSkin>) => void,
 *   reset: () => void,
 *   time: () => number,
 * }} fighters — isOut: zawodnik wypadł z areny; spada dalej, bo na wysokim ekranie widać jeszcze
 *   miejsce pod kadrem, ale do gry już nie wraca; update — przesuwa świat o miniony czas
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
  const entries = fighters.map((fighter, index) => {
    const body = createFighterBody(fighter, config);
    body.setGround(arena.platform);
    return Object.freeze({ fighter, body, isOut: () => out[index] });
  });
  const { stepMs } = entries[0].body;
  let accumulator = 0;
  let time = 0;

  function reset() {
    entries.forEach(({ body }, index) => {
      body.place(arena.starts[index].x, arena.starts[index].y);
      out[index] = false;
    });
    accumulator = 0;
  }
  reset();

  function step() {
    for (let i = 0; i < entries.length; i += 1) {
      const { body } = entries[i];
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
