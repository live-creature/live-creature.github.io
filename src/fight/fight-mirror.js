// Lustro walki u gościa (E17-03, D-02): mecz liczy host, a gość odtwarza go z wiadomości K-2 — stanu, póz i zdarzeń. Na zewnątrz
// to mecz z tymi samymi odczytami co u hosta (K-6), więc scena, paski, gesty i dźwięki działają na nim bez zmian.
//
// Pozy pokazuje bufor, czyli z opóźnieniem, a stan i zdarzenia przychodzą od razu. Pokazane od razu wyprzedziłyby obraz:
// „K.O.” przed ciosem. Dlatego czekają na pierwszą pozę, która przyszła po nich — kanał jest uporządkowany, a host wysyła
// je w chwili zmiany, więc to pierwszy obraz, na którym ta zmiana jest. Gdy mecz staje, następnej pozy może nie być;
// wtedy czekają tylko tyle, ile wynosi opóźnienie obrazu.
//
// Zamiary gościa idą do hosta i u niego działają: lustro nie zgaduje, czy zawodnik ruszy, więc act nigdy nie mówi, że
// zadziałał. Bez DOM; zegar podaje wołający albo strona.

import { logger } from '../utils/logger.js';
import { createArena } from './arena.js';
import { FIGHT_CONFIG } from './fight-config.js';
import { createFightPoseBuffer } from './fight-pose-buffer.js';
import { isFightPose } from './fight-pose.js';

const GUEST = 1; // numer zawodnika gościa (K-2)
// Czas klatek zostaje w tyle za zegarem strony o tyle, ile strona zwleka z klatką; więcej znaczy przerwę (ukryta karta).
const MAX_FRAME_LAG_MS = 100;

/**
 * Zawodnik na ekranie gościa: odczyty jak u zawodnika świata, z ostatniej pokazanej pozy.
 * @param {import('./fighter-parser.js').Fighter} fighter
 * @param {{ x: number, y: number }} start miejsce startu, na którym stoi do pierwszej pozy
 * @param {1 | -1} look w którą stronę ma wtedy przeciwnika
 * @param {number} turnS ile trwa obrót na ekranie
 */
function createActor(fighter, start, look, turnS) {
  const masses = fighter.chains.flatMap((chain) => [...chain.masses]);
  const mass = masses.reduce((sum, value) => sum + value, 0);
  const center = { x: 0, y: 0 };
  function locate(nodes) {
    let [x, y] = [0, 0];
    for (let i = 0; i < masses.length; i += 1) {
      x += masses[i] * nodes[2 * i];
      y += masses[i] * nodes[2 * i + 1];
    }
    center.x = x / mass;
    center.y = y / mass;
  }

  const side = look * fighter.facing;
  const nodes = Float64Array.from(fighter.chains.flatMap((chain) => [...chain.nodes]));
  locate(nodes);
  for (let i = 0; i < nodes.length; i += 2) {
    nodes[i] = start.x + center.x + side * (nodes[i] - center.x);
    nodes[i + 1] += start.y;
  }
  locate(nodes);
  /** @type {import('./fight-pose-buffer.js').ShownFighter} */
  let now = { side, nodes, life: 1, energy: 1, dashWait: 0, guardWait: 0, grounded: true, stunned: false, out: false, parry: false, block: false };
  let lastSide = side;
  let world = 0;
  let turnedAt = -Infinity; // czas świata, w którym obraz odwrócił zawodnika

  return {
    entry: Object.freeze({
      fighter,
      body: Object.freeze({
        size: fighter.size,
        centerX: () => center.x,
        centerY: () => center.y,
        facing: () => now.side,
        grounded: () => now.grounded,
        isStunned: () => now.stunned,
      }),
      controls: Object.freeze({
        guard: () => (now.parry ? 'parry' : now.block ? 'block' : 'none'),
        energy: () => now.energy,
        dashWait: () => now.dashWait,
        guardWait: () => now.guardWait,
      }),
      isOut: () => now.out,
      life: () => now.life,
    }),
    /** Nowy obraz; isJump — inna runda niż na poprzednim: host postawił zawodników od nowa, bez obrotu na ekranie. */
    take(shown, time, isJump) {
      now = shown;
      world = time;
      if (isJump) turnedAt = -Infinity;
      else if (now.side !== lastSide) turnedAt = world;
      lastSide = now.side;
      locate(now.nodes);
    },
    /** Jak body.show u hosta (fighter-body.js): −1 to postać sprzed obrotu, 0 — zwężona do kreski, 1 — już odwrócona. */
    show(skin) {
      const left = Math.max(0, 1 - (world - turnedAt) / turnS);
      skin.fold(center.x, Math.cos(Math.PI * left));
      let from = 0;
      for (const chain of skin.chains) {
        for (let k = 0; k < chain.nodes.length; k += 1) chain.nodes[k] = now.nodes[from + k];
        chain.widths.fill(now.side);
        from += chain.nodes.length;
      }
    },
  };
}

/**
 * @param {readonly [import('./fighter-parser.js').Fighter, import('./fighter-parser.js').Fighter]} fighters zawodnicy
 *   z unpackFighter, w kolejności numerów
 * @param {{
 *   send: (intent: import('./controls.js').Intent, seenAt: number) => boolean,
 *   onPaused?: (paused: boolean) => void,
 *   arena?: string,
 *   config?: typeof FIGHT_CONFIG,
 *   clock?: () => number,
 * }} options arena — nazwa areny od hosta; send — zamiar gościa i czas świata obrazu, na który patrzył; onPaused —
 *   mecz stanął albo ruszył, w chwili, w której widać to na obrazie; clock — zegar strony w ms, ten sam co klatek ekranu
 * @returns {{
 *   match: Pick<ReturnType<typeof import('./match.js').createMatch>,
 *     'arena' | 'fighters' | 'show' | 'time' | 'shownTime' | 'subscribe' | 'act' | 'update' | 'state' | 'timeLeft' | 'onChange' | 'onMove'>,
 *   state: (state: import('./match.js').MatchState, paused: boolean) => void,
 *   pose: (pose: unknown) => void,
 *   event: (event: import('./hits.js').FightEvent | ({ type: 'move' } & import('./match.js').Move)) => void,
 * }} match — mecz dla ekranu (K-6): wszystko, co oddaje, jest z chwili obrazu; z ciała i sterowania zawodników są tylko
 *   odczyty, których używa ekran; act — wysyła zamiar gościa i zawsze oddaje false, bo skutek zna dopiero host; update —
 *   następna klatka: 1, gdy obraz się zmienił, 0 — gdy stoi; state, pose, event — wiadomości hosta w kolejności przyjścia
 */
export function createFightMirror(
  fighters,
  { send, onPaused = () => {}, arena: arenaName, config = FIGHT_CONFIG, clock = () => performance.now() },
) {
  const arena = createArena(arenaName, config.arena);
  const counts = fighters.map(({ chains }) => chains.reduce((sum, { nodes }) => sum + nodes.length / 2, 0));
  const buffer = createFightPoseBuffer(counts, config);
  const actors = fighters.map((fighter, index) => createActor(fighter, arena.starts[index], index === 0 ? 1 : -1, config.turn.showS));
  const [changes, events, moves] = [new Set(), new Set(), new Set()];
  const waiting = []; // stany i zdarzenia, których jeszcze nie ma na obrazie: { at, until, show }
  let frameAt = NaN; // chwila bieżącej klatki na zegarze strony
  let shownAt = -Infinity; // klatka hosta, którą widać
  let round = null; // runda na obrazie; null — nie było jeszcze żadnej pozy
  let world = 0;
  let left = config.match.roundS;
  let paused = false;
  let walk = null; // ostatni marsz gościa
  /** @type {import('./match.js').MatchState} */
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

  /** Błąd jednego słuchacza nie zatrzymuje obrazu ani pozostałych. */
  function tell(listeners, value, name) {
    for (const listener of [...listeners]) {
      try {
        listener(value);
      } catch (error) {
        logger.error(`fight:${name}`, error);
      }
    }
  }

  function showState(next, isPaused) {
    state = next;
    tell(changes, state, state.phase);
    if (isPaused === paused) return;
    paused = isPaused;
    onPaused(paused);
    // Po zerwaniu host zatrzymuje marsz gościa, a drążek trzymany przez całą przerwę sam już się nie odezwie.
    if (!paused && walk !== null && walk.x !== 0) send(walk, world);
  }

  function wait(show) {
    // Przed pierwszą pozą nie ma obrazu, na który trzeba by czekać.
    if (buffer.size() === 0) show();
    else waiting.push({ at: Infinity, until: Infinity, show });
  }

  function flush() {
    while (waiting.length > 0 && (shownAt >= waiting[0].at || frameAt >= waiting[0].until)) waiting.shift().show();
  }

  const listen = (listeners) => (listener) => {
    if (typeof listener !== 'function') throw new TypeError('Słuchacz walki musi być funkcją (K-6).');
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  };

  return {
    match: Object.freeze({
      arena,
      fighters: Object.freeze(actors.map(({ entry }) => entry)),
      show: (index, skin) => actors[index].show(skin),
      time: () => world,
      shownTime: () => world, // bufor wygładza czas świata razem z pozami
      timeLeft: () => left,
      state: () => state,
      subscribe: listen(events),
      onChange: listen(changes),
      onMove: listen(moves),
      act(index, intent) {
        if (index !== GUEST) return false;
        if (intent.type === 'walk') walk = intent;
        send(intent, world);
        return false;
      },
      update(elapsedMs) {
        // Czas klatek jest równy, a chwila, w której strona zdąży zawołać update — nie; obraz według niej by drżał.
        const next = frameAt + elapsedMs;
        const latest = clock();
        frameAt = next <= latest && next >= latest - MAX_FRAME_LAG_MS ? next : latest;
        const shown = buffer.sample(frameAt);
        if (shown !== null) {
          for (let i = 0; i < 2; i += 1) actors[i].take(shown.fighters[i], shown.world, shown.round !== round);
          ({ time: shownAt, round, world, left } = shown);
        }
        flush();
        return shown === null ? 0 : 1;
      },
    }),
    state(next, isPaused) {
      wait(() => showState(next, isPaused));
      if (!isPaused) return;
      for (const item of waiting) if (item.at === Infinity) item.until = clock() + config.mirror.delayMs;
    },
    pose(pose) {
      if (!isFightPose(pose, counts)) {
        logger.warn('fight', 'poza nie pasuje do zawodników — pomijam');
        return;
      }
      if (!buffer.push(pose, clock())) return;
      for (const item of waiting) {
        if (item.at !== Infinity) continue;
        item.at = pose.time;
        item.until = Infinity;
      }
    },
    event(event) {
      wait(() => tell(event.type === 'move' ? moves : events, event, event.type));
    },
  };
}
