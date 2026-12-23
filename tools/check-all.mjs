// Wszystkie sprawdzenia projektu jednym poleceniem, z tabelą wyników na końcu (§3.5 i §6.1 planu).
// Po co: pełne sprawdzenie na koniec etapu to kilkanaście osobnych poleceń, a ich wyniki ginęły w długim wyjściu.
// Tu każda pozycja ma jeden wiersz — PASS, FAIL albo BLOCKED — a ostatnie wiersze wyjścia to zawsze cała tabela
// i zdanie o tym, czy od ostatniego commita zmienił się system pracy (§8.3 planu).
// Pozycje idą po kolei: scenariusze przeglądarki dzielą jeden profil. Dwie grupy pozycji naraz to dwa wywołania
// z `--tylko`, drugie ze zmienną środowiska BROWSER_CHECK_LANE (browser-check.mjs).
// Tylko wbudowane moduły Node — projekt nie ma zależności (D-07, D-09).
// Uruchomienie (z folderu projektu):
//   node tools/check-all.mjs                    zestaw szybki (ok. 20 s): wersje plików, testy jednostkowe (ze
//                                               strukturą, planem i odciskami systemu pracy), kontrola planu,
//                                               test podstawowy T1–T2
//   node tools/check-all.mjs --pelny            zestaw pełny (kilkanaście minut): szybki, testy etapu
//                                               (tools/*-stage-tests.mjs) i wszystkie scenariusze z tests/browser/
//   node tools/check-all.mjs --tylko mirror,jednostkowe   wybrane pozycje zestawu pełnego
//   node tools/check-all.mjs --lista            nazwy pozycji
// Kod wyjścia: 0 — wszystko PASS, 1 — coś ma FAIL albo BLOCKED, 2 — złe wywołanie.
// Pełne wyjście każdej pozycji: .cache/check-all/<nazwa>.log (folder roboczy, poza repozytorium).

import { spawn } from 'node:child_process';
import { mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { changesSince, computeLock, lockAt, sinceLabel } from './system-lock.mjs';

const PROJECT_ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const LOG_DIR = '.cache/check-all';
const STAGE_TOOL = /^(.+)-stage-tests\.mjs$/;
const BROWSER_CHECK = 'tools/browser-check.mjs';
// Najdłuższa pozycja (scenariusz piaskownicy) trwa ok. 2,5 min; po tym czasie pozycja wisi, a nie pracuje.
const STEP_TIMEOUT_MS = 15 * 60 * 1000;
// Kod, którym test przeglądarkowy mówi „nie odbył się” (np. brak przeglądarki) — to nie to samo co porażka.
const BLOCKED_EXIT_CODE = 2;

/** Co jest w repozytorium do uruchomienia: narzędzia testów etapu i scenariusze przeglądarki, alfabetycznie. */
export function discover(projectDir = PROJECT_ROOT) {
  const names = (dir, pattern) =>
    readdirSync(join(projectDir, dir))
      .filter((file) => pattern.test(file))
      .sort()
      .map((file) => `${dir}/${file}`);
  return { stageTools: names('tools', STAGE_TOOL), scenarios: names('tests/browser', /\.json$/) };
}

/**
 * Lista pozycji do uruchomienia, w kolejności: najpierw szybkie, potem testy etapu, na końcu scenariusze.
 * @param {{ full?: boolean, only?: string[] | null }} options only — nazwy pozycji zestawu pełnego
 * @param {{ stageTools: string[], scenarios: string[] }} found wynik discover()
 * @returns {Array<{ name: string, args: string[], browser: boolean }>} args — argumenty dla `node`
 * @throws {RangeError} gdy `only` wskazuje nazwę, której nie ma
 */
export function planSteps({ full = false, only = null } = {}, found) {
  const quick = [
    { name: 'wersje', args: ['tools/stamp-assets.mjs', '--check'], browser: false },
    { name: 'jednostkowe', args: ['--test'], browser: false },
    { name: 'plan', args: ['.claude/hooks/session-briefing.mjs', '--sprawdz'], browser: false },
    { name: 'podstawowy', args: [BROWSER_CHECK], browser: true },
  ];
  const slow = [
    ...found.stageTools.map((file) => ({ name: `etap-${STAGE_TOOL.exec(file.split('/').at(-1))[1]}`, args: [file], browser: false })),
    ...found.scenarios.map((file) => ({ name: file.split('/').at(-1).replace(/\.json$/, ''), args: [BROWSER_CHECK, '--scenario', file], browser: true })),
  ];
  const all = [...quick, ...slow];
  if (only === null) return full ? all : quick;
  const unknown = only.filter((name) => !all.some((step) => step.name === name));
  if (unknown.length > 0) throw new RangeError(`nieznana pozycja: ${unknown.join(', ')} (dostępne: ${all.map((step) => step.name).join(', ')})`);
  return all.filter((step) => only.includes(step.name));
}

/** Wynik pozycji z kodu wyjścia: PASS, FAIL albo — tylko dla testu przeglądarkowego — BLOCKED. */
export function verdictFor(step, exitCode, timedOut = false) {
  if (timedOut) return 'FAIL';
  if (exitCode === 0) return 'PASS';
  return step.browser && exitCode === BLOCKED_EXIT_CODE ? 'BLOCKED' : 'FAIL';
}

/** Jedno zdanie o wyniku pozycji, wyjęte z jej wyjścia: liczby testów, wiersz „WYNIK” albo ostatni wiersz. */
export function detailFor(output) {
  const count = (label) => Number(new RegExp(`^ℹ ${label} (\\d+)`, 'm').exec(output)?.[1]);
  const tests = count('tests');
  if (Number.isFinite(tests)) {
    const failed = count('fail') || 0;
    return `testy ${count('pass')}/${tests}${failed > 0 ? ` (${failed} FAIL)` : ''}`;
  }
  const lines = output.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const verdict = lines.findLast((line) => line.startsWith('WYNIK'));
  return (verdict ?? lines.at(-1) ?? 'brak wyjścia').replace(/^WYNIK:\s*/, '');
}

export function formatDuration(ms) {
  const seconds = ms / 1000;
  if (seconds < 60) return `${seconds.toFixed(1).replace('.', ',')} s`;
  return `${Math.floor(seconds / 60)} min ${Math.round(seconds % 60)} s`;
}

/**
 * Tabela wyników i wiersz zbiorczy — to, co ma zostać na końcu wyjścia.
 * @param {Array<{ name: string, verdict: string, ms: number, detail: string }>} results
 * @returns {string}
 */
export function formatTable(results) {
  const width = Math.max(...results.map((result) => result.name.length));
  const rows = results.map((result) => `  ${result.verdict.padEnd(7)}  ${result.name.padEnd(width)}  ${formatDuration(result.ms).padStart(12)}  ${result.detail}`);
  const bad = results.filter((result) => result.verdict !== 'PASS');
  const total = formatDuration(results.reduce((sum, result) => sum + result.ms, 0));
  const summary =
    bad.length === 0
      ? `WYNIK: PASS — ${results.length}/${results.length} pozycji, ${total}`
      : `WYNIK: FAIL — bez PASS: ${bad.map((result) => `${result.name} (${result.verdict})`).join(', ')}; ${results.length - bad.length}/${results.length} pozycji PASS, ${total}`;
  return [...rows, summary].join('\n');
}

/** Kod wyjścia: 0 tylko wtedy, gdy każda pozycja ma PASS (pusta lista to też błąd — nic nie sprawdzono). */
export function exitCodeFor(results) {
  return results.length > 0 && results.every((result) => result.verdict === 'PASS') ? 0 : 1;
}

function runStep(step) {
  return new Promise((done) => {
    const started = performance.now();
    const child = spawn(process.execPath, step.args, { cwd: PROJECT_ROOT });
    let output = '';
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill();
    }, STEP_TIMEOUT_MS);
    child.stdout.on('data', (chunk) => (output += chunk));
    child.stderr.on('data', (chunk) => (output += chunk));
    const finish = (exitCode) => {
      clearTimeout(timer);
      writeFileSync(join(PROJECT_ROOT, LOG_DIR, `${step.name}.log`), output);
      const verdict = verdictFor(step, exitCode, timedOut);
      const detail = timedOut ? `przerwane po ${formatDuration(STEP_TIMEOUT_MS)} bez końca` : detailFor(output);
      done({ name: step.name, verdict, ms: performance.now() - started, detail });
    };
    child.on('error', (error) => {
      output += `\n${error.message}`;
      finish(1);
    });
    child.on('close', finish);
  });
}

async function main(argv) {
  const value = argv.includes('--tylko') ? argv[argv.indexOf('--tylko') + 1] : undefined;
  const known = ['--pelny', '--tylko', '--lista'];
  const stray = argv.filter((arg, index) => !known.includes(arg) && !(argv[index - 1] === '--tylko'));
  if (stray.length > 0 || (argv.includes('--tylko') && !value)) {
    console.error(`Złe wywołanie${stray.length ? `: ${stray.join(' ')}` : ''}. Użycie: node tools/check-all.mjs [--pelny] [--tylko nazwa,nazwa] [--lista]`);
    return 2;
  }
  const found = discover();
  if (argv.includes('--lista')) {
    console.log(planSteps({ full: true }, found).map((step) => step.name).join('\n'));
    return 0;
  }
  let steps;
  try {
    steps = planSteps({ full: argv.includes('--pelny'), only: value ? value.split(',').map((name) => name.trim()).filter(Boolean) : null }, found);
  } catch (error) {
    console.error(`Złe wywołanie: ${error.message}`);
    return 2;
  }
  mkdirSync(join(PROJECT_ROOT, LOG_DIR), { recursive: true });
  const kind = value ? 'wybrane pozycje' : argv.includes('--pelny') ? 'zestaw pełny' : 'zestaw szybki';
  console.log(`Sprawdzenia — ${kind}: ${steps.length} pozycji, po kolei.`);
  const results = [];
  for (const step of steps) {
    const result = await runStep(step);
    results.push(result);
    // Wiersz od razu po pozycji: przy długim zestawie widać, co już przeszło.
    console.log(`  ${result.verdict.padEnd(7)}  ${result.name}  (${formatDuration(result.ms)})`);
  }
  console.log(`\nTabela wyników (pełne wyjście pozycji: ${LOG_DIR}/<nazwa>.log):`);
  console.log(formatTable(results));
  // Zdanie o systemie pracy pisze skrypt, nie asystent: zmiana zasad albo mechanizmu ma być widoczna przed commitem.
  console.log(changesSince(sinceLabel('HEAD'), lockAt('HEAD'), computeLock()));
  return exitCodeFor(results);
}

// Bez efektów ubocznych przy imporcie (§4.1): test importuje funkcje, a sprawdzenia rusza tylko uruchomienie wprost.
const isMain =
  import.meta.main ??
  (process.argv[1] !== undefined &&
    resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase());
if (isMain) process.exitCode = await main(process.argv.slice(2));
