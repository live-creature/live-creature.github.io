// Lista gotowych zawodników (E17-05) jest lekka: poczekalnia wczytuje ją bez danych postaci, więc nie wolno jej ich ciągnąć.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ROSTER_NAMES } from '../../src/fight/roster-names.js';

test('nazwy są stałą listą bez powtórek, a moduł niczego nie importuje', () => {
  assert.ok(Object.isFrozen(ROSTER_NAMES));
  assert.equal(new Set(ROSTER_NAMES).size, ROSTER_NAMES.length);
  for (const name of ROSTER_NAMES) assert.match(name, /^[a-z][a-z0-9-]{0,31}$/, 'taką nazwę przepuszcza protokół');
  const source = readFileSync(new URL('../../src/fight/roster-names.js', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /^import /m);
});
