// Testy geometrii dymka (E20-09, D-47): dymek stoi nad głową, lekko z boku, nie zasłania stworka i nie skacze ze strony na
// stronę, a kontur jest zamknięty, zawsze ten sam dla tego samego dymka i ma ogonek w stronę głowy.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { APP_CONFIG } from '../../src/config/app-config.js';
import { createBubblePlace, createOutline } from '../../src/ui/speech-geometry.js';

const { edge, gap, tail, maxTail, returnS } = APP_CONFIG.speech.place;
const FRAME_S = 1 / 60;
const WIDTH = 200;
const HEIGHT = 60;

/** Głowa jak z silnika (creature/head.js) nad tuszem z podanych punktów; twarz 20 px pod czubkiem. */
function headAt(x, y, { ink = [], width = 700, height = 400 } = {}) {
  const points = [[x, y], [x - 20, y + 20], [x + 20, y + 20], [x, y + 40], [x, y + 150], ...ink];
  const most = (values, better) => (values.length === 0 ? NaN : values.reduce((a, b) => (better(b, a) ? b : a)));
  return {
    x,
    y,
    faceX: x,
    faceY: y + 20,
    width,
    height,
    inkTop: (from, to) => most(points.filter(([px]) => px >= from && px <= to).map(([, py]) => py), (a, b) => a < b),
    inkSide: (from, to, side) => most(points.filter(([, py]) => py >= from && py <= to).map(([px]) => px), (a, b) => (side > 0 ? a > b : a < b)),
    points,
  };
}

function find(place, head, { width = WIDTH, height = HEIGHT, seconds = FRAME_S } = {}) {
  const spot = { x: NaN, y: NaN, tipX: NaN, tipY: NaN };
  place.find(head, width, height, seconds, spot);
  for (const [key, value] of Object.entries(spot)) assert.ok(Number.isFinite(value), key);
  assert.ok(spot.x >= edge && spot.y >= edge && spot.x + width <= head.width - edge, `poza sceną: ${JSON.stringify(spot)}`);
  return spot;
}
const covers = (spot, [x, y], width = WIDTH, height = HEIGHT) => x > spot.x && x < spot.x + width && y > spot.y && y < spot.y + height;

test('dymek stoi nad głową, lekko z boku: większa część z prawej, a ogonek sięga głowy', () => {
  const head = headAt(350, 200);
  const spot = find(createBubblePlace(), head);
  assert.ok(spot.x < head.x && spot.x + WIDTH > head.x, 'dymek jest nad głową');
  const share = (head.x - spot.x) / WIDTH;
  assert.ok(share > 0.1 && share < 0.35, `z lewej strony głowy zostaje ${share}: nie na środku i nie obok`);
  assert.ok(Math.abs(spot.y + HEIGHT + tail + gap - head.y) < 1e-9);
  assert.ok(Math.abs(spot.tipX - head.x) < 10 && Math.abs(spot.tipY - (head.y - gap)) < 1e-9);
});

test('przy prawej krawędzi dymek staje z lewej, a na granicy nie skacze tam i z powrotem', () => {
  const place = createBubblePlace();
  assert.ok(find(place, headAt(660, 200)).x + WIDTH / 2 < 660);
  for (const start of [500, 600]) {
    const other = createBubblePlace();
    const chosen = Math.sign(find(other, headAt(start, 200)).x + WIDTH / 2 - start);
    for (let i = 0; i < 600; i += 1) {
      // Stworek drepcze w miejscu, w którym z prawej akurat zaczyna brakować miejsca.
      const x = 535 + 10 * Math.sin(i / 7);
      assert.equal(Math.sign(find(other, headAt(x, 200)).x + WIDTH / 2 - x), chosen, `klatka ${i}`);
    }
  }
  // Kto przejdzie całą scenę, ma dymek raz z jednej, raz z drugiej strony — ale każdą zmianę tylko raz.
  const walker = createBubblePlace();
  const sides = [];
  for (let x = 40; x <= 660; x += 2) sides.push(find(walker, headAt(x, 200)).x + WIDTH / 2 > x ? 1 : -1);
  for (let x = 660; x >= 40; x -= 2) sides.push(find(walker, headAt(x, 200)).x + WIDTH / 2 > x ? 1 : -1);
  assert.equal(sides.filter((side, i) => i > 0 && side !== sides[i - 1]).length, 2);
});

test('uniesiona ręka: dymek staje nad nią, a nie na niej', () => {
  const hand = [430, 150];
  const head = headAt(350, 200, { ink: [hand] });
  const spot = find(createBubblePlace(), head);
  assert.ok(!covers(spot, hand));
  assert.ok(spot.y + HEIGHT <= hand[1] - gap);
});

test('gdy nad głową brakuje miejsca, dymek staje obok przy górnym brzegu: nie zasłania tuszu, a ogonek celuje w głowę', () => {
  for (const y of [10, 40, 75]) {
    for (const x of [120, 350, 600]) {
      const head = headAt(x, y, { ink: [[x + 45, y + 30], [x - 45, y + 30]] });
      const spot = find(createBubblePlace(), head);
      assert.equal(spot.y, edge);
      for (const point of head.points) assert.ok(!covers(spot, point), `głowa (${x}, ${y}): dymek ${JSON.stringify(spot)} zasłania ${point}`);
      const side = spot.x > x ? 1 : -1;
      const base = side > 0 ? spot.x : spot.x + WIDTH;
      assert.ok((base - spot.tipX) * side > 5, 'jest miejsce na ogonek');
      assert.ok((spot.tipX - x) * side >= 0 && Math.abs(spot.tipX - x) < 60, 'koniec ogonka przy głowie, od strony dymka');
      assert.ok(spot.tipY >= y - gap - 1e-9 && spot.tipY <= y + 40);
    }
  }
});

test('stworek skacze pod górny brzeg: dymek zostaje obok, a nad głowę wraca dopiero, gdy miejsce jest tam przez chwilę', () => {
  const place = createBubblePlace();
  const beside = (spot) => spot.y === edge;
  assert.ok(!beside(find(place, headAt(350, 200))));
  assert.ok(beside(find(place, headAt(350, 60))));
  // Skoki co pół sekundy: na dole miejsce jest, ale nie na tyle długo.
  for (let i = 0; i < 240; i += 1) assert.ok(beside(find(place, headAt(350, i % 30 < 15 ? 200 : 60))), `klatka ${i}`);
  let frames = 0;
  while (beside(find(place, headAt(350, 200)))) frames += 1;
  assert.ok(Math.abs(frames * FRAME_S - returnS) < 0.1, `wrócił po ${frames * FRAME_S} s`);
});

test('następny dymek szuka miejsca nad głową od nowa, ale po tej samej stronie; nowa wiadomość wybiera stronę od nowa', () => {
  const place = createBubblePlace();
  assert.ok(find(place, headAt(660, 60)).x + WIDTH < 660, 'z lewej, obok głowy');
  place.renew();
  const next = find(place, headAt(300, 90), { width: 60, height: 40 });
  assert.ok(next.y > edge, 'krótki mieści się nad głową');
  assert.ok(next.x + 30 < 300, 'strona została');
  place.forget();
  assert.ok(find(place, headAt(300, 90), { width: 60, height: 40 }).x + 30 > 300);
});

test('scena węższa niż dymek: dymek przy lewym brzegu, bez wyjątku', () => {
  const spot = { x: 0, y: 0, tipX: 0, tipY: 0 };
  createBubblePlace().find(headAt(60, 200, { width: 120 }), WIDTH, HEIGHT, 0, spot);
  assert.equal(spot.x, edge);
});

// --- kontur ---

const numbers = (path) => path.match(/-?\d+(\.\d+)?/g).map(Number);
const pointsOf = (path) => {
  const all = numbers(path);
  return Array.from({ length: all.length / 2 }, (_, i) => [all[2 * i], all[2 * i + 1]]);
};

test('kontur to jedna zamknięta krzywa blisko prostokąta, trochę nierówna i zawsze ta sama dla tego samego dymka', () => {
  for (const [width, height] of [[44, 42], [200, 60], [264, 130]]) {
    const path = createOutline(width, height, 7)(NaN, NaN);
    assert.match(path, /^M[^MZ]+Z$/);
    assert.equal(path, createOutline(width, height, 7)(NaN, NaN));
    assert.notEqual(path, createOutline(width, height, 8)(NaN, NaN), 'każdy dymek ma swoje nierówności');
    const points = pointsOf(path);
    const push = points.map(([x, y]) => Math.max(-x, x - width, -y, y - height));
    assert.ok(Math.max(...push) > 0.3 && Math.max(...push) <= 1.7, `najdalej na zewnątrz ${Math.max(...push)} px`);
    for (const [x, y] of points) assert.ok(x > -2 && x < width + 2 && y > -2 && y < height + 2);
    assert.ok(Math.min(...points.map(([x, y]) => Math.min(x, y, width - x, height - y))) > -2);
  }
});

test('ogonek kończy się przy głowie z każdej strony dymka, a za daleką głową sięga tylko swojej długości', () => {
  const outline = createOutline(WIDTH, HEIGHT, 3);
  for (const [tipX, tipY] of [[40, HEIGHT + 18], [150, HEIGHT + 30], [-18, 30], [WIDTH + 18, 25], [90, -20], [-14, HEIGHT + 14]]) {
    const near = pointsOf(outline(tipX, tipY)).reduce((best, [x, y]) => Math.min(best, Math.hypot(x - tipX, y - tipY)), Infinity);
    assert.ok(near < 0.1, `koniec (${tipX}, ${tipY}) — najbliższy punkt ${near} px dalej`);
  }
  const lowest = Math.max(...pointsOf(outline(60, HEIGHT + 300)).map(([, y]) => y));
  assert.ok(Math.abs(lowest - HEIGHT - maxTail) < 1, `ogonek ${lowest - HEIGHT} px`);
});

test('głowa pod dymkiem albo zbyt blisko: dymek bez ogonka', () => {
  const outline = createOutline(WIDTH, HEIGHT, 3);
  const whole = outline(NaN, NaN);
  for (const [tipX, tipY] of [[100, 30], [100, HEIGHT + 2], [6, 6], [WIDTH, HEIGHT / 2]]) assert.equal(outline(tipX, tipY), whole, `${tipX}, ${tipY}`);
});

test('wędruje sam ogonek: reszta konturu stoi w miejscu, więc dymek nie drży', () => {
  const outline = createOutline(WIDTH, HEIGHT, 5);
  const top = (path) => pointsOf(path).filter(([, y]) => y < 5).map(String);
  const still = top(outline(40, HEIGHT + 20));
  assert.ok(still.length > 10);
  for (let x = 20; x < 180; x += 1) assert.deepEqual(top(outline(x, HEIGHT + 20)), still);
  for (let angle = 0; angle < 6.28; angle += 0.01) {
    const path = outline(100 + 150 * Math.cos(angle), 30 + 80 * Math.sin(angle));
    assert.match(path, /^M[^MZ]+Z$/);
    assert.ok(numbers(path).every(Number.isFinite));
  }
});
