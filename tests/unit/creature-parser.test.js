// Testy parsera rysunku (E4-02): oś ciała, przypisanie kresek i oczy zaznaczone przez gracza (D-34).
// Rysunki budowane wprost jako migawki K-1 — parser nie może zakładać niczego o liczbie,
// kolejności ani ciągłości kresek (gumka tnie, cofnięcie starcia zmienia kolejność).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { APP_CONFIG } from '../../src/config/app-config.js';
import { describeWithSkeleton, parseDrawing, skeletonOf } from '../../src/creature/creature-parser.js';
import { CREATURE_CONFIG } from '../../src/creature/creature-config.js';

/** Migawka K-1 z podanych kresek (identyfikatory nadawane po kolei, gdy brak). */
function snapshotOf(...strokes) {
  return {
    version: 1,
    width: 1000,
    height: 1000,
    strokes: strokes.map((stroke, i) => ({ id: stroke.id ?? i + 1, lineWidth: 12, ...stroke })),
  };
}

/** Płaska lista punktów odcinka od (x0,y0) do (x1,y1) z n punktami. */
function segment(x0, y0, x1, y1, n = 9) {
  const points = [];
  for (let i = 0; i < n; i += 1) {
    const f = i / (n - 1);
    points.push(x0 + (x1 - x0) * f, y0 + (y1 - y0) * f);
  }
  return points;
}

/** Okrąg z punktów — rysunek „okrągły”, bez wyraźnego kierunku. */
function circle(cx, cy, r, n = 36) {
  const points = [];
  for (let i = 0; i < n; i += 1) {
    const a = (2 * Math.PI * i) / n;
    points.push(cx + r * Math.cos(a), cy + r * Math.sin(a));
  }
  return points;
}

function assertClose(actual, expected, eps, what) {
  assert.ok(Math.abs(actual - expected) <= eps, `${what}: ${actual}, oczekiwano ${expected} ±${eps}`);
}

/** Odtwarza punkt z przypięcia (s, d) — dokładnie tak policzy go rig (D-13). */
function rebuild(axis, s, d) {
  return {
    x: axis.headX + axis.dirX * s * axis.length + axis.normX * d,
    y: axis.headY + axis.dirY * s * axis.length + axis.normY * d,
  };
}

test('pionowy rysunek: oś wzdłuż ciała, głowa u góry, kręgosłup równo od głowy do ogona', () => {
  const body = parseDrawing(snapshotOf({ points: segment(500, 200, 500, 800, 25) }));
  assertClose(body.axis.headX, 500, 1e-6, 'głowa x');
  assertClose(body.axis.headY, 200, 1e-6, 'głowa y');
  assertClose(body.axis.tailY, 800, 1e-6, 'ogon y');
  assertClose(body.axis.length, 600, 1e-6, 'długość osi');
  const nodes = CREATURE_CONFIG.parser.spinePoints;
  assert.equal(body.spine.length, nodes * 2);
  for (let i = 0; i < nodes; i += 1) {
    assertClose(body.spine[2 * i], 500, 1e-6, `węzeł ${i} x`);
    assertClose(body.spine[2 * i + 1], 200 + (600 * i) / (nodes - 1), 1e-6, `węzeł ${i} y`);
  }
});

test('kolejność kresek nie zmienia osi ani przypięć — cofnięcie starcia zmienia kolejność', () => {
  const a = { id: 7, points: segment(480, 150, 520, 500, 13) };
  const b = { id: 8, points: segment(520, 500, 490, 850, 13) };
  const c = { id: 9, points: [500, 300], lineWidth: 8 };
  const first = parseDrawing(snapshotOf(a, b, c));
  const second = parseDrawing(snapshotOf(c, b, a));
  for (const key of ['headX', 'headY', 'tailX', 'tailY', 'length']) {
    assertClose(second.axis[key], first.axis[key], 1e-6, `oś ${key}`);
  }
  for (const stroke of first.strokes) {
    const other = second.strokes.find((s) => s.id === stroke.id);
    assert.ok(other, `kreska ${stroke.id} po przetasowaniu`);
    for (let p = 0; p < stroke.pins.length; p += 1) {
      assertClose(other.pins[p], stroke.pins[p], 1e-6, `pin ${p} kreski ${stroke.id}`);
    }
  }
});

test('rysunek okrągły nie ma wiarygodnego kierunku — oś staje pionowo', () => {
  const blob = parseDrawing(snapshotOf({ points: circle(500, 500, 250) }));
  assert.ok(blob.axis.elongation < CREATURE_CONFIG.parser.minElongation, `wydłużoność ${blob.axis.elongation}`);
  assertClose(Math.abs(blob.axis.dirY), 1, 1e-9, 'kierunek pionowy');
  assertClose(blob.axis.headY, 250, 1e-6, 'głowa na górze okręgu');
  assertClose(blob.axis.length, 500, 1e-6, 'oś przez całą wysokość');
});

test('rysunek wydłużony ukośnie: oś po przekątnej, głowa na górnym końcu', () => {
  const diagonal = parseDrawing(snapshotOf({ points: segment(100, 100, 600, 600, 21) }));
  assert.ok(diagonal.axis.elongation > 100, `wydłużoność ${diagonal.axis.elongation}`);
  assertClose(diagonal.axis.headX, 100, 1e-6, 'głowa x');
  assertClose(diagonal.axis.headY, 100, 1e-6, 'głowa y');
  assertClose(diagonal.axis.length, Math.hypot(500, 500), 1e-6, 'długość osi');
});

test('poziomy rysunek bez oczu: głowa z lewej; oko po prawej przenosi głowę w prawo', () => {
  const body = { points: segment(200, 500, 800, 500, 25) };
  const plain = parseDrawing(snapshotOf(body));
  assertClose(plain.axis.headX, 200, 1e-6, 'głowa bez oczu');
  for (const role of ['eye', 'eye-spot']) {
    const withEye = parseDrawing(snapshotOf(body, { points: [750, 470], lineWidth: 8, role }));
    assert.equal(withEye.eyes.length, 1);
    assert.ok(withEye.axis.headX > 700, `${role}: głowa przy oku: x = ${withEye.axis.headX}`);
  }
});

test('przypięcia odtwarzają każdy punkt rysunku co do ułamka jednostki', () => {
  const described = parseDrawing(
    snapshotOf(
      { points: segment(300, 220, 650, 740, 17) },
      { points: circle(480, 400, 140, 24) },
      { points: [700, 300], lineWidth: 9.5 },
      { points: segment(260, 700, 340, 660, 5) },
    ),
  );
  for (const stroke of described.strokes) {
    assert.equal(stroke.pins.length, stroke.points.length);
    for (let p = 0; p < stroke.points.length; p += 2) {
      const s = stroke.pins[p];
      assert.ok(s >= 0 && s <= 1, `s poza [0, 1]: ${s}`);
      const point = rebuild(described.axis, s, stroke.pins[p + 1]);
      assertClose(point.x, stroke.points[p], 1e-6, 'odtworzony x');
      assertClose(point.y, stroke.points[p + 1], 1e-6, 'odtworzony y');
    }
  }
});

test('kropka: oś o minimalnej długości, przypięcie w środku', () => {
  const dot = parseDrawing(snapshotOf({ points: [500, 500], lineWidth: 12 }));
  const minLength = CREATURE_CONFIG.parser.minSpineLength;
  assertClose(dot.axis.length, minLength, 1e-9, 'minimalna oś');
  assertClose(dot.axis.headY, 500 - minLength / 2, 1e-9, 'oś wyśrodkowana na kropce');
  assertClose(dot.strokes[0].pins[0], 0.5, 1e-9, 's kropki');
  assertClose(dot.strokes[0].pins[1], 0, 1e-9, 'd kropki');
});

test('oczy tylko tam, gdzie zaznaczył je gracz: kropki, cętki i kółka bez roli nie są oczami (D-34)', () => {
  const body = { points: circle(500, 550, 300, 40) };
  const face = [
    { points: circle(430, 420, 30, 24) },
    { points: circle(570, 420, 30, 24) },
    { points: [430, 420] },
    { points: [570, 420] },
  ];
  assert.deepEqual(parseDrawing(snapshotOf(body, ...face)).eyes, []);
  const marked = parseDrawing(snapshotOf(body, ...face, { id: 9, points: segment(300, 300, 700, 300, 9), role: 'eye' }));
  assert.deepEqual(marked.eyes.map((eye) => marked.strokes[eye.strokeIndex].id), [9], 'zaznaczona kreska jest okiem, choć jest długa');
  assertClose(marked.eyes[0].x, 500, 1e-9, 'środek oka');
  assertClose(marked.eyes[0].radius, 206, 1e-9, 'promień oka z grubością kreski');
});

test('gotowe oko (D-34): stuknięcie daje miejsce i najmniejszą wielkość, kółko także wielkość', () => {
  const body = { points: segment(500, 200, 500, 800, 25) };
  const { eyes, axis } = parseDrawing(
    snapshotOf(body, { points: [440, 300], role: 'eye-spot' }, { points: circle(580, 300, 60, 36), role: 'eye-spot' }),
  );
  assert.deepEqual(eyes.map(({ strokeIndex, pupils, inner, pupilRadius }) => [strokeIndex, pupils, inner, pupilRadius]), [
    [-1, [], 0, 0],
    [-1, [], 0, 0],
  ]);
  assertClose(eyes[0].radius, APP_CONFIG.readyEye.radius, 1e-9, 'oko po stuknięciu — tak duże jak na kartce');
  assertClose(eyes[1].radius, 66, 1e-6, 'oko z kółka — tak duże jak ono');
  for (const [eye, x] of [[eyes[0], 440], [eyes[1], 580]]) {
    const point = rebuild(axis, eye.s, eye.d);
    assertClose(point.x, x, 1e-6, 'oko w miejscu znaku: x');
    assertClose(point.y, 300, 1e-6, 'oko w miejscu znaku: y');
  }
});

test('znak gotowego oka nie jest tuszem: oś, masy i ramka jak bez niego, a kreski liczą się bez znaków', () => {
  const body = { id: 1, points: segment(500, 200, 500, 800, 25) };
  const arm = { id: 2, points: segment(500, 400, 620, 520, 9) };
  const ring = { id: 3, points: circle(460, 260, 20, 24), role: 'eye' };
  const plain = parseDrawing(snapshotOf(body, arm, ring));
  // Znaki przed kreskami: numery oczu i kresek nie mogą się przez nie przesunąć.
  const marks = [{ id: 8, points: circle(540, 260, 90, 40), role: 'eye-spot' }, { id: 9, points: [500, 700], role: 'eye-spot' }];
  const marked = parseDrawing(snapshotOf(...marks, body, arm, ring));
  assert.deepEqual({ ...marked, eyes: null }, { ...plain, eyes: null });
  assert.deepEqual(marked.eyes[0], plain.eyes[0], 'własne oko wskazuje tę samą kreskę tuszu');
  assert.deepEqual(marked.eyes.map((eye) => eye.strokeIndex), [2, -1, -1]);
});

test('gotowe oko nad głową zostaje tam, gdzie je postawiono: oś sięga do niego, a masy trzyma tusz', () => {
  const body = { points: segment(500, 300, 500, 900, 25) };
  const { eyes, axis, spineMasses, bounds } = parseDrawing(snapshotOf(body, { points: [520, 240], role: 'eye-spot' }));
  assertClose(axis.headY, 240, 1e-6, 'oś zaczyna się przy oku');
  const point = rebuild(axis, eyes[0].s, eyes[0].d);
  assertClose(point.x, 520, 1e-6, 'x oka');
  assertClose(point.y, 240, 1e-6, 'y oka');
  assertClose(bounds.minY, 294, 1e-9, 'ramka tuszu bez oka');
  for (const mass of spineMasses) assert.ok(mass >= CREATURE_CONFIG.spine.massMin && Number.isFinite(mass), `masa ${mass}`);
});

test('kawałki po gumce (krótkie kreski i kropki) dostają skończone przypięcia', () => {
  const pieces = parseDrawing(
    snapshotOf(
      { id: 90, points: segment(400, 300, 420, 360, 3) },
      { id: 91, points: [450, 410] },
      { id: 92, points: segment(470, 450, 520, 560, 4) },
      { id: 93, points: [530, 600, 540, 620] },
    ),
  );
  assert.equal(pieces.strokes.length, 4);
  for (const stroke of pieces.strokes) {
    for (const value of stroke.pins) assert.ok(Number.isFinite(value), `pin ${value} kreski ${stroke.id}`);
  }
  for (const value of pieces.spine) assert.ok(Number.isFinite(value), `węzeł kręgosłupa ${value}`);
  assert.ok(pieces.axis.length >= CREATURE_CONFIG.parser.minSpineLength, 'oś nie krótsza niż minimum');
});

test('migawka z sieci z samymi kreskami zerowej długości (powtórzone punkty) nie daje NaN', () => {
  // Model odrzuca powtórzone punkty przy rysowaniu, ale walidacja wczytywanej migawki ich nie
  // wyklucza — spreparowany klient mógłby tak wyzerować wagi tuszu (ustalenie audytu E4).
  const degenerate = parseDrawing({
    version: 1,
    width: 1000,
    height: 1000,
    strokes: [
      { id: 1, points: [100, 100, 100, 100], lineWidth: 12 },
      { id: 2, points: [300, 400, 300, 400, 300, 400], lineWidth: 9.5 },
    ],
  });
  for (const value of degenerate.spine) assert.ok(Number.isFinite(value), `węzeł ${value}`);
  for (const stroke of degenerate.strokes) {
    for (const value of stroke.pins) assert.ok(Number.isFinite(value), `pin ${value}`);
  }
  assert.ok(degenerate.axis.length >= CREATURE_CONFIG.parser.minSpineLength, 'oś ma długość');
});

test('ramka tuszu obejmuje grubość kresek', () => {
  const inked = parseDrawing(snapshotOf({ points: segment(300, 400, 700, 400, 5), lineWidth: 20 }));
  assertClose(inked.bounds.minX, 290, 1e-9, 'lewy brzeg');
  assertClose(inked.bounds.maxX, 710, 1e-9, 'prawy brzeg');
  assertClose(inked.bounds.minY, 390, 1e-9, 'górny brzeg');
  assertClose(inked.bounds.maxY, 410, 1e-9, 'dolny brzeg');
});

test('masy kręgosłupa idą za tuszem: gęsta głowa cięższa niż cienki ogon (E5-03)', () => {
  // Dwa gęste koła u góry i jedna cienka kreska w dół: oś pionowa, głowa u góry.
  const body = parseDrawing(
    snapshotOf(
      { points: circle(500, 250, 120, 60) },
      { points: circle(500, 250, 90, 48) },
      { points: segment(500, 370, 500, 900, 12) },
    ),
  );
  const masses = body.spineMasses;
  assert.equal(masses.length, CREATURE_CONFIG.parser.spinePoints);
  const { massMin, massMax } = CREATURE_CONFIG.spine;
  let sum = 0;
  for (const mass of masses) {
    assert.ok(Number.isFinite(mass) && mass >= massMin && mass <= massMax, `masa ${mass} poza widełkami`);
    sum += mass;
  }
  assert.ok(sum > 0, 'masy nie mogą być zerowe');
  assert.ok(masses[1] > 2 * masses[5], `węzeł przy głowie ${masses[1]} powinien być wyraźnie cięższy niż przy ogonie ${masses[5]}`);
});

test('masy kręgosłupa: kropka i kreski zerowej długości nie dają NaN ani zera (E5-03)', () => {
  const { massMin, massMax } = CREATURE_CONFIG.spine;
  for (const description of [
    parseDrawing(snapshotOf({ points: [500, 500] })),
    parseDrawing(snapshotOf({ points: [400, 400, 400, 400, 400, 400] }, { points: [600, 600, 600, 600] })),
  ]) {
    for (const mass of description.spineMasses) {
      assert.ok(Number.isFinite(mass) && mass >= massMin && mass <= massMax, `masa ${mass} poza widełkami`);
    }
  }
});

// --- Wybór oczu i głowy (E5-07): oczy przed głową, widok z boku, pył po gumce, zalew drobiazgów. ---

/** Elipsa z punktów — tułów widziany z boku. */
function ellipse(cx, cy, rx, ry, n = 60) {
  const points = [];
  for (let i = 0; i < n; i += 1) {
    const a = (2 * Math.PI * i) / n;
    points.push(cx + rx * Math.cos(a), cy + ry * Math.sin(a));
  }
  return points;
}

test('leżący stworek: głowa jest przy zaznaczonych oczach, a przypięcie oczu zgadza się z osią', () => {
  const body = { points: segment(200, 500, 800, 500, 25) };
  const side = parseDrawing(
    snapshotOf(body, { points: [700, 440], lineWidth: 10, role: 'eye' }, { points: [750, 445], lineWidth: 10, role: 'eye' }),
  );
  assert.deepEqual(side.eyes.map((eye) => eye.strokeIndex), [1, 2]);
  assert.ok(side.axis.headX > 700, `głowa przy oczach: x = ${side.axis.headX}`);
  for (const eye of side.eyes) {
    const point = rebuild(side.axis, eye.s, eye.d);
    assertClose(point.x, eye.x, 1e-6, 'oko odtworzone z przypięcia: x');
    assertClose(point.y, eye.y, 1e-6, 'oko odtworzone z przypięcia: y');
  }
});

test('stojący stworek ma głowę u góry, gdziekolwiek ma oczy: stopy zostają na podłodze', () => {
  const body = { points: segment(500, 200, 500, 800, 25) };
  for (const role of ['eye', 'eye-spot']) {
    const low = parseDrawing(snapshotOf(body, { points: [470, 720], lineWidth: 10, role }, { points: [530, 720], lineWidth: 10, role }));
    assert.equal(low.eyes.length, 2);
    assertClose(low.axis.headY, 200, 1e-6, `${role}: głowa u góry`);
    for (const eye of low.eyes) assertClose(eye.s, 520 / 600, 1e-6, `${role}: oczy nisko, jak na rysunku`);
  }
});

test('oko ze źrenicą: okiem jest kółko, a kropka w środku jego źrenicą — w obu kolejnościach rysowania', () => {
  const body = { points: ellipse(500, 650, 260, 330, 120) };
  const ringLeft = { points: circle(410, 480, 30, 24), role: 'eye' };
  const ringRight = { points: circle(590, 480, 30, 24), role: 'eye' };
  const dotLeft = { points: [410, 480], role: 'eye' };
  const dotRight = { points: [590, 480], role: 'eye' };
  const ringsFirst = parseDrawing(snapshotOf(body, ringLeft, ringRight, dotLeft, dotRight));
  assert.deepEqual(ringsFirst.eyes.map((eye) => eye.strokeIndex), [1, 2]);
  assert.deepEqual(ringsFirst.eyes.map((eye) => eye.pupils), [[3], [4]]);
  const dotsFirst = parseDrawing(snapshotOf(body, dotLeft, dotRight, ringLeft, ringRight));
  assert.deepEqual(dotsFirst.eyes.map((eye) => eye.strokeIndex), [3, 4]);
  assert.deepEqual(dotsFirst.eyes.map((eye) => eye.pupils), [[1], [2]]);
  for (const eye of [...ringsFirst.eyes, ...dotsFirst.eyes]) {
    assertClose(eye.inner, 24, 1e-6, 'wnętrze oka: promień kółka minus pół kreski');
    assertClose(eye.pupilRadius, 6, 1e-9, 'promień źrenicy-kropki');
  }
});

// --- Szkielet dla lustra u gościa (E6-06, D-02): host wysyła oś i oczy ze swojej analizy rysunku, a gość
// przypina do nich tę samą migawkę — bez własnej analizy, więc obie strony deformują ten sam rysunek. ---

/** Rysunki o różnych osiach i oczach: pionowy z oczami ze źrenicami, poziomy z jednym okiem, z gotowymi oczami i bez oczu. */
function skeletonDrawings() {
  return {
    'pionowy, oczy ze źrenicami': snapshotOf(
      { points: ellipse(500, 650, 260, 330, 120) },
      { points: circle(410, 480, 30, 24), role: 'eye' },
      { points: circle(590, 480, 30, 24), role: 'eye' },
      { points: [410, 480], role: 'eye' },
      { points: [590, 480], role: 'eye' },
    ),
    'poziomy, jedno oko': snapshotOf(
      { points: segment(200, 500, 760, 500, 25) },
      { points: [...circle(800, 470, 45, 30), 845, 470] },
      { points: [810, 460], role: 'eye' },
    ),
    'gotowe oczy, znaki przed tuszem': snapshotOf(
      { points: [440, 380], role: 'eye-spot' },
      { points: circle(560, 380, 40, 24), role: 'eye-spot' },
      { points: ellipse(500, 650, 260, 330, 120) },
      { points: circle(500, 480, 30, 24), role: 'eye' },
    ),
    'ukośny bez oczu': snapshotOf({ points: segment(150, 820, 830, 240, 30) }, { points: segment(300, 600, 420, 760, 7) }),
  };
}

test('szkielet (E6-06): kopia węzłów osi i zaznaczonych oczu, bez strat w JSON (K-2)', () => {
  for (const [name, snapshot] of Object.entries(skeletonDrawings())) {
    const description = parseDrawing(snapshot);
    const skeleton = skeletonOf(description);
    assert.deepEqual(JSON.parse(JSON.stringify(skeleton)), skeleton, `${name}: JSON`);
    assert.deepEqual(skeleton.spine, description.spine, `${name}: węzły spoczynkowe osi`);
    assert.notEqual(skeleton.spine, description.spine, `${name}: kopia, nie tablica parsera`);
    assert.deepEqual(
      skeleton.eyes,
      description.eyes.map(({ strokeIndex, s, d, radius, pupils, inner, pupilRadius }) => ({ strokeIndex, s, d, radius, pupils, inner, pupilRadius })),
      `${name}: oczy z rysunku (bez położenia na kartce — lustro liczy je z pozy)`,
    );
  }
});

test('opis ze szkieletu (E6-06): ta sama oś, przypięcia kresek i oczy co z parsera — lustro deformuje to samo', () => {
  for (const [name, snapshot] of Object.entries(skeletonDrawings())) {
    const description = parseDrawing(snapshot);
    // Szkielet przez JSON, jak przez sieć (K-2).
    const mirrored = describeWithSkeleton(snapshot, JSON.parse(JSON.stringify(skeletonOf(description))));
    for (const key of ['headX', 'headY', 'tailX', 'tailY', 'length', 'dirX', 'dirY', 'normX', 'normY']) {
      assertClose(mirrored.axis[key], description.axis[key], 1e-9, `${name}: oś ${key}`);
    }
    assert.deepEqual(mirrored.spine, description.spine, `${name}: kręgosłup`);
    assert.equal(mirrored.strokes.length, description.strokes.length);
    let worst = 0;
    mirrored.strokes.forEach((stroke, i) => {
      const original = description.strokes[i];
      assert.equal(stroke.id, original.id);
      assert.equal(stroke.lineWidth, original.lineWidth);
      assert.equal(stroke.points, original.points, 'punkty migawki, bez kopii');
      for (let p = 0; p < stroke.pins.length; p += 1) worst = Math.max(worst, Math.abs(stroke.pins[p] - original.pins[p]));
    });
    assert.ok(worst < 1e-9, `${name}: przypięcia różne o ${worst}`);
    assert.deepEqual(
      mirrored.eyes,
      description.eyes.map(({ strokeIndex, s, d, radius, pupils, inner, pupilRadius }) => ({ strokeIndex, s, d, radius, pupils, inner, pupilRadius })),
      `${name}: oczy`,
    );
  }
});

test('opis ze szkieletu: szkielet z sieci niespójny z migawką to TypeError — lustro nie powstaje', () => {
  const snapshot = skeletonDrawings()['pionowy, oczy ze źrenicami'];
  const good = skeletonOf(parseDrawing(snapshot));
  const eye = good.eyes[0];
  const broken = {
    'brak szkieletu': undefined,
    'kręgosłup z jednym węzłem': { ...good, spine: good.spine.slice(0, 2) },
    'kręgosłup z nieparzystą liczbą współrzędnych': { ...good, spine: good.spine.slice(0, -1) },
    'kręgosłup z NaN': { ...good, spine: good.spine.map((value, i) => (i === 3 ? NaN : value)) },
    'kręgosłup jako tekst': { ...good, spine: good.spine.map(String) },
    'oś bez długości': { ...good, spine: good.spine.map((value, i) => good.spine[i % 2]) },
    'oczy nie są listą': { ...good, eyes: null },
    'oko spoza kresek': { ...good, eyes: [{ ...eye, strokeIndex: snapshot.strokes.length }] },
    'oko o ujemnym numerze innym niż −1': { ...good, eyes: [{ ...eye, strokeIndex: -2 }] },
    'położenie wzdłuż osi poza 0…1': { ...good, eyes: [{ ...eye, s: 1.5 }] },
    'odsunięcie nieskończone': { ...good, eyes: [{ ...eye, d: Infinity }] },
    'promień zerowy': { ...good, eyes: [{ ...eye, radius: 0 }] },
    'źrenica spoza kresek': { ...good, eyes: [{ ...eye, pupils: [99] }] },
    'źrenice nie są listą': { ...good, eyes: [{ ...eye, pupils: 3 }] },
    'ujemne wnętrze oka': { ...good, eyes: [{ ...eye, inner: -1 }] },
    'promień źrenicy NaN': { ...good, eyes: [{ ...eye, pupilRadius: NaN }] },
  };
  for (const [name, skeleton] of Object.entries(broken)) {
    assert.throws(() => describeWithSkeleton(snapshot, skeleton), TypeError, name);
  }
  // Szkielet bez oczu (gracz ich nie zaznaczył) jest poprawny.
  assert.equal(describeWithSkeleton(snapshot, { ...good, eyes: [] }).eyes.length, 0);
});
