// Testy rysunku areny (E19-07, D-42): kartka wypełnia każdy ekran, a rysunek leży dokładnie tam, gdzie fizyka.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createArena } from '../../src/fight/arena.js';
import { ARENA_DATA } from '../../src/fight/arena-data.js';
import { createArenaPicture } from '../../src/fight/arena-picture.js';
import { FIGHT_CONFIG } from '../../src/fight/fight-config.js';

globalThis.Path2D ??= class {
  constructor(d) {
    this.d = d;
  }
};

/** Kontekst, który pamięta przejście (samo przesunięcie i skalę) i to, co narysowano, w pikselach ekranu. */
function createSpy() {
  let [x, y, k] = [0, 0, 1];
  let lines = [];
  const spy = { rects: [], lines: [], paths: [], depth: 0 };
  const at = (px, py) => [x + px * k, y + py * k];
  spy.ctx = {
    save: () => (spy.depth += 1),
    restore: () => (spy.depth -= 1),
    translate: (dx, dy) => ([x, y] = at(dx, dy)),
    scale: (sx) => (k *= sx),
    fillRect(left, top, width, height) {
      spy.rects.push({ color: this.fillStyle, from: at(left, top), to: at(left + width, top + height) });
    },
    beginPath: () => (lines = []),
    moveTo: (px, py) => lines.push([at(px, py)]),
    lineTo: (px, py) => lines.at(-1).push(at(px, py)),
    setLineDash(dash) {
      spy.dash = dash;
    },
    stroke(path) {
      if (path === undefined) spy.lines.push(...lines);
      else spy.paths.push({ d: path.d, stroke: this.strokeStyle, width: this.lineWidth, dash: spy.dash, origin: [x, y], scale: k });
    },
    fill(path) {
      spy.paths.push({ d: path.d, fill: this.fillStyle, origin: [x, y], scale: k });
    },
  };
  return spy;
}

const draw = (name, size) => {
  const spy = createSpy();
  createArenaPicture(name).draw(spy.ctx, createArena(name).view, size);
  return spy;
};
const SCREENS = [[800, 360], [667, 375], [1536, 730], [900, 900], [2400, 1000]].map(([width, height]) => ({ width, height }));

for (const { name } of FIGHT_CONFIG.arena.list) {
  test(`${name}: papier wypełnia cały ekran, a na nim kratka i margines, jeśli arena je ma`, () => {
    const { paper, grid, margin } = ARENA_DATA.find((one) => one.name === name);
    for (const size of SCREENS) {
      const { rects, lines, depth } = draw(name, size);
      const near = (a, b) => Math.abs(a - b) < 1e-6;
      const what = `${size.width}×${size.height}`;
      assert.equal(depth, 0, 'kontekst wraca do stanu sprzed rysowania');
      assert.equal(rects[0].color, paper);
      assert.ok(near(rects[0].from[0], 0) && near(rects[0].from[1], 0) && near(rects[0].to[0], size.width) && near(rects[0].to[1], size.height), what);
      if (margin !== null) assert.ok(near(rects[1].from[1], 0) && near(rects[1].to[1], size.height), `${what}: margines`);
      if (grid === null) {
        assert.deepEqual(lines, [], what);
        continue;
      }
      const upright = lines.filter(([from, to]) => near(from[0], to[0])).map(([from]) => from[0]);
      const level = lines.filter(([from, to]) => near(from[1], to[1])).map(([from]) => from[1]);
      const step = grid.step * Math.min(size.width / createArena(name).view.width, size.height / createArena(name).view.height);
      for (const [marks, end] of [[upright, size.width], [level, size.height]]) {
        assert.ok(marks[0] <= step && marks.at(-1) >= end - step, `${what}: kratka do brzegu`);
        marks.slice(1).forEach((mark, i) => assert.ok(near(mark - marks[i], step), `${what}: równe odstępy`));
      }
    }
  });

  test(`${name}: rysunek jest w tym samym kadrze co zawodnicy, w kolorach i kolejności z pliku`, () => {
    const { shapes } = ARENA_DATA.find((one) => one.name === name);
    const { view } = createArena(name);
    const size = { width: 800, height: 360 };
    const { paths } = draw(name, size);
    const expected = shapes.flatMap(({ d, fill, stroke, width, dash = [] }) => [...(fill ? [{ d, fill }] : []), ...(stroke ? [{ d, stroke, width, dash }] : [])]);
    assert.deepEqual(paths.map(({ origin, scale, ...rest }) => rest), expected);
    // Lewy górny róg pliku to lewy górny róg kadru, wpisanego w ekran jak przy zawodnikach.
    const scale = Math.min(size.width / view.width, size.height / view.height);
    for (const path of paths) {
      assert.equal(path.scale, scale);
      assert.deepEqual(path.origin, [(size.width - view.width * scale) / 2, (size.height - view.height * scale) / 2]);
    }
  });
}

test('ekran bez rozmiaru niczego nie rysuje, a arena bez rysunku to błąd', () => {
  assert.deepEqual(draw(FIGHT_CONFIG.arena.list[0].name, { width: 0, height: 360 }).rects, []);
  assert.throws(() => createArenaPicture('nie-ma-takiej'), /nie-ma-takiej/);
});
