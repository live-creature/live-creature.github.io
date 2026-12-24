import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  assetVersion,
  assetVersions,
  releaseVersion,
  staleAssets,
  stampIndexHtml,
  startModules,
} from '../../tools/stamp-assets.mjs';

const INDEX_HTML = new URL('../../index.html', import.meta.url);
const MAP_TAG = '<script type="importmap">';
const PRELOAD_TAG = '<link rel="modulepreload"';

const PAGE = [
  '<head>',
  `  ${MAP_TAG}`,
  '  </script>',
  '  <link rel="stylesheet" href="styles/base.css">',
  '  <link rel="modulepreload" href="src/app.js">',
  '</head>',
  "<script type=\"module\">import('./src/app.js');</script>",
  '',
].join('\n');

const VERSIONS = new Map([
  ['src/app.js', '11111111'],
  ['styles/base.css', '22222222'],
  ['vendor/lib/lib.mjs', '33333333'],
]);
const START = ['src/app.js'];

test('index.html ma aktualne wersje i listę startową (po zmianie modułu lub stylu: node tools/stamp-assets.mjs)', () => {
  const problems = staleAssets(readFileSync(INDEX_HTML, 'utf8'), assetVersions(), startModules());
  assert.equal(problems.length, 0, `${problems.length} rozbieżności, np.: ${problems.slice(0, 3).join('; ')}`);
});

test('mapa importów w index.html stoi przed każdym modułem i prowadzi aplikację oraz biblioteki', () => {
  const html = readFileSync(INDEX_HTML, 'utf8');
  const start = html.indexOf(MAP_TAG);
  assert.ok(start !== -1 && start < html.indexOf('<script type="module">'));
  // Moduł wczytany przed mapą wyłącza ją w starszych przeglądarkach — także ten z listy startowej.
  assert.ok(start < html.indexOf(PRELOAD_TAG));
  const { imports } = JSON.parse(html.slice(start + MAP_TAG.length, html.indexOf('</script>', start)));
  for (const path of ['src/app.js', 'vendor/peerjs/peerjs.min.js', 'vendor/qrcode-generator/qrcode.mjs']) {
    assert.ok(imports[`./${path}`].startsWith(`./${path}?v=`), path);
    assert.match(imports[`./${path}`], /\?v=[0-9a-f]{8}$/);
  }
  // Jedna wersja wdrożenia w całej stronie: moduły i style zmieniają adres razem.
  assert.equal(new Set(html.match(/\?v=[0-9a-f]{8}/g)).size, 1);
});

test('wersja wdrożenia zmienia się z każdym plikiem, bez względu na kolejność w mapie', () => {
  const files = new Map([
    ['src/a.js', '11111111'],
    ['styles/b.css', '22222222'],
  ]);
  const release = releaseVersion(files);
  assert.match(release, /^[0-9a-f]{8}$/);
  assert.equal(releaseVersion(new Map([...files].reverse())), release);
  assert.notEqual(releaseVersion(new Map(files).set('src/a.js', '11111112')), release);
  assert.notEqual(releaseVersion(new Map(files).set('src/c.js', '33333333')), release);
  assert.notEqual(releaseVersion(new Map([['src/a.js', '11111111']])), release);
  assert.notEqual(releaseVersion(new Map([['src/a2.js', '11111111'], ['styles/b.css', '22222222']])), release);
});

test('wersja to 8 znaków skrótu treści, niezależna od końców wierszy', () => {
  assert.match(assetVersion('a\nb\n'), /^[0-9a-f]{8}$/);
  assert.equal(assetVersion('a\r\nb\r\n'), assetVersion('a\nb\n'));
  assert.equal(assetVersion(Buffer.from('a\nb\n')), assetVersion('a\nb\n'));
  assert.notEqual(assetVersion('a\nb\n'), assetVersion('a\nc\n'));
});

test('wersje obejmują moduły, biblioteki i style — bez licencji, w stałej kolejności, jedna dla wszystkich', () => {
  const versions = assetVersions();
  const paths = [...versions.keys()];
  assert.deepEqual(paths, [...paths].sort());
  assert.equal(new Set(versions.values()).size, 1);
  for (const path of ['src/app.js', 'vendor/peerjs/peerjs.min.js', 'vendor/qrcode-generator/qrcode.mjs', 'styles/base.css']) {
    assert.ok(versions.has(path), path);
  }
  for (const path of paths) assert.match(path, /^(src\/.+\.js|vendor\/.+\.m?js|styles\/.+\.css)$/);
});

test('moduły startowe: importy statyczne od src/app.js, także pośrednie — bez import() i przykładów z komentarzy', () => {
  const files = {
    'src/app.js': [
      "// import { a } from './comment.js';",
      "import { b } from './b.js';",
      'import {',
      '  c,',
      '  d,',
      "} from './deep/c.js';",
      "const lazy = () => import('./lazy.js');",
      "import('./now.js');",
    ],
    'src/b.js': ["import './side.js';", "export { e } from './deep/e.js';"],
    'src/deep/c.js': ["import * as b from '../b.js';", '/**', " * import { f } from './jsdoc.js'", ' */'],
    'src/deep/e.js': ["export * from './c.js';"],
    'src/side.js': [],
  };
  const read = (path) => files[path].join('\r\n');
  assert.deepEqual(startModules(read), ['src/app.js', 'src/b.js', 'src/deep/c.js', 'src/deep/e.js', 'src/side.js']);
});

test('start prawdziwej strony: ma Zabawę, a Pojedynek, pasek miernika i biblioteki czekają na swoją chwilę', () => {
  const start = startModules();
  const versions = assetVersions();
  for (const path of start) assert.ok(versions.has(path), path);
  for (const path of ['src/app.js', 'src/modes/play-mode.js']) assert.ok(start.includes(path), path);
  for (const path of ['src/modes/fight-mode.js', 'src/ui/performance-panel.js']) assert.ok(!start.includes(path), path);
  assert.ok(start.every((path) => path.startsWith('src/')));
});

test('stampIndexHtml wpisuje mapę importów, wersje stylów i listę startową, resztę strony zostawia', () => {
  const stamped = stampIndexHtml(PAGE, VERSIONS, START);
  assert.equal(
    stamped,
    [
      '<head>',
      `  ${MAP_TAG}`,
      '    {',
      '      "imports": {',
      '        "./src/app.js": "./src/app.js?v=11111111",',
      '        "./vendor/lib/lib.mjs": "./vendor/lib/lib.mjs?v=33333333"',
      '      }',
      '    }',
      '  </script>',
      '  <link rel="stylesheet" href="styles/base.css?v=22222222">',
      '  <link rel="modulepreload" href="src/app.js?v=11111111">',
      '</head>',
      "<script type=\"module\">import('./src/app.js');</script>",
      '',
    ].join('\n'),
  );
  assert.equal(stampIndexHtml(stamped, VERSIONS, START), stamped);
  assert.deepEqual(staleAssets(stamped, VERSIONS, START), []);
});

test('lista startowa: cała w miejscu pierwszego odnośnika, a rozrzucone stare wpisy znikają', () => {
  const versions = new Map(VERSIONS).set('src/b.js', '44444444');
  const old = '  <meta name="x">\n  <link rel="modulepreload" href="src/old.js?v=00000000">\n</head>';
  const scattered = PAGE.replace('</head>', old);
  const stamped = stampIndexHtml(scattered, versions, ['src/app.js', 'src/b.js']);
  assert.ok(
    stamped.includes(
      [
        '  <link rel="stylesheet" href="styles/base.css?v=22222222">',
        '  <link rel="modulepreload" href="src/app.js?v=11111111">',
        '  <link rel="modulepreload" href="src/b.js?v=44444444">',
        '  <meta name="x">',
        '</head>',
      ].join('\n'),
    ),
    stamped,
  );
});

test('stampIndexHtml zastępuje stare wersje i zachowuje końce wierszy CRLF', () => {
  const old = stampIndexHtml(PAGE, VERSIONS, START).replaceAll('\n', '\r\n');
  const next = new Map(VERSIONS).set('src/app.js', 'aaaaaaaa').set('styles/base.css', 'bbbbbbbb');
  const stamped = stampIndexHtml(old, next, START);
  assert.ok(stamped.includes('"./src/app.js": "./src/app.js?v=aaaaaaaa"'));
  assert.ok(stamped.includes('href="styles/base.css?v=bbbbbbbb"'));
  assert.ok(stamped.includes('href="src/app.js?v=aaaaaaaa"'));
  assert.ok(!stamped.includes('11111111') && !stamped.includes('22222222'));
  assert.equal(stamped.split('\r\n').length, old.split('\r\n').length);
  assert.ok(!/[^\r]\n/.test(stamped));
});

test('staleAssets nazywa nieaktualne, brakujące i zbędne pliki', () => {
  const stamped = stampIndexHtml(PAGE, VERSIONS, START);
  const changed = new Map(VERSIONS).set('src/app.js', 'aaaaaaaa').set('src/new.js', 'cccccccc');
  changed.delete('vendor/lib/lib.mjs');
  assert.deepEqual(staleAssets(stamped, changed, START), [
    'src/app.js: brak aktualnej wersji aaaaaaaa',
    'src/new.js: brak aktualnej wersji cccccccc',
    'vendor/lib/lib.mjs: jest w mapie importów, a takiego pliku nie ma',
  ]);
});

test('staleAssets nazywa moduł, którego brakuje na liście startowej, i ten, na który start już nie czeka', () => {
  const versions = new Map(VERSIONS).set('src/a.js', '44444444').set('src/b.js', '55555555');
  const stamped = stampIndexHtml(PAGE, versions, ['src/a.js', 'src/app.js']);
  assert.deepEqual(staleAssets(stamped, versions, ['src/app.js', 'src/b.js']), [
    'src/b.js: start strony go potrzebuje, a nie ma go na liście modulepreload',
    'src/a.js: jest na liście modulepreload, a start strony go nie potrzebuje',
  ]);
});

test('staleAssets zgłasza styl i skrypt, którym narzędzie nie wpisze wersji', () => {
  const stamped = stampIndexHtml(PAGE, VERSIONS, START);
  const page = stamped.replace(
    '</head>',
    '  <link href="styles/base.css" rel="stylesheet">\n  <script type="module" src="./src/app.js"></script>\n</head>',
  );
  assert.deepEqual(
    staleAssets(page, VERSIONS, START).map((problem) => problem.split(':')[0]),
    ['styles/base.css', './src/app.js'],
  );
});

test('stampIndexHtml odrzuca stronę bez mapy importów albo listy startowej i styl spoza plików strony', () => {
  assert.throws(() => stampIndexHtml('<head></head>', VERSIONS, START), /importmap/);
  assert.throws(() => stampIndexHtml(PAGE.replace(/.*modulepreload.*\n/, ''), VERSIONS, START), /modulepreload/);
  const page = PAGE.replace('styles/base.css', 'styles/brak.css');
  assert.throws(() => stampIndexHtml(page, VERSIONS, START), /styles\/brak\.css/);
});
