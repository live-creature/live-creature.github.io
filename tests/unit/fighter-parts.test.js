import { test } from 'node:test';
import assert from 'node:assert/strict';
import { APP_CONFIG } from '../../src/config/app-config.js';
import { FIGHT_CONFIG } from '../../src/fight/fight-config.js';
import { findParts } from '../../src/fight/fighter-parts.js';
import { drawingOf, FIGHTER_DRAWINGS, line, oval } from '../../src/fight/fighter-drawings.js';

/** Liczba części każdej roli, np. „1 spine, 3 head, 4 leg”. */
const count = ({ parts }) =>
  ['spine', 'head', 'arm', 'leg']
    .map((role) => [parts.filter((part) => part.role === role).length, role])
    .filter(([number]) => number > 0)
    .map(([number, role]) => `${number} ${role}`)
    .join(', ');
/** Numery kresek każdej części, w kolejności części. */
const strokesOf = (part) => [...new Set(part.pieces.map((piece) => piece.strokeIndex))].sort((a, b) => a - b);
const ofRole = (result, role) => result.parts.filter((part) => part.role === role);

// Ciało i głowa patyczaka — do rysunków, w których liczą się kończyny.
const TORSO = [['spine', line(500, 345, 500, 760)], ['head', oval(500, 260, 85)]];
const withBody = (...strokes) => findParts(drawingOf(...TORSO, ...strokes));

// Ozdoby (E20-06): patyczak z ręką i nogą, a kreski ozdób mają numery od 4.
const LIMBS = [['arm', line(500, 430, 330, 600)], ['leg', line(500, 760, 400, 1120)]];
const dressed = (...lines) => withBody(...LIMBS, ...lines.map((points) => ['detail', points]));
/** Rola części, z którą porusza się każda ozdoba, według numeru kreski. */
const wearers = ({ parts }) =>
  Object.fromEntries(parts.flatMap(({ role, details }) => details.map(({ strokeIndex }) => [strokeIndex, role])));

test('rysunki testowe: każda postać ma tyle części, ile narysował gracz', () => {
  const expected = {
    stickman: '1 spine, 1 head, 2 arm, 2 leg',
    squat: '1 spine, 1 head, 2 arm, 2 leg',
    roundBody: '1 spine, 1 head, 2 arm, 2 leg',
    longArms: '1 spine, 1 head, 2 arm, 2 leg',
    noArms: '1 spine, 1 head, 2 leg',
    dragon: '1 spine, 3 head, 4 leg',
    fourArmsFourLegs: '1 spine, 1 head, 4 arm, 4 leg',
  };
  for (const [name, parts] of Object.entries(expected)) {
    const result = findParts(FIGHTER_DRAWINGS[name]);
    assert.equal(count(result), parts, name);
    assert.deepEqual(result.problems, [], name);
    assert.deepEqual(result.parts.map((part) => part.parent), [null, ...result.parts.slice(1).map(() => 0)], name);
  }
});

test('cały tusz części ciała trafia do części: nic nie ginie i nic się nie powtarza', () => {
  const lengthOf = (points) => {
    let sum = 0;
    for (let i = 2; i < points.length; i += 2) sum += Math.hypot(points[i] - points[i - 2], points[i + 1] - points[i - 1]);
    return sum;
  };
  for (const [name, drawing] of Object.entries(FIGHTER_DRAWINGS)) {
    if (name === 'detachedArm') continue;
    const { parts } = findParts(drawing);
    const inParts = new Map();
    for (const { strokeIndex, points } of parts.flatMap((part) => [...part.pieces, ...part.carried])) {
      inParts.set(strokeIndex, (inParts.get(strokeIndex) ?? 0) + lengthOf(points));
    }
    drawing.strokes.forEach(({ role, points }, index) => {
      if (role === 'eye') return;
      assert.ok(Math.abs(inParts.get(index) - lengthOf(points)) < 1e-6, `${name}: kreska ${index}`);
    });
  }
});

test('część oderwana od ciała to odmowa ze wskazaniem kreski, a nie domyślone połączenie (D-24)', () => {
  const result = findParts(FIGHTER_DRAWINGS.detachedArm);
  assert.deepEqual(result.problems, [{ type: 'detached', part: 'arm', strokes: [3] }]);
  assert.equal(count(result), '1 spine, 1 head, 1 arm, 2 leg', 'podgląd ma to, co jest połączone');

  // Drobna przerwa to niedokładność palca; większa — oderwanie.
  const arm = (gap) => withBody(['arm', line(500 + gap, 430, 700, 600)]).problems;
  assert.deepEqual(arm(40), []);
  assert.deepEqual(arm(90), [{ type: 'detached', part: 'arm', strokes: [2] }]);
});

test('oderwana dłoń, głowa, oko i drugi kręgosłup: każdy powód osobno', () => {
  const hand = withBody(['arm', line(500, 430, 620, 520)], ['arm', oval(800, 700, 50)]);
  assert.deepEqual(hand.problems, [{ type: 'detached', part: 'arm', strokes: [3] }]);

  const others = findParts(
    drawingOf(
      ['spine', line(500, 345, 500, 760)],
      ['head', oval(500, 120, 60)],
      ['arm', line(500, 430, 330, 600)],
      ['spine', line(850, 400, 850, 600)],
      ['eye', [150, 200]],
    ),
  );
  assert.deepEqual(others.problems, [
    { type: 'detached', part: 'spine', strokes: [3] },
    { type: 'detached', part: 'head', strokes: [1] },
    { type: 'detached', part: 'eye', strokes: [4] },
  ]);
});

test('brak części to lista powodów, a nie wyjątek — także dla pustej kartki', () => {
  const missing = (part) => ({ type: 'missing', part });
  const empty = findParts(drawingOf());
  assert.deepEqual([empty.parts, empty.eyes, empty.problems], [[], [], [missing('spine'), missing('head'), missing('limb')]]);
  assert.deepEqual(findParts(drawingOf(...TORSO)).problems, [missing('limb')]);
  assert.deepEqual(findParts(drawingOf(['spine', line(500, 345, 500, 760)], ['leg', line(500, 760, 400, 1120)])).problems, [missing('head')]);
  // Bez kręgosłupa nie ma do czego się łączyć: jeden powód zamiast „oderwane” przy każdej części.
  const bodiless = findParts(drawingOf(['head', oval(500, 260, 85)], ['arm', line(500, 430, 330, 600)], ['eye', [500, 250]]));
  assert.deepEqual(bodiless.problems, [missing('spine')]);
  assert.equal(count(bodiless), '1 head, 1 arm', 'podgląd pokazuje narysowane części');
});

test('każda kreska ma rolę: kreska bez roli Pojedynku to powód odmowy', () => {
  const result = withBody(['leg', line(500, 760, 400, 1120)], [undefined, line(300, 300, 350, 350)], ['tail', line(500, 700, 700, 720)]);
  assert.deepEqual(result.problems, [{ type: 'no-role', strokes: [3, 4] }]);
});

test('jedna kreska przez ciało to dwie części, przecięta na środku ciała — także z dwóch rzadkich punktów', () => {
  const { parts } = withBody(['arm', [200, 500, 800, 500]]);
  const arms = parts.filter((part) => part.role === 'arm');
  assert.equal(arms.length, 2);
  for (const [arm, outer] of [[arms[0], 200], [arms[1], 800]]) {
    const { points } = arm.pieces[0];
    const xs = points.filter((_, i) => i % 2 === 0);
    assert.ok(xs.includes(outer), `dłoń przy ${outer}`);
    assert.ok(xs.some((x) => Math.abs(x - 500) < 10), 'bark na kręgosłupie');
  }
});

test('tułów (D-24): porusza się z kręgosłupem, a części zaczepiają się na jego brzegu', () => {
  const limbs = [
    ['arm', line(300, 520, 150, 700)],
    ['arm', line(700, 520, 850, 700)],
    ['leg', line(420, 775, 400, 1120)],
    ['leg', line(580, 775, 600, 1120)],
  ];
  const drawn = findParts(drawingOf(...TORSO, ['body', oval(500, 560, 205, 230)], ...limbs));
  assert.deepEqual(drawn.problems, []);
  assert.equal(count(drawn), '1 spine, 1 head, 2 arm, 2 leg', 'tułów nie jest osobną częścią szkieletu');
  const indexes = (pieces) => pieces.map((piece) => piece.strokeIndex);
  assert.deepEqual([indexes(drawn.parts[0].pieces), indexes(drawn.parts[0].carried)], [[0], [2]]);
  assert.ok(drawn.parts.slice(1).every((part) => part.parent === 0));

  // Bez tułowia te same ręce wiszą w powietrzu: zaczepia je właśnie jego brzeg.
  assert.deepEqual(findParts(drawingOf(...TORSO, ...limbs)).problems.map(({ part }) => part), ['arm', 'arm', 'leg', 'leg']);
});

test('tułów narysowany dookoła łączy się z kręgosłupem, którego nigdzie nie dotyka, a narysowany obok jest oderwany', () => {
  const spine = ['spine', line(500, 560, 500, 640)];
  const others = [['head', oval(500, 270, 80)], ['leg', line(450, 845, 430, 1150)]];
  // Razem z łatą na brzuchu, która leży daleko i od kręgosłupa, i od brzegu tułowia.
  const around = findParts(drawingOf(spine, ['body', oval(500, 600, 220, 250)], ['body', line(385, 590, 395, 610)], ...others));
  assert.deepEqual(around.problems, []);
  assert.deepEqual(around.parts[0].carried.map((piece) => piece.strokeIndex), [1, 2]);

  // Tułów obok bywa największą kreską, ale ciałem jest to, co ma kręgosłup.
  const beside = findParts(drawingOf(spine, ['body', oval(850, 600, 120, 250)], ['head', oval(500, 480, 80)], ['leg', line(500, 640, 430, 1150)]));
  assert.deepEqual(beside.problems, [{ type: 'detached', part: 'body', strokes: [1] }]);
  assert.deepEqual(beside.parts[0].pieces.map((piece) => piece.strokeIndex), [0]);
  assert.deepEqual(beside.parts[0].carried, []);
});

test('sam tułów bez kręgosłupa: jedyny powód to brak kręgosłupa', () => {
  const result = findParts(drawingOf(['head', oval(500, 260, 85)], ['body', oval(500, 560, 150, 215)], ['leg', line(500, 775, 400, 1120)]));
  assert.deepEqual(result.problems, [{ type: 'missing', part: 'spine' }]);
  assert.equal(count(result), '1 head, 1 leg', 'podgląd pokazuje narysowane części');
});

test('nogi, które tylko się krzyżują albo stoją na wspólnej linii, zostają osobno', () => {
  const crossed = withBody(['leg', line(470, 750, 620, 1120)], ['leg', line(530, 750, 380, 1120)]);
  assert.equal(count(crossed), '1 spine, 1 head, 2 leg');

  const floor = withBody(['leg', line(500, 760, 380, 1120)], ['leg', line(500, 760, 620, 1120)], ['leg', line(340, 1122, 660, 1122)]);
  assert.equal(count(floor), '1 spine, 1 head, 2 leg');
  assert.deepEqual(floor.problems, []);
});

test('trudne pozy: ręce przy głowie, przed twarzą, na biodrze i przy ciele; wąski rozkrok i stykające się stopy', () => {
  const legs = [['leg', line(500, 760, 400, 1120)], ['leg', line(500, 760, 600, 1120)]];
  const poses = [
    ['ręce w górze', 2, 2, ...legs, ['arm', line(500, 430, 395, 330, 400, 120)], ['arm', line(500, 430, 605, 330, 600, 120)]],
    ['ręka przed twarzą', 1, 2, ...legs, ['arm', line(500, 430, 620, 330, 460, 240)]],
    ['ręka na biodrze', 1, 2, ...legs, ['arm', line(500, 430, 640, 560, 505, 680)]],
    ['ręce przy ciele', 2, 2, ...legs, ['arm', line(500, 400, 460, 460, 455, 700)], ['arm', line(500, 400, 540, 460, 545, 700)]],
    ['wąski rozkrok jedną kreską', 0, 2, ['leg', line(465, 1120, 500, 760, 535, 1120)]],
    ['stopy stykają się', 0, 2, ['leg', line(500, 760, 400, 1100, 495, 1110)], ['leg', line(500, 760, 600, 1100, 505, 1110)]],
  ];
  for (const [name, arms, feet, ...strokes] of poses) {
    const result = withBody(...strokes);
    assert.deepEqual([ofRole(result, 'arm').length, ofRole(result, 'leg').length], [arms, feet], name);
    assert.deepEqual(result.problems, [], name);
  }
});

test('tułów jako obrys: ręka na jego tle, kreska w brzuchu, tułów z czterech kresek i krępe kończyny z dwóch linii', () => {
  const oval750 = ['spine', oval(500, 750, 200, 230)];
  const head = ['head', oval(500, 430, 110)];
  const parts = (...strokes) => {
    const result = findParts(drawingOf(...strokes));
    assert.deepEqual(result.problems, []);
    return count(result);
  };
  const onBelly = [['arm', line(420, 640, 460, 860)], ['arm', line(690, 680, 850, 780)], ['leg', line(450, 970, 440, 1120)]];
  assert.equal(parts(oval750, ['spine', oval(500, 750, 60)], head, ...onBelly), '1 spine, 1 head, 2 arm, 1 leg');
  const box = [line(400, 400, 600, 400), line(600, 405, 600, 760), line(598, 762, 402, 760), line(400, 755, 400, 405)];
  assert.equal(
    parts(...box.map((side) => ['spine', side]), ['head', oval(500, 310, 85)], ['arm', line(250, 600, 400, 430, 600, 430, 750, 600)], ['leg', line(440, 765, 430, 1100)]),
    '1 spine, 1 head, 2 arm, 1 leg',
  );
  const stubby = [['arm', line(310, 680, 210, 700)], ['arm', line(305, 760, 205, 760, 210, 700)], ['leg', line(420, 960, 420, 1060, 490, 1060, 490, 975)]];
  assert.equal(parts(oval750, head, ...stubby), '1 spine, 1 head, 1 arm, 1 leg');
});

test('jedna kończyna z wielu kresek: dłoń z palcami, obrys z dwóch linii, zamazanie i kawałki po gumce', () => {
  const single = (...arms) => {
    const result = withBody(...arms.map((points) => ['arm', points]));
    assert.deepEqual(result.problems, []);
    return count(result);
  };
  const one = '1 spine, 1 head, 1 arm';
  assert.equal(single(line(500, 430, 700, 560), oval(735, 585, 40), line(770, 600, 820, 620), line(765, 615, 800, 660)), one, 'dłoń z palcami');
  assert.equal(single(line(500, 420, 750, 480), line(500, 480, 735, 540), line(750, 480, 790, 520, 735, 540)), one, 'obrys z dłonią');
  assert.equal(single(line(500, 420, 750, 500), line(500, 480, 752, 505)), one, 'obrys z dwóch linii zbiegających się w dłoni');
  assert.equal(single(line(500, 430, 620, 440, 740, 520), line(500, 430, 610, 500, 740, 520)), one, 'obrys z jednego miejsca na ciele');
  assert.equal(single(line(500, 410, 700, 470), line(500, 470, 690, 530), oval(735, 515, 45)), one, 'obrys z kołem dłoni');
  assert.equal(single(line(500, 430, 560, 470), line(580, 485, 640, 525), line(662, 540, 720, 580)), one, 'kawałki po gumce');
  const scribble = [];
  for (let i = 0; i < 6; i += 1) scribble.push(500, 430 + i * 9, 720, 560 + i * 9);
  assert.equal(single(line(...scribble)), one, 'zamazana ręka');
});

test('część przecięta gumką przy ciele: kikut i reszta to nadal jedna ręka, a sąsiednia ręka zostaje osobno (audyt E11)', () => {
  const legs = [['leg', line(500, 760, 400, 1120)], ['leg', line(500, 760, 600, 1120)]];
  const other = ['arm', line(500, 430, 330, 600)];
  const cases = {
    'osobny bark': [['arm', line(500, 560, 526, 560)], ['arm', line(575, 560, 700, 700)]],
    'wspólny bark': [['arm', line(500, 430, 526, 430)], ['arm', line(575, 430, 700, 600)]],
    'trzy kawałki': [['arm', line(500, 560, 526, 560)], ['arm', line(570, 560, 640, 630)], ['arm', line(672, 662, 740, 730)]],
  };
  for (const [name, pieces] of Object.entries(cases)) {
    const result = withBody(...legs, other, ...pieces);
    assert.deepEqual(result.problems, [], name);
    assert.equal(count(result), '1 spine, 1 head, 2 arm, 2 leg', name);
    const cut = ofRole(result, 'arm')[1];
    assert.equal(cut.pieces.length, pieces.length, `${name}: wszystkie kawałki w jednej ręce`);
    assert.ok(cut.roots.length >= 2 && cut.roots[0] < 520, `${name}: bark na ciele`);
  }
});

test('domknięty owal ręki to jedna ręka, gdziekolwiek zaczyna się kreska; pętla przez całe ciało to dwie (audyt E11)', () => {
  const leg = ['leg', line(500, 760, 400, 1120)];
  for (let k = 0; k < 8; k += 1) {
    const result = withBody(leg, ['arm', oval(620, 480, 120, 60, { from: (k * Math.PI) / 4 })]);
    assert.equal(count(result), '1 spine, 1 head, 1 arm, 1 leg', `początek co 45°: ${k}`);
  }
  for (const from of [0, 1, Math.PI / 2, Math.PI]) {
    assert.equal(count(withBody(leg, ['arm', oval(500, 480, 240, 50, { from })])), '1 spine, 1 head, 2 arm, 1 leg', `od ${from}`);
  }
});

test('głowa: usta, uszy, włosy i czułki to jej szczegóły, a dwie głowy obok siebie to dwie głowy', () => {
  const limbs = [['leg', line(500, 760, 400, 1120)]];
  const face = withBody(
    ...limbs,
    ['head', line(470, 300, 500, 310, 530, 300)], // usta
    ['head', line(430, 205, 415, 160, 465, 180)], // ucho
    ['head', line(500, 176, 500, 110)], // czułek
  );
  assert.equal(count(face), '1 spine, 1 head, 1 leg');
  assert.deepEqual(face.parts[1].carried, []);
  assert.deepEqual(strokesOf(face.parts[1]), [1, 3, 4, 5]);

  // Ogr: dwa koła stykają się ze sobą i z szyją; drugi wariant — druga głowa dotyka tylko pierwszej.
  const ogre = findParts(drawingOf(['spine', line(500, 345, 500, 760)], ['head', oval(425, 280, 75)], ['head', oval(575, 280, 75)], ...limbs));
  assert.equal(count(ogre), '1 spine, 2 head, 1 leg');
  const beside = withBody(['head', oval(660, 230, 75)], ...limbs);
  assert.equal(count(beside), '1 spine, 2 head, 1 leg');
  const [first, second] = ofRole(beside, 'head');
  assert.deepEqual([first.parent, beside.parts[second.parent]], [0, first], 'druga głowa wyrasta z pierwszej');
  // Druga głowa po lewej, więc „od lewej” byłaby pierwsza — a rodzic ma zawsze mniejszy numer.
  const { parts } = withBody(['head', oval(340, 230, 75)], ['arm', line(265, 230, 120, 330)], ...limbs);
  parts.forEach((part, index) => assert.ok(index === 0 || part.parent < index, `${part.role} ${index} z ${part.parent}`));
  assert.deepEqual(parts.map((part) => part.role), ['spine', 'head', 'leg', 'head', 'arm']);
});

test('szyja z dwóch linii i głowa z dwóch połówek to jedna głowa', () => {
  const neck = findParts(
    drawingOf(
      ['spine', oval(500, 750, 200, 230)],
      ['head', line(470, 525, 470, 430)],
      ['head', line(530, 525, 530, 430)],
      ['head', oval(500, 340, 95)],
      ['leg', line(450, 975, 440, 1150)],
    ),
  );
  assert.equal(count(neck), '1 spine, 1 head, 1 leg');
  const halves = findParts(
    drawingOf(
      ['spine', line(500, 345, 500, 760)],
      ['head', oval(500, 260, 85, 85, { from: Math.PI / 2, turn: Math.PI })],
      ['head', oval(500, 260, 85, 85, { from: Math.PI / 2, turn: -Math.PI })],
      ['leg', line(500, 760, 400, 1120)],
    ),
  );
  assert.equal(count(halves), '1 spine, 1 head, 1 leg');
});

test('ręka wyrastająca z głowy jest połączona przez głowę, a drobny ślad innej roli porusza się z ciałem', () => {
  const result = withBody(
    ['arm', line(585, 260, 800, 200)], // z głowy
    ['arm', line(500, 430, 330, 600)],
    ['arm', [500, 640]], // guzik w kolorze ręki na kręgosłupie
  );
  assert.deepEqual(result.problems, []);
  assert.equal(count(result), '1 spine, 1 head, 2 arm');
  const [, fromHead] = ofRole(result, 'arm');
  assert.equal(result.parts[fromHead.parent].role, 'head');
  assert.deepEqual(result.parts[0].carried.map((piece) => piece.strokeIndex), [4]);
});

test('oczy są tylko tam, gdzie gracz je zaznaczył — na czułku też, a bez zaznaczenia nie ma żadnych (D-24)', () => {
  assert.deepEqual(findParts(FIGHTER_DRAWINGS.noArms).eyes, []);

  const { eyes, parts } = findParts(FIGHTER_DRAWINGS.squat);
  assert.deepEqual(eyes.map(({ strokeIndex, pupils }) => [strokeIndex, pupils]), [[6, [7]], [8, [9]]], 'kropka w kole to źrenica');
  for (const eye of eyes) {
    assert.equal(parts[eye.part].role, 'head');
    assert.ok(eye.pupilRadius > 0 && eye.pupilRadius < eye.inner && eye.inner < eye.radius);
  }
  assert.ok(Math.hypot(eyes[0].x - 445, eyes[0].y - 390) < 4, 'środek zaznaczonego koła');

  const dragon = findParts(FIGHTER_DRAWINGS.dragon);
  const heads = dragon.eyes.map((eye) => eye.part);
  assert.deepEqual(heads, [1, 1, 2, 2, 3, 3], 'każda głowa ma swoją parę');

  const odd = withBody(
    ['head', line(500, 176, 500, 90)], // czułek
    ['arm', line(500, 430, 330, 600)],
    ['eye', oval(500, 80, 14)], // na czubku czułka
    ['eye', oval(515, 600, 16)], // na brzuchu
    ['eye', oval(325, 605, 14)], // na dłoni
  );
  assert.deepEqual(odd.problems, []);
  assert.deepEqual(odd.eyes.map((eye) => odd.parts[eye.part].role), ['head', 'spine', 'arm']);
});

test('wysokie oczy tuż obok siebie to dwoje oczu, a w wąskim oku źrenica ma tyle miejsca, ile jego szerokość (audyt E11)', () => {
  const limb = ['leg', line(500, 760, 400, 1120)];
  const pair = withBody(limb, ['eye', oval(470, 250, 20, 40)], ['eye', oval(511, 250, 20, 37)]);
  assert.deepEqual(pair.eyes.map(({ strokeIndex, pupils }) => [strokeIndex, pupils]), [[3, []], [4, []]]);
  const [narrow] = withBody(limb, ['eye', oval(470, 250, 15, 40)], ['eye', [470, 250]]).eyes;
  assert.deepEqual(narrow.pupils, [4]);
  assert.ok(narrow.inner > 8 && narrow.inner < 13, `wnętrze ${narrow.inner}`);
});

test('gotowe oczy (D-34): stuknięcie daje miejsce, kółko także wielkość; znak nie jest tuszem, a obok postaci — oderwany', () => {
  const limb = ['leg', line(500, 760, 400, 1120)];
  const { eyes, parts, problems } = withBody(limb, ['eye-spot', [470, 250]], ['eye-spot', oval(535, 250, 40)]);
  assert.deepEqual(problems, []);
  assert.deepEqual(eyes.map(({ strokeIndex, pupils, part }) => [strokeIndex, pupils, part]), [[-1, [], 1], [-1, [], 1]]);
  assert.deepEqual([eyes[0].x, eyes[0].y], [470, 250]);
  assert.equal(eyes[0].radius, APP_CONFIG.readyEye.radius, 'tak duże jak na kartce');
  assert.ok(Math.abs(eyes[1].radius - 45) < 4, `z kółka: ${eyes[1].radius}`);
  const ink = parts.flatMap((part) => [...part.pieces, ...part.carried]).map((piece) => piece.strokeIndex);
  assert.equal(ink.includes(3) || ink.includes(4), false);
  assert.deepEqual(withBody(limb, ['eye-spot', [900, 250]]).problems, [{ type: 'detached', part: 'eye', strokes: [3] }]);
  const drawn = withBody(limb, ['eye', oval(900, 250, 40)], ['eye', [900, 250]]);
  assert.deepEqual(drawn.problems, [{ type: 'detached', part: 'eye', strokes: [3, 4] }], 'oderwane oko razem ze źrenicą');
});

test('wynik nie zależy od kolejności kresek', () => {
  const shape = (drawing) => {
    const result = findParts(drawing);
    const ids = (indexes) => indexes.map((index) => drawing.strokes[index].id).sort((a, b) => a - b);
    return {
      parts: result.parts.map((part) => [part.role, part.parent, ids(strokesOf(part)), ids(part.details.map((one) => one.strokeIndex))]),
      eyes: result.eyes.map((eye) => [drawing.strokes[eye.strokeIndex].id, eye.part]).sort((a, b) => a[0] - b[0]),
      problems: result.problems.map(({ strokes = [], ...problem }) => ({ ...problem, strokes: ids(strokes) })),
    };
  };
  let seed = 5;
  const random = () => ((seed = (seed * 48271) % 2147483647) / 2147483647);
  // Włosy sięgające ręki, kapelusz z pomponem, miecz w dłoni, „tułów” na nodze, aureola i wstążka od kapelusza do miecza.
  const decorated = drawingOf(
    ...TORSO,
    ...LIMBS,
    ['detail', line(430, 215, 360, 400, 350, 585)],
    ['detail', oval(500, 180, 130, 25)],
    ['detail', line(440, 160, 500, 60, 560, 160)],
    ['detail', oval(500, 45, 15)],
    ['detail', line(330, 600, 200, 420)],
    ['body', line(440, 980, 380, 960)],
    ['detail', oval(500, -60, 60, 15)],
    ['detail', line(366, 190, 205, 415)],
  );
  for (const [name, drawing] of Object.entries({ ...FIGHTER_DRAWINGS, decorated })) {
    const expected = shape(drawing);
    for (let round = 0; round < 6; round += 1) {
      const strokes = drawing.strokes.map((stroke) => [random(), stroke]).sort((a, b) => a[0] - b[0]).map(([, stroke]) => stroke);
      assert.deepEqual(shape({ ...drawing, strokes }), expected, name);
    }
  }
});

test('mała postać na kartce i postać z boku rozpoznają się tak samo jak duża', () => {
  const change = (drawing, map) => ({
    ...drawing,
    strokes: drawing.strokes.map((stroke) => ({
      ...stroke,
      points: stroke.points.map((_, i, all) => map(all[i - (i % 2)], all[i - (i % 2) + 1])[i % 2]),
    })),
  });
  for (const [name, drawing] of Object.entries(FIGHTER_DRAWINGS)) {
    const expected = count(findParts(drawing));
    const small = change(drawing, (x, y) => [300 + x * 0.35, 200 + y * 0.35]);
    for (const stroke of small.strokes) stroke.lineWidth = 4;
    assert.equal(count(findParts(small)), expected, `${name}: mała`);
    assert.equal(count(findParts(change(drawing, (x, y) => [1400 - y, x]))), expected, `${name}: leżąca`);
  }
});

test('ponad limit części: najmniejsze poruszają się z tą, z której wyrastają, a głowa i kończyna zostają', () => {
  const config = { ...FIGHT_CONFIG, parts: { ...FIGHT_CONFIG.parts, maxParts: 3 } };
  const result = findParts(FIGHTER_DRAWINGS.fourArmsFourLegs, config);
  assert.equal(result.parts.length, 4);
  assert.equal(ofRole(result, 'head').length, 1, 'jedyna głowa zostaje, choć jest najmniejsza');
  assert.deepEqual(result.problems, []);
  assert.equal(result.parts[0].carried.length, 6, 'tusz nadmiarowych części zostaje na postaci');

  // Oko na dłoni, która się nie zmieściła, jedzie z ciałem — niosącym jej tusz — zamiast odrzucić całą postać.
  const { fourArmsFourLegs } = FIGHTER_DRAWINGS;
  const onHand = { ...fourArmsFourLegs, strokes: [...fourArmsFourLegs.strokes, { id: 99, points: [250, 300], lineWidth: 9.5, role: 'eye' }] };
  const { eyes, problems } = findParts(onHand, config);
  assert.deepEqual(problems, []);
  assert.equal(eyes.find((eye) => eye.strokeIndex === fourArmsFourLegs.strokes.length).part, 0);
});

test('dziwne dane: kropki, powtórzone punkty i największy rysunek K-1 nie dają wyjątku, NaN ani długiego liczenia', () => {
  const dots = findParts(drawingOf(['spine', [500, 500]], ['head', [500, 491]], ['arm', [509, 500, 509, 500]], ['eye', [500, 491, 500, 491]]));
  assert.deepEqual(dots.problems, []);
  assert.equal(count(dots), '1 spine, 1 head, 1 arm');

  // Migawka bez grubości kresek jest poprawna (K-1): brak znaczy grubość domyślną.
  const bare = drawingOf(...TORSO, ['leg', line(500, 760, 400, 1120)], ['eye', oval(500, 250, 20)]);
  for (const stroke of bare.strokes) delete stroke.lineWidth;
  assert.deepEqual(findParts(bare).problems, []);

  let seed = 3;
  const random = () => ((seed = (seed * 48271) % 2147483647) / 2147483647);
  const roles = ['spine', 'head', 'arm', 'leg', 'eye', 'detail'];
  const strokes = Array.from({ length: 1000 }, (_, i) => {
    let [x, y] = [random() * 1000, random() * 1400];
    const points = [];
    for (let k = 0; k < 20; k += 1) {
      points.push(x, y);
      x = Math.min(1000, Math.max(0, x + (random() - 0.5) * 60));
      y = Math.min(1400, Math.max(0, y + (random() - 0.5) * 60));
    }
    return [roles[i % roles.length], points];
  });
  const start = performance.now();
  const result = findParts(drawingOf(...strokes));
  const took = performance.now() - start;
  assert.ok(result.parts.length > 0 && result.parts.length <= FIGHT_CONFIG.parts.maxParts + 1);
  for (const eye of result.eyes) for (const value of [eye.x, eye.y, eye.radius, eye.inner]) assert.ok(Number.isFinite(value));
  assert.ok(took < 5000, `${took.toFixed(0)} ms`);
});

test('ozdoby (E20-06) nic nie zmieniają: te same części, oczy, wielkość i powody odmowy, choćby były ogromne albo daleko', () => {
  const extras = [line(500, 178, 500, 90), line(330, 600, 150, 300), oval(500, 600, 480, 600), [980, 20], line(20, 1390, 980, 1390)];
  for (const [name, drawing] of Object.entries({ ...FIGHTER_DRAWINGS, empty: drawingOf() })) {
    const details = extras.map((points, i) => ({ id: 900 + i, points, lineWidth: 40, role: 'detail' }));
    const { parts, ...rest } = findParts({ ...drawing, strokes: [...drawing.strokes, ...details] });
    const { parts: bare, ...restOfBare } = findParts(drawing);
    assert.deepEqual(rest, restOfBare, name);
    assert.deepEqual(parts.map((part) => ({ ...part, details: [] })), bare, name);
    assert.equal(parts.flatMap((part) => part.details).length, name === 'empty' ? 0 : extras.length, `${name}: ozdoba zgubiona`);
  }
});

test('ozdoba porusza się z częścią, której dotyka: decyduje koniec kreski, a głowa jest przed resztą', () => {
  const cases = {
    'włosy': [line(500, 178, 500, 90), 'head'],
    'włosy rysowane do głowy': [line(500, 90, 500, 178), 'head'],
    'długie włosy sięgające dłoni': [line(430, 215, 360, 400, 335, 590), 'head'],
    'te same włosy od dłoni': [line(335, 590, 360, 400, 430, 215), 'head'],
    'nos': [line(495, 265, 512, 278), 'head'],
    'rondo kapelusza: końce w powietrzu': [line(350, 180, 650, 180), 'head'],
    'miecz': [line(330, 600, 200, 420), 'arm'],
    'miecz rysowany od czubka': [line(200, 420, 330, 600), 'arm'],
    'miecz na tle nogi': [line(330, 600, 480, 900), 'arm'],
    'pas': [line(420, 650, 580, 650), 'spine'],
    'ogon z biodra': [line(500, 755, 640, 860, 700, 760), 'spine'],
    'ostroga': [line(400, 1120, 330, 1080), 'leg'],
    'kropka na stopie': [[402, 1118], 'leg'],
    'aureola': [oval(500, 90, 60, 15), 'head'],
    'mucha obok nogi': [[250, 1000], 'leg'],
  };
  for (const [name, [points, role]] of Object.entries(cases)) {
    const result = dressed(points);
    assert.deepEqual(result.problems, [], name);
    assert.deepEqual(wearers(result), { 4: role }, name);
    const [{ points: own, hold }] = result.parts.flatMap((part) => part.details);
    assert.deepEqual(own, points, `${name}: cała kreska`);
    assert.ok(hold.every(Number.isFinite), name);
  }
  // Guzik na brzuchu leży w tułowiu, choć do nogi ma bliżej niż do kręgosłupa i obrysu.
  const belly = findParts(
    drawingOf(...TORSO, ['body', oval(500, 560, 200, 220)], ['leg', line(400, 760, 380, 1120)], ['detail', [420, 690]]),
  );
  assert.deepEqual(wearers(belly), { 4: 'spine' });
});

test('ozdoba na ozdobie porusza się razem z nią, a bez postaci pod spodem nie ma kto jej nosić', () => {
  const hat = [line(400, 170, 600, 170), line(440, 160, 440, 60, 560, 60, 560, 160), oval(500, 40, 18)];
  assert.deepEqual(wearers(dressed(...hat)), { 4: 'head', 5: 'head', 6: 'head' }, 'rondo, główka i pompon');
  // Chorągiewka na mieczu wisi bliżej głowy niż dłoni.
  assert.deepEqual(wearers(dressed(line(330, 600, 250, 250), line(250, 250, 330, 290, 255, 330))), { 4: 'arm', 5: 'arm' });
  assert.deepEqual(wearers(findParts(drawingOf(['detail', line(500, 178, 500, 90)]))), {});
  assert.deepEqual(wearers(findParts(drawingOf(['head', oval(500, 260, 85)], ['detail', line(500, 178, 500, 90)]))), {}, 'bez kręgosłupa');
});

test('tułów na głowie, ręce albo nodze to jej ozdoba, a nie oderwany tułów; obok postaci nadal jest oderwany', () => {
  const lines = [line(500, 178, 500, 90), line(520, 178, 560, 95), line(400, 530, 350, 470), line(440, 980, 380, 960)];
  const result = withBody(...LIMBS, ...lines.map((points) => ['body', points]));
  assert.deepEqual(result, dressed(...lines));
  assert.deepEqual(wearers(result), { 4: 'head', 5: 'head', 6: 'arm', 7: 'leg' });
  assert.deepEqual(result.parts[0].carried, []);

  const beside = withBody(...LIMBS, ['body', lines[0]], ['body', oval(800, 300, 50)]);
  assert.deepEqual(beside.problems, [{ type: 'detached', part: 'body', strokes: [5] }]);
  assert.deepEqual(wearers(beside), { 4: 'head' });
  // Drugi kręgosłup na głowie to nadal powód odmowy: rola zmienia, jak postać się zgina.
  const spine = withBody(...LIMBS, ['spine', lines[0]]);
  assert.deepEqual(spine.problems, [{ type: 'detached', part: 'spine', strokes: [4] }]);
});

test('oko na ozdobie porusza się z tym, kto ją nosi, ale część, której oko dotyka, jest ważniejsza', () => {
  const eyes = [['eye', oval(500, 76, 14)], ['eye-spot', [180, 400]], ['eye', oval(330, 600, 12)]];
  const { problems, eyes: found, parts } = findParts(
    drawingOf(...TORSO, ...LIMBS, ['detail', line(500, 178, 500, 90)], ['detail', line(420, 650, 300, 600, 195, 415)], ...eyes),
  );
  assert.deepEqual(problems, []);
  assert.deepEqual(found.map((eye) => parts[eye.part].role), ['head', 'arm', 'arm']);
});

test('ozdoba części ponad limitem porusza się z tą, która niesie jej tusz', () => {
  const config = { ...FIGHT_CONFIG, parts: { ...FIGHT_CONFIG.parts, maxParts: 3 } };
  const { fourArmsFourLegs } = FIGHTER_DRAWINGS;
  const ring = { id: 99, points: [250, 300], lineWidth: 9.5, role: 'detail' };
  const drawing = { ...fourArmsFourLegs, strokes: [...fourArmsFourLegs.strokes, ring] };
  const index = fourArmsFourLegs.strokes.length;
  assert.deepEqual(wearers(findParts(drawing)), { [index]: 'arm' });
  assert.deepEqual(wearers(findParts(drawing, config)), { [index]: 'spine' });
});
