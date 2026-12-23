// Ciało zawodnika (E12-01): opis z rysunku (K-5) postawiony na wspólnym silniku (K-3, createBody). Silnik nie zna ról,
// więc tutaj każda część dostaje swoją sztywność, a trafienie wraca jako rola — tego potrzebują sterowanie i ciosy.
// Ogłuszony zawodnik wiotczeje, a po czasie sam wstaje (E12-03) — równowagę i wstawanie liczy silnik, tu jest tylko
// zegar ogłuszenia. Ciało nie rysuje: skóra (fighter-skin.js) bierze z niego węzły raz na klatkę.
// Krokuje je świat walki, bez własnej pętli (§4.4): fazami silnika (prepare, begin, settle, finish — K-3 wersja 10),
// żeby obaj zawodnicy szli przez tę samą pętlę poprawek; step() robi to samo dla jednego ciała.
// Bez DOM; parametry w fight-config.js (grupa motion).

import { createBody } from '../creature/creature.js';
import { FIGHT_CONFIG } from './fight-config.js';

/**
 * @param {import('./fighter-parser.js').Fighter} fighter opis zawodnika (K-5): stoi na y = 0, środek masy nad x = 0
 * @param {typeof FIGHT_CONFIG} [config]
 * @returns {Omit<ReturnType<typeof createBody>, 'poke' | 'setTone'> & {
 *   prepare: () => number,
 *   poke: (x: number, y: number, options?: { reach?: number, strength?: number, whole?: number, sway?: number,
 *     aim?: { x: number, y: number } | null }) =>
 *     { chain: number, role: string, strikes: boolean } | null,
 *   stun: (seconds: number) => void,
 *   knockOut: () => void,
 *   wake: () => void,
 *   isStunned: () => boolean,
 *   show: (skin: ReturnType<typeof import('./fighter-skin.js').createFighterSkin>, share?: number) => void,
 * }} ciało silnika w jednostkach areny, łańcuchy w kolejności opisu; prepare — początek kroku jak w silniku,
 *   a do tego zegar ogłuszenia i poza do wygładzania między krokami (show); poke — szturchnięcie, wynik mówi, w którą część
 *   trafiło (null — w żadną); stun — ogłuszenie na podany czas symulacji: ciało wiotczeje, potem odzyskuje siły
 *   i wstaje; następne ogłuszenie nie skraca trwającego; knockOut — nokaut: wiotkie aż do place albo wake;
 *   wake — koniec ogłuszenia albo nokautu przed czasem: siły wracają jak zwykle; isStunned — czy jest wiotkie; show — wpisuje węzły do skóry tego zawodnika, a kreski przelicza jej pose(); share — ile
 *   ostatniego kroku już minęło (0…1, domyślnie cały), żeby ruch między krokami był równy
 */
export function createFighterBody(fighter, config = FIGHT_CONFIG) {
  const { stiffnessHz, wakeS, body: changes } = config.motion;
  const { setTone, ...body } = createBody(
    { size: fighter.size, chains: fighter.chains.map((chain) => ({ ...chain, stiffnessHz: stiffnessHz[chain.role] })) },
    changes,
  );
  const last = Float64Array.from(body.positions); // węzły sprzed ostatniego kroku
  const stepS = body.stepMs / 1000;
  let stunS = 0; // ile ogłuszenia zostało
  let weakS = 0; // ile potrwa jeszcze powrót sił

  /** Raz na krok, przed silnikiem: poza sprzed kroku i zegar ogłuszenia. */
  function tick() {
    last.set(body.positions);
    if (stunS > 0) stunS -= stepS;
    else if (weakS > 0) {
      weakS -= stepS;
      setTone(1 - Math.max(0, weakS) / wakeS);
    }
  }

  return {
    ...body,
    step() {
      tick();
      return body.step();
    },
    prepare() {
      tick();
      return body.prepare();
    },
    place(x, y, angle) {
      body.place(x, y, angle);
      last.set(body.positions);
      stunS = 0;
      weakS = 0;
      setTone(1);
    },
    stun(seconds) {
      if (!(seconds > 0 && Number.isFinite(seconds))) return;
      stunS = Math.max(stunS, seconds);
      weakS = wakeS;
      setTone(0);
    },
    knockOut() {
      stunS = Infinity;
      weakS = wakeS;
      setTone(0);
    },
    wake() {
      stunS = 0;
    },
    isStunned: () => stunS > 0,
    poke(x, y, options) {
      const chain = body.poke(x, y, options);
      if (chain < 0) return null;
      const { role, strikes } = fighter.chains[chain];
      return { chain, role, strikes };
    },
    show(skin, share = 1) {
      let next = 0;
      for (let i = 0; i < skin.chains.length; i += 1) {
        const { nodes } = skin.chains[i];
        for (let k = 0; k < nodes.length; k += 1) {
          nodes[k] = body.positions[next] - (body.positions[next] - last[next]) * (1 - share);
          next += 1;
        }
      }
    },
  };
}
