// Odciski systemu pracy (§8.3 planu): plików mechanizmu sesji i sekcji planu z zasadami. Zatwierdzone odciski
// leżą w .claude/system-lock.json, a test tests/unit/system-lock.test.js oblewa, gdy system pracy różni się od nich.
// Po co: asystent nie zmienia zasad ani mechanizmu z własnej inicjatywy (zasada 13 w sekcji 0). Zmianę zrobioną
// jakimkolwiek narzędziem — także skryptem — widać wtedy od razu w `node --test`, a przyjęcie jej to osobny,
// świadomy krok: nowe odciski w pliku, którego edycja wymaga zgody użytkownika (reguła `ask` w .claude/settings.json).
// Tylko wbudowane moduły Node — projekt nie ma zależności (D-07, D-09).
// Uruchomienie (z folderu projektu):
//   node tools/system-lock.mjs           co różni się od zatwierdzonych odcisków (kod 1 przy różnicy)
//   node tools/system-lock.mjs --pokaz   treść .claude/system-lock.json dla obecnego stanu
//   node tools/system-lock.mjs --od REF  jedno zdanie: co zmieniło się w systemie pracy od commita REF (bez REF — od
//                                        ostatniego commita); informacja dla użytkownika, kod zawsze 0; pyta `git`
// Narzędzie niczego nie zapisuje: plik odcisków zmienia się narzędziem edycji, żeby użytkownik zobaczył prośbę o zgodę.

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const PROJECT_ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));

export const LOCK_FILE = '.claude/system-lock.json';
export const PLAN_FILE = 'plan_pracy_live_creature.md';

// Folder mechanizmu sesji: wszystko, co w nim jest — nowy hook albo agent też zmienia system pracy. Poza plikiem
// odcisków, lokalnymi ustawieniami osoby (poza repozytorium) i folderami roboczymi Claude Code.
const SYSTEM_DIR = '.claude';
const SYSTEM_DIR_SKIPPED = new Set(['system-lock.json', 'settings.local.json', 'worktrees']);

// Pliki poza folderem mechanizmu: awaryjny wskaźnik do planu oraz strażnicy — to narzędzie i testy, które pilnują
// planu, mechanizmu i struktury repozytorium — oraz przepływ testów na GitHubie, jedyne sprawdzenie poza komputerem
// użytkownika (§3.5). Poluzowanie strażnika to też zmiana systemu pracy.
export const GUARD_FILES = Object.freeze([
  'CLAUDE.md',
  '.github/workflows/tests.yml',
  'tools/system-lock.mjs',
  'tests/unit/system-lock.test.js',
  'tests/unit/session-briefing.test.js',
  'tests/unit/plan.test.js',
  'tests/unit/structure.test.js',
]);

// Sekcje planu z zasadami pracy. „Stan bieżący” (0.1) zmienia się co etap, więc do odcisku sekcji 0 nie wchodzi.
export const PLAN_SECTIONS = Object.freeze({
  rules: 'sekcja 0 bez stanu bieżącego',
  audit: '§6.4 Audyt etapu',
  mechanism: '§8 Mechanizm sesji',
});

const BRIEFING_START = '<!-- BRIEFING:START';
const BRIEFING_END = '<!-- BRIEFING:END';
const STATE_HEADING = /^### 0\.1\b/;
// Szesnaście znaków szesnastkowych skrótu: odcisk ma wykryć zmianę, nie chronić przed atakiem.
const FINGERPRINT_LENGTH = 16;
const MISSING = 'brak';

/** Odcisk tekstu niezależny od końców wierszy i spacji na ich końcach (inny edytor, inny system). */
export function fingerprint(text) {
  const normalized = text
    .split(/\r?\n/)
    .map((line) => line.trimEnd())
    .join('\n')
    .trim();
  return createHash('sha256').update(normalized, 'utf8').digest('hex').slice(0, FINGERPRINT_LENGTH);
}

/**
 * Sekcje planu objęte odciskami: tekst każdej albo null, gdy planu nie da się tak podzielić (brak znaczników
 * briefingu albo nagłówka) — brak sekcji też jest zmianą systemu pracy.
 * @param {string} planText
 * @returns {Record<string, string | null>} klucze jak w PLAN_SECTIONS
 */
export function planSections(planText) {
  const lines = planText.split(/\r?\n/);
  // Nagłówki liczą się poza blokami kodu, jak w skrypcie briefingu (drzewo katalogów zawiera znaki '#').
  const headings = [];
  let inFence = false;
  lines.forEach((line, index) => {
    if (/^\s*```/.test(line)) inFence = !inFence;
    else if (!inFence && /^#{2,3}\s/.test(line)) headings.push({ index, level: line.startsWith('### ') ? 3 : 2, line });
  });
  const sectionFrom = (pattern, level) => {
    const start = headings.find((heading) => heading.level === level && pattern.test(heading.line));
    if (!start) return null;
    const next = headings.find((heading) => heading.index > start.index && heading.level <= level);
    return lines.slice(start.index, next ? next.index : lines.length).join('\n');
  };

  const startIndex = lines.findIndex((line) => line.trim().startsWith(BRIEFING_START));
  const endIndex = lines.findIndex((line) => line.trim().startsWith(BRIEFING_END));
  let rules = null;
  if (startIndex !== -1 && endIndex > startIndex) {
    const core = lines.slice(startIndex + 1, endIndex);
    const stateStart = core.findIndex((line) => STATE_HEADING.test(line));
    if (stateStart === -1) {
      rules = core.join('\n');
    } else {
      const afterState = core.findIndex((line, index) => index > stateStart && /^#{2,3}\s/.test(line));
      rules = [...core.slice(0, stateStart), ...core.slice(afterState === -1 ? core.length : afterState)].join('\n');
    }
  }
  return {
    [PLAN_SECTIONS.rules]: rules,
    [PLAN_SECTIONS.audit]: sectionFrom(/^### 6\.4\b/, 3),
    [PLAN_SECTIONS.mechanism]: sectionFrom(/^## 8\.\s/, 2),
  };
}

function systemFiles(projectDir) {
  const found = [];
  const walk = (directory, prefix) => {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      if (SYSTEM_DIR_SKIPPED.has(entry.name) || entry.isSymbolicLink()) continue;
      const path = `${prefix}/${entry.name}`;
      if (entry.isDirectory()) walk(join(directory, entry.name), path);
      else if (entry.isFile()) found.push(path);
    }
  };
  if (existsSync(join(projectDir, SYSTEM_DIR))) walk(join(projectDir, SYSTEM_DIR), SYSTEM_DIR);
  return found;
}

/**
 * Odciski obecnego stanu systemu pracy.
 * @param {string} [projectDir] korzeń projektu
 * @returns {{ pliki: Record<string, string>, plan: Record<string, string> }} klucze posortowane; brakujący plik
 *   strażnika albo sekcja planu ma odcisk „brak”
 */
export function computeLock(projectDir = PROJECT_ROOT) {
  const pliki = {};
  for (const path of [...systemFiles(projectDir), ...GUARD_FILES].sort()) {
    const full = join(projectDir, path);
    pliki[path] = existsSync(full) ? fingerprint(readFileSync(full, 'utf8')) : MISSING;
  }
  const planPath = join(projectDir, PLAN_FILE);
  const sections = existsSync(planPath) ? planSections(readFileSync(planPath, 'utf8')) : {};
  const plan = {};
  for (const name of Object.values(PLAN_SECTIONS)) {
    const text = sections[name];
    plan[name] = typeof text === 'string' ? fingerprint(text) : MISSING;
  }
  return { pliki, plan };
}

/**
 * Różnice między zatwierdzonymi odciskami a obecnym stanem — zdania dla człowieka, pusta lista przy zgodności.
 * @param {{ pliki?: Record<string, string>, plan?: Record<string, string> } | null} stored
 * @param {{ pliki: Record<string, string>, plan: Record<string, string> }} current
 * @returns {string[]}
 */
export function lockDifferences(stored, current) {
  if (!stored || typeof stored !== 'object') return [`brak pliku ${LOCK_FILE} albo nie jest to poprawny JSON`];
  const differences = [];
  const compare = (was = {}, now, changed, added, removed) => {
    for (const [name, value] of Object.entries(now)) {
      if (!(name in was)) differences.push(`${added}: ${name}`);
      else if (was[name] !== value) differences.push(`${value === MISSING ? removed : changed}: ${name}`);
    }
    for (const name of Object.keys(was)) if (!(name in now)) differences.push(`${removed}: ${name}`);
  };
  compare(stored.pliki, current.pliki, 'zmieniony plik', 'nowy plik', 'usunięty plik');
  compare(stored.plan, current.plan, 'zmieniona sekcja planu', 'nowa sekcja planu', 'brak sekcji planu');
  return differences;
}

/** Treść pliku odcisków dla podanego stanu — to, co zapisuje się po zgodzie użytkownika. */
export function lockFileText(lock) {
  const body = {
    opis: 'Zatwierdzone odciski systemu pracy (§8.3 planu). Zmiana wymaga zgody użytkownika; obecny stan pokazuje: node tools/system-lock.mjs --pokaz',
    ...lock,
  };
  return `${JSON.stringify(body, null, 2)}\n`;
}

/** Zatwierdzone odciski z pliku albo null, gdy pliku nie ma lub nie jest poprawnym JSON-em. */
export function readLock(projectDir = PROJECT_ROOT) {
  try {
    return JSON.parse(readFileSync(join(projectDir, LOCK_FILE), 'utf8'));
  } catch {
    return null;
  }
}

/** Odciski zapisane w commicie `ref` albo null: brak gita, takiego commita albo pliku odcisków w nim. */
export function lockAt(ref, projectDir = PROJECT_ROOT) {
  // Nazwa commita idzie do `git` jako argument: tylko znaki nazw i skrótów, bez myślnika na początku (to byłaby opcja).
  if (typeof ref !== 'string' || !/^[\w./~^@{}-]+$/.test(ref) || ref.startsWith('-')) return null;
  try {
    const text = execFileSync('git', ['show', `${ref}:${LOCK_FILE}`], { cwd: projectDir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/** Skąd liczymy zmianę, słowami dla użytkownika: „od ostatniego commita” albo „od commita abc1234”. */
export function sinceLabel(ref) {
  if (ref === 'HEAD') return 'od ostatniego commita';
  return `od commita ${/^[0-9a-f]{40}$/.test(ref) ? ref.slice(0, 7) : ref || '(nie podano)'}`;
}

/**
 * Jedno zdanie o tym, co zmieniło się w systemie pracy względem odcisków zatwierdzonych w commicie odniesienia.
 * To informacja, nie werdykt: zmiana za zgodą użytkownika jest w porządku — ma tylko nie przejść niezauważona.
 * Pisze je skrypt, nie asystent: na końcu tabeli `check-all` (przed zgodą na commit) i po każdym pushu na GitHubie.
 * @param {string} label wynik sinceLabel()
 * @param {{ pliki?: Record<string, string>, plan?: Record<string, string> } | null} stored odciski z commita odniesienia
 * @param {{ pliki: Record<string, string>, plan: Record<string, string> }} current obecny stan
 * @returns {string}
 */
export function changesSince(label, stored, current) {
  if (!stored || typeof stored !== 'object') return `System pracy ${label}: nie mogę porównać — brak commita odniesienia albo pliku odcisków w nim.`;
  const differences = lockDifferences(stored, current);
  if (differences.length === 0) return `System pracy ${label}: bez zmian.`;
  return `System pracy ${label}: ZMIENIONY — ${differences.join('; ')}. Każda z tych zmian wymaga zgody użytkownika (zasada 13).`;
}

function main(argv) {
  const current = computeLock();
  if (argv.includes('--od')) {
    const value = argv[argv.indexOf('--od') + 1];
    const ref = value === undefined || value.startsWith('--') ? 'HEAD' : value;
    console.log(changesSince(sinceLabel(ref), lockAt(ref), current));
    return 0;
  }
  if (argv.includes('--pokaz')) {
    process.stdout.write(lockFileText(current));
    return 0;
  }
  const differences = lockDifferences(readLock(), current);
  const size = `${Object.keys(current.pliki).length} plików, ${Object.keys(current.plan).length} sekcje planu`;
  if (differences.length === 0) {
    console.log(`System pracy zgodny z zatwierdzonymi odciskami (${size}).`);
    return 0;
  }
  console.error('System pracy różni się od zatwierdzonych odcisków:');
  for (const difference of differences) console.error(`  ${difference}`);
  console.error(
    `Zmiana zasad i mechanizmu wymaga zgody użytkownika (zasada 13). Po zgodzie zapisz w ${LOCK_FILE} wynik: node tools/system-lock.mjs --pokaz`,
  );
  return 1;
}

// Bez efektów ubocznych przy imporcie (§4.1): test importuje funkcje, a porównanie robi tylko uruchomienie wprost.
const isMain =
  import.meta.main ??
  (process.argv[1] !== undefined &&
    resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase());
if (isMain) process.exitCode = main(process.argv.slice(2));
