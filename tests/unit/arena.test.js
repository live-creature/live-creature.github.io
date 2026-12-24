// Testy aren (E12-02, D-42): na każdej z listy zawodnicy startują na platformie, symetrycznie i z dala od krawędzi, kadr
// obejmuje platformę, a granica wypadnięcia leży poza kadrem. Nowa arena przechodzi je sama, bez dopisywania testu.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createArena, isOut, pickArena } from '../../src/fight/arena.js';
import { FIGHT_CONFIG } from '../../src/fight/fight-config.js';

const { fighterSize, list } = FIGHT_CONFIG.arena;

for (const { name, width, height } of list) {
  test(`${name}: dwa miejsca startu na platformie, po równo od środka, z zapasem od krawędzi i od siebie`, () => {
    const { platform, starts } = createArena(name);
    assert.equal(starts.length, 2);
    assert.equal(starts[0].x, -starts[1].x);
    for (const { x, y } of starts) {
      assert.equal(y, platform.y);
      assert.ok(x - platform.minX >= fighterSize / 2 && platform.maxX - x >= fighterSize / 2, 'postać mieści się przed krawędzią');
    }
    assert.ok(starts[1].x - starts[0].x >= fighterSize, 'zawodnicy nie zachodzą na siebie');
  });

  test(`${name}: kadr to cały rysunek, z miejscem na spadanie, a wypada się dopiero za ekranem, także szerszym od kadru`, () => {
    const arena = createArena(name);
    const { view, platform, bounds } = arena;
    assert.equal(arena.name, name);
    assert.deepEqual([view.width, view.height], [width, height]);
    assert.ok(view.x < platform.minX - fighterSize / 2 && view.x + view.width > platform.maxX + fighterSize / 2);
    assert.ok(view.y < platform.y - 1.5 * fighterSize, 'postać z podskokiem mieści się nad platformą');
    // Cała postać za brzegiem: na dole kadru, a w bok na najszerszym ekranie, na którym kadr wypełnia wysokość (2,4 : 1).
    const middle = view.x + view.width / 2;
    const widest = Math.max(2.4 * view.height, view.width) / 2;
    assert.ok(bounds.maxY >= view.y + view.height + fighterSize / 2);
    assert.ok(bounds.maxX >= middle + widest + fighterSize / 2 && bounds.minX <= middle - widest - fighterSize / 2);
    assert.ok([arena, platform, bounds, view, ...arena.starts].every(Object.isFrozen));
    assert.equal(isOut(arena, 0, -100), false);
    assert.equal(isOut(arena, 0, -1e6), false, 'wysoki wyskok to nie wypadnięcie');
    assert.equal(isOut(arena, bounds.maxX, bounds.maxY), false, 'na samej granicy jeszcze nie');
    assert.ok(isOut(arena, bounds.maxX + 1, 0) && isOut(arena, bounds.minX - 1, 0) && isOut(arena, 0, bounds.maxY + 1));
  });
}

test('lista aren: bez nazwy pierwsza, nieznana nazwa to błąd, a na mecz losuje się każda po równo', () => {
  assert.equal(createArena().name, list[0].name);
  assert.throws(() => createArena('nie-ma-takiej'), /nie-ma-takiej/);
  const settings = { list: ['a', 'b', 'c'].map((name) => ({ name })) };
  assert.deepEqual([0, 0.34, 0.99].map((value) => pickArena(() => value, settings)), ['a', 'b', 'c']);
  assert.ok(list.some(({ name }) => name === pickArena()));
});
