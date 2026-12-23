// Ciało zawodnika (E12-01): opis z rysunku (K-5) postawiony na wspólnym silniku (K-3, createBody). Silnik nie zna ról,
// więc tutaj każda część dostaje swoją sztywność, a trafienie wraca jako rola — tego potrzebują sterowanie i ciosy.
// Ogłuszony zawodnik wiotczeje, a po czasie sam wstaje (E12-03) — równowagę i wstawanie liczy silnik, tu jest tylko
// zegar ogłuszenia. Ciało nie rysuje: skóra (fighter-skin.js) bierze z niego węzły raz na klatkę.
// Zwrot do przeciwnika (E16-06) fizyka robi w jednej chwili (body.turn), a skóra dostaje krótki obrót: postać zwęża się
// wokół środka masy do kreski i rozszerza już odwrócona, jak kartka odwracana na drugą stronę.
// Krokuje je świat walki, bez własnej pętli (§4.4): fazami silnika (prepare, begin, settle, finish — K-3 wersja 10),
// żeby obaj zawodnicy szli przez tę samą pętlę poprawek; step() robi to samo dla jednego ciała.
// Bez DOM; parametry w fight-config.js (grupa motion).

import { createBody } from '../creature/creature.js';
import { FIGHT_CONFIG } from './fight-config.js';

const hasWings = (chains) => chains.some(({ role }) => role === 'wing');

/** Grawitacja zawodnika, w jego wielkościach na s²: skrzydła ją zmniejszają (D-35). */
export function gravityOf({ chains }, { motion } = FIGHT_CONFIG) {
  return hasWings(chains) ? motion.wings.gravity : motion.body.gravity;
}

/**
 * @param {import('./fighter-parser.js').Fighter} fighter opis zawodnika (K-5): stoi na y = 0, środek masy nad x = 0
 * @param {typeof FIGHT_CONFIG} [config]
 * @returns {Omit<ReturnType<typeof createBody>, 'poke' | 'setTone' | 'turn'> & {
 *   prepare: () => number,
 *   poke: (x: number, y: number, options?: { reach?: number, strength?: number, whole?: number, sway?: number,
 *     aim?: { x: number, y: number } | null, seen?: { positions: Float64Array, widths: Float64Array } | null }) =>
 *     { chain: number, role: string, strikes: boolean } | null,
 *   stun: (seconds: number) => void,
 *   knockOut: () => void,
 *   wake: () => void,
 *   isStunned: () => boolean,
 *   turn: (showS?: number) => void,
 *   show: (skin: ReturnType<typeof import('./fighter-skin.js').createFighterSkin>, share?: number) => void,
 * }} ciało silnika w jednostkach areny, łańcuchy w kolejności opisu; prepare — początek kroku jak w silniku,
 *   a do tego zegar ogłuszenia i poza do wygładzania między krokami (show); poke — szturchnięcie, wynik mówi, w którą część
 *   trafiło (null — w żadną); stun — ogłuszenie na podany czas symulacji: ciało wiotczeje, potem odzyskuje siły
 *   i wstaje; następne ogłuszenie nie skraca trwającego; knockOut — nokaut: wiotkie aż do place albo wake;
 *   wake — koniec ogłuszenia albo nokautu przed czasem: siły wracają jak zwykle; isStunned — czy jest wiotkie;
 *   turn — odwrócenie ciała jak w silniku, a na ekranie obrót przez podany czas symulacji (0 — bez obrotu);
 *   show — wpisuje węzły, stronę i obrót do skóry tego zawodnika, a kreski przelicza jej pose(); share — ile
 *   ostatniego kroku już minęło (0…1, domyślnie cały), żeby ruch między krokami był równy
 */
export function createFighterBody(fighter, config = FIGHT_CONFIG) {
  const { stiffnessHz, wakeS, body: changes, wings } = config.motion;
  const { setTone, ...body } = createBody(
    { size: fighter.size, chains: fighter.chains.map((chain) => ({ ...chain, stiffnessHz: stiffnessHz[chain.role] })) },
    hasWings(fighter.chains) ? { ...changes, ...wings } : changes,
  );
  const last = Float64Array.from(body.positions); // węzły sprzed ostatniego kroku
  const stepS = body.stepMs / 1000;
  let stunS = 0; // ile ogłuszenia zostało
  let weakS = 0; // ile potrwa jeszcze powrót sił
  let lastX = body.centerX(); // środek masy sprzed ostatniego kroku
  let turnS = 0; // ile zostało z obrotu na ekranie po ostatnim kroku
  let turnForS = 1; // ile ma trwać cały

  /** Raz na krok, przed silnikiem: poza sprzed kroku i zegar ogłuszenia. */
  function tick() {
    last.set(body.positions);
    lastX = body.centerX();
    turnS = Math.max(0, turnS - stepS);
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
      lastX = body.centerX();
      turnS = 0;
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
    turn(showS = 0) {
      body.turn();
      last.set(body.positions); // wygładzanie między krokami nie może przeciągać węzłów przez całe ciało
      lastX = body.centerX();
      turnS = showS;
      turnForS = showS;
    },
    poke(x, y, options) {
      const chain = body.poke(x, y, options);
      if (chain < 0) return null;
      const { role, strikes } = fighter.chains[chain];
      return { chain, role, strikes };
    },
    show(skin, share = 1) {
      // Tuż po odwróceniu −1 pokazuje postać tak jak przed nim, 0 — zwężoną do kreski, a 1 — już odwróconą.
      const left = turnS > 0 ? Math.min(turnForS, turnS + (1 - share) * stepS) / turnForS : 0;
      skin.fold(body.centerX() - (body.centerX() - lastX) * (1 - share), Math.cos(Math.PI * left));
      let next = 0;
      for (let i = 0; i < skin.chains.length; i += 1) {
        const { nodes, widths } = skin.chains[i];
        widths.fill(body.facing());
        for (let k = 0; k < nodes.length; k += 1) {
          nodes[k] = body.positions[next] - (body.positions[next] - last[next]) * (1 - share);
          next += 1;
        }
      }
    },
  };
}
