import { test } from 'node:test';
import assert from 'node:assert/strict';
import { APP_CONFIG } from '../../src/config/app-config.js';
import { createHistory } from '../../src/drawing/history.js';
import { createInkPen, isInk, strokeInk } from '../../src/drawing/ink.js';
import { createDrawing } from '../../src/drawing/strokes.js';
import { FIGHTER_DRAWINGS, LONG_NECK } from '../../src/fight/fighter-drawings.js';
import { BALANCE_DRAWINGS } from './balance-drawings.js';

const { maxStrokes, penLineWidths } = APP_CONFIG.drawing;
const LIMIT = 1000;

/** Rysunek z piórem o limicie LIMIT; log.levels — kolejne poziomy tuszu, log.empty — ile razy tusz przerwał pióro. */
function setup({ drawing = createDrawing({ width: 1000, height: 1000 }), limit = LIMIT } = {}) {
  const log = { levels: [], empty: 0 };
  const pen = createInkPen(drawing, {
    limit,
    onLevel: (level) => log.levels.push(level),
    onEmpty: () => {
      log.empty += 1;
    },
  });
  return { drawing, pen, log, level: () => log.levels.at(-1) };
}

/** Kreska jak z wejścia wskaźnika: początek, kolejne punkty i puszczenie, bez patrzenia na odpowiedzi pióra. */
function draw(pen, points, lineWidth = 10) {
  const id = pen.beginStroke(points[0], points[1], { lineWidth });
  if (id === null) return null;
  for (let i = 2; i < points.length; i += 2) pen.addPoint(id, points[i], points[i + 1]);
  pen.endStroke(id);
  return id;
}

const inkOf = (drawing) => drawing.strokes.reduce((sum, stroke) => sum + strokeInk(stroke), 0);
const near = (got, want, message) => assert.ok(Math.abs(got - want) < 1e-9, `${message}: ${got} zamiast ${want}`);

test('tusz kreski to jej długość, a kropki — średnica; grubość kreski nic nie kosztuje', () => {
  assert.equal(strokeInk({ points: [0, 0, 30, 40, 30, 140], lineWidth: 7 }), 150);
  assert.equal(strokeInk({ points: [0, 0, 30, 40, 30, 140], lineWidth: 12 }), 150);
  assert.equal(strokeInk({ points: [500, 500], lineWidth: 9.5 }), 9.5);
  assert.equal(strokeInk({ points: [500, 500, 500, 500, 500, 500], lineWidth: 40 }), 40, 'kropka z kilku punktów w jednym miejscu');
});

test('znak gotowego oka nie jest tuszem postaci, a każda inna kreska jest — także własne oko (D-34)', () => {
  assert.equal(isInk({ role: APP_CONFIG.eyeSpotRole }), false);
  for (const role of [undefined, 'eye', 'head', 'nieznana']) assert.equal(isInk({ role }), true, String(role));
});

test('gotowe oko nic nie kosztuje: ani w sumie tuszu, ani na mierniku, a stawia się je także bez tuszu', () => {
  const { drawing, pen, log, level } = setup();
  const role = APP_CONFIG.eyeSpotRole;
  assert.equal(strokeInk({ points: [0, 0, 300, 400], lineWidth: 10, role }), 0);
  assert.equal(strokeInk({ points: [5, 5], lineWidth: 10, role }), 0);
  draw(pen, [0, 0, 1000, 0, 1000, 1000]); // cały tusz
  const used = level();
  const id = pen.beginStroke(200, 200, { lineWidth: 10, role });
  assert.notEqual(id, null);
  assert.equal(pen.addPoint(id, 400, 200), true);
  assert.equal(pen.addPoint(id, 400, 600), true, 'kreska znaku nie jest skracana');
  assert.equal(pen.endStroke(id), true);
  assert.deepEqual(drawing.getStroke(id).points, [200, 200, 400, 200, 400, 600]);
  assert.deepEqual([level(), log.empty], [used, 1], 'jedyny brak tuszu to ten z pierwszej kreski');
  drawing.removeStroke(id);
  assert.equal(level(), used, 'zdjęte oko nie oddaje tuszu, którego nie zużyło');
});

test('poziom zaczyna się od pełnego i spada z długością kresek, już w trakcie rysowania', () => {
  const { pen, log } = setup();
  assert.deepEqual(log.levels, [1]);
  const id = pen.beginStroke(100, 100, { lineWidth: 10 });
  pen.addPoint(id, 100, 300);
  pen.addPoint(id, 400, 300);
  pen.endStroke(id);
  assert.deepEqual(log.levels, [1, 0.99, 0.8, 0.5], 'kropka, a potem długość kreski zamiast kropki');
  assert.equal(log.empty, 0);
});

test('kreska dłuższa niż zapas kończy się w miejscu, w którym zabrakło tuszu', () => {
  const { drawing, pen, log, level } = setup();
  const ends = [];
  drawing.subscribe((change) => change.type === 'stroke-end' && ends.push(change.id));
  draw(pen, [100, 100, 100, 700]);
  const id = pen.beginStroke(200, 100, { lineWidth: 10 });
  assert.equal(pen.addPoint(id, 900, 100), false);
  // Palec jest jeszcze na kartce, a kreska jest już skończona i powód podany.
  assert.deepEqual(ends, [1, id]);
  assert.equal(log.empty, 1);
  const { points } = drawing.getStroke(id);
  assert.ok(points[2] > 599.7 && points[2] <= 600, `koniec w ${points[2]}`);
  assert.equal(points[3], 100);
  assert.ok(level() >= 0 && level() < 0.001);
  // Dalszy ruch tego samego palca i puszczenie niczego już nie zmieniają ani nie powtarzają.
  assert.equal(pen.addPoint(id, 100, 900), false);
  assert.equal(pen.endStroke(id), false);
  assert.deepEqual([points.length, ends.length, log.empty], [4, 2, 1]);
});

test('bez tuszu nowa kreska nie powstaje i za każdym razem słychać dlaczego', () => {
  const { drawing, pen, log } = setup();
  draw(pen, [0, 0, 1000, 0, 1000, 1000]);
  assert.equal(log.empty, 1);
  assert.equal(draw(pen, [500, 500, 600, 600]), null);
  assert.equal(draw(pen, [500, 500]), null);
  assert.equal(log.empty, 3);
  assert.equal(drawing.strokes.length, 1);
});

test('zużycie nigdy nie przekracza limitu — także po zaokrągleniu ukośnych i drobnych odcinków', () => {
  for (let turn = 0; turn < 360; turn += 7) {
    const { drawing, pen, log } = setup();
    const angle = (turn * Math.PI) / 180;
    // Spirala z drobnych kroków: ucina ją limit pod innym kątem w każdym obrocie pętli.
    const points = [];
    for (let i = 0; i < 400; i += 1) {
      const r = 20 + i;
      points.push(500 + r * Math.cos(angle + i / 9), 500 + r * Math.sin(angle + i / 9));
    }
    draw(pen, points);
    assert.equal(log.empty, 1);
    const ink = inkOf(drawing);
    assert.ok(ink <= LIMIT && ink > LIMIT - 0.5, `obrót ${turn}°: ${ink}`);
  }
});

test('palec za krawędzią kartki nie zużywa tuszu', () => {
  const { drawing, pen, log } = setup();
  const id = draw(pen, [500, 500, 5000, 500, 5000, 501, 9000, 501]);
  assert.deepEqual(drawing.getStroke(id).points, [500, 500, 1000, 500, 1000, 501]);
  assert.equal(log.empty, 0);
});

test('gumka i „Cofnij” działają bez tuszu i go oddają', () => {
  const { drawing, pen, log, level } = setup();
  const history = createHistory(drawing, { radius: 40 });
  draw(pen, [100, 100, 100, 600]);
  draw(pen, [300, 100, 300, 900]); // ucięta po 500 jednostkach
  const full = inkOf(drawing);
  assert.equal(log.empty, 1);
  history.eraseAlong([100, 300, 100, 300]);
  history.endErase();
  // Znika tusz pod gumką i pod zaokrąglonymi końcami kawałków: 2 × (promień + pół grubości).
  near(inkOf(drawing), full - 90, 'po starciu');
  near(level(), (LIMIT - full + 90) / LIMIT, 'poziom po starciu');
  // Oddany tusz można wyrysować, a cofanie wraca do kartki pełnej po brzegi.
  draw(pen, [600, 100, 600, 500]);
  assert.equal(log.empty, 2);
  assert.equal(history.undo(), true);
  assert.equal(history.undo(), true);
  near(inkOf(drawing), full, 'po cofnięciu starcia');
  near(level(), (LIMIT - full) / LIMIT, 'poziom po cofnięciu starcia');
  history.undo();
  history.undo();
  assert.equal(level(), 1);
});

test('usunięcie wszystkich kresek daje dokładnie pełny tusz, bez resztek zaokrągleń', () => {
  const { drawing, pen, level } = setup();
  const ids = [];
  for (let i = 0; i < 12; i += 1) ids.push(draw(pen, [100, 100, 107 + i * 3, 113 + i * 7]));
  for (const id of ids) drawing.removeStroke(id); // w kolejności rysowania, a nie od końca
  assert.equal(level(), 1);
});

test('wyczyszczenie oddaje cały tusz, a wczytany rysunek go zużywa', () => {
  const { drawing, pen, level } = setup();
  draw(pen, [100, 100, 100, 350]);
  const saved = drawing.snapshot();
  drawing.clear();
  assert.equal(level(), 1);
  drawing.load(saved);
  assert.equal(level(), 0.75);
  // Rysunek wczytany, zanim powstało pióro (odświeżenie strony).
  assert.deepEqual(setup({ drawing }).log.levels, [0.75]);
});

test('rysunek ponad limit (np. po jego zmniejszeniu) ma zero tuszu, a nie mniej niż zero', () => {
  const drawing = createDrawing({ width: 1000, height: 1000 });
  draw(drawing, [0, 0, 1000, 0, 1000, 900]);
  const { pen, log, level } = setup({ drawing });
  assert.equal(level(), 0);
  assert.equal(draw(pen, [500, 500]), null);
  assert.equal(log.empty, 1);
});

test('pióro podaje kartkę i rolę modelu, a nieprawidłowy punkt odrzuca tak jak model', () => {
  const { drawing, pen, log } = setup();
  drawing.setSheet({ width: 1000, height: 1500 });
  assert.deepEqual([pen.width, pen.height], [1000, 1500]);
  const id = pen.beginStroke(10, 10, { lineWidth: 12, role: 'arm' });
  assert.equal(drawing.getStroke(id).role, 'arm');
  assert.equal(pen.addPoint(id, NaN, 20), false);
  assert.equal(pen.addPoint(id, 10, 20), true);
  assert.equal(pen.endStroke(id), true);
  assert.equal(pen.beginStroke(NaN, 10), null);
  assert.equal(pen.addPoint(999, 10, 20), false);
  assert.equal(log.empty, 0);
});

test('po zniknięciu kartki pióro nie śledzi już rysunku', () => {
  const { drawing, pen, log } = setup();
  pen.destroy();
  draw(drawing, [0, 0, 500, 0]);
  assert.deepEqual(log.levels, [1]);
});

test('wspólny limit mieści każdy rysunek testowy, także powiększony na całą kartkę telefonu', () => {
  for (const [name, { strokes }] of Object.entries({ ...FIGHTER_DRAWINGS, LONG_NECK })) {
    const xs = strokes.flatMap(({ points }) => points.filter((_, i) => i % 2 === 0));
    const ys = strokes.flatMap(({ points }) => points.filter((_, i) => i % 2 === 1));
    const width = Math.max(...xs) - Math.min(...xs);
    const height = Math.max(...ys) - Math.min(...ys);
    const ink = strokes.reduce((sum, stroke) => sum + strokeInk(stroke), 0);
    // Najwyższa i najszersza kartka (D-14), z marginesem 30 jednostek z każdej strony.
    for (const [sheetWidth, sheetHeight] of [[1000, 2000], [2000, 1000]]) {
      const scale = Math.min((sheetWidth - 60) / width, (sheetHeight - 60) / height);
      assert.ok(ink * scale < APP_CONFIG.fighterInkLimit, `${name}: ${Math.round(ink * scale)} na kartce ${sheetWidth}×${sheetHeight}`);
    }
  }
});

test('skrajne rysunki turnieju balansu gracz też zmieściłby w limicie (E18-02)', () => {
  for (const [name, drawing] of Object.entries(BALANCE_DRAWINGS)) assert.ok(inkOf(drawing) < APP_CONFIG.fighterInkLimit, `${name}: ${Math.round(inkOf(drawing))}`);
});

test('tusz kończy się przed cichym limitem kresek (K-1), więc kartka zawsze mówi, dlaczego nie rysuje', () => {
  assert.ok(APP_CONFIG.fighterInkLimit / Math.min(...Object.values(penLineWidths)) < maxStrokes);
});
