// Testy szkieletu (E4-03, D-13; od E12-05 na wspólnym ciele): stały krok z akumulatorem, limit skoku
// czasu, spoczynek na podłodze (pierwsza poza odtwarza rysunek co do punktu, a stojące ciało zostaje
// w nim z dokładnością do ułamka jednostki), powrót po zaburzeniu i brak rozjechania w długiej
// symulacji. Opis postaci pochodzi z prawdziwego parsera (E4-02).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseDrawing } from '../../src/creature/creature-parser.js';
import { createRig } from '../../src/creature/rig.js';
import { CREATURE_CONFIG } from '../../src/creature/creature-config.js';

// Konfiguracja z wyciszonym ruchem spoczynkowym (falowanie i oddychanie): testy czystej fizyki szkieletu.
const NO_BREATH = Object.freeze({ ...CREATURE_CONFIG.breathing, depth: 0 });
const CALM = Object.freeze({
  ...CREATURE_CONFIG,
  idle: Object.freeze({ ...CREATURE_CONFIG.idle, swayFraction: 0 }),
  breathing: NO_BREATH,
});
// Samo falowanie, bez oddychania — do testów, które mierzą grubość ciała z innych przyczyn.
const SWAY_ONLY = Object.freeze({ ...CREATURE_CONFIG, breathing: NO_BREATH });
// Samo oddychanie, bez falowania — kręgosłup stoi, zmienia się tylko grubość.
const BREATH_ONLY = Object.freeze({ ...CREATURE_CONFIG, idle: Object.freeze({ ...CREATURE_CONFIG.idle, swayFraction: 0 }) });

// Stojące ciało: ile jednostek rysunku (kartka ma 1000) może odejść od pozy z rysunku. Podłoga niesie je impulsami,
// więc to nie równość co do bitu, ale daleko poniżej grubości kreski.
const STANDS = 0.5;
// Najbardziej bezwzględne kopnięcie: limit prędkości węzła wspólnego ciała (wielkości postaci na sekundę).
const speedLimit = ({ bounds, axis }) => CREATURE_CONFIG.body.maxSpeed * Math.max(bounds.diag, axis.length);
// Odcinek w najgorszej chwili najmocniejszego kopnięcia: pasmo z ustawień i zapas na jeden krok uderzenia.
const STRETCH_LIMIT = CREATURE_CONFIG.play.stretch + 0.15;

function segment(x0, y0, x1, y1, n = 9) {
  const points = [];
  for (let i = 0; i < n; i += 1) {
    const f = i / (n - 1);
    points.push(x0 + (x1 - x0) * f, y0 + (y1 - y0) * f);
  }
  return points;
}

/** Opis pionowego stworka: ciało, ukośna kreska i oko-kropka. */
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

/** Największa odległość zdeformowanych punktów od punktów rysunku. */
function maxDeviation(rig, description) {
  let worst = 0;
  for (let s = 0; s < rig.strokes.length; s += 1) {
    const source = description.strokes[s].points;
    const deformed = rig.strokes[s].points;
    for (let i = 0; i < source.length; i += 2) {
      const distance = Math.hypot(deformed[i] - source[i], deformed[i + 1] - source[i + 1]);
      if (distance > worst) worst = distance;
    }
  }
  return worst;
}

/**
 * Ustawia łańcuch w czysty łuk: segmenty o długości spoczynkowej, kierunek skręca równomiernie
 * o totalTurn radianów na całym ciele. Bez kroku fizyki — czysta geometria pozy (jak w E5-01).
 */
function bendChain(rig, description, totalTurn) {
  const { chain } = rig;
  const segments = chain.count - 1;
  const step = totalTurn / (segments - 1);
  const segLen = description.axis.length / segments;
  let angle = Math.atan2(description.axis.dirY, description.axis.dirX);
  let x = chain.restPose[0];
  let y = chain.restPose[1];
  for (let i = 1; i < chain.count; i += 1) {
    x += Math.cos(angle) * segLen;
    y += Math.sin(angle) * segLen;
    chain.positions[2 * i] = x;
    chain.positions[2 * i + 1] = y;
    angle += step;
  }
}

/** Opis z jednej długiej kreski wzdłuż kartki — oś pewna, do testów geometrii ramki. */
function describeSpineStroke() {
  return parseDrawing({
    version: 1,
    width: 1000,
    height: 1000,
    strokes: [{ id: 1, points: segment(500, 150, 500, 850, 15), lineWidth: 12 }],
  });
}

test('bez falowania poza odtwarza rysunek co do punktu — także po długim czasie', () => {
  const description = describeBody();
  const rig = createRig(description, CALM);
  assert.ok(maxDeviation(rig, description) < 1e-9, 'poza od pierwszej klatki');
  // 10 minut animacji bez zaburzeń: akumulator i fizyka nie wnoszą dryfu (test etapu).
  for (let i = 0; i < 6000; i += 1) rig.update(100);
  rig.pose();
  assert.ok(maxDeviation(rig, description) < STANDS, `poza po 10 minutach: ${maxDeviation(rig, description)}`);
});

test('falowanie spoczynkowe: stworek się rusza, ale kształt zostaje w ryzach — też po 10 minutach', () => {
  const description = describeBody();
  const rig = createRig(description);
  const bound = 3 * CREATURE_CONFIG.idle.swayFraction * description.axis.length + 1;
  let peak = 0;
  for (let i = 0; i < 120; i += 1) {
    rig.update(100);
    rig.pose();
    peak = Math.max(peak, maxDeviation(rig, description));
  }
  assert.ok(peak > 2, `ruch zbyt mały, by było go widać: ${peak}`);
  assert.ok(peak <= bound, `wychylenie ${peak} ponad granicę ${bound}`);
  for (let i = 0; i < 6000; i += 1) rig.update(100);
  rig.pose();
  assert.ok(maxDeviation(rig, description) <= bound, `po 10 minutach: ${maxDeviation(rig, description)}`);
});

test('bardzo duży rysunek: długa kreska przez całą kartkę 1000×2000 i wiele kresek — falowanie w ryzach', () => {
  const strokes = [];
  const long = [];
  for (let i = 0; i < 400; i += 1) {
    long.push(Math.round((500 + 450 * Math.sin(i / 7)) * 10) / 10, Math.round((50 + (1900 * i) / 399) * 10) / 10);
  }
  strokes.push({ id: 1, points: long, lineWidth: 12 });
  for (let k = 0; k < 40; k += 1) {
    strokes.push({ id: k + 2, points: segment(50 + k * 20, 100 + k * 40, 150 + k * 20, 160 + k * 40, 5), lineWidth: 7 });
  }
  const description = parseDrawing({ version: 1, width: 1000, height: 2000, strokes });
  const rig = createRig(description);
  const bound = 3 * CREATURE_CONFIG.idle.swayFraction * description.axis.length + 1;
  for (let i = 0; i < 600; i += 1) rig.update(100); // minuta animacji
  rig.pose();
  const deviation = maxDeviation(rig, description);
  assert.ok(deviation <= bound, `odchylenie ${deviation} ponad granicę ${bound}`);
  for (const stroke of rig.strokes) {
    for (const value of stroke.points) assert.ok(Number.isFinite(value), `punkt ${value}`);
  }
});

test('zegar symulacji rośnie o wykonane kroki i stoi bez update', () => {
  const rig = createRig(describeBody());
  assert.equal(rig.time(), 0);
  rig.update(100); // 12 pełnych kroków po 8 ms, 4 ms zostają w akumulatorze
  assert.ok(Math.abs(rig.time() - 0.096) < 1e-12, `zegar: ${rig.time()}`);
  rig.pose();
  assert.ok(Math.abs(rig.time() - 0.096) < 1e-12, 'pose nie przesuwa zegara');
});

test('akumulator stałego kroku: podział czasu na klatki nie zmienia wyniku', () => {
  const first = createRig(describeBody());
  const second = createRig(describeBody());
  for (const rig of [first, second]) {
    rig.chain.positions[2] += 40;
    rig.chain.velocities[6] = 50;
  }
  first.update(4);
  first.update(4);
  first.update(8);
  second.update(16);
  assert.deepEqual(Array.from(first.chain.positions), Array.from(second.chain.positions));
});

test('limit skoku czasu: powrót z nieaktywnej karty liczy się jak jedna krótka klatka', () => {
  const first = createRig(describeBody());
  const second = createRig(describeBody());
  for (const rig of [first, second]) rig.chain.positions[4] += 70;
  first.update(10 * 60 * 1000);
  second.update(CREATURE_CONFIG.physics.maxFrameDeltaMs);
  assert.deepEqual(Array.from(first.chain.positions), Array.from(second.chain.positions));
});

test('błędny czas klatki (NaN, ujemny) to zero: fizyka nie staje na zawsze', () => {
  const rig = createRig(describeBody());
  for (const wrong of [Number.NaN, -16, undefined]) assert.equal(rig.update(wrong), 0);
  assert.equal(rig.time(), 0);
  rig.update(100);
  assert.ok(Math.abs(rig.time() - 0.096) < 1e-12, `zegar po błędnych klatkach: ${rig.time()}`);
});

test('po zaburzeniu kształt wraca do rysunku', () => {
  const description = describeBody();
  const rig = createRig(description, CALM);
  rig.chain.positions[6] += 60;
  rig.chain.positions[7] -= 30;
  for (let i = 0; i < 50; i += 1) rig.update(100);
  rig.pose();
  // Kształt wraca dokładnie, a stworek stoi tam, gdzie po szarpnięciu stanął.
  const moved = rig.place.x();
  for (const stroke of rig.strokes) for (let i = 0; i < stroke.points.length; i += 2) stroke.points[i] -= moved;
  assert.ok(maxDeviation(rig, description) < 0.01 * description.axis.length, `odchylenie ${maxDeviation(rig, description)}`);
});

test('zgięcie kręgosłupa deformuje kreski spójnie: głowa stoi, ogon idzie za węzłem', () => {
  const description = parseDrawing({
    version: 1,
    width: 1000,
    height: 1000,
    strokes: [{ id: 1, points: segment(500, 200, 500, 800, 13), lineWidth: 12 }],
  });
  const rig = createRig(description);
  const tail = (rig.chain.count - 1) * 2;
  rig.chain.positions[tail] += 100; // ogon w bok, bez kroku fizyki — czysta geometria pozy
  rig.pose();
  const body = rig.strokes[0].points;
  assert.ok(Math.abs(body[0] - 500) < 1e-9, 'początek (głowa) bez zmian');
  assert.ok(Math.abs(body[1] - 200) < 1e-9, 'początek (głowa) bez zmian w pionie');
  const last = body.length - 2;
  assert.ok(Math.abs(body[last] - 600) < 1e-9, `koniec kreski za węzłem ogona: x = ${body[last]}`);
});

test('ramka jest ciągła: punkt odsunięty w bok nie skacze na granicach segmentów (E5-02)', () => {
  const description = describeSpineStroke();
  const rig = createRig(description);
  bendChain(rig, description, (2 * Math.PI) / 3); // zgięcie 120° — stara ramka skakała o dziesiątki jednostek
  const d = 0.25 * description.axis.length;
  const before = { x: 0, y: 0 };
  const after = { x: 0, y: 0 };
  const segments = rig.chain.count - 1;
  for (let k = 1; k < segments; k += 1) {
    const s = k / segments;
    rig.locate(s - 1e-6, d, before);
    rig.locate(s + 1e-6, d, after);
    const jump = Math.hypot(after.x - before.x, after.y - before.y);
    assert.ok(jump < 0.05, `skok ${jump} przy węźle ${k}`);
  }
});

test('przy zgięciu tusz odsunięty w bok nie zawraca po wewnętrznej stronie łuku (E5-02)', () => {
  const description = describeSpineStroke();
  const rig = createRig(description);
  bendChain(rig, description, Math.PI / 3); // zgięcie 60°
  const probe = { x: 0, y: 0 };
  for (const side of [-1, 1]) {
    const d = side * 0.2 * description.axis.length;
    let prevX = 0;
    let prevY = 0;
    let prevDx = 0;
    let prevDy = 0;
    for (let i = 0; i <= 400; i += 1) {
      rig.locate(i / 400, d, probe);
      if (i > 0) {
        const dx = probe.x - prevX;
        const dy = probe.y - prevY;
        if (i > 1) assert.ok(dx * prevDx + dy * prevDy >= 0, `tusz zawraca przy s=${i / 400}, d=${d}`);
        prevDx = dx;
        prevDy = dy;
      }
      prevX = probe.x;
      prevY = probe.y;
    }
  }
});

test('na prostym kręgosłupie ramka odtwarza odwzorowanie osi parsera także poza osią (E5-02)', () => {
  const description = describeBody();
  const rig = createRig(description, CALM);
  const { axis } = description;
  const target = { x: 0, y: 0 };
  for (const [s, d] of [[0, 0], [0.5, 120], [0.37, -80], [1, 45], [0.999, 200]]) {
    rig.locate(s, d, target);
    const ex = axis.headX + axis.dirX * s * axis.length + axis.normX * d;
    const ey = axis.headY + axis.dirY * s * axis.length + axis.normY * d;
    const off = Math.hypot(target.x - ex, target.y - ey);
    assert.ok(off < 1e-9, `(s=${s}, d=${d}) odchyłka ${off}`);
  }
});

test('dynamika zależy od wielkości: mały stworek faluje szybciej niż duży (E5-03)', () => {
  // Przejścia bocznego wychylenia ogona przez zero w 30 s — miara częstotliwości falowania.
  const crossings = (description) => {
    const rig = createRig(description);
    const { normX, normY } = description.axis;
    const rest = rig.chain.restPose;
    const tail = (rig.chain.count - 1) * 2;
    let count = 0;
    let prev = 0;
    for (let i = 0; i < 1800; i += 1) {
      rig.update(1000 / 60);
      const off =
        (rig.chain.positions[tail] - rest[tail]) * normX + (rig.chain.positions[tail + 1] - rest[tail + 1]) * normY;
      if (i > 60 && prev < 0 && off >= 0) count += 1;
      prev = off;
    }
    return count;
  };
  const small = crossings(parseDrawing({ version: 1, width: 1000, height: 1000, strokes: [{ id: 1, points: [500, 500], lineWidth: 12 }] }));
  const large = crossings(
    parseDrawing({ version: 1, width: 1000, height: 2000, strokes: [{ id: 1, points: segment(100, 100, 900, 1900, 40), lineWidth: 12 }] }),
  );
  assert.ok(small > large * 1.8, `mały ${small} przejść vs duży ${large}`);
  assert.ok(small >= 12 && large <= 11, `wartości poza oczekiwanym rzędem: ${small}, ${large}`);
});

test('wydłużony stworek faluje falą wędrującą, okrągły kołysze się w całości (E5-03)', () => {
  // Średnia liczba zmian znaku wychylenia wzdłuż ciała: fala wędrująca daje ich wyraźnie więcej.
  const signChanges = (description) => {
    const rig = createRig(description);
    const { normX, normY } = description.axis;
    const rest = rig.chain.restPose;
    let total = 0;
    let frames = 0;
    for (let i = 0; i < 720; i += 1) {
      rig.update(1000 / 60);
      if (i < 120) continue; // rozbieg 2 s
      let changes = 0;
      let prevSign = 0;
      for (let n = 0; n < rig.chain.count; n += 1) {
        const off =
          (rig.chain.positions[2 * n] - rest[2 * n]) * normX + (rig.chain.positions[2 * n + 1] - rest[2 * n + 1]) * normY;
        const sign = off > 1e-9 ? 1 : off < -1e-9 ? -1 : 0;
        if (sign !== 0 && prevSign !== 0 && sign !== prevSign) changes += 1;
        if (sign !== 0) prevSign = sign;
      }
      total += changes;
      frames += 1;
    }
    return total / frames;
  };
  const ring = [];
  for (let i = 0; i < 48; i += 1) {
    ring.push(500 + 200 * Math.cos((2 * Math.PI * i) / 48), 500 + 200 * Math.sin((2 * Math.PI * i) / 48));
  }
  // Wąż stojący na ogonie: leżący opiera się o podłogę całą długością i faluje słabiej.
  const snake = signChanges(
    parseDrawing({ version: 1, width: 1000, height: 1000, strokes: [{ id: 1, points: segment(500, 100, 500, 900, 40), lineWidth: 12 }] }),
  );
  const blob = signChanges(parseDrawing({ version: 1, width: 1000, height: 1000, strokes: [{ id: 1, points: ring, lineWidth: 12 }] }));
  assert.ok(snake > blob + 0.7, `wąż ${snake} vs kleks ${blob}`);
  // Fala tylko odkształca ciało, a nie przesuwa go (body.flex), więc i kleks ma węzły po obu stronach osi.
  assert.ok(snake > 2.3 && blob < 2, `wartości poza oczekiwanym rzędem: ${snake}, ${blob}`);
});

/** Największe względne odchylenie długości segmentu kręgosłupa od długości spoczynkowej. */
function maxStretch(rig) {
  const { chain } = rig;
  let worst = 0;
  for (let i = 0; i < chain.count - 1; i += 1) {
    const length = Math.hypot(
      chain.positions[2 * i + 2] - chain.positions[2 * i],
      chain.positions[2 * i + 3] - chain.positions[2 * i + 1],
    );
    const rest = Math.hypot(
      chain.restPose[2 * i + 2] - chain.restPose[2 * i],
      chain.restPose[2 * i + 3] - chain.restPose[2 * i + 1],
    );
    worst = Math.max(worst, Math.abs(length - rest) / rest);
  }
  return worst;
}

test('gwałtowne zaburzenie: rozciąg segmentów zostaje w paśmie w każdej klatce (E5-04)', () => {
  const description = describeBody();
  const rig = createRig(description);
  // Głowa wystrzelona w bok, ogon szarpnięty o pół ciała — dawniej segmenty rozciągały się o 40–130%.
  rig.chain.velocities[0] = 1e6;
  const tail = (rig.chain.count - 1) * 2;
  rig.chain.positions[tail] += 300;
  rig.chain.positions[tail + 1] += 150;
  for (let frame = 0; frame < 600; frame += 1) {
    // Co dwie sekundy kolejny losowo-deterministyczny kopniak w inny węzeł.
    if (frame % 120 === 60) rig.chain.velocities[2 * ((frame / 60) % rig.chain.count) + 1] = -5e5;
    rig.update(1000 / 60);
    assert.ok(maxStretch(rig) < STRETCH_LIMIT, `klatka ${frame}: rozciąg ${maxStretch(rig)}`);
  }
  // Po zaburzeniach stworek stoi prosto i w kształcie z rysunku, w nowym miejscu na podłodze.
  for (let i = 0; i < 300; i += 1) rig.update(1000 / 60);
  rig.pose();
  const bound = 3 * CREATURE_CONFIG.idle.swayFraction * description.axis.length + 1;
  const moved = rig.place.x();
  for (const stroke of rig.strokes) for (let i = 0; i < stroke.points.length; i += 2) stroke.points[i] -= moved;
  assert.ok(maxDeviation(rig, description) <= bound, `po zaburzeniach: ${maxDeviation(rig, description)}`);
});

test('limit prędkości jest względny do osi: malutki stworek ma go w swojej skali (E5-04)', () => {
  const description = parseDrawing({
    version: 1,
    width: 1000,
    height: 1000,
    strokes: [{ id: 1, points: [500, 500], lineWidth: 12 }],
  });
  const rig = createRig(description);
  // Zapas na poprawki położeń w tym samym kroku.
  const limit = 1.6 * speedLimit(description);
  for (let i = 0; i < rig.chain.count * 2; i += 1) rig.chain.velocities[i] = i % 2 === 0 ? 1e6 : -1e6;
  rig.update(CREATURE_CONFIG.physics.stepMs);
  for (let i = 0; i < rig.chain.count; i += 1) {
    const speed = Math.hypot(rig.chain.velocities[2 * i], rig.chain.velocities[2 * i + 1]);
    assert.ok(speed <= limit + 1e-6, `węzeł ${i}: prędkość ${speed} ponad limit ${limit}`);
  }
  // Ten sam zabójczy impuls nie rozrywa geometrii malutkiego stworka (dawniej: setki procent).
  for (let frame = 0; frame < 120; frame += 1) {
    rig.update(1000 / 60);
    assert.ok(maxStretch(rig) < STRETCH_LIMIT, `klatka ${frame}: ${maxStretch(rig)}`);
  }
});

test('wartość nieskończona zapisana w łańcuchu nie zabiera stworka z ekranu (E5-04)', () => {
  const description = describeBody();
  const rig = createRig(description);
  assert.equal(rig.update(1000 / 60), 0, 'zdrowy stworek: bezpiecznik niczego nie naprawia');
  rig.chain.positions[4] = Number.NaN;
  rig.chain.velocities[7] = Number.POSITIVE_INFINITY;
  assert.ok(rig.update(1000 / 60) > 0, 'update zgłasza naprawione węzły — wołający wpisuje to do dziennika');
  rig.pose();
  for (const stroke of rig.strokes) {
    for (const value of stroke.points) assert.ok(Number.isFinite(value), `punkt ${value}`);
  }
  for (let i = 0; i < 300; i += 1) rig.update(1000 / 60);
  rig.pose();
  const bound = 3 * CREATURE_CONFIG.idle.swayFraction * description.axis.length + 1 + Math.abs(rig.place.x());
  assert.ok(maxDeviation(rig, description) <= bound, `po powrocie: ${maxDeviation(rig, description)}`);
});

/** Kręgosłup stoi w pozie z rysunku. */
function assertStands(rig) {
  rig.chain.positions.forEach((value, i) => assert.ok(Math.abs(value - rig.chain.restPose[i]) < STANDS, `współrzędna ${i}: ${value - rig.chain.restPose[i]}`));
}

/** Skala grubości ciała w miejscu s: stosunek bieżącego odsunięcia punktu (s, d) od osi do d. */
function widthAt(rig, s) {
  const onAxis = { x: 0, y: 0 };
  const beside = { x: 0, y: 0 };
  rig.locate(s, 0, onAxis);
  rig.locate(s, 100, beside);
  return Math.hypot(beside.x - onAxis.x, beside.y - onAxis.y) / 100;
}

test('squash & stretch: szarpnięta wzdłuż osi głowa chudnie, a potem wraca do grubości z rysunku (E5-05)', () => {
  const description = describeBody();
  const rig = createRig(description, CALM);
  assert.ok(Math.abs(widthAt(rig, 0.05) - 1) < 1e-12, `przed szarpnięciem grubość z rysunku: ${widthAt(rig, 0.05)}`);
  // Głowa wystrzelona od ciała wzdłuż osi: pierwsze odcinki rozciągają się do brzegu pasma. (Ogon stoi na podłodze.)
  const speed = speedLimit(description);
  rig.chain.velocities[0] = -description.axis.dirX * speed;
  rig.chain.velocities[1] = -description.axis.dirY * speed;
  let thinnest = 1;
  for (let frame = 0; frame < 60; frame += 1) {
    rig.update(1000 / 60);
    thinnest = Math.min(thinnest, widthAt(rig, 0.05));
  }
  assert.ok(thinnest < 0.95, `głowa powinna wyraźnie schudnąć, najmniejsza grubość: ${thinnest}`);
  assert.ok(thinnest >= CREATURE_CONFIG.squashStretch.minScale, `poniżej widełek: ${thinnest}`);
  for (let frame = 0; frame < 600; frame += 1) rig.update(1000 / 60);
  assert.ok(Math.abs(widthAt(rig, 0.05) - 1) < 1e-3, `po 10 s grubość ${widthAt(rig, 0.05)}`);
});

test('w spoczynku grubość nie pompuje: falowanie zmienia ją najwyżej o ok. procent (E5-05)', () => {
  const rig = createRig(describeBody(), SWAY_ONLY);
  let worst = 0;
  for (let frame = 0; frame < 3600; frame += 1) {
    rig.update(1000 / 60);
    for (const s of [0.1, 0.5, 0.9]) worst = Math.max(worst, Math.abs(widthAt(rig, s) - 1));
  }
  assert.ok(worst < 0.015, `grubość odchyla się w spoczynku o ${worst}`);
});

test('oddychanie: tułów miarowo grubieje i wraca do rysunku, a kręgosłup stoi (E5-06)', () => {
  const description = describeBody();
  const rig = createRig(description, BREATH_ONLY);
  const { depth, depthVariation } = CREATURE_CONFIG.breathing;
  let thinnest = Infinity;
  let thickest = 0;
  let exhaled = 0;
  for (let frame = 0; frame < 1800; frame += 1) {
    rig.update(1000 / 60);
    const width = widthAt(rig, 0.4); // okolica najgęstszego tuszu: tułów
    thinnest = Math.min(thinnest, width);
    thickest = Math.max(thickest, width);
    if (frame > 60 && width < 1 + depth * 0.02) exhaled += 1;
  }
  assert.ok(thinnest >= 1 - 1e-12, `oddech tylko dodaje grubości, najmniej: ${thinnest}`);
  assert.ok(thickest > 1 + depth * 0.5, `tułów powinien wyraźnie grubieć, najwięcej: ${thickest}`);
  assert.ok(thickest <= 1 + depth * (1 + depthVariation) + 1e-9, `ponad głębokość oddechu: ${thickest}`);
  assert.ok(exhaled > 0, 'między oddechami tułów wraca do grubości z rysunku');
  assertStands(rig);
});

test('pierwsza poza to dokładnie rysunek, także z oddychaniem i falowaniem (E5-06)', () => {
  const description = describeBody();
  const rig = createRig(description);
  assert.ok(maxDeviation(rig, description) < 1e-9, `odchyłka pierwszej pozy: ${maxDeviation(rig, description)}`);
});

test('podział czasu na klatki nie zmienia pozy: oddychanie liczy krokami symulacji (E5-06)', () => {
  const first = createRig(describeBody());
  const second = createRig(describeBody());
  for (let i = 0; i < 400; i += 1) {
    first.update(4);
    first.update(4);
    first.update(8);
    second.update(16);
  }
  first.pose();
  second.pose();
  for (let s = 0; s < first.strokes.length; s += 1) {
    assert.deepEqual(Array.from(first.strokes[s].points), Array.from(second.strokes[s].points));
  }
});

// --- Ustalenia z testów etapu 5: limit zgięcia zależny od obwodu i wygładzenie pozy między krokami. ---

/** Okrągły, gruby stworek: obrys leży w odległości połowy długości osi od kręgosłupa. */
function describeBlob() {
  const ring = [];
  for (let i = 0; i <= 96; i += 1) {
    ring.push(500 + 200 * Math.cos((2 * Math.PI * i) / 96), 500 + 200 * Math.sin((2 * Math.PI * i) / 96));
  }
  return parseDrawing({ version: 1, width: 1000, height: 1000, strokes: [{ id: 1, points: ring, lineWidth: 12 }] });
}

/**
 * Seria kopnięć w losowe węzły i strony (ziarno stałe): co 0,3 s przez 20 s, z prędkością trzech osi
 * na sekundę. Po każdej klatce woła `afterFrame`.
 */
function barrage(rig, description, afterFrame) {
  let seed = 7;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const speed = 3 * description.axis.length; // tyle dostaje lekki węzeł z najmocniejszego stuknięcia
  for (let frame = 0; frame < 1200; frame += 1) {
    if (frame % 18 === 0) {
      const node = Math.floor(random() * rig.chain.count);
      const angle = random() * 2 * Math.PI;
      rig.chain.velocities[2 * node] = Math.cos(angle) * speed;
      rig.chain.velocities[2 * node + 1] = Math.sin(angle) * speed;
    }
    rig.update(1000 / 60);
    afterFrame();
  }
}

test('obrys grubego stworka nie rozrywa się przy serii mocnych stuknięć: tusz rozciąga się najwyżej kilkukrotnie', () => {
  const description = describeBlob();
  const rig = createRig(description);
  const source = description.strokes[0].points;
  let worst = 0;
  let stretched = 0;
  let samples = 0;
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let frame = 0; frame < 1200; frame += 1) {
    if (frame % 18 === 0) {
      const node = Math.floor(random() * rig.chain.count);
      const angle = random() * 2 * Math.PI;
      rig.poke(rig.nodes[2 * node] - 20 * Math.cos(angle), rig.nodes[2 * node + 1] - 20 * Math.sin(angle), 60, 'push');
    }
    rig.update(1000 / 60);
    rig.pose();
    const now = rig.strokes[0].points;
    for (let i = 2; i < now.length; i += 2) {
      const drawn = Math.hypot(source[i] - source[i - 2], source[i + 1] - source[i - 1]);
      const ratio = Math.hypot(now[i] - now[i - 2], now[i + 1] - now[i - 1]) / drawn;
      worst = Math.max(worst, ratio);
      samples += 1;
      if (ratio > 3) stretched += 1;
    }
  }
  // Pomiar E12-05: ×4,2 na wspólnym ciele, ×4,1 na dawnych sprężynach.
  assert.ok(worst < 6, `największe rozciągnięcie odcinka obrysu: ×${worst}`);
  assert.ok(stretched / samples < 0.02, `odcinków rozciągniętych ponad trzykrotnie: ${(100 * stretched) / samples}%`);
});

test('poza przesuwa się równo z czasem mimo stałego kroku fizyki — bez schodków co klatkę', () => {
  // Miara schodkowania: średnia zmiana przesunięcia głowy między kolejnymi klatkami (ogon stoi na podłodze).
  // Zwraca ją osobno dla surowego stanu fizyki i dla pozy (rig.locate).
  const unevenness = (frameMs, frames) => {
    const rig = createRig(describeBody(), SWAY_ONLY);
    const drawn = { x: 0, y: 0 };
    let rawPrev = 0;
    let rawStep = 0;
    let rawSum = 0;
    let drawnPrev = 0;
    let drawnStep = 0;
    let drawnSum = 0;
    for (let frame = 0; frame < frames; frame += 1) {
      rig.update(frameMs);
      rig.locate(0, 0, drawn);
      const raw = rig.chain.positions[0];
      if (frame > 1) {
        rawSum += Math.abs(raw - rawPrev - rawStep);
        drawnSum += Math.abs(drawn.x - drawnPrev - drawnStep);
      }
      rawStep = raw - rawPrev;
      drawnStep = drawn.x - drawnPrev;
      rawPrev = raw;
      drawnPrev = drawn.x;
    }
    return { raw: rawSum / (frames - 2), drawn: drawnSum / (frames - 2) };
  };
  // Wzorzec bez schodków: klatka równa dokładnie dwóm krokom fizyki. Zmiana przesunięcia rośnie
  // z kwadratem długości klatki, stąd przeliczenie na klatkę 60 Hz.
  const stepMs = CREATURE_CONFIG.physics.stepMs;
  const smooth = unevenness(2 * stepMs, 1250).raw * (1000 / 60 / (2 * stepMs)) ** 2;
  // 60 Hz: klatki dostają na przemian 2 albo 3 kroki — surowa fizyka skacze, poza nie.
  const at60 = unevenness(1000 / 60, 1200);
  assert.ok(at60.raw > smooth * 1.8, `surowa fizyka powinna schodkować: ${at60.raw} wobec wzorca ${smooth}`);
  assert.ok(at60.drawn < smooth * 1.15, `poza przy 60 Hz: ${at60.drawn} wobec wzorca ${smooth}`);
  // 144 Hz: klatki dostają 0 albo 1 krok — poza jest wielokrotnie równiejsza od surowej fizyki.
  const at144 = unevenness(1000 / 144, 2880);
  assert.ok(at144.drawn < at144.raw / 5, `poza przy 144 Hz: ${at144.drawn} wobec surowej fizyki ${at144.raw}`);
});

test('klatka krótsza niż krok fizyki (ekran 200 Hz): poza i tak rusza się w każdej klatce', () => {
  const description = describeBody();
  const rig = createRig(description, SWAY_ONLY);
  for (let i = 0; i < 120; i += 1) rig.update(1000 / 60); // rozbieg falowania
  const drawn = { x: 0, y: 0 };
  rig.locate(1, 0, drawn);
  let previous = drawn.x;
  let frozen = 0;
  for (let frame = 0; frame < 200; frame += 1) {
    rig.update(5); // 5 ms < krok 8 ms: co druga–trzecia klatka nie dostaje żadnego kroku fizyki
    rig.locate(1, 0, drawn);
    if (drawn.x === previous) frozen += 1;
    previous = drawn.x;
  }
  assert.equal(frozen, 0, `klatek ze stojącą pozą: ${frozen}`);
});

test('zapis wprost do łańcucha widać w pozie od razu — także w trakcie animacji', () => {
  const description = parseDrawing({
    version: 1,
    width: 1000,
    height: 1000,
    strokes: [{ id: 1, points: segment(500, 200, 500, 800, 13), lineWidth: 12 }],
  });
  const rig = createRig(description, CALM);
  for (let i = 0; i < 30; i += 1) rig.update(1000 / 60);
  const tail = (rig.chain.count - 1) * 2;
  rig.chain.positions[tail] += 100; // np. zachowanie przestawia węzeł ogona
  rig.pose();
  const body = rig.strokes[0].points;
  assert.ok(Math.abs(body[body.length - 2] - 600) < 1e-9, `koniec kreski za węzłem: x = ${body[body.length - 2]}`);
});

test('zdeformowane kreski zachowują kształt rysunku dla renderera (id, grubość, liczba punktów)', () => {
  const description = describeBody();
  const rig = createRig(description);
  assert.equal(rig.strokes.length, description.strokes.length);
  for (let s = 0; s < rig.strokes.length; s += 1) {
    assert.equal(rig.strokes[s].id, description.strokes[s].id);
    assert.equal(rig.strokes[s].lineWidth, description.strokes[s].lineWidth);
    assert.equal(rig.strokes[s].points.length, description.strokes[s].points.length);
  }
});

// --- Pokrętła ciała dla zachowań i krok zachowań (K-4, E6-01). ---

test('pokrętła wyciszają ruch spoczynkowy: falowanie i oddech na zero — poza zostaje rysunkiem (E6-01)', () => {
  const description = describeBody();
  const rig = createRig(description);
  rig.controls.sway = 0;
  rig.controls.breath = 0;
  for (let i = 0; i < 600; i += 1) rig.update(100); // minuta
  rig.pose();
  assert.ok(maxDeviation(rig, description) < STANDS, `odchylenie ${maxDeviation(rig, description)}`);
});

test('pokrętło oddechu skaluje głębokość oddechu: połowa pokrętła — połowa przyrostu grubości (E6-01)', () => {
  const full = createRig(describeBody(), BREATH_ONLY);
  const half = createRig(describeBody(), BREATH_ONLY);
  half.controls.breath = 0.5;
  let compared = 0;
  for (let frame = 0; frame < 600; frame += 1) {
    full.update(1000 / 60);
    half.update(1000 / 60);
    const grown = widthAt(full, 0.4) - 1;
    if (grown > 1e-3) {
      compared += 1;
      const ratio = (widthAt(half, 0.4) - 1) / grown;
      assert.ok(Math.abs(ratio - 0.5) < 1e-6, `stosunek przyrostów grubości: ${ratio}`);
    }
  }
  assert.ok(compared > 100, `za mało chwil wdechu do porównania: ${compared}`);
});

test('mnożnik grubości zachowania poszerza ciało w poprzek osi od razu, a kręgosłup stoi (E6-01)', () => {
  const rig = createRig(describeBody(), CALM);
  rig.controls.girth.fill(1.2);
  rig.update(CREATURE_CONFIG.physics.stepMs); // jeden krok fizyki
  for (const s of [0, 0.3, 0.6, 1]) {
    assert.ok(Math.abs(widthAt(rig, s) - 1.2) < 1e-6, `grubość ${widthAt(rig, s)} przy s = ${s}`);
  }
  assertStands(rig);
});

test('mnożnik grubości w widełkach squash & stretch, NaN to grubość z rysunku (E6-01)', () => {
  const rig = createRig(describeBody(), CALM);
  const { minScale, maxScale } = CREATURE_CONFIG.squashStretch;
  const last = rig.chain.count - 1;
  rig.controls.girth[0] = 10;
  rig.controls.girth[last] = -3;
  rig.controls.girth[3] = Number.NaN;
  rig.update(CREATURE_CONFIG.physics.stepMs);
  assert.ok(Math.abs(widthAt(rig, 0) - maxScale) < 1e-6, `głowa: ${widthAt(rig, 0)}`);
  assert.ok(Math.abs(widthAt(rig, 1) - minScale) < 1e-6, `ogon: ${widthAt(rig, 1)}`);
  assert.ok(Math.abs(widthAt(rig, 3 / last) - 1) < 1e-6, `węzeł z NaN: ${widthAt(rig, 3 / last)}`);
  rig.pose();
  for (const stroke of rig.strokes) for (const value of stroke.points) assert.ok(Number.isFinite(value));
});

test('pokrętła falowania i oddechu: NaN działa jak domyślne, ponad 1 jak 1, ujemne jak 0 (E6-01)', () => {
  const normal = createRig(describeBody(), SWAY_ONLY);
  const broken = createRig(describeBody(), SWAY_ONLY);
  const muted = createRig(describeBody(), SWAY_ONLY);
  broken.controls.sway = Number.NaN;
  muted.controls.sway = -5;
  const breathing = createRig(describeBody(), BREATH_ONLY);
  const overfull = createRig(describeBody(), BREATH_ONLY);
  overfull.controls.breath = 3;
  for (let frame = 0; frame < 120; frame += 1) {
    for (const rig of [normal, broken, muted, breathing, overfull]) rig.update(1000 / 60);
    assert.equal(widthAt(overfull, 0.4), widthAt(breathing, 0.4));
  }
  assert.deepEqual(Array.from(broken.chain.positions), Array.from(normal.chain.positions));
  assertStands(muted);
});

test('krok zachowań: raz na każdy krok fizyki, z jego długością, przed krokiem fizyki (E6-01)', () => {
  const rig = createRig(describeBody(), CALM);
  const { stepMs } = CREATURE_CONFIG.physics;
  const calls = [];
  rig.update(stepMs * 3.5, (dt) => calls.push(dt));
  assert.deepEqual(calls, [stepMs / 1000, stepMs / 1000, stepMs / 1000]);
  rig.update(stepMs * 0.5, (dt) => calls.push(dt)); // reszta z akumulatora dopełnia czwarty krok
  assert.equal(calls.length, 4);
  // Prędkość nadana w kroku zachowań rusza węzeł już w tym samym kroku fizyki.
  const before = rig.chain.positions[0];
  rig.update(stepMs, () => {
    rig.chain.velocities[0] = 100;
  });
  assert.ok(rig.chain.positions[0] - before > 0.5, `węzeł przesunął się o ${rig.chain.positions[0] - before}`);
});

test('wspólny limit grubości: cała grubość ciała w widełkach squash & stretch, także z mnożnikiem trybu (E6-04)', () => {
  // Seria kopnięć ściska i rozciąga kręgosłup: squash & stretch dokłada do mnożnika trybu (do ~1,2)
  // albo odejmuje, oddech dodaje. Bez wspólnego limitu iloczyn wychodził poza widełki (do 2,2).
  const description = describeBlob();
  const { minScale, maxScale } = CREATURE_CONFIG.squashStretch;
  for (const [knob, edge] of [
    [1.3, maxScale],
    [0.75, minScale],
  ]) {
    const rig = createRig(description);
    rig.controls.girth.fill(knob);
    let widest = 0;
    let thinnest = Infinity;
    barrage(rig, description, () => {
      for (let i = 0; i < rig.chain.count; i += 1) {
        const width = widthAt(rig, i / (rig.chain.count - 1));
        widest = Math.max(widest, width);
        thinnest = Math.min(thinnest, width);
      }
    });
    assert.ok(widest <= maxScale + 1e-9 && thinnest >= minScale - 1e-9, `mnożnik ${knob}: grubość ${thinnest}…${widest}`);
    const reached = knob > 1 ? widest : thinnest;
    assert.ok(Math.abs(reached - edge) < 0.1, `mnożnik ${knob}: grubość nie zbliżyła się do brzegu widełek (${reached})`);
  }
});

test('mnożnik grubości trybu zwęża zakres marszu: napuszony stworek nie dochodzi tuszem do ścian (E6-04, E12-05)', () => {
  const description = describeBlob();
  const margin = CREATURE_CONFIG.stride.edgeMarginAxes * description.axis.length;
  const limitsFor = (knob) => {
    const rig = createRig(description, CALM);
    rig.setBounds(-300, -200, 1300, 1200);
    rig.controls.girth.fill(knob);
    rig.update(CREATURE_CONFIG.physics.stepMs);
    const { low, high } = rig.place.limits;
    const { minX, maxX } = rig.frameFor(Math.max(1, knob));
    assert.ok(Math.abs(minX + low - (-300 + margin)) < 1e-9 && Math.abs(maxX + high - (1300 - margin)) < 1e-9, `mnożnik ${knob}`);
    return { low, high };
  };
  const plain = limitsFor(1);
  const puffed = limitsFor(1.45);
  assert.ok(puffed.high < plain.high && puffed.low > plain.low, 'węższy zakres dla grubszego ciała');
  assert.deepEqual(limitsFor(0.8), plain, 'chudszy tryb zostawia zakres rysunku');
});

test('napuszony leżący stworek stoi na podłodze, a nie w niej: podparcia rozsuwają się z tuszem (E12-05)', () => {
  const description = parseDrawing({
    version: 1, width: 1000, height: 1000,
    strokes: [
      { id: 1, points: segment(200, 500, 800, 500, 30), lineWidth: 12 },
      { id: 2, points: segment(300, 500, 300, 640, 9), lineWidth: 12 },
      { id: 3, points: segment(700, 500, 700, 640, 9), lineWidth: 12 },
    ],
  });
  const rig = createRig(description, CALM);
  rig.controls.girth.fill(1.4);
  let lowest = -Infinity;
  for (let i = 0; i < 400; i += 1) {
    rig.update(1000 / 60);
    if (i < 60) continue; // grubość zmienia się skokiem, więc ciało najpierw się podnosi
    rig.pose();
    for (const { points, lineWidth } of rig.strokes) for (let k = 1; k < points.length; k += 2) lowest = Math.max(lowest, points[k] + lineWidth / 2);
  }
  assert.ok(lowest < description.bounds.maxY + 2, `tusz ${lowest - description.bounds.maxY} j. pod podłogą`);
});

test('ramka tuszu dla mnożnika grubości (E8-05, frameFor): przy 1 ramka z rysunku, z mnożnikiem rośnie w poprzek osi i obejmuje grube ciało', () => {
  const description = describeBody();
  const rig = createRig(description, CALM);
  const { bounds } = description;
  const plain = rig.frameFor(1);
  assert.deepEqual(plain, { minX: bounds.minX, minY: bounds.minY, maxX: bounds.maxX, maxY: bounds.maxY });
  // Pionowe ciało: tusz odsunięty od osi leży w poziomie, więc grubsze ciało poszerza ramkę w poziomie.
  const heavy = rig.frameFor(CREATURE_CONFIG.squashStretch.maxScale);
  assert.ok(heavy.minX < bounds.minX && heavy.maxX > bounds.maxX, 'szersza w poprzek osi');
  assert.ok(heavy.minY <= bounds.minY && heavy.maxY >= bounds.maxY, 'obejmuje ramkę z rysunku');
  const out = { minX: 0, minY: 0, maxX: 0, maxY: 0 };
  assert.equal(rig.frameFor(1.2, out), out, 'zapis do podanego obiektu, bez alokacji');
  // Tusz ciała pogrubionego do granicy squash & stretch mieści się w tej ramce (z połową grubości kreski).
  rig.controls.girth.fill(CREATURE_CONFIG.squashStretch.maxScale);
  for (let step = 0; step < 200; step += 1) rig.update(CREATURE_CONFIG.physics.stepMs);
  rig.pose();
  const slack = 1e-6;
  for (const { points } of rig.strokes) {
    for (let i = 0; i < points.length; i += 2) {
      assert.ok(points[i] >= heavy.minX - slack && points[i] <= heavy.maxX + slack, `x ${points[i]} poza ramką`);
      assert.ok(points[i + 1] >= heavy.minY - slack && points[i + 1] <= heavy.maxY + slack, `y ${points[i + 1]} poza ramką`);
    }
  }
});

// --- Podłoga i sceny (E12-05, D-32). ---

test('rysunek wysoko nad podłogą: po ożywieniu spada, ląduje i staje prosto, cały w scenie', () => {
  const description = describeBody();
  const rig = createRig(description);
  assert.equal(rig.setBounds(0, 0, 1000, 1400), true);
  assert.ok(maxDeviation(rig, description) < 1e-9, 'zaczyna dokładnie w miejscu rysunku');
  for (let i = 0; i < 240; i += 1) rig.update(1000 / 60);
  rig.pose();
  let lowest = -Infinity;
  for (const { points, lineWidth } of rig.strokes) for (let k = 1; k < points.length; k += 2) lowest = Math.max(lowest, points[k] + lineWidth / 2);
  assert.ok(Math.abs(lowest - 1400) < 5, `stopy na ${lowest}, podłoga na 1400`);
  assert.equal(rig.place.standing(), true);
});

test('lądowanie szerokiego ciała: zgięty kręgosłup rysowałby tusz pod podłogą, więc poza jest podniesiona razem z miejscami na ciele, a stuknięcie trafia w to, co widać (E12-05)', () => {
  const ring = [];
  for (let i = 0; i <= 96; i += 1) ring.push(500 + 200 * Math.cos((2 * Math.PI * i) / 96), 300 + 200 * Math.sin((2 * Math.PI * i) / 96));
  const description = parseDrawing({ version: 1, width: 1000, height: 2000, strokes: [{ id: 1, points: ring, lineWidth: 12 }] });
  const rig = createRig(description);
  const floor = 1500;
  rig.setBounds(-1000, -1000, 2000, floor);
  const { points, lineWidth } = rig.strokes[0];
  const tail = 2 * rig.chain.count - 1;
  const spot = { x: 0, y: 0 };
  for (let step = 0; step < 500; step += 1) {
    rig.update(CREATURE_CONFIG.physics.stepMs);
    rig.pose();
    let lowest = 1;
    for (let i = 3; i < points.length; i += 2) if (points[i] > points[lowest]) lowest = i;
    assert.ok(points[lowest] + lineWidth / 2 <= floor + 1e-5, `krok ${step}: tusz ${points[lowest] + lineWidth / 2 - floor} pod podłogą`);
  }
  // Ciało wstawione pod podłogę: w ruchu limit zgięcia (links.js) dopuszcza już tylko kilka jednostek różnicy.
  const { positions } = rig.chain;
  for (let i = 1; i < positions.length; i += 2) positions[i] += 40;
  rig.pose();
  let lowest = 1;
  let top = 1;
  for (let i = 3; i < points.length; i += 2) {
    if (points[i] > points[lowest]) lowest = i;
    if (points[i] < points[top]) top = i;
  }
  assert.ok(points[lowest] + lineWidth / 2 <= floor + 1e-5);
  const lift = positions[tail] - rig.nodes[tail];
  assert.ok(lift > 20, `podniesienie ${lift.toFixed(1)}: ciało nie było pod podłogą`);
  rig.locate(1, 0, spot);
  assert.ok(Math.abs(spot.y - rig.nodes[tail]) < 1e-9, 'miejsce na ciele idzie za podniesioną pozą');
  // Zapas mniejszy od podniesienia: bez przeliczenia czubek widocznego ciała leżałby nad tym, które liczy fizyka.
  assert.equal(rig.poke(points[top - 1], points[top], 10, 'spring'), true, 'stuknięcie w najwyższy widoczny tusz');
});

test('gotowe oczy wystają poza tusz: ściana zatrzymuje także je, więc brzeg sceny ich nie ucina (E12-05)', () => {
  const description = parseDrawing({ version: 1, width: 1000, height: 1000, strokes: [
    { id: 1, points: segment(500, 300, 500, 900, 25), lineWidth: 12 },
    { id: 2, points: [446, 396], lineWidth: 12, role: 'eye-spot' },
    { id: 3, points: [554, 396], lineWidth: 12, role: 'eye-spot' },
  ] });
  const rig = createRig(description);
  const { eyes } = description;
  const sight = Math.max(...eyes.map(({ d, radius }) => Math.abs(d) + radius));
  assert.ok(sight > 20, 'oczy wystają poza kreskę');
  const walls = [300, 700];
  rig.setBounds(walls[0], -2000, walls[1], description.bounds.maxY);
  // Zakres marszu też liczy oczy: odkrywca nie idzie po punkt, w którym oko oparłoby się o ścianę.
  const margin = CREATURE_CONFIG.stride.edgeMarginAxes * description.axis.length;
  assert.ok(Math.abs(rig.place.limits.high - (walls[1] - margin - (500 + sight))) < 1, `zakres do ${rig.place.limits.high}`);
  assert.ok(Math.abs(rig.place.limits.low - (walls[0] + margin - (500 - sight))) < 1, `zakres od ${rig.place.limits.low}`);
  const spot = { x: 0, y: 0 };
  for (const side of [-1, 1]) {
    let closest = Infinity;
    for (let frame = 0; frame < 240; frame += 1) {
      // Rzucany w ścianę co sekundę i dopychany do niej marszem.
      if (frame % 60 === 0) rig.poke(rig.chain.positions[6] - side * 8, rig.chain.positions[7], 40, 'push');
      rig.update(1000 / 60, () => rig.place.walk(side * 400));
      rig.pose();
      for (const { s, d, radius } of eyes) {
        rig.locate(s, d, spot);
        const gap = side < 0 ? spot.x - radius - walls[0] : walls[1] - spot.x - radius;
        closest = Math.min(closest, gap);
      }
    }
    assert.ok(closest > -8, `oko ${(-closest).toFixed(1)} jednostek za ścianą`);
    assert.ok(closest < 8, `oko nie doszło do ściany (${closest.toFixed(1)})`);
  }
});

test('sufit też zatrzymuje gotowe oczy w locie, ale stojącego stworka nie dociska (E12-06)', () => {
  const description = parseDrawing({ version: 1, width: 1000, height: 1000, strokes: [
    { id: 1, points: segment(100, 600, 900, 600, 40), lineWidth: 12 },
    { id: 2, points: [228, 528], lineWidth: 12, role: 'eye-spot' },
    { id: 3, points: [228, 672], lineWidth: 12, role: 'eye-spot' },
  ] });
  const { eyes } = description;
  const floor = description.bounds.maxY;
  const spot = { x: 0, y: 0 };
  /** Najwyżej położony brzeg oka nad sufitem (dodatni — poza sceną) w czasie ruchu. */
  const above = (rig, ceiling, steps, act = () => {}) => {
    let most = -Infinity;
    for (let i = 0; i < steps; i += 1) {
      act(i);
      rig.update(CREATURE_CONFIG.physics.stepMs);
      rig.pose();
      for (const { s, d, radius } of eyes) {
        rig.locate(s, d, spot);
        most = Math.max(most, ceiling - (spot.y - radius));
      }
    }
    return most;
  };
  const rig = createRig(description);
  rig.setBounds(-300, floor - 200, 1300, floor);
  const most = above(rig, floor - 200, 900, (i) => {
    if (i % 20 === 0) rig.poke(500, rig.chain.positions[13] + 8, 40, 'push');
  });
  assert.ok(most > -20, `oko nie doszło do sufitu (${most.toFixed(1)})`);
  assert.ok(most < 5, `oko ${most.toFixed(1)} jednostek poza sceną`);
  // Scena niższa od oczu stojącego stworka: zostaje w pozie z rysunku, zamiast być wciskany w podłogę.
  const tight = createRig(description, CALM);
  tight.setBounds(-300, floor - 60, 1300, floor);
  above(tight, floor - 60, 500);
  assert.ok(maxDeviation(tight, description) < STANDS, `odchylenie ${maxDeviation(tight, description).toFixed(2)}`);
  assert.ok(tight.place.standing());
});

test('stuknięcie z lustra gościa w pas podłoża: trafia od dołu także w stworka, który zdążył podskoczyć albo wylądować (E12-06)', () => {
  const REACH = 45;
  const description = describeBody();
  const floor = description.bounds.maxY;
  const under = floor + 60; // palec w pasie podłoża, poza zasięgiem od stóp
  const high = createRig(description, CALM);
  high.setBounds(-500, -2000, 1500, floor);
  for (let i = 1; i < high.chain.positions.length; i += 2) high.chain.positions[i] -= 150;
  assert.equal(high.poke(500, under, REACH, 'push'), false, 'bez drogi ciała palec jest daleko pod nim');
  assert.equal(high.poke(500, under, REACH, 'push', { x: 0, y: -150 }), true, 'gość widział go na podłodze');
  const landed = createRig(description, CALM);
  landed.setBounds(-500, -2000, 1500, floor);
  assert.equal(landed.poke(500, under, REACH, 'push', { x: 0, y: 150 }), true, 'gość widział go w locie, a on już stoi');
  const aside = createRig(description, CALM);
  aside.setBounds(-500, -2000, 1500, floor);
  assert.equal(aside.poke(200, 600, REACH, 'push', { x: 300, y: 0 }), true, 'droga w poziomie');
});

test('błędna scena zostawia poprzednią', () => {
  const rig = createRig(describeBody());
  rig.setBounds(0, 0, 1000, 1000);
  for (const wrong of [[0, 0, Number.NaN, 5], [10, 0, 0, 100], [0, 50, 100, 0], [0, 0, Infinity, 100]]) assert.equal(rig.setBounds(...wrong), false);
  for (let i = 0; i < 120; i += 1) rig.update(1000 / 60);
  assert.equal(rig.place.standing(), true);
  assert.ok(rig.place.limits.high < 1000);
});

test('szerokie ciało zgina się mniej: tusz się nie rozrywa, a chudy wąż zgina się swobodnie (E5-04, E12-06)', () => {
  const ring = [];
  for (let i = 0; i <= 60; i += 1) ring.push(500 + 220 * Math.cos((2 * Math.PI * i) / 60), 450 + 80 * Math.sin((2 * Math.PI * i) / 60));
  const legs = [330, 430, 580, 680].map((x, i) => ({ id: 2 + i, points: segment(x, 510, x, 680, 12), lineWidth: 12 }));
  const animal = parseDrawing({ version: 1, width: 1000, height: 1000, strokes: [{ id: 1, points: ring, lineWidth: 12 }, ...legs] });
  const snake = parseDrawing({ version: 1, width: 1000, height: 1000, strokes: [{ id: 1, points: segment(150, 500, 850, 500, 60), lineWidth: 12 }] });
  const worst = (description) => {
    const rig = createRig(description);
    rig.setBounds(-800, -1500, 1800, description.bounds.maxY);
    const { positions: p, count } = rig.chain;
    let [bend, ink] = [0, 0];
    for (let frame = 0; frame < 600; frame += 1) {
      // Kopnięcie środkowego węzła co pół sekundy, na przemian w górę i w dół.
      if (frame % 30 === 0) rig.chain.velocities[2 * 3 + 1] += (frame % 60 === 0 ? -1 : 1) * 4 * description.axis.length;
      rig.update(1000 / 60);
      rig.pose();
      for (let i = 1; i < count - 1; i += 1) {
        const [ax, ay] = [p[2 * i] - p[2 * i - 2], p[2 * i + 1] - p[2 * i - 1]];
        const [bx, by] = [p[2 * i + 2] - p[2 * i], p[2 * i + 3] - p[2 * i + 1]];
        bend = Math.max(bend, Math.abs(Math.atan2(ax * by - ay * bx, ax * bx + ay * by)));
      }
      rig.strokes.forEach(({ points }, s) => {
        const drawn = description.strokes[s].points;
        for (let i = 2; i < points.length; i += 2) {
          ink = Math.max(ink, Math.hypot(points[i] - points[i - 2], points[i + 1] - points[i - 1]) / Math.hypot(drawn[i] - drawn[i - 2], drawn[i + 1] - drawn[i - 1]));
        }
      });
    }
    return { bend, ink };
  };
  const wide = worst(animal);
  assert.ok(wide.bend < 0.6 && wide.ink < 5, `czworonóg: zgięcie ${wide.bend.toFixed(2)} rad, tusz ×${wide.ink.toFixed(1)}`);
  const thin = worst(snake);
  assert.ok(thin.bend > 0.5 && thin.bend < 1.8, `wąż: zgięcie ${thin.bend.toFixed(2)} rad`);
});
