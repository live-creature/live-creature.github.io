// Test danych aren (E19-07): plik jest wygenerowany, więc musi zgadzać się z rysunkami w assets/arenas/, a każda arena
// z listy w ustawieniach ma mieć swój rysunek — tak samo wielki, jak mówią jej wymiary — i nakładkę, która się nie zlewa.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ARENA_DATA, ARENA_SOURCES } from '../../src/fight/arena-data.js';
import { FIGHT_CONFIG } from '../../src/fight/fight-config.js';
import { arenaSources, sourcesVersion } from '../../tools/import-arena.mjs';

test('dane są aktualne: po zmianie rysunku albo narzędzia trzeba uruchomić node tools/import-arena.mjs', () => {
  assert.equal(ARENA_SOURCES, sourcesVersion());
  assert.deepEqual(ARENA_DATA.map(({ name }) => name), arenaSources());
});

test('każda arena z listy ma rysunek o jej wymiarach, a każdy rysunek jest na liście', () => {
  const { list } = FIGHT_CONFIG.arena;
  assert.deepEqual(list.map(({ name }) => name).sort(), arenaSources());
  for (const { name, width, height } of list) {
    assert.match(name, /^[a-z][a-z0-9-]{0,31}$/, 'taką nazwę przepuszcza protokół');
    const drawing = ARENA_DATA.find((one) => one.name === name);
    assert.deepEqual([drawing.width, drawing.height], [width, height], name);
    assert.ok((drawing.grid === null || drawing.grid.step > 0) && drawing.shapes.length > 0, name);
    assert.ok(JSON.stringify(drawing).length < 80_000, `${name}: rysunek pobiera się na telefonie razem z walką`);
  }
});

test('w nakładce każdej areny znaki wszystkich rund mieszczą się w kadrze i nie wchodzą na zegar między nimi', () => {
  const rounds = FIGHT_CONFIG.match.winsNeeded;
  for (const { name, width, score } of ARENA_DATA) {
    const { size, step, players, clock } = score;
    const half = (rounds * step) / 2;
    const clockHalf = 0.75 * size; // dwie cyfry po ok. 0,62 wielkości pisma, a zegar jest o 15% większy od podpisów
    for (const { x, marksY } of players) {
      assert.ok(x - half > 0 && x + half < width, `${name}: ${rounds} znaków wokół ${x}`);
      const isBeside = Math.abs(marksY - clock.y) < step;
      assert.ok(!isBeside || Math.abs(x - clock.x) > half + clockHalf, `${name}: ${rounds} znaków i zegar`);
    }
  }
});
