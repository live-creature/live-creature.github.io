// Testy szturchnięcia ciała z wielu części (E12-01): wybór części pod palcem, reakcja dotkniętej części i całego ciała,
// obrót z ramienia uderzenia, podskok od dołu, siła i zasięg, odrzucanie błędnych wartości.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBody } from '../../src/creature/body.js';
import { CREATURE_CONFIG } from '../../src/creature/creature-config.js';

const SIZE = 400;
const STEP_S = CREATURE_CONFIG.physics.stepMs / 1000;

/** Prosta część z jedną kreską wzdłuż osi i obrysem o połowie szerokości `half`. */
function part(from, to, half, extra = {}) {
  const length = Math.hypot(to[0] - from[0], to[1] - from[1]);
  const nodes = [0, 0.5, 1].flatMap((f) => [from[0] + (to[0] - from[0]) * f, from[1] + (to[1] - from[1]) * f]);
  const pins = [];
  for (let k = 0; k <= 20; k += 1) pins.push(k / 20, -half, k / 20, half);
  return {
    nodes,
    masses: [2, 2, 2],
    radii: [6, 6, 6],
    stiffnessHz: 3,
    axis: { dirX: (to[0] - from[0]) / length, dirY: (to[1] - from[1]) / length, length },
    strokes: [{ lineWidth: 8, pins }],
    ...extra,
  };
}

/** Szeroki tułów 0…−200 i chuda ręka wychodząca z jego środka w prawo, przed brzuchem. */
function figure(changes = { gravity: 0 }) {
  const chains = [part([0, 0], [0, -200], 50), part([0, -100], [160, -100], 0, { parent: 0, joint: { s: 0.5 }, masses: [0.5, 0.5, 0.5] })];
  return createBody({ size: SIZE, chains }, changes);
}

/** Prędkość i obrót całego ciała oraz prędkość ostatniego węzła ręki. */
function motionOf({ positions, velocities, masses }) {
  let [mass, x, y, vx, vy] = [0, 0, 0, 0, 0];
  masses.forEach((m, i) => {
    mass += m;
    x += m * positions[2 * i];
    y += m * positions[2 * i + 1];
    vx += m * velocities[2 * i];
    vy += m * velocities[2 * i + 1];
  });
  let turn = 0;
  masses.forEach((m, i) => {
    const [rx, ry] = [positions[2 * i] - x / mass, positions[2 * i + 1] - y / mass];
    turn += m * (rx * (velocities[2 * i + 1] - vy / mass) - ry * (velocities[2 * i] - vx / mass));
  });
  return { vx: vx / mass, vy: vy / mass, turn };
}

test('trafia część, której oś leży najbliżej palca: ręka przed brzuchem, obok niej brzuch, a w pustce nic', () => {
  assert.equal(figure().poke(30, -102), 1, 'ręka leżąca na brzuchu');
  assert.equal(figure().poke(-30, -60), 0, 'brzuch');
  assert.equal(figure().poke(120, -101), 1, 'ręka poza tułowiem');
  assert.equal(figure().poke(120, -60), -1, 'pustka');
  assert.equal(figure().poke(120, -60, { reach: 50 }), 1, 'obok ręki, w zasięgu palca');
  assert.equal(figure().poke(-80, -150, { reach: 60 }), 0, 'obok tułowia, w zasięgu palca');
});

test('trafienie idzie za bieżącą pozą, a nie za rysunkiem', () => {
  const body = figure();
  for (let i = 0; i < body.positions.length; i += 2) body.positions[i] += 500;
  assert.equal(body.poke(-30, -60), -1);
  assert.equal(body.poke(470, -60), 0);
});

test('punkt wskazany na wcześniejszej pozie (E17-04) trafia w to, co tam było, a impuls dostaje ta sama część tam, gdzie jest', () => {
  // Ciało odjechało o 500 i odwróciło się: ręka, którą palec widział po prawej, jest teraz po lewej.
  const moved = () => {
    const body = figure();
    for (let i = 0; i < body.positions.length; i += 2) body.positions[i] = 500 - body.positions[i];
    body.widths.fill(-1);
    return body;
  };
  const body = moved();
  const seen = { positions: Float64Array.from(figure().positions), widths: Float64Array.from(figure().widths) };
  const aim = { x: 0, y: -1 };
  assert.equal(body.poke(150, -110, { reach: 16, aim }), -1, 'dziś jest tam pusto');
  assert.equal(body.poke(350, -110, { reach: 16, aim, seen }), -1, 'wtedy było tam pusto');
  assert.ok(body.velocities.every((value) => value === 0), 'chybienie niczego nie rusza');
  assert.equal(body.poke(150, -110, { reach: 16, aim, seen }), 1);
  const { vx, vy } = motionOf(body);
  assert.ok(vy < 0 && Math.abs(vx) < 1e-9 * Math.abs(vy), 'całe ciało leci w podanym kierunku');
  const [shoulder, , hand] = [0, 1, 2].map((i) => body.chains[1].velocities[2 * i + 1]);
  assert.ok(hand < shoulder && hand < vy, `dłoń rusza najmocniej: ${hand}, bark ${shoulder}`);
  const direct = moved();
  direct.poke(350, -110, { reach: 16, aim }); // to samo miejsce ręki, wskazane na bieżącej pozie
  body.velocities.forEach((value, i) => assert.ok(Math.abs(value - direct.velocities[i]) < 1e-6, `prędkość ${i}: ${value} i ${direct.velocities[i]}`));
  // Poza równa bieżącej niczego nie zmienia.
  const [plain, same] = [figure(), figure()];
  plain.poke(30, -102, { aim });
  same.poke(30, -102, { aim, seen: { positions: Float64Array.from(same.positions), widths: Float64Array.from(same.widths) } });
  assert.deepEqual(same.velocities, plain.velocities);
});

test('całe ciało odlatuje od palca, a dotknięta część rusza szybciej od reszty', () => {
  const body = figure();
  assert.equal(body.poke(150, -110, { reach: 16 }), 1);
  const { vy } = motionOf(body);
  const expected = CREATURE_CONFIG.body.pokeSpeed * SIZE;
  assert.ok(vy > 0.9 * expected, `ciało leci w dół, od palca: ${vy}`);
  const hand = body.chains[1].velocities[5];
  assert.ok(hand > 1.2 * vy, `dłoń ${hand} szybciej niż całe ciało ${vy}`);
});

test('ramię uderzenia: stuknięcie w dłoń obraca ciało, a w środek masy prawie nie', () => {
  const hand = figure();
  hand.poke(155, -110, { reach: 16 });
  const middle = figure();
  middle.poke(-40, -100);
  const [far, near] = [motionOf(hand).turn, motionOf(middle).turn];
  assert.ok(far > 0, 'dłoń pchnięta w dół obraca ciało od osi x do osi y');
  assert.ok(Math.abs(near) < 0.15 * far, `środek ${near}, dłoń ${far}`);
});

test('siła mnoży całą reakcję, a błędna siła albo punkt nie trafiają', () => {
  const [weak, strong] = [figure(), figure()];
  weak.poke(-30, -60, { strength: 0.5 });
  strong.poke(-30, -60, { strength: 2 });
  weak.velocities.forEach((value, i) => assert.ok(Math.abs(strong.velocities[i] - 4 * value) < 1e-9, `współrzędna ${i}`));
  const still = figure();
  for (const strength of [0, -1, NaN, Infinity]) assert.equal(still.poke(-30, -60, { strength }), -1);
  assert.equal(still.poke(NaN, -60), -1);
  assert.ok(still.velocities.every((value) => value === 0), 'nietrafione stuknięcie niczego nie rusza');
});

test('część bez tuszu nie ma sylwetki, a ciało bez tuszu w ogóle jest nietykalne', () => {
  const bare = createBody({ size: SIZE, chains: [{ nodes: [0, 0, 0, -100], masses: [1, 1], stiffnessHz: 3, radii: [5, 5] }] });
  assert.equal(bare.poke(0, -50, { reach: 100 }), -1);
});

test('stuknięcie od dołu to podskok na wysokość z ustawień, a potem ciało wraca na podłoże', () => {
  const body = createBody({ size: SIZE, chains: [part([0, -6], [0, -206], 20)] });
  body.setGround({ y: 0 });
  for (let step = 0; step < 20; step += 1) body.step();
  const center = () => body.positions.reduce((sum, value, i) => (i % 2 === 1 ? sum + value / 3 : sum), 0);
  const from = center();
  assert.equal(body.poke(0, 10, { reach: 30 }), 0);
  let top = 0;
  for (let step = 0; step < Math.round(2 / STEP_S); step += 1) {
    body.step();
    top = Math.max(top, (from - center()) / SIZE);
  }
  const { pokeSpeed, gravity } = CREATURE_CONFIG.body;
  const expected = pokeSpeed ** 2 / (2 * gravity);
  assert.ok(top > 0.85 * expected && top < 1.6 * expected, `podskok ${top}, z samej prędkości ciała ${expected}`);
  assert.ok(body.grounded(), 'ciało wróciło na podłoże');
});

test('whole: osobny mnożnik ruchu całego ciała; przy zerze część się ugina, a ciało ani nie leci, ani się nie obraca (E12-05)', () => {
  const still = figure();
  assert.equal(still.poke(150, -110, { reach: 16, whole: 0 }), 1);
  const { vx, vy, turn } = motionOf(still);
  assert.ok(Math.hypot(vx, vy) < 1e-9 && Math.abs(turn) < 1e-6, `pęd ${vx} ${vy}, obrót ${turn}`);
  assert.ok(still.chains[1].velocities[5] > 50, 'dłoń drgnęła');

  const half = figure();
  const full = figure();
  half.poke(150, -110, { reach: 16, whole: 0.5 });
  full.poke(150, -110, { reach: 16 });
  assert.ok(Math.abs(motionOf(half).vy - motionOf(full).vy / 2) < 1e-9);
  assert.ok(Math.abs(motionOf(full).vy - CREATURE_CONFIG.body.pokeSpeed * SIZE * 1) < 0.05 * SIZE, 'ruch całości to dokładnie pokeSpeed');
  for (const whole of [-1, NaN, Infinity]) assert.equal(figure().poke(150, -110, { reach: 16, whole }), -1);
});

test('sylwetka do trafienia idzie za grubością ciała: napuszone trafia się tam, gdzie je widać (E12-05)', () => {
  const thin = figure();
  assert.equal(thin.poke(-60, -60), -1, 'obok brzucha z rysunku');
  const thick = figure();
  thick.widths.fill(1.4);
  assert.equal(thick.poke(-60, -60), 0, 'na brzegu napuszonego brzucha');
});

test('zadany kierunek zastępuje kierunek od palca do osi, w ugięciu i w ruchu całości (Zabawa, E12-05)', () => {
  const body = figure();
  body.poke(-40, -100, { aim: { x: -0.6, y: -0.8 } });
  const { vx, vy } = motionOf(body);
  assert.ok(vx < 0 && Math.abs(vy / vx - 0.8 / 0.6) < 1e-6, `prędkość ${vx}, ${vy}`);
});

test('stojące ciało leci łukiem: z boku unosi się i leci słabiej w bok, z góry nie skacze; w locie kierunek zostaje (E12-05)', () => {
  const settings = { pokeLift: 0.3, pokeSide: 0.5, pokeSpeed: 2, pokeSpin: 0, pokeLocal: 0 };
  const push = (aim, standing) => {
    const body = figure(standing ? settings : { ...settings, gravity: 0 });
    if (standing) {
      body.setGround({ y: 6 });
      for (let i = 0; i < 60; i += 1) body.step();
      assert.equal(body.grounded(), true);
    }
    const before = motionOf(body);
    assert.ok(body.poke(-40, -100, { aim, reach: 20 }) >= 0);
    const after = motionOf(body);
    return [(after.vx - before.vx) / SIZE, (after.vy - before.vy) / SIZE];
  };
  const near = (actual, expected, label) => actual.forEach((value, i) => assert.ok(Math.abs(value - expected[i]) < 1e-6, `${label}: ${actual}`));
  near(push({ x: 1, y: 0 }, true), [1, -0.6], 'z boku');
  near(push({ x: 0, y: -1 }, true), [0, -2], 'od dołu');
  near(push({ x: 0, y: 1 }, true), [0, 0], 'z góry');
  // Z góry i z boku (głowa): więcej w bok, niż wynika z samego kierunku.
  near(push({ x: 0.36, y: Math.sqrt(1 - 0.36 ** 2) }, true), [0.6, -0.36], 'na ukos z góry');
  near(push({ x: 1, y: 0 }, false), [2, 0], 'w locie');
});
