// Testy areny (E12-02): zawodnicy startują na platformie, symetrycznie i z dala od krawędzi, kadr obejmuje platformę,
// a granica wypadnięcia leży poza kadrem.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createArena, isOut } from '../../src/fight/arena.js';
import { FIGHT_CONFIG } from '../../src/fight/fight-config.js';

const { fighterSize } = FIGHT_CONFIG.arena;

test('dwa miejsca startu na platformie: po równo od środka, z zapasem od krawędzi i od siebie', () => {
  const { platform, starts } = createArena();
  assert.equal(starts.length, 2);
  assert.equal(starts[0].x, -starts[1].x);
  for (const { x, y } of starts) {
    assert.equal(y, platform.y);
    assert.ok(x - platform.minX >= fighterSize / 2 && platform.maxX - x >= fighterSize / 2, 'postać mieści się przed krawędzią');
  }
  assert.ok(starts[1].x - starts[0].x >= fighterSize, 'zawodnicy nie zachodzą na siebie');
});

test('kadr obejmuje platformę z miejscem na spadanie, a wypada się dopiero za nim', () => {
  const arena = createArena();
  const { view, platform, bounds } = arena;
  assert.ok(view.x < platform.minX - fighterSize / 2 && view.x + view.width > platform.maxX + fighterSize / 2);
  assert.ok(view.y < platform.y - 1.5 * fighterSize, 'postać z podskokiem mieści się nad platformą');
  assert.ok(bounds.minX < view.x && bounds.maxX > view.x + view.width && bounds.maxY > view.y + view.height);
  assert.ok(Object.isFrozen(arena) && Object.isFrozen(platform) && Object.isFrozen(starts0(arena)));
  assert.equal(isOut(arena, 0, -100), false);
  assert.equal(isOut(arena, 0, -1e6), false, 'wysoki wyskok to nie wypadnięcie');
  assert.equal(isOut(arena, bounds.maxX, bounds.maxY), false, 'na samej granicy jeszcze nie');
  assert.ok(isOut(arena, bounds.maxX + 1, 0) && isOut(arena, bounds.minX - 1, 0) && isOut(arena, 0, bounds.maxY + 1));
});

const starts0 = ({ starts }) => starts[0];
