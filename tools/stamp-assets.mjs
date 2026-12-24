// Wersja wdrożenia w adresach plików strony (polityka cache, E7-02) i lista modułów startowych. GitHub Pages podaje
// każdy plik z `Cache-Control: max-age=600`, nie pozwala tego zmienić i pomija zapytanie w adresie — pod każdym `?v=`
// oddaje bieżącą treść pliku. Dlatego index.html prowadzi każdy moduł przez mapę importów do adresu z wersją, a style mają
// wersję wprost w <link>. Wersja jest jedna dla całego wdrożenia (skrót z treści wszystkich plików strony): każda
// zmiana daje nowe adresy wszystkim plikom, więc moduły jednej wizyty pobierają się i wygasają w pamięci razem.
// Osobne wersje plików nie wystarczały (audyt E7): po odświeżeniu przeglądarka sprawdza tylko stronę, więc niezmienione
// moduły wygasały przed nią, a sprawdzone po kolejnym wdrożeniu dostawały nową treść pod starym adresem — obok starych
// modułów z pamięci. Ryzyko zostaje dla bibliotek z vendor/ wczytywanych dopiero przy pokoju i plików usuniętych
// z pamięci przeglądarki; naprawia je odświeżenie strony.
// Lista modułów startowych (<link rel="modulepreload">, E19-01): przeglądarka poznaje importy dopiero z pobranego pliku,
// więc bez listy każde piętro importów to osobne okrążenie sieci — także po 10 minutach, gdy tylko sprawdza, czy pliki
// się zmieniły. Z listą wszystkie idą naraz. Moduły wczytywane przez import() na nią nie trafiają: start strony na nie
// nie czeka.
// Tylko wbudowane moduły Node — projekt nie ma zależności (D-07, D-09).
// Uruchomienie: node tools/stamp-assets.mjs — wpisuje aktualną wersję i listę do index.html (po każdej zmianie modułu albo
// stylu); --check — tylko sprawdza, kod 1 przy nieaktualnej (to samo sprawdza `node --test`).

import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, posix, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const PROJECT_ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const INDEX_FILE = 'index.html';
const ENTRY_MODULE = 'src/app.js';

// Pliki, które wczytuje strona: moduły aplikacji, biblioteki z vendor/ (import() z adresu wyliczonego
// z import.meta.url — mapa importów przekierowuje i taki adres) oraz style.
const ASSET_SOURCES = Object.freeze([
  Object.freeze({ dir: 'src', pattern: /\.js$/ }),
  Object.freeze({ dir: 'vendor', pattern: /\.m?js$/ }),
  Object.freeze({ dir: 'styles', pattern: /\.css$/ }),
]);

// Osiem znaków szesnastkowych skrótu: przypadkowo ta sama wersja dla nowej treści to szansa 1 na 4 mld.
const VERSION_LENGTH = 8;
const PROBLEMS_SHOWN = 5;

const IMPORT_MAP = /(<script type="importmap">)[\s\S]*?(<\/script>)/;
const STYLESHEET = /(<link rel="stylesheet" href=")([^"?]+)(?:\?v=[0-9a-f]*)?(">)/g;
const MAPPED_FILE = /"\.\/([^"?]+)\?v=[0-9a-f]*"/g;
const PRELOAD_LINE = /[ \t]*<link rel="modulepreload" href="([^"?]+)[^>]*>\r?\n/g;
// Import statyczny stoi na początku wiersza, także rozpisany na kilka; import() i przykłady w komentarzach nie pasują.
const STATIC_IMPORT = /^(?:import|export)\b[^'";]*?\bfrom\s*'(\.[^']+)'|^import\s*'(\.[^']+)'/gm;
// Odnośnik do stylu albo skryptu, któremu narzędzie wersji nie wpisze (inny zapis <link>, <script src>).
const UNVERSIONED_LINK = /\b(?:href|src)="([^"?]+\.(?:css|m?js))"/g;

/**
 * Wersja treści pliku: początek skrótu SHA-256, z końcami wierszy sprowadzonymi do LF — ta sama treść daje
 * tę samą wersję bez względu na to, jak git zapisał końce wierszy na dysku.
 * @param {string | Buffer} content
 * @returns {string}
 */
export function assetVersion(content) {
  const text = typeof content === 'string' ? content : content.toString('utf8');
  return createHash('sha256').update(text.replaceAll('\r\n', '\n')).digest('hex').slice(0, VERSION_LENGTH);
}

/**
 * Wersja wdrożenia: skrót ze ścieżek i wersji treści wszystkich plików strony — zmiana, dodanie albo usunięcie
 * dowolnego pliku daje nową wersję; kolejność w mapie nie ma znaczenia.
 * @param {Map<string, string>} fileVersions ścieżka → wersja treści (assetVersion)
 * @returns {string}
 */
export function releaseVersion(fileVersions) {
  const lines = [...fileVersions].map(([path, version]) => `${path} ${version}\n`).sort();
  return assetVersion(lines.join(''));
}

/**
 * Wersje plików strony: ścieżka względem folderu projektu (z „/”) → wersja wdrożenia, wspólna dla wszystkich
 * plików (releaseVersion); ścieżki alfabetycznie, więc mapa w index.html ma stały układ.
 * @param {string} [root] folder projektu
 * @returns {Map<string, string>}
 */
export function assetVersions(root = PROJECT_ROOT) {
  const paths = [];
  for (const { dir, pattern } of ASSET_SOURCES) {
    for (const entry of readdirSync(join(root, dir), { recursive: true, withFileTypes: true })) {
      if (entry.isFile() && pattern.test(entry.name)) {
        paths.push(relative(root, join(entry.parentPath, entry.name)).split(sep).join('/'));
      }
    }
  }
  paths.sort();
  const release = releaseVersion(new Map(paths.map((path) => [path, assetVersion(readFileSync(join(root, path)))])));
  return new Map(paths.map((path) => [path, release]));
}

/**
 * Moduły, na które czeka start strony: src/app.js i wszystko, co importuje statycznie, także pośrednio — alfabetycznie.
 * @param {(path: string) => string} [read] treść modułu o ścieżce względem folderu projektu (z „/”)
 * @returns {string[]}
 */
export function startModules(read = (path) => readFileSync(join(PROJECT_ROOT, path), 'utf8')) {
  const found = new Set([ENTRY_MODULE]);
  // Zbiór rośnie w trakcie pętli, a for…of przechodzi także po dopisanych modułach.
  for (const path of found) {
    for (const [, named, bare] of read(path).matchAll(STATIC_IMPORT)) {
      found.add(posix.join(posix.dirname(path), named ?? bare));
    }
  }
  return [...found].sort();
}

/**
 * index.html z aktualnymi wersjami: mapa importów — każdy moduł z src/ i vendor/ pod adresem z `?v=` — `?v=`
 * w odnośnikach do stylów oraz lista modułów startowych. Reszta pliku zostaje bez zmian, także końce wierszy.
 * @param {string} html treść index.html z blokiem <script type="importmap"> i choć jednym <link rel="modulepreload">
 * @param {Map<string, string>} versions wersje plików (assetVersions)
 * @param {ReadonlyArray<string>} start moduły startowe (startModules)
 * @returns {string}
 */
export function stampIndexHtml(html, versions, start) {
  if (!IMPORT_MAP.test(html)) throw new Error(`${INDEX_FILE} nie ma bloku <script type="importmap">.`);
  if (html.search(PRELOAD_LINE) === -1) throw new Error(`${INDEX_FILE} nie ma listy <link rel="modulepreload">.`);
  const eol = html.includes('\r\n') ? '\r\n' : '\n';
  // Cała lista staje w miejscu pierwszego odnośnika, a pozostałe stare znikają.
  let preloads = start.map((path) => `  <link rel="modulepreload" href="${path}?v=${versions.get(path)}">${eol}`).join('');
  const imports = {};
  for (const [path, version] of versions) {
    if (!path.endsWith('.css')) imports[`./${path}`] = `./${path}?v=${version}`;
  }
  const json = JSON.stringify({ imports }, null, 2)
    .split('\n')
    .map((line) => `    ${line}`)
    .join(eol);
  return html
    .replace(IMPORT_MAP, (_, open, close) => `${open}${eol}${json}${eol}  ${close}`)
    .replace(PRELOAD_LINE, () => {
      const list = preloads;
      preloads = '';
      return list;
    })
    .replace(STYLESHEET, (_, open, path, close) => {
      const version = versions.get(path);
      if (version === undefined) throw new Error(`Styl ${path} z ${INDEX_FILE} nie jest plikiem strony (styles/*.css).`);
      return `${open}${path}?v=${version}${close}`;
    });
}

/**
 * Rozbieżności między index.html a plikami: wersje i lista modułów startowych — pusta lista, gdy index.html jest aktualny.
 * @param {string} html treść index.html
 * @param {Map<string, string>} versions wersje plików (assetVersions)
 * @param {ReadonlyArray<string>} start moduły startowe (startModules)
 * @returns {string[]} opisy rozbieżności do komunikatu
 */
export function staleAssets(html, versions, start) {
  const stamped = stampIndexHtml(html, versions, start);
  const problems = [...stamped.matchAll(UNVERSIONED_LINK)].map(
    ([, path]) => `${path}: odnośnik bez wersji — styl wpisz jako <link rel="stylesheet" href="…">, moduł wczytuj przez import()`,
  );
  if (stamped === html) return problems;
  for (const [path, version] of versions) {
    const css = path.endsWith('.css');
    if (css && !html.includes(`href="${path}`)) continue; // styl, którego strona nie wczytuje
    const wanted = css ? `href="${path}?v=${version}"` : `"./${path}?v=${version}"`;
    if (!html.includes(wanted)) problems.push(`${path}: brak aktualnej wersji ${version}`);
  }
  for (const [, path] of html.matchAll(MAPPED_FILE)) {
    if (!versions.has(path)) problems.push(`${path}: jest w mapie importów, a takiego pliku nie ma`);
  }
  const preloaded = new Set([...html.matchAll(PRELOAD_LINE)].map(([, path]) => path));
  for (const path of start) {
    if (!preloaded.has(path)) problems.push(`${path}: start strony go potrzebuje, a nie ma go na liście modulepreload`);
  }
  for (const path of preloaded) {
    if (!start.includes(path)) problems.push(`${path}: jest na liście modulepreload, a start strony go nie potrzebuje`);
  }
  if (problems.length === 0) problems.push('mapa importów albo lista modulepreload ma inny układ niż ten z narzędzia');
  return problems;
}

function main(argv) {
  const indexPath = join(PROJECT_ROOT, INDEX_FILE);
  const html = readFileSync(indexPath, 'utf8');
  const versions = assetVersions();
  const start = startModules();
  const release = versions.values().next().value;
  const check = argv.includes('--check');
  const stamped = check ? html : stampIndexHtml(html, versions, start);
  if (stamped !== html) writeFileSync(indexPath, stamped);
  const problems = staleAssets(stamped, versions, start);
  if (problems.length === 0) {
    const state = stamped === html ? 'aktualna' : 'wpisana';
    console.log(`${INDEX_FILE}: wersja ${release} ${state} (${versions.size} plików, na starcie ${start.length} modułów).`);
    return 0;
  }
  console.error(check ? `${INDEX_FILE}: nieaktualne wersje — uruchom: node tools/stamp-assets.mjs` : `${INDEX_FILE}: zostały problemy:`);
  for (const problem of problems.slice(0, PROBLEMS_SHOWN)) console.error(`  ${problem}`);
  if (problems.length > PROBLEMS_SHOWN) console.error(`  … i ${problems.length - PROBLEMS_SHOWN} więcej`);
  return 1;
}

// Bez efektów ubocznych przy imporcie (§4.1): test jednostkowy importuje funkcje, a zapis robi tylko uruchomienie
// wprost. import.meta.main istnieje od Node 24.2; na starszym porównujemy ścieżkę uruchomionego skryptu.
const isMain =
  import.meta.main ??
  (process.argv[1] !== undefined &&
    resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase());
if (isMain) process.exitCode = main(process.argv.slice(2));
