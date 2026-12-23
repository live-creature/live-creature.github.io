// Testy szturchnięcia (E6-00): sylwetka do trafienia (kreska, wnętrze obrysu, końce ciała, przerwa
// w tuszu, bieżąca poza i grubość, zgięte szerokie ciało), kierunek i zasięg impulsu (także za końcem
// ciała, w czasie falowania i tuż obok węzła), masy, powrót
// do kształtu, seria szybkich stuknięć, odruch mrugania, tryb rzucający (D-32: rzut, skok od dołu,
// energia, granice sceny). Opis postaci z prawdziwego parsera,
// impuls przez rig — tak jak w silniku; przypadki brzegowe na łańcuchu złożonym ręcznie.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseDrawing } from '../../src/creature/creature-parser.js';
import { createRig } from '../../src/creature/rig.js';
import { createEyes } from '../../src/creature/animation/blinking.js';
import { createPoke } from '../../src/creature/physics/poke.js';
import { CREATURE_CONFIG } from '../../src/creature/creature-config.js';

// Bez falowania i oddechu: łańcuch stoi, dopóki go nie szturchnąć.
const CALM = Object.freeze({
  ...CREATURE_CONFIG,
  idle: Object.freeze({ ...CREATURE_CONFIG.idle, swayFraction: 0 }),
  breathing: Object.freeze({ ...CREATURE_CONFIG.breathing, depth: 0 }),
});
const FRAME_MS = 1000 / 60;

function segment(x0, y0, x1, y1, n) {
  const points = [];
  for (let i = 0; i < n; i += 1) {
    const f = i / (n - 1);
    points.push(x0 + (x1 - x0) * f, y0 + (y1 - y0) * f);
  }
  return points;
}

/** Wąż: pozioma kreska grubości 12 od x = 100 do 900 na y = 500; głowa z lewej, +d w dół. */
function describeSnake(...readyEyes) {
  return parseDrawing({
    version: 1,
    width: 1000,
    height: 1000,
    strokes: [
      { id: 1, points: segment(100, 500, 900, 500, 60), lineWidth: 12 },
      ...readyEyes.map((points, i) => ({ id: i + 2, points, lineWidth: 12, role: 'eye-spot' })),
    ],
  });
}

/** Kleks: obrys koła o promieniu 200 wokół (500, 500) — gruby stworek bez tuszu w środku. */
function describeBlob() {
  const ring = [];
  for (let i = 0; i <= 96; i += 1) {
    ring.push(500 + 200 * Math.cos((2 * Math.PI * i) / 96), 500 + 200 * Math.sin((2 * Math.PI * i) / 96));
  }
  return parseDrawing({ version: 1, width: 1000, height: 1000, strokes: [{ id: 1, points: ring, lineWidth: 12 }] });
}

const speedOf = (rig, node) => Math.hypot(rig.chain.velocities[2 * node], rig.chain.velocities[2 * node + 1]);
const stands = (rig) => rig.chain.velocities.every((value) => value === 0);

/** Największe odchylenie długości segmentu od spoczynkowej (ułamek). */
function maxStretch(rig) {
  const { positions: p, restPose: r, count } = rig.chain;
  let worst = 0;
  for (let i = 0; i < count - 1; i += 1) {
    const now = Math.hypot(p[2 * i + 2] - p[2 * i], p[2 * i + 3] - p[2 * i + 1]);
    const rest = Math.hypot(r[2 * i + 2] - r[2 * i], r[2 * i + 3] - r[2 * i + 1]);
    worst = Math.max(worst, Math.abs(now - rest) / rest);
  }
  return worst;
}

/** Największa odległość zdeformowanych punktów od rysunku. */
function maxDeviation(rig, description) {
  let worst = 0;
  for (let s = 0; s < rig.strokes.length; s += 1) {
    const source = description.strokes[s].points;
    const now = rig.strokes[s].points;
    for (let i = 0; i < source.length; i += 2) worst = Math.max(worst, Math.hypot(now[i] - source[i], now[i + 1] - source[i + 1]));
  }
  return worst;
}

/** Grubość ciała w miejscu s: odsunięcie punktu (s, 100) od osi względem rysunku. */
function widthAt(rig, s) {
  const onAxis = { x: 0, y: 0 };
  const beside = { x: 0, y: 0 };
  rig.locate(s, 0, onAxis);
  rig.locate(s, 100, beside);
  return Math.hypot(beside.x - onAxis.x, beside.y - onAxis.y) / 100;
}

test('trafia kreska stworka i jej grubość, a punkt obok — dopiero z zapasem trafienia', () => {
  const rig = createRig(describeSnake(), CALM);
  assert.equal(rig.poke(500, 503, 0), true, 'w grubości kreski');
  rig.chain.velocities.fill(0);
  assert.equal(rig.poke(500, 520, 0), false, '20 j. od osi, kreska ma pół grubości 6');
  assert.ok(stands(rig), 'chybienie nie rusza łańcucha');
  assert.equal(rig.poke(500, 520, 16), true, 'z zapasem 16 j.');
});

test('za końcem ciała wystaje tylko grubość kreski (plus zapas)', () => {
  const rig = createRig(describeSnake(), CALM);
  assert.equal(rig.poke(95, 500, 0), true, '5 j. za głową');
  assert.equal(rig.poke(80, 500, 0), false, '20 j. za głową');
  assert.equal(rig.poke(80, 500, 16), true, '20 j. za głową z zapasem 16');
  assert.equal(rig.poke(930, 500, 0), false, '30 j. za ogonem');
});

test('wnętrze narysowanego obrysu też jest stworkiem, a punkt za obrysem nie', () => {
  const rig = createRig(describeBlob(), CALM);
  assert.equal(rig.poke(500, 500, 0), true, 'środek kleksa — bez tuszu, ale w sylwetce');
  assert.equal(rig.poke(560, 540, 0), true, 'wnętrze poza osią');
  assert.equal(rig.poke(705, 500, 0), true, 'na obrysie');
  rig.chain.velocities.fill(0);
  assert.equal(rig.poke(712, 500, 0), false, 'tuż za obrysem');
  assert.equal(rig.poke(800, 500, 16), false, 'daleko za obrysem, także z zapasem');
  assert.ok(stands(rig));
});

test('gotowe oczy chudego stworka należą do sylwetki, ale nie wydłużają jej za głowę', () => {
  // Wąż z gotowymi oczami przy głowie, daleko poza kreską grubości 12 — to najbardziej oczywisty
  // cel dla palca, a stuknięcie w środek oka chybiało.
  const description = describeSnake([228, 428], [228, 572]);
  const rig = createRig(description, CALM);
  const added = description.eyes;
  assert.deepEqual(
    added.map(({ strokeIndex }) => strokeIndex),
    [-1, -1],
  );
  const at = { x: 0, y: 0 };
  for (const { s, d, radius } of added) {
    assert.ok(Math.abs(d) - radius > 6 + 1, 'oko w całości poza kreską');
    for (const [ds, dd] of [
      [0, 0],
      [0, 0.8],
      [0, -0.8],
      [0.8, 0],
      [-0.8, 0],
    ]) {
      rig.locate(s + (ds * radius) / description.axis.length, d + dd * radius, at);
      assert.equal(rig.poke(at.x, at.y, 0), true, `oko (${s}, ${d}) w punkcie ${ds}, ${dd}`);
      rig.chain.velocities.fill(0);
    }
  }
  assert.equal(rig.poke(80, 500, 0), false, '20 j. za głową — jak bez oczu');
  rig.locate(0.5, added[1].d, at);
  assert.equal(rig.poke(at.x, at.y, 0), false, 'w połowie ciała na wysokości oka — obok kreski');
});

test('przerwa w tuszu wzdłuż osi: sylwetka ciągnie się przez nią, ale nie poszerza', () => {
  // Głowa-kropka odsunięta od tułowia o 150 j.: pasma między nimi nie mają tuszu.
  const description = parseDrawing({
    version: 1,
    width: 1000,
    height: 1000,
    strokes: [
      { id: 1, points: [500, 150], lineWidth: 20 },
      { id: 2, points: segment(500, 300, 500, 800, 30), lineWidth: 12 },
    ],
  });
  const rig = createRig(description, CALM);
  assert.equal(rig.poke(500, 220, 0), true, 'na osi w przerwie');
  assert.equal(rig.poke(530, 220, 0), false, '30 j. obok osi w przerwie');
});

test('sylwetka idzie za bieżącą pozą: trafia tam, gdzie stworek jest teraz', () => {
  const rig = createRig(describeSnake(), CALM);
  for (let i = 1; i < rig.chain.positions.length; i += 2) rig.chain.positions[i] -= 100;
  assert.equal(rig.poke(500, 500, 0), false, 'miejsce z rysunku jest już puste');
  assert.equal(rig.poke(500, 400, 0), true, 'stworek 100 j. nad podłogą');
});

/** Rysowana poza prostego łańcucha wzdłuż osi x od 0 do 200, z grubością ciała `scale` (jak rig.locate). */
function straightPlace(scale) {
  return (s, d, target) => {
    target.x = 200 * s;
    target.y = d * scale;
    target.dirX = 1;
    target.dirY = 0;
  };
}

test('zgięte szerokie ciało: każdy widoczny punkt tuszu trafia, a punkt obok ciała — nie', () => {
  // Elipsa 700 × 500: tusz sięga ~0,36 osi od kręgosłupa — dalej niż długość segmentu. Rzut na
  // łamaną kręgosłupa gubił tu przy zgięciu część rysunku (pomiar E6-00); sylwetka w ramce tuszu nie.
  const ring = [];
  for (let i = 0; i <= 120; i += 1) {
    ring.push(500 + 350 * Math.cos((2 * Math.PI * i) / 120), 500 + 250 * Math.sin((2 * Math.PI * i) / 120));
  }
  const description = parseDrawing({ version: 1, width: 1000, height: 1000, strokes: [{ id: 1, points: ring, lineWidth: 12 }] });
  const rig = createRig(description, CALM);
  const { chain } = rig;
  const length = description.axis.length;
  // Łuk: każdy segment skręca o 20° względem poprzedniego (jak w serii szybkich stuknięć).
  let angle = Math.atan2(description.axis.dirY, description.axis.dirX);
  for (let i = 1; i < chain.count; i += 1) {
    chain.positions[2 * i] = chain.positions[2 * i - 2] + (Math.cos(angle) * length) / (chain.count - 1);
    chain.positions[2 * i + 1] = chain.positions[2 * i - 1] + (Math.sin(angle) * length) / (chain.count - 1);
    angle += (20 * Math.PI) / 180;
  }
  rig.pose();
  const slop = 0.01 * length; // cięciwa czworoboku pasma odstaje od łuku tuszu o ułamek procenta osi
  let misses = 0;
  const points = rig.strokes[0].points;
  for (let i = 0; i < points.length; i += 2) {
    if (!rig.poke(points[i], points[i + 1], slop)) misses += 1;
    chain.velocities.fill(0);
  }
  assert.equal(misses, 0, `pudła na widocznym tuszu: ${misses}/${points.length / 2}`);
  const outside = { x: 0, y: 0 };
  rig.locate(0.5, 400, outside); // ~0,2 osi za obrysem, po zewnętrznej stronie łuku
  assert.equal(rig.poke(outside.x, outside.y, slop), false, 'obok zgiętego ciała');
});

test('grubość ciała poszerza sylwetkę; punkt z wartością nieskończoną nigdy nie trafia', () => {
  // Łańcuch wzdłuż osi x, tusz po obu stronach do 20 j. we wszystkich pasmach.
  const pins = [];
  for (const s of [0, 0.3, 0.5, 0.8, 1]) pins.push(s, -20, s, 20);
  const make = (scale) => {
    const chain = {
      count: 3,
      positions: Float64Array.from([0, 0, 100, 0, 200, 0]),
      velocities: new Float64Array(6),
    };
    const body = {
      strokes: [{ pins, lineWidth: 0 }],
      masses: [1, 1, 1],
      axisLength: 200,
      girth: 0.1,
      place: straightPlace(scale),
    };
    return createPoke(chain, body, { ...CREATURE_CONFIG.poke, profileBins: 4 });
  };
  assert.equal(make(1).hits(100, 25, 0), false, 'grubość z rysunku: 25 j. to już obok');
  assert.equal(make(1.5).hits(100, 25, 0), true, 'ciało ściśnięte i szersze o połowę');
  const poker = make(1);
  for (const [x, y] of [
    [Number.NaN, 0],
    [100, Infinity],
    [-Infinity, 5],
  ]) {
    assert.equal(poker.poke(x, y, 16), false, `${x}, ${y}`);
  }
  assert.equal(poker.hits(100, 60, Number.NaN), false, 'zapas NaN liczy się jak brak zapasu');
});

test('kierunek: ciało odskakuje od palca i ściska się w stronę miejsca dotknięcia', () => {
  const rig = createRig(describeSnake(), CALM);
  const before = Float64Array.from(rig.chain.positions);
  // Palec 3 j. nad środkiem węża (węzeł 3 leży dokładnie w x = 500).
  assert.equal(rig.poke(500, 497, 0), true);
  const v = rig.chain.velocities;
  assert.ok(Math.abs(v[6]) < 1e-9, `środek nie ma kierunku ściśnięcia: vx = ${v[6]}`);
  assert.ok(v[7] > 0, 'środek odskakuje w dół, od palca');
  assert.ok(v[4] > 0 && v[8] < 0, 'sąsiedzi ruszają ku miejscu dotknięcia (ściśnięcie)');
  assert.ok(Math.abs(v[4] + v[8]) < 1e-6, 'symetrycznie po obu stronach');
  assert.deepEqual(rig.chain.positions, before, 'stuknięcie zmienia prędkości, nie położenia');
});

test('falowanie: stuknięcie za głową albo ogonem pcha koniec ciała w głąb, bez szarpnięcia w bok', () => {
  // Z falowaniem stan fizyki wyprzedza rysowaną pozę o niedogonioną część kroku. Kierunek ściśnięcia
  // liczony między nimi dawał końcowi ciała prędkość w bok równą odepchnięciu.
  for (const [s, sign] of [
    [1, 1],
    [0, -1],
  ]) {
    const rig = createRig(describeSnake());
    for (let frame = 0; frame < 90; frame += 1) rig.update(FRAME_MS);
    rig.update(5); // klatka w połowie kroku fizyki — poza zostaje za stanem fizyki
    const end = { x: 0, y: 0, dirX: 0, dirY: 0 };
    rig.locate(s, 0, end);
    const node = s === 1 ? rig.chain.count - 1 : 0;
    const before = [rig.chain.velocities[2 * node], rig.chain.velocities[2 * node + 1]];
    assert.equal(rig.poke(end.x + sign * end.dirX * 8, end.y + sign * end.dirY * 8, 16), true);
    const dvx = rig.chain.velocities[2 * node] - before[0];
    const dvy = rig.chain.velocities[2 * node + 1] - before[1];
    const inward = -sign * (dvx * end.dirX + dvy * end.dirY);
    const across = Math.abs(-dvx * end.dirY + dvy * end.dirX);
    assert.ok(inward > 0, `koniec ${s} wpychany w głąb: ${inward}`);
    // Reszta: ciało oddaje pęd ugięcia (body.flex) i lekko kołysze się nad podparciem (rocking.js).
    assert.ok(across < 0.06 * inward, `koniec ${s}: w bok ${across}, w głąb ${inward}`);
  }
});

test('palec za końcem ciała wpycha je w głąb: całe ciało, słabnąc wzdłuż, a nie sam czubek', () => {
  const rig = createRig(describeSnake(), CALM);
  assert.equal(rig.poke(95, 500, 0), true, '5 j. za głową');
  const v = rig.chain.velocities;
  for (let i = 0; i < rig.chain.count; i += 1) assert.ok(Math.abs(v[2 * i + 1]) < 1e-9, `węzeł ${i} bez ruchu w bok`);
  assert.ok(v[0] > 0, 'głowa w głąb');
  // Ściśnięcie biegło tu dokładnie przeciw odepchnięciu i znosiło je co do bitu: ruszała sama głowa.
  assert.ok(v[2] > 0.1 * v[0], `drugi węzeł też w głąb: ${v[2] / v[0]} prędkości głowy`);
  assert.ok(v[4] < v[2], 'dalej słabiej, a koniec ciała oddaje pęd: samo ugięcie nie przesuwa stworka');
});

test('przy samym palcu ściśnięcie słabnie: kierunek nie przeskakuje, gdy palec mija węzeł', () => {
  // Palec 3 j. nad wężem, pół jednostki przed i za węzłem 3 (x = 500).
  const along = (x) => {
    const rig = createRig(describeSnake(), CALM);
    assert.equal(rig.poke(x, 497, 0), true);
    return Array.from({ length: rig.chain.count }, (_, i) => rig.chain.velocities[2 * i]);
  };
  const before = along(499.5);
  const after = along(500.5);
  const kick = (CREATURE_CONFIG.play.springStrength * CREATURE_CONFIG.poke.speedAxes * describeSnake().axis.length) / describeSnake().spineMasses[3];
  assert.ok(Math.abs(before[3] - after[3]) < 0.05 * kick, `węzeł pod palcem: ${before[3]} → ${after[3]}`);
  // Sąsiedzi o segment dalej — pełne ściśnięcie ku palcowi, jak dotąd.
  for (const v of [before, after]) assert.ok(v[2] > 0 && v[4] < 0, 'sąsiedzi ku miejscu dotknięcia');
});

test('zasięg wzdłuż ciała: chudy stworek wygina się w miejscu dotknięcia, gruby odskakuje w całości', () => {
  const snake = createRig(describeSnake(), CALM);
  snake.poke(120, 500, 0); // przy głowie
  const snakeFar = speedOf(snake, 6) / speedOf(snake, 0);
  const blob = createRig(describeBlob(), CALM);
  blob.poke(500, 320, 0); // przy głowie (górze)
  const blobFar = speedOf(blob, 6) / speedOf(blob, 0);
  // Ugięcie nie przesuwa ciała, więc jego drugi koniec oddaje pęd: u węża mało, bo rusza się tylko głowa.
  assert.ok(snakeFar < 0.25, `ogon węża prawie stoi: ${snakeFar}`);
  assert.ok(blobFar > 1.5 * snakeFar, `dół kleksa rusza razem z górą: ${blobFar}, u węża ${snakeFar}`);
});

test('masa węzła: dwa razy cięższy węzeł dostaje dwa razy mniejszą prędkość', () => {
  const speedAt = (masses) => {
    const chain = { count: 3, positions: Float64Array.from([0, 0, 100, 0, 200, 0]), velocities: new Float64Array(6) };
    const body = {
      strokes: [{ pins: [0, 0, 0.5, 0, 1, 0], lineWidth: 20 }],
      masses,
      axisLength: 200,
      girth: 0,
      place: straightPlace(1),
    };
    createPoke(chain, body, CREATURE_CONFIG.poke).poke(100, -5, 0);
    return Math.hypot(chain.velocities[2], chain.velocities[3]);
  };
  const light = speedAt([1, 1, 1]);
  const heavy = speedAt([1, 2, 1]);
  assert.ok(light > 0);
  assert.ok(Math.abs(heavy / light - 0.5) < 1e-12, `stosunek ${heavy / light}`);
});

test('squash & stretch w ruchu: szturchnięty z boku kleks grubieje i chudnie, a bez ściśnięcia prawie nie', () => {
  const description = describeBlob();
  const range = (config) => {
    const rig = createRig(description, config);
    assert.equal(rig.poke(310, 500, 0), true);
    let low = 1;
    let high = 1;
    for (let frame = 0; frame < 60; frame += 1) {
      rig.update(FRAME_MS);
      for (const s of [0.3, 0.5, 0.7]) {
        low = Math.min(low, widthAt(rig, s));
        high = Math.max(high, widthAt(rig, s));
      }
    }
    return { low, high };
  };
  const squeezed = range(CALM);
  assert.ok(squeezed.high > 1.1 && squeezed.low < 0.95, `grubość ${squeezed.low}–${squeezed.high}`);
  const flat = range({ ...CALM, poke: { ...CALM.poke, squashShare: 0 } });
  assert.ok(flat.high < 1.05 && flat.low > 0.95, `bez ściśnięcia ${flat.low}–${flat.high}`);
});

// Odcinek w najgorszej chwili: pasmo z ustawień i zapas na jeden krok uderzenia.
const STRETCH_LIMIT = CREATURE_CONFIG.play.stretch + 0.05;

test('po szturchnięciu sprężystym stworek wraca do rysunku, a odcinki przez cały czas zostają w paśmie długości', () => {
  for (const [description, x, y] of [
    [describeSnake(), 300, 494],
    [describeBlob(), 640, 450],
  ]) {
    const rig = createRig(description, CALM);
    assert.equal(rig.poke(x, y, 0), true);
    let worst = 0;
    let moved = 0;
    for (let frame = 0; frame < 600; frame += 1) {
      rig.update(FRAME_MS);
      rig.pose();
      worst = Math.max(worst, maxStretch(rig));
      moved = Math.max(moved, maxDeviation(rig, description));
    }
    assert.ok(moved > 0.01 * description.axis.length, `szturchnięcie widać: ${moved}`);
    assert.ok(worst < STRETCH_LIMIT, `rozciąg ${worst}`);
    assert.ok(maxDeviation(rig, description) < 0.03 * description.axis.length, `po 10 s: ${maxDeviation(rig, description)}`);
  }
});

test('seria szybkich stuknięć nie rozrywa stworka i nie kumuluje energii', () => {
  const description = describeBlob();
  const rig = createRig(description, CALM);
  const spots = [
    [500, 500],
    [620, 420],
    [380, 600],
    [500, 330],
    [560, 650],
  ];
  let worst = 0;
  let finite = true;
  for (let frame = 0; frame < 60; frame += 1) {
    if (frame % 2 === 0) {
      const [x, y] = spots[(frame / 2) % spots.length];
      rig.poke(x, y, 20);
    }
    rig.update(FRAME_MS);
    worst = Math.max(worst, maxStretch(rig));
    if (!rig.chain.positions.every(Number.isFinite)) finite = false;
  }
  assert.ok(finite, 'wartości skończone');
  assert.ok(worst < STRETCH_LIMIT, `rozciąg ${worst}`);
  for (let frame = 0; frame < 300; frame += 1) rig.update(FRAME_MS);
  rig.pose();
  assert.ok(maxDeviation(rig, description) < 0.03 * description.axis.length, `po 5 s stworek jest z powrotem w rysunku (${maxDeviation(rig, description)})`);
});

test('odruch mrugania: stuknięty stworek zamyka oczy od razu, gdziekolwiek go dotknąć — kołysze się cały; nietknięty nie mruga', () => {
  // Wąż stojący na ogonie: leżącemu podłoga tłumi ugięcie w dół.
  const blinkAfterPoke = (x, y) => {
    const description = parseDrawing({ version: 1, width: 1000, height: 1000, strokes: [{ id: 1, points: segment(500, 100, 500, 900, 60), lineWidth: 12 }] });
    const rig = createRig(description, CALM);
    // Zwykłe mrugnięcia dopiero po ~5,5 s — w oknie pomiaru mruga tylko odruch.
    const eyes = createEyes(description, rig, CALM, { random: () => 0.999, gazeRandom: () => 0.999 });
    for (let frame = 0; frame < 60; frame += 1) {
      rig.update(FRAME_MS);
      eyes.update(rig.time());
    }
    const start = rig.time();
    if (x !== null) assert.equal(rig.poke(x, y, 10), true);
    for (let frame = 0; frame < 120; frame += 1) {
      rig.update(FRAME_MS);
      eyes.update(rig.time());
      if (eyes.openness() < 1) return rig.time() - start;
    }
    return Infinity;
  };
  // Przy głowie: 16% osi od góry (y ≈ 228).
  assert.ok(blinkAfterPoke(497, 228) < 0.1, 'mrugnięcie zaraz po stuknięciu przy głowie');
  assert.ok(blinkAfterPoke(490, 800) < 0.1, 'mrugnięcie po stuknięciu w dolną część ciała');
  assert.equal(blinkAfterPoke(null), Infinity, 'bez stuknięcia nie ma odruchu');
});

/** Klatki aż do chwili, w której rzucony stworek wyląduje i stanie (najwyżej 6 s); zwraca najwyższe położenie głowy. */
function land(rig) {
  let top = Infinity;
  for (let frame = 0; frame < 360 && rig.place.thrown(); frame += 1) {
    rig.update(FRAME_MS);
    top = Math.min(top, rig.chain.positions[1]);
  }
  assert.equal(rig.place.thrown(), false, 'stworek stanął');
  return top;
}

/** Kształt: odchyłka od rysunku przesuniętego razem ze stworkiem. */
function shapeDeviation(rig, description) {
  rig.pose();
  let worst = 0;
  const moved = rig.place.x();
  rig.strokes.forEach(({ points }, s) => {
    for (let i = 0; i < points.length; i += 2) {
      worst = Math.max(worst, Math.hypot(points[i] - description.strokes[s].points[i] - moved, points[i + 1] - description.strokes[s].points[i + 1]));
    }
  });
  return worst;
}

test('rzut (D-32): stuknięty z boku kleks odlatuje od palca, ląduje i stoi w kształcie rysunku w nowym miejscu', () => {
  const description = describeBlob();
  const length = description.axis.length;
  const rig = createRig(description, CALM);
  assert.equal(rig.poke(310, 500, 0, 'push'), true, 'palec przy lewym brzegu');
  land(rig);
  for (let frame = 0; frame < 120; frame += 1) rig.update(FRAME_MS);
  assert.ok(rig.place.x() > 0.3 * length, `droga ${rig.place.x() / length} osi w prawo`);
  assert.ok(shapeDeviation(rig, description) < 0.02 * length, `kształt: ${shapeDeviation(rig, description)}`);
});

test('po rzucie szturchnięcie sprężyste zostawia stworka w nowym miejscu, a nie wraca do rysunku', () => {
  const description = describeBlob();
  const rig = createRig(description, CALM);
  rig.poke(310, 500, 0, 'push');
  land(rig);
  for (let frame = 0; frame < 60; frame += 1) rig.update(FRAME_MS);
  const stood = rig.place.x();
  assert.equal(rig.poke(rig.chain.positions[6] - 190, rig.chain.positions[7], 40, 'spring'), true);
  for (let frame = 0; frame < 60; frame += 1) rig.update(FRAME_MS);
  assert.equal(rig.poke(rig.chain.positions[6] + 190, rig.chain.positions[7] - 40, 40), true, 'bez trybu — sprężyste');
  assert.equal(rig.place.thrown(), false, 'sprężyste nie rzuca');
  for (let frame = 0; frame < 240; frame += 1) rig.update(FRAME_MS);
  assert.ok(Math.abs(rig.place.x() - stood) < 0.02 * description.axis.length, `przesunął się o ${rig.place.x() - stood}`);
});

test('stuknięcie od dołu to skok, a energia starcza na dwa mocne: kolejne są słabsze, po odpoczynku znów pełne (D-32)', () => {
  const description = describeBlob();
  const rig = createRig(description, CALM);
  const jump = () => {
    const from = rig.chain.positions[1];
    assert.equal(rig.poke(rig.chain.positions[6], rig.chain.positions[7] + 190, 60, 'push'), true);
    return (from - land(rig)) / description.axis.length;
  };
  const first = jump();
  assert.ok(first > 0.25, `pierwszy skok na ${first} osi`);
  assert.ok(rig.energy() < 1);
  // Stukanie w locie: stworek nie wisi w powietrzu.
  const ground = rig.chain.positions[1];
  let highest = 0;
  let airborne = 0;
  let longest = 0;
  for (let frame = 0; frame < 600; frame += 1) {
    if (frame % 5 === 0) rig.poke(rig.chain.positions[6], rig.chain.positions[7] + 190, 80, 'push');
    rig.update(FRAME_MS);
    highest = Math.max(highest, (ground - rig.chain.positions[1]) / description.axis.length);
    airborne = rig.place.standing() ? 0 : airborne + 1 / 60;
    longest = Math.max(longest, airborne);
  }
  assert.ok(longest < 2.5, `w powietrzu ${longest} s bez przerwy`);
  land(rig);
  for (let frame = 0; frame < 180; frame += 1) rig.update(FRAME_MS);
  assert.equal(rig.energy(), 1, 'po 3 s na podłodze pełna energia');
  assert.ok(Math.abs(jump() - first) < 0.1, 'i skok jak na początku');
});

test('chybione stuknięcie i stuknięcie sprężyste nie kosztują energii', () => {
  const rig = createRig(describeBlob(), CALM);
  assert.equal(rig.poke(2000, 500, 10, 'push'), false);
  assert.equal(rig.poke(310, 500, 10, 'spring'), true);
  assert.equal(rig.energy(), 1);
  assert.equal(rig.poke(310, 500, 10, 'push'), true);
  assert.ok(rig.energy() < 1);
});

test('granice sceny: seria rzutów we wszystkie strony nie wypycha tuszu za ściany, podłogę ani sufit', () => {
  const description = describeBlob();
  const rig = createRig(description); // z falowaniem i oddechem — jak na ekranie
  assert.equal(rig.setBounds(100, 50, 1000, 1000), true);
  let outside = -Infinity;
  for (let frame = 0; frame < 1200; frame += 1) {
    if (frame % 20 === 0) {
      const angle = frame; // kolejne strony
      rig.poke(rig.chain.positions[6] + 190 * Math.cos(angle), rig.chain.positions[7] + 190 * Math.sin(angle), 60, 'push');
    }
    rig.update(FRAME_MS);
    rig.pose();
    for (const { points } of rig.strokes) {
      for (let i = 0; i < points.length; i += 2) outside = Math.max(outside, 100 - points[i], points[i] - 1000, 50 - points[i + 1], points[i + 1] - 1000);
    }
  }
  // Na ułamek sekundy, w serii rzut co 0,3 s prosto w ściany: pomiar 6% osi, a dawna kotwica wypuszczała 8%.
  assert.ok(outside < 0.08 * description.axis.length, `tusz ${outside} j. za sceną`);
});

test('wynik trafienia: miejsce wzdłuż ciała, odległość od sylwetki i od osi; siła mnoży impuls (E12-01)', () => {
  const chain = { count: 3, velocities: new Float64Array(6) };
  const body = {
    strokes: [{ pins: [0, -20, 0, 20, 0.5, -20, 0.5, 20, 1, -20, 1, 20], lineWidth: 0 }],
    masses: [1, 1, 1],
    axisLength: 200,
    girth: 0.1,
    place: (s, d, target) => Object.assign(target, { x: 200 * s, y: d, dirX: 1, dirY: 0 }),
  };
  const poker = createPoke(chain, body, CREATURE_CONFIG.poke);
  const close = (values, expected) => values.forEach((value, i) => assert.ok(Math.abs(value - expected[i]) < 1e-6, `${values}`));
  assert.equal(poker.hits(50, 12, 0), true);
  close([...poker.hit], [0.25, 0, 12]);
  assert.equal(poker.hits(150, 30, 15), true);
  close([...poker.hit], [0.75, 10, 10]);
  assert.equal(poker.poke(50, 12, 0), true);
  const usual = [...chain.velocities];
  chain.velocities.fill(0);
  poker.poke(50, 12, 0, 3);
  close([...chain.velocities], usual.map((value) => 3 * value));
});

/** Czworonóg z boku: oś w poziomie, cztery nogi tuszem z boku osi. */
function describeAnimal() {
  const ring = [];
  for (let i = 0; i <= 60; i += 1) ring.push(500 + 220 * Math.cos((2 * Math.PI * i) / 60), 450 + 80 * Math.sin((2 * Math.PI * i) / 60));
  const legs = [330, 430, 580, 680].map((x, i) => ({ id: 2 + i, points: segment(x, 510, x, 680, 12), lineWidth: 12 }));
  return parseDrawing({ version: 1, width: 1000, height: 1000, strokes: [{ id: 1, points: ring, lineWidth: 12 }, ...legs] });
}

test('rzut idzie od palca także przy nogach daleko od osi: czworonóg stuknięty z lewej leci w prawo, a z prawej w lewo (D-32)', () => {
  for (const [x, y, side] of [[322, 620, 1], [322, 560, 1], [282, 450, 1], [688, 620, -1], [718, 450, -1]]) {
    const description = describeAnimal();
    const rig = createRig(description, CALM);
    rig.setBounds(-1500, -2000, 2500, description.bounds.maxY);
    for (let frame = 0; frame < 60; frame += 1) rig.update(FRAME_MS);
    assert.equal(rig.poke(x, y, 40, 'push'), true);
    land(rig);
    const moved = (side * rig.place.x()) / description.axis.length;
    assert.ok(moved > 0.15, `stuknięty w (${x}, ${y}) przesunął się o ${moved.toFixed(2)} osi w stronę od palca`);
  }
});

test('palec w podłożu pod stopami to stuknięcie od dołu, a obok stworka — pudło (E12-05)', () => {
  const description = describeBlob();
  const floor = description.bounds.maxY;
  const rig = createRig(description, CALM);
  assert.equal(rig.poke(500, floor + 150, 20, 'push'), true, 'głęboko w podłożu');
  const from = rig.chain.positions[1];
  assert.ok(from - land(rig) > 0.2 * description.axis.length, 'skok');
  assert.equal(createRig(description, CALM).poke(900, floor + 50, 20, 'push'), false, 'podłoże obok');
});

test('seria 30 stuknięć sprężystych na sekundę nie przenosi stworka, a spokojne stuknięcia mają pełną siłę (E12-05)', () => {
  const description = describeBlob();
  const unit = description.axis.length;
  const rig = createRig(description, CALM);
  for (let frame = 0; frame < 60; frame += 1) rig.update(FRAME_MS);
  let farthest = 0;
  for (let frame = 0; frame < 180; frame += 1) {
    if (frame % 2 === 0) rig.poke([310, 690, 500][(frame / 2) % 3], 520, 20, 'spring');
    rig.update(FRAME_MS);
    farthest = Math.max(farthest, Math.abs(rig.place.x()));
  }
  assert.ok(farthest < 0.15 * unit, `odszedł na ${(farthest / unit).toFixed(3)} osi`);
  assert.equal(rig.energy(), 1, 'bez kosztu energii');
  const kick = (pause) => {
    const fresh = createRig(description, CALM);
    fresh.poke(310, 500, 0, 'spring');
    for (let frame = 0; frame < pause; frame += 1) fresh.update(FRAME_MS);
    const before = Float64Array.from(fresh.chain.velocities);
    fresh.poke(fresh.chain.positions[6] - 190, 500, 20, 'spring');
    return Math.hypot(...fresh.chain.velocities.map((value, i) => value - before[i]));
  };
  assert.ok(kick(2) < 0.5 * kick(30), 'zaraz po poprzednim słabsze');
});

test('stuknięcie sprężyste, które na chwilę odrywa stopy, nie zmienia miejsca stworka (E12-05)', () => {
  const description = describeAnimal();
  const rig = createRig(description, CALM);
  for (let frame = 0; frame < 120; frame += 1) rig.update(FRAME_MS);
  const home = rig.place.x();
  let away = 0;
  let lifted = 0;
  for (let frame = 0; frame < 300; frame += 1) {
    if (frame % 12 === 0 && frame < 240) rig.poke(330, 600, 40, 'spring');
    rig.update(FRAME_MS);
    if (!rig.place.standing()) lifted += 1;
    away = Math.max(away, Math.abs(rig.place.x() - home));
  }
  for (let frame = 0; frame < 120; frame += 1) rig.update(FRAME_MS);
  const left = Math.abs(rig.place.x() - home) / description.axis.length;
  assert.ok(lifted > 0, 'próba nie oderwała stóp');
  assert.ok(left < 0.02, `po serii ${left.toFixed(4)} osi od miejsca (w trakcie do ${(away / description.axis.length).toFixed(3)})`);
});

test('tryb „spring” kołysze całym ciałem: głowa odchyla się od palca także po stuknięciu w dolną część, a stopy prawie stoją (D-32)', () => {
  const description = parseDrawing({ version: 1, width: 1000, height: 1000, strokes: [{ id: 1, points: segment(500, 100, 500, 900, 60), lineWidth: 12 }] });
  for (const y of [300, 500, 700]) {
    const rig = createRig(description, CALM);
    for (let frame = 0; frame < 60; frame += 1) rig.update(FRAME_MS);
    const { positions, count } = rig.chain;
    const [head, foot] = [positions[0], positions[2 * count - 2]];
    assert.equal(rig.poke(488, y, 20, 'spring'), true);
    let sway = 0;
    let slide = 0;
    for (let frame = 0; frame < 40; frame += 1) {
      rig.update(FRAME_MS);
      sway = Math.max(sway, positions[0] - head);
      slide = Math.max(slide, Math.abs(positions[2 * count - 2] - foot));
    }
    assert.ok(sway > 0.04 * description.axis.length, `stuknięty na ${y}: głowa o ${(sway / description.axis.length).toFixed(3)} osi`);
    assert.ok(slide < 0.06 * description.axis.length, `stuknięty na ${y}: stopy o ${(slide / description.axis.length).toFixed(3)} osi`);
  }
});
