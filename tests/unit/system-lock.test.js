// Strażnik systemu pracy (§8.3 planu): zasady w planie, mechanizm sesji w .claude/ i strażnicy struktury mają
// zgadzać się z odciskami zatwierdzonymi przez użytkownika. Test oblewa po każdej zmianie zrobionej bez
// zatwierdzenia — także skryptem, którego nie widzi reguła `ask` — więc zmiana systemu pracy nie przejdzie po cichu.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  GUARD_FILES,
  LOCK_FILE,
  PLAN_SECTIONS,
  changesSince,
  computeLock,
  fingerprint,
  lockAt,
  lockDifferences,
  lockFileText,
  planSections,
  readLock,
  sinceLabel,
} from '../../tools/system-lock.mjs';

const SETTINGS = new URL('../../.claude/settings.json', import.meta.url);
const WORKFLOW = '.github/workflows/tests.yml';

const PLAN = [
  '# Plan',
  '',
  '## 0. Briefing sesji',
  '',
  '<!-- BRIEFING:START — treść do znacznika END trafia do każdego okna -->',
  '',
  'Opis projektu.',
  '',
  '### 0.1 Stan bieżący',
  '',
  '| Pole | Wartość |',
  '|---|---|',
  '| Aktywny etap | 3 |',
  '',
  '### 0.2 Zasady',
  '',
  '1. Zasada pierwsza.',
  '',
  '<!-- BRIEFING:END -->',
  '',
  '## 6. Testy',
  '',
  '### 6.4 Audyt etapu',
  '',
  'Kryteria audytu.',
  '',
  '## 7. Stan projektu',
  '',
  '```text',
  '## to nie nagłówek, tylko wiersz w bloku kodu',
  '```',
  '',
  '## 8. Mechanizm sesji',
  '',
  'Opis mechanizmu.',
  '',
  '### 8.1 Jak to działa',
  '',
  'Szczegóły.',
  '',
].join('\n');

const prints = (planText) => {
  const sections = planSections(planText);
  return Object.fromEntries(Object.entries(sections).map(([name, text]) => [name, text === null ? null : fingerprint(text)]));
};

test('system pracy zgadza się z zatwierdzonymi odciskami — zmiana zasad albo mechanizmu wymaga zgody użytkownika', () => {
  const differences = lockDifferences(readLock(), computeLock());
  assert.deepEqual(
    differences,
    [],
    [
      'System pracy różni się od zatwierdzonych odcisków:',
      ...differences.map((difference) => `  ${difference}`),
      'Zasad i mechanizmu nie zmienia się bez zgody użytkownika (zasada 13 w sekcji 0 planu).',
      `Jeśli użytkownik zgodził się na zmianę, zapisz w ${LOCK_FILE} wynik: node tools/system-lock.mjs --pokaz`,
    ].join('\n'),
  );
});

test('odciski obejmują cały folder mechanizmu, wskaźnik CLAUDE.md i strażników — bez pliku odcisków i ustawień lokalnych', () => {
  const { pliki, plan } = computeLock();
  for (const path of ['.claude/settings.json', '.claude/hooks/session-briefing.mjs', '.claude/agents/audytor-etapu.md', ...GUARD_FILES]) {
    assert.match(pliki[path] ?? '', /^[0-9a-f]{16}$/, `brak odcisku pliku ${path}`);
  }
  assert.equal(LOCK_FILE in pliki, false, 'plik odcisków nie może pilnować sam siebie');
  assert.equal('.claude/settings.local.json' in pliki, false, 'ustawienia lokalne osoby są poza repozytorium');
  assert.deepEqual(Object.keys(plan), Object.values(PLAN_SECTIONS));
  for (const [name, value] of Object.entries(plan)) assert.match(value, /^[0-9a-f]{16}$/, `plan nie ma sekcji: ${name}`);
  // Zapisany plik ma dokładnie taką postać, jaką pokazuje narzędzie — bez ręcznych dopisków.
  assert.equal(readFileSync(new URL(`../../${LOCK_FILE}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n'), lockFileText(computeLock()));
});

test('odcisk nie zależy od końców wierszy ani spacji na końcu wiersza, a zależy od treści', () => {
  assert.equal(fingerprint('a\nb\n'), fingerprint('a  \r\nb\r\n\r\n'));
  assert.notEqual(fingerprint('a\nb\n'), fingerprint('a\nc\n'));
  assert.notEqual(fingerprint('a\nb'), fingerprint('a b'));
});

test('sekcje planu: stan bieżący nie wchodzi do odcisku zasad; zasada, audyt i mechanizm — tak', () => {
  const base = prints(PLAN);
  assert.ok(Object.values(base).every((value) => typeof value === 'string'));
  // Zmiana etapu to zwykła praca — nie rusza żadnego odcisku.
  assert.deepEqual(prints(PLAN.replace('| Aktywny etap | 3 |', '| Aktywny etap | 4 |')), base);
  // Sekcje spoza systemu pracy też nie.
  assert.deepEqual(prints(PLAN.replace('to nie nagłówek', 'inny tekst')), base);

  const changed = (planText) => Object.keys(base).filter((name) => prints(planText)[name] !== base[name]);
  assert.deepEqual(changed(PLAN.replace('Zasada pierwsza.', 'Zasada pierwsza, poluzowana.')), [PLAN_SECTIONS.rules]);
  assert.deepEqual(changed(PLAN.replace('Opis projektu.', 'Inny opis.')), [PLAN_SECTIONS.rules]);
  assert.deepEqual(changed(PLAN.replace('Kryteria audytu.', 'Bez kryteriów.')), [PLAN_SECTIONS.audit]);
  assert.deepEqual(changed(PLAN.replace('Szczegóły.', 'Inne szczegóły.')), [PLAN_SECTIONS.mechanism]);
  // Brak znacznika albo nagłówka to też zmiana: sekcji nie da się wtedy wskazać.
  assert.equal(prints(PLAN.replace('<!-- BRIEFING:END -->', ''))[PLAN_SECTIONS.rules], null);
  assert.equal(prints(PLAN.replace('### 6.4 Audyt etapu', '### 6.4a Audyt'))[PLAN_SECTIONS.audit], null);
  assert.equal(prints(PLAN.replace('## 8. Mechanizm sesji', '## 9. Mechanizm'))[PLAN_SECTIONS.mechanism], null);
});

test('różnice: zmieniony, nowy i usunięty plik oraz zmieniona sekcja; brak pliku odcisków to też różnica', () => {
  const stored = { pliki: { 'a.md': '1111', 'b.md': '2222', 'c.md': '3333' }, plan: { zasady: 'aaaa', audyt: 'bbbb' } };
  assert.deepEqual(lockDifferences(stored, structuredClone(stored)), []);
  const current = { pliki: { 'a.md': '1111', 'b.md': '9999', 'd.md': '4444', 'e.md': 'brak' }, plan: { zasady: 'aaaa', audyt: 'cccc' } };
  assert.deepEqual(lockDifferences({ ...stored, pliki: { ...stored.pliki, 'e.md': '5555' } }, current), [
    'zmieniony plik: b.md',
    'nowy plik: d.md',
    'usunięty plik: e.md',
    'usunięty plik: c.md',
    'zmieniona sekcja planu: audyt',
  ]);
  assert.equal(lockDifferences(null, current).length, 1);
  assert.match(lockDifferences(null, current)[0], /system-lock\.json/);
  // Tekst pliku odcisków da się wczytać z powrotem bez strat.
  const { opis, ...roundTrip } = JSON.parse(lockFileText(current));
  assert.equal(typeof opis, 'string');
  assert.deepEqual(roundTrip, current);
});

test('ustawienia projektu: zmiana mechanizmu wymaga zgody (reguły ask), okno startuje na xhigh, a briefing jest podpięty', () => {
  const settings = JSON.parse(readFileSync(SETTINGS, 'utf8'));
  // Reguły `ask` wymuszają okno zgody także w trybie automatycznym; Edit obejmuje każde narzędzie zapisu plików.
  for (const rule of ['Edit(/.claude/**)', 'Edit(/.github/**)', 'Edit(/CLAUDE.md)']) {
    assert.ok(settings.permissions?.ask?.includes(rule), `brak reguły ask: ${rule}`);
  }
  assert.equal(settings.permissions?.allow?.some((rule) => /^(Edit|Write)\b/.test(rule)) ?? false, false, 'reguła allow nie może z góry zatwierdzać zapisu plików');
  assert.notEqual(settings.permissions?.defaultMode, 'bypassPermissions');
  // D-19: moc nie niższa niż xhigh — ustawienie projektu daje ją każdemu nowemu oknu.
  assert.equal(settings.effortLevel, 'xhigh');
  const commands = (settings.hooks?.SessionStart ?? []).flatMap((group) => group.hooks ?? []);
  assert.ok(
    commands.some((hook) => hook.type === 'command' && [hook.command, ...(hook.args ?? [])].join(' ').includes('session-briefing.mjs')),
    'hook SessionStart nie uruchamia skryptu briefingu',
  );
});

test('zdanie o zmianach od commita: bez zmian, lista zmian albo brak odniesienia — jedno zdanie, informacja bez werdyktu', () => {
  const stored = { pliki: { 'a.md': '1111', 'b.md': '2222' }, plan: { zasady: 'aaaa' } };
  assert.equal(changesSince('od ostatniego commita', stored, structuredClone(stored)), 'System pracy od ostatniego commita: bez zmian.');
  const changed = changesSince('od commita abc1234', stored, { pliki: { 'a.md': '1111', 'b.md': '9999', 'c.yml': '3333' }, plan: { zasady: 'bbbb' } });
  assert.equal(
    changed,
    'System pracy od commita abc1234: ZMIENIONY — zmieniony plik: b.md; nowy plik: c.yml; zmieniona sekcja planu: zasady. Każda z tych zmian wymaga zgody użytkownika (zasada 13).',
  );
  assert.equal(changed.includes('\n'), false, 'zdanie trafia do tabeli wyników i do podsumowania na GitHubie — ma być jednym wierszem');
  assert.match(changesSince('od commita 0000000', null, stored), /^System pracy od commita 0000000: nie mogę porównać/);
  assert.equal(sinceLabel('HEAD'), 'od ostatniego commita');
  assert.equal(sinceLabel('0dc660d1f0a3b6d2c4e5f60718293a4b5c6d7e8f'), 'od commita 0dc660d');
  assert.equal(sinceLabel(''), 'od commita (nie podano)');
  // Nazwa commita trafia do `git` jako argument: opcja, pusty napis i znaki spoza nazw nie dochodzą do gita.
  for (const ref of ['--version', '', 'HEAD; echo', 'nie-ma-takiego-commita-1234567']) assert.equal(lockAt(ref), null, `lockAt(${JSON.stringify(ref)})`);
  // W repozytorium ostatni commit ma plik odcisków; poza repozytorium (sama kopia plików) porównania nie ma.
  const head = lockAt('HEAD');
  assert.ok(head === null || (typeof head.pliki === 'object' && typeof head.plan === 'object'));
});

test('testy na GitHubie: przepływ uruchamia sprawdzenia bez przeglądarki, tylko czyta repozytorium i ma akcje przypięte do commita', () => {
  assert.ok(GUARD_FILES.includes(WORKFLOW), 'przepływ testów nie jest pod odciskami');
  const workflow = readFileSync(new URL(`../../${WORKFLOW}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  assert.match(workflow, /^ +run: node tools\/check-all\.mjs --tylko wersje,jednostkowe,plan$/m);
  assert.match(workflow, /node tools\/system-lock\.mjs --od /);
  // Najmniejsze uprawnienia: przepływ niczego nie zapisuje w repozytorium, nie ma sekretów i nie startuje na cudzym kodzie.
  assert.match(workflow, /^permissions:\n {2}contents: read$/m);
  assert.equal(/pull_request_target|secrets\./.test(workflow), false);
  // Akcja przypięta do pełnego skrótu commita: zmiana w cudzej akcji nie wejdzie po cichu razem z przesuniętą etykietą.
  const actions = [...workflow.matchAll(/^ *(?:- )?uses: *(\S+)/gm)].map((match) => match[1]);
  assert.ok(actions.length >= 2, 'nie znaleziono akcji w przepływie');
  for (const action of actions) assert.match(action, /^actions\/[a-z-]+@[0-9a-f]{40}$/, `akcja bez przypiętego commita: ${action}`);
});
