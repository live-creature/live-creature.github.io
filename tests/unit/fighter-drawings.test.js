// Testy rysunków przykładowych (E11-02, E16-07): grają nimi boty, więc z każdego oprócz tego z oderwaną ręką musi
// powstać zawodnik, który przechodzi to samo sprawdzenie co rysunek gracza.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDrawing } from '../../src/drawing/strokes.js';
import { drawingOf, FIGHTER_DRAWINGS, line, LONG_NECK, oval } from '../../src/fight/fighter-drawings.js';
import { canFight } from '../../src/fight/fighter-entry.js';

test('z każdego rysunku powstaje zawodnik w limicie tuszu, oprócz tego z oderwaną ręką', () => {
  for (const [name, drawing] of [...Object.entries(FIGHTER_DRAWINGS), ['LONG_NECK', LONG_NECK]]) {
    assert.equal(canFight(drawing), name !== 'detachedArm', name);
  }
});

test('rysunki to poprawne migawki K-1: model kartki przyjmuje je bez zmian', () => {
  for (const [name, snapshot] of Object.entries(FIGHTER_DRAWINGS)) {
    const drawing = createDrawing();
    drawing.load(snapshot);
    assert.deepEqual(drawing.snapshot().strokes, snapshot.strokes, name);
  }
});

test('kreski mają gęstość i drżenie ręki, ale końce co do punktu', () => {
  const points = line(0, 0, 90, 0);
  assert.deepEqual([points.slice(0, 2), points.slice(-2)], [[0, 0], [90, 0]]);
  assert.equal(points.length / 2, 11);
  assert.ok(points.some((value, i) => i % 2 === 1 && value !== 0));
  const circle = oval(100, 100, 50);
  for (let i = 0; i < circle.length; i += 2) assert.ok(Math.abs(Math.hypot(circle[i] - 100, circle[i + 1] - 100) - 50) < 2);
  const { strokes } = drawingOf(['head', circle], ['leg', points, 12]);
  assert.deepEqual(strokes.map(({ id, role, lineWidth }) => [id, role, lineWidth]), [[1, 'head', 9.5], [2, 'leg', 12]]);
});
