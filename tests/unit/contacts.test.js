// Testy zderzeń zawodników (E14-02): części dwóch ciał w siebie nie wchodzą, także przy największej prędkości, pęd
// zostaje, a ruchu nie przybywa. Ciała są tu bez podłoża i grawitacji, żeby na wynik wpływało samo zderzenie.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FIGHT_CONFIG } from '../../src/fight/fight-config.js';
import { createContacts } from '../../src/fight/contacts.js';
import { createFighterBody } from '../../src/fight/fighter-body.js';
import { parseFighter } from '../../src/fight/fighter-parser.js';
import { measureBody } from './body-measure.js';
import { FIGHTER_DRAWINGS } from '../../src/fight/fighter-drawings.js';
import { measureOverlap } from './overlap-measure.js';

const { motion, arena } = FIGHT_CONFIG;
// Postać ma tu zawsze 400 jednostek, niezależnie od wielkości w grze: pręty i odległości w testach są z nią dobrane.
const SIZE = 400;
const WEIGHTLESS = { ...FIGHT_CONFIG, arena: { ...arena, fighterSize: SIZE }, motion: { ...motion, body: { ...motion.body, gravity: 0 } } };
const DASH = FIGHT_CONFIG.controls.dash.maxSpeed * SIZE;
const { stickman, squat, dragon } = Object.fromEntries(
  ['stickman', 'squat', 'dragon'].map((name) => [name, parseFighter(FIGHTER_DRAWINGS[name], WEIGHTLESS).fighter]),
);

/** Zawodnik z samego kręgosłupa: prosty pręt od (x0, y0) do (x1, y1). */
function rod(x0, y0, x1, y1, { radius = 2, mass = 1, nodes = 5 } = {}) {
  const points = Array.from({ length: nodes }, (_, i) => [x0 + ((x1 - x0) * i) / (nodes - 1), y0 + ((y1 - y0) * i) / (nodes - 1)]).flat();
  const chain = { role: 'spine', parent: null, joint: null, strikes: false, nodes: points, radii: Array(nodes).fill(radius), masses: Array(nodes).fill(mass) };
  return { size: SIZE, mass: nodes * mass, chains: [chain] };
}

/** Dwa ciała i ich zderzenia, krokowane tak jak w świecie walki. */
function meet(first, second) {
  const [a, b] = [first, second].map((fighter) => createFighterBody(fighter, WEIGHTLESS));
  const contacts = createContacts({ fighter: first, body: a }, { fighter: second, body: b }, {
    ...FIGHT_CONFIG.contacts,
    size: SIZE,
    dt: a.stepMs / 1000 / a.substeps,
  });
  const overlap = measureOverlap(first, second, a, b);
  return {
    a,
    b,
    contacts,
    overlap,
    /** Kroki; zwraca, ile razy węzeł skończył podkrok w strefie, bo same poprawki go nie zatrzymały. */
    run(steps, watch = () => {}) {
      let held = 0;
      for (let step = 0; step < steps; step += 1) {
        a.prepare();
        b.prepare();
        for (let part = 0; part < a.substeps; part += 1) {
          a.begin();
          b.begin();
          contacts.begin();
          for (let pass = 0; pass < a.passes; pass += 1) {
            a.settle();
            b.settle();
            contacts.settle();
          }
          contacts.finish();
          a.finish();
          b.finish();
          held += contacts.held();
        }
        watch(step);
      }
      return held;
    },
  };
}

const speedOf = ({ masses, velocities }) => masses.reduce((sum, mass, i) => sum + mass * velocities[2 * i], 0) / masses.reduce((x, y) => x + y, 0);

test('cienkie pręty przy największej prędkości nie przeskakują przez siebie: w poprzek, ukosem i końcem', () => {
  const limit = 10 * SIZE; // limit silnika; w podkroku pręty zbliżają się o 32 jednostki, a razem mają 4 grubości
  const upright = rod(0, -100, 0, 100);
  for (const [name, other] of Object.entries({ równolegle: rod(0, -100, 0, 100), ukosem: rod(-60, -80, 60, 80), czubkiem: rod(-100, 0, 100, 0), 'przy końcu': rod(-20, 80, 20, 260) })) {
    const { a, b, overlap, run, contacts } = meet(upright, other);
    a.place(-250, 0);
    b.place(250, 0);
    a.launch(limit, 0);
    b.launch(-limit, 0);
    const before = overlap.momentum();
    const kinetic = overlap.kinetic();
    let most = 0;
    run(60, () => {
      assert.equal(overlap.crossings(), 0, name);
      assert.equal(contacts.tangled(), false, name);
      // Równoległe nie mają jak się wyminąć; ukośny wolno się obrócić i zsunąć po końcu drugiego.
      if (name === 'równolegle') assert.ok(a.centerX() < b.centerX(), 'minęły się');
      most = Math.max(most, overlap.kinetic());
    });
    const after = overlap.momentum();
    // Pęd zmienia tu tylko bezpiecznik silnika, który przycina prędkość węzła wyrzuconego ponad limit.
    assert.ok(Math.hypot(after[0] - before[0], after[1] - before[1]) < 0.01 * a.masses.length * limit, `${name}: pęd ${after}`);
    assert.ok(most <= 1.0001 * kinetic, `${name}: energia ruchu ${most / kinetic}`);
  }
});

test('zderzenie dzieli ruch według mas: ciężki popycha lekkiego i prawie nie zwalnia, równi stają', () => {
  const upright = (mass) => rod(0, -100, 0, 100, { radius: 10, mass });
  for (const [massA, massB] of [[1, 1], [4, 1], [1, 4]]) {
    const { a, b, run } = meet(upright(massA), upright(massB));
    a.place(-60, 0);
    b.place(60, 0);
    a.launch(DASH, 0);
    b.launch(0, 0);
    run(60);
    const shared = (massA * DASH) / (massA + massB); // zderzenie nie odbija: jadą razem
    for (const body of [a, b]) assert.ok(Math.abs(speedOf(body) - shared) < 0.05 * DASH, `${massA}:${massB} — ${speedOf(body) / DASH} zamiast ${shared / DASH}`);
  }
});

test('całe postacie przy prędkości szarży: nic się nie krzyżuje ani nie wchodzi w siebie, stawy i odcinki całe', () => {
  let held = 0;
  for (const [first, second] of [[stickman, squat], [dragon, stickman], [squat, dragon], [dragon, dragon]]) {
    for (const turn of [0, 1.3, 2.9]) {
      const { a, b, overlap, run } = meet(first, second);
      const measures = [measureBody(first, a), measureBody(second, b)];
      a.place(-420, 0, turn);
      b.place(420, 60, -turn);
      a.launch(DASH, 0);
      b.launch(-DASH, 0);
      const [px, py] = overlap.momentum();
      let depth = 0;
      held += run(90, () => {
        assert.equal(overlap.crossings(), 0);
        depth = Math.max(depth, overlap.depth());
        for (const measure of measures) assert.ok(measure.stretch() < 0.25 && measure.jointGap() < 0.04);
      });
      assert.ok(depth < 0.015, `nałożenie ${depth}`);
      const [qx, qy] = overlap.momentum();
      assert.ok(Math.hypot(qx - px, qy - py) < 1e-3 * (first.mass + second.mass) * DASH);
    }
  }
  // Strefy to ostateczność: zatrzymują sztywno. Przy zwykłych prędkościach mają wystarczać same poprawki.
  assert.ok(held < 20, `węzłów w strefach: ${held}`);
});

test('poprawka, która przerzuciła ciało daleko za drugie, też zostaje cofnięta', () => {
  // Styki zbiera się raz, na początku podkroku; dalekie przesunięcie (podłoże, staw) daje ciału nowych sąsiadów.
  const upright = rod(0, -100, 0, 100);
  const { a, b, contacts, overlap } = meet(upright, upright);
  a.place(0, 0);
  b.place(60, 0);
  a.begin();
  b.begin();
  contacts.begin();
  for (let i = 0; i < 6; i += 2) a.positions[i] += 90; // górna część pręta wylądowała za drugim
  contacts.finish();
  assert.equal(overlap.crossings(), 0);
  a.positions.forEach((x, i) => assert.ok(i % 2 === 1 || x < b.positions[i], `węzeł ${i / 2} został za drugim ciałem`));
});

test('kolejność ciał nie daje przewagi: zamienione miejscami w obliczeniach zderzają się tak samo', () => {
  const results = [false, true].map((swapped) => {
    const { a, b, run } = swapped ? meet(squat, stickman) : meet(stickman, squat);
    const [thin, wide] = swapped ? [b, a] : [a, b];
    thin.place(-400, 0, 0.4);
    wide.place(400, 30);
    thin.launch(DASH, 0);
    wide.launch(-DASH, 0);
    run(45);
    return [...thin.positions, ...wide.positions];
  });
  // Różnica tylko z zaokrągleń: składniki tych samych sum dodają się w innej kolejności.
  results[0].forEach((value, i) => assert.ok(Math.abs(value - results[1][i]) < 1e-3, `${i}: ${value} i ${results[1][i]}`));
});

test('odbicie lustrzane daje lustrzany wynik: żadna strona areny nie ma przewagi', () => {
  // Sam szkielet: kreski i oczy nie biorą udziału w zderzeniu.
  const bones = (fighter, sign) => ({
    ...fighter,
    chains: fighter.chains.map(({ strokes, axis, eyes, ...chain }) => ({ ...chain, nodes: chain.nodes.map((value, i) => (i % 2 === 0 ? sign * value : value)) })),
  });
  const results = [1, -1].map((sign) => {
    const { a, b, run } = meet(bones(stickman, sign), bones(dragon, sign));
    a.place(sign * -400, 0, sign * 0.4);
    b.place(sign * 400, 30, sign * -0.2);
    a.launch(sign * DASH, 0);
    b.launch(sign * -DASH, 0);
    run(45);
    assert.ok(sign * speedOf(a) < 0.7 * DASH, 'ciała się zderzyły');
    return [...a.positions, ...b.positions].map((value, i) => (i % 2 === 0 ? sign * value : value));
  });
  results[0].forEach((value, i) => assert.ok(Math.abs(value - results[1][i]) < 1e-3, `${i}: ${value} i ${results[1][i]}`));
});

test('zastane nałożenie znika powoli i bez wystrzału', () => {
  const upright = rod(0, -100, 0, 100, { radius: 20 });
  const { a, b, overlap, run } = meet(upright, upright);
  a.place(0, 0);
  b.place(10, 0); // pręty o grubości 40 stoją co 10
  const start = overlap.depth();
  let last = start;
  let fastest = 0;
  const perStep = (FIGHT_CONFIG.contacts.releaseSpeed * a.stepMs) / 1000;
  run(60, () => {
    const depth = overlap.depth();
    assert.ok(last - depth < 1.05 * perStep, `w kroku znika ${last - depth}`);
    last = depth;
    fastest = Math.max(fastest, ...a.velocities.map(Math.abs), ...b.velocities.map(Math.abs));
  });
  assert.ok(start > 0.07 && last < 1e-3, `nałożenie ${start} → ${last}`);
  assert.ok(fastest < 0.01 * SIZE, `prędkość ${fastest}`);
});

test('ciała postawione na krzyż rozsuwają się całe, bez prędkości i odkształceń, a potem znów się zderzają', () => {
  const [upright, level] = [rod(0, -100, 0, 100), rod(-60, 0, 60, 0, { mass: 3 })];
  const { a, b, contacts, overlap, run } = meet(upright, level);
  a.place(20, 0);
  b.place(0, 10); // krzyż w połowie odcinków, a nie w węźle
  assert.equal(overlap.crossings(), 1);
  const shared = () => a.centerX() * upright.mass + b.centerX() * level.mass;
  const before = shared();
  let steps = 0;
  run(60, () => {
    const fastest = Math.max(...a.velocities.map(Math.abs), ...b.velocities.map(Math.abs));
    if (contacts.tangled()) {
      steps += 1;
      assert.ok(fastest < 1e-3, `rozsuwanie nadało prędkość ${fastest}`);
    }
    // Rozplątane jeszcze się stykają: lekko ugięte pręty się prostują i odpychają, ale nie wystrzeliwują.
    assert.ok(fastest < 0.2 * SIZE, `prędkość ${fastest}`);
  });
  assert.equal(overlap.crossings(), 0);
  assert.equal(contacts.tangled(), false);
  assert.ok(steps > 5 && steps < 30, `rozplątane po ${steps} krokach`);
  assert.ok(a.centerX() > b.centerX(), 'rozchodzą się w tę stronę, w którą już są przesunięte');
  assert.ok(Math.abs(shared() - before) < 1e-6 * SIZE, 'wspólny środek masy zostaje');
  a.launch(-DASH, 0);
  run(40, () => assert.equal(overlap.crossings(), 0, 'rozplątane znów się zderzają'));
  assert.ok(a.centerX() > b.centerX());
});

test('kto wbił się w rozchylony staw, zostaje wypuszczony, a staw się schodzi', () => {
  const thin = rod(-100, 0, 100, 0);
  const { a, b, overlap, run, contacts } = meet(stickman, thin);
  a.place(0, 0);
  // Ręka odciągnięta od barku o 30 jednostek, a pręt leży w szparze: między pierwszym węzłem ręki a kręgosłupem.
  const arm = stickman.chains.findIndex((chain) => chain.role === 'arm' && chain.nodes.at(-2) > chain.nodes[0]);
  const { positions } = a.chains[arm];
  const [x, y] = [positions[0], positions[1]];
  for (let i = 0; i < positions.length; i += 2) positions[i] += 30;
  a.previous.set(a.positions);
  b.positions.forEach((_, i) => (b.positions[i] = i % 2 === 0 ? x + 15 : y - 60 + 15 * i));
  b.previous.set(b.positions);
  const measure = measureBody(stickman, a);
  assert.ok(measure.jointGap() > 0.05);
  let tangled = false;
  run(150, () => (tangled ||= contacts.tangled()));
  assert.ok(tangled, 'klin został zauważony');
  assert.ok(measure.jointGap() < 0.005, `staw ${measure.jointGap()}`);
  assert.equal(overlap.crossings(), 0);
});

test('dotknięcia: które części, gdzie i z jaką prędkością sprzed zderzenia; oddane raz', () => {
  for (const sign of [1, -1]) {
    const { a, b, contacts, run } = meet(rod(0, -100, 0, 100, { radius: 10 }), rod(0, -100, 0, 100, { radius: 10 }));
    a.place(-sign * 60, 0);
    b.place(sign * 60, 0);
    a.launch(sign * DASH, 0);
    const seen = [];
    let lastX = NaN;
    run(20, () => {
      contacts.collect((chainA, chainB, speed, x, y) => seen.push({ chainA, chainB, speed, x, y }));
      if (seen.length === 1 && Number.isNaN(lastX)) lastX = b.centerX();
    });
    assert.ok(seen.length > 0);
    const [first] = seen;
    assert.deepEqual([first.chainA, first.chainB], [0, 0]);
    assert.ok(Math.abs(first.speed - DASH) < 0.01 * DASH, `prędkość ${first.speed}`);
    assert.ok(Math.abs(first.x - (lastX - sign * 10)) < 8 && Math.abs(first.y) <= 110, `miejsce ${first.x} przy pręcie ${lastX}`);
    assert.ok(seen.slice(1).every(({ speed }) => speed < 0.2 * DASH), 'po zderzeniu tylko się o siebie opierają');
    contacts.collect(() => assert.fail('dotknięcia oddaje się raz'));
  }
  // Czubek drugiego trafia między węzły pierwszego: styk mierzy się od strony drugiego, z tą samą prędkością.
  const { a, b, contacts, run } = meet(rod(0, -100, 0, 100), rod(-60, 0, 60, 0));
  a.place(0, 25);
  b.place(100, 0);
  b.launch(-DASH, 0);
  let first = null;
  run(20, () => contacts.collect((chainA, chainB, speed) => (first ??= speed)));
  assert.ok(Math.abs(first - DASH) < 0.01 * DASH, `prędkość ${first}`);
  // Nowe ustawienie zapomina dotknięcia, których nikt nie odebrał, i splot.
  b.launch(-DASH, 0);
  a.place(100, 0);
  run(1);
  contacts.reset();
  contacts.collect(() => assert.fail('dotknięcie sprzed resetu'));
  assert.equal(contacts.tangled(), false);
});

test('dotknięcia całych postaci: jedno na parę części, z numerami łańcuchów w kolejności ciał', () => {
  const { a, b, contacts, run } = meet(dragon, squat);
  a.place(-420, 0);
  b.place(420, 0);
  a.launch(DASH, 0);
  b.launch(-DASH, 0);
  let most = 0;
  run(60, () => {
    const pairs = new Set();
    contacts.collect((chainA, chainB, speed) => {
      assert.ok(chainA >= 0 && chainA < dragon.chains.length && chainB >= 0 && chainB < squat.chains.length);
      assert.ok(!pairs.has(`${chainA}-${chainB}`), 'para zgłoszona dwa razy');
      pairs.add(`${chainA}-${chainB}`);
      most = Math.max(most, speed);
    });
  });
  assert.ok(most > 1.8 * DASH && most < 2.6 * DASH, `najszybsze zbliżanie ${most / DASH} prędkości szarży: dwie szarże naprzeciw siebie`);
});

test('wartość nieskończona w jednym ciele nie przechodzi na drugie', () => {
  const { a, b, run } = meet(stickman, squat);
  a.place(-150, 0);
  b.place(150, 0);
  a.launch(DASH, 0);
  run(5);
  a.positions[6] = NaN;
  a.velocities[9] = Infinity;
  run(20);
  for (const body of [a, b]) assert.ok([...body.positions, ...body.velocities].every(Number.isFinite));
});

test('miejsce na zwrot (E16-06): odbite ciało nie może skrzyżować się z drugim', () => {
  // Pręt z długim ramieniem po lewej; drugi pręt stoi po prawej — tam, gdzie trafiłoby odbite ramię, albo dalej.
  const spine = rod(0, -100, 0, 100);
  const armed = { ...spine, chains: [spine.chains[0], { ...rod(0, 0, -150, 0).chains[0], role: 'arm', parent: 0, joint: { s: 0.5, d: 0 } }] };
  for (const [distance, expected] of [[80, false], [260, true], [-300, true]]) {
    const { a, b, contacts } = meet(armed, spine);
    b.place(a.centerX() + distance, 10);
    assert.equal(contacts.canTurn(0), expected, `odstęp ${distance}`);
    assert.equal(contacts.canTurn(1), true, 'prosty pręt odbija się w miejscu');
  }
});

test('skrzydło (E16-05) się nie zderza: drugie ciało przechodzi przez nie bez śladu', () => {
  const spine = rod(0, -100, 0, 100);
  const winged = (role) => ({ ...spine, chains: [spine.chains[0], { ...rod(0, 0, 200, 0).chains[0], role, parent: 0, joint: { s: 0.5, d: 0 } }] });
  const speeds = ['wing', 'arm'].map((role) => {
    const { a, b, contacts, run } = meet(winged(role), rod(0, -40, 0, 40));
    // Od góry w połowę długości tej części.
    b.place(a.centerX() + 120, -200);
    b.launch(0, 3 * SIZE);
    run(30);
    let touches = 0;
    contacts.collect(() => (touches += 1));
    assert.equal(touches > 0, role === 'arm', role);
    return b.masses.reduce((sum, mass, i) => sum + mass * b.velocities[2 * i + 1], 0) / b.masses.reduce((x, y) => x + y, 0);
  });
  assert.ok(Math.abs(speeds[0] - 3 * SIZE) < 1 && speeds[1] < 2.5 * SIZE, `prędkości ${speeds}`);
});
