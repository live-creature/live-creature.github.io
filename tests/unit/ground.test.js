// Testy podłoża (E12-01): styk z zapasem, niesienie całego ciała, tarcie i poślizg, punkt obrysu z dala od osi,
// wyjście z podłoża bez nadawania prędkości.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGround } from '../../src/creature/physics/ground.js';
import { createRigidMotion } from '../../src/creature/physics/rigid-motion.js';

const OPTIONS = Object.freeze({
  gravity: 2000, dt: 0.004, carryWeights: 2, liftRate: 10, friction: 0.8, leaningGrip: 0.1, restitution: 0.2, bounceSpeed: 150,
  touchGap: 1, releaseGap: 3, slipDepth: 10, maxTurn: 0.1, iterations: 16,
});

/** Ciężki tułów (węzeł 0) nad dwiema lekkimi stopami (węzły 1 i 2) na podłożu y = 0. */
function stand(options = {}) {
  const positions = Float64Array.of(0, -100, -40, -5, 40, -5);
  const nodes = { positions, velocities: new Float64Array(6), masses: Float64Array.of(10, 1, 1), widths: new Float64Array(3).fill(1), previous: Float64Array.from(positions) };
  const motion = createRigidMotion(nodes);
  const goals = Float64Array.from(positions);
  const feet = [1, 2].map((node) => ({ from: node, to: node, along: 0, across: 0, radius: 5 }));
  const ground = createGround(nodes, motion, goals, { supports: feet }, { ...OPTIONS, ...options });
  ground.setPlatform({ y: 0 });
  return { ...nodes, motion, goals, ground };
}
const setAll = (velocities, x, y) => velocities.forEach((_, i) => (velocities[i] = i % 2 === 0 ? x : y));

test('bez podłoża i wysoko nad nim nie ma styku, a prędkości zostają', () => {
  const body = stand();
  setAll(body.velocities, 30, 8);
  body.ground.setPlatform(null);
  body.ground.contact(1);
  assert.equal(body.ground.settle(), false);
  body.ground.setPlatform({ y: 200 });
  body.ground.contact(1);
  assert.equal(body.ground.touching(), 0);
  assert.deepEqual([...body.velocities], [30, 8, 30, 8, 30, 8]);
});

test('nogi niosą całe ciało: po kroku grawitacji tułów stoi, choć podłoża dotykają tylko stopy', () => {
  const body = stand();
  setAll(body.velocities, 0, OPTIONS.gravity * OPTIONS.dt);
  body.ground.contact(1);
  assert.equal(body.ground.touching(), 2);
  // Nogi dzielą się ciężarem w kilkunastu przebiegach, więc zostaje ułamek prędkości 8 j./s z tego kroku.
  body.velocities.forEach((value, i) => assert.ok(Math.abs(value) < 0.04, `prędkość ${i}: ${value}`));
});

test('niesienie ma granicę: mocne uderzenie zatrzymuje stopy, a tułów leci dalej i ciało się ugina', () => {
  const body = stand();
  setAll(body.velocities, 0, 1000);
  body.ground.contact(1);
  const carried = OPTIONS.carryWeights * OPTIONS.gravity * OPTIONS.dt;
  assert.ok(Math.abs(body.velocities[1] - (1000 - carried)) < 1e-9, `tułów ${body.velocities[1]}`);
  for (const foot of [3, 5]) assert.ok(body.velocities[foot] < 0 && body.velocities[foot] > -250, `stopa odbija się lekko: ${body.velocities[foot]}`);
});

test('ciało, które siedzi za nisko, podnosi się i nie traci rozpędu w górę; na swojej wysokości — nie skacze', () => {
  const low = stand();
  for (const foot of [3, 5]) low.goals[foot] += 20; // stopy w pozie z rysunku 20 j. pod podłożem
  setAll(low.velocities, 0, OPTIONS.gravity * OPTIONS.dt - 60);
  low.ground.contact(1);
  assert.ok(Math.abs(low.velocities[1] + 60) < 0.1, `unosi się z prędkością ${low.velocities[1]}`);
  const high = stand();
  setAll(high.velocities, 0, OPTIONS.gravity * OPTIONS.dt - 60);
  high.ground.contact(1);
  assert.ok(high.velocities[1] <= 0 && high.velocities[1] >= -60, 'niesienie nie wyrzuca ciała w górę');
});

test('tarcie: powolny ruch w bok staje, a szybki tylko zwalnia', () => {
  const slow = stand();
  setAll(slow.velocities, 5, OPTIONS.gravity * OPTIONS.dt);
  slow.ground.contact(1);
  assert.ok(Math.abs(slow.velocities[0]) < 5, `tułów ${slow.velocities[0]}`);
  for (const foot of [2, 4]) assert.ok(Math.abs(slow.velocities[foot]) < 1e-9, `stopa ${slow.velocities[foot]}`);

  const fast = stand();
  setAll(fast.velocities, 600, OPTIONS.gravity * OPTIONS.dt);
  fast.ground.contact(1);
  assert.ok(fast.velocities[0] > 500 && fast.velocities[0] < 600, `poślizg: ${fast.velocities[0]}`);
});

test('krawędź (D-42): stopa za nią nie ma oparcia, a ciało, którego środek ją minął, nie ma go wcale', () => {
  for (const [edges, touching] of [[{ minX: -90, maxX: 90 }, 2], [{ minX: -90, maxX: 20 }, 1], [{ minX: -20, maxX: 90 }, 1], [{ minX: -90, maxX: -1 }, 0], [{ minX: 1, maxX: 90 }, 0]]) {
    const body = stand();
    body.ground.setPlatform({ y: 0, ...edges });
    setAll(body.velocities, 0, 100);
    body.ground.contact(1);
    assert.equal(body.ground.touching(), touching, JSON.stringify(edges));
    assert.equal(body.ground.standing(), touching > 0);
    if (touching === 0) assert.deepEqual([...body.velocities], [0, 100, 0, 100, 0, 100], 'spada swobodnie');
    for (const y of [3, 5]) body.positions[y] += 7;
    assert.equal(body.ground.settle(), touching > 0);
    assert.deepEqual([...body.positions].filter((_, i) => i % 2 === 0), [0, -40, 40], 'krawędź nie pcha w bok');
  }
});

test('kto wraca nad platformę ze stopami pod jej górą, staje na nich tylko z napiętymi mięśniami, a wiotki zwisa (D-42)', () => {
  for (const tone of [0, 1]) {
    const body = stand();
    body.ground.setPlatform({ y: 0, minX: -90, maxX: 90 });
    for (const y of [3, 5]) body.positions[y] += 20;
    setAll(body.velocities, 0, 100);
    body.ground.contact(tone);
    assert.equal(body.ground.standing(), tone > 0, `napięcie ${tone}`);
  }
});

test('stopa w podłożu wychodzi w górę, a pozostałe węzły stoją', () => {
  const body = stand();
  body.positions[3] += 7;
  assert.equal(body.ground.settle(), true);
  assert.deepEqual([...body.positions], [0, -100, -40, -5, 40, -5]);
  assert.equal(body.ground.settle(), false, 'drugi raz nie ma czego poprawiać');
});

/** Stworek z samą osią: pionowy kręgosłup z dwóch węzłów i dwie nogi 60 j. w bok od jego dolnego końca. */
function standOutline() {
  const positions = Float64Array.of(0, -100, 0, 0);
  const nodes = { positions, velocities: new Float64Array(4), masses: Float64Array.of(2, 1), widths: new Float64Array(2).fill(1), previous: Float64Array.from(positions) };
  const motion = createRigidMotion(nodes);
  const legs = [60, -60].map((across) => ({ from: 0, to: 1, along: 1, across, radius: 0 }));
  const ground = createGround(nodes, motion, Float64Array.from(positions), { supports: legs }, OPTIONS);
  ground.setPlatform({ y: 0 });
  return { ...nodes, ground };
}

test('punkt obrysu: z podłoża wychodzi całe ciało, bez nadawania prędkości i bez zgniatania osi', () => {
  const body = standOutline();
  for (const y of [1, 3]) {
    body.positions[y] += 8;
    body.previous[y] += 8;
  }
  for (let pass = 0; pass < 8; pass += 1) body.ground.settle();
  assert.ok(body.positions[3] < 0.5, `oś wyszła z podłoża: ${body.positions[3]}`);
  assert.ok(Math.abs(Math.hypot(body.positions[2] - body.positions[0], body.positions[3] - body.positions[1]) - 100) < 0.1, 'długość osi bez zmian');
  body.positions.forEach((value, i) => assert.ok(Math.abs(value - body.previous[i]) < 1e-9, `węzeł ${i} dostał prędkość`));
});

test('punkt obrysu zatrzymuje się razem z obrotem odcinka: noga obok osi nie unosi się sama', () => {
  const body = standOutline();
  // Przechył na jedną nogę: oś obraca się wokół dolnego końca, więc jedna noga schodzi, a druga się unosi.
  body.velocities.set([50, 0, 0, 0]);
  body.ground.contact(1);
  const [upX, upY, downX, downY] = body.velocities;
  // Prędkość pionowa nóg: węzeł dolny i obrót odcinka razy 60 j.
  const turn = (upX - downX) / 100;
  // Zatrzymywanie samej osi zostawiało nodze całe 30 j./s; druga noga na tym samym odcinku oddaje jej najwyżej ułamek.
  for (const side of [60, -60]) assert.ok(downY + side * turn < 2, `noga ${side} wchodzi w podłoże z prędkością ${downY + side * turn}`);
  assert.ok(Math.hypot(upX, upY) <= 50 + 1e-9, 'kontakt nie dodaje prędkości');
});

test('marsz (E12-05): tarcie rozpędza stojące ciało do zadanej prędkości i tak samo je hamuje, a w powietrzu nie działa', () => {
  const body = stand();
  const falling = () => {
    for (const foot of [1, 3, 5]) body.velocities[foot] = OPTIONS.gravity * OPTIONS.dt;
    body.ground.contact(1);
    return (10 * body.velocities[0] + body.velocities[2] + body.velocities[4]) / 12; // środek masy: tułów dostaje też obrót
  };
  body.ground.walk(120);
  const first = falling();
  assert.ok(first > 0 && first < 1.2 * OPTIONS.friction * OPTIONS.carryWeights * OPTIONS.gravity * OPTIONS.dt, `pierwszy krok ${first}: najwyżej tyle, ile daje tarcie przy największym docisku`);
  for (let i = 0; i < 60; i += 1) falling();
  assert.ok(Math.abs(falling() - 120) < 1, `prędkość marszu ${body.velocities[0]}`);
  body.ground.walk(0);
  for (let i = 0; i < 60; i += 1) falling();
  assert.ok(Math.abs(falling()) < 1, `po zatrzymaniu ${body.velocities[0]}`);
  body.ground.walk(120);
  body.ground.setPlatform({ y: 300 });
  falling();
  assert.ok(Math.abs(body.velocities[0]) < 1, 'w powietrzu nie ma się od czego odepchnąć');
});

test('grubość ciała rozsuwa podparcia obrysu: napuszony leżący stworek opiera się wyżej (E12-05)', () => {
  // Pozioma oś z brzuchem 40 j. pod nią; podłoże na y = 0.
  const positions = Float64Array.of(0, -50, 100, -50);
  const widths = Float64Array.of(1, 1);
  const nodes = { positions, velocities: new Float64Array(4), masses: Float64Array.of(1, 1), widths, previous: Float64Array.from(positions) };
  const belly = [{ from: 0, to: 1, along: 0.5, across: 40, radius: 0 }];
  const ground = createGround(nodes, createRigidMotion(nodes), Float64Array.from(positions), { supports: belly }, OPTIONS);
  ground.setPlatform({ y: 0 });
  assert.equal(ground.settle(), false, 'brzuch wisi 10 j. nad podłożem');
  widths.fill(1.5);
  assert.equal(ground.settle(), true);
  assert.ok(Math.abs(positions[1] + 60) < 1e-6, `oś podniosła się na ${positions[1]}`);
});
