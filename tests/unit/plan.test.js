// Testy prawdziwego planu (plan_pracy_live_creature.md): jedynego źródła prawdy o projekcie i treści briefingu
// każdego okna rozmowy. Kontrola `--sprawdz` była dotąd osobnym poleceniem na koniec etapu — tu wchodzi do
// `node --test`, więc zepsuty plan widać po każdej zmianie. Dochodzą sprawdzenia, które rosną w znaczenie razem
// z planem: odwołania do zadań, decyzji, kontraktów, ryzyk i sekcji, numeracja etapów i zadań, układ sekcji etapu,
// umowa trybu hooka oraz zapas skryptu briefingu przy rosnącym repozytorium.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const PROJECT = fileURLToPath(new URL('../..', import.meta.url));
const HOOK = join(PROJECT, '.claude', 'hooks', 'session-briefing.mjs');
const HOOK_SOURCE = readFileSync(HOOK, 'utf8');
const PLAN_TEXT = readFileSync(join(PROJECT, 'plan_pracy_live_creature.md'), 'utf8');
const LINES = PLAN_TEXT.split(/\r?\n/);

// Zadania wspomniane w planie, których już w nim nie ma — z powodem. Nowy wpis tutaj to świadoma decyzja.
const RETIRED_TASKS = new Map([['E8-04', 'muzyka i taniec: zadanie odłożone do §7.4 decyzją użytkownika 2026-12-12']]);
// Najdłuższy czas startu skryptu briefingu, zanim uznamy, że repozytorium go przerosło (hook ma limit 15 s).
const HOOK_BUDGET_MS = 3000;
// Część limitu plików skanu hooka, po której trzeba go przejrzeć (podnieść limit albo wyłączyć folder ze skanu).
const SCAN_HEADROOM = 0.8;

const hook = (args = [], input = '') => {
  const started = performance.now();
  const result = spawnSync(process.execPath, [HOOK, ...args], { encoding: 'utf8', input });
  return { status: result.status, out: result.stdout, err: result.stderr, ms: performance.now() - started };
};

// Nagłówki poza blokami kodu — jak w skrypcie briefingu (drzewo katalogów zawiera znaki '#').
const headings = [];
{
  let inFence = false;
  LINES.forEach((line, index) => {
    if (/^\s*```/.test(line)) inFence = !inFence;
    else if (!inFence) {
      const match = /^(#{2,3})\s+(.+?)\s*$/.exec(line);
      if (match) headings.push({ level: match[1].length, title: match[2], index });
    }
  });
}
const stages = headings
  .map((heading, position) => ({ heading, position, match: heading.level === 3 ? /^Etap\s+(\d+)\s+—\s+(.+)$/.exec(heading.title) : null }))
  .filter((entry) => entry.match)
  .map(({ heading, position, match }) => {
    const next = headings.slice(position + 1).find((other) => other.level <= 3);
    return { number: Number(match[1]), title: match[2], start: heading.index, end: next ? next.index : LINES.length };
  });
const tasks = [];
LINES.forEach((line, index) => {
  const match = /^\s*-\s+\[([ xX])\]\s+\*\*E(\d+)-(\d+)\s/.exec(line);
  if (match) tasks.push({ id: `E${match[2]}-${match[3]}`, stage: Number(match[2]), number: Number(match[3]), done: match[1] !== ' ', index });
});
const statusRows = new Map();
for (const line of LINES) {
  const match = /^\|\s*(\d+)\.\s*([^|]*?)\s*\|\s*([^|]*?)\s*\|/.exec(line);
  if (match) statusRows.set(Number(match[1]), { title: match[2], status: match[3] });
}
const activeStage = Number(/^\|\s*Aktywny etap\s*\|\s*(\d+)\s*\|/m.exec(PLAN_TEXT)?.[1]);

test('plan przechodzi kontrolę --sprawdz (spójność, zwięzłość, limit briefingu)', () => {
  const { status, out, err } = hook(['--sprawdz']);
  assert.equal(status, 0, `${out}\n${err}`);
  assert.match(out, /WYNIK: plan spójny i zwięzły/);
});

test('etapy idą po kolei od 0, każdy ma wiersz statusu o tej samej nazwie, a aktywny istnieje', () => {
  assert.deepEqual(stages.map((stage) => stage.number), stages.map((_, index) => index), 'numery etapów mają luki albo powtórzenia');
  assert.deepEqual([...statusRows.keys()], stages.map((stage) => stage.number), 'tabela statusów nie odpowiada sekcjom etapów');
  for (const stage of stages) assert.equal(statusRows.get(stage.number).title, stage.title, `etap ${stage.number}: inna nazwa w tabeli statusów`);
  assert.ok(stages.some((stage) => stage.number === activeStage), `aktywny etap ${activeStage} nie ma sekcji`);
  // Przed aktywnym wszystko zamknięte, od aktywnego nic nie jest DONE — inaczej briefing prowadziłby w złe miejsce.
  for (const stage of stages) {
    const { status } = statusRows.get(stage.number);
    if (stage.number < activeStage) assert.equal(status, 'DONE', `etap ${stage.number} poprzedza aktywny, a ma status ${status}`);
    else assert.notEqual(status, 'DONE', `etap ${stage.number} ma status DONE, a aktywny jest ${activeStage}`);
  }
});

test('zadania stoją w sekcji swojego etapu, mają niepowtarzalne numery, a zamknięte etapy — wszystko odhaczone', () => {
  for (const task of tasks) {
    const home = stages.find((stage) => task.index > stage.start && task.index < stage.end);
    assert.equal(home?.number, task.stage, `${task.id} stoi w sekcji etapu ${home?.number ?? 'żadnego'}`);
  }
  for (const stage of stages) {
    const own = tasks.filter((task) => task.stage === stage.number);
    assert.ok(own.length > 0, `etap ${stage.number} nie ma zadań`);
    // Kolejność w sekcji to kolejność pracy, nie numerów (zadanie dopisane później bywa wcześniej na liście).
    const numbers = own.map((task) => task.number);
    assert.equal(new Set(numbers).size, numbers.length, `etap ${stage.number}: powtórzony numer zadania`);
    if (statusRows.get(stage.number).status === 'DONE') {
      assert.deepEqual(own.filter((task) => !task.done).map((task) => task.id), [], `etap ${stage.number} jest DONE z nieodhaczonymi zadaniami`);
    }
  }
});

test('etapy do zrobienia mają pełny układ sekcji: cel, model i moc, wskazania „Czytaj”, zadania, warunek końca', () => {
  for (const stage of stages.filter((entry) => entry.number >= activeStage)) {
    const section = LINES.slice(stage.start, stage.end);
    for (const marker of ['**Cel:**', '**Model i moc:**', '**Czytaj:**', '**Zadania**', '**Gotowe, gdy:**']) {
      assert.ok(section.some((line) => line.startsWith(marker)), `etap ${stage.number}: brak wiersza ${marker}`);
    }
  }
});

test('odwołania w planie prowadzą do istniejących zadań, decyzji, kontraktów, ryzyk i sekcji', () => {
  const known = {
    zadanie: new Set(tasks.map((task) => task.id)),
    decyzja: new Set([...PLAN_TEXT.matchAll(/^\|\s*(D-\d+)\s*\|/gm)].map((match) => match[1])),
    kontrakt: new Set([...PLAN_TEXT.matchAll(/^\|\s*(K-\d+)\s*\|/gm)].map((match) => match[1])),
    ryzyko: new Set([...PLAN_TEXT.matchAll(/^\|\s*(R-\d+)\s*\|/gm)].map((match) => match[1])),
    sekcja: new Set(headings.map((heading) => /^(\d+(?:\.\d+)?)[.\s]/.exec(heading.title)?.[1]).filter(Boolean)),
  };
  const patterns = { zadanie: /\b(E\d+-\d+)\b/g, decyzja: /\b(D-\d+)\b/g, kontrakt: /\b(K-\d+)\b/g, ryzyko: /\b(R-\d+)\b/g, sekcja: /§(\d+(?:\.\d+)?)/g };
  const dangling = [];
  for (const [kind, pattern] of Object.entries(patterns)) {
    for (const id of new Set([...PLAN_TEXT.matchAll(pattern)].map((match) => match[1]))) {
      if (!known[kind].has(id) && !(kind === 'zadanie' && RETIRED_TASKS.has(id))) dangling.push(`${kind} ${kind === 'sekcja' ? '§' : ''}${id}`);
    }
  }
  assert.deepEqual(dangling, [], 'plan odwołuje się do czegoś, czego w nim nie ma');
  // Lista wyjątków nie może rosnąć po cichu ani trzymać wpisów, które już nie są potrzebne.
  for (const id of RETIRED_TASKS.keys()) {
    assert.equal(known.zadanie.has(id), false, `${id} znowu istnieje — usuń je z RETIRED_TASKS`);
    assert.ok(PLAN_TEXT.includes(id), `${id} nie występuje już w planie — usuń je z RETIRED_TASKS`);
  }
});

test('tryb hooka na prawdziwym planie: JSON z briefingiem aktywnego etapu w limicie, bez skracania', () => {
  const { status, out, err, ms } = hook([], JSON.stringify({ model: 'claude-opus-5-5' }));
  assert.equal(status, 0, err);
  const payload = JSON.parse(out);
  const context = payload.hookSpecificOutput.additionalContext;
  const active = stages.find((stage) => stage.number === activeStage);
  assert.equal(payload.hookSpecificOutput.hookEventName, 'SessionStart');
  assert.ok(context.includes(`### Etap ${active.number} — ${active.title}`), 'briefing nie niesie sekcji aktywnego etapu');
  assert.ok(context.includes('## Mapa planu') && context.includes('### 0.2 Zasady'));
  assert.ok(context.length <= Number(/const HARD_LIMIT = (\d+)/.exec(HOOK_SOURCE)[1]), `briefing ma ${context.length} znaków`);
  for (const sign of ['tylko lista zadań', 'nie zmieściła się w briefingu', 'UCIĘTO']) assert.equal(context.includes(sign), false, `briefing skrócony: ${sign}`);
  assert.ok(ms < HOOK_BUDGET_MS, `skrypt briefingu startował ${Math.round(ms)} ms — repozytorium go przerasta (budżet ${HOOK_BUDGET_MS} ms)`);
});

test('skan plików nowszych niż plan ma zapas: repozytorium nie zbliża się do limitu skryptu briefingu', () => {
  const limit = Number(/const MAX_VISITED_FILES = (\d+)/.exec(HOOK_SOURCE)?.[1]);
  const skipped = new Set([.../const SKIPPED_DIRS = new Set\(\[([^\]]*)\]\)/.exec(HOOK_SOURCE)[1].matchAll(/'([^']+)'/g)].map((match) => match[1]));
  assert.ok(limit > 0 && skipped.has('.git') && skipped.has('.cache'), 'nie rozpoznano limitu albo listy pomijanych folderów w skrypcie');
  let files = 0;
  const walk = (directory) => {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      if (entry.isSymbolicLink() || skipped.has(entry.name)) continue;
      if (entry.isDirectory()) walk(join(directory, entry.name));
      else if (entry.isFile()) files += 1;
    }
  };
  walk(PROJECT);
  assert.ok(files < SCAN_HEADROOM * limit, `skan widzi ${files} plików przy limicie ${limit} — podnieś limit albo wyłącz folder ze skanu`);
});
