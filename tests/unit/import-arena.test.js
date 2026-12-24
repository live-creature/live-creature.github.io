// Testy narzędzia tools/import-arena.mjs (E19-07): co z pliku SVG trafia do gry, co z niego wypada i że nic nie znika po cichu.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readArena } from '../../tools/import-arena.mjs';

const svg = (groups, { viewBox = '0 0 800 450' } = {}) => `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="450" viewBox="${viewBox}">
<title>Próba</title>
<metadata><c:x xmlns:c="http://c2pa.org/manifest">śmieci <g></c:x></metadata>
${groups}
</svg>`;
const SHEET = '<g id="kartka"><path fill="#FFFFFF" d="M0 0H800V450H0Z"/><path fill="none" stroke="#CCDDEE" stroke-width="2" d="M0 1H800M0 51H800M1 0V450M51 0V450"/></g>';
// Wzór nakładki: podpis 60 × 20 i dwa znaki co 40 px; u gracza 1 pierwszy znak to wygrana runda, z ptaszkiem w środku.
const mark = (x, color, fill = 'none') => `<path fill="${fill}" stroke="${color}" stroke-width="4" d="M${x - 15} 80L${x} 65L${x + 15} 80L${x} 95Z"/>`;
const NAMES = `<g id="napis-gracz-1"><path fill="#1F3FA8" d="M100 40H160V60Q130 60 100 60Z"/>${mark(110, '#1F3FA8', '#1F3FA8')}<path fill="none" stroke="#FFFFFF" d="M104 80L110 86L118 74"/>${mark(150, '#1F3FA8')}</g>
<g id="napis-gracz-2"><path fill="#C92A2A" d="M300 44H380V64H300Z"/>${mark(320, '#C92A2A')}${mark(360, '#C92A2A')}</g>`;
const FLOOR = `${NAMES}<g id="podloga"><path fill="#FFE53B" stroke="#1B2030" stroke-width="8" stroke-linecap="round" d="M 100 300 L 700 300 L 700 330 Z"/></g>`;

test('rysunek areny: papier, kratka i margines jako liczby, a reszta kształtów w kolejności z pliku', () => {
  const drawing = readArena('proba', svg(`${SHEET}
<g id="margines"><path stroke="#E2606C" stroke-width="4" d="M 740 0 L 740 450"/></g>
<g id="chmurka"><path fill="none" stroke="#8FA9DC" stroke-width="4" stroke-dasharray="14 7" d="M10.5 20Q30 40 50 20"/></g>
${FLOOR}`));
  const { score, ...picture } = drawing;
  assert.deepEqual(picture, {
    name: 'proba',
    width: 800,
    height: 450,
    paper: '#ffffff',
    grid: { from: 1, step: 50, width: 2, color: '#ccddee' },
    margin: { x: 740, width: 4, color: '#e2606c' },
    shapes: [
      { d: 'M10.5 20Q30 40 50 20', stroke: '#8fa9dc', width: 4, dash: [14, 7] },
      { d: 'M 100 300 L 700 300 L 700 330 Z', fill: '#ffe53b', stroke: '#1b2030', width: 8 },
    ],
  });
  assert.equal(readArena('proba', svg(SHEET + FLOOR)).margin, null, 'margines nie jest konieczny');
  const plain = SHEET.replace(/<path fill="none".*?\/>/, '');
  assert.equal(readArena('proba', svg(plain + FLOOR)).grid, null, 'kratka też nie');
});

test('wzór nakładki z punktami: miejsca, kolory i wygląd znaków z pliku, a na rysunek areny nie trafia', () => {
  const { score, shapes } = readArena('proba', svg(SHEET + FLOOR));
  assert.equal(shapes.length, 1, 'sama podłoga');
  const outline = (x) => `M${x - 15} 80L${x} 65L${x + 15} 80L${x} 95Z`;
  assert.deepEqual(score, {
    size: 24,
    step: 40,
    players: [
      { color: '#1f3fa8', x: 130, nameY: 50, marksY: 80 },
      { color: '#c92a2a', x: 340, nameY: 54, marksY: 80 },
    ],
    clock: { x: 235, y: 80 },
    won: {
      box: [90, 60, 40, 40],
      shapes: [{ d: outline(110), fill: 'currentColor', stroke: 'currentColor', width: 4 }, { d: 'M104 80L110 86L118 74', stroke: '#ffffff', width: 1 }],
    },
    empty: { box: [130, 60, 40, 40], shapes: [{ d: outline(150), stroke: 'currentColor', width: 4 }] },
  });
});

test('czego narzędzie nie umie, to błąd z nazwą areny, a nie brak na rysunku', () => {
  const wrong = {
    'inny element': [SHEET + FLOOR + '<circle r="4"/>', /proba: nieznany element <circle>/],
    'przesunięta grupa': [SHEET + FLOOR.replace('id="podloga"', 'id="podloga" transform="scale(2)"'), /atrybuty poza identyfikatorem/],
    'nieznany atrybut': [SHEET + FLOOR.replace('stroke-linecap', 'opacity'), /nieznany atrybut opacity/],
    'grupa bez nazwy': [`${SHEET}<g><path d="M1 1H2"/></g>`, /bez identyfikatora/],
    'grupa w grupie': [`${SHEET}<g id="a"><g id="b"></g></g>`, /grupa w grupie/],
    'zły kolor': [SHEET + FLOOR.replace('#FFE53B', 'red'), /kolor red/],
    'zła ścieżka': [SHEET + FLOOR.replace('M 100', 'url(x) 100'), /zła ścieżka/],
    'brak kartki': [FLOOR, /brak grupy „kartka”/],
    'kratka z jedną linią': [SHEET.replace('M0 51H800', '') + FLOOR, /linie kratki/],
    'sama kartka': [SHEET, /pusty rysunek/],
    'brak nakładki': [SHEET + FLOOR.replace('napis-gracz-2', 'napis-drugi'), /brak grupy „napis-gracz-2”/],
    'jeden znak': [SHEET + FLOOR.replace(mark(360, '#C92A2A'), ''), /„napis-gracz-2” to podpis i za nim znaki/],
    'ścieżka bez wypełnienia, w SVG czarna': [SHEET + FLOOR.replace('fill="#FFE53B" ', ''), /ścieżka bez „fill”/],
    'apostrofy zamiast cudzysłowów': [SHEET + FLOOR.replace('fill="#FFE53B"', "fill='#FFE53B'"), /proba: nieczytelny znacznik <path fill='#FFE53B'/],
    'wzór ze skrótem': [SHEET + FLOOR.replace('M100 40H160', 'M100 40h60'), /polecenie ścieżki h/],
  };
  for (const [name, [groups, message]] of Object.entries(wrong)) assert.throws(() => readArena('proba', svg(groups)), message, name);
  assert.throws(() => readArena('proba', svg(SHEET + FLOOR, { viewBox: '10 0 800 450' })), /viewBox/);
  for (const name of ['Arena-2', 'arena_2', '2']) assert.throws(() => readArena(name, svg(SHEET + FLOOR)), /nazwa pliku/, name);
  const commented = `<?xml version="1.0"?>${svg(`${SHEET}<!-- <g id="stara"><path d="M1 1H2"/></g> -->${FLOOR}`)}`;
  assert.equal(readArena('proba', commented).shapes.length, 1, 'komentarz i nagłówek nie są rysunkiem');
});
