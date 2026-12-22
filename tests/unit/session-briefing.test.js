// Testy skryptu briefingu (.claude/hooks/session-briefing.mjs) na planach próbnych. Skrypt jest strażnikiem
// planu i startem każdego okna rozmowy, a sam nie miał testów: poluzowanie którejś kontroli albo błąd w trybie
// hooka wyszłyby dopiero przy pracy. Każda próba dostaje własną kopię skryptu w folderze roboczym .cache/
// (skrypt liczy ścieżki od swojego położenia), więc prawdziwego planu testy nie dotykają.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const PROJECT = fileURLToPath(new URL('../..', import.meta.url));
const HOOK = join(PROJECT, '.claude', 'hooks', 'session-briefing.mjs');
const PLAN_NAME = 'plan_pracy_live_creature.md';
const HOOK_SOURCE = readFileSync(HOOK, 'utf8');
// Limity czytamy ze skryptu, a ich wartości przypinamy niżej: zmiana limitu to zmiana mechanizmu (zgoda użytkownika).
const constant = (name) => Number(new RegExp(`const ${name} = (\\d+)`).exec(HOOK_SOURCE)?.[1]);
const HARD_LIMIT = constant('HARD_LIMIT');
const PLAN_LINE_LIMIT = constant('PLAN_LINE_LIMIT');
const SUMMARY_LIMIT = constant('SUMMARY_LIMIT');

const STAGES = Object.freeze([
  Object.freeze({ number: 0, title: 'Pierwszy', model: 'opus · xhigh', status: 'DONE', summary: 'Zrobione, testy PASS.', tasks: ['[x] E0-01 Początek'] }),
  Object.freeze({ number: 1, title: 'Drugi', model: 'opus · xhigh', status: 'TODO', summary: '', tasks: ['[ ] E1-01 Pierwsze zadanie', '[ ] E1-02 Drugie zadanie'] }),
  Object.freeze({ number: 2, title: 'Trzeci', model: 'fable · max', status: 'TODO', summary: '', tasks: ['[ ] E2-01 Zadanie'] }),
]);

/** Plan próbny w układzie, którego wymaga skrypt (§8.4 planu): znaczniki, stan, etapy, tabela statusów. */
function makePlan({ active = 1, stages = STAGES, rules = '1. Zasada.', markers = true, extraLines = 0 } = {}) {
  const stageSection = (stage) => [
    `### Etap ${stage.number} — ${stage.title}`,
    '',
    '**Cel:** cel etapu.',
    '',
    `**Model i moc:** ${stage.model} — powód.`,
    '',
    '**Zadania**',
    '',
    ...stage.tasks.map((task) => `- ${task.slice(0, 3)} **${task.slice(4)}** — opis.`),
    ...(stage.body ? ['', stage.body] : []),
    '',
  ];
  return [
    '# Plan próbny',
    '',
    '## 0. Briefing sesji',
    '',
    ...(markers ? ['<!-- BRIEFING:START — treść do znacznika END trafia do każdego okna -->', ''] : []),
    '**Projekt** próbny.',
    '',
    '### 0.1 Stan bieżący',
    '',
    '| Pole | Wartość |',
    '|---|---|',
    `| Aktywny etap | ${active} |`,
    '',
    '### 0.2 Zasady',
    '',
    rules,
    '',
    ...(markers ? ['<!-- BRIEFING:END -->', ''] : []),
    '## 5. Etapy i zadania',
    '',
    ...stages.flatMap(stageSection),
    '## 7. Stan projektu',
    '',
    '### 7.1 Status etapów',
    '',
    '| Etap | Status | Podsumowanie |',
    '|---|---|---|',
    ...stages.map((stage) => `| ${stage.number}. ${stage.title} | ${stage.status} | ${stage.summary} |`),
    ...Array.from({ length: extraLines }, () => ''),
    '',
  ].join('\n');
}

const withStage = (number, changes) => STAGES.map((stage) => (stage.number === number ? { ...stage, ...changes } : stage));

/** Folder próbnego projektu z kopią skryptu i podanym planem (null — bez planu); sprzątany po teście. */
function project(t, planText) {
  mkdirSync(join(PROJECT, '.cache'), { recursive: true });
  const dir = mkdtempSync(join(PROJECT, '.cache', 'test-briefing-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  mkdirSync(join(dir, '.claude', 'hooks'), { recursive: true });
  copyFileSync(HOOK, join(dir, '.claude', 'hooks', 'session-briefing.mjs'));
  if (planText !== null) writeFileSync(join(dir, PLAN_NAME), planText);
  return dir;
}

function run(dir, args = [], input = '') {
  const result = spawnSync(process.execPath, [join(dir, '.claude', 'hooks', 'session-briefing.mjs'), ...args], { encoding: 'utf8', input });
  return { status: result.status, out: result.stdout, err: result.stderr };
}

const check = (t, planText) => run(project(t, planText), ['--sprawdz']);
const errors = (out) => out.split('\n').filter((line) => line.startsWith('BŁĄD:'));
const warnings = (out) => out.split('\n').filter((line) => line.startsWith('OSTRZEŻENIE:'));

test('przypięte limity mechanizmu: kontekst hooka 10 000 znaków, podsumowanie etapu 400, plan 1200 wierszy', () => {
  assert.deepEqual({ HARD_LIMIT, SUMMARY_LIMIT, PLAN_LINE_LIMIT }, { HARD_LIMIT: 10000, SUMMARY_LIMIT: 400, PLAN_LINE_LIMIT: 1200 });
});

test('poprawny plan przechodzi kontrolę bez błędów i ostrzeżeń', (t) => {
  const { status, out } = check(t, makePlan());
  assert.equal(status, 0, out);
  assert.deepEqual([errors(out), warnings(out)], [[], []]);
  assert.match(out, /WYNIK: plan spójny i zwięzły/);
  assert.match(out, /Aktywny etap: 1 · pierwsze niezrobione zadanie: E1-01 Pierwsze zadanie/);
});

test('D-19: etap aktywny i następne muszą mieć opus albo fable i moc xhigh albo max; zakończony zachowuje dawne zalecenie', (t) => {
  for (const model of ['opus · high', 'opus · medium', 'sonnet · xhigh', 'haiku · max']) {
    for (const number of [1, 2]) {
      const { status, out } = check(t, makePlan({ stages: withStage(number, { model }) }));
      assert.equal(status, 1, `${model} w etapie ${number} przeszło kontrolę`);
      assert.equal(errors(out).length, 1, out);
      assert.match(errors(out)[0], new RegExp(`Etap ${number}: .* poza decyzją D-19`));
    }
  }
  assert.match(errors(check(t, makePlan({ stages: withStage(1, { model: 'opus · high' }) })).out)[0], /dozwolone: xhigh, max/);
  for (const model of ['opus · xhigh', 'opus · max', 'fable · xhigh', 'fable · max']) {
    assert.equal(check(t, makePlan({ stages: withStage(1, { model }) })).status, 0, `${model} odrzucone`);
  }
  // Etap zakończony już nie wystartuje: jego wiersz to zapis tego, co zalecano wtedy.
  assert.equal(check(t, makePlan({ stages: withStage(0, { model: 'opus · high' }) })).status, 0);
  // Brak wiersza „Model i moc” to błąd w każdym etapie.
  const missing = check(t, makePlan({ stages: withStage(2, { model: '' }) }).replace('**Model i moc:**  — powód.', 'Bez wiersza sterującego.'));
  assert.match(errors(missing.out)[0] ?? '', /Etap 2: brak wiersza/);
});

test('spójność planu: znaczniki briefingu, aktywny etap, powtórzone zadania, statusy i podsumowania', (t) => {
  const cases = [
    [makePlan({ markers: false }), /Brak znaczników BRIEFING:START/],
    [makePlan({ active: 7 }), /Aktywny etap 7 nie ma sekcji/],
    [makePlan().replace('| Aktywny etap | 1 |', '| Aktywny etap | wkrótce |'), /brak liczby w wierszu „Aktywny etap”/],
    [makePlan({ stages: withStage(2, { tasks: ['[ ] E1-02 Zdublowane'] }) }), /Powtórzone identyfikatory zadań: E1-02/],
    [makePlan({ stages: withStage(1, { status: 'W TOKU' }) }), /Etap 1: nieznany status „W TOKU”/],
    [makePlan({ stages: withStage(1, { status: 'DONE', summary: 'Gotowe.' }) }), /Etap 1 ma status DONE, a nadal jest aktywny/],
    [makePlan({ stages: withStage(0, { summary: 'x'.repeat(SUMMARY_LIMIT + 1) }) }), /Etap 0: podsumowanie ma 401 znaków, limit to 400/],
    [makePlan().replace('| 2. Trzeci | TODO |  |\n', ''), /Etap 2: brak wiersza w tabeli „Status etapów”/],
    [makePlan({ rules: '1. Audyt robi agent `nie-ma-takiego`.' }), /agenta „nie-ma-takiego”, a nie ma pliku/],
  ];
  for (const [planText, expected] of cases) {
    const { status, out } = check(t, planText);
    assert.equal(status, 1, `kontrola przeszła, a miała zgłosić: ${expected}`);
    assert.ok(errors(out).some((line) => expected.test(line)), `brak błędu ${expected} w:\n${out}`);
  }
  // Podsumowanie dokładnie na limicie jest jeszcze poprawne.
  assert.equal(check(t, makePlan({ stages: withStage(0, { summary: 'x'.repeat(SUMMARY_LIMIT) }) })).status, 0);
  // Etap przed aktywnym, który nie jest DONE, to ostrzeżenie — plan da się dalej czytać.
  const skipped = check(t, makePlan({ active: 2 }));
  assert.equal(skipped.status, 0, skipped.out);
  assert.ok(warnings(skipped.out).some((line) => /Etap 1 poprzedza aktywny, a ma status TODO/.test(line)));
});

test('rozmiar briefingu pilnowany dla etapu aktywnego i następnych; zakończony etap niczego nie blokuje', (t) => {
  const huge = 'Długi opis. '.repeat(900);
  for (const number of [1, 2]) {
    const { status, out } = check(t, makePlan({ stages: withStage(number, { body: huge }) }));
    assert.equal(status, 1);
    assert.match(errors(out)[0], new RegExp(`Briefing dla etapu ${number} nie mieści się`));
  }
  const done = check(t, makePlan({ stages: withStage(0, { body: huge }) }));
  assert.equal(done.status, 0, done.out);
  assert.match(done.out, /etap 0: .* zakończony, rozmiaru nie pilnuję/);
  // Mało zapasu to ostrzeżenie, zanim zrobi się błąd: briefing mieści się w budżecie, ale już bez miejsca na
  // najkrótsze ostrzeżenie o plikach nowszych niż plan.
  const tight = check(t, makePlan({ stages: withStage(1, { body: 'x'.repeat(8700) }) }));
  assert.equal(tight.status, 0, tight.out);
  assert.ok(warnings(tight.out).some((line) => /Etap 1: briefing ma \d+ znaków i mało zapasu/.test(line)), tight.out);
});

test('plan dłuższy niż próg wierszy to ostrzeżenie, nie błąd', (t) => {
  const base = makePlan().split('\n').length;
  const atLimit = check(t, makePlan({ extraLines: PLAN_LINE_LIMIT - base }));
  assert.deepEqual([atLimit.status, warnings(atLimit.out)], [0, []], atLimit.out);
  const over = check(t, makePlan({ extraLines: PLAN_LINE_LIMIT - base + 1 }));
  assert.equal(over.status, 0);
  assert.match(warnings(over.out)[0], new RegExp(`Plan ma ${PLAN_LINE_LIMIT + 1} wierszy \\(próg ${PLAN_LINE_LIMIT}\\)`));
});

test('tryb hooka: poprawny JSON w samym ASCII, briefing aktywnego etapu z mapą i podpowiedzią o modelu', (t) => {
  const dir = project(t, makePlan());
  const same = run(dir, [], JSON.stringify({ model: 'claude-opus-5-5' }));
  assert.equal(same.status, 0, same.err);
  assert.match(same.out, /^[\x20-\x7e]*$/, 'wyjście hooka ma być czystym ASCII — konsola Windows nie zepsuje wtedy polskich liter');
  const payload = JSON.parse(same.out);
  assert.equal(payload.hookSpecificOutput.hookEventName, 'SessionStart');
  const context = payload.hookSpecificOutput.additionalContext;
  assert.ok(context.length <= HARD_LIMIT);
  for (const part of ['# LIVE CREATURE — BRIEFING SESJI', '**Projekt** próbny.', '1. Zasada.', '### Etap 1 — Drugi', '**E1-02 Drugie zadanie**', '## Mapa planu', 'Poprzedni etap (0): DONE — Zrobione, testy PASS.']) {
    assert.ok(context.includes(part), `w briefingu brakuje: ${part}`);
  }
  assert.equal(context.includes('### Etap 2 — Trzeci'), false, 'briefing niesie tylko aktywny etap');
  assert.match(context, /Model tej rozmowy \(claude-opus-5-5\) jest zgodny/);
  assert.match(payload.systemMessage, /etap 1 — Drugi · zadania 0\/2 · zalecane: opus · xhigh/);

  const other = JSON.parse(run(dir, [], JSON.stringify({ model: { id: 'claude-fable-5-2' } })).out);
  assert.match(other.hookSpecificOutput.additionalContext, /Model tej rozmowy to claude-fable-5-2 — inny niż zalecany/);
  assert.match(other.systemMessage, /przełącz model/);
  // Bez danych wejściowych (albo z nie-JSON-em) hook i tak oddaje briefing — każe sprawdzić model ręcznie.
  for (const input of ['', 'to nie jest JSON']) {
    const blind = JSON.parse(run(dir, [], input).out);
    assert.match(blind.hookSpecificOutput.additionalContext, /Hook nie zna modelu tej rozmowy/);
  }
});

test('tryb hooka nie blokuje rozmowy: brak planu albo zepsuty plan kończy się kodem 0 i jasnym komunikatem', (t) => {
  const missing = run(project(t, null), [], '{}');
  assert.equal(missing.status, 0);
  const payload = JSON.parse(missing.out);
  assert.match(payload.systemMessage, /nie udało się zbudować briefingu/);
  assert.match(payload.hookSpecificOutput.additionalContext, /użytkownikowi powiedz, że hook wymaga naprawy/);
  // Plan bez znaczników: briefing powstaje, a uwaga trafia do komunikatu dla użytkownika.
  const broken = JSON.parse(run(project(t, makePlan({ markers: false })), [], '{}').out);
  assert.match(broken.systemMessage, /Uwagi: brak znaczników BRIEFING:START/);
  // W wierszu poleceń ten sam błąd ma kod 1, żeby nie zginął w skryptach.
  assert.equal(run(project(t, null), ['--sprawdz']).status, 1);
});

test('podgląd: wskazany etap zamiast aktywnego, a za długa sekcja etapu skraca się do listy zadań', (t) => {
  const dir = project(t, makePlan({ stages: withStage(2, { body: 'Długi opis. '.repeat(900) }) }));
  const first = run(dir, ['--podglad', '--etap', '0']);
  assert.equal(first.status, 0, first.err);
  assert.match(first.out, /### Etap 0 — Pierwszy/);
  const long = run(dir, ['--podglad', '--etap', '2']);
  assert.match(long.out, /tylko lista zadań; przed pracą przeczytaj pełną sekcję/);
  assert.match(long.out, /\*\*E2-01 Zadanie\*\*/);
  assert.equal(long.out.includes('Długi opis.'), false);
  assert.match(long.out, /sekcja etapu skrócona do listy zadań/);
});

test('pliki nowsze niż plan: przy małym zapasie skraca się ostrzeżenie, a sekcja etapu zostaje pełna', (t) => {
  const BUDGET = constant('BUDGET');
  const DRIFT_RESERVE = constant('DRIFT_RESERVE');
  const FILES = 8;
  /** Projekt, w którym plan jest o dziesięć minut starszy niż osiem innych plików. */
  const drifted = (planText) => {
    const dir = project(t, planText);
    for (let i = 0; i < FILES; i += 1) writeFileSync(join(dir, `nowszy-plik-${i}.txt`), 'zmiana po planie');
    const past = new Date(Date.now() - 600_000);
    utimesSync(join(dir, PLAN_NAME), past, past);
    return JSON.parse(run(dir, [], '').out);
  };
  const noteOf = (context) => context.split('\n').find((line) => line.startsWith('> UWAGA: pliki zmienione po ostatniej aktualizacji planu'));

  // Najciaśniejszy plan, którego kontrola jeszcze nie ostrzega: briefing bez ostrzeżenia ma dokładnie budżet minus zapas.
  const body = (length) => makePlan({ stages: withStage(1, { body: 'x'.repeat(length) }) });
  const measured = Number(/etap 1: +(\d+) znaków/.exec(check(t, body(1000)).out)[1]);
  const tight = body(1000 + BUDGET - DRIFT_RESERVE - measured);
  assert.deepEqual(warnings(check(t, tight).out), [], 'kontrola nie ostrzega, więc zapas ma wystarczyć');

  const short = drifted(tight);
  const context = short.hookSpecificOutput.additionalContext;
  assert.ok(context.includes('x'.repeat(200)) && !context.includes('tylko lista zadań'), 'sekcja etapu została pełna');
  assert.ok(context.length <= BUDGET, `briefing ma ${context.length} znaków`);
  assert.match(noteOf(context), new RegExp(`planu: ${FILES} \\(lista: git status\\) — opisany niżej stan może być nieaktualny`));
  assert.equal(noteOf(context).includes('nowszy-plik'), false, 'przy braku miejsca zostaje sama liczba plików');
  // Zapas ma pomieścić najkrótsze ostrzeżenie także przy czterocyfrowej liczbie plików (limit skanu) i odstęp akapitu.
  assert.ok(noteOf(context).length + 3 + 2 <= DRIFT_RESERVE, `najkrótsze ostrzeżenie ma ${noteOf(context).length} znaków, zapas ${DRIFT_RESERVE}`);
  assert.match(short.systemMessage, new RegExp(`pliki nowsze niż plan: ${FILES}`));
  assert.equal(short.systemMessage.includes('skrócona'), false);

  // Gdy miejsca jest dość, ostrzeżenie wymienia pliki: sześć nazw i liczbę pozostałych.
  const roomy = noteOf(drifted(makePlan()).hookSpecificOutput.additionalContext);
  assert.match(roomy, /zweryfikuj go przed pracą: nowszy-plik-0\.txt, .*nowszy-plik-5\.txt \(\+2 innych\)\.$/);
});
