// Testy odkrywcy (E6-02; od E12-05 po podłodze, od E12-06 ze skokami): wybór z rejestru, wyprawy przez całą scenę
// z odstępem od ścian, rytm kroków i kołysanie, podskoki i skok w miejscu, niski sufit, wzrok na celu, rzut
// szturchnięciem, ciasna scena, waga przejścia i powtarzalność. Prawdziwy rig,
// menedżer i rejestr; atrapa tylko oczu i losowości.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBehaviorManager } from '../../src/creature/animation/behavior-manager.js';
import { BEHAVIORS } from '../../src/creature/animation/behaviors/registry.js';
import { CREATURE_CONFIG } from '../../src/creature/creature-config.js';
import { parseDrawing } from '../../src/creature/creature-parser.js';
import { createRig } from '../../src/creature/rig.js';
import { seeded } from './body-measure.js';
import { FIGHTER_DRAWINGS } from '../../src/fight/fighter-drawings.js';

const STEP_MS = CREATURE_CONFIG.physics.stepMs;
const STEP_S = STEP_MS / 1000;
const SETTINGS = CREATURE_CONFIG.explorer;

/** Parametry z inną skłonnością do skoków: share — część wypraw w podskokach i szansa na skok po dojściu. */
const jumpy = (share, leap = share) => ({ ...CREATURE_CONFIG, explorer: { ...SETTINGS, hopShare: share, leapShare: leap } });

/** Stworek na podłodze pod rysunkiem; side — miejsce na boki, above — nad głową, w osiach ciała. */
function setup({ side = 2, above = 3, seed = 4, mode = 'explorer', config = CREATURE_CONFIG } = {}) {
  const description = parseDrawing(FIGHTER_DRAWINGS.stickman);
  const rig = createRig(description, config);
  const unit = description.axis.length;
  const { minX, maxX, minY, maxY } = description.bounds;
  rig.setBounds(minX - side * unit, minY - above * unit, maxX + side * unit, maxY);
  const eyes = {
    target: null,
    lookAt: (x, y) => (eyes.target = { x, y }),
    lookAhead: () => (eyes.target = null),
  };
  const errors = [];
  const manager = createBehaviorManager({
    rig, eyes, description, behaviors: BEHAVIORS, config, random: seeded(seed), log: { error: (where, error) => errors.push(`${where}: ${error.message}`) },
  });
  if (mode) assert.equal(manager.select(mode), true);
  const run = (seconds, watch = () => {}) => {
    for (let i = 0; i < Math.round(seconds / STEP_S); i += 1) {
      rig.update(STEP_MS, manager.step);
      watch(i * STEP_S);
    }
  };
  return { rig, place: rig.place, eyes, errors, manager, description, unit, run, axes: () => rig.place.x() / unit };
}

test('odkrywca w rejestrze: po krótkim odpoczynku i rozejrzeniu się stworek rusza', () => {
  const creature = setup();
  assert.equal(creature.manager.current(), 'explorer');
  let started = Infinity;
  creature.run(4, (time) => {
    if (started === Infinity && Math.abs(creature.place.speed()) > 0.2 * creature.unit) started = time;
  });
  const longest = SETTINGS.firstRestS + SETTINGS.scoutMaxLooks * SETTINGS.scoutMaxHoldS + 0.5;
  assert.ok(started > SETTINGS.firstRestS && started < longest, `ruszył po ${started} s`);
  assert.deepEqual(creature.errors, []);
});

test('wyprawy: przez dwie minuty zwiedza całą scenę, nie dotyka ścian, a między wyprawami stoi', () => {
  const creature = setup();
  const { rig, unit, description, run } = creature;
  const [wallLow, wallHigh] = [description.bounds.minX - 2 * unit, description.bounds.maxX + 2 * unit];
  let [low, high, resting, trips, walking, nearest] = [0, 0, 0, 0, false, Infinity];
  run(120, () => {
    const pace = Math.abs(creature.place.speed()) / unit;
    if (!walking && pace > 0.25) [walking, trips] = [true, trips + 1];
    if (pace < 0.06) [walking, resting] = [false, resting + STEP_S];
    low = Math.min(low, creature.axes());
    high = Math.max(high, creature.axes());
    rig.pose();
    for (const { points } of rig.strokes) for (let i = 0; i < points.length; i += 2) nearest = Math.min(nearest, points[i] - wallLow, wallHigh - points[i]);
  });
  assert.ok(trips >= 10, `wypraw ${trips}`);
  assert.ok(high - low > 2.5, `zwiedził od ${low} do ${high} osi`);
  assert.ok(resting > 20, `stał ${resting} s`);
  assert.ok(nearest > 0.02 * unit, `tusz ${nearest / unit} osi od ściany`);
  assert.deepEqual(creature.errors, []);
});

test('marsz: prędkość pulsuje w rytmie kroków, ciało kołysze się i nie odrywa od podłogi, falowanie przycicha', () => {
  const creature = setup({ config: jumpy(0) });
  const { rig, place, unit, run } = creature;
  let quietest = 1;
  const trace = [];
  const tilt = () => Math.atan2(rig.nodes[0] - rig.nodes.at(-2), rig.nodes.at(-1) - rig.nodes[1]);
  run(40, () => {
    rig.pose();
    quietest = Math.min(quietest, rig.controls.sway);
    if (Math.abs(place.speed()) > 0.2 * unit) trace.push({ pace: Math.abs(place.speed()) / unit, tilt: tilt(), standing: place.standing() });
  });
  const paces = trace.map(({ pace }) => pace);
  assert.ok(Math.max(...paces) > 0.6 && Math.max(...paces) < 1.1, `najszybciej ${Math.max(...paces)} osi/s`);
  const tilts = trace.map((record) => record.tilt);
  assert.ok(Math.max(...tilts) - Math.min(...tilts) > 0.06, `kołysanie ${Math.max(...tilts) - Math.min(...tilts)} rad`);
  assert.ok(Math.max(...tilts.map(Math.abs)) < 0.25, 'nie przewraca się w marszu');
  assert.ok(trace.filter(({ standing }) => standing).length > 0.97 * trace.length, 'idzie po podłodze');
  assert.ok(quietest < 0.6, `falowanie w marszu ${quietest}`);
});

test('wzrok: przed ruszeniem i w marszu patrzy tam, dokąd idzie, a w odpoczynku wolny', () => {
  const creature = setup();
  const { eyes, place, rig, unit, run } = creature;
  let [right, wrong, free] = [0, 0, 0];
  run(60, () => {
    if (eyes.target === null) free += 1;
    else if (Math.abs(place.speed()) > 0.3 * unit) {
      if (Math.sign(eyes.target.x - rig.chain.positions[0]) === Math.sign(place.speed())) right += 1;
      else wrong += 1;
    }
  });
  assert.ok(right > 500 && wrong < 0.02 * right, `zgodnie ${right}, odwrotnie ${wrong}`);
  assert.ok(free > 500, 'wzrok bywa wolny');
});

test('odruchy wygrywają: rzucony w marszu ląduje, odpoczywa i dopiero potem zwiedza dalej (K-4)', () => {
  const creature = setup();
  const { rig, place, eyes, unit, run } = creature;
  for (let i = 0; i < 1000 && Math.abs(place.speed()) < 0.4 * unit; i += 1) rig.update(STEP_MS, creature.manager.step);
  assert.equal(rig.poke(rig.chain.positions[6] + 10, rig.chain.positions[7], 40, 'push'), true);
  run(0.1);
  assert.equal(place.thrown(), true);
  assert.equal(eyes.target, null, 'w locie wzrok wolny');
  let landed = Infinity;
  let again = Infinity;
  run(10, (time) => {
    if (landed === Infinity && !place.thrown()) landed = time;
    if (landed < Infinity && again === Infinity && Math.abs(place.speed()) > 0.3 * unit) again = time;
  });
  assert.ok(landed < 4, `stanął po ${landed} s`);
  assert.ok(again - landed >= SETTINGS.restMinS * 0.9 && again < 10, `odpoczywał ${again - landed} s`);
});

test('ciasna scena: stworek wypełnia całą scenę — odkrywca stoi i nie szuka celu wzrokiem', () => {
  const creature = setup({ side: 0.05 });
  let looked = 0;
  let airborne = 0;
  creature.run(60, () => {
    looked += creature.eyes.target === null ? 0 : 1;
    airborne += creature.place.standing() ? 0 : 1;
  });
  assert.equal(looked, 0);
  assert.ok(airborne > 20, 'nad głową jest miejsce, więc czasem podskakuje');
  assert.ok(Math.abs(creature.axes()) < 0.05, `przesunął się o ${creature.axes()} osi`);
});

test('waga przejścia skaluje marsz; te same wejścia i ziarno — ta sama wędrówka', () => {
  const trace = () => {
    const creature = setup({ seed: 9 });
    creature.run(15);
    return [...creature.rig.chain.positions];
  };
  assert.deepEqual(trace(), trace());
  // Przejście z postoju: prędkość rośnie razem z wagą, bez szarpnięcia.
  const creature = setup({ mode: null, config: jumpy(0) });
  creature.run(1);
  creature.manager.select('explorer');
  let jerk = 0;
  let last = creature.place.speed();
  creature.run(5, () => {
    jerk = Math.max(jerk, Math.abs(creature.place.speed() - last) / STEP_S / creature.unit);
    last = creature.place.speed();
  });
  assert.ok(jerk < 3 * CREATURE_CONFIG.stride.accelAxes, `szarpnięcie ${jerk} osi/s²`);
});

test('po wyjściu z trybu stworek staje tam, gdzie jest', () => {
  const creature = setup();
  for (let i = 0; i < 1000 && Math.abs(creature.place.speed()) < 0.4 * creature.unit; i += 1) creature.rig.update(STEP_MS, creature.manager.step);
  const from = creature.axes();
  creature.manager.select('idle');
  creature.run(2);
  assert.ok(Math.abs(creature.axes() - from) < 0.3, `przeszedł jeszcze ${creature.axes() - from} osi`);
  assert.ok(Math.abs(creature.place.speed()) < 0.05 * creature.unit);
});

/** Skoki w zapisie ruchu: od oderwania do lądowania — droga i największa wysokość stóp w osiach. */
function watchJumps(creature, seconds) {
  const { rig, place, unit, run } = creature;
  const foot = 2 * rig.chain.count - 1;
  const jumps = [];
  let jump = null;
  run(seconds, () => {
    const up = -(rig.chain.positions[foot] - rig.chain.restPose[foot]) / unit;
    if (!place.standing()) {
      jump ??= { from: creature.axes(), high: 0, frames: 0, looking: 0 };
      jump.high = Math.max(jump.high, up);
      jump.frames += 1;
      jump.looking += creature.eyes.target === null ? 0 : 1;
    } else if (jump) {
      // Drgnięcie stopy w marszu to nie skok.
      if (jump.frames * STEP_S > 0.15) jumps.push({ ...jump, way: creature.axes() - jump.from, air: jump.frames * STEP_S });
      jump = null;
    }
  });
  return jumps;
}

test('podskoki: wyprawa do celu kilkoma równymi skokami, ze wzrokiem na celu, bez dotykania ścian (D-32)', () => {
  const creature = setup({ config: jumpy(1, 0) });
  const jumps = watchJumps(creature, 60);
  assert.ok(jumps.length > 15, `skoków ${jumps.length}`);
  for (const { way, high, air, looking, frames } of jumps) {
    assert.ok(Math.abs(way) > 0.05 && Math.abs(way) < 1.4 * SETTINGS.hopAxes, `skok o ${way.toFixed(2)} osi`);
    assert.ok(high > 0.04 && high < 1.5 * SETTINGS.hopHeightAxes, `na wysokość ${high.toFixed(2)} osi`);
    assert.ok(air < 1, `w powietrzu ${air.toFixed(2)} s`);
    assert.equal(looking, frames, 'wzrok na celu');
  }
  assert.ok(jumps.some(({ way }) => way > 0) && jumps.some(({ way }) => way < 0), 'w obie strony');
  assert.equal(creature.rig.energy(), 1, 'skoki nie kosztują energii szturchnięć');
  assert.deepEqual(creature.errors, []);
});

test('po dojściu do celu skok w miejscu: wyższy od podskoku, ze wzrokiem wolnym (D-32)', () => {
  const creature = setup({ config: jumpy(0, 1) });
  const jumps = watchJumps(creature, 60);
  assert.ok(jumps.length >= 4, `skoków ${jumps.length}`);
  for (const { way, high, looking } of jumps) {
    assert.ok(Math.abs(way) < 0.1, `skok w miejscu przesunął o ${way.toFixed(2)} osi`);
    assert.ok(high > 1.3 * SETTINGS.hopHeightAxes, `na wysokość ${high.toFixed(2)} osi`);
    assert.equal(looking, 0);
  }
});

test('niski sufit: skok zajmuje tylko część miejsca nad głową, a gdy jest go za mało, odkrywca chodzi', () => {
  const low = setup({ above: 0.25, config: jumpy(1) });
  const jumps = watchJumps(low, 40);
  assert.ok(jumps.length > 5);
  for (const { high } of jumps) assert.ok(high < 0.25, `skok na ${high.toFixed(2)} osi pod sufitem 0,25`);
  const tight = setup({ above: 0.08, config: jumpy(1) });
  assert.equal(watchJumps(tight, 40).length, 0);
  assert.ok(Math.abs(tight.axes()) > 0.01, 'ale zwiedza');
});

test('rzucony w podskoku leci od palca, a wyjście z trybu w locie kończy się zwykłym lądowaniem', () => {
  const inFlight = () => {
    const creature = setup({ config: jumpy(1) });
    // W powietrzu od 0,1 s: pojedyncze drgnięcie stopy w przysiadzie to jeszcze nie lot.
    let air = 0;
    for (let i = 0; i < 3000 && air < 0.1; i += 1) {
      creature.rig.update(STEP_MS, creature.manager.step);
      air = creature.place.standing() ? 0 : air + STEP_S;
    }
    assert.ok(air >= 0.1);
    return creature;
  };
  const thrown = inFlight();
  assert.equal(thrown.rig.poke(thrown.rig.chain.positions[6] - 10, thrown.rig.chain.positions[7], 40, 'push'), true);
  thrown.run(0.05);
  assert.equal(thrown.place.thrown(), true);
  thrown.run(6);
  assert.equal(thrown.place.thrown(), false);
  const left = inFlight();
  left.manager.select('idle');
  left.run(2);
  assert.ok(left.place.still(), 'stoi');
  const at = left.axes();
  left.run(3);
  assert.ok(Math.abs(left.axes() - at) < 0.05, 'nie wraca do miejsca wybicia');
});

test('w czasie przejścia z innego trybu odkrywca tylko idzie: skoku nie da się zacząć po trochu (K-4)', () => {
  const blendS = 6;
  const creature = setup({ mode: null, config: { ...jumpy(1), behaviors: { blendS } } });
  creature.run(1);
  creature.manager.select('explorer');
  assert.equal(watchJumps(creature, blendS - 0.5).filter(({ high }) => high > 0.05).length, 0);
  assert.ok(watchJumps(creature, 30).length > 3, 'a po przejściu skacze');
  // W ciasnej scenie nie ma dokąd iść, więc podskakuje w miejscu — też dopiero po przejściu.
  const tight = setup({ side: 0.05, mode: null, config: { ...jumpy(1), behaviors: { blendS } } });
  tight.run(1);
  tight.manager.select('explorer');
  assert.equal(watchJumps(tight, blendS - 0.5).filter(({ high }) => high > 0.05).length, 0);
  assert.ok(watchJumps(tight, 30).length > 1, 'po przejściu podskakuje w miejscu');
});
