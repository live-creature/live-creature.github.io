// Testy zawodnika przez sieć (E17-01): po drodze przez JSON gość ma tego samego zawodnika co host — także w ruchu —
// a zły zapis to null, nigdy wyjątek.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { APP_CONFIG } from '../../src/config/app-config.js';
import { FIGHT_CONFIG } from '../../src/fight/fight-config.js';
import { createFightWorld } from '../../src/fight/fight-world.js';
import { FIGHTER_DRAWINGS, drawingOf, line, oval } from '../../src/fight/fighter-drawings.js';
import { parseFighter } from '../../src/fight/fighter-parser.js';
import { createFighterSkin } from '../../src/fight/fighter-skin.js';
import { packFighter, unpackFighter } from '../../src/fight/fighter-wire.js';
import { ROSTER_NAMES } from '../../src/fight/roster-names.js';
import { rosterFighter } from '../../src/fight/roster.js';

const { detachedArm, ...COMPLETE } = FIGHTER_DRAWINGS;
const READY_EYES = drawingOf(
  ['spine', line(500, 345, 500, 760)],
  ['head', oval(500, 260, 85)],
  ['arm', line(330, 600, 500, 430, 670, 600)],
  ['leg', line(500, 760, 400, 1120)],
  ['eye-spot', [470, 250]],
  ['eye-spot', oval(540, 250, 40)],
);
// Ozdoby (E20-06): włos, rondo kapelusza za końcem głowy, miecz i ogon.
const DRESSED = drawingOf(
  ...READY_EYES.strokes.map(({ role, points }) => [role, points]),
  ['detail', line(500, 178, 500, 90)],
  ['detail', oval(500, 180, 130, 25)],
  ['detail', line(330, 600, 200, 420)],
  ['detail', line(500, 755, 640, 860, 700, 760)],
);
const fighters = Object.entries({ ...COMPLETE, readyEyes: READY_EYES, dressed: DRESSED }).map(([name, drawing]) => [
  name,
  parseFighter(drawing).fighter,
]);
const overNetwork = (fighter) => JSON.parse(JSON.stringify(packFighter(fighter)));

/** Największa odchyłka kresek i oczu dwóch skór w bieżącej pozie. */
function apart(a, b) {
  let most = 0;
  a.strokes.forEach(({ points }, i) => points.forEach((value, k) => (most = Math.max(most, Math.abs(value - b.strokes[i].points[k])))));
  a.eyes.forEach((eye, i) => (most = Math.max(most, Math.hypot(eye.x - b.eyes[i].x, eye.y - b.eyes[i].y))));
  return most;
}

test('narysowany zawodnik wraca z tym samym szkieletem, tuszem i oczami, w kształcie K-5', () => {
  for (const [name, fighter] of fighters) {
    const copy = unpackFighter(overNetwork(fighter));
    assert.deepEqual(Object.keys(copy).sort(), Object.keys(fighter).sort(), name);
    assert.equal(copy.size, fighter.size, name);
    assert.equal(copy.facing, fighter.facing, name);
    assert.ok(Math.abs(copy.mass - fighter.mass) < 0.05, `${name}: masa ${copy.mass}`);
    // Cech nie ma w zapisie: gość liczy je z tych samych proporcji (E18-01).
    assert.deepEqual(Object.keys(copy.traits), Object.keys(fighter.traits));
    for (const [trait, value] of Object.entries(fighter.traits)) assert.ok(Math.abs(copy.traits[trait] - value) < 0.001, `${name}: ${trait} ${copy.traits[trait]} zamiast ${value}`);
    assert.equal(copy.chains.length, fighter.chains.length, name);
    copy.chains.forEach((chain, index) => {
      const source = fighter.chains[index];
      assert.deepEqual(Object.keys(chain).sort(), Object.keys(source).sort(), `${name}, część ${index}`);
      for (const key of ['role', 'parent', 'strikes']) assert.equal(chain[key], source[key], `${name}, część ${index}: ${key}`);
      for (const key of ['nodes', 'radii', 'masses']) {
        assert.equal(chain[key].length, source[key].length);
        chain[key].forEach((value, i) => assert.ok(Math.abs(value - source[key][i]) <= 0.0051, `${name}, część ${index}: ${key}`));
      }
      for (const key of ['strokes', 'details']) {
        assert.equal(chain[key].length, source[key].length, `${name}, część ${index}: ${key}`);
        chain[key].forEach(({ points, lineWidth }, i) => {
          assert.ok(Math.abs(lineWidth - source[key][i].lineWidth) <= 0.0051);
          points.forEach((value, k) => assert.ok(Math.abs(value - source[key][i].points[k]) < 0.05, `${name}, część ${index}, ${key} ${i}`));
        });
      }
      assert.deepEqual(chain.eyes.map(({ strokeIndex, pupils }) => [strokeIndex, pupils]), source.eyes.map(({ strokeIndex, pupils }) => [strokeIndex, pupils]));
    });
  }
});

test('w walce tusz u gościa leży tam, gdzie u hosta — z odebranego opisu i węzłów hosta', () => {
  for (const [name, fighter] of fighters) {
    const copy = unpackFighter(overNetwork(fighter));
    const world = createFightWorld([fighter, fighter]);
    const [host, guest] = [createFighterSkin(fighter), createFighterSkin(copy)];
    let most = apart(host, guest);
    for (let frame = 0; frame < 180; frame += 1) {
      const { body } = world.fighters[0];
      if (frame % 45 === 0) world.act(0, { type: 'tap', x: body.centerX() - 90, y: body.centerY() + 40, power: 1 });
      world.update(16.7);
      for (const skin of [host, guest]) {
        world.show(0, skin);
        skin.pose();
      }
      most = Math.max(most, apart(host, guest));
    }
    // Jednostka areny to na dużym ekranie ok. 1 px: takiej różnicy nie widać.
    assert.ok(most < 0.5, `${name}: tusz odstaje o ${most.toFixed(2)}`);
  }
});

test('odebrany opis jest pełny: stoi z niego i walczy ciało silnika', () => {
  const [, fighter] = fighters[0];
  const world = createFightWorld([unpackFighter(overNetwork(fighter)), fighter]);
  for (let frame = 0; frame < 120; frame += 1) world.update(16.7);
  const [copy, source] = world.fighters;
  assert.ok(copy.body.grounded() && source.body.grounded());
  assert.ok(Math.abs(copy.body.centerY() - source.body.centerY()) < 1);
});

test('gotowy zawodnik to sama nazwa, a po drugiej stronie ten sam opis; nieznana nazwa daje null', () => {
  for (const name of ROSTER_NAMES) {
    assert.deepEqual(packFighter(rosterFighter(name)), { name });
    assert.equal(unpackFighter({ name }), rosterFighter(name));
  }
  for (const name of ['', 'HYDRA', 'toString', '__proto__', null, 7, {}, ['hydra']]) assert.equal(unpackFighter({ name }), null);
});

test('zapis sprzed ozdób (E20-06) nadal działa, a dodane ozdoby nie zmieniają reszty zapisu', () => {
  const older = overNetwork(fighters.at(-1)[1]);
  for (const chain of older.chains) delete chain.details;
  const fighter = unpackFighter(older);
  assert.ok(fighter.chains.every(({ details }) => details.length === 0));
  assert.equal(createFighterSkin(fighter).strokes.length, fighter.chains.flatMap(({ strokes }) => strokes).length);
  assert.deepEqual(older, overNetwork(parseFighter(READY_EYES).fighter).chains.reduce((wire, chain) => (delete chain.details, wire), older));
});

test('najgęstszy rysunek K-1 mieści się w jednej wiadomości, z zapasem na kopertę', () => {
  const base = FIGHTER_DRAWINGS.stickman;
  const total = base.strokes.reduce((sum, { points }) => sum + points.length / 2, 0);
  const times = Math.floor(APP_CONFIG.drawing.maxPoints / total);
  const round = (value) => Math.round(value * 10) / 10;
  const dense = {
    ...base,
    strokes: base.strokes.map((stroke) => {
      const { points } = stroke;
      const more = [];
      for (let i = 0; i + 3 < points.length; i += 2) {
        for (let k = 0; k < times; k += 1) {
          more.push(round(points[i] + ((points[i + 2] - points[i]) * k) / times), round(points[i + 1] + ((points[i + 3] - points[i + 1]) * k) / times));
        }
      }
      return { ...stroke, points: [...more, ...points.slice(-2)] };
    }),
  };
  // Ozdoba ma trzy liczby na punkt zamiast dwóch, więc najcięższy jest rysunek, w którym jest ich najwięcej.
  const worn = { ...dense, strokes: [...base.strokes, ...dense.strokes.map((stroke) => ({ ...stroke, id: stroke.id + 100, role: 'detail' }))] };
  for (const drawing of [dense, worn]) {
    const wire = overNetwork(parseFighter(drawing).fighter);
    const bytes = JSON.stringify(wire).length;
    assert.ok(bytes < 0.9 * APP_CONFIG.network.maxMessageBytes, `${bytes} B`);
    assert.notEqual(unpackFighter(wire), null);
  }
});

test('zły zapis z sieci to null, bez wyjątku', () => {
  const good = overNetwork(parseFighter(FIGHTER_DRAWINGS.squat).fighter); // ma oczy ze źrenicami
  const head = good.chains.findIndex((chain) => chain.eyes.length > 0);
  const broken = (change) => {
    const copy = structuredClone(good);
    change(copy);
    return copy;
  };
  assert.notEqual(unpackFighter(good), null);
  for (const wrong of [null, undefined, 3, 'hydra', [], {}, { chains: [] }]) assert.equal(unpackFighter(wrong), null);
  const cases = {
    'wielkość zero': (wire) => (wire.size = 0),
    'wielkość napisem': (wire) => (wire.size = '230'),
    'strona spoza ±1': (wire) => (wire.facing = 0),
    'bez części': (wire) => (wire.chains = []),
    'za dużo części': (wire) => (wire.chains = [wire.chains[0], ...Array(FIGHT_CONFIG.parts.maxParts + 1).fill(wire.chains[1])]),
    'dwa kręgosłupy': (wire) => (wire.chains[1].role = 'spine'),
    'głowa zamiast kręgosłupa': (wire) => (wire.chains[0].role = 'head'),
    'część gotowego zawodnika': (wire) => (wire.chains[1].role = 'wing'),
    'kręgosłup z rodzicem': (wire) => (wire.chains[0].parent = 0),
    'część bez rodzica': (wire) => (wire.chains[1].parent = null),
    'część wyrasta z siebie': (wire) => (wire.chains[1].parent = 1),
    'część bez stawu': (wire) => (wire.chains[1].joint = null),
    'staw poza rodzicem': (wire) => (wire.chains[1].joint.s = 1.5),
    'dwa węzły': (wire) => (wire.chains[0].nodes = [0, 0, 1, 1]),
    'nieparzyste węzły': (wire) => wire.chains[0].nodes.push(1),
    'za dużo węzłów': (wire) => (wire.chains[0].nodes = Array(2 * FIGHT_CONFIG.skeleton.maxNodes + 2).fill(1)),
    'węzeł null (NaN w JSON)': (wire) => (wire.chains[0].nodes[2] = null),
    'mas mniej niż węzłów': (wire) => wire.chains[0].masses.pop(),
    'masa zero': (wire) => (wire.chains[0].masses[0] = 0),
    'masy prawie zero': (wire) => wire.chains.forEach(({ masses }) => masses.fill(Number.MIN_VALUE)),
    'ujemny promień': (wire) => (wire.chains[0].radii[0] = -1),
    'kreska bez przypięć': (wire) => (wire.chains[0].strokes[0] = [2]),
    'przypięcie bez pary': (wire) => wire.chains[0].strokes[0].push(0.5),
    'przypięcie poza łańcuchem': (wire) => (wire.chains[0].strokes[0][1] = 1.01),
    'odsunięcie bez końca': (wire) => (wire.chains[0].strokes[0][2] = 1e300),
    'kreski nie są listą': (wire) => (wire.chains[0].strokes = { length: 3 }),
    'ozdoby nie są listą': (wire) => (wire.chains[0].details = 'włosy'),
    'ozdoba bez przypięć': (wire) => (wire.chains[0].details = [[2]]),
    'ozdoba bez przesunięcia': (wire) => (wire.chains[0].details = [[2, 0.5, 1]]),
    'ozdoba poza łańcuchem': (wire) => (wire.chains[0].details = [[2, -0.1, 1, 0]]),
    'ozdoba bez końca': (wire) => (wire.chains[0].details = [[2, 0.5, 1, 1e300]]),
    'za dużo punktów ozdób': (wire) => (wire.chains[0].details = Array(9).fill([2, ...Array(3 * (APP_CONFIG.drawing.maxPoints / 4)).fill(0)])),
    'za dużo punktów': (wire) => (wire.chains[0].strokes = Array(9).fill([2, ...Array(APP_CONFIG.drawing.maxPoints / 2).fill(0)])),
    'oko spoza kresek': (wire) => (wire.chains[head].eyes[0].strokeIndex = 99),
    'źrenica spoza kresek': (wire) => (wire.chains[head].eyes[0].pupils = [-1]),
    'oko bez promienia': (wire) => delete wire.chains[head].eyes[0].radius,
    'oko null': (wire) => (wire.chains[head].eyes[0] = null),
  };
  for (const [name, change] of Object.entries(cases)) assert.equal(unpackFighter(broken(change)), null, name);
});

test('zapis i opis nie dzielą tablic: zmiana jednego nie rusza drugiego', () => {
  const [, fighter] = fighters[0];
  const before = JSON.stringify(fighter);
  const wire = packFighter(fighter);
  const copy = unpackFighter(wire);
  wire.chains[0].nodes[0] = 999;
  wire.chains[0].masses[0] = 999;
  copy.chains[1].nodes[0] = 999;
  copy.chains[1].strokes[0].pins[0] = 0.5;
  assert.equal(JSON.stringify(fighter), before);
  assert.notEqual(copy.chains[0].nodes[0], 999);
  assert.notEqual(wire.chains[1].nodes[0], 999);
});
