// Testy struktury repozytorium: granice modułów (§3.3 planu), wejście do silnika (K-3), klocki silnika dla Pojedynku
// (§3.6), dostęp do DOM (§4.1), brak efektów ubocznych przy imporcie, test na moduł i zgodność drzewa z §3.2.
// Po co: struktura nie może rozjechać się po cichu, gdy repozytorium rośnie. Nowy moduł ma zmieścić się w granicach,
// a nowa zależność między obszarami albo nowy wyjątek to zmiana w tabelach tego pliku — czyli zmiana systemu pracy,
// która wymaga zgody użytkownika (§8.3 planu) i poprawki w planie.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, posix } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const PROJECT = fileURLToPath(new URL('../..', import.meta.url));

// Kto kogo może importować (§3.3). Klucz: obszar — folder w src/, a „app” to src/app.js; wartość: obszary,
// z których wolno mu importować poza własnym. `modes` i `fight` powstają w etapach 10–11 (D-22, §3.6), `i18n` —
// w E10-02 (D-33): napisy bierze z niego tylko `ui`, a sam słownik nie zależy od niczego poza dziennikiem.
const ALLOWED_IMPORTS = Object.freeze({
  app: ['audio', 'config', 'creature', 'drawing', 'modes', 'network', 'ui', 'utils'],
  modes: ['audio', 'config', 'creature', 'drawing', 'fight', 'network', 'ui', 'utils'],
  config: [],
  utils: ['config'],
  i18n: ['utils'],
  audio: ['config', 'utils'],
  drawing: ['config', 'utils'],
  network: ['config', 'drawing', 'utils'],
  creature: ['config', 'drawing', 'utils'],
  fight: ['config', 'creature', 'drawing', 'utils'],
  ui: ['config', 'drawing', 'i18n', 'utils'],
});

// K-3: spoza silnika wolno importować tylko jego wejście. Pojedynek korzysta z tego samego wejścia (§3.6), a poza nim
// bierze gotowe klocki z listy w §3.6.
const CREATURE_ENTRY = 'src/creature/creature.js';
const CREATURE_PARTS_FOR_FIGHT = Object.freeze([
  'src/creature/skin.js',
  'src/creature/render/creature-renderer.js',
  'src/creature/render/pose-buffer.js',
  'src/creature/animation/blinking.js',
  'src/creature/animation/gaze.js',
  'src/creature/body-trail.js',
]);
// §3.3: sieć nie rysuje na płótnie — z rysunku bierze tylko model (K-1).
const DRAWING_PARTS_NOT_FOR_NETWORK = Object.freeze(['src/drawing/canvas.js', 'src/drawing/input.js']);

// Moduły z prawem do DOM (§4.1, a dla Pojedynku §3.6). Wpis zakończony ukośnikiem obejmuje cały folder.
const DOM_MODULES = Object.freeze([
  'src/app.js',
  'src/ui/',
  'src/modes/',
  'src/drawing/canvas.js',
  'src/drawing/input.js',
  'src/creature/creature.js',
  'src/creature/mirror.js',
  'src/creature/render/creature-renderer.js',
  'src/fight/fight-scene.js',
  'src/fight/fight-mirror.js',
]);
const BROWSER_GLOBALS = Object.freeze([
  'document',
  'window',
  'navigator',
  'localStorage',
  'sessionStorage',
  'requestAnimationFrame',
  'cancelAnimationFrame',
  'getComputedStyle',
  'ResizeObserver',
  'matchMedia',
  'location',
  'history',
  'BroadcastChannel',
  'AudioContext',
  'HTMLElement',
]);
// Moduły bez DOM, które sięgają do środowiska przez globalThis — z osłoną, gdy go nie ma. Każdy z powodem.
const GLOBAL_THIS_ALLOWED = Object.freeze({
  'src/audio/audio-manager.js': 'domyślna fabryka AudioContext i odczyt aktywacji użytkownika; obie wstrzykiwane w testach',
  'src/network/peer-manager.js': 'biblioteka PeerJS z vendor/ wystawia się jako global',
  'src/utils/random.js': 'crypto.getRandomValues — jest też w Node',
});

// Moduły logiki bez własnego pliku testu — z powodem. Moduły z prawem do DOM sprawdzają scenariusze przeglądarki.
const UNIT_TEST_EXCEPTIONS = Object.freeze({
  'src/config/app-config.js': 'same dane; sprawdzają je testy modułów, które z nich korzystają',
  'src/creature/creature-config.js': 'same dane; sprawdzają je testy modułów silnika i testy etapu',
  'src/creature/animation/behaviors/registry.js': 'lista trybów; wczytują ją testy menedżera zachowań i trybów',
  'src/creature/animation/behaviors/idle.js': 'tryb bez własnej logiki; działa w testach menedżera zachowań przez rejestr',
  'src/creature/animation/walk.js': 'chód sprawdzają testy trybów, które go używają: explorer.test.js i follower.test.js',
});
// Testy, które nie mają modułu w src/ ani narzędzia w tools/ o tej samej nazwie: pilnują planu i struktury.
const MECHANISM_TESTS = Object.freeze(['plan', 'session-briefing', 'structure']);

// Foldery, których każdy plik ma być w drzewie §3.2 planu.
const TREE_DIRS = Object.freeze(['src', 'styles', 'tools', 'dev']);

function walk(dir, out = []) {
  if (!existsSync(join(PROJECT, dir))) return out;
  for (const entry of readdirSync(join(PROJECT, dir), { withFileTypes: true })) {
    const path = posix.join(dir, entry.name);
    if (entry.isDirectory()) walk(path, out);
    else out.push(path);
  }
  return out;
}

/**
 * Kod bez komentarzy; z `keepStrings: false` także bez treści napisów (słowo „document” w komunikacie to nie
 * dostęp do DOM). W szablonach zostają tylko wyrażenia ${…}. Uproszczony skaner: wystarcza do importów i globali.
 */
function stripCode(text, { keepStrings }) {
  let out = '';
  let i = 0;
  const skipQuoted = (quote) => {
    const start = i;
    i += 1;
    while (i < text.length && text[i] !== quote && text[i] !== '\n') i += text[i] === '\\' ? 2 : 1;
    i += 1;
    out += keepStrings ? text.slice(start, i) : '""';
  };
  const skipTemplate = () => {
    const start = i;
    let kept = '';
    i += 1;
    while (i < text.length && text[i] !== '`') {
      if (text[i] === '\\') i += 2;
      else if (text[i] === '$' && text[i + 1] === '{') {
        let depth = 1;
        const from = (i += 2);
        while (i < text.length && depth > 0) {
          if (text[i] === '{') depth += 1;
          else if (text[i] === '}') depth -= 1;
          i += 1;
        }
        kept += ` ${text.slice(from, i - 1)} `;
      } else i += 1;
    }
    i += 1;
    out += keepStrings ? text.slice(start, i) : `(${kept})`;
  };
  while (i < text.length) {
    const ch = text[i];
    const next = text[i + 1];
    if (ch === '/' && next === '/') {
      while (i < text.length && text[i] !== '\n') i += 1;
    } else if (ch === '/' && next === '*') {
      const end = text.indexOf('*/', i + 2);
      i = end < 0 ? text.length : end + 2;
      out += ' ';
    } else if (ch === "'" || ch === '"') skipQuoted(ch);
    else if (ch === '`') skipTemplate();
    else {
      out += ch;
      i += 1;
    }
  }
  return out;
}

const SRC_FILES = walk('src').filter((file) => file.endsWith('.js'));
const SOURCES = new Map(SRC_FILES.map((file) => [file, readFileSync(join(PROJECT, file), 'utf8')]));
const area = (file) => (file === 'src/app.js' ? 'app' : file.split('/')[1]);
const hasDomRights = (file) => DOM_MODULES.some((entry) => (entry.endsWith('/') ? file.startsWith(entry) : file === entry));

/** Importy modułu: ścieżki względne rozwiązane do postaci „src/…”, pozostałe (gołe nazwy, adresy) dosłownie. */
function importsOf(file) {
  const code = stripCode(SOURCES.get(file), { keepStrings: true });
  const found = [];
  const patterns = [
    /(?:^|[;\n])\s*(?:import|export)\b[^'";]*?\bfrom\s*(['"])([^'"]+)\1/g,
    /(?:^|[;\n])\s*import\s*(['"])([^'"]+)\1/g,
    /\bimport\s*\(\s*(['"])([^'"]+)\1\s*\)/g,
  ];
  for (const pattern of patterns) {
    for (const match of code.matchAll(pattern)) {
      const spec = match[2];
      found.push(spec.startsWith('.') ? posix.normalize(posix.join(posix.dirname(file), spec)) : spec);
    }
  }
  return found;
}
const IMPORTS = new Map(SRC_FILES.map((file) => [file, importsOf(file)]));

test('skaner kodu: komentarze i napisy nie udają importów ani globali', () => {
  const sample = [
    "import { a } from './a.js'; // import { b } from './b.js'",
    "/* import './c.js' */ const text = 'document w napisie';",
    'const url = `strona ${window.location} i tyle`;',
    "const lazy = () => import('./d.js');",
    '/** @type {import("./e.js").Thing} */',
  ].join('\n');
  const withStrings = stripCode(sample, { keepStrings: true });
  assert.ok(withStrings.includes("'./a.js'") && withStrings.includes("import('./d.js')"));
  assert.equal(/b\.js|c\.js|e\.js/.test(withStrings), false);
  const bare = stripCode(sample, { keepStrings: false });
  assert.equal(bare.includes('document'), false);
  assert.ok(bare.includes('window.location'), 'wyrażenie w szablonie to kod');
});

test('importy: tylko pliki w src/, które istnieją — bez gołych nazw pakietów i bez wyjścia poza src/', () => {
  const problems = [];
  for (const [file, targets] of IMPORTS) {
    for (const target of targets) {
      if (!target.startsWith('src/')) problems.push(`${file} importuje spoza src/: ${target}`);
      else if (!SOURCES.has(target)) problems.push(`${file} importuje plik, którego nie ma: ${target}`);
    }
  }
  assert.deepEqual(problems, []);
});

test('granice modułów (§3.3): każdy obszar importuje tylko z dozwolonych', () => {
  const problems = [];
  for (const [file, targets] of IMPORTS) {
    const from = area(file);
    if (!(from in ALLOWED_IMPORTS)) {
      problems.push(`${file}: obszar „${from}” nie ma reguł — dopisz go do ALLOWED_IMPORTS (i do §3.3 planu)`);
      continue;
    }
    for (const target of targets.filter((path) => SOURCES.has(path))) {
      const to = area(target);
      if (to !== from && !ALLOWED_IMPORTS[from].includes(to)) problems.push(`${file} → ${target}: „${from}” nie może importować z „${to}”`);
    }
  }
  assert.deepEqual(problems, []);
});

test('wejście do silnika (K-3): spoza creature/ tylko creature.js, a Pojedynek — także klocki z listy w §3.6', () => {
  const problems = [];
  for (const [file, targets] of IMPORTS) {
    const from = area(file);
    if (from === 'creature') continue;
    for (const target of targets.filter((path) => path.startsWith('src/creature/'))) {
      const allowed = target === CREATURE_ENTRY || (from === 'fight' && CREATURE_PARTS_FOR_FIGHT.includes(target));
      if (!allowed) problems.push(`${file} → ${target}`);
    }
  }
  assert.deepEqual(problems, []);
  for (const part of [CREATURE_ENTRY, ...CREATURE_PARTS_FOR_FIGHT]) assert.ok(SOURCES.has(part), `lista wskazuje plik, którego nie ma: ${part}`);
});

test('sieć nie rysuje i nie czyta wskaźnika, a rysowanie nie zna PeerJS (§3.3)', () => {
  const problems = [];
  for (const [file, targets] of IMPORTS) {
    if (area(file) !== 'network') continue;
    for (const target of targets) if (DRAWING_PARTS_NOT_FOR_NETWORK.includes(target)) problems.push(`${file} → ${target}`);
  }
  for (const file of SRC_FILES.filter((path) => area(path) === 'drawing')) {
    if (/peerjs|\bPeer\b/i.test(stripCode(SOURCES.get(file), { keepStrings: true }))) problems.push(`${file} wspomina PeerJS`);
  }
  assert.deepEqual(problems, []);
});

test('brak cykli importów', () => {
  const cycles = [];
  const state = new Map();
  const stack = [];
  const visit = (file) => {
    state.set(file, 'open');
    stack.push(file);
    for (const target of IMPORTS.get(file) ?? []) {
      if (!SOURCES.has(target)) continue;
      if (state.get(target) === 'open') cycles.push([...stack.slice(stack.indexOf(target)), target].join(' → '));
      else if (!state.has(target)) visit(target);
    }
    stack.pop();
    state.set(file, 'done');
  };
  for (const file of SRC_FILES) if (!state.has(file)) visit(file);
  assert.deepEqual(cycles, []);
});

test('globale przeglądarki tylko w modułach z prawem do DOM (§4.1); globalThis poza nimi — tylko z listy', () => {
  const pattern = new RegExp(`(?<![.\\w$])(${[...BROWSER_GLOBALS, 'globalThis'].join('|')})(?![\\w$]|\\s*:)`, 'g');
  const problems = [];
  const usesGlobalThis = new Set();
  for (const file of SRC_FILES.filter((path) => !hasDomRights(path))) {
    const hits = new Set([...stripCode(SOURCES.get(file), { keepStrings: false }).matchAll(pattern)].map((match) => match[1]));
    if (hits.delete('globalThis')) usesGlobalThis.add(file);
    if (hits.size > 0) problems.push(`${file}: ${[...hits].join(', ')}`);
  }
  assert.deepEqual(problems, [], 'moduł logiki sięga do przeglądarki wprost — wstrzyknij zależność albo przenieś kod do modułu z prawem do DOM');
  assert.deepEqual([...usesGlobalThis].sort(), Object.keys(GLOBAL_THIS_ALLOWED).sort(), 'lista modułów z globalThis różni się od zatwierdzonej');
  for (const entry of DOM_MODULES.filter((path) => !path.endsWith('/') && !/^src\/(fight|modes)\//.test(path))) {
    assert.ok(SOURCES.has(entry), `lista modułów z prawem do DOM wskazuje plik, którego nie ma: ${entry}`);
  }
});

test('każdy moduł src/ daje się zaimportować w Node: nic nie robi przy imporcie (§4.1)', async () => {
  const failed = [];
  for (const file of SRC_FILES) {
    try {
      await import(pathToFileURL(join(PROJECT, file)).href);
    } catch (error) {
      failed.push(`${file}: ${String(error.message).split('\n')[0]}`);
    }
  }
  assert.deepEqual(failed, []);
});

test('test na moduł: logika bez DOM ma tests/unit/<nazwa>.test.js albo wpis na liście wyjątków z powodem', () => {
  const names = SRC_FILES.map((file) => posix.basename(file, '.js'));
  const repeated = names.filter((name, index) => names.indexOf(name) !== index);
  assert.deepEqual(repeated, [], 'dwa moduły o tej samej nazwie pliku — umowa „nazwa.test.js na moduł” przestaje być jednoznaczna');

  const tests = new Set(readdirSync(join(PROJECT, 'tests', 'unit')).filter((file) => file.endsWith('.test.js')).map((file) => file.slice(0, -'.test.js'.length)));
  const untested = SRC_FILES.filter((file) => !hasDomRights(file) && !tests.has(posix.basename(file, '.js')) && !(file in UNIT_TEST_EXCEPTIONS));
  assert.deepEqual(untested, [], 'nowy moduł logiki nie ma testu jednostkowego');
  for (const file of Object.keys(UNIT_TEST_EXCEPTIONS)) {
    assert.ok(SOURCES.has(file), `wyjątek dla pliku, którego nie ma: ${file}`);
    assert.equal(tests.has(posix.basename(file, '.js')), false, `${file} ma już test — usuń go z listy wyjątków`);
  }

  const tools = new Set(readdirSync(join(PROJECT, 'tools')).map((file) => file.replace(/\.mjs$/, '')));
  const orphans = [...tests].filter((name) => !names.includes(name) && !tools.has(name) && !MECHANISM_TESTS.includes(name));
  assert.deepEqual(orphans, [], 'test bez modułu w src/ i bez narzędzia w tools/ o tej samej nazwie');
});

test('drzewo z §3.2 planu zawiera każdy plik z src/, styles/, tools/ i dev/', () => {
  const plan = readFileSync(join(PROJECT, 'plan_pracy_live_creature.md'), 'utf8').split(/\r?\n/);
  const start = plan.findIndex((line) => line.startsWith('live_creature/'));
  const end = plan.findIndex((line, index) => index > start && line.startsWith('```'));
  assert.ok(start > 0 && end > start, 'nie znaleziono drzewa katalogów w planie');
  const listed = new Set();
  const parts = [];
  for (const line of plan.slice(start + 1, end)) {
    const match = /^((?:│ {3}| {4})*)[├└]── (\S+)/.exec(line);
    if (!match) continue;
    const depth = match[1].length / 4;
    parts.length = depth;
    parts[depth] = match[2].replace(/\/$/, '');
    listed.add(parts.join('/'));
  }
  const missing = TREE_DIRS.flatMap((dir) => walk(dir)).filter((file) => !listed.has(file));
  assert.deepEqual(missing, [], 'plik istnieje, a drzewo w planie go nie zna — dopisz go do §3.2');
});

test('style i scenariusze: każdy arkusz z styles/ jest podpięty w index.html, a każdy scenariusz to poprawny JSON z krokami', () => {
  const html = readFileSync(join(PROJECT, 'index.html'), 'utf8');
  for (const file of walk('styles').filter((path) => path.endsWith('.css'))) {
    assert.match(html, new RegExp(`<link rel="stylesheet" href="${file.replace('.', '\\.')}(\\?v=[0-9a-f]+)?">`), `${file} nie jest podpięty w index.html`);
  }
  for (const file of walk('tests/browser').filter((path) => path.endsWith('.json'))) {
    let scenario;
    assert.doesNotThrow(() => {
      scenario = JSON.parse(readFileSync(join(PROJECT, file), 'utf8'));
    }, `${file} nie jest poprawnym JSON-em`);
    assert.ok(Array.isArray(scenario.steps) && scenario.steps.length > 0, `${file} nie ma kroków`);
    const unlabeled = scenario.steps.findIndex((step) => typeof step.label !== 'string' || step.label.trim() === '');
    assert.equal(unlabeled, -1, `${file}: krok ${unlabeled} nie ma opisu — wynik testu byłby nieczytelny`);
  }
});
