// Testy dopasowania do pozy z rysunku (E12-01): poza idzie za przesuniętym i obróconym ciałem, powrót nie rusza środka
// i nie obraca ciała także przy różnej sztywności części, a ogromna sztywność nie przeskakuje celu.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createPoseMatch } from '../../src/creature/physics/pose-match.js';

const DT = 0.004;
const REST = [0, 0, 0, -50, 0, -100, 40, -60, 80, -30];
const MASSES = [3, 2, 1, 0.5, 0.4];
const HZ = [4, 4, 4, 2, 2];

function make(stiffnessHz = HZ) {
  const nodes = { positions: Float64Array.from(REST), masses: Float64Array.from(MASSES) };
  return { nodes, pose: createPoseMatch(nodes, { stiffnessHz, dt: DT }) };
}

/** Suma mas·położeń i obrót mas·(r × Δ) — wielkości, których powrót do pozy nie może zmienić. */
function moved(before, after) {
  let [x, y, turn] = [0, 0, 0];
  MASSES.forEach((mass, i) => {
    const [dx, dy] = [after[2 * i] - before[2 * i], after[2 * i + 1] - before[2 * i + 1]];
    x += mass * dx;
    y += mass * dy;
    turn += mass * (before[2 * i] * dy - before[2 * i + 1] * dx);
  });
  return { x, y, turn };
}

test('poza idzie za ciałem: po obrocie i przesunięciu bez odkształcenia cele leżą w węzłach', () => {
  const { nodes, pose } = make();
  const [cos, sin] = [Math.cos(2.5), Math.sin(2.5)];
  for (let i = 0; i < REST.length; i += 2) {
    nodes.positions[i] = 300 + cos * REST[i] - sin * REST[i + 1];
    nodes.positions[i + 1] = -70 + sin * REST[i] + cos * REST[i + 1];
  }
  pose.aim();
  assert.ok(Math.abs(pose.angle() - 2.5) < 1e-12, `obrót ${pose.angle()}`);
  pose.goals.forEach((goal, i) => assert.ok(Math.abs(goal - nodes.positions[i]) < 1e-9, `cel ${i}`));
});

test('powrót odkształconej ręki nie przesuwa i nie obraca całego ciała, choć kręgosłup jest sztywniejszy', () => {
  const { nodes, pose } = make();
  nodes.positions[8] += 60;
  nodes.positions[9] += 25;
  const before = Float64Array.from(nodes.positions);
  pose.aim();
  pose.pull(1);
  const { x, y, turn } = moved(before, nodes.positions);
  assert.ok(nodes.positions[8] < before[8] - 0.01, 'ręka wraca');
  for (const value of [x, y, turn / 100]) assert.ok(Math.abs(value) < 1e-10, `ciało ruszyło się samo: ${x} ${y} ${turn}`);
});

test('bardzo sztywna część dochodzi do celu i go nie przeskakuje', () => {
  const { nodes, pose } = make(HZ.map(() => 1e6));
  nodes.positions[8] += 60;
  pose.aim();
  const goal = pose.goals[8];
  pose.pull(1);
  assert.ok(nodes.positions[8] >= goal && nodes.positions[8] - goal < 1e-6, `${nodes.positions[8]} wobec celu ${goal}`);
});

test('ciało zgniecione do punktu: cele skończone, obrót poprzedni', () => {
  const { nodes, pose } = make();
  nodes.positions.fill(5);
  pose.aim();
  assert.ok(pose.goals.every(Number.isFinite));
  assert.equal(pose.angle(), 0);
});
