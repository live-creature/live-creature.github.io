import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FIGHT_CONFIG } from '../../src/fight/fight-config.js';

test('parametry pojedynku są zamrożone w głąb — strojenie tylko w pliku, a nie w trakcie gry', () => {
  const check = (value, path) => {
    if (typeof value !== 'object' || value === null) return;
    assert.ok(Object.isFrozen(value), path);
    for (const [key, inner] of Object.entries(value)) check(inner, `${path}.${key}`);
  };
  check(FIGHT_CONFIG, 'FIGHT_CONFIG');
});

test('progi rozpoznania części: odległości to ułamki postaci, a kolejne granice nie zachodzą na siebie', () => {
  const { parts } = FIGHT_CONFIG;
  // Koniec kreski łączy najwyżej tyle, ile wynosi dopuszczalna przerwa w połączonej postaci.
  assert.ok(0 < parts.sampleStep && parts.sampleStep < parts.linkGap && parts.linkGap <= parts.joinGap && parts.joinGap < 0.1);
  assert.ok(parts.narrowSpread < parts.outlineSpread);
  for (const size of Object.values(parts.detailSize)) assert.ok(parts.rootedDetailSize < size && size < 1);
  assert.ok(Number.isInteger(parts.maxParts) && parts.maxParts >= 12, 'smok i pająk mieszczą się w limicie');
});
