// Słownik angielski (D-33) w zgodzie z kodem: każdy klucz użyty w src/ istnieje, każdy klucz słownika jest używany,
// napisy to czysty tekst po angielsku (widoki wpisują je w szablony HTML — i18n.js), a w kodzie widoków nie został
// napis spoza słownika. Komunikaty dla programisty (dziennik, wyjątki) zostają po polsku — jak komentarze.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join, posix } from 'node:path';
import { fileURLToPath } from 'node:url';
import { EN } from '../../src/i18n/en.js';

const PROJECT = fileURLToPath(new URL('../..', import.meta.url));
const POLISH = /[ąćęłńóśźżĄĆĘŁŃÓŚŹŻ]/;

function walk(dir, out = []) {
  for (const entry of readdirSync(join(PROJECT, dir), { withFileTypes: true })) {
    const path = posix.join(dir, entry.name);
    if (entry.isDirectory()) walk(path, out);
    else if (path.endsWith('.js')) out.push(path);
  }
  return out;
}

// Kod bez komentarzy (wiersze komentarza i dopiski „ // …” na końcu wiersza): wystarcza do napisów w cudzysłowach.
function codeLines(file) {
  return readFileSync(join(PROJECT, file), 'utf8')
    .split(/\r?\n/)
    .map((line) => line.replace(/^\s*(\/\/|\*|\/\*).*$/, '').replace(/\s\/\/\s.*$/, ''));
}

const SOURCES = walk('src').filter((file) => !file.startsWith('src/i18n/'));
const CODE = SOURCES.map((file) => ({ file, lines: codeLines(file) }));
const literals = (text) => [...text.matchAll(/(['"])((?:\\.|(?!\1).)*)\1/g)].map((match) => match[2]);
const NAMESPACES = new Set(Object.keys(EN).map((key) => key.split('.')[0]));

test('słownik: zamrożony, klucze w jednej postaci, napisy niepuste', () => {
  assert.ok(Object.isFrozen(EN));
  for (const [key, text] of Object.entries(EN)) {
    assert.match(key, /^[a-z][a-zA-Z]*(\.[a-z0-9][a-zA-Z0-9-]*)+$/, key);
    assert.equal(typeof text, 'string', key);
    assert.ok(text.trim().length > 0 && text === text.trim(), `${key}: pusty albo ze spacją na brzegu`);
  }
});

test('napisy to czysty tekst po angielsku: bez znaczników HTML, bez polskich liter, wstawki tylko jako {nazwa}', () => {
  for (const [key, text] of Object.entries(EN)) {
    assert.doesNotMatch(text, /[<>&"]/, `${key}: znak znacznika — widok wpisuje napis w szablon HTML`);
    assert.doesNotMatch(text, POLISH, `${key}: polskie litery — nieprzetłumaczony napis`);
    assert.doesNotMatch(text.replace(/\{[a-zA-Z]\w*\}/g, ''), /[{}]/, `${key}: nawias klamrowy poza wstawką`);
  }
});

test('każdy klucz użyty w src/ jest w słowniku, a każdy klucz słownika jest używany', () => {
  const missing = [];
  const used = new Set();
  for (const { file, lines } of CODE) {
    lines.forEach((line, index) => {
      // Wywołania t('…') — także wewnątrz szablonu, np. w atrybucie aria-label="${t('…')}".
      for (const match of line.matchAll(/\bt\(\s*(['"])([^'"]+)\1/g)) {
        if (Object.hasOwn(EN, match[2])) used.add(match[2]);
        else missing.push(`${file}:${index + 1} t('${match[2]}')`);
      }
      // Klucze trzymane w tabelach (opisy stanów, komunikaty, podpisy trybów) — napis z kropką w przestrzeni
      // nazw słownika to klucz, więc literówka w tabeli też wychodzi tutaj.
      for (const text of literals(line)) {
        if (!/^[a-z][a-zA-Z]*(\.[a-z0-9][a-zA-Z0-9-]*)+$/.test(text) || !NAMESPACES.has(text.split('.')[0])) continue;
        if (Object.hasOwn(EN, text)) used.add(text);
        else missing.push(`${file}:${index + 1} '${text}'`);
      }
    });
  }
  assert.deepEqual(missing, [], 'klucz spoza słownika');
  assert.deepEqual(Object.keys(EN).filter((key) => !used.has(key)), [], 'klucz słownika, którego nic nie używa');
});

test('kod widoków nie ma napisów spoza słownika: polskie litery tylko w komunikatach dla programisty', () => {
  const found = [];
  for (const { file, lines } of CODE.filter(({ file }) => /^src\/(ui|modes)\//.test(file) || file === 'src/app.js')) {
    lines.forEach((line, index) => {
      if (POLISH.test(line) && !/\blogger\.\w+\(|\bError\(/.test(line)) found.push(`${file}:${index + 1}: ${line.trim()}`);
    });
  }
  assert.deepEqual(found, []);
});

// Audyt E10: silnik nadawał płótnu stworka polską etykietę dostępności — poza widokami i bez polskich liter
// („Stworek hosta”) nie widział tego test wyżej. Etykietę ze słownika daje widok, a reszta kodu nie wpisuje jej sama.
test('etykiety dostępności daje widok: poza ui/ żaden napis wpisany jako label albo aria-label', () => {
  const found = [];
  for (const { file, lines } of CODE.filter(({ file }) => !file.startsWith('src/ui/'))) {
    lines.forEach((line, index) => {
      if (/\blabel:\s*['"`]|setAttribute\(\s*['"]aria-label['"]\s*,\s*['"`]/.test(line)) {
        found.push(`${file}:${index + 1}: ${line.trim()}`);
      }
    });
  }
  assert.deepEqual(found, []);
});

test('strona jest po angielsku: lang="en" w index.html', () => {
  const html = readFileSync(join(PROJECT, 'index.html'), 'utf8');
  assert.match(html, /<html lang="en">/);
  const visible = html.replace(/<!--[\s\S]*?-->/g, '').replace(/\/\/.*$/gm, '');
  assert.doesNotMatch(visible, POLISH, 'polski napis w index.html poza komentarzem');
});
