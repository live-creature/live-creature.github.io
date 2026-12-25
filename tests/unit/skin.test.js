// Testy skóry stworka (E6-06): rysunek przypięty do kręgosłupa deformuje się z węzłów i grubości,
// które pisze właściciel — rig u hosta, lustro u gościa (D-02). Zachowanie skóry w ruchu (ramka ciągła
// na granicach segmentów, tusz po wewnętrznej stronie łuku, grubość ze squash & stretch i oddechu)
// sprawdzają testy rig-a, który jej używa; tutaj — samo przejście węzły → kreski. Opis postaci pochodzi
// z prawdziwego parsera.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseDrawing } from '../../src/creature/creature-parser.js';
import { createSkin } from '../../src/creature/skin.js';

function segment(x0, y0, x1, y1, n = 9) {
  const points = [];
  for (let i = 0; i < n; i += 1) {
    const f = i / (n - 1);
    points.push(x0 + (x1 - x0) * f, y0 + (y1 - y0) * f);
  }
  return points;
}

/** Opis pionowego stworka: ciało, ukośna kreska w poprzek i oko-kropka. */
function describeBody() {
  return parseDrawing({
    version: 1,
    width: 1000,
    height: 1000,
    strokes: [
      { id: 1, points: segment(500, 200, 500, 800, 25), lineWidth: 12 },
      { id: 2, points: segment(420, 400, 580, 480, 9), lineWidth: 9.5 },
      { id: 3, points: [540, 260], lineWidth: 8 },
    ],
  });
}

/** Największa odległość zdeformowanych punktów od punktów rysunku po przekształceniu `expected`. */
function maxDeviation(skin, description, expected = (x, y) => [x, y]) {
  let worst = 0;
  for (let s = 0; s < skin.strokes.length; s += 1) {
    const source = description.strokes[s].points;
    const deformed = skin.strokes[s].points;
    for (let i = 0; i < source.length; i += 2) {
      const [x, y] = expected(source[i], source[i + 1]);
      worst = Math.max(worst, Math.hypot(deformed[i] - x, deformed[i + 1] - y));
    }
  }
  return worst;
}

test('spoczynkowe węzły i grubość 1: skóra odtwarza rysunek co do punktu w kształcie dla renderera', () => {
  const description = describeBody();
  const skin = createSkin(description);
  assert.deepEqual([...skin.nodes], description.spine, 'węzły startują ze spoczynkowych');
  assert.equal(skin.widths.length, description.spine.length / 2, 'grubość w każdym węźle');
  assert.ok(skin.widths.every((width) => width === 1));
  skin.pose();
  assert.ok(maxDeviation(skin, description) < 1e-9, 'pierwsza poza to rysunek');
  const shape = ({ id, lineWidth, points }) => [id, lineWidth, points.length];
  assert.deepEqual(skin.strokes.map(shape), description.strokes.map(shape), 'id, grubość i liczba punktów z rysunku');
});

test('węzły pisze właściciel: kręgosłup przesunięty w całości przesuwa cały rysunek o tyle samo', () => {
  const description = describeBody();
  const skin = createSkin(description);
  for (let i = 0; i < skin.nodes.length; i += 2) {
    skin.nodes[i] += 120;
    skin.nodes[i + 1] -= 45;
  }
  skin.pose();
  assert.ok(maxDeviation(skin, description, (x, y) => [x + 120, y - 45]) < 1e-9);
});

test('kręgosłup obrócony w całości obraca rysunek i styczną z locate — lustro dostaje dowolną pozę', () => {
  const description = describeBody();
  const skin = createSkin(description);
  const [headX, headY] = description.spine;
  // Obrót o 90° wokół głowy: (x, y) → (headX − (y − headY), headY + (x − headX)).
  const rotate = (x, y) => [headX - (y - headY), headY + (x - headX)];
  for (let i = 0; i < skin.nodes.length; i += 2) {
    [skin.nodes[i], skin.nodes[i + 1]] = rotate(description.spine[i], description.spine[i + 1]);
  }
  skin.pose();
  assert.ok(maxDeviation(skin, description, rotate) < 1e-9, 'tusz obrócony razem z kręgosłupem');
  const target = { x: 0, y: 0 };
  skin.locate(0.5, 0, target);
  const [middleX, middleY] = rotate(
    description.axis.headX + description.axis.dirX * description.axis.length * 0.5,
    description.axis.headY + description.axis.dirY * description.axis.length * 0.5,
  );
  assert.ok(Math.hypot(target.x - middleX, target.y - middleY) < 1e-9, 'punkt w połowie osi');
  assert.ok(Math.abs(target.dirX + description.axis.dirY) < 1e-12, `styczna obrócona: ${target.dirX}`);
  assert.ok(Math.abs(target.dirY - description.axis.dirX) < 1e-12, `styczna obrócona: ${target.dirY}`);
});

test('grubość w węzłach mnoży odsunięcie w poprzek osi, a położenie wzdłuż osi zostaje', () => {
  const description = describeBody();
  const skin = createSkin(description);
  skin.widths.fill(1.25);
  skin.pose();
  const { headX, headY, dirX, dirY, normX, normY, length } = description.axis;
  let worst = 0;
  for (let s = 0; s < description.strokes.length; s += 1) {
    const { pins } = description.strokes[s];
    const out = skin.strokes[s].points;
    for (let i = 0; i < pins.length; i += 2) {
      // Przypięcie (s, d) parsera: punkt = głowa + dir·(s·length) + norm·d; grubość mnoży samo d.
      const x = headX + dirX * pins[i] * length + normX * pins[i + 1] * 1.25;
      const y = headY + dirY * pins[i] * length + normY * pins[i + 1] * 1.25;
      worst = Math.max(worst, Math.hypot(out[i] - x, out[i + 1] - y));
    }
  }
  assert.ok(worst < 1e-9, `odchyłka ${worst}`);
});

/** Zgięty łańcuch: węzły odchylone każdy inaczej, ciało co węzeł innej grubości. */
function bend(skin, phase) {
  for (let i = 0; i < skin.nodes.length; i += 1) skin.nodes[i] += 30 * Math.sin(1.7 * i + phase);
  for (let i = 0; i < skin.widths.length; i += 1) skin.widths[i] = 1 + 0.2 * Math.cos(2.3 * i + phase);
}

/** Punkt (s, d) wprost ze wzoru: krzywa Catmulla-Roma przez węzły i odsunięcie wzdłuż jej normalnej. */
function onCurve({ nodes, widths }, s, d) {
  const last = widths.length - 1;
  const j = Math.min(Math.floor(s * last), last - 1);
  const f = s * last - j;
  const node = (i, c) => nodes[2 * i + c];
  const tangent = (i, c) => {
    if (i === 0) return node(1, c) - node(0, c);
    return i === last ? node(last, c) - node(last - 1, c) : (node(i + 1, c) - node(i - 1, c)) / 2;
  };
  const position = (c, t) =>
    (2 * t ** 3 - 3 * t ** 2 + 1) * node(j, c) + (t ** 3 - 2 * t ** 2 + t) * tangent(j, c) +
    (-2 * t ** 3 + 3 * t ** 2) * node(j + 1, c) + (t ** 3 - t ** 2) * tangent(j + 1, c);
  const slope = (c) =>
    (6 * f ** 2 - 6 * f) * (node(j, c) - node(j + 1, c)) +
    (3 * f ** 2 - 4 * f + 1) * tangent(j, c) + (3 * f ** 2 - 2 * f) * tangent(j + 1, c);
  const [dirX, dirY] = [slope(0), slope(1)].map((value) => value / Math.hypot(slope(0), slope(1)));
  const across = d * (widths[j] * (1 - f) + widths[j + 1] * f);
  return { x: position(0, f) - dirY * across, y: position(1, f) + dirX * across, dirX, dirY };
}

test('zgięty łańcuch: kreski i locate leżą na krzywej policzonej wprost ze wzoru, w każdej pozie (E19-02)', () => {
  const description = describeBody();
  const skin = createSkin(description);
  const target = { x: 0, y: 0, dirX: 0, dirY: 0 };
  for (const phase of [0, 1, 2]) {
    bend(skin, phase);
    skin.pose();
    let [ink, spot, turn] = [0, 0, 0];
    description.strokes.forEach(({ pins }, s) => {
      const { points } = skin.strokes[s];
      for (let i = 0; i < pins.length; i += 2) {
        const expected = onCurve(skin, pins[i], pins[i + 1]);
        ink = Math.max(ink, Math.hypot(points[i] - expected.x, points[i + 1] - expected.y));
        skin.locate(pins[i], pins[i + 1], target);
        spot = Math.max(spot, Math.hypot(target.x - expected.x, target.y - expected.y));
        turn = Math.max(turn, Math.hypot(target.dirX - expected.dirX, target.dirY - expected.dirY));
      }
    });
    assert.ok(ink < 1e-9 && spot < 1e-9 && turn < 1e-12, `poza ${phase}: kreski ${ink}, locate ${spot}, styczna ${turn}`);
  }
});

test('locate liczy z bieżących węzłów bez nowej pozy i nie rusza kresek — tak szuka trafienia szturchnięcie', () => {
  const description = describeBody();
  const skin = createSkin(description);
  skin.pose();
  const drawn = skin.strokes.map(({ points }) => [...points]);
  bend(skin, 0.5);
  const target = { x: 0, y: 0 };
  for (const [s, d] of [[0, 0], [0.31, -40], [0.5, 12], [1, 25]]) {
    const expected = onCurve(skin, s, d);
    skin.locate(s, d, target);
    assert.ok(Math.hypot(target.x - expected.x, target.y - expected.y) < 1e-9, `miejsce (${s}, ${d})`);
  }
  assert.deepEqual(skin.strokes.map(({ points }) => [...points]), drawn, 'kreski czekają na pose');
});

test('węzły w jednym miejscu: styczna z osi spoczynkowej zamiast dzielenia przez zero', () => {
  const description = describeBody();
  const skin = createSkin(description);
  skin.nodes.fill(100);
  skin.pose();
  assert.ok(skin.strokes.every(({ points }) => points.every(Number.isFinite)), 'kreski mają skończone punkty');
  const target = { x: 0, y: 0 };
  skin.locate(0.4, 0, target);
  assert.deepEqual([target.dirX, target.dirY], [description.axis.dirX, description.axis.dirY]);
});

test('przesunięcie wzdłuż osi: tusz za końcem łańcucha wraca na miejsce i obraca się z jego końcem (E20-06)', () => {
  const spine = [0, 0, 100, 0, 200, 0];
  const axis = { dirX: 1, dirY: 0 };
  const strokes = [
    { id: 1, lineWidth: 5, points: [200, 0, 260, 30], pins: [1, 0, 1, 30], along: [0, 60] },
    { id: 2, lineWidth: 5, points: [50, 10], pins: [0.25, 10] },
    { id: 3, lineWidth: 5, points: [-40, 5], pins: [0, 5], along: [-40] },
  ];
  const skin = createSkin({ spine, axis, strokes });
  skin.pose();
  const near = (index, expected) =>
    expected.forEach((value, i) => assert.ok(Math.abs(skin.strokes[index].points[i] - value) < 1e-9, `${index}: ${skin.strokes[index].points}`));
  strokes.forEach(({ points }, index) => near(index, points));
  // Ćwierć obrotu wokół początku: cały tusz razem z tym, co wystaje.
  skin.nodes.set([0, 0, 0, 100, 0, 200]);
  skin.pose();
  near(0, [0, 200, -30, 260]);
  near(1, [-10, 50]);
  near(2, [-5, -40]);
});
