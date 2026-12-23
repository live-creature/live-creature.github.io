// Testy bufora póz walki (E17-03): między pozami ruch jest płynny, ale host czasem przeskakuje — nowa runda, zmiana strony,
// cios — i tego gość nie może zobaczyć jako ruchu. Samo odtwarzanie w czasie sprawdza pose-buffer.test.js.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBot } from '../../src/fight/bot.js';
import { FIGHT_CONFIG } from '../../src/fight/fight-config.js';
import { createFightPoseBuffer } from '../../src/fight/fight-pose-buffer.js';
import { createFightPoseCapture, isFightPose, readNodes } from '../../src/fight/fight-pose.js';
import { createFightWorld } from '../../src/fight/fight-world.js';
import { FIGHTER_DRAWINGS } from '../../src/fight/fighter-drawings.js';
import { parseFighter } from '../../src/fight/fighter-parser.js';
import { createMatch } from '../../src/fight/match.js';

const COUNTS = Object.freeze([2, 3]);
const { delayMs } = FIGHT_CONFIG.mirror;

/** Zawodnik stojący pionowo w x: jeden węzeł na 10 jednostek. */
const fighterAt = (count, x, part = {}) => ({
  side: 1,
  bars: [1, 1, 0, 0],
  states: ['grounded'],
  nodes: Array.from({ length: 2 * count }, (_, i) => (i === 0 ? 10 * x : i === 3 || (i > 3 && i % 2 === 1) ? -100 : 0)),
  ...part,
});
const poseAt = (time, x, { round = 1, left = 60, first = {}, second = {} } = {}) => ({
  time,
  world: time / 1000,
  round,
  left,
  fighters: [fighterAt(COUNTS[0], x, first), fighterAt(COUNTS[1], -x, second)],
});

/** Bufor z dwiema pozami odległymi o 100 ms; show(ułamek) — obraz między nimi. */
function between(first, second) {
  const buffer = createFightPoseBuffer(COUNTS);
  for (const pose of [first, second]) {
    assert.ok(isFightPose(pose, COUNTS));
    assert.ok(buffer.push(pose, pose.time));
  }
  return (fraction) => buffer.sample(first.time + fraction * (second.time - first.time) + delayMs);
}
const close = (actual, expected, what) => assert.ok(Math.abs(actual - expected) < 1e-9, `${what}: ${actual} zamiast ${expected}`);

test('między pozami węzły, zegary, energia i przerwy płyną równo', () => {
  const show = between(
    poseAt(1000, 10, { left: 40, first: { bars: [1, 0.5, 1, 0] } }),
    poseAt(1100, 30, { left: 39.9, first: { bars: [1, 0.7, 0.5, 0.2] } }),
  );
  const shown = show(0.25);
  close(shown.time, 1025, 'klatka hosta');
  close(shown.world, 1.025, 'czas świata');
  close(shown.left, 39.975, 'zegar dogrywki');
  const [first, second] = shown.fighters;
  assert.deepEqual([...first.nodes], [15, 0, 15, -10]);
  assert.deepEqual([...second.nodes], [-15, 0, -15, -10, -15, -20]);
  close(first.energy, 0.55, 'energia');
  close(first.dashWait, 0.875, 'przerwa szarży');
  close(first.guardWait, 0.05, 'przerwa obrony');
});

test('nowa runda: obraz końca poprzedniej zostaje do jej pierwszej pozy, bez przelotu na miejsca startu', () => {
  const show = between(poseAt(1000, 400, { round: 1, left: 12 }), poseAt(1100, -220, { round: 2, left: 60 }));
  const last = show(0.99);
  assert.equal(last.round, 1);
  assert.equal(last.fighters[0].nodes[0], 400);
  assert.equal(last.left, 12);
  assert.equal(last.world, 1);
  const next = show(1);
  assert.equal(next.round, 2);
  assert.equal(next.fighters[0].nodes[0], -220);
  assert.equal(next.left, 60);
});

test('zmiana strony: ten zawodnik czeka w pozie sprzed zwrotu, a drugi rusza się dalej', () => {
  const show = between(poseAt(1000, 10, { first: { side: 1 } }), poseAt(1100, 30, { first: { side: -1 } }));
  const before = show(0.5);
  assert.equal(before.fighters[0].side, 1);
  assert.equal(before.fighters[0].nodes[0], 10);
  assert.equal(before.fighters[1].nodes[0], -20);
  const after = show(1);
  assert.equal(after.fighters[0].side, -1);
  assert.equal(after.fighters[0].nodes[0], 30);
});

test('życie i stany zmieniają się skokiem, razem z pozą, która je przyniosła', () => {
  const show = between(
    poseAt(1000, 10, { first: { bars: [0.9, 1, 0, 0], states: ['grounded', 'parry'] } }),
    poseAt(1100, 10, { first: { bars: [0.4, 1, 0, 0], states: ['stunned', 'out'] } }),
  );
  const flags = ({ grounded, stunned, out, parry, block }) => ({ grounded, stunned, out, parry, block });
  const before = show(0.9);
  assert.equal(before.fighters[0].life, 0.9);
  assert.deepEqual(flags(before.fighters[0]), { grounded: true, stunned: false, out: false, parry: true, block: false });
  const after = show(1);
  assert.equal(after.fighters[0].life, 0.4);
  assert.deepEqual(flags(after.fighters[0]), { grounded: false, stunned: true, out: true, parry: false, block: false });
});

test('prawdziwy mecz dwóch botów: w chwili każdej pozy gość widzi dokładnie ją, a przeskok hosta nie zaczyna się wcześniej', () => {
  const pair = ['stickman', 'squat'].map((name) => parseFighter(FIGHTER_DRAWINGS[name]).fighter);
  const match = createMatch(createFightWorld(pair));
  let seed = 11;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const bots = [0, 1].map((index) => createBot(match, index, { level: 'hard', random }));
  const capture = createFightPoseCapture(match);
  const counts = pair.map(({ chains }) => chains.reduce((sum, { nodes }) => sum + nodes.length / 2, 0));
  const buffer = createFightPoseBuffer(counts);
  const nodes = counts.map((count) => new Float64Array(2 * count));
  match.setReady(0, true);
  match.setReady(1, true);

  const FRAME = 1000 / 60;
  let [rounds, turns, seen] = [0, 0, 0];
  let last = null;
  for (let frame = 0; frame < 60 * 60; frame += 1) {
    for (const bot of bots) bot.step();
    match.update(FRAME);
    if (frame % 4 > 0) continue; // poza co 67 ms
    const pose = JSON.parse(JSON.stringify(capture(frame * FRAME)));
    assert.ok(buffer.push(pose, pose.time));
    if (last === null) {
      last = pose;
      continue;
    }
    // Obraz tuż przed nową pozą i dokładnie w jej chwili. Próbka jest jednym obiektem, więc najpierw kopia.
    const early = buffer.sample(last.time + 0.75 * (pose.time - last.time) + delayMs);
    const earlyNodes = early.fighters.map((fighter) => Float64Array.from(fighter.nodes));
    const now = buffer.sample(pose.time + delayMs + 0.001); // o włos później: suma ułamków nie trafia co do bitu
    assert.equal(now.round, pose.round);
    if (pose.round !== last.round) rounds += 1;
    for (let i = 0; i < 2; i += 1) {
      readNodes(pose.fighters[i].nodes, nodes[i]);
      assert.deepEqual(now.fighters[i].nodes, nodes[i]);
      assert.equal(now.fighters[i].side, pose.fighters[i].side);
      const isJump = pose.round !== last.round || pose.fighters[i].side !== last.fighters[i].side;
      readNodes(last.fighters[i].nodes, nodes[i]);
      if (isJump) assert.deepEqual(earlyNodes[i], nodes[i], 'przeskok hosta: do jego chwili poprzednia poza');
      if (pose.fighters[i].side !== last.fighters[i].side && pose.round === last.round) turns += 1;
    }
    seen += 1;
    last = pose;
  }
  assert.ok(seen > 800 && rounds > 0 && turns > 0, `póz ${seen}, nowych rund ${rounds}, zwrotów ${turns}`);
});
