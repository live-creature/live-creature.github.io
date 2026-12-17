// Testy imprezy (K-4, E6-04) na prawdziwym rig-u: tryb w rejestrze z przyciszonym falowaniem
// i oddechem, na podłodze i bez odchodzenia z miejsca, takt (przysiad na każde uderzenie, najgłębiej przy uderzeniu,
// akcent co beatsPerBar), squash & stretch z fizyki razem z pulsem grubości, wychylenie na przemian
// i wzrok w jego stronę, rozkręcanie od pozy spoczynkowej, waga przejścia, szturchnięcie przesuwające
// w tańcu (taniec w nowym miejscu), wyjście z trybu i powtarzalność.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseDrawing } from '../../src/creature/creature-parser.js';
import { createRig } from '../../src/creature/rig.js';
import { createBehaviorManager } from '../../src/creature/animation/behavior-manager.js';
import { BEHAVIORS } from '../../src/creature/animation/behaviors/registry.js';
import { PARTY } from '../../src/creature/animation/behaviors/party.js';
import { CREATURE_CONFIG } from '../../src/creature/creature-config.js';

const FRAME_MS = 1000 / 60;
const STEP_MS = CREATURE_CONFIG.physics.stepMs;
const SETTINGS = CREATURE_CONFIG.party;
const BEAT_S = 60 / SETTINGS.tempoBpm;
// Takt testy mierzą przez dwa takty po rozkręceniu tańca.
const FIRST_BEAT = SETTINGS.startBeats;
const BEATS = 2 * SETTINGS.beatsPerBar;
// Scena szeroka jak ekran laptopa obok pionowej kartki (jak w testach odkrywcy).
const WIDE = [-700, -200, 1700, 1200];

function segment(x0, y0, x1, y1, n = 9) {
  const points = [];
  for (let i = 0; i < n; i += 1) {
    const f = i / (n - 1);
    points.push(x0 + (x1 - x0) * f, y0 + (y1 - y0) * f);
  }
  return points;
}

/** Opis pionowego stworka: ciało, ukośna kreska i oko-kropka (jak w testach menedżera). */
function describeBody() {
  return parseDrawing({
    version: 1,
    width: 1000,
    height: 1000,
    strokes: [
      { id: 1, points: segment(500, 200, 500, 800, 25), lineWidth: 12 },
      { id: 2, points: segment(420, 400, 580, 480, 9), lineWidth: 9.5 },
      { id: 3, points: [540, 260], lineWidth: 8 },
    ],
  });
}

function accentOf(beat) {
  return beat % SETTINGS.beatsPerBar === 0 ? SETTINGS.accent : 1;
}

/**
 * Taniec trybu wołanego wprost, z wybraną wagą przejścia, krok po kroku fizyki przez `beats`
 * uderzeń. Falowanie i oddech rig-a wyłączone, a grubość trybu idzie do rig-a bez mieszania — ciało
 * rusza tylko taniec. Zapis po każdym kroku: czas, przesunięcie głowy od pozy spoczynkowej wzdłuż osi
 * (ku ogonowi) i w poprzek (wzdłuż axis.norm) w osiach, grubość trybu, szerokość ciała w połowie
 * osi względem rysunku i ostatnie spojrzenie (punkt i głowa w chwili wywołania lookAt).
 */
function dance(weight = 1, beats = FIRST_BEAT + BEATS + 1) {
  const description = describeBody();
  const rig = createRig(description);
  rig.controls.sway = 0;
  rig.controls.breath = 0;
  const { positions, velocities, restPose, count } = rig.chain;
  let look = null;
  const body = Object.freeze({
    chain: Object.freeze({ count, positions, velocities }),
    masses: Object.freeze(Array.from(description.spineMasses)),
    axis: Object.freeze({ ...description.axis }),
    place: rig.place,
    time: rig.time,
    random: () => 0.5,
    lookAt(x, y) {
      look = { x, y, headX: positions[0], headY: positions[1] };
    },
    lookAhead() {
      look = null;
    },
    input: () => null,
  });
  const instance = PARTY.create(body, CREATURE_CONFIG);
  instance.enter();
  const { length, dirX, dirY, normX, normY } = description.axis;
  const target = { x: 0, y: 0 };
  const trace = [];
  const steps = Math.round((beats * BEAT_S * 1000) / STEP_MS);
  for (let step = 0; step < steps; step += 1) {
    rig.update(STEP_MS, (dt) => {
      instance.update(dt, weight);
      rig.controls.girth.set(instance.girth);
    });
    // Głowa względem stóp: stworek stoi na podłodze, więc liczy się kształt, a nie miejsce.
    const tail = 2 * count - 2;
    const dx = positions[0] - positions[tail] - restPose[0] + restPose[tail];
    const dy = positions[1] - positions[tail + 1] - restPose[1] + restPose[tail + 1];
    rig.locate(0.5, 0.1 * length, target);
    const leftX = target.x;
    const leftY = target.y;
    rig.locate(0.5, -0.1 * length, target);
    trace.push({
      t: rig.time(),
      along: (dx * dirX + dy * dirY) / length,
      across: (dx * normX + dy * normY) / length,
      girth: instance.girth[0],
      width: Math.hypot(leftX - target.x, leftY - target.y) / (0.2 * length),
      look,
    });
  }
  return { trace, rig, instance, description };
}

/** Zapis najbliższy chwili t. */
function at(trace, t) {
  let best = trace[0];
  for (const record of trace) if (Math.abs(record.t - t) < Math.abs(best.t - t)) best = record;
  return best;
}

/** Atrapa oczu: liczba spojrzeń na punkt i zwolnień wzroku. */
function spyEyes() {
  const eyes = {
    looks: 0,
    releases: 0,
    lookAt() {
      eyes.looks += 1;
    },
    lookAhead() {
      eyes.releases += 1;
    },
  };
  return eyes;
}

/** Stworek z menedżerem i prawdziwym rejestrem w szerokiej scenie. */
function setup() {
  const description = describeBody();
  const rig = createRig(description);
  // Podłoga pod rysunkiem: w niższej scenie stworek najpierw by spadł (scena to krok 3 zadania E12-05).
  rig.setBounds(WIDE[0], WIDE[1], WIDE[2], description.bounds.maxY);
  const eyes = spyEyes();
  const errors = [];
  const manager = createBehaviorManager({
    rig,
    eyes,
    description,
    behaviors: BEHAVIORS,
    random: () => 0.5,
    log: { error: (context, detail) => errors.push(`${context}: ${detail?.message ?? detail}`) },
  });
  return {
    rig,
    manager,
    eyes,
    errors,
    description,
    axisLength: description.axis.length,
    frame: () => rig.update(FRAME_MS, manager.step),
    offset: () => rig.place.x() / description.axis.length,
  };
}

/** Wychylenie głowy względem stóp w bok osi, w osiach ciała: miejsce na podłodze się nie liczy. */
function lean(creature) {
  const { positions: p, restPose: r, count } = creature.rig.chain;
  const { normX, normY, length } = creature.description.axis;
  const tail = 2 * count - 2;
  return ((p[0] - p[tail] - r[0] + r[tail]) * normX + (p[1] - p[tail + 1] - r[1] + r[tail + 1]) * normY) / length;
}

test('impreza w rejestrze: menedżer wybiera „party”, falowanie i oddech przycicha do poziomów trybu, stworek zostaje w miejscu (E6-04)', () => {
  assert.ok(BEHAVIORS.some(({ name }) => name === 'party'));
  const creature = setup();
  for (let frame = 0; frame < 30; frame += 1) creature.frame();
  assert.equal(creature.manager.select('party'), true);
  assert.equal(creature.manager.current(), 'party');
  for (let frame = 0; frame < 480; frame += 1) {
    creature.frame();
    // Przechył na nogach przesuwa środek ciała o ok. połowę wychylenia głowy, a rozkręcanie dokłada do tego 1–2%.
    assert.ok(Math.abs(creature.offset()) < 0.07, `klatka ${frame}: stworek odszedł na ${creature.offset()} osi`);
  }
  const { controls } = creature.rig;
  assert.equal(controls.sway, SETTINGS.sway);
  assert.equal(controls.breath, SETTINGS.breath);
  assert.ok(creature.eyes.looks > 0, 'tryb nie kieruje wzroku');
  assert.deepEqual(creature.errors, []);
});

test('takt: przysiad na każde uderzenie — najgłębiej przy uderzeniu, co beatsPerBar uderzeń głębiej (akcent) (E6-04)', () => {
  const { trace } = dance();
  const accented = [];
  const plain = [];
  for (let beat = FIRST_BEAT; beat < FIRST_BEAT + BEATS; beat += 1) {
    const around = trace.filter(({ t }) => Math.abs(t - beat * BEAT_S) <= BEAT_S / 2);
    const deepest = around.reduce((a, record) => (record.along > a.along ? record : a));
    const offBeat = deepest.t / BEAT_S - beat;
    // Najniższy punkt jest płaski (chudy stworek na jednej nodze: 6,1% osi na uderzeniu, 6,2% o 70 ms później), więc
    // o takcie świadczy głębokość na samym uderzeniu, a chwila najniższego punktu ma tylko leżeć blisko.
    assert.ok(Math.abs(offBeat) <= 0.2, `uderzenie ${beat}: najgłębiej ${offBeat.toFixed(3)} uderzenia od uderzenia`);
    const onBeat = at(trace, beat * BEAT_S).along / deepest.along;
    assert.ok(onBeat >= 0.9, `uderzenie ${beat}: na uderzeniu ${onBeat.toFixed(2)} najgłębszego przysiadu`);
    // Głowa schodzi ku stopom na zadaną głębokość; ciężar i niesienie nóg zmieniają ją o kilkanaście procent.
    const share = deepest.along / (SETTINGS.dipAxes * accentOf(beat));
    assert.ok(share >= 0.7 && share <= 1.25, `uderzenie ${beat}: przysiad ${(100 * deepest.along).toFixed(2)}% osi, ${share.toFixed(2)} zadanego`);
    (accentOf(beat) > 1 ? accented : plain).push(deepest.along);
  }
  assert.equal(accented.length, 2);
  assert.ok(
    Math.min(...accented) >= 1.25 * Math.max(...plain),
    `akcent ${Math.min(...accented).toFixed(4)} przy zwykłym ${Math.max(...plain).toFixed(4)} osi`,
  );
});

test('squash & stretch z fizyki: na uderzeniu ciało ściska się i grubieje ponad puls grubości trybu, po przysiadzie odbija cieńsze (E6-04)', () => {
  const { trace } = dance();
  for (let beat = FIRST_BEAT; beat < FIRST_BEAT + BEATS; beat += 1) {
    const hit = at(trace, beat * BEAT_S);
    const puff = 1 + SETTINGS.puff * accentOf(beat);
    assert.ok(Math.abs(hit.girth - puff) <= 0.005, `uderzenie ${beat}: puls grubości ${hit.girth.toFixed(4)}, oczekiwany ${puff}`);
    // Ściśnięte odcinki dokładają squash ponad mnożnik trybu.
    assert.ok(hit.width >= puff + 0.02, `uderzenie ${beat}: szerokość ${hit.width.toFixed(3)} przy pulsie ${puff}`);
    // Szczyt: puls zgasł, a ciało wróciło do kształtu z rysunku albo lekko go przestrzeliło.
    const top = at(trace, (beat + 1 - SETTINGS.dipFraction) * BEAT_S);
    assert.ok(Math.abs(top.girth - 1) <= 0.005, `uderzenie ${beat}: puls na szczycie ${top.girth.toFixed(4)}`);
    assert.ok(top.width < 1.02, `uderzenie ${beat}: szerokość na szczycie ${top.width.toFixed(3)}`);
  }
});

test('wychylenie: na przemian w obie strony, w stronę zadaną na uderzeniu, przez środek w połowie uderzenia; wzrok w stronę wychylenia (E6-04)', () => {
  const { trace, description } = dance();
  const { length, dirX, dirY, normX, normY } = description.axis;
  let previous = 0;
  for (let beat = FIRST_BEAT; beat < FIRST_BEAT + BEATS; beat += 1) {
    const hit = at(trace, beat * BEAT_S);
    // Przechył robią nogi, więc głębokość zależy od postaci: chudy stworek wychyla się mocniej, szeroko stojący słabiej.
    const share = Math.abs(hit.across) / SETTINGS.leanAxes;
    assert.ok(share >= 0.4 && share <= 1.6, `uderzenie ${beat}: wychylenie ${(100 * hit.across).toFixed(2)}% osi`);
    if (previous !== 0) assert.equal(Math.sign(hit.across), -previous, `uderzenie ${beat}: ta sama strona co poprzednio`);
    previous = Math.sign(hit.across);
    const middle = at(trace, (beat + 0.5) * BEAT_S);
    assert.ok(Math.abs(middle.across) <= 0.5 * Math.abs(hit.across), `uderzenie ${beat}: w połowie ${(100 * middle.across).toFixed(2)}% osi`);
  }
  // Wzrok: punkt dokładnie z boku głowy, nie dalej niż gazeAxes, po stronie wychylenia.
  let checked = 0;
  for (const record of trace) {
    assert.ok(record.look !== null, 'tryb nie kieruje wzroku');
    const dx = record.look.x - record.look.headX;
    const dy = record.look.y - record.look.headY;
    const side = (dx * normX + dy * normY) / length;
    assert.ok(Math.abs((dx * dirX + dy * dirY) / length) < 1e-9, 'spojrzenie nie jest w bok od głowy');
    assert.ok(Math.abs(side) <= SETTINGS.gazeAxes + 1e-9, `spojrzenie ${side.toFixed(3)} osi w bok`);
    // W połowie uderzenia ciało i wzrok przechodzą na drugą stronę, każde w swoim tempie.
    const betweenBeats = Math.abs(((record.t / BEAT_S) % 1) - 0.5) < 0.15;
    if (record.t >= FIRST_BEAT * BEAT_S && !betweenBeats && Math.abs(record.across) >= 0.5 * SETTINGS.leanAxes) {
      assert.equal(Math.sign(side), Math.sign(record.across), `t ${record.t.toFixed(3)} s: wzrok w drugą stronę niż wychylenie`);
      checked += 1;
    }
  }
  assert.ok(checked > 100, `sprawdzonych spojrzeń ${checked}`);
});

test('rozkręcanie: taniec zaczyna się w pozie spoczynkowej — w pierwszym uderzeniu ruch ledwie widoczny; ponowne wejście zaczyna od zera (E6-04)', () => {
  const { trace, instance } = dance();
  const first = trace.filter(({ t }) => t <= BEAT_S);
  const side = Math.max(...first.map(({ across }) => Math.abs(across)));
  const dip = Math.max(...first.map(({ along }) => Math.abs(along)));
  const puff = Math.max(...first.map(({ girth }) => girth - 1));
  assert.ok(side <= 0.25 * SETTINGS.leanAxes, `wychylenie w pierwszym uderzeniu ${(100 * side).toFixed(2)}% osi`);
  assert.ok(dip <= 0.25 * SETTINGS.dipAxes, `przysiad w pierwszym uderzeniu ${(100 * dip).toFixed(2)}% osi`);
  assert.ok(puff <= 0.15 * SETTINGS.puff, `puls grubości w pierwszym uderzeniu ${puff.toFixed(4)}`);
  assert.ok(trace[0].t > 0 && Math.abs(trace[0].across) < 1e-3 && Math.abs(trace[0].along) < 1e-3, 'pierwszy krok rusza ciało');
  // Ponowne wejście: grubość wraca do rysunku i rośnie znowu od zera.
  instance.enter();
  assert.ok(instance.girth.every((value) => value === 1));
  instance.update(STEP_MS / 1000, 1);
  assert.ok(instance.girth.every((value) => Math.abs(value - 1) < 1e-6), `grubość po ponownym wejściu ${instance.girth[0]}`);
});

test('waga przejścia skaluje siły: przy wadze 0 ciało stoi w pozie spoczynkowej, przy 0,5 tańczy o połowę płycej (E6-04)', () => {
  const beats = FIRST_BEAT + SETTINGS.beatsPerBar;
  const still = dance(0, beats);
  assert.ok(
    still.trace.every(({ along, across }) => Math.abs(along) < 2e-3 && Math.abs(across) < 2e-3),
    'ciało ruszyło przy wadze 0',
  );
  const full = dance(1, beats).trace;
  const half = dance(0.5, beats).trace;
  // Najgłębszy przysiad i największe wychylenie: ok. połowy pełnych (nogi i podłoga nie są całkiem liniowe).
  for (const key of ['along', 'across']) {
    const deepest = (trace) => Math.max(...trace.map((record) => Math.abs(record[key])));
    const share = deepest(half) / deepest(full);
    assert.ok(share > 0.3 && share < 0.7, `${key} przy wadze 0,5: ${share.toFixed(3)} pełnego`);
  }
});

test('odruchy wygrywają: szturchnięcie przesuwające w tańcu — stworek sunie, staje i tańczy dalej w nowym miejscu, w tym samym takcie (E6-04, K-4)', () => {
  const creature = setup();
  const { rig, axisLength } = creature;
  creature.manager.select('party');
  const start = rig.time();
  for (let frame = 0; frame < 300; frame += 1) creature.frame();
  // Stuknięcie rzucające w ciało z boku (D-32).
  const hit = rig.poke(rig.chain.positions[6] + 5, rig.chain.positions[7], 40, 'push');
  assert.equal(hit, true, 'stuknięcie chybiło');
  for (let frames = 0; rig.place.thrown() && frames < 300; frames += 1) creature.frame();
  const moved = Math.abs(creature.offset());
  assert.ok(moved >= 0.1, `rzut przesunął stworka o ${moved.toFixed(3)} osi`);
  // Dwa uderzenia na uspokojenie, potem wychylenie znowu na przemian, w takcie sprzed rzutu.
  const settleUntil = rig.time() + 3 * BEAT_S;
  while (rig.time() < settleUntil) creature.frame();
  const place = creature.offset();
  let beat = Math.ceil((rig.time() - start) / BEAT_S);
  let previous = 0;
  for (let n = 0; n < SETTINGS.beatsPerBar; n += 1, beat += 1) {
    while (rig.time() - start + FRAME_MS / 2000 < beat * BEAT_S) creature.frame();
    const side = lean(creature);
    assert.ok(Math.abs(side) > 0.3 * SETTINGS.leanAxes, `uderzenie ${beat} po rzucie: wychylenie ${(100 * side).toFixed(2)}% osi`);
    if (previous !== 0) assert.equal(Math.sign(side), -previous, `uderzenie ${beat}: ta sama strona co poprzednio`);
    previous = Math.sign(side);
  }
  // Przechył kołysze środkiem ciała o ok. 3,5% osi w każdą stronę, a rzut przesuwa je o wiele dalej.
  assert.ok(Math.abs(creature.offset() - place) < 0.1, `tańczy w nowym miejscu: ${(creature.offset() - place).toFixed(3)} osi dalej`);
  assert.deepEqual(creature.errors, []);
});

test('w powietrzu stworek nie tańczy: przysiad nie ściska ciała, dopóki ono nie stanie (E12-05)', () => {
  const { instance, rig } = dance();
  const { velocities } = rig.chain;
  const before = Float64Array.from(velocities);
  instance.update(STEP_MS / 1000, 1);
  assert.notDeepEqual(velocities, before, 'na podłodze przysiad ściska ciało');
  // Wyskok: od dołu, aż stopy się oderwą.
  const tail = 2 * rig.chain.count - 2;
  assert.equal(rig.poke(rig.chain.positions[tail], rig.chain.positions[tail + 1] + 20, 60, 'push'), true);
  for (let step = 0; step < 60 && rig.place.standing(); step += 1) rig.update(STEP_MS);
  assert.equal(rig.place.standing(), false, 'stworek nie wyskoczył');
  const flying = Float64Array.from(velocities);
  for (let step = 0; step < 100; step += 1) instance.update(STEP_MS / 1000, 1);
  assert.deepEqual(velocities, flying);
});

test('po wyjściu z trybu sił tańca nie ma: ciało wraca do pozy spoczynkowej, grubość do rysunku; te same wejścia — ten sam taniec (E6-04)', () => {
  const runs = [setup(), setup()];
  for (const creature of runs) {
    creature.manager.select('party');
    for (let frame = 0; frame < 330; frame += 1) creature.frame();
  }
  assert.deepEqual(Array.from(runs[0].rig.chain.positions), Array.from(runs[1].rig.chain.positions));
  const [creature] = runs;
  const { rig, axisLength } = creature;
  creature.manager.select('idle');
  for (let frame = 0; frame < 240; frame += 1) creature.frame();
  assert.ok(rig.controls.girth.every((value) => value === 1), 'grubość nie wróciła do rysunku');
  assert.equal(rig.controls.sway, 1);
  assert.equal(rig.controls.breath, 1);
  // Zostaje samo falowanie spoczynku; kształt liczy się względem stóp, bo miejsce na podłodze może się trochę zmienić.
  const { positions, restPose, count } = rig.chain;
  const tail = 2 * count - 2;
  let offset = 0;
  for (let i = 0; i < 2 * count; i += 2) {
    const dx = positions[i] - positions[tail] - restPose[i] + restPose[tail];
    const dy = positions[i + 1] - positions[tail + 1] - restPose[i + 1] + restPose[tail + 1];
    offset = Math.max(offset, Math.hypot(dx, dy));
  }
  assert.ok(offset / axisLength <= 0.03, `po wyjściu kształt ${(offset / axisLength).toFixed(4)} osi od pozy spoczynkowej`);
  assert.ok(rig.place.still(), 'po wyjściu stworek stoi');
  assert.ok(Math.abs(creature.offset()) < 0.05, `po wyjściu ${creature.offset().toFixed(4)} osi od miejsca`);
  assert.deepEqual(creature.errors, []);
});

test('szeroko stojąca postać też się wychyla: tułów dokłada to, czego nie da przechył na nogach, a wysokiej nie rozkołysuje (E12-06)', () => {
  const ring = [];
  for (let i = 0; i <= 60; i += 1) ring.push(500 + 220 * Math.cos((2 * Math.PI * i) / 60), 450 + 80 * Math.sin((2 * Math.PI * i) / 60));
  const legs = [330, 430, 580, 680].map((x, i) => ({ id: 2 + i, points: segment(x, 510, x, 680, 12), lineWidth: 12 }));
  const animal = parseDrawing({ version: 1, width: 1000, height: 1000, strokes: [{ id: 1, points: ring, lineWidth: 12 }, ...legs] });
  for (const [label, description, least] of [['wysoka', describeBody(), 0.6], ['czworonóg', animal, 0.1]]) {
    const rig = createRig(description);
    rig.setBounds(-1500, -1500, 2500, description.bounds.maxY);
    const errors = [];
    const manager = createBehaviorManager({
      rig, eyes: spyEyes(), description, behaviors: BEHAVIORS, random: () => 0.5,
      log: { error: (context, detail) => errors.push(`${context}: ${detail?.message ?? detail}`) },
    });
    for (let i = 0; i < 60; i += 1) rig.update(FRAME_MS, manager.step);
    manager.select('party');
    const start = rig.time();
    const sides = [];
    for (let beat = 1; beat <= 24; beat += 1) {
      while (rig.time() - start + FRAME_MS / 2000 < beat * BEAT_S) rig.update(FRAME_MS, manager.step);
      sides.push(lean({ rig, description }));
    }
    // Wychylenie to pół drogi głowy między uderzeniami; pierwsze takty to rozkręcanie i dobieranie udziału tułowia.
    const swings = sides.slice(1).map((side, i) => (side - sides[i]) / 2).slice(11);
    swings.forEach((swing, i) => {
      const share = Math.abs(swing) / SETTINGS.leanAxes;
      assert.ok(share >= least && share <= 1.6, `${label}, uderzenie ${i}: wychylenie ${share.toFixed(2)} zadanego`);
      if (i > 0) assert.equal(Math.sign(swing), -Math.sign(swings[i - 1]), `${label}: na przemian`);
    });
    assert.deepEqual(errors, []);
  }
});
