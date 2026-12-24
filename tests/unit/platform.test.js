// Testy otoczenia ciała (E12-05, E19-07): pokój z podłogą, sufitem i ścianami; platforma bez ścian — kogo trzyma, gdzie
// jest podłoga każdego punktu, zwisanie za krawędzią i podciąganie.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createPlatform, touchCeiling, touchFloor, touchRoom } from '../../src/creature/physics/platform.js';

const OPTIONS = Object.freeze({ gravity: 1000, dt: 0.004, touchGap: 0.5, slipDepth: 10 });
const near = (value, expected, what) => assert.ok(Math.abs(value - expected) < 1e-9, `${what}: ${value}, oczekiwane ${expected}`);

/** Platforma na y = 0 od −100 do 100 dla ciała z jednym punktem podparcia. */
function setup(count = 1) {
  const platform = createPlatform(count, OPTIONS);
  platform.set({ y: 0, minX: -100, maxX: 100 });
  return platform;
}
/** Jeden podkrok punktu, gdy środek ciała jest w (x, y); wynik to jego podłoga. */
function step(platform, [x, y], [pointX, bottom], tone = 1) {
  if (platform.holds(x, y)) platform.rest(0, pointX, bottom, tone);
  return platform.floors[0];
}

test('bez krawędzi trzyma każdy punkt na tej samej wysokości, a bez platformy — żadnego', () => {
  const platform = createPlatform(3, OPTIONS);
  assert.deepEqual([...platform.floors], [Infinity, Infinity, Infinity]);
  platform.set({ y: 40 });
  assert.equal(platform.hasEdges(), false);
  assert.deepEqual([...platform.floors], [40, 40, 40]);
  platform.release();
  assert.deepEqual([...platform.floors], [40, 40, 40], 'przestawienie ciała nie zabiera podłogi');
  platform.set(null);
  assert.deepEqual([...platform.floors], [Infinity, Infinity, Infinity]);
  platform.set({ y: 0, maxX: 100 });
  assert.equal(platform.hasEdges(), true, 'wystarczy jedna krawędź');
});

test('rozstrzyga środek ciała: nad platformą stoi, za krawędzią nie trzyma go nic, nawet stopa nad jej górą (D-42)', () => {
  for (const side of [1, -1]) {
    const platform = setup();
    assert.equal(step(platform, [side * 99, -50], [side * 60, -3]), 0, 'środek przed krawędzią');
    assert.equal(step(platform, [side * 101, -50], [side * 60, 0]), Infinity, 'środek za krawędzią');
    assert.equal(step(platform, [side * 99, -50], [side * 60, 0]), 0, 'środek wrócił');
    assert.equal(step(platform, [side * 99, -50], [side * 104, 0]), Infinity, 'punkt wystający za krawędź zwisa');
  }
});

test('ciało, którego środek jest pod górą, spada przed platformą także na jej środku', () => {
  const platform = setup();
  // Głowa jest jeszcze nad górą, ale ciało już nie: nie może na niej zawisnąć.
  for (const y of [1, 30, 200]) assert.equal(step(platform, [0, y], [0, -20]), Infinity, `środek ${y} pod górą`);
});

test('podciąganie: punkt pod górą dostaje podłogę tam, gdzie jest, a ona dochodzi do góry jak skok na tę wysokość', () => {
  const platform = setup();
  const depth = 60;
  assert.equal(step(platform, [0, -5], [0, depth]), depth, 'bez szarpnięcia');
  const steps = [depth];
  while (steps.at(-1) > 0 && steps.length < 1000) steps.push(step(platform, [0, -5], [0, steps.at(-1) + 1]));
  const speeds = steps.slice(1).map((floor, i) => (steps[i] - floor) / OPTIONS.dt);
  assert.ok(speeds.every((speed) => speed <= Math.sqrt(2 * OPTIONS.gravity * depth) + 1e-9), 'nigdy szybciej niż skok na tę wysokość');
  // Zwalnia nie wolniej, niż hamuje grawitacja: podniesione ciało nie odrywa się od podłogi i nie leci wyżej.
  speeds.slice(1, -1).forEach((speed, i) => assert.ok(speeds[i] - speed >= 0.99 * OPTIONS.gravity * OPTIONS.dt, `krok ${i}: ${speeds[i]} → ${speed}`));
  const flight = Math.sqrt((2 * depth) / OPTIONS.gravity);
  assert.ok(Math.abs(steps.length * OPTIONS.dt - flight) < 0.1 * flight, `trwa ${steps.length * OPTIONS.dt} s, a skok ${flight} s`);
});

test('podciągany punkt, który sam wyszedł wyżej, nie spada z powrotem, a nad górą stoi już na niej', () => {
  const platform = setup();
  step(platform, [0, -5], [0, 60]);
  assert.equal(step(platform, [0, -5], [0, 20]), 20, 'podłoga idzie za punktem');
  assert.ok(step(platform, [0, -5], [0, 50]) <= 20, 'i nie oddaje wysokości');
  assert.equal(step(platform, [0, -5], [0, 0.4]), 0, 'tuż pod górą liczy się jako na niej');
  assert.equal(step(platform, [0, -5], [0, 6]), 0, 'wciśnięty z góry wychodzi od razu');
});

test('wiotkie ciało się nie podciąga: zwisa, a z góry nadal ląduje na platformie', () => {
  const platform = setup();
  assert.equal(step(platform, [0, -5], [0, 30], 0), Infinity, 'wraca spod góry');
  assert.equal(step(platform, [0, -5], [0, -1], 0), 0, 'nad górą');
  assert.equal(step(platform, [0, -5], [0, 4], 0), 0, 'wylądował i zostaje');
  step(platform, [0, -5], [104, 4], 0);
  assert.equal(step(platform, [0, -5], [95, 40], 0), Infinity, 'przewieszona część nie wraca sama');
  step(platform, [0, -5], [95, 40], 0.1);
  assert.equal(platform.floors[0], 40, 'wracają siły, więc zaczyna się podciągać');
});

test('ogłuszony w połowie podciągania kończy je: nie zapada się z powrotem w platformę', () => {
  const [awake, stunned] = [setup(), setup()];
  let bottom = 60;
  for (let i = 0; i < 1000 && bottom > 0; i += 1) {
    const next = step(awake, [0, -5], [0, bottom]);
    assert.equal(step(stunned, [0, -5], [0, bottom], i < 20 ? 1 : 0), next, `krok ${i}`);
    bottom = next;
  }
  assert.equal(bottom, 0, 'na górze');
});

test('przewieszone ciało zsuwa się, gdy jego środek zejdzie pod górę o więcej niż slipDepth, a wraca dopiero nad nią', () => {
  const platform = setup();
  assert.equal(platform.holds(90, -1), true);
  assert.equal(platform.holds(90, 9), true, 'chwilowe ugięcie go nie zrzuca');
  assert.equal(platform.holds(90, 11), false);
  assert.equal(platform.floors[0], Infinity);
  assert.equal(platform.holds(90, 9), false, 'kto już spada, tego nie łapie pod górą');
  assert.equal(platform.holds(90, -1), true);
  platform.release();
  assert.equal(platform.holds(90, 9), false, 'przestawione ciało nie jest już trzymane');
});

function expect(touch, gap, normalX, normalY, what) {
  near(touch.gap, gap, `${what}: odległość`);
  near(touch.normalX, normalX, `${what}: kierunek x`);
  near(touch.normalY, normalY, `${what}: kierunek y`);
}

test('koło nad podłogą: wypycha w górę', () => {
  const touch = {};
  touchFloor(0, -30, 10, touch);
  expect(touch, 20, 0, -1, 'nad podłogą');
  touchFloor(0, -4, 10, touch);
  expect(touch, -6, 0, -1, 'zagłębione');
});

test('pokój: w pionie bliższe z podłogi i sufitu, w poziomie bliższa ściana; w rogu oba naraz', () => {
  const room = { minX: -100, minY: -80, maxX: 100, maxY: 0 };
  const inRoom = (vertical, x, y, radius = 10) => {
    const out = {};
    touchRoom(room, vertical, x, y, radius, out);
    return out;
  };
  expect(inRoom(true, 0, -30), 20, 0, -1, 'nad podłogą');
  expect(inRoom(true, 0, 5), -15, 0, -1, 'pod podłogą');
  expect(inRoom(true, 0, -75), -5, 0, 1, 'w suficie');
  expect(inRoom(false, -95, -30), -5, 1, 0, 'w lewej ścianie');
  expect(inRoom(false, 60, -30), 30, -1, 0, 'przed prawą ścianą');
  expect(inRoom(true, 96, -4), -6, 0, -1, 'róg: podłoga');
  expect(inRoom(false, 96, -4), -6, -1, 0, 'róg: ściana');
  const ceiling = {};
  touchCeiling(room, -75, 10, ceiling);
  expect(ceiling, -5, 0, 1, 'sam sufit');
  touchCeiling(room, 5, 10, ceiling);
  expect(ceiling, 75, 0, 1, 'sam sufit: pod podłogą nic nie wypycha');
});
