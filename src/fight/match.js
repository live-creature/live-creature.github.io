// Mecz (E16-01, D-26): rundy, wynik i to, kiedy zawodnicy sterują. Gotowość obu → odliczanie → runda → wynik rundy →
// następne odliczanie albo koniec meczu; po nim gotowość obu to „Jeszcze raz”. Ciosy, życie i wypadnięcie liczy świat
// walki (fight-world.js), a mecz czyta z jego zdarzeń tylko przegrane.
// Kto przegrał rundę, rozstrzyga chwila przegranej (since), a nie kolejność zdarzeń: nokaut jest ogłaszany później, niż
// padł cios. Dwie przegrane w tej samej chwili to remis — nikt nie dostaje punktu, a runda jest grana od nowa. Limit
// czasu rundy nie wskazuje zwycięzcy, tylko zaczyna dogrywkę, w której życie obu ubywa samo (hits.js): czekanie przestaje
// się opłacać temu, kto ma go mniej, a runda zawsze ma koniec.
// Mecz stoi przed światem, a nie obok niego: ma te same odczyty co świat, więc scena, gesty i bot dostają jeden obiekt,
// a zamiar gracza nie ominie odliczania. Resetu świata nie wystawia, bo miejscami startu rządzą rundy.
// Zegar przychodzi z zewnątrz, jak w świecie: mecz liczy czas, który dostaje w update, więc stoi razem z pętlą klatek,
// a testy rozgrywają go bez czekania. Czas samej rundy to czas świata — nie płynie, gdy walka staje po ciosie.
// Bez DOM i sieci (D-16); parametry w fight-config.js (grupa match).

import { logger } from '../utils/logger.js';
import { FIGHT_CONFIG } from './fight-config.js';

/**
 * Stan meczu: zwykłe dane do JSON, zamrożone; każda zmiana to nowy obiekt.
 * @typedef {Readonly<{
 *   phase: 'ready' | 'countdown' | 'round' | 'result' | 'over',
 *   ready: ReadonlyArray<boolean>,
 *   round: number,
 *   count: number,
 *   overtime: boolean,
 *   wins: ReadonlyArray<number>,
 *   outcome: Readonly<{ winner: number | null, by: 'ko' | 'ringout' }> | null,
 *   winner: number | null,
 * }>} MatchState
 *   phase — czeka na gotowość, odlicza, trwa runda, pokazuje wynik rundy, koniec meczu; ready — gotowość zawodników
 *   przed meczem i na „Jeszcze raz”; round — numer rundy od 1, razem z remisami, 0 przed meczem; count — ile sekund
 *   zostało w odliczaniu (3, 2, 1), poza nim 0; overtime — czy runda weszła w dogrywkę; wins — wygrane rundy;
 *   outcome — wynik ostatniej rundy: zwycięzca (null — remis) i sposób, także w fazie „over”; winner — zwycięzca meczu
 */

/**
 * @param {ReturnType<typeof import('./fight-world.js').createFightWorld>} world świat z dwoma zawodnikami; od tej
 *   chwili należy do meczu — tylko on go przesuwa i ustawia na miejscach startu
 * @param {typeof FIGHT_CONFIG} [config]
 * @returns {Pick<ReturnType<typeof import('./fight-world.js').createFightWorld>,
 *   'arena' | 'fighters' | 'act' | 'update' | 'show' | 'time' | 'subscribe'> & {
 *   state: () => MatchState,
 *   timeLeft: () => number,
 *   setReady: (index: number, ready: boolean) => boolean,
 *   onChange: (listener: (state: MatchState) => void) => () => void,
 * }} act — zamiar gracza, przyjmowany tylko w trakcie rundy; puszczenie obrony przechodzi zawsze, żeby przycisk trzymany
 *   przez koniec rundy nie zostawił bloku, a marsz sprzed rundy zaczyna się razem z nią; update — przesuwa mecz i świat o miniony czas, zwraca liczbę kroków świata;
 *   state — stan meczu; timeLeft — ile sekund zostało do dogrywki, po rundzie tyle, ile było na jej końcu; setReady —
 *   gotowość zawodnika przed meczem albo po nim, a gdy gotowi są obaj, zaczyna się nowy mecz; false — nic nie zmieniła;
 *   onChange — każda zmiana stanu, zwraca wypisanie się; słuchacz może wołać setReady
 */
export function createMatch(world, config = FIGHT_CONFIG) {
  if (world.fighters.length !== 2) throw new TypeError(`Mecz ma dwóch zawodników, a nie ${world.fighters.length}.`);
  const { winsNeeded, countdownS, roundS, resultS } = config.match;
  const listeners = new Set();
  const losses = []; // przegrane od ostatniego ustawienia zawodników
  const walks = [null, null]; // ostatni zamiar marszu każdego gracza, przyjęty w dowolnej fazie
  let left = 0; // ile sekund trwa jeszcze odliczanie albo pokazywanie wyniku
  let overtimeAt = Infinity; // chwila świata, w której zaczyna się dogrywka
  let roundLeft = roundS;
  /** @type {MatchState} */
  let state = Object.freeze({
    phase: 'ready',
    ready: Object.freeze([false, false]),
    round: 0,
    count: 0,
    overtime: false,
    wins: Object.freeze([0, 0]),
    outcome: null,
    winner: null,
  });

  world.subscribe((event) => {
    if (event.type === 'ko' || event.type === 'ringout') losses.push(event);
  });

  function change(part) {
    const next = Object.freeze({ ...state, ...part });
    state = next;
    for (const listener of [...listeners]) {
      try {
        listener(next);
      } catch (error) {
        logger.error(`match:${next.phase}`, error);
      }
      // Słuchacz zmienił stan (np. zgłosił gotowość bota): nowszy dostali już wszyscy, starszy tylko by go cofnął.
      if (state !== next) return;
    }
  }

  function nextRound(part = {}) {
    world.reset();
    losses.length = 0;
    left = countdownS;
    overtimeAt = Infinity;
    roundLeft = roundS;
    change({ phase: 'countdown', round: state.round + 1, count: Math.ceil(countdownS), overtime: false, outcome: null, ...part });
  }

  function startRound() {
    overtimeAt = world.time() + roundS;
    world.drainFrom(overtimeAt);
    // Drążek wychylony w odliczaniu działa od pierwszej chwili rundy: gracz nie musi go puszczać i wychylać znowu.
    walks.forEach((intent, index) => {
      if (intent !== null) world.act(index, intent);
    });
    change({ phase: 'round', count: 0 });
  }

  function endRound() {
    const since = Math.min(...losses.map((loss) => loss.since));
    const first = losses.filter((loss) => loss.since === since);
    const winner = first.length === 1 ? 1 - first[0].victim : null;
    left = resultS;
    // Zwycięzca z wychylonym drążkiem nie schodzi z areny, gdy na ekranie jest wynik.
    for (let i = 0; i < 2; i += 1) world.act(i, { type: 'walk', x: 0 });
    change({
      phase: 'result',
      wins: Object.freeze(state.wins.map((count, index) => (index === winner ? count + 1 : count))),
      outcome: Object.freeze({ winner, by: first[0].type }),
    });
  }

  function endResult() {
    const winner = state.wins.findIndex((count) => count >= winsNeeded);
    if (winner < 0) nextRound();
    else change({ phase: 'over', winner });
  }

  return Object.freeze({
    arena: world.arena,
    fighters: world.fighters,
    show: world.show,
    time: world.time,
    subscribe: world.subscribe,
    act(index, intent) {
      if (intent?.type === 'walk' && index in walks) walks[index] = intent;
      const isRelease = intent?.type === 'guard' && intent.down === false;
      return state.phase === 'round' || isRelease ? world.act(index, intent) : false;
    },
    update(elapsedMs) {
      const steps = world.update(elapsedMs);
      // Ta sama granica co w świecie: powrót z nieaktywnej karty nie przeskakuje odliczania.
      const elapsedS = elapsedMs > 0 ? Math.min(elapsedMs, config.world.maxFrameMs) / 1000 : 0;
      if (state.phase === 'round') {
        roundLeft = Math.max(0, overtimeAt - world.time());
        // Przegrana sprzed rundy (ktoś stoczył się z areny w odliczaniu) też ją kończy: świat drugi raz jej nie zgłosi.
        if (losses.length > 0) endRound();
        else if (roundLeft === 0 && !state.overtime) change({ overtime: true });
      } else if (state.phase === 'countdown') {
        left -= elapsedS;
        const count = Math.ceil(left);
        if (count <= 0) startRound();
        else if (count !== state.count) change({ count });
      } else if (state.phase === 'result') {
        left -= elapsedS;
        if (left <= 0) endResult();
      }
      return steps;
    },
    state: () => state,
    timeLeft: () => roundLeft,
    setReady(index, ready) {
      if (typeof ready !== 'boolean' || (index !== 0 && index !== 1)) {
        logger.warn('fight', 'gotowość z błędnym numerem zawodnika albo wartością');
        return false;
      }
      if ((state.phase !== 'ready' && state.phase !== 'over') || state.ready[index] === ready) return false;
      const both = Object.freeze(state.ready.map((value, i) => (i === index ? ready : value)));
      if (!both.every(Boolean)) change({ ready: both });
      else nextRound({ round: 1, ready: Object.freeze([false, false]), wins: Object.freeze([0, 0]), winner: null });
      return true;
    },
    onChange(listener) {
      if (typeof listener !== 'function') throw new TypeError('Słuchacz meczu musi być funkcją (K-6).');
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  });
}
