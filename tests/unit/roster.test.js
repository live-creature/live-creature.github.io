// Testy gotowych zawodników (E16-05, D-35): opis z danych to zwykły zawodnik K-5, który stoi, walczy i wstaje.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FIGHT_CONFIG } from '../../src/fight/fight-config.js';
import { createFightWorld } from '../../src/fight/fight-world.js';
import { createFighterBody, gravityOf } from '../../src/fight/fighter-body.js';
import { parseFighter } from '../../src/fight/fighter-parser.js';
import { createFighterSkin } from '../../src/fight/fighter-skin.js';
import { ROSTER_NAMES } from '../../src/fight/roster-names.js';
import { buildFighter, rosterFighter } from '../../src/fight/roster.js';
import { ROSTER_DATA } from '../../src/fight/roster-data.js';
import { measureBody } from './body-measure.js';
import { FIGHTER_DRAWINGS } from '../../src/fight/fighter-drawings.js';

const SIZE = FIGHT_CONFIG.arena.fighterSize;
const fighters = ROSTER_NAMES.map(rosterFighter);

test('lista nazw do wyboru; nieznana nazwa, np. z sieci, daje null, a ta sama — ten sam opis', () => {
  assert.deepEqual([...ROSTER_NAMES].sort(), ROSTER_DATA.map(({ name }) => name).sort(), 'lista w roster-names.js zna każdego z danych');
  for (const wrong of ['', 'toString', 'HYDRA', undefined, null, 3, {}]) assert.equal(rosterFighter(wrong), null);
  assert.equal(rosterFighter('hydra'), rosterFighter('hydra'));
});

test('opis ma kształt K-5: te same pola co narysowany, a do tego nazwa; pyskami biją smok i hydra, bo nie mają rąk', () => {
  const drawn = parseFighter(FIGHTER_DRAWINGS.stickman).fighter;
  for (const fighter of fighters) {
    const { chains: given } = ROSTER_DATA.find(({ name }) => name === fighter.name);
    const front = (matches) => Math.max(...fighter.chains.filter(matches).flatMap(({ nodes, radii }) => radii.map((radius, k) => nodes[2 * k] + radius)));
    const hasFrontHead = front(({ role }) => role === 'head') > front((_, i) => given[i].strikes); // przeciwnik dotyka jej pierwszej
    assert.deepEqual(Object.keys(fighter).filter((key) => key !== 'name').sort(), Object.keys(drawn).sort());
    assert.equal(fighter.facing, 1, 'każdy patrzy w prawo');
    assert.equal(fighter.chains[0].role, 'spine');
    assert.ok(Math.abs(fighter.mass - fighter.chains.reduce((sum, { masses }) => sum + masses.reduce((x, y) => x + y, 0), 0)) < 1e-6);
    fighter.chains.forEach((chain, i) => {
      const count = chain.nodes.length / 2;
      assert.ok(count >= 3 && chain.masses.length === count && chain.radii.length === count, `${fighter.name}, część ${i}`);
      assert.ok(chain.parent === null ? i === 0 : chain.parent < i);
      assert.deepEqual(Object.keys(drawn.chains[0]).filter((key) => !(key in chain)), []);
      for (const { points, pins } of chain.strokes) assert.equal(points.length, pins.length);
      assert.equal(chain.strikes, given[i].strikes || (hasFrontHead && chain.role === 'head'), `${fighter.name}, ${chain.role}`);
      if (chain.role === 'wing' || chain.role === 'spine') assert.equal(chain.strikes, false, chain.role);
    });
    assert.equal(fighter.chains.flatMap(({ eyes }) => eyes).length > 0, true, 'ma oczy');
    // Ogon jest za ciałem, a nie od strony przeciwnika: hydra stała kiedyś tyłem i pyskami nie sięgała.
    const middle = ({ nodes }) => nodes.reduce((sum, value, i) => sum + (i % 2 === 0 ? value : 0), 0) / (nodes.length / 2);
    for (const tail of fighter.chains.filter(({ role, strikes }) => role === 'tail' && strikes)) assert.ok(middle(tail) < middle(fighter.chains[0]), fighter.name);
  }
  for (const name of ['dragon', 'hydra']) {
    for (const { role, strikes } of rosterFighter(name).chains) assert.ok(role !== 'head' || strikes, name);
  }
});

test('w pozie z rysunku skóra odtwarza każdą kreskę, a wielkość i podłoże zgadzają się z danymi', () => {
  fighters.forEach((fighter, index) => {
    const skin = createFighterSkin(fighter);
    skin.pose();
    const strokes = fighter.chains.flatMap((chain) => chain.strokes);
    let worst = 0;
    skin.strokes.forEach(({ points }, i) => points.forEach((value, k) => (worst = Math.max(worst, Math.abs(value - strokes[i].points[k])))));
    assert.ok(worst < 0.05, `${fighter.name}: ${worst}`);
    // Wielkość (D-40) liczy się bez skrzydeł.
    const box = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
    let ground = -Infinity;
    for (const { role, strokes: own } of fighter.chains) {
      for (const { points, lineWidth } of own) {
        for (let i = 0; i < points.length; i += 2) {
          if (role !== 'wing') {
            box.minX = Math.min(box.minX, points[i]);
            box.maxX = Math.max(box.maxX, points[i]);
            box.minY = Math.min(box.minY, points[i + 1]);
            box.maxY = Math.max(box.maxY, points[i + 1]);
          }
          if (role === 'leg') ground = Math.max(ground, points[i + 1] + lineWidth / 2);
        }
      }
    }
    assert.ok(Math.abs(Math.hypot(box.maxX - box.minX, box.maxY - box.minY) - fighter.size) < 0.03 * fighter.size, fighter.name);
    assert.equal(fighter.size, ROSTER_DATA.find(({ name }) => name === ROSTER_NAMES[index]).size);
    assert.ok(Math.abs(ground) < 2, `${fighter.name} stoi na podłożu: ${ground}`);
  });
});

test('masa i cechy z obrysu części, a nie z ilości tuszu: gęściej narysowana część nic nie zmienia', () => {
  for (const data of ROSTER_DATA) {
    const plain = rosterFighter(data.name);
    data.chains.forEach(({ role }, dense) => {
      const { chains, traits } = buildFighter({ ...data, chains: data.chains.map((chain, i) => (i === dense ? { ...chain, strokes: [...chain.strokes, ...chain.strokes] } : chain)) });
      assert.deepEqual(traits, plain.traits, `${data.name}: ${role}`);
      assert.deepEqual(chains.map(({ masses }) => masses), plain.chains.map(({ masses }) => masses), `${data.name}: ${role}`);
    });
  }
});

test('dodatek z mapy (boost) podnosi wskazane cechy najwyżej do pełnego paska, a reszty nie rusza', () => {
  const { boost, ...bare } = ROSTER_DATA.find(({ name }) => name === 'hydra');
  const plain = buildFighter(bare);
  assert.ok(boost.power > 0 && Object.keys(boost).every((name) => name in plain.traits), 'nazwy cech z fighter-traits.js');
  assert.deepEqual(rosterFighter('hydra').traits, { ...plain.traits, power: plain.traits.power + boost.power });
  assert.equal(rosterFighter('hydra').mass, plain.mass);
  assert.equal(buildFighter({ ...bare, boost: { power: 5 } }).traits.power, 1);
});

test('skrzydła: słabsza grawitacja, podparcie końcami błony, a przeciwnik przez nie przechodzi', () => {
  const { body, wings: { gravity: wingGravity } } = FIGHT_CONFIG.motion;
  for (const fighter of fighters) {
    const wings = fighter.chains.filter(({ role }) => role === 'wing');
    assert.equal(gravityOf(fighter), wings.length > 0 ? wingGravity : body.gravity, fighter.name);
    for (const { supports } of wings) assert.ok(supports.length > 0 && supports.every(({ s, radius }) => s >= 0 && s <= 1 && radius > 0));
  }
  assert.ok(wingGravity < body.gravity);
  // Najdalszy koniec skrzydła hydry leży przy przeciwniku, a ten stoi nieruszony.
  const hydra = rosterFighter('hydra');
  const reach = (fighter, isSeen) => Math.max(...fighter.chains.filter(isSeen).flatMap(({ nodes, radii }) => radii.map((radius, i) => Math.abs(nodes[2 * i]) + radius)));
  const solid = reach(hydra, ({ role }) => role !== 'wing');
  assert.ok(reach(hydra, ({ role }) => role === 'wing') > solid, 'skrzydła sięgają dalej niż ciało');
  const world = createFightWorld([hydra, parseFighter(FIGHTER_DRAWINGS.stickman).fighter]);
  const [a, b] = world.fighters.map((entry) => entry.body);
  const gap = solid + 0.5 * SIZE;
  a.place(-gap / 2, 0);
  b.place(gap / 2, 0);
  const from = b.centerX();
  for (let i = 0; i < 100; i += 1) world.update(8);
  assert.ok(Math.abs(b.centerX() - from) < 0.02 * SIZE, `przesunięty o ${b.centerX() - from}`);
});

test('leżący na plecach skrzydlaty wstaje na platformie: nie toczy się po skrzydłach za krawędź (pomiar E16-05)', () => {
  for (const name of ['hydra', 'dragon']) {
    const fighter = rosterFighter(name);
    for (const degrees of [-180, -170, -150, 150, 170]) {
      const world = createFightWorld([fighter]);
      const { body, isOut } = world.fighters[0];
      const measure = measureBody(fighter, body);
      body.place(0, 0, (degrees * Math.PI) / 180);
      body.place(0, -measure.depth() * fighter.size, (degrees * Math.PI) / 180);
      let deepest = 0;
      for (let i = 0; i < 400; i += 1) {
        world.update(8);
        deepest = Math.max(deepest, measure.boneDepth(world.arena.platform));
      }
      assert.ok(!isOut() && body.grounded() && Math.abs(body.angle()) < 0.12, `${name} z ${degrees}°: ${body.angle()}`);
      assert.ok(deepest < 0.005, `${name}: kość w platformie na ${deepest}`);
    }
  }
});

test('gotowy zawodnik stoi, po ogłuszeniu wstaje i zachowuje kształt', () => {
  for (const fighter of fighters) {
    const body = createFighterBody(fighter);
    body.setGround({ y: 0 });
    const measure = measureBody(fighter, body);
    const run = (seconds) => {
      for (let i = 0; i < (1000 * seconds) / body.stepMs; i += 1) body.step();
    };
    run(2);
    assert.ok(body.grounded() && Math.abs(body.angle()) < 0.12 && measure.fastest() < 0.05, `${fighter.name} stoi: ${body.angle()}`);
    body.launch(1.5 * fighter.size, -1.5 * fighter.size);
    body.stun(1);
    run(6);
    assert.ok(body.grounded() && Math.abs(body.angle()) < 0.12, `${fighter.name} wstał: ${body.angle()}`);
    assert.ok(measure.deformation() < 0.03 && measure.stretch() < 0.08 && measure.jointGap() < 0.01, `${fighter.name}: ${measure.deformation()} ${measure.stretch()} ${measure.jointGap()}`);
  }
});
