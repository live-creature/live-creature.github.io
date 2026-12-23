// Testy przejścia punktu przez ruchomy odcinek (E14-02): droga, a nie samo ułożenie po ruchu.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { crosses, passedThrough, sideOfLine } from '../../src/fight/crossing.js';
import { seeded } from './body-measure.js';

const LINE = [0, -10, 0, 10]; // pionowy odcinek
/** Przejście punktu; strony liczy tak jak contacts.js. */
function passes(from, now, lineFrom = LINE, lineNow = lineFrom) {
  const flipped = sideOfLine(from[0], from[1], lineFrom, 0) * sideOfLine(now[0], now[1], lineNow, 0) < 0;
  return passedThrough(from, now, 0, lineFrom, lineNow, 0, flipped);
}

test('przecięcie odcinków: na krzyż tak, obok siebie, stykające się końcem i równoległe — nie', () => {
  assert.equal(crosses(LINE, 0, [-5, 0, 5, 0], 0), true);
  assert.equal(crosses(LINE, 0, [1, 0, 5, 0], 0), false);
  assert.equal(crosses(LINE, 0, [0, 0, 5, 0], 0), false, 'dotknięcie to nie przecięcie');
  assert.equal(crosses(LINE, 0, [3, -10, 3, 10], 0), false);
  assert.equal(crosses([9, 9, 0, -10, 0, 10], 2, [9, -5, 0, 5, 0], 1), true, 'miejsca w tablicach to numery liczb');
});

test('punkt, który przeskoczył odcinek w jednym podkroku, przeszedł przez niego; obok końca i bez przekroczenia — nie', () => {
  assert.equal(passes([-20, 0], [20, 0]), true);
  assert.equal(passes([20, 3], [-20, -3]), true, 'z drugiej strony');
  assert.equal(passes([-20, 0], [-1, 0]), false, 'zatrzymał się przed odcinkiem');
  assert.equal(passes([-20, 11], [20, 11]), false, 'obok końca');
  assert.equal(passes([-20, 10], [20, 10]), true, 'dokładnie przez koniec: należy do odcinka');
  assert.equal(passes([-20, 0], [-20, 0]), false, 'stoi');
});

test('ruch odcinka liczy się tak samo jak ruch punktu: przesunięcie i obrót', () => {
  assert.equal(passes([5, 0], [5, 0], LINE, [20, -10, 20, 10]), true, 'odcinek przejechał przez punkt');
  assert.equal(passes([-20, 0], [20, 0], LINE, [40, -10, 40, 10]), false, 'uciekł szybciej, niż punkt go gonił');
  // Obrót wokół środka o ćwiartkę: punkt przy końcu zostaje przekroczony, dalszy od środka niż długość ramienia — nie.
  assert.equal(passes([4, 4], [4, 4], LINE, [-10, 0, 10, 0]), true);
  assert.equal(passes([9, 9], [9, 9], LINE, [-10, 0, 10, 0]), false);
});

test('przejście przez odcinek i powrót dookoła jego końca też jest przejściem, choć strona się nie zmienia', () => {
  // Odcinek jedzie w bok i odwraca się, więc punkt najpierw go przecina, a prostą odcinka mija drugi raz już za końcem.
  let found = 0;
  const random = seeded(3);
  for (let i = 0; i < 20_000; i += 1) {
    const spread = () => 40 * (random() - 0.5);
    const [from, now] = [[spread(), spread()], [spread(), spread()]];
    const lineNow = [spread(), spread(), spread(), spread()];
    // Wzorzec: gęste próbki drogi i liczba przejść przez sam odcinek.
    let crossings = 0;
    let near = false;
    const STEPS = 400;
    const at = (t) => {
      const line = LINE.map((value, k) => value + (lineNow[k] - value) * t);
      const [x, y] = [from[0] + (now[0] - from[0]) * t, from[1] + (now[1] - from[1]) * t];
      const [dx, dy] = [line[2] - line[0], line[3] - line[1]];
      return { side: sideOfLine(x, y, line, 0), along: ((x - line[0]) * dx + (y - line[1]) * dy) / (dx * dx + dy * dy) };
    };
    let last = at(0);
    for (let k = 1; k <= STEPS; k += 1) {
      const next = at(k / STEPS);
      if (last.side * next.side < 0) {
        if (Math.min(Math.abs(next.along), Math.abs(next.along - 1)) < 0.05) near = true; // przy samym końcu próbki nie rozstrzygają
        if (next.along > 0 && next.along < 1) crossings += 1;
      }
      last = next;
    }
    const flipped = at(0).side * at(1).side < 0;
    if (near || Math.abs(at(1).side) < 1 || Math.abs(at(0).side) < 1) continue;
    assert.equal(passedThrough(from, now, 0, LINE, lineNow, 0, flipped), crossings % 2 === 1, `${from} → ${now}, odcinek → ${lineNow}`);
    if (!flipped && crossings === 1) found += 1;
  }
  assert.ok(found > 20, `przypadków z powrotem dookoła końca: ${found}`);
});
