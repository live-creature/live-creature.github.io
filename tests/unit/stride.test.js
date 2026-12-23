// Testy miejsca na podłodze (E12-05, K-4): marsz z rozpędem i hamowaniem, prośba na jeden krok, rzut szturchnięciem,
// trzymanie miejsca w spoczynku, zakres między ścianami. Ciało z prawdziwego rysunku, jak w silniku.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseDrawing } from '../../src/creature/creature-parser.js';
import { createRig } from '../../src/creature/rig.js';
import { CREATURE_CONFIG } from '../../src/creature/creature-config.js';
import { FIGHTER_DRAWINGS } from '../../src/fight/fighter-drawings.js';

const STEP_MS = CREATURE_CONFIG.physics.stepMs;
const SETTINGS = CREATURE_CONFIG.stride;

// Bez falowania i oddechu: porusza się tylko to, co test poruszył.
const CALM = Object.freeze({
  ...CREATURE_CONFIG,
  idle: Object.freeze({ ...CREATURE_CONFIG.idle, swayFraction: 0 }),
  breathing: Object.freeze({ ...CREATURE_CONFIG.breathing, depth: 0 }),
});

/** Stworek w szerokiej scenie na podłodze pod rysunkiem; run — kroki z prośbami trybu. */
function make(config = CREATURE_CONFIG, drawing = FIGHTER_DRAWINGS.stickman) {
  const description = parseDrawing(drawing);
  const rig = createRig(description, config);
  const { minX, maxX, maxY } = description.bounds;
  const unit = description.axis.length;
  rig.setBounds(minX - 2 * unit, -2000, maxX + 2 * unit, maxY);
  const run = (seconds, ask = () => {}) => {
    for (let i = 0; i < Math.round((seconds * 1000) / STEP_MS); i += 1) rig.update(STEP_MS, () => ask(rig.place));
  };
  run(0.5);
  return { rig, place: rig.place, unit, run, description };
}

test('marsz: rozpędza się z przyspieszeniem z ustawień, idzie z zadaną prędkością i staje, gdy tryb przestaje prosić', () => {
  const { place, unit, run } = make();
  const speeds = [];
  run(2, (p) => {
    p.walk(0.6 * unit);
    speeds.push(p.speed() / unit);
  });
  const early = speeds[Math.round(80 / STEP_MS)];
  assert.ok(early > 0.05 && early < SETTINGS.accelAxes * 0.08 * 1.6, `po 0,08 s: ${early} osi/s`);
  const steady = speeds.slice(-100).reduce((sum, value) => sum + value, 0) / 100;
  assert.ok(Math.abs(steady - 0.6) < 0.05, `prędkość marszu ${steady} osi/s`);
  assert.ok(place.standing() && !place.still());
  const from = place.x();
  run(1.5);
  assert.ok((place.x() - from) / unit < 0.15, `droga hamowania ${(place.x() - from) / unit} osi`);
  assert.ok(Math.abs(place.speed()) < 0.05 * unit, 'stoi');
});

test('prędkość marszu ma limit, a wartość nieskończona jest odrzucana', () => {
  const { place, unit, run } = make();
  for (const wrong of [NaN, Infinity]) {
    assert.equal(place.walk(wrong), false);
    assert.equal(place.lean(wrong), false);
    assert.equal(place.lean(0, wrong), false);
  }
  let top = 0;
  run(0.9, (p) => {
    p.walk(-50 * unit);
    top = Math.max(top, -p.speed() / unit);
  });
  assert.ok(top < 1.15 * SETTINGS.maxSpeedAxes, `${top} osi/s`);
});

test('rzucony szturchnięciem nie idzie, dopóki nie wyląduje i nie stanie; odskok sprężysty marszu nie przerywa', () => {
  const { rig, place, unit, run } = make();
  const { positions: p } = rig.chain;
  assert.equal(rig.poke(p[6] - 10, p[7], 40, 'spring'), true);
  assert.equal(place.thrown(), false);
  run(0.5);
  assert.equal(rig.poke(p[6] - 10, p[7], 40, 'push'), true);
  assert.equal(place.thrown(), true);
  run(0.05);
  assert.equal(place.thrown(), true, 'rzucony z postoju nie liczy się od razu jako stojący');
  let walked = 0;
  for (let i = 0; i < 500 && place.thrown(); i += 1) {
    rig.update(STEP_MS, () => place.walk(-unit)); // tryb prosi o marsz pod prąd
    walked = Math.min(walked, place.speed() / unit);
  }
  assert.equal(place.thrown(), false, 'stanął');
  assert.ok(walked > -0.3, `szedł w locie: ${walked} osi/s`);
  assert.ok(place.x() > 0.2 * unit, `rzut na ${place.x() / unit} osi`);
  run(1, (p) => p.walk(-0.5 * unit));
  assert.ok(place.speed() < -0.3 * unit, 'po wylądowaniu znowu idzie');
});

test('rzucony z zupełnego bezruchu jest rzucony od razu, także zanim ciało zrobi pierwszy krok', () => {
  const { rig, place, run } = make(CALM);
  assert.ok(place.still());
  assert.equal(rig.poke(rig.chain.positions[6] - 10, rig.chain.positions[7], 40, 'push'), true);
  run(0.1);
  assert.equal(place.thrown(), true);
});

test('stojący trzyma miejsce: falowanie i oddech nie przesuwają go przez dwie minuty', () => {
  // Smok wędruje najdalej: bez trzymania miejsca o 17% osi w dwie minuty (pomiar E12-05).
  const { place, unit, run } = make(CREATURE_CONFIG, FIGHTER_DRAWINGS.dragon);
  run(1);
  const from = place.x();
  let farthest = 0;
  run(120, (p) => (farthest = Math.max(farthest, Math.abs(p.x() - from))));
  assert.ok(farthest < 0.04 * unit, `odszedł na ${farthest / unit} osi`);
});

test('po lądowaniu staje tam, gdzie skończył się ruch: nie pełznie do skrajnego punktu wahnięcia', () => {
  for (const side of [-10, 10]) {
    const { rig, place, unit, run } = make(CALM);
    const { positions: p } = rig.chain;
    assert.equal(rig.poke(p[6] + side, p[7], 40, 'push'), true);
    for (let i = 0; i < 500 && place.thrown(); i += 1) rig.update(STEP_MS);
    run(0.5);
    const stood = place.x();
    run(4);
    const crept = Math.abs(place.x() - stood) / unit;
    assert.ok(crept < 0.015, `szturchnięty z ${side < 0 ? 'lewej' : 'prawej'} przesunął się jeszcze o ${crept.toFixed(4)} osi`);
  }
});

test('po rzucie faluje w miejscu: chudy stworek też znajduje swoje miejsce, choć nigdy nie nieruchomieje', () => {
  const { rig, place, unit, run } = make();
  assert.equal(rig.poke(rig.chain.positions[6] - 10, rig.chain.positions[7], 40, 'push'), true);
  run(3);
  let low = Infinity;
  let high = -Infinity;
  run(20, (p) => {
    low = Math.min(low, p.x());
    high = Math.max(high, p.x());
  });
  assert.ok((high - low) / unit < 0.06, `w 20 s błądzi w zakresie ${((high - low) / unit).toFixed(4)} osi`);
  assert.ok(place.standing());
});

test('przechył: ciało trzyma zadany kąt, a bez prośby wraca do pionu', () => {
  const { rig, run } = make();
  const tilt = () => {
    const { positions: p, restPose: r, count } = rig.chain;
    const at = (v) => Math.atan2(v[2 * count - 1] - v[1], v[2 * count - 2] - v[0]);
    return at(p) - at(r);
  };
  run(1.5, (p) => p.lean(0.15));
  assert.ok(tilt() > 0.05 && tilt() < 0.25, `przechył ${tilt()}`);
  run(1.5);
  assert.ok(Math.abs(tilt()) < 0.05, `po tańcu ${tilt()}`);
});

test('zakres: tusz nie dochodzi do ścian, a w ciasnej scenie miejscem zostaje rysunek', () => {
  const { rig, place, unit, description } = make();
  const { minX, maxX, maxY } = description.bounds;
  const margin = SETTINGS.edgeMarginAxes * unit;
  assert.ok(Math.abs(minX + place.limits.low - (minX - 2 * unit) - margin) < 1e-6);
  assert.ok(Math.abs(maxX + 2 * unit - margin - (maxX + place.limits.high)) < 1e-6);
  rig.setBounds(minX + 10, 0, maxX - 10, maxY);
  assert.deepEqual([place.limits.low, place.limits.high], [0, 0]);
  assert.ok(Object.isFrozen(place) && Object.isFrozen(place.limits));
});

test('skok: ciało wznosi się na zadaną wysokość, przebywa zadaną drogę, ląduje prosto i zostaje w nowym miejscu (E12-06)', () => {
  // Krótki skok (0,25 osi) kiedyś cofał się o ćwierć drogi: stworek pamiętał miejsce wybicia.
  for (const [way, height] of [[0.45, 0.16], [-0.45, 0.16], [0.25, 0.16], [-0.25, 0.16], [0, 0.35]]) {
    const { rig, place, unit, run } = make(CALM);
    const from = place.x();
    const head = rig.chain.positions[1];
    assert.equal(place.jump(way * unit, height * unit), true);
    let high = 0;
    run(0.2, () => (high = Math.max(high, head - rig.chain.positions[1])));
    assert.equal(place.standing(), false);
    assert.equal(place.thrown(), false, 'skok to nie rzut');
    run(2.5, () => (high = Math.max(high, head - rig.chain.positions[1])));
    assert.ok(Math.abs(high / unit - height) < 0.05, `wysokość ${(high / unit).toFixed(3)} osi zamiast ${height}`);
    assert.ok(Math.abs((place.x() - from) / unit - way) < 0.04, `droga ${((place.x() - from) / unit).toFixed(3)} osi zamiast ${way}`);
    assert.ok(place.still(), 'stoi w nowym miejscu');
  }
});

test('skok tylko z podłogi i z sensownymi liczbami; rzucony nie skacze, dopóki nie stanie', () => {
  const { rig, place, unit, run } = make(CALM);
  for (const [way, height] of [[NaN, 10], [Infinity, 10], [0, 0], [0, -5], [0, NaN], [0, Infinity]]) assert.equal(place.jump(way, height), false);
  assert.ok(place.standing());
  assert.equal(place.jump(0, 0.3 * unit), true);
  run(0.15);
  assert.equal(place.jump(0, 0.3 * unit), false, 'w locie');
  // Daleko i prawie bez wysokości: prędkość w bok ma limit marszu.
  const flat = make(CALM);
  assert.equal(flat.place.jump(3 * flat.unit, 1e-4 * flat.unit), true);
  flat.run(0.02);
  assert.ok(Math.abs(flat.place.speed()) < 1.1 * SETTINGS.maxSpeedAxes * flat.unit, `${(flat.place.speed() / flat.unit).toFixed(1)} osi/s`);
  run(2);
  assert.equal(rig.poke(rig.chain.positions[6] - 10, rig.chain.positions[7], 40, 'push'), true);
  assert.equal(place.jump(0, 0.3 * unit), false, 'rzucony');
});

test('miejsce nad głową: wysokość sceny bez stworka, a grubszy zajmuje jej więcej; bez sceny bez granicy (E12-06)', () => {
  const description = parseDrawing(FIGHTER_DRAWINGS.stickman);
  const { minX, minY, maxX, maxY } = description.bounds;
  const rig = createRig(description, CALM);
  assert.equal(rig.place.limits.up, Infinity);
  rig.setBounds(minX - 500, minY - 120, maxX + 500, maxY);
  assert.ok(Math.abs(rig.place.limits.up - 120) < 1e-9);
  rig.setBounds(minX - 500, minY + 50, maxX + 500, maxY);
  assert.equal(rig.place.limits.up, 0, 'scena niższa od stworka');
});

test('przestawiony daleko obcą siłą nie biegnie z powrotem, tylko zostaje tam, gdzie stanął (E12-06)', () => {
  const { rig, place, unit, run } = make(CALM);
  run(1);
  // Kopnięcie wprost w węzły: ciało leci, ale nikt go nie szturchnął.
  for (let i = 0; i < 2 * rig.chain.count; i += 2) {
    rig.chain.velocities[i] = 1.5 * unit;
    rig.chain.velocities[i + 1] = -1.2 * unit;
  }
  let farthest = 0;
  run(2, (p) => (farthest = Math.max(farthest, p.x())));
  assert.ok(farthest > 0.6 * unit, `odleciał o ${(farthest / unit).toFixed(2)} osi`);
  run(6);
  assert.ok(place.x() > 0.9 * farthest, `po chwili ${(place.x() / unit).toFixed(2)} osi od początku`);
  assert.ok(place.still());
});
