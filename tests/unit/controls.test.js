// Testy sterowania (E13-01): stuknięcie odpycha własnego zawodnika od palca — także obok ciała, w zasięgu — z siłą
// z czasu przytrzymania; impuls dostaje najbliższa część, a ręce i nogi są przez chwilę uderzające (E14-03).
// Energia (E13-02): działanie kosztuje, energia wraca z czasem, a bez niej stuknięcie jest słabe — latać się nie da.
// Szarża (E13-03): proca od palca, wystrzał zamiast dotychczasowego ruchu, duży koszt, przerwa i uderzające kończyny.
// Spóźnione stuknięcie i szarża gościa (E17-04) działają tak, jak wyglądały na jego ekranie.
// Obrona (E13-04): okno parowania, blok z kosztem energii i bez ruchu, przerwa po nietrafionej obronie.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CREATURE_CONFIG } from '../../src/creature/creature-config.js';
import { dashVelocity, tapPower } from '../../src/fight/controls.js';
import { FIGHT_CONFIG } from '../../src/fight/fight-config.js';
import { createFightWorld } from '../../src/fight/fight-world.js';
import { parseFighter } from '../../src/fight/fighter-parser.js';
import { FIGHTER_DRAWINGS } from '../../src/fight/fighter-drawings.js';
import { average } from './body-measure.js';

const FIGHTERS = Object.entries(FIGHTER_DRAWINGS)
  .map(([name, drawing]) => [name, parseFighter(drawing).fighter])
  .filter(([, fighter]) => fighter !== null);
const { stickman, squat, noArms } = Object.fromEntries(FIGHTERS);
const STEP_MS = CREATURE_CONFIG.physics.stepMs;
const SIZE = FIGHT_CONFIG.arena.fighterSize;
const { tap: TAP } = FIGHT_CONFIG.controls;

// Czas gry, a nie liczba wywołań: po ciosie walka na chwilę staje (E14-03).
const run = (world, seconds) => {
  const steps = Math.round((seconds * 1000) / STEP_MS);
  for (let done = 0; done < steps; ) done += world.update(STEP_MS);
};

/** Zawodnik stojący spokojnie na środku platformy. */
function standing(fighter) {
  const world = createFightWorld([fighter]);
  const [entry] = world.fighters;
  entry.body.place(0, 0);
  run(world, 0.6);
  return { world, ...entry };
}

/** Skrajny węzeł zawodnika po wskazanej stronie (−1 — lewy, 1 — prawy): [x, y, promień]. */
function outermost(fighter, body, side) {
  let found = null;
  fighter.chains.forEach(({ radii }, chain) => {
    const { positions } = body.chains[chain];
    radii.forEach((radius, i) => {
      const edge = side * positions[2 * i] + radius;
      if (found === null || edge > found.edge) found = { edge, x: positions[2 * i], y: positions[2 * i + 1], radius };
    });
  });
  return found;
}

/** Lot po stuknięciu: najwyższe wzniesienie środka masy i jego droga w bok, w wielkościach postaci. */
function flight(world, body, seconds = 3) {
  const [fromX, fromY] = [body.centerX(), body.centerY()];
  let rise = 0;
  for (let i = 0; i < Math.round((seconds * 1000) / STEP_MS); i += 1) {
    world.update(STEP_MS);
    rise = Math.max(rise, (fromY - body.centerY()) / SIZE);
  }
  return { rise, side: (body.centerX() - fromX) / SIZE };
}

test('siła z czasu przytrzymania: od zera do pełnej w chargeS, błędny czas to zero', () => {
  assert.equal(tapPower(0), 0);
  assert.equal(tapPower(TAP.chargeS / 2), 0.5);
  assert.equal(tapPower(TAP.chargeS), 1);
  assert.equal(tapPower(60), 1);
  for (const wrong of [-1, NaN, undefined, null, '0.3']) assert.equal(tapPower(wrong), 0, String(wrong));
  assert.equal(tapPower(1, { controls: { tap: { chargeS: 4 } } }), 0.25, 'czas ładowania z podanych ustawień');
});

test('stuknięcie między stopami podrzuca, a nie odpycha w bok od bliższej nogi (każdy rysunek)', () => {
  for (const [name, fighter] of FIGHTERS) {
    const { world, body } = standing(fighter);
    assert.equal(world.act(0, { type: 'tap', x: body.centerX(), y: 0.02 * SIZE }), true, name);
    const { rise, side } = flight(world, body);
    assert.ok(rise > 0.15, `${name}: wzniósł się o ${rise}`);
    assert.ok(Math.abs(side) < 0.1, `${name}: zniosło go w bok o ${side}`);
    assert.ok(body.grounded() && Math.abs(body.angle()) < 0.18, `${name}: po skoku stoi`);
  }
});

test('stuknięcie z boku odpycha w drugą stronę', () => {
  for (const [name, fighter] of FIGHTERS) {
    for (const from of [-1, 1]) {
      const { world, body } = standing(fighter);
      const edge = outermost(fighter, body, from);
      assert.equal(world.act(0, { type: 'tap', x: edge.x + from * (edge.radius + 0.1 * SIZE), y: body.centerY() }), true, name);
      const { side } = flight(world, body);
      assert.ok(-from * side > 0.15, `${name}: stuknięty z ${from < 0 ? 'lewej' : 'prawej'} przesunął się o ${side}`);
      assert.equal(world.fighters[0].isOut(), false, `${name}: zostaje na platformie`);
    }
  }
});

test('działa też obok zawodnika, w zasięgu — a dalej już nie', () => {
  for (const [name, fighter] of FIGHTERS) {
    const { world, body } = standing(fighter);
    const { x, y, radius } = outermost(fighter, body, -1);
    const before = [...body.velocities];
    assert.equal(world.act(0, { type: 'tap', x: x - radius - (TAP.reach + 0.1) * SIZE, y }), false, `${name}: za daleko`);
    assert.deepEqual([...body.velocities], before, `${name}: chybione stuknięcie niczego nie rusza`);
    assert.equal(world.act(0, { type: 'tap', x: x - radius - (TAP.reach - 0.1) * SIZE, y }), true, `${name}: w zasięgu`);
    assert.ok(flight(world, body).side > 0.1, `${name}: odskoczył od palca`);
  }
});

test('przytrzymanie ładuje siłę: pełne ładowanie skacze wyraźnie wyżej, a siła ponad 1 to nadal 1', () => {
  const jump = (power) => {
    const { world, body } = standing(stickman);
    world.act(0, { type: 'tap', x: body.centerX(), y: 0.02 * SIZE, power });
    return { velocities: [...body.velocities], rise: flight(world, body).rise };
  };
  const [quick, half, full, over] = [0, 0.5, 1, 7].map(jump);
  assert.ok(quick.rise < half.rise && half.rise < full.rise);
  assert.ok(full.rise > 2 * quick.rise && full.rise < 1.2, `krótkie ${quick.rise}, pełne ${full.rise}`);
  assert.deepEqual(over.velocities, full.velocities);
  assert.deepEqual(jump(undefined).velocities, quick.velocities, 'bez siły — krótkie stuknięcie');
});

test('impuls rozkłada się wokół najbliższej części: to ona rusza pierwsza', () => {
  for (const [name, fighter] of FIGHTERS) {
    const { world, body } = standing(fighter);
    const limb = fighter.chains.findIndex(({ strikes }) => strikes);
    const end = body.chains[limb].positions.slice(-2);
    const beyond = [end[0] - body.chains[limb].positions.at(-4), end[1] - body.chains[limb].positions.at(-3)];
    const length = Math.hypot(...beyond);
    // Tuż za końcem kończyny, na jej przedłużeniu: żadna inna część nie jest bliżej.
    world.act(0, { type: 'tap', x: end[0] + (beyond[0] / length) * 0.05 * SIZE, y: end[1] + (beyond[1] / length) * 0.05 * SIZE });
    let [mass, wholeX, wholeY] = [0, 0, 0];
    body.masses.forEach((m, i) => {
      mass += m;
      wholeX += m * body.velocities[2 * i];
      wholeY += m * body.velocities[2 * i + 1];
    });
    // Najszybszy węzeł względem ruchu całego ciała w każdej części.
    const fastest = body.chains.map(({ velocities }) => {
      let most = 0;
      for (let i = 0; i < velocities.length; i += 2) most = Math.max(most, Math.hypot(velocities[i] - wholeX / mass, velocities[i + 1] - wholeY / mass));
      return most;
    });
    assert.equal(fastest.indexOf(Math.max(...fastest)), limb, `${name}: części ${fastest.map((value) => value.toFixed(0))}`);
    assert.ok(Math.hypot(wholeX, wholeY) / mass > 0.5 * SIZE, `${name}: całe ciało też leci`);
  }
});

test('po stuknięciu wszystkie części, które ranią (K-5: strikes), są przez chwilę uderzające, a pozostałe nigdy', () => {
  for (const [name, fighter] of FIGHTERS) {
    const { world, body, controls } = standing(fighter);
    const striking = () => fighter.chains.map((_, chain) => controls.striking(chain));
    const none = fighter.chains.map(() => false);
    const limbs = fighter.chains.map(({ strikes }) => strikes);
    assert.deepEqual(striking(), none, `${name}: przed stuknięciem żadna`);
    // Palec z boku: uderzają także kończyny po drugiej stronie, bo to nimi zawodnik wpada na przeciwnika.
    assert.equal(world.act(0, { type: 'tap', x: body.centerX() - 0.3 * SIZE, y: body.centerY() }), true, name);
    assert.deepEqual(striking(), limbs, name);
    run(world, TAP.strikeS - 2 * (STEP_MS / 1000));
    assert.deepEqual(striking(), limbs, `${name}: trwa przez strikeS`);
    run(world, 4 * (STEP_MS / 1000));
    assert.deepEqual(striking(), none, `${name}: i mija`);
    world.act(0, { type: 'tap', x: body.centerX() - 0.3 * SIZE, y: body.centerY() });
    world.reset();
    assert.deepEqual(striking(), none, `${name}: nowe ustawienie zaczyna bez uderzających`);
  }
});

test('numer działania rośnie z każdym stuknięciem i szarżą, a nie z obroną ani odrzuconym zamiarem', () => {
  const { world, body, controls } = standing(stickman);
  const near = () => ({ x: body.centerX() - 0.3 * SIZE, y: body.centerY() });
  assert.equal(controls.attack(), 0);
  assert.equal(world.act(0, { type: 'tap', ...near() }), true);
  assert.equal(controls.attack(), 1);
  assert.equal(world.act(0, { type: 'tap', x: body.centerX() + 3 * SIZE, y: 0 }), false, 'poza zasięgiem');
  assert.equal(controls.attack(), 1);
  run(world, 2);
  // W stronę środka platformy: stuknięcie odrzuciło zawodnika w prawo, a za krawędzią już nie steruje.
  assert.equal(world.act(0, { type: 'dash', x: body.centerX() + SIZE, y: body.centerY() }), true);
  assert.equal(controls.attack(), 2);
  assert.equal(world.act(0, { type: 'dash', x: body.centerX() + SIZE, y: body.centerY() }), false, 'w przerwie');
  run(world, 2);
  assert.equal(world.act(0, { type: 'guard', down: true }), true);
  assert.equal(controls.attack(), 2);
  world.reset();
  assert.equal(controls.attack(), 0);
});

test('stuknięcie w locie szarży to nowe uderzenie, bez jej premii', () => {
  const { world, body, controls } = standing(stickman);
  // Krótki naciąg: po dłuższym zostaje za mało energii na stuknięcie, które rani.
  assert.equal(world.act(0, { type: 'dash', x: body.centerX() - 0.4 * SIZE, y: body.centerY() }), true);
  run(world, 0.05);
  assert.equal(controls.dashing(), true);
  assert.equal(world.act(0, { type: 'tap', x: body.centerX() - 0.2 * SIZE, y: body.centerY() }), true);
  assert.deepEqual([controls.attack(), controls.dashing()], [2, false]);
  assert.ok(stickman.chains.some((_, chain) => controls.striking(chain)));
});

test('tylko własny zawodnik: stuknięcie nie rusza przeciwnika, nawet gdy palec jest na nim', () => {
  const world = createFightWorld([stickman, squat]);
  const [mine, other] = world.fighters;
  run(world, 0.6);
  const still = [...other.body.velocities];
  const tapOther = () => world.act(0, { type: 'tap', x: other.body.centerX(), y: other.body.centerY(), power: 1 });
  const before = [...mine.body.velocities];
  assert.equal(tapOther(), false, 'przeciwnik stoi poza zasięgiem mojego zawodnika');
  assert.deepEqual([...mine.body.velocities], before);
  assert.deepEqual([...other.body.velocities], still);

  // Przeciwnik tuż obok: palec na nim jest w zasięgu mojego zawodnika, więc to mój odskakuje od palca.
  other.body.place(mine.body.centerX() + 0.55 * SIZE, 0);
  const placed = [...other.body.velocities];
  assert.equal(tapOther(), true);
  assert.deepEqual([...other.body.velocities], placed, 'przeciwnik nie dostał impulsu');
  assert.equal(other.controls.striking(other.fighter.chains.findIndex(({ strikes }) => strikes)), false);
  const from = mine.body.centerX();
  run(world, 1.5);
  assert.ok(mine.body.centerX() < from - 0.1 * SIZE, `mój odskoczył w lewo o ${from - mine.body.centerX()}`);
});

test('ogłuszony nie steruje, a kto wypadł z areny — też nie', () => {
  const { world, body, isOut } = standing(stickman);
  const tapBelow = () => world.act(0, { type: 'tap', x: body.centerX(), y: body.centerY() + 0.3 * SIZE });
  body.stun(0.5);
  assert.equal(tapBelow(), false);
  run(world, 0.6);
  assert.equal(tapBelow(), true, 'po ogłuszeniu znowu steruje');

  body.place(world.arena.platform.maxX + 0.6 * SIZE, 0);
  run(world, 2);
  assert.equal(isOut(), true);
  assert.equal(tapBelow(), false);
  world.reset();
  assert.equal(tapBelow(), true);
});

/** Prędkość środka masy [x, y] w wielkościach postaci na sekundę. */
function wholeSpeed(body) {
  let [mass, x, y] = [0, 0, 0];
  body.masses.forEach((m, i) => {
    mass += m;
    x += m * body.velocities[2 * i];
    y += m * body.velocities[2 * i + 1];
  });
  return [x / mass / SIZE, y / mass / SIZE];
}

/** O ile działanie zmieniło pionową prędkość środka masy (w górę — ujemna). */
function wholeSpeedAfter({ body }, action) {
  const before = wholeSpeed(body)[1];
  action();
  return wholeSpeed(body)[1] - before;
}

/** Krótkie stuknięcie między stopami zawodnika stojącego na platformie. */
const below = ({ world, body }) => world.act(0, { type: 'tap', x: body.centerX(), y: 0.02 * SIZE });

test('energia (E13-02): stuknięcie kosztuje tym więcej, im dłużej ładowane, a chybione i odrzucone — nic', (t) => {
  t.mock.method(console, 'warn', () => {});
  const near = (value, expected) => assert.ok(Math.abs(value - expected) < 1e-9, `${value}, oczekiwane ${expected}`);
  const spent = (power) => {
    const { world, body, controls } = standing(stickman);
    assert.equal(controls.energy(), 1, 'na starcie pełna');
    world.act(0, { type: 'tap', x: body.centerX(), y: 0.02 * SIZE, power });
    return 1 - controls.energy();
  };
  near(spent(0), TAP.minCost);
  near(spent(1), TAP.maxCost);
  near(spent(0.5), (TAP.minCost + TAP.maxCost) / 2);

  const { world, body, controls } = standing(stickman);
  world.act(0, { type: 'tap', x: body.centerX() + 3 * SIZE, y: 0 });
  world.act(0, { type: 'tap', x: NaN, y: 0 });
  body.stun(0.2);
  world.act(0, { type: 'tap', x: body.centerX(), y: 0.02 * SIZE });
  assert.equal(controls.energy(), 1);
});

test('energia wraca z czasem: na platformie w sekundę, w powietrzu prawie wcale, a nowe ustawienie daje pełną', () => {
  const { groundRate, airRate } = FIGHT_CONFIG.controls.energy;
  const { world, body, controls } = standing(stickman);
  const below = () => world.act(0, { type: 'tap', x: body.centerX(), y: body.centerY() + 0.45 * SIZE, power: 1 });
  below();
  below();
  assert.equal(controls.energy(), 0, 'dwa naładowane stuknięcia zabierają wszystko');
  // W locie po tych stuknięciach wraca powoli…
  run(world, 0.5);
  assert.equal(body.grounded(), false);
  assert.ok(Math.abs(controls.energy() - 0.5 * airRate) < 0.01, `w powietrzu po 0,5 s: ${controls.energy()}`);
  // …a po lądowaniu szybko, najwyżej do pełnej.
  while (!body.grounded()) run(world, STEP_MS / 1000);
  const landed = controls.energy();
  run(world, 0.25);
  assert.ok(Math.abs(controls.energy() - landed - 0.25 * groundRate) < 0.03, `na platformie po 0,25 s: ${controls.energy()} z ${landed}`);
  run(world, 1 / groundRate);
  assert.equal(controls.energy(), 1);

  below();
  world.reset();
  assert.equal(controls.energy(), 1);
});

test('bez energii stuknięcie jest słabe, a nie martwe: na platformie zawodnik drgnie, w powietrzu ugina się sama część', () => {
  const { weakPush } = FIGHT_CONFIG.controls.energy;
  // Energia, która nie wraca: wyczerpana zostaje zerem także po powrocie na platformę.
  const config = { ...FIGHT_CONFIG, controls: { ...FIGHT_CONFIG.controls, energy: { groundRate: 0, airRate: 0, weakPush } } };
  const enter = (y) => {
    const world = createFightWorld([stickman], config);
    world.fighters[0].body.place(0, y);
    return { world, ...world.fighters[0] };
  };

  // Na platformie: po dwóch krótkich stuknięciach energii nie ma, a trzecie rusza ciałem z częścią zwykłej prędkości.
  const ground = enter(0);
  run(ground.world, 0.6);
  const usual = -wholeSpeedAfter(ground, () => below(ground));
  below(ground);
  assert.equal(ground.controls.energy(), 0);
  run(ground.world, 3); // ląduje i staje
  assert.ok(ground.body.grounded());
  const weak = -wholeSpeedAfter(ground, () => assert.equal(below(ground), true));
  assert.ok(usual > 1, `zwykłe krótkie stuknięcie: ${usual} wielkości/s`);
  assert.ok(Math.abs(weak / usual - weakPush) < 0.05, `słabe stuknięcie daje ${weak / usual} zwykłej prędkości`);
  assert.ok(flight(ground.world, ground.body, 1).rise > 0.003, 'zawodnik drgnął');

  // W powietrzu: ciało nie dostaje prędkości, ale dotknięta część się ugina. Uderzeniem to nie jest.
  const air = enter(-2 * SIZE);
  for (let i = 0; i < 3; i += 1) air.world.act(0, { type: 'tap', x: air.body.centerX(), y: air.body.centerY() + 0.45 * SIZE, power: 1 });
  assert.equal(air.controls.energy(), 0);
  run(air.world, 0.05);
  const [speedX, speedY] = wholeSpeed(air.body);
  const still = [...air.body.velocities];
  assert.equal(air.world.act(0, { type: 'tap', x: air.body.centerX() - 0.3 * SIZE, y: air.body.centerY() + 0.3 * SIZE }), true);
  const [afterX, afterY] = wholeSpeed(air.body);
  assert.ok(Math.hypot(afterX - speedX, afterY - speedY) < 1e-6, `ciało bez energii nie przyspiesza w locie: ${afterX - speedX}, ${afterY - speedY}`);
  assert.notDeepEqual([...air.body.velocities], still, 'część pod palcem się ugina');
  run(air.world, TAP.strikeS); // mija uderzanie po stuknięciach, które miały energię
  const attacks = air.controls.attack();
  air.world.act(0, { type: 'tap', x: air.body.centerX() - 0.3 * SIZE, y: air.body.centerY(), power: 1 });
  assert.ok(stickman.chains.every((_, chain) => !air.controls.striking(chain)), 'bez energii kończyny nie uderzają');
  assert.equal(air.controls.attack(), attacks);
});

test('stukaniem od dołu nie da się latać: seria w każdym tempie kończy się na platformie, w kadrze', () => {
  const { view } = createFightWorld([stickman]).arena;
  for (const [name, fighter] of FIGHTERS) {
    for (const every of [5, 16, 40]) {
      const { world, body } = standing(fighter);
      const from = body.centerY();
      let [air, longest, highest] = [0, 0, 0];
      for (let step = 0; step < 8000 / STEP_MS; step += 1) {
        if (step % every === 0) world.act(0, { type: 'tap', x: body.centerX(), y: body.grounded() ? 0.02 * SIZE : body.centerY() + 0.45 * SIZE });
        world.update(STEP_MS);
        air = body.grounded() ? 0 : air + STEP_MS / 1000;
        longest = Math.max(longest, air);
        highest = Math.max(highest, (from - body.centerY()) / SIZE);
        assert.ok(body.centerY() > view.y, `${name}, co ${every} kroków: środek masy nad kadrem`);
      }
      assert.ok(longest < 1.8, `${name}, co ${every} kroków: ${longest} s w powietrzu`);
      assert.ok(highest > 0.2 && highest < 1.3, `${name}, co ${every} kroków: ${highest} wielkości nad miejscem startu`);
    }
  }
});

const { dash: DASH } = FIGHT_CONFIG.controls;

/** Szarża z naciągiem (w wielkościach postaci) względem środka masy zawodnika. */
const dashBy = ({ world, body }, pullX, pullY) => world.act(0, { type: 'dash', x: body.centerX() + pullX * SIZE, y: body.centerY() + pullY * SIZE });

test('wystrzał szarży (E13-03): przeciwnie do naciągu, z siłą z jego długości; za krótki naciąg to rezygnacja', () => {
  const out = { x: 7, y: 7, power: 7 };
  const shot = (pullX, pullY, grounded) => (dashVelocity(pullX * SIZE, pullY * SIZE, grounded, SIZE, out) ? [out.x / SIZE, out.y / SIZE, out.power] : null);
  const near = (values, expected) => values.forEach((value, i) => assert.ok(Math.abs(value - expected[i]) < 1e-9, `${values}, oczekiwane ${expected}`));

  assert.equal(shot(-0.9 * DASH.minPull, 0, false), null, 'palec puszczony przy zawodniku');
  assert.deepEqual(out, { x: 7, y: 7, power: 7 }, 'bez wystrzału wynik zostaje bez zmian');
  for (const wrong of [NaN, Infinity]) assert.equal(shot(wrong, 0, false), null);

  // W powietrzu: dokładnie od palca, także w dół.
  near(shot(-DASH.minPull, 0, false), [DASH.minSpeed, 0, 0]);
  assert.ok(Math.abs(out.cost - DASH.minCost) < 1e-9, 'najkrótszy naciąg kosztuje najmniej');
  // Gość mierzy naciąg na swoim obrazie, o ułamek procenta inaczej niż host (E17-04).
  near(shot(-0.985 * DASH.minPull, 0, false), [DASH.minSpeed, 0, 0]);
  assert.ok(Math.abs(out.cost - DASH.minCost) < 1e-9);
  near(shot(DASH.maxPull, 0, false), [-DASH.maxSpeed, 0, 1]);
  assert.equal(out.cost, DASH.maxCost, 'koszt wystrzału idzie razem z prędkością — także dla linii celowania');
  near(shot(0, -3 * DASH.maxPull, false), [0, DASH.maxSpeed, 1]);
  const middle = (DASH.minPull + DASH.maxPull) / 2;
  near(shot(0, middle, false), [0, -(DASH.minSpeed + DASH.maxSpeed) / 2, 0.5]);
  const [x, y] = shot(-0.6, 0.8, false);
  near([x / Math.hypot(x, y), y / Math.hypot(x, y)], [0.6, -0.8]);

  // Na platformie: co najmniej niski łuk, a wystrzał w dół przepada.
  near(shot(-DASH.maxPull, 0, true), [DASH.maxSpeed, -DASH.lift * DASH.maxSpeed, 1]);
  near(shot(0, DASH.maxPull, true), [0, -DASH.maxSpeed, 1]);
  // Palec nad zawodnikiem i z lewej (naciąg długości 1): z wystrzału w dół i w prawo zostaje część w prawo i łuk.
  const speed = DASH.minSpeed + ((DASH.maxSpeed - DASH.minSpeed) * (1 - DASH.minPull)) / (DASH.maxPull - DASH.minPull);
  near(shot(-0.6, -0.8, true).slice(0, 2), [0.6 * speed, -DASH.lift * 0.6 * speed]);
  assert.equal(shot(0, -DASH.maxPull, true), null, 'prosto w platformę wystrzału nie ma');
});

test('szarża wystrzeliwuje całe ciało od palca i sięga dalej niż naładowane stuknięcie', () => {
  for (const [name, fighter] of FIGHTERS) {
    const from = () => {
      const world = createFightWorld([fighter]);
      const [entry] = world.fighters;
      run(world, 0.6); // miejsce startu: do dalszej krawędzi są prawie trzy wielkości postaci
      return { world, ...entry };
    };
    const tapped = from();
    const edge = outermost(fighter, tapped.body, -1);
    tapped.world.act(0, { type: 'tap', x: edge.x - edge.radius - 0.1 * SIZE, y: tapped.body.centerY(), power: 1 });
    const hop = flight(tapped.world, tapped.body).side;

    const weak = from();
    assert.equal(dashBy(weak, -1.001 * DASH.minPull, 0), true, name);
    const short = flight(weak.world, weak.body).side;
    const strong = from();
    assert.equal(dashBy(strong, -DASH.maxPull, 0), true, name);
    assert.equal(strong.controls.dashing(), true);
    const { side: far, rise } = flight(strong.world, strong.body);
    assert.ok(short > 0.8 && short < far, `${name}: najkrótszy naciąg ${short}, pełny ${far}`);
    assert.ok(far > hop + 0.3 && far < 2.2, `${name}: szarża ${far}, naładowane stuknięcie ${hop}`);
    assert.ok(rise < 0.3, `${name}: po platformie leci nisko (${rise})`);
    assert.equal(strong.isOut(), false, name);
    assert.ok(strong.body.grounded() && Math.abs(strong.body.angle()) < 0.18, `${name}: po szarży stoi`);
  }
});

test('wystrzał zastępuje dotychczasowy ruch: spadający zawodnik leci dokładnie tam, gdzie wycelowano', () => {
  const air = () => {
    const world = createFightWorld([stickman]);
    const [entry] = world.fighters;
    entry.body.place(0, -2 * SIZE, 0.4);
    run(world, 0.3);
    // W locie, z obrotem: prędkość w dół i w bok.
    for (let i = 0; i < entry.body.velocities.length; i += 2) entry.body.velocities[i] += 1.5 * SIZE;
    return { world, ...entry };
  };
  const full = air();
  assert.ok(wholeSpeed(full.body)[1] > 1, 'spada');
  assert.equal(dashBy(full, -0.6 * DASH.maxPull, 0.8 * DASH.maxPull), true);
  const [x, y] = wholeSpeed(full.body);
  assert.ok(Math.abs(x - 0.6 * DASH.maxSpeed) < 1e-6 && Math.abs(y + 0.8 * DASH.maxSpeed) < 1e-6, `prędkość po wystrzale: ${x}, ${y}`);

  // Z połową potrzebnej energii: połowa drogi od prędkości, którą miał, do prędkości wystrzału.
  const half = air();
  half.world.act(0, { type: 'tap', x: half.body.centerX(), y: half.body.centerY() - 0.45 * SIZE }); // krótkie stuknięcie z góry
  const left = half.controls.energy();
  const [beforeX, beforeY] = wholeSpeed(half.body);
  assert.equal(dashBy(half, -DASH.maxPull, 0), true);
  const share = left / DASH.maxCost;
  assert.ok(share > 0.4 && share < 0.7);
  const [afterX, afterY] = wholeSpeed(half.body);
  assert.ok(Math.abs(afterX - (beforeX + share * (DASH.maxSpeed - beforeX))) < 1e-6 && Math.abs(afterY - (beforeY - share * beforeY)) < 1e-6, `prędkość ${afterX}, ${afterY}`);
  assert.equal(half.controls.energy(), 0);

  // Bez energii w powietrzu szarży nie ma: nic się nie zmienia i przerwa nie rusza.
  const empty = air();
  for (let i = 0; i < 2; i += 1) empty.world.act(0, { type: 'tap', x: empty.body.centerX(), y: empty.body.centerY() - 0.45 * SIZE, power: 1 });
  assert.equal(empty.controls.energy(), 0);
  const still = [...empty.body.velocities];
  assert.equal(dashBy(empty, -DASH.maxPull, 0), false);
  assert.deepEqual([...empty.body.velocities], still);
  assert.equal(empty.controls.dashWait(), 0);
});

/** Prędkość całego ciała. */
function speedOf({ masses, velocities }) {
  let [mass, x, y] = [0, 0, 0];
  for (let i = 0; i < masses.length; i += 1) {
    mass += masses[i];
    x += masses[i] * velocities[2 * i];
    y += masses[i] * velocities[2 * i + 1];
  }
  return { x: x / mass, y: y / mass };
}

/** Zawodnik leci szybko w bok z pełną energią; seen — gdzie był 0,2 s wcześniej, na obrazie gościa. */
function seenInFlight(fighter) {
  const world = createFightWorld([fighter]);
  const [{ body }] = world.fighters;
  body.place(-200, -400);
  body.launch(5 * SIZE, 0);
  run(world, 0.1);
  const seen = { at: world.time(), x: body.centerX(), y: body.centerY() };
  run(world, 0.2);
  return { world, body, seen };
}

test('spóźnione stuknięcie (E17-04): trafia w zawodnika tam, gdzie gość go widział, i odpycha w tę samą stronę', () => {
  for (const [name, fighter] of FIGHTERS) {
    // Gość stuka z lewej od dołu, tuż przy ciele, które widzi.
    const jump = () => seenInFlight(fighter);
    const { seen } = jump();
    const [dx, dy] = [0.3 * SIZE, -0.3 * SIZE];
    const intent = { type: 'tap', x: seen.x - dx, y: seen.y - dy, power: 0 };
    const missed = jump();
    assert.equal(missed.world.act(0, intent), false, `${name}: bez chwili palec trafia w puste miejsce`);

    const { world, body } = jump();
    const before = speedOf(body);
    assert.equal(world.act(0, { ...intent, seenAt: seen.at }), true, name);
    const after = speedOf(body);
    const [x, y] = [after.x - before.x, after.y - before.y];
    assert.ok(Math.abs(x * dy - y * dx) < 1e-6 * Math.hypot(x, y) * SIZE && x > 0, `${name}: pchnięcie (${x}, ${y})`);
  }
});

test('spóźniona szarża (E17-04) leci tam, gdzie pokazywała linia celowania gościa; chwila bieżąca niczego nie zmienia', () => {
  const shoot = (options) => {
    const { world, body, seen } = seenInFlight(stickman);
    assert.equal(world.act(0, { type: 'dash', x: seen.x - 100, y: seen.y + 160, ...options(seen, world) }), true);
    return speedOf(body);
  };
  const late = shoot((seen) => ({ seenAt: seen.at }));
  assert.ok(Math.abs(late.x * -160 - late.y * 100) < 1e-6 * SIZE * SIZE, `kierunek (${late.x}, ${late.y})`);
  const now = shoot(() => ({}));
  assert.ok(Math.abs(now.x * -160 - now.y * 100) > 0.01 * SIZE * SIZE, 'bez chwili leci gdzie indziej');
  assert.deepEqual(shoot((_, world) => ({ seenAt: world.time() })), now);
  assert.deepEqual(shoot((_, world) => ({ seenAt: world.time() + 5 })), now, 'chwila z przyszłości');
});

test('bez energii szarża z platformy jest słaba, a nie martwa', () => {
  const { weakPush } = FIGHT_CONFIG.controls.energy;
  const world = createFightWorld([stickman], { ...FIGHT_CONFIG, controls: { ...FIGHT_CONFIG.controls, energy: { groundRate: 0, airRate: 0, weakPush } } });
  const figure = { world, ...world.fighters[0] };
  figure.body.place(0, 0);
  run(world, 0.6);
  below(figure);
  below(figure);
  run(world, 3); // ląduje i staje; energia nie wraca
  assert.equal(figure.controls.energy(), 0);
  assert.equal(dashBy(figure, 0, DASH.maxPull), true);
  const speed = -wholeSpeed(figure.body)[1];
  assert.ok(Math.abs(speed / DASH.maxSpeed - weakPush) < 0.05, `słaba szarża w górę: ${speed} wielkości/s`);
  assert.equal(figure.controls.dashWait(), 1, 'przerwa liczy się także po słabej');
});

test('szarża kosztuje dużo i ma przerwę; rezygnacja i odrzucona szarża nie kosztują nic', () => {
  const near = (value, expected) => assert.ok(Math.abs(value - expected) < 1e-9, `${value}, oczekiwane ${expected}`);
  const cost = (pull) => {
    const figure = standing(stickman);
    assert.equal(dashBy(figure, -pull, 0), true);
    return 1 - figure.controls.energy();
  };
  near(cost(DASH.minPull), DASH.minCost);
  near(cost(DASH.maxPull), DASH.maxCost);
  assert.ok(DASH.minCost > FIGHT_CONFIG.controls.tap.minCost && DASH.maxCost > FIGHT_CONFIG.controls.tap.maxCost, 'szarża jest droższa od stuknięcia');

  const figure = standing(stickman);
  const { world, controls } = figure;
  assert.equal(controls.dashWait(), 0);
  assert.equal(dashBy(figure, -0.5 * DASH.minPull, 0), false, 'rezygnacja');
  assert.deepEqual([controls.energy(), controls.dashWait(), controls.dashing()], [1, 0, false]);
  assert.equal(dashBy(figure, 0, DASH.minPull), true, 'w górę');
  assert.equal(controls.dashWait(), 1);
  const left = controls.energy();
  assert.equal(dashBy(figure, -DASH.maxPull, 0), false, 'w przerwie szarży nie ma');
  assert.equal(controls.energy(), left);
  run(world, DASH.cooldownS / 2);
  assert.ok(Math.abs(controls.dashWait() - 0.5) < 0.02, `w połowie przerwy: ${controls.dashWait()}`);
  assert.equal(dashBy(figure, -DASH.maxPull, 0), false);
  run(world, DASH.cooldownS / 2 + 2 * (STEP_MS / 1000));
  assert.equal(controls.dashWait(), 0);
  assert.equal(dashBy(figure, -DASH.maxPull, 0), true, 'po przerwie znowu działa');
  world.reset();
  assert.deepEqual([controls.energy(), controls.dashWait(), controls.dashing()], [1, 0, false], 'nowe ustawienie: szarża gotowa');
});

test('w szarży uderzające są wszystkie ręce i nogi — przez chwilę; szarża rusza tylko własnego zawodnika', (t) => {
  t.mock.method(console, 'warn', () => {});
  const world = createFightWorld([stickman, squat]);
  const [mine, other] = world.fighters;
  run(world, 0.6);
  const still = [...other.body.velocities];
  assert.equal(world.act(0, { type: 'dash', x: mine.body.centerX() - DASH.maxPull * SIZE, y: mine.body.centerY() }), true);
  assert.deepEqual([...other.body.velocities], still);
  assert.deepEqual([mine.controls.dashing(), other.controls.dashing()], [true, false]);
  stickman.chains.forEach(({ strikes }, chain) => assert.equal(mine.controls.striking(chain), strikes));
  squat.chains.forEach((_, chain) => assert.equal(other.controls.striking(chain), false));
  run(world, DASH.strikeS - 2 * (STEP_MS / 1000));
  assert.equal(mine.controls.dashing(), true);
  run(world, 4 * (STEP_MS / 1000));
  assert.equal(mine.controls.dashing(), false);
  assert.ok(stickman.chains.every((_, chain) => !mine.controls.striking(chain)));

  // Obrona w locie i ogłuszenie kończą szarżę jako atak (audyt E13): nie uderza się zza gardy ani wiotkim ciałem.
  for (const stop of ['obrona', 'ogłuszenie']) {
    const flying = standing(stickman);
    assert.equal(dashBy(flying, -1.1 * DASH.minPull, 0), true); // krótki naciąg: zostaje energia na obronę
    assert.equal(flying.controls.dashing(), true, stop);
    if (stop === 'obrona') assert.equal(press(flying), true);
    else flying.body.stun(0.5);
    run(flying.world, STEP_MS / 1000);
    assert.equal(flying.controls.dashing(), false, `${stop} kończy szarżę`);
    assert.ok(stickman.chains.every((_, chain) => !flying.controls.striking(chain)), `${stop}: żadna kończyna nie uderza`);
    assert.equal(flying.controls.dashWait() > 0.9, true, 'przerwa po szarży zostaje');
  }
  const refused = standing(stickman);
  press(refused);
  press(refused, false);
  run(refused.world, GUARD.parryS + 2 * (STEP_MS / 1000));
  assert.equal(below(refused), true);
  assert.equal(press(refused), false, 'w przerwie po obronie naciśnięcie przepada');
  assert.ok(stickman.chains.some((_, chain) => refused.controls.striking(chain)), 'odrzucona obrona nie gasi uderzania');

  // Ogłuszony nie szarżuje, a błędny punkt to wpis do dziennika.
  other.body.stun(0.5);
  assert.equal(world.act(1, { type: 'dash', x: other.body.centerX() + DASH.maxPull * SIZE, y: other.body.centerY() }), false);
  assert.equal(world.act(1, { type: 'dash', x: NaN, y: 0 }), false);
  assert.deepEqual([other.controls.energy(), other.controls.dashWait()], [1, 0]);
});

const { guard: GUARD } = FIGHT_CONFIG.controls;
const STEP_S = STEP_MS / 1000;
const press = ({ world }, down = true) => world.act(0, { type: 'guard', down });

test('cechy (E18-01): skoczny odbija się mocniej za ten sam koszt, a bystry ma dłuższe okno parowania', () => {
  const { spring, parry } = FIGHT_CONFIG.traits.spread;
  const withTrait = (name, level) => ({ ...average(stickman), traits: { ...average(stickman).traits, [name]: level } });
  const [weak, plain, strong] = [0, 0.5, 1].map((jump) => {
    const { world, body, controls } = standing(withTrait('jump', jump));
    assert.equal(world.act(0, { type: 'tap', x: body.centerX(), y: body.centerY() + 0.3 * SIZE, power: 1 }), true);
    return { speed: Math.hypot(...[0, 1].map((axis) => body.masses.reduce((sum, mass, i) => sum + mass * body.velocities[2 * i + axis], 0))), cost: 1 - controls.energy() };
  });
  // Stojące ciało jeszcze trochę pracuje, stąd ułamek procenta zapasu.
  for (const [{ speed }, factor] of [[strong, 1 + spring], [weak, 1 - spring]]) assert.ok(Math.abs(speed / plain.speed - factor) < 0.005, `prędkość ${speed / plain.speed}`);
  assert.deepEqual([weak.cost, strong.cost], [plain.cost, plain.cost]);

  const windowOf = (sight) => {
    const figure = standing(withTrait('sight', sight));
    press(figure);
    press(figure, false);
    let steps = 0;
    for (; figure.controls.guard() === 'parry'; steps += 1) run(figure.world, STEP_S);
    return steps * STEP_S;
  };
  for (const [sight, factor] of [[0, 1 - parry], [0.5, 1], [1, 1 + parry]]) {
    assert.ok(Math.abs(windowOf(sight) - GUARD.parryS * factor) <= STEP_S + 1e-9, `okno ${windowOf(sight)} s`);
  }
});

test('obrona (E13-04): krótkie naciśnięcie otwiera okno parowania, a nietrafione zostawia przerwę', () => {
  const figure = standing(average(stickman));
  const { world, controls } = figure;
  assert.deepEqual([controls.guard(), controls.guardWait()], ['none', 0]);
  assert.equal(press(figure), true);
  assert.equal(controls.guard(), 'parry');
  assert.ok(Math.abs(1 - controls.energy() - GUARD.parryCost) < 1e-9, 'naciśnięcie kosztuje');
  assert.equal(press(figure), false, 'drugie naciśnięcie bez puszczenia nic nie znaczy');
  assert.equal(press(figure, false), true);
  // Palec puścił od razu, a okno trwa do swojego końca.
  run(world, GUARD.parryS - 2 * STEP_S);
  assert.equal(controls.guard(), 'parry');
  run(world, 3 * STEP_S);
  assert.equal(controls.guard(), 'none');
  // Przerwa liczy się od końca okna: obrony nie da się włączyć, a po niej znowu tak.
  assert.ok(controls.guardWait() > 0.9, `przerwa po oknie: ${controls.guardWait()}`);
  const left = controls.energy();
  assert.equal(press(figure), false);
  assert.ok(controls.energy() >= left, 'odrzucone naciśnięcie nic nie kosztuje');
  run(world, GUARD.recoverS / 2);
  assert.ok(Math.abs(controls.guardWait() - 0.5) < 0.05);
  assert.equal(press(figure), false);
  run(world, GUARD.recoverS / 2 + 2 * STEP_S);
  assert.equal(controls.guardWait(), 0);
  assert.equal(press(figure), true);
  assert.equal(press(figure, false), true);
  assert.equal(press(figure, false), false, 'puszczenie bez naciśnięcia nic nie znaczy');
});

test('przytrzymana obrona to blok: zabiera energię i ruch, a bez energii pęka', () => {
  const figure = standing(stickman);
  const { world, body, controls } = figure;
  press(figure);
  run(world, GUARD.parryS + 2 * STEP_S);
  assert.equal(controls.guard(), 'block');
  const from = controls.energy();
  assert.ok(Math.abs(1 - from - GUARD.parryCost - 2 * STEP_S * GUARD.blockDrain) < 0.01, 'w oknie parowania energia stoi, w bloku ubywa');
  run(world, 0.5);
  assert.ok(Math.abs(from - controls.energy() - 0.5 * GUARD.blockDrain) < 0.01, `blok przez 0,5 s: ${from} → ${controls.energy()}`);

  // Ruch: ani stuknięcie, ani szarża — w bloku i w oknie parowania.
  const still = [...body.velocities];
  const level = controls.energy();
  assert.equal(below(figure), false);
  assert.equal(dashBy(figure, -DASH.maxPull, 0), false);
  assert.deepEqual([...body.velocities], still);
  assert.deepEqual([controls.energy(), controls.dashWait()], [level, 0]);
  const parrying = standing(stickman);
  press(parrying);
  assert.equal(below(parrying), false, 'w oknie parowania też');

  // Puszczony blok zostawia przerwę, a potem zawodnik znowu się rusza.
  assert.equal(press(figure, false), true);
  assert.deepEqual([controls.guard(), controls.guardWait()], ['none', 1]);
  assert.equal(below(figure), true);

  // Blok trzymany do końca energii pęka sam; późniejsze puszczenie przycisku nic już nie zmienia.
  const stubborn = standing(stickman);
  press(stubborn);
  run(stubborn.world, GUARD.parryS + (1 - GUARD.parryCost) / GUARD.blockDrain - 0.1);
  assert.equal(stubborn.controls.guard(), 'block');
  run(stubborn.world, 0.2);
  assert.equal(stubborn.controls.guard(), 'none');
  assert.ok(stubborn.controls.guardWait() > 0.7 && stubborn.controls.energy() < 0.2);
  assert.equal(press(stubborn, false), false);
  assert.equal(press(stubborn), false, 'przerwa po pękniętym bloku i za mało energii');
});

test('sparowany cios kasuje przerwę; zgłoszenie poza oknem parowania nic nie znaczy', () => {
  // Krótkie naciśnięcie, cios w oknie (zgłasza go E14), palec już puszczony.
  const tapped = standing(stickman);
  assert.equal(tapped.controls.parried(), false, 'bez obrony');
  press(tapped);
  press(tapped, false);
  run(tapped.world, GUARD.parryS / 2);
  assert.equal(tapped.controls.parried(), true);
  run(tapped.world, GUARD.parryS);
  assert.deepEqual([tapped.controls.guard(), tapped.controls.guardWait()], ['none', 0]);
  assert.equal(press(tapped), true, 'po udanym parowaniu obrona jest od razu gotowa');

  // Przytrzymane: po sparowaniu blok trwa dalej, a puszczenie nie zostawia przerwy.
  const held = standing(stickman);
  press(held);
  assert.equal(held.controls.parried(), true);
  run(held.world, GUARD.parryS + 0.1);
  assert.equal(held.controls.guard(), 'block');
  assert.equal(held.controls.parried(), false, 'w bloku okno jest już zamknięte');
  press(held, false);
  assert.equal(held.controls.guardWait(), 0);
});

test('obrona: ogłuszony ją traci, bez energii jej nie ma, a błędny stan przycisku to wpis do dziennika', (t) => {
  const warnings = t.mock.method(console, 'warn', () => {});
  const figure = standing(stickman);
  const { world, body, controls } = figure;
  press(figure);
  run(world, GUARD.parryS + 0.1);
  body.stun(0.3);
  run(world, STEP_S);
  assert.equal(controls.guard(), 'none');
  assert.equal(press(figure), false, 'ogłuszony nie włącza obrony');
  assert.equal(press(figure, false), false, 'przycisk puszczony po utracie obrony');
  run(world, 0.4);
  assert.equal(controls.guardWait(), 0, 'ogłuszenie nie zostawia przerwy');
  assert.equal(press(figure), true);
  world.reset();
  assert.deepEqual([controls.guard(), controls.guardWait(), controls.energy()], ['none', 0, 1]);

  // Za mało energii na naciśnięcie.
  const tired = standing(stickman);
  below(tired);
  below(tired);
  assert.ok(tired.controls.energy() < GUARD.parryCost);
  assert.equal(press(tired), false);
  assert.equal(tired.controls.guard(), 'none');

  const before = warnings.mock.callCount();
  for (const down of [undefined, 1, 'true', null]) assert.equal(world.act(0, { type: 'guard', down }), false, String(down));
  assert.ok(warnings.mock.callCount() > before);
  assert.equal(controls.guard(), 'none');
});

test('marsz (E16-08): idzie, dopóki drążek jest wychylony, i sam staje; obrona i ogłuszenie go wstrzymują', (t) => {
  const { speed } = FIGHT_CONFIG.controls.walk;
  const walk = (world, x) => world.act(0, { type: 'walk', x });
  const travel = (figure, seconds) => {
    const from = figure.body.centerX();
    run(figure.world, seconds);
    return (figure.body.centerX() - from) / SIZE;
  };
  for (const [name, fighter] of FIGHTERS) {
    for (const side of [-1, 1]) {
      const figure = standing(fighter);
      assert.equal(walk(figure.world, side), true);
      travel(figure, 0.4); // rozpęd
      const way = side * travel(figure, 0.6);
      assert.ok(Math.abs(way / (0.6 * speed) - 1) < 0.15, `${name}: ${way / 0.6} wielkości/s`);
      assert.ok(Math.abs(figure.body.angle()) < 0.2, `${name}: idzie prosto`);
      assert.equal(figure.controls.striking(figure.fighter.chains.findIndex((chain) => chain.strikes)), false, 'marsz nie rani');
      assert.equal(figure.controls.energy(), 1, 'marsz nic nie kosztuje');
      walk(figure.world, 0);
      assert.ok(Math.abs(travel(figure, 0.6)) < 0.4, `${name}: staje`);
      assert.ok(Math.abs(travel(figure, 0.3)) < 0.02, `${name}: stoi`);
    }
  }

  // Pół wychylenia to pół prędkości, a wartości spoza zakresu są przycinane.
  const half = standing(stickman);
  walk(half.world, 0.5);
  travel(half, 0.4);
  assert.ok(Math.abs(travel(half, 0.5) / (0.25 * speed) - 1) < 0.2);
  walk(half.world, -40);
  travel(half, 0.4);
  assert.ok(travel(half, 0.3) > -0.33 * speed);

  // Obrona zatrzymuje, a po jej puszczeniu idzie dalej bez nowego zamiaru. Tak samo po ogłuszeniu.
  const guarded = standing(stickman);
  guarded.body.place(-1.5 * SIZE, 0);
  walk(guarded.world, 1);
  run(guarded.world, 0.4);
  press(guarded);
  run(guarded.world, 0.5);
  assert.ok(Math.abs(travel(guarded, 0.3)) < 0.05, 'w obronie stoi');
  press(guarded, false);
  run(guarded.world, 0.4);
  assert.ok(travel(guarded, 0.3) > 0.2 * speed, 'po obronie idzie dalej');
  guarded.world.reset();
  assert.ok(Math.abs(travel(guarded, 0.4)) < 0.05, 'reset kończy marsz');

  t.mock.method(console, 'warn', () => {});
  for (const x of [undefined, NaN, '1', null]) assert.equal(walk(guarded.world, x), false, String(x));
});

test('marsz (E16-08) nie daje przewagi: nie dodaje się do skoku i nie spycha przeciwnika', () => {
  const jump = (walking) => {
    const world = createFightWorld([stickman]);
    const [entry] = world.fighters;
    entry.body.place(-1.7 * SIZE, 0);
    run(world, 0.4);
    if (walking) world.act(0, { type: 'walk', x: 1 });
    run(world, 0.4);
    const from = entry.body.centerX();
    world.act(0, { type: 'tap', x: from - 0.25 * SIZE, y: entry.body.centerY() + 0.1 * SIZE, power: 1 });
    let steps = 0;
    do {
      world.update(STEP_MS);
      steps += 1;
    } while (steps < 10 || !entry.body.grounded());
    return (entry.body.centerX() - from) / SIZE;
  };
  const [still, moving] = [jump(false), jump(true)];
  assert.ok(Math.abs(moving - still) < 0.1, `z miejsca ${still}, z marszu ${moving}`);

  for (const [first, second] of [[stickman, squat], [squat, stickman], [stickman, noArms]]) {
    const world = createFightWorld([first, second]);
    const [walker, foe] = world.fighters;
    foe.body.place(0.3 * SIZE, 0);
    run(world, 0.3);
    const from = foe.body.centerX();
    world.act(0, { type: 'walk', x: 1 });
    run(world, 3);
    assert.ok(walker.body.centerX() > world.arena.starts[0].x + 0.3 * SIZE, 'doszedł do przeciwnika');
    assert.ok(Math.abs(foe.body.centerX() - from) < 0.2 * SIZE, `zepchnięty o ${(foe.body.centerX() - from) / SIZE}`);
  }
});

test('błędny zamiar nic nie zmienia i zostawia wpis w dzienniku', (t) => {
  const warnings = t.mock.method(console, 'warn', () => {});
  const { world, body } = standing(stickman);
  const before = [...body.velocities];
  const [x, y] = [body.centerX(), body.centerY() + 0.3 * SIZE];
  // Typ, którego nie da się zamienić na napis (możliwy w danych z sieci), też kończy się wpisem, a nie wyjątkiem.
  const wrong = [null, undefined, 'tap', 7, {}, { type: 'jump', x, y }, { type: { toString: 1 }, x, y }, { type: Symbol('tap'), x, y }, { type: 'tap', x: NaN, y }, { type: 'tap', x, y: Infinity }, { type: 'tap', y }, { type: 'tap', x, y, power: '1' }, { type: 'tap', x, y, power: NaN }];
  for (const intent of wrong) assert.equal(world.act(0, intent), false, JSON.stringify(intent));
  for (const index of [1, -1, 'length', undefined, { toString: 1 }]) assert.equal(world.act(index, { type: 'tap', x, y }), false, `zawodnik ${typeof index}`);
  // Zmienny nieznany typ to wciąż jeden wpis: treść typu do dziennika nie trafia.
  const logged = warnings.mock.callCount();
  for (const type of ['a', 'b', 'c']) world.act(0, { type, x, y });
  assert.equal(warnings.mock.callCount(), logged, 'dziennik nie rośnie z każdym nowym typem');
  assert.deepEqual([...body.velocities], before);
  assert.ok(warnings.mock.callCount() >= 4, 'obiekt, typ, dane i numer zawodnika — każdy błąd ma swój wpis');
});
