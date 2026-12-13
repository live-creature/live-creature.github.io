// Testy narzędzia tools/check-all.mjs: które pozycje wchodzą do zestawu, jak z kodu wyjścia i wyjścia pozycji
// powstaje wiersz tabeli i kiedy całość ma kod 0. Samych sprawdzeń test nie uruchamia.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { detailFor, discover, exitCodeFor, formatDuration, formatTable, planSteps, verdictFor } from '../../tools/check-all.mjs';

const FOUND = Object.freeze({
  stageTools: ['tools/creature-stage-tests.mjs', 'tools/fight-stage-tests.mjs'],
  scenarios: ['tests/browser/animate.json', 'tests/browser/mirror.json'],
});
const names = (steps) => steps.map((step) => step.name);

test('zestaw szybki to wersje, testy jednostkowe, kontrola planu i test podstawowy; pełny dokłada testy etapu i scenariusze', () => {
  assert.deepEqual(names(planSteps({}, FOUND)), ['wersje', 'jednostkowe', 'plan', 'podstawowy']);
  const full = planSteps({ full: true }, FOUND);
  assert.deepEqual(names(full), ['wersje', 'jednostkowe', 'plan', 'podstawowy', 'etap-creature', 'etap-fight', 'animate', 'mirror']);
  assert.deepEqual(full.find((step) => step.name === 'jednostkowe').args, ['--test']);
  assert.deepEqual(full.find((step) => step.name === 'etap-fight').args, ['tools/fight-stage-tests.mjs']);
  assert.deepEqual(full.find((step) => step.name === 'mirror').args, ['tools/browser-check.mjs', '--scenario', 'tests/browser/mirror.json']);
  // BLOCKED mogą dać tylko pozycje przeglądarkowe.
  assert.deepEqual(names(full.filter((step) => step.browser)), ['podstawowy', 'animate', 'mirror']);
});

test('--tylko wybiera pozycje zestawu pełnego w jego kolejności, a nieznana nazwa to błąd z listą dostępnych', () => {
  assert.deepEqual(names(planSteps({ only: ['mirror', 'jednostkowe'] }, FOUND)), ['jednostkowe', 'mirror']);
  assert.throws(() => planSteps({ only: ['mirror', 'nie-ma'] }, FOUND), (error) => {
    assert.ok(error instanceof RangeError);
    assert.match(error.message, /nieznana pozycja: nie-ma \(dostępne: wersje, jednostkowe, plan, podstawowy, etap-creature/);
    return true;
  });
});

test('w repozytorium są testy etapu stworka i scenariusze przeglądarki — pełny zestaw je znajduje', () => {
  const found = discover();
  assert.ok(found.stageTools.includes('tools/creature-stage-tests.mjs'));
  assert.ok(found.scenarios.length >= 10 && found.scenarios.every((file) => /^tests\/browser\/[a-z-]+\.json$/.test(file)));
  assert.deepEqual(found.scenarios, [...found.scenarios].sort());
  const steps = names(planSteps({ full: true }, found));
  assert.equal(new Set(steps).size, steps.length, 'dwie pozycje o tej samej nazwie');
});

test('wynik pozycji: kod 0 to PASS, kod 2 testu przeglądarkowego to BLOCKED, reszta i przekroczony czas to FAIL', () => {
  const browser = { browser: true };
  const plain = { browser: false };
  assert.equal(verdictFor(plain, 0), 'PASS');
  assert.equal(verdictFor(browser, 0), 'PASS');
  assert.equal(verdictFor(browser, 2), 'BLOCKED');
  assert.equal(verdictFor(plain, 2), 'FAIL');
  assert.equal(verdictFor(browser, 1), 'FAIL');
  assert.equal(verdictFor(plain, null), 'FAIL', 'proces zabity sygnałem');
  assert.equal(verdictFor(plain, 0, true), 'FAIL', 'pozycja przerwana po limicie czasu');
});

test('opis wyniku: liczby testów jednostkowych, wiersz WYNIK albo ostatni wiersz wyjścia', () => {
  assert.equal(detailFor('…\nℹ tests 569\nℹ suites 0\nℹ pass 569\nℹ fail 0\nℹ duration_ms 2306'), 'testy 569/569');
  assert.equal(detailFor('ℹ tests 569\nℹ pass 567\nℹ fail 2\n'), 'testy 567/569 (2 FAIL)');
  assert.equal(detailFor('Zrzuty ekranu: .cache/…\nWYNIK: PASS — bez błędów konsoli.\n'), 'PASS — bez błędów konsoli.');
  assert.equal(detailFor('WYNIK: FAIL — problemy: 2\n  [krok] błąd w eval\n'), 'FAIL — problemy: 2');
  assert.equal(detailFor('index.html: wersja f9866fd3 aktualna (64 plików).\n\n'), 'index.html: wersja f9866fd3 aktualna (64 plików).');
  assert.equal(detailFor(''), 'brak wyjścia');
});

test('tabela kończy się wierszem zbiorczym, a kod wyjścia to 0 tylko przy samych PASS', () => {
  const passed = [
    { name: 'wersje', verdict: 'PASS', ms: 300, detail: 'aktualna' },
    { name: 'jednostkowe', verdict: 'PASS', ms: 4100, detail: 'testy 569/569' },
  ];
  const table = formatTable(passed).split('\n');
  assert.equal(table.length, 3);
  assert.match(table[0], /^ {2}PASS {5}wersje {7}\s+0,3 s {2}aktualna$/);
  assert.equal(table.at(-1), 'WYNIK: PASS — 2/2 pozycji, 4,4 s');
  assert.equal(exitCodeFor(passed), 0);

  const mixed = [...passed, { name: 'mirror', verdict: 'FAIL', ms: 95000, detail: 'FAIL — problemy: 1' }, { name: 'podstawowy', verdict: 'BLOCKED', ms: 1000, detail: 'brak przeglądarki' }];
  assert.equal(formatTable(mixed).split('\n').at(-1), 'WYNIK: FAIL — bez PASS: mirror (FAIL), podstawowy (BLOCKED); 2/4 pozycji PASS, 1 min 40 s');
  assert.equal(exitCodeFor(mixed), 1);
  assert.equal(exitCodeFor([]), 1, 'nic nie sprawdzono — to nie jest sukces');
  assert.deepEqual([formatDuration(950), formatDuration(59940), formatDuration(700000)], ['0,9 s', '59,9 s', '11 min 40 s']);
});
