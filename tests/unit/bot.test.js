// Testy bota (E16-02): gra tymi samymi zamiarami co gracz, dobiera siłę do odległości, broni się po czasie reakcji
// i pilnuje krawędzi. Ile który poziom wygrywa, mierzą mecze w testach etapu (tools/fight-stage-tests.mjs, część mecze).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CREATURE_CONFIG } from '../../src/creature/creature-config.js';
import { createBot, returnRise } from '../../src/fight/bot.js';
import { FIGHT_CONFIG } from '../../src/fight/fight-config.js';
import { createFightWorld } from '../../src/fight/fight-world.js';
import { gravityOf } from '../../src/fight/fighter-body.js';
import { parseFighter } from '../../src/fight/fighter-parser.js';
import { createMatch } from '../../src/fight/match.js';
import { rosterFighter } from '../../src/fight/roster.js';
import { seeded } from './body-measure.js';
import { FIGHTER_DRAWINGS } from '../../src/fight/fighter-drawings.js';

const { bot: BOT, controls: CONTROLS, match: MATCH } = FIGHT_CONFIG;
const STEP_MS = CREATURE_CONFIG.physics.stepMs;
const SIZE = FIGHT_CONFIG.arena.fighterSize;
const LEVELS = Object.keys(BOT.levels);
const { stickman, squat, longArms } = Object.fromEntries(
  ['stickman', 'squat', 'longArms'].map((name) => [name, parseFighter(FIGHTER_DRAWINGS[name]).fighter]),
);

/** Poziom z podmienionymi ustawieniami. */
const tuned = (level, change) => ({
  ...FIGHT_CONFIG,
  bot: { ...BOT, levels: { ...BOT.levels, [level]: { ...BOT.levels[level], ...change } } },
});

/** Bot gra pierwszym zawodnikiem, a drugi stoi albo robi to, co każe test. */
function setup({ level = 'normal', seed = 1, config = FIGHT_CONFIG, foe = squat } = {}) {
  const world = createFightWorld([stickman, foe], config);
  const acts = [];
  const spied = {
    ...world,
    act(who, intent) {
      const done = world.act(who, intent);
      acts.push({ who, intent, done, time: world.time() });
      return done;
    },
  };
  const bot = createBot(spied, 0, { level, random: seeded(seed), config });
  const events = [];
  world.subscribe((event) => events.push(event));
  const run = (seconds, until = () => false) => {
    for (let i = 0; i < Math.round((1000 * seconds) / STEP_MS) && !until(); i += 1) {
      bot.step();
      world.update(STEP_MS);
    }
  };
  const [me, other] = world.fighters;
  return { world, me, other, acts, events, run };
}

test('ustawienia: poziomy od łatwego do trudnego są coraz szybsze i dokładniejsze, a nieznany to błąd', () => {
  assert.deepEqual(LEVELS, ['easy', 'normal', 'hard']);
  for (let i = 1; i < LEVELS.length; i += 1) {
    const [weaker, stronger] = [BOT.levels[LEVELS[i - 1]], BOT.levels[LEVELS[i]]];
    assert.ok(stronger.thinkS[0] < weaker.thinkS[0] && stronger.thinkS[1] < weaker.thinkS[1]);
    assert.ok(stronger.reactionS < weaker.reactionS && stronger.error < weaker.error && stronger.guardShare > weaker.guardShare);
  }
  assert.ok(BOT.levels.hard.reactionS >= 0.15, 'szybciej człowiek nie zareaguje');
  assert.ok(BOT.patience >= CONTROLS.strikeShare, 'działanie, na które bot czeka, jest uderzeniem');
  for (const level of ['insane', '', 'toString']) assert.throws(() => setup({ level }), TypeError);
});

test('droga stuknięcia i szarży w ustawieniach zgadza się z tym, jak daleko naprawdę niosą', () => {
  for (const fighter of [stickman, squat, longArms]) {
    const travel = (act) => {
      const world = createFightWorld([fighter]);
      const { body } = world.fighters[0];
      const from = world.arena.platform.minX + 0.3 * SIZE;
      body.place(from, 0);
      const wait = (seconds) => {
        for (let i = 0; i < (1000 * seconds) / STEP_MS; i += 1) world.update(STEP_MS);
      };
      wait(0.3);
      assert.equal(world.act(0, act(body)), true);
      wait(1.5);
      return (body.centerX() - from) / SIZE;
    };
    const tap = (power) => travel((body) => ({ type: 'tap', x: body.centerX() - 0.25 * SIZE, y: body.centerY() + 0.05 * SIZE, power }));
    const dash = (pull) => travel((body) => ({ type: 'dash', x: body.centerX() - pull * SIZE, y: body.centerY() }));
    const measured = [tap(0), tap(1), dash(1.001 * CONTROLS.dash.minPull), dash(CONTROLS.dash.maxPull)];
    [...BOT.tapTravel, ...BOT.dashTravel].forEach((wanted, i) => assert.ok(Math.abs(measured[i] - wanted) < 0.15, `ruch ${i}: ${measured[i].toFixed(2)} zamiast ${wanted}`));
  }
});

test('to samo ziarno daje tę samą walkę, inne — inną', () => {
  const play = (seed) => {
    const { acts, run } = setup({ seed });
    run(6);
    return acts;
  };
  assert.deepEqual(play(3), play(3));
  assert.notDeepEqual(play(3), play(4));
});

test('gracza, który tylko stoi, bot pokonuje do końca, także na krawędzi: odskakuje i bierze rozpęd (E16-07)', () => {
  for (const [name, fighter] of [['stickman', stickman], ['panda', rosterFighter('panda')]]) {
    for (let seed = 1; seed <= 5; seed += 1) {
      const world = createFightWorld([stickman, fighter]);
      const bot = createBot(world, 1, { level: 'hard', random: seeded(seed) });
      let [lastHit, isDone] = [0, false];
      world.subscribe(({ type }) => {
        if (type === 'hit') lastHit = world.time();
        if (type === 'ko' || type === 'ringout') isDone = true;
      });
      while (!isDone && world.time() < 40) {
        bot.step();
        world.update(STEP_MS);
        assert.ok(world.time() - lastHit < 12, `${name}, ziarno ${seed}: bez ciosu od ${lastHit.toFixed(1)} s`);
      }
      assert.ok(isDone, `${name}, ziarno ${seed}: runda bez końca`);
    }
  }
});

test('każdy poziom sam podchodzi i trafia stojącego, a sterowaniem rusza tylko swoim zawodnikiem', () => {
  for (const level of LEVELS) {
    const { acts, events, run } = setup({ level });
    run(15, () => events.some(({ type }) => type === 'hit'));
    assert.deepEqual([events[0]?.type, events[0]?.attacker], ['hit', 0], level);
    assert.ok(acts.every(({ who, intent }) => who === 0 && ['tap', 'dash', 'guard'].includes(intent.type)));
  }
});

test('ładuje tyle czasu, ile trzymałby palec gracz: mocne stuknięcie nie pada od razu po poprzednim ruchu', () => {
  const { acts, run } = setup({ level: 'hard', config: tuned('hard', { thinkS: [0, 0] }) });
  run(12);
  const moves = acts.filter(({ intent }) => intent.type !== 'guard');
  assert.ok(moves.length > 5);
  for (let i = 1; i < moves.length; i += 1) {
    const { intent, time } = moves[i];
    const needed = intent.type === 'dash' ? BOT.dashAimS : intent.power * CONTROLS.tap.chargeS;
    assert.ok(time - moves[i - 1].time >= needed - 1e-9, `${intent.type} ${intent.power}: ${time - moves[i - 1].time} s`);
  }
});

test('obrona: na szarżę z daleka odpowiada nie wcześniej niż po czasie reakcji i zwykle ją paruje albo blokuje', () => {
  let [guarded, saved, struck] = [0, 0, 0];
  for (let seed = 1; seed <= 20; seed += 1) {
    // Bot, który sam nie atakuje, żeby widać było samą obronę.
    const { world, me, other, acts, events, run } = setup({ level: 'hard', seed, config: tuned('hard', { guardShare: 1, thinkS: [60, 60] }) });
    // Bliżej niż na starcie: z miejsca startu szarża nie dolatuje do przeciwnika.
    other.body.place(me.body.centerX() + 1.5 * SIZE, 0);
    run(0.4);
    const at = world.time();
    assert.equal(world.act(1, { type: 'dash', x: other.body.centerX() + CONTROLS.dash.maxPull * SIZE, y: other.body.centerY() }), true);
    run(1.5);
    const press = acts.find(({ intent }) => intent.type === 'guard' && intent.down);
    if (press !== undefined) {
      guarded += 1;
      assert.ok(press.time - at >= BOT.levels.hard.reactionS - 1e-9, `reakcja ${press.time - at}`);
      assert.ok(acts.some(({ intent, time }) => intent.type === 'guard' && !intent.down && time > press.time) || me.body.isStunned(), 'puszcza przycisk');
      assert.equal(me.controls.guard(), 'none');
    }
    if (events.some(({ type, blocked }) => type === 'parry' || blocked)) saved += 1;
    else if (events.some(({ type }) => type === 'hit')) struck += 1;
  }
  assert.ok(guarded >= 18, `obron ${guarded}`);
  assert.ok(saved > 2 * struck, `obronionych ${saved}, trafionych ${struck}`);
  const calm = setup({ level: 'hard', config: tuned('hard', { guardShare: 0, thinkS: [60, 60] }) });
  calm.run(0.4);
  calm.world.act(1, { type: 'dash', x: calm.other.body.centerX() + SIZE, y: calm.other.body.centerY() });
  calm.run(1.5);
  assert.equal(calm.acts.length, 0, 'bez obrony stoi');
});

test('krawędź: nie skacze za przeciwnikiem, który spadł, ani w pustkę przy brzegu', () => {
  for (const level of LEVELS) {
    for (let seed = 1; seed <= 4; seed += 1) {
      const { world, me, other, run } = setup({ level, seed });
      other.body.place(world.arena.platform.maxX + 1.5 * SIZE, 3 * SIZE); // już poza grą, ale dalej „z prawej”
      me.body.place(world.arena.platform.maxX - 0.4 * SIZE, 0);
      run(12);
      assert.equal(me.isOut(), false, `${level}, ziarno ${seed}`);
    }
  }
});

test('leżący na przeciwniku za krawędzią zbiera energię na jeden mocny powrót, zamiast tracić ją na próby (E16-08)', () => {
  // Świat, w którym bot nie spada, choć środek ciała ma za krawędzią. Tylko zapisuje zamiary.
  const { world, me } = setup();
  const acts = [];
  let energy = 0.1;
  const { maxX } = world.arena.platform;
  const still = { ...me.body, centerX: () => maxX + 0.2 * SIZE, centerY: () => -0.1 * SIZE, isStunned: () => false, grounded: () => true, velocities: new Float64Array(me.body.velocities.length) };
  let time = 0;
  const hanging = {
    ...world,
    time: () => time,
    fighters: [{ ...me, body: still, isOut: () => false, controls: { ...me.controls, energy: () => energy } }, world.fighters[1]],
    act: (who, intent) => acts.push(intent) > 0,
  };
  const bot = createBot(hanging, 0, { level: 'hard', random: seeded(1) });
  for (; time < 3; time += 0.05) bot.step();
  assert.equal(acts.length, 0, 'bez energii czeka');
  energy = 1;
  for (; time < 3.5; time += 0.05) bot.step();
  assert.equal(acts[0].type, 'dash');
  const [outward, down] = [acts[0].x - still.centerX(), acts[0].y - still.centerY()];
  assert.ok(outward > 0 && down > 0, 'naciąg na zewnątrz i w dół, czyli lot do środka i w górę');
  const [rise, wanted] = [down / outward, returnRise(-0.1, me.fighter)];
  assert.ok(Math.abs(rise - wanted) < 1e-9, `kierunek z wysokości, na której jest: ${rise}, oczekiwany ${wanted}`);
});

test('zepchnięty za krawędź wraca: po czasie reakcji szarżuje do góry i do środka, także spod góry platformy (D-42)', () => {
  // Wysokość postawienia: jak stojący i już o pół postaci niżej — dawniej lot z takiej głębi zatrzymywał się na ścianie.
  for (const y of [0, 0.5 * SIZE]) {
    for (let seed = 1; seed <= 4; seed += 1) {
      const { world, me, other, acts, run } = setup({ level: 'hard', seed });
      other.body.place(world.arena.platform.minX + 0.4 * SIZE, 0);
      me.body.place(world.arena.platform.maxX + 0.35 * SIZE, y);
      run(0.9 * BOT.levels.hard.reactionS);
      assert.equal(acts.length, 0, 'najpierw musi to zauważyć');
      run(0.2);
      assert.deepEqual([acts[0].intent.type, acts[0].done], ['dash', true]);
      assert.ok(acts[0].intent.x > me.body.centerX() && acts[0].intent.y > me.body.centerY() - SIZE);
      run(2);
      assert.equal(me.isOut(), false, `postawiony na ${y}, ziarno ${seed}`);
    }
  }
});

test('kierunek powrotu: z każdej głębokości, z której szarża doniesie, leci się nim najdalej w bok (E19-07)', () => {
  const { me } = setup();
  const { maxSpeed } = FIGHT_CONFIG.controls.dash;
  const gravity = gravityOf(me.fighter);
  /** Jak daleko w bok jest lecący, gdy ostatni raz mija górę platformy; −1 — nie sięga jej. */
  const reachOf = (rise, depth) => {
    const [side, up] = [maxSpeed / Math.hypot(1, rise), (maxSpeed * rise) / Math.hypot(1, rise)];
    const left = up ** 2 - 2 * gravity * depth;
    return left < 0 ? -1 : (side * (up + Math.sqrt(left))) / gravity;
  };
  const deepest = maxSpeed ** 2 / (2 * gravity);
  let last = 0;
  for (const depth of [-0.6, -0.2, 0, 0.3, 0.6, 0.95 * deepest]) {
    const rise = returnRise(depth, me.fighter);
    assert.ok(rise > last, `im niżej, tym stromiej: ${rise} po ${last}`);
    last = rise;
    for (let other = 0.1; other < 20; other *= 1.1) {
      assert.ok(reachOf(rise, depth) >= reachOf(other, depth) - 1e-9, `głębokość ${depth}: ${rise} gorsze od ${other}`);
    }
  }
  const lost = returnRise(2 * deepest, me.fighter);
  assert.ok(Number.isFinite(lost) && lost > last, 'spoza zasięgu prawie pionowo');
});

test('kto leży na przeciwniku, sam z niego schodzi', () => {
  for (let seed = 1; seed <= 4; seed += 1) {
    const { me, other, run } = setup({ level: 'easy', seed, config: tuned('easy', { thinkS: [0.2, 0.4] }) });
    me.body.place(other.body.centerX(), -1.1 * SIZE);
    run(0.5);
    assert.equal(me.body.grounded(), false, 'leży na przeciwniku');
    run(3.5, () => me.body.grounded());
    assert.equal(me.body.grounded(), true, `ziarno ${seed}`);
  }
});

test('w meczu: pierwszy ruch rundy idzie na przeciwnika, bo ruchy odrzucone w odliczaniu nie liczą się jako chybione', () => {
  const config = { ...FIGHT_CONFIG, match: { ...MATCH, resultS: 1 } };
  for (let seed = 1; seed <= 6; seed += 1) {
    const world = createFightWorld([stickman, squat], config);
    const match = createMatch(world, config);
    const bot = createBot(match, 1, { level: 'hard', random: seeded(seed), config });
    const { body, controls } = world.fighters[1];
    const speedX = () => body.masses.reduce((sum, mass, i) => sum + mass * body.velocities[2 * i], 0);
    [0, 1].forEach((index) => match.setReady(index, true));
    while (controls.attack() === 0) {
      const before = speedX();
      bot.step();
      if (controls.attack() > 0) assert.ok(speedX() < before, `ziarno ${seed}: bot z prawej rusza w lewo`);
      match.update(STEP_MS);
      assert.ok(match.timeLeft() > 0, 'bot atakuje przed dogrywką');
    }
  }
});

test('w meczu: w odliczaniu i po rundzie nic nie robi, a w każdej następnej gra dalej', () => {
  const config = { ...FIGHT_CONFIG, match: { ...MATCH, countdownS: 1, resultS: 1 } };
  const world = createFightWorld([stickman, squat], config);
  const match = createMatch(world, config);
  const bots = [0, 1].map((who) => createBot(match, who, { level: 'hard', random: seeded(7 + who), config }));
  const attacks = new Map();
  [0, 1].forEach((index) => match.setReady(index, true));
  for (let time = 0; time < 400 && match.state().phase !== 'over'; time += STEP_MS / 1000) {
    const before = world.fighters.map(({ controls }) => controls.attack());
    bots.forEach((bot) => bot.step());
    const { phase, round } = match.state();
    world.fighters.forEach(({ controls }, i) => {
      if (controls.attack() === before[i]) return;
      assert.equal(phase, 'round');
      attacks.set(`${round}:${i}`, true);
    });
    match.update(STEP_MS);
  }
  const { phase, round } = match.state();
  assert.equal(phase, 'over');
  assert.equal(attacks.size, 2 * round, 'każdy atakował w każdej rundzie');
});
