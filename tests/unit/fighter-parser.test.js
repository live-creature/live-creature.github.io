import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSkin } from '../../src/creature/skin.js';
import { FIGHT_CONFIG } from '../../src/fight/fight-config.js';
import { parseFighter, parseSketch } from '../../src/fight/fighter-parser.js';
import { drawingOf, FIGHTER_DRAWINGS, line, LONG_NECK, oval } from '../../src/fight/fighter-drawings.js';
import { measureShape } from './fighter-shape-measure.js';

const { detachedArm, ...COMPLETE } = FIGHTER_DRAWINGS;
const TORSO = [['spine', line(500, 345, 500, 760)], ['head', oval(500, 260, 85)]];

function fighterOf(drawing) {
  const { fighter, problems } = parseFighter(drawing);
  assert.deepEqual(problems, []);
  return fighter;
}
/** Punkty [x0, y0, …] w układzie postaci jako pary w jednostkach kartki (opis układu: typ Fighter). */
const onSheet = ({ origin, scale }, points) =>
  Array.from({ length: points.length / 2 }, (_, i) => [origin.x + points[2 * i] / scale, origin.y + points[2 * i + 1] / scale]);
const nodesOf = (fighter, chain) => onSheet(fighter, chain.nodes);
const chainsOf = (fighter, role) => fighter.chains.filter((chain) => chain.role === role);
const skinOf = ({ nodes, axis, strokes }) => createSkin({ spine: nodes, axis, strokes });
/** Długości odcinków łańcucha w jednostkach areny. */
const spansOf = ({ nodes }) =>
  Array.from({ length: nodes.length / 2 - 1 }, (_, i) => Math.hypot(nodes[2 * i + 2] - nodes[2 * i], nodes[2 * i + 3] - nodes[2 * i + 1]));
const near = ([x, y], [wantedX, wantedY], tolerance, message) =>
  assert.ok(Math.hypot(x - wantedX, y - wantedY) <= tolerance, `${message}: ${x.toFixed(0)}, ${y.toFixed(0)}`);

test('każdy rysunek testowy daje szkielet, z którego skóra liczy skończone miejsca — łańcuch ma co najmniej dwa różne węzły', () => {
  const dots = drawingOf(['spine', [500, 500]], ['head', [500, 491]], ['arm', [509, 500]], ['leg', [500, 509, 500, 509]]);
  for (const [name, drawing] of Object.entries({ ...COMPLETE, dots })) {
    const fighter = fighterOf(drawing);
    for (const chain of fighter.chains) {
      const nodes = nodesOf(fighter, chain);
      assert.ok(nodes.length >= FIGHT_CONFIG.skeleton.minNodes[chain.role] && nodes.length <= FIGHT_CONFIG.skeleton.maxNodes, name);
      for (let i = 1; i < nodes.length; i += 1) {
        assert.ok(Math.hypot(nodes[i][0] - nodes[i - 1][0], nodes[i][1] - nodes[i - 1][1]) > 1, `${name}: ${chain.role} ma węzły w jednym miejscu`);
      }
      const skin = skinOf(chain);
      for (const s of [0, 0.3, 1]) {
        const at = { x: NaN, y: NaN };
        skin.locate(s, 5, at);
        assert.ok(Number.isFinite(at.x) && Number.isFinite(at.y) && Number.isFinite(at.dirX), `${name}: ${chain.role}`);
      }
      const { nodes: rest, masses, radii, axis } = chain;
      assert.deepEqual([masses.length, radii.length], [rest.length / 2, rest.length / 2]);
      for (const value of [...masses, ...radii, axis.length]) assert.ok(Number.isFinite(value) && value > 0, `${name}: ${chain.role}`);
      assert.ok(Math.abs(Math.hypot(axis.dirX, axis.dirY) - 1) < 1e-9);
    }
  }
});

test('patyczak: węzły leżą na kreskach, od miednicy do szyi i od barku albo biodra do dłoni i stopy', () => {
  const fighter = fighterOf(FIGHTER_DRAWINGS.stickman);
  const { chains } = fighter;
  const expected = [
    ['spine', [500, 760], [500, 345]],
    ['head', [500, 345], [500, 175]],
    ['arm', [500, 430], [330, 600]],
    ['arm', [500, 430], [670, 600]],
    ['leg', [500, 760], [400, 1120]],
    ['leg', [500, 760], [600, 1120]],
  ];
  assert.deepEqual(chains.map((chain) => chain.role), expected.map(([role]) => role));
  chains.forEach((chain, i) => {
    const [role, from, to] = expected[i];
    const nodes = nodesOf(fighter, chain);
    near(nodes[0], from, 8, `${role}: początek`);
    near(nodes.at(-1), to, 8, `${role}: koniec`);
    nodes.forEach((node, k) => {
      const f = k / (nodes.length - 1);
      near(node, [from[0] + (to[0] - from[0]) * f, from[1] + (to[1] - from[1]) * f], 8, `${role}: węzeł ${k}`);
    });
  });
});

test('obrys: kręgosłup biegnie środkiem brzucha, a oś ręki i nogi — środkiem rękawa i nogawki', () => {
  const fighter = fighterOf(FIGHTER_DRAWINGS.squat);
  const spine = nodesOf(fighter, fighter.chains[0]);
  for (const [x] of spine) assert.ok(Math.abs(x - 500) < 12, `kręgosłup: ${x.toFixed(0)}`);
  near(spine[0], [500, 1010], 15, 'miednica');
  near(spine.at(-1), [500, 490], 15, 'szyja');
  const [leg] = chainsOf(fighter, 'leg');
  assert.ok(nodesOf(fighter, leg).every(([x]) => x > 380 && x < 455), 'oś nogawki między jej bokami');
});

test('miednica i szyja nie zależą od położenia postaci: smok z głowami po lewej i postać do góry nogami', () => {
  const spineOf = (drawing) => {
    const fighter = fighterOf(drawing);
    return nodesOf(fighter, fighter.chains[0]);
  };
  const dragon = spineOf(FIGHTER_DRAWINGS.dragon);
  near(dragon[0], [800, 740], 10, 'zad smoka');
  near(dragon.at(-1), [380, 700], 10, 'nasada szyj');
  const flipped = { ...FIGHTER_DRAWINGS.squat, strokes: FIGHTER_DRAWINGS.squat.strokes.map((stroke) => ({ ...stroke, points: stroke.points.map((v, i) => (i % 2 ? 1400 - v : v)) })) };
  const spine = spineOf(flipped);
  assert.ok(spine[0][1] < spine.at(-1)[1], 'miednica u góry');
});

test('ręka oparta na biodrze: bark u góry, łokieć z boku i dłoń przy biodrze, a nie oś uśredniona z obu końców', () => {
  const fighter = fighterOf(drawingOf(...TORSO, ['arm', line(500, 430, 640, 560, 505, 680)]));
  const arm = nodesOf(fighter, chainsOf(fighter, 'arm')[0]);
  near(arm[0], [500, 430], 8, 'bark');
  near(arm.at(-1), [505, 680], 10, 'dłoń');
  assert.ok(Math.max(...arm.map(([x]) => x)) > 600, 'łokieć');
});

test('dłuższa część ma więcej zgięć: długa szyja smoka ma ich więcej niż głowa patyczaka', () => {
  const count = (name, role) => chainsOf(fighterOf(FIGHTER_DRAWINGS[name]), role).map((chain) => chain.nodes.length / 2);
  assert.ok(Math.min(...count('dragon', 'head')) > Math.max(...count('stickman', 'head')));
  assert.ok(Math.min(...count('longArms', 'arm')) > Math.max(...count('stickman', 'arm')));
});

test('ręka przecięta gumką przy barku ma łańcuch od ciała do dłoni, a nie wyjątek (audyt E11)', () => {
  const pieces = [['arm', line(500, 560, 526, 560)], ['arm', line(575, 560, 700, 700)]];
  const fighter = fighterOf(drawingOf(...TORSO, ['arm', line(500, 430, 330, 600)], ...pieces, ['leg', line(500, 760, 400, 1120)]));
  const cut = nodesOf(fighter, chainsOf(fighter, 'arm')[1]);
  near(cut[0], [500, 560], 10, 'bark');
  near(cut.at(-1), [700, 700], 10, 'dłoń');
});

test('część wyrastająca z innej części zaczyna się na niej', () => {
  const fighter = fighterOf(drawingOf(...TORSO, ['arm', line(585, 260, 800, 200)], ['leg', line(500, 760, 400, 1120)]));
  const [arm] = chainsOf(fighter, 'arm');
  assert.equal(fighter.chains[arm.parent].role, 'head');
  near(nodesOf(fighter, arm)[0], [585, 260], 8, 'bark na głowie');
});

test('poza z rysunku: skóra każdego łańcucha odtwarza cały tusz postaci na miejscu i tą samą grubością', () => {
  const marked = drawingOf(...TORSO, ['arm', line(500, 430, 640, 560, 505, 680)], ['leg', line(500, 760, 400, 1120)], ['eye-spot', [480, 250]]);
  for (const [name, drawing] of Object.entries({ ...COMPLETE, marked })) {
    const fighter = fighterOf(drawing);
    const drawn = new Map(); // id kreski → punkty, które odtworzyła skóra
    for (const chain of fighter.chains) {
      const skin = skinOf(chain);
      skin.pose();
      skin.strokes.forEach(({ id, lineWidth, points }, i) => {
        points.forEach((value, k) => assert.ok(Math.abs(value - chain.strokes[i].points[k]) < 0.02, `${name}: kreska ${id}`));
        const source = drawing.strokes.find((stroke) => stroke.id === id);
        assert.ok(Math.abs(lineWidth / fighter.scale - source.lineWidth) < 1e-9);
        drawn.set(id, [...(drawn.get(id) ?? []), ...onSheet(fighter, [...points])]);
      });
    }
    for (const { id, points, role } of drawing.strokes) {
      if (role === 'eye-spot') {
        assert.equal(drawn.has(id), false, 'znak gotowego oka nie jest tuszem');
        continue;
      }
      for (let i = 0; i < points.length; i += 2) {
        assert.ok(drawn.get(id).some(([x, y]) => Math.hypot(x - points[i], y - points[i + 1]) < 0.1), `${name}: kreska ${id}, punkt ${i / 2}`);
      }
    }
  }
});

test('staw: początek części leży dokładnie tam, gdzie jej przypięcie do łańcucha, z którego wyrasta', () => {
  for (const [name, drawing] of Object.entries(COMPLETE)) {
    const { chains } = fighterOf(drawing);
    for (const { role, parent, joint, nodes } of chains.slice(1)) {
      const at = { x: 0, y: 0 };
      skinOf(chains[parent]).locate(joint.s, joint.d, at);
      near([at.x, at.y], nodes.slice(0, 2), 0.02, `${name}: ${role}`);
    }
    assert.equal(chains[0].joint, null);
  }
});

test('układ postaci: stoi na y = 0, środek masy nad x = 0, a wielkość nie zależy od miejsca zajętego na kartce', () => {
  const { stickman } = FIGHTER_DRAWINGS;
  const big = fighterOf(stickman);
  const lowest = Math.max(...big.chains.flatMap((chain) => chain.strokes.flatMap(({ points, lineWidth }) => points.filter((_, i) => i % 2).map((y) => y + lineWidth / 2))));
  assert.ok(Math.abs(lowest) < 1e-9);
  let moment = 0;
  for (const { nodes, masses } of big.chains) masses.forEach((mass, i) => (moment += mass * nodes[2 * i]));
  assert.ok(Math.abs(moment / big.mass) < 1e-9);
  assert.equal(big.size, FIGHT_CONFIG.arena.fighterSize);

  const shrunk = { ...stickman, strokes: stickman.strokes.map((stroke) => ({ ...stroke, lineWidth: stroke.lineWidth * 0.5, points: stroke.points.map((v, i) => v * 0.5 + (i % 2 ? 600 : 40)) })) };
  const small = fighterOf(shrunk);
  assert.ok(Math.abs(small.scale / big.scale - 2) < 0.01);
  small.chains.forEach((chain, i) => {
    for (let k = 0; k < chain.nodes.length; k += 2) near(chain.nodes.slice(k, k + 2), big.chains[i].nodes.slice(k, k + 2), 5, chain.role);
  });
});

test('każda postać ma na arenie tę samą wielkość, także wielka głowa na małym tułowiu (audyt E11)', () => {
  const bigHead = drawingOf(
    ['head', oval(500, 300, 250)],
    ['spine', line(500, 550, 500, 700)],
    ['leg', line(500, 700, 450, 850)],
    ['leg', line(500, 700, 550, 850)],
  );
  for (const [name, drawing] of Object.entries({ ...COMPLETE, bigHead })) {
    const points = fighterOf(drawing).chains.flatMap((chain) => chain.strokes.flatMap((stroke) => stroke.points));
    const side = (offset) => {
      const values = points.filter((_, i) => i % 2 === offset);
      return Math.max(...values) - Math.min(...values);
    };
    assert.ok(Math.abs(Math.hypot(side(0), side(1)) - FIGHT_CONFIG.arena.fighterSize) < 1e-6, name);
  }
});

test('masa z ilości tuszu, promień z jego rozrzutu: koło głowy, kreska ręki, brzuch; koła nie wystają za łańcuch', () => {
  const stickman = fighterOf(FIGHTER_DRAWINGS.stickman);
  const [head] = chainsOf(stickman, 'head');
  const halfWidth = (9.5 / 2) * stickman.scale;
  assert.ok(Math.abs(head.radii[1] / stickman.scale - 90) < 6, `promień głowy ${head.radii[1] / stickman.scale}`);
  assert.ok(Math.abs(head.radii[0] - halfWidth) < 1e-9 && Math.abs(head.radii[2] - halfWidth) < 1e-9);
  const [left, right] = chainsOf(stickman, 'arm');
  assert.ok(left.radii.every((radius) => radius < 2 * halfWidth));
  left.masses.forEach((mass, i) => assert.ok(Math.abs(mass - right.masses[i]) < 0.1, 'obie ręce ważą tyle samo'));
  assert.ok(Math.abs(stickman.mass - stickman.chains.flatMap((chain) => chain.masses).reduce((sum, mass) => sum + mass, 0)) < 1e-9);

  const squat = fighterOf(FIGHTER_DRAWINGS.squat);
  assert.ok(squat.mass > 1.1 * stickman.mass, 'przysadzisty jest cięższy');
  assert.ok(Math.max(...squat.chains[0].radii) / squat.scale > 200, 'promień brzucha');
  // Koło nie wystaje za koniec części, a za jej początek tylko wtedy, gdy część zaczyna się otwartym obrysem:
  // ręce i nogi przysadzistego dotykają tułowia dwoma końcami kreski, a za nimi jest ciało.
  const outlined = new Set(squat.chains.filter((chain) => chain.strikes));
  for (const chain of [...stickman.chains, ...squat.chains]) {
    const spans = spansOf(chain);
    const total = spans.reduce((sum, span) => sum + span, 0);
    let passed = 0;
    chain.radii.forEach((radius, i) => {
      assert.ok(radius <= total - passed + halfWidth + 1e-9, 'za koniec');
      if (!outlined.has(chain)) assert.ok(radius <= passed + halfWidth + 1e-9, `${chain.role}: za początek`);
      passed += spans[i] ?? 0;
    });
  }
  // Promień przy tułowiu to połowa otwarcia obrysu: między końcami kreski ręki jest 101 jednostek kartki, nogi — 81.
  const mouths = { arm: 101 / 2, leg: 81 / 2 };
  for (const { role, radii } of outlined) {
    const wanted = mouths[role] + 9.5 / 2;
    assert.ok(Math.abs(radii[0] / squat.scale - wanted) < 0.2 * wanted, `${role}: promień przy tułowiu ${radii[0] / squat.scale}`);
  }
});

test('tułów (D-24) dodaje masę i rozmiar: oś zostaje na kręgosłupie, a koła sięgają brzegu brzucha, także okrągłego', () => {
  const limbs = [
    ['arm', line(500, 430, 146, 600)],
    ['arm', line(500, 430, 854, 600)],
    ['leg', line(500, 760, 400, 1120)],
    ['leg', line(500, 760, 600, 1120)],
  ];
  const weight = (fighter) => fighter.chains[0].masses.reduce((sum, mass) => sum + mass, 0);
  const plain = fighterOf(drawingOf(...TORSO, ...limbs));
  for (const [name, radiusX, radiusY] of [['wąski', 90, 205], ['okrągły', 230, 230]]) {
    const fighter = fighterOf(drawingOf(...TORSO, ['body', oval(500, 552, radiusX, radiusY)], ...limbs));
    assert.equal(fighter.chains.length, plain.chains.length, 'tułów nie jest osobnym łańcuchem');
    const nodes = nodesOf(fighter, fighter.chains[0]);
    for (const [x] of nodes) assert.ok(Math.abs(x - 500) < 12, `${name}: węzeł kręgosłupa na ${x.toFixed(0)}`);
    const ratio = weight(fighter) / weight(plain);
    assert.ok(ratio > 2.5 && ratio < 4.5, `${name}: środek cięższy ${ratio.toFixed(1)} raza`);
    assert.ok(Math.abs(Math.max(...fighter.chains[0].radii) / fighter.scale - radiusX) < 0.15 * radiusX, `${name}: promień brzucha`);
    // Bez węzła w środku okrągłego brzucha jego boki wystawały poza kształt kolizji o 5,5% wielkości (pomiar E15).
    assert.ok(measureShape(fighter).uncovered < 0.03, `${name}: tusz poza kształtem ${measureShape(fighter).uncovered}`);
  }
});

test('głowa na długiej szyi: węzeł stoi w środku koła i ma jego promień, a szyja zostaje cienka (E14-02)', () => {
  const sized = (fighter, value) => (value * fighter.scale) / fighter.size; // jednostki kartki → wielkości postaci
  const heads = [
    [LONG_NECK, [[500, 310, 90]]],
    [FIGHTER_DRAWINGS.dragon, [[105, 460, 60], [290, 270, 62], [510, 330, 58]]],
    [FIGHTER_DRAWINGS.stickman, [[500, 260, 85]]],
  ];
  for (const [drawing, ovals] of heads) {
    const fighter = fighterOf(drawing);
    const shape = measureShape(fighter);
    const widest = fighter.chains.map((chain, i) => (chain.role === 'head' ? shape.widest(i) : null)).filter(Boolean);
    for (const [x, y, radius] of ovals) {
      const circle = widest.reduce((a, b) => (Math.hypot(a.x - x, a.y - y) < Math.hypot(b.x - x, b.y - y) ? a : b));
      assert.ok(sized(fighter, Math.hypot(circle.x - x, circle.y - y)) < 0.01, `środek koła głowy ${circle.x.toFixed(0)}, ${circle.y.toFixed(0)} zamiast ${x}, ${y}`);
      assert.ok(Math.abs(circle.radius - sized(fighter, radius + 9.5 / 2)) < 0.01, `promień głowy ${(circle.radius * fighter.size) / fighter.scale} zamiast ${radius}`);
    }
  }
  // Przed głową nie ma koła szerszego od szyi: węzły dalej od środka głowy niż jej promień mają promień kreski.
  const long = fighterOf(LONG_NECK);
  const [head] = chainsOf(long, 'head');
  const halfWidth = (9.5 / 2) * long.scale;
  nodesOf(long, head).forEach(([x, y], i) => {
    if (Math.hypot(x - 500, y - 310) > 90 + 20) assert.ok(head.radii[i] < 1.5 * halfWidth, `węzeł szyi ${i}: promień ${head.radii[i] / long.scale}`);
  });
  // Kształt trzyma się tuszu: ani tusz nie wystaje z kół, ani koła poza tusz (przed E14-02: 2,6% i 3,0%).
  const fit = measureShape(long);
  assert.ok(fit.uncovered < 0.01 && fit.overshoot < 0.02, `tusz poza ${fit.uncovered}, kształt poza ${fit.overshoot}`);
});

test('tępy koniec z obrysu ma węzeł o promień przed końcem; kręgosłup i części z kresek mają węzły równo (E14-02)', () => {
  const { maxSpanRatio } = FIGHT_CONFIG.skeleton;
  const squat = fighterOf(FIGHTER_DRAWINGS.squat);
  // Dłoń i stopa z obrysu: przedostatni węzeł leży od końca nie dalej niż półtora swojego promienia, więc jego koło
  // sięga końca części (przy równym rozstawie było to 1,9–2,1 promienia, a tusz wystawał o 3,6–4,0% wielkości).
  for (const chain of squat.chains.filter(({ strikes }) => strikes)) {
    const [toEnd] = spansOf(chain).slice(-1);
    assert.ok(toEnd < 1.5 * chain.radii.at(-2), `${chain.role}: do końca ${toEnd}, promień ${chain.radii.at(-2)}`);
  }
  assert.ok(measureShape(squat).uncovered < 0.03, `tusz poza kształtem ${measureShape(squat).uncovered}`);

  // Równo: wszystkie odcinki jednej długości, poza tym, o co łańcuch wydłużył się na końcach, żeby objąć tusz.
  const even = (chain) => Math.max(...spansOf(chain)) < 1.15 * Math.min(...spansOf(chain));
  assert.ok(even(squat.chains[0]), 'kręgosłup przysadzistego');
  for (const name of ['stickman', 'noArms', 'fourArmsFourLegs']) {
    for (const chain of fighterOf(FIGHTER_DRAWINGS[name]).chains) assert.ok(even(chain), `${name}: ${chain.role}`);
  }
  // Przesunięty węzeł nie zostawia bardzo krótkiego odcinka obok długiego (skóra rwałaby tusz w zgięciu).
  for (const [name, drawing] of Object.entries({ ...COMPLETE, longNeck: LONG_NECK })) {
    for (const chain of fighterOf(drawing).chains) {
      const spans = spansOf(chain);
      assert.ok(Math.max(...spans) < 1.15 * maxSpanRatio * Math.min(...spans), `${name}: ${chain.role} ${spans.map(Math.round)}`);
    }
  }
});

test('drżenie ręki nie przesuwa węzłów: patyczak narysowany niepewną ręką ma łańcuchy jak narysowany równo (E14-02)', () => {
  // Kreski z drżeniem do ±0,5% wielkości postaci: dwie fale o różnych długościach i szum punktów, stałe ziarno.
  let seed = 11;
  const random = () => ((seed = (seed * 48271) % 2147483647) / 2147483647);
  const shaky = (...corners) => {
    const points = [corners[0], corners[1]];
    const [fromX, fromY, toX, toY] = corners;
    const length = Math.hypot(toX - fromX, toY - fromY);
    const count = Math.round(length / 9);
    const [phase, other, long, short] = [random() * 6.28, random() * 6.28, 40 + random() * 50, 14 + random() * 16];
    for (let k = 1; k <= count; k += 1) {
      const along = (length * k) / count;
      const wave = k === count ? 0 : 5 * (0.6 * Math.sin(phase + (6.28 * along) / long) + 0.3 * Math.sin(other + (6.28 * along) / short) + 0.2 * (random() - 0.5));
      points.push(fromX + ((toX - fromX) * k) / count - ((toY - fromY) / length) * wave, fromY + ((toY - fromY) * k) / count + ((toX - fromX) / length) * wave);
    }
    return points;
  };
  for (let round = 0; round < 12; round += 1) {
    const fighter = fighterOf(drawingOf(
      ['head', oval(500, 260, 85)],
      ['spine', shaky(500, 345, 500, 760)],
      ['arm', shaky(500, 430, 330, 600)],
      ['arm', shaky(500, 430, 670, 600)],
      ['leg', shaky(500, 760, 400, 1120)],
      ['leg', shaky(500, 760, 600, 1120)],
    ));
    for (const chain of fighter.chains) {
      const spans = spansOf(chain);
      assert.ok(Math.max(...spans) < 1.2 * Math.min(...spans), `runda ${round}: ${chain.role} ${spans.map(Math.round)}`);
    }
  }
});

test('oczy na łańcuchu swojej części: narysowane wskazują jego kreski, gotowe mają numer −1; ranią tylko ręce i nogi (D-31)', () => {
  const squat = fighterOf(FIGHTER_DRAWINGS.squat);
  const [head] = chainsOf(squat, 'head');
  const idOf = (index) => head.strokes[index].id;
  assert.deepEqual(head.eyes.map((eye) => [idOf(eye.strokeIndex), eye.pupils.map(idOf)]), [[7, [8]], [9, [10]]]);
  for (const eye of head.eyes) {
    const at = { x: 0, y: 0 };
    skinOf(head).locate(eye.s, eye.d, at);
    near([at.x, at.y], [eye.x, eye.y], 0.02, 'środek oka');
  }
  assert.ok(squat.chains.every((chain) => chain.role === 'head' || chain.eyes.length === 0));
  assert.deepEqual(squat.chains.map((chain) => chain.strikes), [false, false, true, true, true, true]);

  const ready = fighterOf(drawingOf(...TORSO, ['leg', line(500, 760, 400, 1120)], ['eye-spot', [470, 250]], ['eye-spot', [530, 250]]));
  assert.deepEqual(chainsOf(ready, 'head')[0].eyes.map((eye) => eye.strokeIndex), [-1, -1]);
  assert.ok(fighterOf(FIGHTER_DRAWINGS.noArms).chains.every((chain) => chain.eyes.length === 0), 'bez zaznaczenia nie ma oczu (D-34)');
});

test('zgięta postać się nie rwie: sąsiednie punkty kreski zostają blisko siebie, także w szerokiej głowie z uszami', () => {
  const cat = drawingOf(
    ['spine', oval(520, 700, 260, 120)],
    ['head', oval(230, 560, 95)],
    ['head', line(165, 490, 160, 410, 215, 465)],
    ['head', line(250, 465, 300, 410, 305, 495)],
    ['leg', line(340, 790, 330, 960)],
    ['leg', line(700, 780, 710, 960)],
  );
  // Szeroki tułów na wygiętym kręgosłupie: oś, która nie liczyła się z jego szerokością, rwała go o 89 jednostek.
  const bent = drawingOf(
    ['spine', line(500, 345, 590, 450, 590, 650, 500, 760)],
    ['head', oval(500, 260, 85)],
    ['body', oval(500, 552, 230, 230)],
    ['leg', line(500, 760, 400, 1120)],
  );
  for (const [name, drawing] of Object.entries({ ...COMPLETE, cat, bent })) {
    for (const chain of fighterOf(drawing).chains) {
      const skin = skinOf(chain);
      // Każdy następny odcinek obrócony o 15° bardziej niż poprzedni: mocne, równe zgięcie całej części.
      for (let i = 1; i < chain.nodes.length / 2; i += 1) {
        const [dx, dy] = [chain.nodes[2 * i] - chain.nodes[2 * i - 2], chain.nodes[2 * i + 1] - chain.nodes[2 * i - 1]];
        const [cos, sin] = [Math.cos((i * Math.PI) / 12), Math.sin((i * Math.PI) / 12)];
        skin.nodes[2 * i] = skin.nodes[2 * i - 2] + dx * cos - dy * sin;
        skin.nodes[2 * i + 1] = skin.nodes[2 * i - 1] + dx * sin + dy * cos;
      }
      skin.pose();
      skin.strokes.forEach(({ points }, s) => {
        const rest = chain.strokes[s].points;
        for (let i = 2; i < points.length; i += 2) {
          const before = Math.hypot(rest[i] - rest[i - 2], rest[i + 1] - rest[i - 1]);
          const after = Math.hypot(points[i] - points[i - 2], points[i + 1] - points[i - 1]);
          assert.ok(after - before < 5, `${name}: ${chain.role}, o ${(after - before).toFixed(1)}`);
        }
      });
    }
  }
});

test('szkic (podgląd na kartce): z niepełnego rysunku opis tego, co łączy się z kręgosłupem, a z pełnego ten sam co do walki', () => {
  for (const [name, drawing] of Object.entries(COMPLETE)) assert.deepEqual(parseSketch(drawing), parseFighter(drawing), name);
  const roles = (drawing) => parseSketch(drawing).fighter?.chains.map(({ role }) => role) ?? null;
  assert.deepEqual(roles(drawingOf(TORSO[0])), ['spine']);
  assert.deepEqual(roles(drawingOf(TORSO[0], ['body', oval(500, 552, 120, 215)])), ['spine']);
  assert.deepEqual(roles(drawingOf(['spine', [500, 500]])), ['spine'], 'kropka');
  assert.deepEqual(roles(detachedArm), ['spine', 'head', 'arm', 'leg', 'leg']);
  assert.equal(roles(drawingOf(TORSO[1])), null, 'bez kręgosłupa');
  assert.equal(roles(drawingOf()), null, 'pusta kartka');
  assert.deepEqual(parseSketch(detachedArm).problems, parseFighter(detachedArm).problems);
});

test('opis jest zwykłym obiektem: przejście przez JSON niczego nie zmienia', () => {
  const fighter = fighterOf(FIGHTER_DRAWINGS.dragon);
  assert.deepEqual(JSON.parse(JSON.stringify(fighter)), fighter);
});

test('migawka bez grubości kresek (K-1: brak znaczy domyślną) daje zawodnika', () => {
  const { stickman } = FIGHTER_DRAWINGS;
  const bare = { ...stickman, strokes: stickman.strokes.map(({ lineWidth, ...stroke }) => stroke) };
  const fighter = fighterOf(bare);
  assert.ok(fighter.chains.every((chain) => chain.strokes.every((stroke) => Math.abs(stroke.lineWidth / fighter.scale - 12) < 1e-9)));
});

test('odmowa: zamiast zawodnika powody z rozpoznania części', () => {
  assert.deepEqual(parseFighter(detachedArm), { fighter: null, problems: [{ type: 'detached', part: 'arm', strokes: [3] }] });
  const empty = parseFighter(drawingOf());
  assert.equal(empty.fighter, null);
  assert.equal(empty.problems.length, 3);
});

test('szkielet nie zależy od kolejności ani kierunku kresek', () => {
  let seed = 9;
  const random = () => ((seed = (seed * 48271) % 2147483647) / 2147483647);
  const reversed = (points) => Array.from({ length: points.length / 2 }, (_, i) => points.slice(points.length - 2 * i - 2, points.length - 2 * i)).flat();
  for (const [name, drawing] of Object.entries(COMPLETE)) {
    const reference = fighterOf(drawing);
    const expected = reference.chains;
    for (let round = 0; round < 4; round += 1) {
      const strokes = drawing.strokes
        .map((stroke) => [random(), random() < 0.5 ? stroke : { ...stroke, points: reversed(stroke.points) }])
        .sort((a, b) => a[0] - b[0])
        .map(([, stroke]) => stroke);
      const shuffled = fighterOf({ ...drawing, strokes });
      shuffled.chains.forEach((chain, i) => {
        assert.deepEqual([chain.role, chain.parent, chain.nodes.length], [expected[i].role, expected[i].parent, expected[i].nodes.length], name);
        nodesOf(shuffled, chain).forEach((node, k) => near(node, nodesOf(reference, expected[i])[k], 12, `${name}: ${chain.role}`));
      });
    }
  }
});

test('postać z największym tuszem K-1: szkielet bez NaN i w rozsądnym czasie', () => {
  // Pięć zamazanych części po 4000 punktów — tyle, ile przyjmuje kartka.
  const scribble = (left, top, width, height) => {
    const points = [];
    for (let i = 0; i < 4000; i += 1) {
      const row = Math.floor(i / 50);
      const across = (i % 50) / 49;
      points.push(left + width * (row % 2 ? 1 - across : across), top + (height * row) / 79);
    }
    return points;
  };
  const drawing = drawingOf(
    ['spine', scribble(400, 400, 200, 400)],
    ['head', scribble(420, 200, 160, 200)],
    ['arm', scribble(150, 450, 260, 90)],
    ['arm', scribble(590, 450, 260, 90)],
    ['leg', scribble(430, 795, 90, 400)],
  );
  const start = performance.now();
  const { chains } = fighterOf(drawing);
  const took = performance.now() - start;
  assert.equal(chains.length, 5);
  assert.ok(chains.every((chain) => chain.nodes.every(Number.isFinite)));
  assert.ok(took < 5000, `${took.toFixed(0)} ms`);
});

// Patyczak z ozdobami (E20-06): włosy, kapelusz, kolce na zgiętej ręce, tarcza na łokciu, miecz i buty.
const DRESSED_LIMBS = [
  ['arm', line(500, 430, 330, 600)],
  ['arm', line(500, 430, 640, 520, 760, 420)],
  ['leg', line(500, 760, 400, 1120)],
  ['leg', line(500, 760, 600, 1120)],
  ['eye', [470, 250]],
];
const DETAILS = [
  line(430, 215, 380, 330, 370, 470),
  oval(500, 180, 130, 25),
  line(520, 445, 570, 420, 600, 495, 650, 440, 700, 470, 735, 400),
  oval(640, 520, 90),
  line(330, 600, 200, 420),
  oval(605, 1125, 40, 25),
].map((points) => ['detail', points]);
const plain = (fighter) => ({ ...fighter, chains: fighter.chains.map((chain) => ({ ...chain, details: [] })) });

test('ozdoby (E20-06) są tylko w wyglądzie: szkielet, masa, cechy, wielkość i zwrot jak bez nich', () => {
  const [bare, worn] = [[], DETAILS].map((details) => fighterOf(drawingOf(...TORSO, ...DRESSED_LIMBS, ...details)));
  assert.deepEqual(plain(worn), bare);
  assert.deepEqual(worn.chains.map(({ role, details }) => [role, details.length]), [
    ['spine', 0],
    ['head', 2],
    ['arm', 1],
    ['arm', 2],
    ['leg', 0],
    ['leg', 1],
  ]);
  // Ozdoby poniżej stóp i po jednej stronie postaci nie podnoszą jej z podłoża ani nie przesuwają.
  const low = fighterOf(drawingOf(...TORSO, ...DRESSED_LIMBS, ['detail', line(600, 1120, 760, 1190)]));
  assert.deepEqual(plain(low), bare);
});

test('ozdoby stoją w pozie z rysunku dokładnie tam, gdzie je narysowano, a w zgięciu się nie rwą', () => {
  const drawing = drawingOf(...TORSO, ...DRESSED_LIMBS, ...DETAILS);
  const fighter = fighterOf(drawing);
  const drawn = new Map(drawing.strokes.map((stroke) => [stroke.id, stroke]));
  for (const { nodes, axis, details } of fighter.chains) {
    const skin = createSkin({ spine: nodes, axis, strokes: details });
    skin.pose();
    details.forEach(({ id, lineWidth, points, pins, along }, i) => {
      assert.deepEqual([pins.length, along.length], [points.length, points.length / 2]);
      assert.ok(Math.abs(lineWidth / fighter.scale - drawn.get(id).lineWidth) < 1e-9);
      const wanted = drawn.get(id).points;
      onSheet(fighter, Array.from(skin.strokes[i].points)).forEach((point, k) => near(point, [wanted[2 * k], wanted[2 * k + 1]], 0.01, `ozdoba ${id}`));
    });
    for (const side of [1, -1]) {
      for (let i = 1; i < nodes.length / 2; i += 1) {
        const [dx, dy] = [nodes[2 * i] - nodes[2 * i - 2], nodes[2 * i + 1] - nodes[2 * i - 1]];
        const [cos, sin] = [Math.cos((i * Math.PI) / 12), side * Math.sin((i * Math.PI) / 12)];
        skin.nodes[2 * i] = skin.nodes[2 * i - 2] + dx * cos - dy * sin;
        skin.nodes[2 * i + 1] = skin.nodes[2 * i - 1] + dx * sin + dy * cos;
      }
      skin.pose();
      skin.strokes.forEach(({ points }, s) => {
        for (let i = 2; i < points.length; i += 2) {
          const spanOf = (line) => Math.hypot(line[i] - line[i - 2], line[i + 1] - line[i - 1]);
          const torn = spanOf(points) - spanOf(details[s].points);
          assert.ok(torn < 5, `ozdoba ${details[s].id}: o ${torn.toFixed(1)}`);
        }
      });
    }
  }
});

test('ogromna ozdoba maleje na arenie ku miejscu, którego się trzyma, a postać zostaje taka sama', () => {
  const { maxReach } = FIGHT_CONFIG.details;
  const { fighterSize } = FIGHT_CONFIG.arena;
  // Mała postać na środku kartki, a na niej lanca od dłoni do rogu z pomponem na końcu, zwykłe włosy i kropka w drugim rogu.
  const small = [...TORSO, ...DRESSED_LIMBS].map(([role, points]) => [role, points.map((value, i) => 0.3 * value + [350, 500][i % 2])]);
  const [hand, corner] = [[449, 680], [20, 20]];
  const huge = [line(...hand, ...corner), oval(...corner, 15), line(500, 550, 500, 530), [990, 1390]].map((points) => ['detail', points]);
  const bare = fighterOf(drawingOf(...small));
  const fighter = fighterOf(drawingOf(...small, ...huge));
  assert.deepEqual(plain(fighter), bare);

  const ink = bare.chains.flatMap(({ strokes }) => strokes.flatMap(({ points }) => points));
  const details = fighter.chains.flatMap((chain) => chain.details).sort((a, b) => a.id - b.id);
  for (const axis of [0, 1]) {
    const along = (points) => points.filter((_, i) => i % 2 === axis);
    const [low, high] = [Math.min(...along(ink)), Math.max(...along(ink))];
    for (const { id, points } of details) {
      const beyond = Math.max(...along(points).map((value) => Math.max(low - value, value - high)));
      assert.ok(beyond < maxReach * fighterSize + 0.01, `ozdoba ${id} wystaje o ${beyond}`);
    }
  }
  const [lance, pompon, hair] = details.map(({ points }) => onSheet(fighter, points));
  near(lance[0], hand, 5, 'lanca trzyma się dłoni');
  const [end, middle] = [lance.at(-1), [0, 1].map((axis) => pompon.reduce((sum, point) => sum + point[axis], 0) / pompon.length)];
  const lengthOf = ([x0, y0], [x1, y1]) => Math.hypot(x1 - x0, y1 - y0);
  assert.ok(lengthOf(hand, end) < 0.4 * lengthOf(hand, corner), 'lanca nie zmalała');
  near(middle, end, 3, 'pompon na końcu lancy');
  near(hair.at(-1), [500, 530], 0.01, 'zwykłe włosy bez zmian');
});
