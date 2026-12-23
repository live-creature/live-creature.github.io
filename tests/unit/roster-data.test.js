// Test danych gotowych zawodników (E16-05): plik jest wygenerowany, więc musi zgadzać się z obrazkami i mapami.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ROSTER_DATA, ROSTER_SOURCES } from '../../src/fight/roster-data.js';
import { fighterSources, sourcesVersion } from '../../tools/import-fighter.mjs';

test('dane są aktualne: po zmianie obrazka, mapy albo narzędzia trzeba uruchomić node tools/import-fighter.mjs', () => {
  assert.equal(ROSTER_SOURCES, sourcesVersion());
  assert.deepEqual(ROSTER_DATA.map(({ name }) => name), fighterSources());
});

test('dane są małe i skończone: strona wczytuje je dopiero przy wyborze zawodnika, ale na telefonie przez sieć', () => {
  assert.ok(Object.isFrozen(ROSTER_DATA));
  for (const { name, size, chains, eyes } of ROSTER_DATA) {
    const numbers = [size, ...chains.flatMap(({ nodes, radii, tips = [], strokes }) => [...nodes, ...radii, ...tips, ...strokes.flat()]), ...eyes.flatMap(({ at, radius }) => [...at, radius])];
    assert.ok(numbers.every(Number.isFinite), name);
    assert.ok(numbers.length < 8000, `${name}: ${numbers.length} liczb`);
    assert.ok(chains.every(({ strokes }) => strokes.length > 0), `${name}: każda część ma tusz`);
  }
});
