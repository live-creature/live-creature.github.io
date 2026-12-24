// Testy meczu (E16-01): przebieg od gotowości do „Jeszcze raz”, punkty i remisy z chwili przegranej, limit czasu rundy
// i dogrywka. Najpierw same reguły na udawanym świecie, potem całe mecze na prawdziwym.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CREATURE_CONFIG } from '../../src/creature/creature-config.js';
import { FIGHT_CONFIG } from '../../src/fight/fight-config.js';
import { createFightWorld } from '../../src/fight/fight-world.js';
import { parseFighter } from '../../src/fight/fighter-parser.js';
import { createMatch } from '../../src/fight/match.js';
import { seeded } from './body-measure.js';
import { FIGHTER_DRAWINGS } from '../../src/fight/fighter-drawings.js';
import { createScriptPlayer } from './script-player.js';

const { winsNeeded, countdownS, roundS, resultS } = FIGHT_CONFIG.match;
const { rewindS } = FIGHT_CONFIG.controls.guard;
const STEP_MS = CREATURE_CONFIG.physics.stepMs;
const { stickman, squat } = Object.fromEntries(
  ['stickman', 'squat'].map((name) => [name, parseFighter(FIGHTER_DRAWINGS[name]).fighter]),
);
const RELEASE = { type: 'guard', down: false };
const TAP = { type: 'tap', x: 0, y: 0 };

/** Udawany świat: czas płynie z update, a zdarzenia i zatrzymanie po ciosie ustawia test. */
function fakeWorld(count = 2) {
  const listeners = [];
  const queue = [];
  let time = 0;
  const world = {
    arena: {},
    fighters: Array.from({ length: count }, () => ({})),
    acts: [],
    resets: 0,
    dancers: [],
    drainAt: null,
    frozen: false,
    act: (index, intent) => world.acts.push([index, intent.type]) > 0,
    update(elapsedMs) {
      if (!world.frozen) time += elapsedMs / 1000;
      for (const event of queue.splice(0)) listeners.forEach((listener) => listener(event));
      return 1;
    },
    show() {},
    drainFrom: (at) => (world.drainAt = at),
    celebrate: (index) => world.dancers.push(index),
    reset: () => (world.resets += 1),
    time: () => time,
    shownTime: () => time,
    subscribe: (listener) => listeners.push(listener),
    /** Przegrane, które świat zgłosi w najbliższym update. */
    lose: (...events) => queue.push(...events),
  };
  return world;
}

function setup() {
  const world = fakeWorld();
  const match = createMatch(world);
  const states = [];
  match.onChange((state) => states.push(state));
  const run = (seconds, frameMs = 10) => {
    for (let i = 0; i < Math.round((seconds * 1000) / frameMs); i += 1) match.update(frameMs);
  };
  const start = () => [0, 1].forEach((index) => match.setReady(index, true));
  const toRound = () => run(countdownS + 0.05);
  /** Runda przegrana przez zawodnika victim, razem z pokazaniem wyniku. */
  const lose = (victim) => {
    world.lose({ type: 'ringout', since: world.time(), victim });
    run(resultS + 0.05);
  };
  return { world, match, states, run, start, toRound, lose, phase: () => match.state().phase };
}

test('marsz (E16-08): drążek wychylony w odliczaniu działa od początku rundy, a wynik zatrzymuje obu', () => {
  const { world, match, start, toRound, lose } = setup();
  start();
  assert.equal(match.act(0, { type: 'walk', x: 1 }), false, 'w odliczaniu jeszcze nie idzie');
  assert.deepEqual(world.acts, []);
  toRound();
  assert.deepEqual(world.acts, [[0, 'walk']]);
  assert.equal(match.act(1, { type: 'walk', x: -1 }), true);
  world.acts.length = 0;
  lose(1);
  assert.deepEqual(world.acts, [[0, 'walk'], [1, 'walk']], 'koniec rundy: obaj stają');
  world.acts.length = 0;
  match.act(1, { type: 'walk', x: 0 });
  toRound();
  assert.deepEqual(world.acts, [[0, 'walk'], [1, 'walk']], 'nowa runda zaczyna się z drążkami tak, jak są trzymane');
});

test('mecz rusza dopiero, gdy gotowi są obaj; gotowość da się cofnąć', () => {
  const { world, match, states, run, phase } = setup();
  assert.deepEqual([phase(), match.state().round, match.timeLeft()], ['ready', 0, roundS]);
  assert.equal(match.setReady(1, true), true);
  run(5);
  assert.deepEqual([phase(), match.state().ready], ['ready', [false, true]]);
  assert.equal(match.setReady(1, true), false, 'druga taka sama gotowość nic nie zmienia');
  match.setReady(1, false);
  match.setReady(0, true);
  assert.equal(phase(), 'ready');
  assert.equal(world.resets, 0);
  match.setReady(1, true);
  assert.deepEqual([phase(), match.state().round, match.state().count, world.resets], ['countdown', 1, Math.ceil(countdownS), 1]);
  assert.equal(states.length, 4);
  assert.equal(match.setReady(0, true), false, 'w trakcie meczu gotowość nie ma znaczenia');
});

test('wstrzymana runda (E17-02): czas stoi, działania przepadają, a wznowienie poprzedza odliczanie', () => {
  const { world, match, states, run, start, toRound } = setup();
  start();
  toRound();
  run(2);
  const [time, left] = [world.time(), match.timeLeft()];
  match.setPaused(true);
  match.setPaused(true);
  world.acts.length = 0;
  states.length = 0;
  run(5);
  assert.equal(match.update(16), 0);
  assert.equal(match.act(0, TAP), false);
  assert.equal(match.act(0, { type: 'walk', x: 1 }), false);
  assert.equal(match.act(1, RELEASE), true, 'puszczenie obrony przechodzi zawsze');
  assert.deepEqual(states, [], 'samo wstrzymanie nie zmienia stanu meczu');

  match.setPaused(false);
  assert.deepEqual(states.map(({ phase, count }) => [phase, count]), [['round', countdownS]]);
  run(countdownS - 0.05);
  assert.equal(match.act(0, TAP), false, 'w odliczaniu walka jeszcze stoi');
  assert.equal(world.time(), time);
  assert.deepEqual(world.acts, [[1, 'guard']]);
  run(0.1);
  assert.deepEqual(states.map(({ count }) => count), [3, 2, 1, 0]);
  assert.ok(states.every(({ phase, round }) => phase === 'round' && round === 1));
  assert.deepEqual(world.acts, [[1, 'guard'], [0, 'walk']], 'drążek wychylony w przerwie działa od wznowienia');
  assert.equal(match.act(0, TAP), true);
  assert.ok(Math.abs(match.timeLeft() - left) < 0.1, 'przerwa nie zabiera czasu rundy');
});

test('przerwane odliczanie — przed rundą i przed wznowieniem — zaczyna się od nowa, a wynik po prostu czeka', () => {
  const { match, run, start, toRound, world, phase } = setup();
  const pause = () => [true, false].forEach(match.setPaused);
  start();
  run(countdownS - 0.5);
  assert.equal(match.state().count, 1);
  pause();
  assert.deepEqual([phase(), match.state().count], ['countdown', countdownS]);
  toRound();
  pause();
  run(countdownS - 0.5);
  pause();
  assert.deepEqual([phase(), match.state().count], ['round', countdownS]);
  toRound();
  assert.equal(match.state().count, 0);
  world.lose({ type: 'ringout', since: world.time(), victim: 0 });
  run(0.02);
  assert.equal(phase(), 'result');
  match.setPaused(true);
  run(resultS + 1);
  assert.equal(phase(), 'result');
  match.setPaused(false);
  assert.equal(match.state().count, 0);
  run(resultS);
  assert.equal(phase(), 'countdown');
});

test('błędna gotowość nic nie zmienia, a mecz ma dokładnie dwóch zawodników', () => {
  const { match, phase } = setup();
  for (const [index, ready] of [[2, true], [-1, true], ['0', true], [0, 1], [0, undefined]]) assert.equal(match.setReady(index, ready), false);
  assert.equal(phase(), 'ready');
  assert.throws(() => createMatch(fakeWorld(1)), TypeError);
  assert.throws(() => match.onChange(null), TypeError);
});

test('odliczanie: po jednej zmianie na sekundę, a długa przerwa między klatkami go nie przeskakuje', () => {
  const { match, states, run, start, phase } = setup();
  start();
  match.update(60_000);
  assert.deepEqual([phase(), match.state().count], ['countdown', Math.ceil(countdownS)]);
  states.length = 0;
  run(countdownS);
  const counts = Array.from({ length: Math.ceil(countdownS) - 1 }, (_, i) => Math.ceil(countdownS) - 1 - i);
  assert.deepEqual(states.map(({ phase: name, count }) => [name, count]), [...counts.map((count) => ['countdown', count]), ['round', 0]]);
  for (const wrong of [NaN, -5, undefined]) match.update(wrong);
  assert.equal(phase(), 'round');
});

test('zawodnicy sterują tylko w rundzie, ale puszczenie obrony przechodzi zawsze', () => {
  const { world, match, start, toRound, run, phase } = setup();
  const tries = () => [match.act(0, TAP), match.act(1, { type: 'guard', down: true }), match.act(1, RELEASE)];
  assert.deepEqual(tries(), [false, false, true]);
  start();
  assert.deepEqual(tries(), [false, false, true]);
  toRound();
  assert.deepEqual(tries(), [true, true, true]);
  world.lose({ type: 'ko', since: world.time(), victim: 1 });
  run(0.1);
  assert.equal(phase(), 'result');
  assert.deepEqual(tries(), [false, false, true]);
  assert.equal(match.act(0, null), false);
});

test(`rundy do ${winsNeeded} wygranych, wynik rundy przez chwilę na ekranie, a po meczu „Jeszcze raz” od zera`, () => {
  const { world, match, run, start, toRound, lose, phase } = setup();
  start();
  toRound();
  world.lose({ type: 'ko', since: world.time(), attacker: 0, victim: 1 });
  run(0.05);
  assert.deepEqual([phase(), match.state().wins, match.state().outcome], ['result', [1, 0], { winner: 0, by: 'ko' }]);
  assert.deepEqual(world.dancers, [0], 'zwycięzca tańczy (E18-03)');
  run(resultS - 0.2);
  assert.equal(phase(), 'result');
  run(0.3);
  assert.deepEqual([phase(), match.state().round, match.state().outcome], ['countdown', 2, null]);
  toRound();
  lose(0);
  toRound();
  for (let wins = 2; wins <= winsNeeded; wins += 1) {
    assert.equal(match.state().winner, null);
    lose(1);
    if (wins < winsNeeded) toRound();
  }
  assert.deepEqual([phase(), match.state().winner, match.state().wins, match.state().outcome], ['over', 0, [winsNeeded, 1], { winner: 0, by: 'ringout' }]);
  const { resets } = world;
  run(10);
  assert.deepEqual([phase(), world.resets], ['over', resets], 'koniec meczu czeka na graczy');
  match.setReady(0, true);
  assert.deepEqual([phase(), match.state().ready, match.state().winner], ['over', [true, false], 0]);
  match.setReady(1, true);
  const { ready, round, wins, winner, outcome } = match.state();
  assert.deepEqual({ phase: phase(), ready, round, wins, winner, outcome }, { phase: 'countdown', ready: [false, false], round: 1, wins: [0, 0], winner: null, outcome: null });
});

test('rundę przegrywa ten, kto przegrał wcześniej, choć świat ogłosił to później; ta sama chwila to remis bez punktu', () => {
  const { world, match, run, start, toRound } = setup();
  start();
  toRound();
  const now = world.time();
  world.lose({ type: 'ringout', since: now, victim: 0 }, { type: 'ko', since: now - rewindS, attacker: 0, victim: 1 });
  run(0.05);
  assert.deepEqual(match.state().outcome, { winner: 0, by: 'ko' });
  run(resultS);
  toRound();
  world.lose({ type: 'ko', since: now, attacker: 1, victim: 0 }, { type: 'ko', since: now, attacker: 0, victim: 1 });
  run(0.05);
  assert.deepEqual([match.state().outcome, match.state().wins], [{ winner: null, by: 'ko' }, [1, 0]]);
  assert.deepEqual(world.dancers, [0], 'po remisie nikt nie tańczy');
  run(resultS);
  assert.deepEqual([match.state().phase, match.state().round], ['countdown', 3], 'po remisie gra się następną rundę');
});

test('przegrana po rozstrzygnięciu nie zmienia wyniku, a ta z odliczania kończy rundę zaraz po jej starcie', () => {
  const { world, match, run, start, toRound, phase } = setup();
  start();
  toRound();
  world.lose({ type: 'ringout', since: world.time(), victim: 1 });
  run(0.05);
  world.lose({ type: 'ringout', since: world.time(), victim: 0 }); // zwycięzca spada, gdy widać już wynik
  run(0.05);
  assert.deepEqual(match.state().wins, [1, 0]);
  run(resultS);
  assert.equal(phase(), 'countdown');
  world.lose({ type: 'ringout', since: world.time(), victim: 0 });
  run(0.05);
  assert.equal(phase(), 'countdown');
  toRound();
  assert.deepEqual([phase(), match.state().wins], ['result', [1, 1]], 'inaczej runda nie miałaby końca');
});

test('limit czasu: zegar rundy idzie czasem świata, a po nim zaczyna się dogrywka zapowiedziana światu', () => {
  const { world, match, states, run, start, toRound } = setup();
  start();
  toRound();
  assert.ok(Math.abs(world.drainAt - world.time() - roundS) < 0.1, 'świat od początku rundy wie, od kiedy życie ubywa');
  run(10);
  const left = match.timeLeft();
  assert.ok(Math.abs(left - (roundS - 10)) < 0.1, `zostało ${left}`);
  world.frozen = true;
  run(1);
  assert.equal(match.timeLeft(), left, 'zatrzymanie po ciosie nie zabiera czasu rundy');
  world.frozen = false;
  states.length = 0;
  run(roundS);
  assert.deepEqual(states.map(({ phase, overtime }) => [phase, overtime]), [['round', true]]);
  assert.equal(match.timeLeft(), 0);
  world.lose({ type: 'ko', since: world.time(), attacker: 1, victim: 0 });
  run(0.05);
  assert.deepEqual([match.state().phase, match.state().overtime, match.state().wins], ['result', true, [0, 1]]);
  run(resultS);
  assert.deepEqual([match.state().overtime, match.timeLeft()], [false, roundS], 'następna runda zaczyna od pełnego czasu');
});

test('stan to zamrożone dane do JSON; słuchacz, który zmienia mecz albo rzuca, nie cofa innych', (t) => {
  t.mock.method(console, 'error', () => {});
  const { match, start } = setup();
  const seen = [];
  match.onChange(() => {
    throw new Error('słuchacz');
  });
  match.onChange((state) => state.phase === 'ready' && match.setReady(1, true)); // bot: zawsze gotowy
  const stop = match.onChange((state) => seen.push(state.phase));
  match.setReady(0, true);
  assert.deepEqual([match.state().phase, seen], ['countdown', ['countdown']], 'ostatni słuchacz nie dostaje stanu, którego już nie ma');
  stop();
  start();
  assert.equal(seen.length, 1);
  const state = match.state();
  assert.deepEqual(JSON.parse(JSON.stringify(state)), state);
  assert.ok(Object.isFrozen(state) && Object.isFrozen(state.wins) && Object.isFrozen(state.ready));
});

test('mecz podaje dalej odczyty świata, ale nie jego reset', () => {
  const { world, match } = setup();
  for (const name of ['arena', 'fighters', 'show', 'time', 'shownTime', 'subscribe']) assert.equal(match[name], world[name], name);
  assert.equal(match.reset, undefined);
});

/** Prawdziwy mecz; players — czy grają zawodnicy ze skryptu. */
function realMatch({ config = FIGHT_CONFIG, players = null } = {}) {
  const world = createFightWorld([stickman, squat], config);
  const match = createMatch(world, config);
  const scripts = players === null ? [] : players.map((seed, who) => createScriptPlayer(match, who, { random: seeded(seed) }));
  const events = [];
  match.subscribe((event) => events.push(event));
  const run = (seconds, until = () => false) => {
    for (let time = 0; time < seconds && !until(); time += STEP_MS / 1000) {
      scripts.forEach((script) => script.step());
      match.update(STEP_MS);
    }
  };
  [0, 1].forEach((index) => match.setReady(index, true));
  return { match, events, run, phase: () => match.state().phase };
}

test('prawdziwy mecz ze skryptu dochodzi do końca, a punkty zgadzają się z przegranymi', () => {
  const { match, events, run, phase } = realMatch({ players: [5, 6] });
  const outcomes = [];
  match.onChange((state) => state.phase === 'result' && outcomes.push(state.outcome));
  run(600, () => phase() === 'over');
  const { winner, wins } = match.state();
  assert.equal(phase(), 'over');
  assert.equal(wins[winner], winsNeeded);
  assert.ok(wins[1 - winner] < winsNeeded);
  assert.deepEqual(wins, [0, 1].map((who) => outcomes.filter((outcome) => outcome.winner === who).length));
  assert.ok(events.filter(({ type }) => type === 'ko' || type === 'ringout').length >= outcomes.length);
});

test('dogrywka w prawdziwej walce: bez ciosów kończy się remisem, a po ciosie pada trafiony, choć nikt już nie atakuje', () => {
  const config = { ...FIGHT_CONFIG, match: { ...FIGHT_CONFIG.match, roundS: 2 } };
  const lasts = 1 / FIGHT_CONFIG.match.overtimeDrain;
  const { match, events, run, phase } = realMatch({ config });
  const toRound = () => run(countdownS + 0.1, () => phase() === 'round');
  toRound();
  const [a, b] = match.fighters;
  run(3);
  assert.deepEqual([phase(), match.state().overtime, events.length], ['round', true, 0]);
  assert.ok(a.life() < 1 && a.life() === b.life());
  run(lasts);
  assert.deepEqual([phase(), match.state().outcome, match.state().wins], ['result', { winner: null, by: 'ko' }, [0, 0]]);

  run(resultS + 0.1, () => phase() === 'countdown');
  toRound();
  assert.equal(a.life(), 1);
  events.length = 0;
  // Obok siebie na środku platformy, żeby szarża na pewno dosięgła.
  a.body.place(-160, 0);
  b.body.place(120, 0);
  run(0.4);
  assert.equal(match.act(0, { type: 'dash', x: a.body.centerX() - FIGHT_CONFIG.controls.dash.maxPull * a.fighter.size, y: a.body.centerY() }), true);
  run(2 + lasts, () => phase() !== 'round');
  assert.deepEqual(events.map(({ type, attacker, victim }) => [type, attacker, victim]), [['hit', 0, 1], ['ko', null, 1]]);
  assert.deepEqual([phase(), match.state().outcome, a.life() > 0], ['result', { winner: 0, by: 'ko' }, true]);
});

test('ruchy (E17-03): słychać każde stuknięcie i szarżę, które zadziałały, a nic poza nimi', (t) => {
  t.mock.method(console, 'error', () => {});
  const { world, match, start, toRound } = setup();
  const moves = [];
  match.onMove(() => {
    throw new Error('słuchacz z błędem');
  });
  const stop = match.onMove(({ player, move }) => moves.push([player, move]));
  start();
  match.act(0, TAP);
  assert.deepEqual(moves, [], 'przed rundą ruch przepada');
  toRound();
  match.act(0, TAP);
  match.act(1, { type: 'dash', x: 0, y: 0 });
  for (const intent of [{ type: 'walk', x: 1 }, { type: 'guard', down: true }, RELEASE]) match.act(0, intent);
  assert.deepEqual(moves, [[0, 'tap'], [1, 'dash']]);
  world.act = () => false; // np. szarża w przerwie
  match.act(1, { type: 'dash', x: 0, y: 0 });
  assert.equal(moves.length, 2);
  world.act = () => true;
  stop();
  match.act(0, TAP);
  assert.equal(moves.length, 2);
  assert.throws(() => match.onMove(null), TypeError);
});
