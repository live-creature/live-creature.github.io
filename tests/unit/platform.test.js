// Testy geometrii podłoża (E12-02, E12-05): pokój z podłogą, sufitem i ścianami; platforma: koło nad górą, przy ścianie i przy narożniku, wejście do bloku ze strony, z której
// przyszło, oraz odcinek ciała oparty o narożnik — z obu stron i w obu kolejnościach końców.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { touchCeiling, touchCorner, touchPlatform, touchRoom } from '../../src/creature/physics/platform.js';

const PLATFORM = Object.freeze({ y: 0, minX: -100, maxX: 100 });
const FLOOR = Object.freeze({ y: 0, minX: -Infinity, maxX: Infinity });
const near = (value, expected, what) => assert.ok(Math.abs(value - expected) < 1e-9, `${what}: ${value}, oczekiwane ${expected}`);

function circle(platform, x, y, radius, earlier = [x, y]) {
  const out = {};
  touchPlatform(platform, x, y, radius, ...earlier, out);
  return out;
}
function bone(side, a, b, radius = 5) {
  const out = {};
  return touchCorner(PLATFORM, side, ...a, ...b, radius, radius, out) ? out : null;
}
function expect(touch, gap, normalX, normalY, what) {
  near(touch.gap, gap, `${what}: odległość`);
  near(touch.normalX, normalX, `${what}: kierunek x`);
  near(touch.normalY, normalY, `${what}: kierunek y`);
}

test('koło nad górą, w górze i na podłodze bez krawędzi: wypycha w górę', () => {
  expect(circle(PLATFORM, 20, -30, 10), 20, 0, -1, 'nad platformą');
  expect(circle(PLATFORM, 20, -4, 10), -6, 0, -1, 'zagłębione w górze');
  expect(circle(FLOOR, 1e6, -4, 10), -6, 0, -1, 'podłoga bez końca');
});

test('koło obok bloku: ściana wypycha w bok, a narożnik po skosie — bez skoku kierunku', () => {
  expect(circle(PLATFORM, -120, 50, 10), 10, -1, 0, 'lewa ściana');
  expect(circle(PLATFORM, 104, 50, 10), -6, 1, 0, 'prawa ściana');
  expect(circle(PLATFORM, 103, -4, 10), -5, 0.6, -0.8, 'prawy narożnik');
  expect(circle(PLATFORM, -103, -4, 10), -5, -0.6, -0.8, 'lewy narożnik');
  const [above, beside] = [circle(PLATFORM, 100 + 1e-7, -4, 10), circle(PLATFORM, 104, -1e-7, 10)];
  assert.ok(above.normalY < -0.999 && beside.normalX > 0.999, 'narożnik przechodzi płynnie w górę i w ścianę');
});

test('środek w bloku: wychodzi tą stroną, którą wszedł, a nie najbliższą ścianą', () => {
  expect(circle(PLATFORM, 97, 12, 5, [97, -8]), -17, 0, -1, 'spadł z góry tuż przy krawędzi');
  expect(circle(PLATFORM, 90, 3, 5, [110, 20]), -15, 1, 0, 'wleciał z boku tuż pod górą');
  expect(circle(PLATFORM, 95, 2, 5, [105, -10]), -7, 0, -1, 'przeleciał po skosie nad narożnikiem');
  expect(circle(PLATFORM, -95, 30, 5, [-105, 10]), -10, -1, 0, 'wleciał lewą ścianą');
  expect(circle(PLATFORM, 0, 5, 5, [0, 6]), -10, 0, -1, 'był już w środku: najkrótsza droga w górę');
  expect(circle(PLATFORM, -98, 60, 5, [-98, 60]), -7, -1, 0, 'był już w środku: najkrótsza droga w bok');
});

test('odcinek przed narożnikiem: opiera się, dopiero gdy brzeg dosięgnie narożnika', () => {
  const s = Math.SQRT1_2;
  // Odcinek po skosie 45° w odległości 8 od prawego narożnika.
  const shift = 8 * s;
  const touch = bone(1, [60 + shift, -40 - shift], [140 + shift, 40 - shift]);
  expect(touch, 3, s, -s, 'prawy narożnik');
  near(touch.along, 0.5, 'miejsce na odcinku');
});

test('narożnik po drugiej stronie odcinka: wypycha na zewnątrz, w obu kolejnościach końców i po obu stronach', () => {
  const s = Math.SQRT1_2;
  for (const side of [1, -1]) {
    const a = [side * (60 - 8 * s), -40 + 8 * s];
    const b = [side * (140 - 8 * s), 40 + 8 * s];
    for (const [from, to] of [[a, b], [b, a]]) expect(bone(side, from, to), -13, side * s, -s, `strona ${side}`);
  }
});

test('narożnik dokładnie na osi odcinka: kierunek w górę i na zewnątrz, a nie NaN', () => {
  const s = Math.SQRT1_2;
  for (const side of [1, -1]) {
    const [a, b] = [[side * 60, -40], [side * 140, 40]];
    for (const [from, to] of [[a, b], [b, a]]) expect(bone(side, from, to), -5, side * s, -s, `strona ${side}`);
  }
  expect(bone(-1, [-100, -40], [-100, 40]), -5, -1, 0, 'odcinek wzdłuż ściany');
});

test('gdy najbliżej narożnika jest koniec odcinka albo odcinek jest punktem, styk należy do koła węzła', () => {
  assert.equal(bone(1, [120, -60], [200, -90]), null);
  assert.equal(bone(1, [0, -20], [60, -20]), null);
  assert.equal(bone(1, [101, -1], [101, -1]), null);
});

test('pokój: w pionie bliższe z podłogi i sufitu, w poziomie bliższa ściana; w rogu oba naraz', () => {
  const room = { minX: -100, minY: -80, maxX: 100, maxY: 0 };
  const inRoom = (vertical, x, y, radius = 10) => {
    const out = {};
    touchRoom(room, vertical, x, y, radius, out);
    return out;
  };
  expect(inRoom(true, 0, -30), 20, 0, -1, 'nad podłogą');
  expect(inRoom(true, 0, 5), -15, 0, -1, 'pod podłogą');
  expect(inRoom(true, 0, -75), -5, 0, 1, 'w suficie');
  expect(inRoom(false, -95, -30), -5, 1, 0, 'w lewej ścianie');
  expect(inRoom(false, 60, -30), 30, -1, 0, 'przed prawą ścianą');
  expect(inRoom(true, 96, -4), -6, 0, -1, 'róg: podłoga');
  expect(inRoom(false, 96, -4), -6, -1, 0, 'róg: ściana');
  const ceiling = {};
  touchCeiling(room, -75, 10, ceiling);
  expect(ceiling, -5, 0, 1, 'sam sufit');
  touchCeiling(room, 5, 10, ceiling);
  expect(ceiling, 75, 0, 1, 'sam sufit: pod podłogą nic nie wypycha');
});
