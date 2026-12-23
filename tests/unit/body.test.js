// Testy wspólnego ciała (E12-01, D-23, D-32): te same sprawdzenia dla zawodników z wielu łańcuchów i dla stworków
// Zabawy z samym kręgosłupem — stanie, upadek, lot, seria pchnięć, skala, wartości nieskończone. Progi w wielkościach
// postaci, z zapasem ponad pomiar E12-01.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBody } from '../../src/creature/body.js';
import { CREATURE_CONFIG } from '../../src/creature/creature-config.js';
import { parseDrawing } from '../../src/creature/creature-parser.js';
import { outlineSupports } from '../../src/creature/physics/supports.js';
import { parseFighter } from '../../src/fight/fighter-parser.js';
import { measureBody, seeded } from './body-measure.js';
import { FIGHTER_DRAWINGS, drawingOf, line, oval } from '../../src/fight/fighter-drawings.js';

const SETTINGS = CREATURE_CONFIG.body;
const STEP_S = CREATURE_CONFIG.physics.stepMs / 1000;
const seconds = (value) => Math.round(value / STEP_S);

// Zawodnik prosto z opisu K-5; sztywność części ustawia właściciel ciała (tu: kręgosłup sztywniej niż kończyny).
const fighters = Object.entries(FIGHTER_DRAWINGS)
  .map(([name, drawing]) => [name, parseFighter(drawing).fighter])
  .filter(([, fighter]) => fighter !== null)
  .map(([name, { size, chains }]) => [
    `zawodnik ${name}`,
    { size, floor: 0, chains: chains.map((chain) => ({ ...chain, stiffnessHz: chain.role === 'spine' ? 4 : 2.5 })) },
  ]);

// Stworki Zabawy: jeden łańcuch i podparcie z obrysu; stojące, leżące i okrągłe.
const PLAY_DRAWINGS = {
  stickman: FIGHTER_DRAWINGS.stickman,
  squat: FIGHTER_DRAWINGS.squat,
  longArms: FIGHTER_DRAWINGS.longArms,
  kleks: drawingOf(['head', oval(500, 500, 200, 180)]),
  wąż: drawingOf(['spine', line(200, 500, 800, 520)]),
  czworonóg: drawingOf(
    ['spine', oval(500, 450, 220, 80)],
    ['leg', line(330, 500, 320, 680)],
    ['leg', line(430, 520, 430, 680)],
    ['leg', line(580, 520, 580, 680)],
    ['leg', line(680, 500, 690, 680)],
    ['head', oval(760, 380, 60, 55)],
  ),
};
const creatures = Object.entries(PLAY_DRAWINGS).map(([name, drawing]) => {
  const { bounds, spine, spineMasses, strokes, axis } = parseDrawing(drawing);
  const supports = outlineSupports(strokes, SETTINGS.supports);
  return [`stworek ${name}`, { size: bounds.diag, floor: bounds.maxY, chains: [{ nodes: spine, masses: spineMasses, stiffnessHz: 2.5, supports, axis, strokes }] }];
});
const ALL = [...fighters, ...creatures];

/** Ciało na swoim podłożu, podniesione o `lift` wielkości postaci, z pomiarami (body-measure.js). */
function make(description, { lift = 0, changes = {} } = {}) {
  const { size, floor, chains } = description;
  const body = createBody({ size, chains }, changes);
  for (let i = 1; i < body.positions.length; i += 2) body.positions[i] -= lift * size;
  body.setGround({ y: floor });
  return {
    ...body,
    ...measureBody(description, body, floor),
    run(steps, watch = () => {}) {
      for (let step = 0; step < steps; step += 1) {
        assert.equal(body.step(), 0, 'zdrowe ciało nie wymaga napraw');
        watch(step);
      }
    },
  };
}

/** Powtarzalne pchnięcie: impuls wokół losowego węzła, słabnący z odległością. */
function pusher(body, seed = 7) {
  const random = seeded(seed);
  const { positions, velocities, masses, size } = body;
  return (speed) => {
    const hit = Math.floor(random() * masses.length);
    const angle = random() * 2 * Math.PI;
    const [x, y] = [positions[2 * hit], positions[2 * hit + 1]];
    masses.forEach((mass, i) => {
      const distance = Math.hypot(positions[2 * i] - x, positions[2 * i + 1] - y) / size;
      const kick = (speed * size * Math.exp((-distance * distance) / 0.045)) / mass;
      velocities[2 * i] += kick * Math.cos(angle);
      velocities[2 * i + 1] += kick * Math.sin(angle);
    });
  };
}

test('postawione ciało stoi: nogi niosą ciężar i nic się nie ugina', () => {
  for (const [name, description] of ALL) {
    const body = make(description);
    let worst = 0;
    body.run(seconds(0.5), () => (worst = Math.max(worst, body.deformation())));
    assert.ok(body.grounded(), `${name}: dotyka podłoża`);
    // Na początku ciało się układa: stopa narysowana niżej od drugiej albo uniesiony koniec węża.
    assert.ok(worst < 0.03, `${name}: ugięcie ${worst}`);
    assert.ok(body.deformation() < 0.005, `${name}: ugięcie po chwili ${body.deformation()}`);
  }
});

test('upadek z własnej wysokości: bez przenikania i rozrywania, a potem zupełny spokój', () => {
  for (const [name, description] of ALL) {
    const body = make(description, { lift: 1 });
    const worst = { depth: -Infinity, joint: 0, stretch: 0, deformation: 0 };
    body.run(seconds(4), () => {
      worst.depth = Math.max(worst.depth, body.depth());
      worst.joint = Math.max(worst.joint, body.jointGap());
      worst.stretch = Math.max(worst.stretch, body.stretch());
      worst.deformation = Math.max(worst.deformation, body.deformation());
    });
    assert.ok(worst.depth < 0.001, `${name}: pod podłożem ${worst.depth}`);
    assert.ok(worst.joint < 0.02, `${name}: staw rozchodzi się o ${worst.joint}`);
    assert.ok(worst.stretch < 0.15, `${name}: odcinek zmienia długość o ${worst.stretch}`);
    assert.ok(worst.deformation > 0.008, `${name}: lądowanie ugina ciało, a nie odbija się jak klocek (${worst.deformation})`);
    body.run(seconds(8));
    const [from] = body.center();
    let fastest = 0;
    body.run(seconds(8), () => (fastest = Math.max(fastest, body.fastest())));
    assert.ok(fastest < 0.005, `${name}: drgania w spoczynku ${fastest}`);
    assert.ok(Math.abs(body.center()[0] - from) < 0.005, `${name}: pełzanie ${body.center()[0] - from}`);
    assert.ok(body.deformation() < 0.01, `${name}: wraca do kształtu (${body.deformation()})`);
    assert.ok(Math.abs(body.angle()) < 0.1, `${name}: stoi prosto (${body.angle()})`);
  }
});

/** Obraca ciało wokół środka masy i kładzie je tuż nad podłożem. */
function lay(body, floor, degrees) {
  const { positions, size } = body;
  const angle = (degrees * Math.PI) / 180;
  const [x, y] = body.center().map((value) => value * size);
  for (let i = 0; i < positions.length; i += 2) {
    const [rx, ry] = [positions[i] - x, positions[i + 1] - y];
    positions[i] = x + Math.cos(angle) * rx - Math.sin(angle) * ry;
    positions[i + 1] = y + Math.sin(angle) * rx + Math.cos(angle) * ry;
  }
  const drop = body.depth() * size + 0.005 * size;
  for (let i = 1; i < positions.length; i += 2) positions[i] -= drop;
}

test('wstawanie (E12-03): z każdej pozycji ciało staje w kilka sekund, nie wyskakując w powietrze', () => {
  for (const [name, description] of ALL) {
    const height = -make(description).center()[1] + description.floor / description.size;
    for (const degrees of [60, 90, 135, 180, -135, -90, -60]) {
      const body = make(description);
      lay(body, description.floor, degrees);
      let highest = 0;
      body.run(seconds(name.startsWith('zawodnik') ? 2.5 : 4), () => (highest = Math.max(highest, description.floor / description.size - body.center()[1])));
      assert.ok(Math.abs(body.angle()) < 0.18, `${name} z ${degrees}°: przechył ${body.angle()}`);
      assert.ok(body.deformation() < 0.03, `${name} z ${degrees}°: kształt ${body.deformation()}`);
      // Leżący wąż, który się przewraca, staje po drodze na końcu: środek idzie w górę o pół długości.
      assert.ok(highest < height + 0.7, `${name} z ${degrees}°: środek masy na ${highest} przy ${height} w staniu`);
    }
  }
});

test('równowaga działa tylko na podłożu: w powietrzu obrócone ciało się nie prostuje', () => {
  const body = make(fighters[0][1], { lift: 5 });
  lay(body, 0, 90);
  for (let i = 1; i < body.positions.length; i += 2) body.positions[i] -= 3 * body.size;
  body.run(seconds(0.8));
  assert.equal(body.grounded(), false);
  assert.ok(Math.abs(body.angle() - Math.PI / 2) < 1e-6, `obrót ${body.angle()}`);
});

test('wiotkie ciało osuwa się na podłoże, a z powrotem napięte wstaje', () => {
  for (const [name, description] of fighters) {
    const body = make(description);
    const height = -body.center()[1];
    body.setTone(0);
    for (let i = 0; i < body.velocities.length; i += 2) body.velocities[i] = 0.5 * body.size; // popchnięte
    body.run(seconds(1.5));
    assert.ok(-body.center()[1] < 0.75 * height, `${name}: środek masy opadł z ${height} do ${-body.center()[1]}`);
    assert.ok(body.deformation() > 0.2, `${name}: układa się na podłożu jak szmaciana lalka (${body.deformation()})`);
    assert.ok(body.jointGap() < 0.02 && body.depth() < 0.002, `${name}: wiotkie, ale w całości`);
    body.setTone(1);
    body.run(seconds(3));
    assert.ok(Math.abs(body.angle()) < 0.18 && body.deformation() < 0.03, `${name}: stoi (${body.angle()}, ${body.deformation()})`);
  }
});

test('swobodne spadanie: lekkie i ciężkie części lecą razem, a tłumienie nie hamuje lotu', () => {
  for (const [name, description] of ALL) {
    const body = make(description, { lift: 3 });
    const [, from] = body.center();
    body.run(seconds(0.8));
    const fallen = body.center()[1] - from;
    const expected = (SETTINGS.gravity * 0.8 ** 2) / 2;
    assert.ok(Math.abs(fallen - expected) < 0.01 * expected, `${name}: droga ${fallen}, oczekiwana ${expected}`);
    assert.ok(body.deformation() < 1e-9, `${name}: lot odkształca ciało (${body.deformation()})`);
  }
});

test('w locie pęd i obrót zostają, choć pchnięta część szarpie całą postacią', () => {
  for (const [name, description] of ALL) {
    const body = make(description, { changes: { gravity: 0 } });
    body.setGround(null);
    const { positions, velocities, masses, size } = body;
    const last = masses.length - 1;
    velocities[2 * last] = 4 * size;
    velocities[2 * last + 1] = -size;
    const measure = () => {
      let [x, y, turn] = [0, 0, 0];
      masses.forEach((mass, i) => {
        x += mass * velocities[2 * i];
        y += mass * velocities[2 * i + 1];
        turn += mass * (positions[2 * i] * velocities[2 * i + 1] - positions[2 * i + 1] * velocities[2 * i]);
      });
      return [x / size, y / size, turn / size ** 2];
    };
    const before = measure();
    body.run(seconds(2));
    measure().forEach((value, k) => assert.ok(Math.abs(value - before[k]) < 1e-6, `${name}: ${['pęd x', 'pęd y', 'obrót'][k]} ${before[k]} → ${value}`));
  }
});

test('seria mocnych pchnięć: prędkości w limicie, ciało w całości, a po serii spokój', () => {
  for (const [name, description] of ALL) {
    const body = make(description);
    const push = pusher(body);
    const worst = { depth: -Infinity, joint: 0, stretch: 0, speed: 0 };
    for (let round = 0; round < 25; round += 1) {
      push(4);
      body.run(seconds(0.4), () => {
        worst.depth = Math.max(worst.depth, body.depth());
        worst.joint = Math.max(worst.joint, body.jointGap());
        worst.stretch = Math.max(worst.stretch, body.stretch());
        worst.speed = Math.max(worst.speed, body.fastest());
      });
    }
    assert.ok(worst.speed < SETTINGS.maxSpeed, `${name}: prędkość ${worst.speed}`);
    assert.ok(worst.depth < 0.005, `${name}: pod podłożem ${worst.depth}`);
    assert.ok(worst.joint < 0.02, `${name}: staw ${worst.joint}`);
    assert.ok(worst.stretch < 0.2, `${name}: odcinek ${worst.stretch}`);
    body.run(seconds(12));
    assert.ok(body.fastest() < 0.01, `${name}: po serii dalej się rusza (${body.fastest()})`);
  }
});

test('limit prędkości: absurdalnie mocne pchnięcie nie wyrzuca postaci z ekranu i jej nie rozrywa', () => {
  for (const [name, description] of ALL) {
    const body = make(description);
    const [from] = body.center();
    pusher(body)(1000);
    body.run(seconds(0.2), () => assert.ok(body.fastest() < 1.1 * SETTINGS.maxSpeed, `${name}: prędkość ${body.fastest()}`));
    assert.ok(Math.abs(body.center()[0] - from) < 1.1 * SETTINGS.maxSpeed * 0.2, `${name}: droga ${body.center()[0] - from}`);
    body.run(seconds(12));
    assert.ok(body.deformation() < 0.01 && body.jointGap() < 0.01, `${name}: wraca do kształtu (${body.deformation()})`);
  }
});

test('ruch nie zależy od skali: trzy razy większa postać robi to samo', () => {
  const [, small] = fighters[0];
  const scale = (values) => Float64Array.from(values, (value) => value * 3);
  const large = { size: small.size * 3, floor: 0, chains: small.chains.map((chain) => ({ ...chain, nodes: scale(chain.nodes), radii: scale(chain.radii) })) };
  const bodies = [make(small, { lift: 0.5 }), make(large, { lift: 0.5 })];
  for (const body of bodies) {
    const push = pusher(body);
    body.run(seconds(0.2));
    push(2);
    body.run(seconds(0.6));
  }
  bodies[0].positions.forEach((value, i) => assert.ok(Math.abs(bodies[1].positions[i] / 3 - value) < 1e-3, `współrzędna ${i}`));
});

test('wartość nieskończona wpisana do ciała: naprawiony jeden węzeł, a postać zostaje na ekranie', () => {
  const body = make(fighters[0][1]);
  body.run(10);
  body.positions[6] = NaN;
  body.velocities[9] = Infinity;
  assert.equal(body.step(), 2, 'dwa węzły naprawione i zgłoszone');
  assert.ok(body.positions.every(Number.isFinite) && body.velocities.every(Number.isFinite));
  body.run(seconds(2));
  assert.ok(body.deformation() < 0.05, `ciało wraca do kształtu: ${body.deformation()}`);
});

test('łańcuchy to widoki tych samych danych, podłoże można zabrać, a obrót liczy się od rysunku', () => {
  const body = make(fighters[0][1]);
  const arm = body.chains[2];
  arm.velocities[0] = 123;
  assert.ok([...body.velocities].includes(123), 'zapis w łańcuchu to zapis w ciele');
  assert.equal(body.chains.reduce((sum, { count }) => sum + count, 0), body.masses.length);
  arm.velocities[0] = 0;
  body.run(5);
  assert.ok(body.grounded());
  assert.ok(Math.abs(body.angle()) < 0.01);
  const [, from] = body.center();
  body.setGround(null);
  body.run(seconds(0.5));
  assert.equal(body.grounded(), false);
  assert.ok(body.center()[1] - from > 0.5, 'bez podłoża ciało spada');
});

test('postawienie w nowym miejscu: poza z rysunku, obrót wokół środka masy, bez prędkości (E12-04)', () => {
  for (const [name, description] of [fighters[1], creatures[0]]) {
    const body = make(description);
    const [x, y] = body.center();
    body.run(20);
    body.place(2 * body.size, -3 * body.size, 2);
    const [nowX, nowY] = body.center();
    assert.ok(Math.abs(nowX - x - 2) < 1e-9 && Math.abs(nowY - y + 3) < 1e-9, `${name}: środek masy ${nowX}, ${nowY}`);
    assert.ok(body.deformation() < 1e-9 && body.fastest() === 0, name);
    body.run(1);
    assert.ok(Math.abs(body.angle() - 2) < 1e-6, `${name}: obrót ${body.angle()}`);
  }
});

test('wiele nóg na jednym węźle miednicy: postać stoi bez drgań (E12-04)', () => {
  for (const count of [11, 13, 14]) {
    const legs = Array.from({ length: count }, (_, k) => ['leg', line(500, 760, 120 + k * 76, 1120)]);
    const { fighter } = parseFighter(drawingOf(['head', oval(500, 260, 85)], ['spine', line(500, 345, 500, 760)], ...legs));
    const body = make({ size: fighter.size, floor: 0, chains: fighter.chains.map((chain) => ({ ...chain, stiffnessHz: 3.5 })) });
    body.run(seconds(6));
    let fastest = 0;
    body.run(seconds(1), () => (fastest = Math.max(fastest, body.fastest())));
    assert.ok(fastest < 0.005, `${count} nóg: ${fastest} wielkości/s`);
  }
});

/** Najdalszy brzeg stworka poza pokojem, w wielkościach postaci (punkty obrysu z promieniem). */
function outside({ chains: [{ supports, masses }], size }, body, room) {
  const { positions: p } = body;
  let worst = -Infinity;
  for (const { s, d, radius } of supports) {
    const i = Math.min(masses.length - 2, Math.floor(s * (masses.length - 1)));
    const f = s * (masses.length - 1) - i;
    const [dx, dy] = [p[2 * i + 2] - p[2 * i], p[2 * i + 3] - p[2 * i + 1]];
    const length = Math.hypot(dx, dy);
    const [x, y] = [p[2 * i] + f * dx - (d * dy) / length, p[2 * i + 1] + f * dy + (d * dx) / length];
    worst = Math.max(worst, x + radius - room[2], room[0] - x + radius, y + radius - room[3], room[1] - y + radius);
  }
  return worst / size;
}

test('pokój (E12-05): mocno szturchany stworek nie wychodzi za podłogę, ściany ani sufit, a potem staje prosto', () => {
  for (const [name, description] of creatures) {
    const body = make(description);
    const { size, floor } = description;
    const [x] = body.center().map((value) => value * size);
    const room = [x - 0.8 * size, floor - 1.25 * size, x + 0.8 * size, floor]; // na tyle ciasny, że stworek obija się o wszystko
    body.setRoom(...room);
    const random = seeded(5);
    let worst = -Infinity;
    let hits = 0;
    for (let round = 0; round < 60; round += 1) {
      const node = Math.floor(random() * body.masses.length);
      const angle = random() * 2 * Math.PI;
      const [px, py] = [body.positions[2 * node] - 10 * Math.cos(angle), body.positions[2 * node + 1] - 10 * Math.sin(angle)];
      if (body.poke(px, py, { reach: 40, strength: 1 + random() }) >= 0) hits += 1;
      body.run(seconds(0.4), () => (worst = Math.max(worst, outside(description, body, room))));
    }
    assert.ok(hits > 40, `${name}: szturchnięcia naprawdę trafiały (${hits})`);
    assert.ok(worst < 0.01, `${name}: wystaje o ${worst}`);
    body.run(seconds(6));
    assert.ok(body.grounded() && Math.abs(body.angle()) < 0.18, `${name}: przechył ${body.angle()}`);
    assert.ok(body.fastest() < 0.01, `${name}: drga w pokoju (${body.fastest()})`);
  }
});

test('oparty o ścianę prostuje się, a pokój wolno zmieniać w każdej klatce bez odrywania stopy', () => {
  for (const [name, description] of creatures) {
    const body = make(description);
    const { size, floor } = description;
    const wall = Math.min(...description.chains[0].nodes.filter((_, i) => i % 2 === 0)) - 0.1 * size;
    const enter = (shrink) => body.setRoom(wall, floor - 3 * size, wall + 4 * size - shrink, floor);
    enter(0);
    body.place(0, -0.1 * size, 0.6);
    for (let i = 0; i < body.velocities.length; i += 2) body.velocities[i] = -size;
    body.run(seconds(4), () => enter(0));
    assert.ok(Math.abs(body.angle()) < 0.1, `${name}: przechył ${body.angle()}`);
    for (let step = 0; step < 50; step += 1) {
      enter(step);
      body.run(1);
      assert.ok(body.grounded(), `${name}: stoi w kroku ${step}`);
    }
  }
});

test('pokój mniejszy od stworka: wartości skończone i prędkości w limicie, bez wybuchu', () => {
  for (const [name, description] of creatures) {
    const body = make(description);
    const { size, floor } = description;
    const [x] = body.center().map((value) => value * size);
    body.setRoom(x - 0.2 * size, floor - 0.3 * size, x + 0.2 * size, floor);
    body.run(seconds(4));
    assert.ok(body.positions.every(Number.isFinite) && body.fastest() < 1.1 * SETTINGS.maxSpeed, `${name}: ${body.fastest()}`);
    const [nowX, nowY] = body.center();
    assert.ok(Math.abs(nowX - x / size) < 1 && Math.abs(nowY - floor / size) < 1.5, `${name}: został przy pokoju`);
  }
});

test('wybicie (E12-06): całe ciało dostaje dokładnie zadaną prędkość i przestaje się obracać, a odkształcenie zostaje', () => {
  const [, { size, chains }] = creatures[0];
  const body = createBody({ size, chains }, { gravity: 0 });
  // Wcześniejszy ruch, obrót i drganie jednego węzła.
  for (let i = 0; i < body.masses.length; i += 1) {
    body.velocities[2 * i] = 40 - 0.5 * (body.positions[2 * i + 1] - body.centerY());
    body.velocities[2 * i + 1] = 15 + 0.5 * (body.positions[2 * i] - body.centerX());
  }
  body.velocities[0] += 30;
  body.launch(120, -300);
  let [mass, vx, vy] = [0, 0, 0];
  body.masses.forEach((m, i) => {
    mass += m;
    vx += m * body.velocities[2 * i];
    vy += m * body.velocities[2 * i + 1];
  });
  assert.ok(Math.abs(vx / mass - 120) < 1e-9 && Math.abs(vy / mass + 300) < 1e-9, `prędkość ${vx / mass}, ${vy / mass}`);
  let turning = 0;
  body.masses.forEach((m, i) => {
    turning += m * ((body.positions[2 * i] - body.centerX()) * body.velocities[2 * i + 1] - (body.positions[2 * i + 1] - body.centerY()) * body.velocities[2 * i]);
  });
  assert.ok(Math.abs(turning) < 1e-6 * mass * size * 300, `moment pędu ${turning}`);
  assert.ok(Math.abs(body.velocities[0] - body.velocities[2]) > 5, 'drganie głowy zostało');
});

test('fazy kroku (K-3 wersja 10): prepare, begin, settle i finish dają co do bitu to samo co step', () => {
  for (const [name, description] of ALL) {
    const whole = make(description, { lift: 0.4 });
    const phased = make(description, { lift: 0.4 });
    assert.ok(Number.isInteger(phased.substeps) && phased.substeps >= 1 && Number.isInteger(phased.passes) && phased.passes >= 1, name);
    const push = [pusher(whole, 5), pusher(phased, 5)];
    for (let step = 0; step < seconds(4); step += 1) {
      if (step % 90 === 30) push.forEach((kick) => kick(2));
      if (step === seconds(2)) [whole, phased].forEach((body) => body.setTone(0.2));
      if (step === seconds(3)) [whole, phased].forEach((body) => body.positions[0] = NaN);
      const repaired = phased.prepare();
      for (let part = 0; part < phased.substeps; part += 1) {
        phased.begin();
        for (let pass = 0; pass < phased.passes; pass += 1) phased.settle();
        phased.finish();
      }
      assert.equal(repaired, whole.step(), `${name}: naprawy w kroku ${step}`);
      assert.deepEqual(phased.positions, whole.positions, `${name}: położenia w kroku ${step}`);
      assert.deepEqual(phased.velocities, whole.velocities, `${name}: prędkości w kroku ${step}`);
    }
  }
});

test('poprawka z zewnątrz między przebiegami: prędkość wynika z drogi, a przesunięcie razem z previous jej nie daje', () => {
  for (const [name, description] of ALL) {
    const speedAfter = (correct) => {
      const body = make(description, { changes: { gravity: 0, damping: 0 } });
      body.setGround(null);
      body.prepare();
      body.begin();
      correct(body);
      for (let pass = 0; pass < body.passes; pass += 1) body.settle();
      body.finish();
      let [x, mass] = [0, 0];
      body.masses.forEach((value, i) => {
        x += value * body.velocities[2 * i];
        mass += value;
      });
      return x / mass / body.size;
    };
    const dtS = STEP_S / SETTINGS.substeps;
    const shift = 0.01;
    // Całe ciało przesunięte w prawo o 1% wielkości: prędkość to ta droga w czasie podkroku…
    const moved = speedAfter((body) => {
      for (let i = 0; i < body.positions.length; i += 2) body.positions[i] += shift * body.size;
    });
    assert.ok(Math.abs(moved - shift / dtS) < 1e-6 * (shift / dtS), `${name}: prędkość z drogi ${moved}`);
    // …a to samo przesunięcie wpisane także do previous zostawia ciało w spoczynku.
    const carried = speedAfter((body) => {
      for (let i = 0; i < body.positions.length; i += 2) {
        body.positions[i] += shift * body.size;
        body.previous[i] += shift * body.size;
      }
    });
    assert.ok(Math.abs(carried) < 1e-9, `${name}: przesunięcie bez prędkości dało ${carried}`);
  }
});

test('disturb: w locie ciało zachowuje obrót, chyba że właściciel zgłosi poprawkę z zewnątrz', () => {
  for (const [name, description] of fighters) {
    // Ciało wiruje w locie; między przebiegami coś z zewnątrz popycha jeden węzeł w bok.
    const spinAfter = (disturbed) => {
      const body = make(description, { changes: { gravity: 0 } });
      body.setGround(null);
      const { positions, velocities, masses, size } = body;
      const [centerX, centerY] = [body.centerX(), body.centerY()];
      for (let i = 0; i < masses.length; i += 1) {
        velocities[2 * i] = -2 * (positions[2 * i + 1] - centerY);
        velocities[2 * i + 1] = 2 * (positions[2 * i] - centerX);
      }
      const turning = () => {
        let [turn, x, y, vx, vy, mass] = [0, 0, 0, 0, 0, 0];
        masses.forEach((value, i) => {
          mass += value;
          x += value * positions[2 * i];
          y += value * positions[2 * i + 1];
          vx += value * velocities[2 * i];
          vy += value * velocities[2 * i + 1];
          turn += value * (positions[2 * i] * velocities[2 * i + 1] - positions[2 * i + 1] * velocities[2 * i]);
        });
        return (turn - (x * vy - y * vx) / mass) / size ** 2;
      };
      const before = turning();
      body.prepare();
      body.begin();
      // Węzeł najdalszy od środka dostaje poprawkę w poprzek ramienia: to zmienia obrót ciała.
      let far = 0;
      for (let i = 1; i < masses.length; i += 1) {
        if (Math.hypot(positions[2 * i] - centerX, positions[2 * i + 1] - centerY) > Math.hypot(positions[2 * far] - centerX, positions[2 * far + 1] - centerY)) far = i;
      }
      positions[2 * far] -= 0.02 * size * Math.sign(positions[2 * far + 1] - centerY || 1);
      if (disturbed) body.disturb();
      for (let pass = 0; pass < body.passes; pass += 1) body.settle();
      body.finish();
      return [before, turning()];
    };
    const [before, kept] = spinAfter(false);
    assert.ok(Math.abs(kept - before) < 1e-6 * Math.abs(before), `${name}: bez zgłoszenia obrót zostaje ${before} → ${kept}`);
    const [, changed] = spinAfter(true);
    assert.ok(Math.abs(changed - before) > 1e-3 * Math.abs(before), `${name}: po zgłoszeniu obrót wynika z poprawki ${before} → ${changed}`);
  }
});
