// Testy ściśnięcia ciała po zadanym torze (E6-04, E12-06): udział węzłów, kierunek osi i tor głowy na prawdziwym ciele.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBow, createSqueeze } from '../../src/creature/animation/squeeze.js';
import { CREATURE_CONFIG } from '../../src/creature/creature-config.js';
import { parseDrawing } from '../../src/creature/creature-parser.js';
import { createRig } from '../../src/creature/rig.js';
import { FIGHTER_DRAWINGS } from '../../src/fight/fighter-drawings.js';

const DT = CREATURE_CONFIG.physics.stepMs / 1000;

test('głowa dostaje pełny udział, drugi koniec zero, wszystko wzdłuż osi', () => {
  const velocities = new Float64Array(6);
  const squeeze = createSqueeze({ chain: { count: 3, velocities }, axis: { dirX: 0.6, dirY: 0.8 } }, CREATURE_CONFIG);
  squeeze(0, 0, 100, 0.01);
  [0.6, 0.8, 0.3, 0.4, 0, 0].forEach((value, i) => assert.ok(Math.abs(velocities[i] - value) < 1e-12, `prędkość ${i}: ${velocities[i]}`));
});

test('stojący stworek: głowa idzie po zadanym torze bez spóźnienia i wraca', () => {
  const calm = {
    ...CREATURE_CONFIG,
    idle: { ...CREATURE_CONFIG.idle, swayFraction: 0 },
    breathing: { ...CREATURE_CONFIG.breathing, depth: 0 },
  };
  const description = parseDrawing(FIGHTER_DRAWINGS.stickman);
  const unit = description.axis.length;
  const rig = createRig(description, calm);
  for (let i = 0; i < 125; i += 1) rig.update(DT * 1000);
  const { positions: p, restPose: r, count } = rig.chain;
  const tail = 2 * count - 1;
  const squeeze = createSqueeze({ chain: rig.chain, axis: description.axis }, calm);
  const omega = 2 * Math.PI; // jeden przysiad na sekundę
  const depth = 0.05 * unit;
  let worst = 0;
  for (let i = 1; i <= Math.round(1 / DT); i += 1) {
    const angle = omega * i * DT;
    rig.update(DT * 1000, (dt) => squeeze(0.5 * depth * (1 - Math.cos(angle)), 0.5 * depth * omega * Math.sin(angle), 0.5 * depth * omega * omega * Math.cos(angle), dt));
    const down = p[1] - r[1] - (p[tail] - r[tail]);
    worst = Math.max(worst, Math.abs(down - 0.5 * depth * (1 - Math.cos(angle))));
  }
  assert.ok(worst < 0.35 * depth, `odchyłka od toru ${(worst / depth).toFixed(2)} głębokości`);
});

test('wychylenie tułowia: w stronę normalnej osi, rośnie od bioder do głowy, a od bioder w dół zero', () => {
  const count = 5;
  const velocities = new Float64Array(2 * count);
  const body = { chain: { count, velocities }, axis: { dirX: 0, dirY: 1, normX: -1, normY: 0 } };
  createBow(body, { ...CREATURE_CONFIG, party: { ...CREATURE_CONFIG.party, hips: 0.5 } })(0, 0, 100, 0.01);
  [-1, 0, -0.5, 0, 0, 0, 0, 0, 0, 0].forEach((value, i) => assert.ok(Math.abs(velocities[i] - value) < 1e-12, `prędkość ${i}: ${velocities[i]}`));
});
