// Testy portretu zawodnika (E16-06): cała postać mieści się w obrazku, każda kreska jest narysowana, a kolor jest ten
// z areny.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FIGHTER_DRAWINGS } from '../../src/fight/fighter-drawings.js';
import { parseFighter } from '../../src/fight/fighter-parser.js';
import { createPortrait } from '../../src/fight/fighter-portrait.js';
import { ROSTER_NAMES } from '../../src/fight/roster-names.js';
import { rosterFighter } from '../../src/fight/roster.js';

/** Płótno, które pamięta, gdzie po przekształceniach trafiły punkty kresek, i czym były rysowane. */
function canvasSpy() {
  let [scaleX, scaleY, moveX, moveY] = [1, 1, 0, 0];
  const stack = [];
  const points = [];
  const colors = new Set();
  let strokes = 0;
  const point = (x, y) => points.push([moveX + scaleX * x, moveY + scaleY * y]);
  const ctx = {
    save: () => stack.push([scaleX, scaleY, moveX, moveY]),
    restore: () => ([scaleX, scaleY, moveX, moveY] = stack.pop()),
    translate: (x, y) => ([moveX, moveY] = [moveX + scaleX * x, moveY + scaleY * y]),
    scale: (x, y) => ([scaleX, scaleY] = [scaleX * x, scaleY * y]),
    transform: (a, b, c, d, e, f) => {
      ctx.translate(e, f);
      ctx.scale(a, d);
    },
    moveTo: point,
    lineTo: point,
    quadraticCurveTo: (_, __, x, y) => point(x, y),
    beginPath() {},
    closePath() {},
    fill() {},
    arc() {},
    ellipse() {},
    stroke() {
      strokes += 1;
      colors.add(ctx.strokeStyle);
    },
  };
  return { ctx, points, colors, strokes: () => strokes };
}

const drawn = ['stickman', 'dragon', 'longArms'].map((name) => [name, parseFighter(FIGHTER_DRAWINGS[name]).fighter]);
const ready = ROSTER_NAMES.map((name) => [name, rosterFighter(name)]);

test('cała postać mieści się w obrazku i wypełnia go w jednym wymiarze', () => {
  for (const [name, fighter] of [...drawn, ...ready]) {
    for (const size of [{ width: 90, height: 70 }, { width: 60, height: 120 }]) {
      const spy = canvasSpy();
      createPortrait(fighter, '#d55e00')(spy.ctx, size);
      const [xs, ys] = [0, 1].map((axis) => spy.points.map((one) => one[axis]));
      const [left, right, top, bottom] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
      assert.ok(left >= 0 && right <= size.width && top >= 0 && bottom <= size.height, `${name}: ${[left, right, top, bottom]}`);
      assert.ok((right - left) / size.width > 0.6 || (bottom - top) / size.height > 0.6, `${name}: za mały`);
      assert.deepEqual([...spy.colors], ['#d55e00']);
      assert.ok(spy.strokes() > 0);
    }
  }
});

test('ten sam portret można rysować wiele razy, w różnych rozmiarach', () => {
  const draw = createPortrait(ready[0][1], '#1f77d0');
  const [first, , again] = [90, 200, 90].map((width) => {
    const spy = canvasSpy();
    draw(spy.ctx, { width, height: 80 });
    return spy.points;
  });
  assert.deepEqual(first, again);
});
