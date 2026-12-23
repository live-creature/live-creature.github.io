import { test } from 'node:test';
import assert from 'node:assert/strict';
import { APP_CONFIG } from '../../src/config/app-config.js';
import { FIGHT_CONFIG } from '../../src/fight/fight-config.js';
import { parseFighter } from '../../src/fight/fighter-parser.js';
import { createFighterSkin } from '../../src/fight/fighter-skin.js';
import { drawXray } from '../../src/fight/fighter-xray.js';
import { FIGHTER_DRAWINGS } from '../../src/fight/fighter-drawings.js';

/** Atrapa kontekstu: każde wypełnienie i obrys z kolorem, kryciem i kształtem, z którego powstały. */
function recordingContext() {
  const drawn = [];
  let path = [];
  const saved = [];
  const ctx = { globalAlpha: 1, fillStyle: '', strokeStyle: '', lineWidth: 1 };
  Object.assign(ctx, {
    save: () => saved.push(ctx.globalAlpha),
    restore: () => (ctx.globalAlpha = saved.pop()),
    beginPath: () => (path = []),
    moveTo: (x, y) => path.push([x, y]),
    lineTo: (x, y) => path.push([x, y]),
    arc: (x, y, radius) => path.push([x, y, radius]),
    fill: () => drawn.push({ kind: 'fill', color: ctx.fillStyle, alpha: ctx.globalAlpha, path }),
    stroke: () => drawn.push({ kind: 'stroke', color: ctx.strokeStyle, alpha: ctx.globalAlpha, path }),
  });
  return { ctx, drawn };
}

test('rentgen: kość każdej części biegnie przez wszystkie jej stawy w kolorze części, a koła zderzeń są pod kośćmi', () => {
  const { fighter } = parseFighter(FIGHTER_DRAWINGS.squat);
  const { chains } = createFighterSkin(fighter);
  const { ctx, drawn } = recordingContext();
  drawXray(ctx, fighter, chains, FIGHT_CONFIG.xray);

  const bones = drawn.filter(({ kind, path }) => kind === 'stroke' && path[0].length === 2);
  assert.deepEqual(bones.map(({ color }) => color), fighter.chains.map(({ role }) => APP_CONFIG.fighterPartColors[role]));
  bones.forEach(({ path }, i) => assert.deepEqual(path.flat(), fighter.chains[i].nodes));

  const discs = drawn.filter(({ kind, alpha }) => kind === 'fill' && alpha < 1);
  assert.deepEqual(discs.map(({ path }) => path[0][2]), fighter.chains.flatMap(({ radii }) => radii));
  assert.ok(drawn.lastIndexOf(discs.at(-1)) < drawn.indexOf(bones[0]), 'koła pod kośćmi');
  assert.equal(ctx.globalAlpha, 1, 'kontekst wraca do stanu sprzed rysowania');

  // Staw na każdym węźle: obrączka w miejscu zaczepienia i kropka na pozostałych.
  const rings = drawn.filter(({ kind, path }) => kind === 'stroke' && path[0].length === 3);
  assert.equal(rings.length, fighter.chains.length);
  const dots = drawn.filter(({ kind, alpha }) => kind === 'fill' && alpha === 1);
  assert.equal(dots.length + rings.length, fighter.chains.reduce((sum, { nodes }) => sum + nodes.length / 2, 0));
});

test('rentgen pokazuje bieżącą pozę, a nie rysunek', () => {
  const { fighter } = parseFighter(FIGHTER_DRAWINGS.stickman);
  const skin = createFighterSkin(fighter);
  skin.chains[2].nodes[4] += 50;
  const { ctx, drawn } = recordingContext();
  drawXray(ctx, fighter, skin.chains, FIGHT_CONFIG.xray);
  const arm = drawn.filter(({ kind, path }) => kind === 'stroke' && path[0].length === 2)[2];
  assert.equal(arm.path[2][0], fighter.chains[2].nodes[4] + 50);
});
