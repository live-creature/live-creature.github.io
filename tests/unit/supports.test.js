// Testy punktów podparcia z obrysu (E12-01): skrajne punkty tuszu z przypięciami, grubość kreski, brak powtórzeń.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { outlineSupports } from '../../src/creature/physics/supports.js';

// Kwadrat 100 × 100 z punktem w środku; przypięcia do pionowej osi x = 50.
const CORNERS = { lineWidth: 10, points: [0, 0, 100, 0, 100, 100, 0, 100], pins: [0, 50, 0, -50, 1, -50, 1, 50] };
const INSIDE = { lineWidth: 4, points: [50, 50], pins: [0.5, 0] };

test('podparciem są rogi rysunku, każdy raz, a punkt w środku nie', () => {
  const supports = outlineSupports([INSIDE, CORNERS], { directions: 16, bands: 0 });
  assert.deepEqual(
    supports.map(({ s, d }) => `${s}/${d}`).sort(),
    ['0/-50', '0/50', '1/-50', '1/50'],
  );
  assert.ok(supports.every(({ radius }) => radius === 5), 'promień to połowa grubości kreski');
});

test('gruba kreska wystaje dalej niż cienka o tym samym położeniu', () => {
  const thin = { lineWidth: 2, points: [0, 100], pins: [1, 1] };
  const thick = { lineWidth: 20, points: [0, 95], pins: [0.9, 2] };
  const [lowest] = outlineSupports([thin, thick], { directions: 4, bands: 0 }).filter(({ s }) => s === 0.9);
  assert.equal(lowest.radius, 10);
});

test('rysunek z samej kropki ma jedno podparcie, a bez tuszu — żadnego', () => {
  assert.equal(outlineSupports([INSIDE], { directions: 16, bands: 8 }).length, 1);
  assert.deepEqual(outlineSupports([], { directions: 16, bands: 8 }), []);
});

test('pasma wzdłuż osi: środkowa noga jest podparciem, choć skrajne sięgają tak samo nisko', () => {
  // Trzy nogi pod poziomą osią: w dół sięgają równo, więc w kierunkach wygrywa tylko jedna z nich.
  const legs = [0.1, 0.5, 0.9].map((s) => ({ lineWidth: 2, points: [100 * s, 0, 100 * s, 40], pins: [s, 0, s, 40] }));
  const feet = (options) => outlineSupports(legs, options).filter(({ d }) => d === 40).map(({ s }) => s);
  assert.equal(feet({ directions: 16, bands: 0 }).includes(0.5), false);
  assert.deepEqual(feet({ directions: 16, bands: 10 }).sort(), [0.1, 0.5, 0.9]);
});
