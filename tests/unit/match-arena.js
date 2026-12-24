// Atrapy areny dla testów meczu host–gość (match-link.test.js): stan meczu i poza w zapisie K-2 oraz arena hosta, która
// robi tylko to, co każe test. Plik nie jest testem (nazwa bez `.test`).

import { FIGHT_CONFIG } from '../../src/fight/fight-config.js';

/** Nazwa areny, którą atrapa hosta podaje gościowi. */
export const ARENA_NAME = 'arena-1';

/** Ustawienia z drugą, inaczej ustawioną areną „proba”: na jednej arenie nie widać, czy nazwa doszła na miejsce (D-44). */
export const TWO_ARENAS = {
  ...FIGHT_CONFIG,
  arena: {
    ...FIGHT_CONFIG.arena,
    list: [...FIGHT_CONFIG.arena.list, { name: 'proba', width: 2000, height: 1000, platform: { left: 700, right: 1500, top: 500 }, starts: [900, 1300] }],
  },
};

export const matchState = (part = {}) => ({ phase: 'ready', ready: [false, false], round: 0, count: 0, overtime: false, wins: [0, 0], outcome: null, winner: null, ...part });

/** Poza o podanym czasie klatki hosta (ms): obaj zawodnicy z dwoma węzłami. */
export const barePose = (time) => ({
  time,
  world: time / 1000,
  round: 1,
  left: 60,
  fighters: [0, 1].map(() => ({ side: 1, bars: [1, 1, 0, 0], states: ['grounded'], nodes: [0, 0, 10, 10] })),
});

// Arena z meczem, który robi tylko to, co każe test: zapisuje wywołania, a stan, zdarzenie i pozę podaje test.
export function createFakeArena(choice, onExit) {
  const [changes, events] = [new Set(), new Set()];
  const listen = (set) => (listener) => {
    set.add(listener);
    return () => set.delete(listener);
  };
  let state = matchState();
  const arena = {
    name: ARENA_NAME,
    choice,
    onExit,
    acts: [],
    readiness: [],
    lastPose: null,
    destroyed: 0,
    paused: false,
    trip: null,
    fighters: [{ name: 'panda' }, { name: 'hydra' }],
    state: () => state,
    setReady(index, ready) {
      arena.readiness.push([index, ready]);
      return true;
    },
    act(index, intent) {
      arena.acts.push([index, intent]);
      return true;
    },
    onChange: listen(changes),
    subscribe: listen(events),
    pose: () => arena.lastPose,
    setPaused: (paused) => (arena.paused = paused),
    setTrip: (ms) => (arena.trip = ms),
    destroy: () => (arena.destroyed += 1),
    change(part) {
      state = matchState(part);
      for (const listener of changes) listener(state);
    },
    emit(event) {
      for (const listener of events) listener(event);
    },
    get listeners() {
      return changes.size + events.size;
    },
  };
  return arena;
}
