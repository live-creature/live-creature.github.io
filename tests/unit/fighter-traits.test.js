// Testy cech z rysunku (E18-01, D-27): liczą się proporcje, a nie wielkość rysunku ani ilość tuszu; każda część daje swoją
// cechę; masa zależy tylko od wagi; głowa bije wtedy, gdy wystaje przed kończyny.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FIGHT_CONFIG } from '../../src/fight/fight-config.js';
import { drawingOf, FIGHTER_DRAWINGS, line, oval } from '../../src/fight/fighter-drawings.js';
import { parseFighter, parseSketch } from '../../src/fight/fighter-parser.js';
import { factorOf, strikingParts, TRAIT_NAMES, withTraits } from '../../src/fight/fighter-traits.js';
import { ROSTER_NAMES } from '../../src/fight/roster-names.js';
import { rosterFighter } from '../../src/fight/roster.js';
import { TRAIT_BARS } from '../../src/ui/trait-bars.js';

const { traits: TRAITS, body: BODY } = FIGHT_CONFIG;
const near = (value, wanted, margin, what) => assert.ok(Math.abs(value - wanted) <= margin, `${what}: ${value} zamiast ${wanted}`);

/** Patyczak, w którym każdą część da się zmienić; k — skala całego rysunku na kartce. */
function figure({ k = 1, head = 85, arm = 240, leg = 360, belly = 0, extra = [] } = {}) {
  const at = (...points) => points.map((value) => 500 + (value - 500) * k);
  return drawingOf(
    ['head', oval(...at(500, 345 - head), head * k)],
    ['spine', line(...at(500, 345, 500, 760))],
    ...(belly > 0 ? [['body', oval(...at(500, 550), belly * k)]] : []),
    ['arm', line(...at(500, 430, 500 - arm, 430 + arm))],
    ['arm', line(...at(500, 430, 500 + arm, 430 + arm))],
    ['leg', line(...at(500, 760, 400, 760 + leg))],
    ['leg', line(...at(500, 760, 600, 760 + leg))],
    ...extra,
  );
}
const fighterOf = (options) => parseFighter(figure(options)).fighter;

test('cechy są proporcjami 0…1: ten sam zawodnik na jednej trzeciej kartki ma je prawie te same', () => {
  const [big, small] = [fighterOf(), fighterOf({ k: 0.34 })];
  assert.deepEqual(Object.keys(big.traits).sort(), [...TRAIT_NAMES].sort());
  for (const name of TRAIT_NAMES) {
    assert.ok(big.traits[name] > 0 && big.traits[name] < 1, `${name}: ${big.traits[name]}`);
    // Kreska ma stałą grubość, więc na małym rysunku jest względnie grubsza i trochę zmienia zasięg.
    near(small.traits[name], big.traits[name], 0.1, name);
  }
  assert.ok(Object.isFrozen(big.traits));
  assert.equal(small.size, big.size);
  near(small.mass, big.mass, 1, 'masa');
});

test('kartka pokazuje każdą cechę, w tej samej kolejności', () => {
  assert.deepEqual(Object.keys(TRAIT_BARS), [...TRAIT_NAMES]);
});

test('każda część daje swoją cechę: większa głowa — wzrok, dłuższe nogi — skoczność, brzuch — wagę, dłuższe ręce — zasięg', () => {
  const plain = fighterOf().traits;
  for (const [change, name] of [[{ head: 150 }, 'sight'], [{ leg: 560 }, 'jump'], [{ belly: 150 }, 'weight'], [{ arm: 340 }, 'reach']]) {
    assert.ok(fighterOf(change).traits[name] > plain[name] + 0.1, `${name}: ${fighterOf(change).traits[name]} przy ${plain[name]}`);
  }
  // Udziałów jest zawsze sto procent, więc więcej jednej cechy to mniej innych, a długa ręka bije słabiej.
  for (const change of [{ head: 150 }, { belly: 150 }]) assert.ok(fighterOf(change).traits.jump < plain.jump - 0.05);
  assert.ok(fighterOf({ arm: 340 }).traits.power < plain.power - 0.05);
  // Zasięg to wyprzedzenie reszty ciała: te same ręce obok szerokiego brzucha sięgają mniej.
  assert.ok(fighterOf({ belly: 150 }).traits.reach < plain.reach - 0.05);
});

test('siła: ręce pogrubione drugą kreską biją mocniej, a druga para rąk nie daje jej za darmo', () => {
  const plain = fighterOf().traits.power;
  const twice = [['arm', line(500, 448, 280, 668)], ['arm', line(500, 448, 720, 668)]];
  assert.ok(fighterOf({ extra: twice }).traits.power > plain + 0.02, 'grubsze ręce');
  const second = [['arm', line(500, 520, 300, 720)], ['arm', line(500, 520, 700, 720)]];
  assert.ok(fighterOf({ extra: second }).traits.power < plain + 0.02, 'druga para rąk');
});

test('siła: wysoka postać na długich nogach bije mocniej niż niska — za to, że częściej się przewraca (E18-02)', () => {
  const [low, plain, tall] = [{ leg: 160 }, {}, { leg: 560 }].map((options) => fighterOf(options).traits.power);
  assert.ok(low < plain - 0.04 && plain < tall - 0.04, `siła ${[low, plain, tall]}`);
});

test('masa zależy tylko od wagi, a nie od ilości tuszu, i rozkłada się między węzły tak jak tusz', () => {
  for (const drawing of Object.values(FIGHTER_DRAWINGS)) {
    const { fighter } = parseFighter(drawing);
    if (fighter === null) continue;
    near(fighter.mass, BODY.figureMass * (1 + TRAITS.spread.mass * (2 * fighter.traits.weight - 1)), 1e-9, 'masa');
    near(fighter.chains.flatMap(({ masses }) => masses).reduce((sum, mass) => sum + mass, 0), fighter.mass, 1e-9, 'suma mas');
  }
  // Ponowne liczenie niczego nie zmienia: tak robi gość z opisem odebranym od hosta.
  const fighter = fighterOf();
  const again = withTraits(fighter);
  assert.deepEqual(TRAIT_NAMES.map((name) => again.traits[name].toFixed(12)), TRAIT_NAMES.map((name) => fighter.traits[name].toFixed(12)));
});

test('głowa bije, gdy z przodu wystaje przed wszystkie części, które ranią (E18-02)', () => {
  const part = (role, x, strikes) => ({ role, strikes, nodes: [0, 0, x / 2, 0, x, 0], radii: [5, 5, 5] });
  const spine = part('spine', 0);
  assert.deepEqual(strikingParts([spine, part('head', 90), part('arm', 60), part('leg', -120)], 1), [false, true, true, true]);
  assert.deepEqual(strikingParts([spine, part('head', 90), part('arm', 60), part('leg', -120)], -1), [false, false, true, true], 'patrzy w drugą stronę');
  assert.deepEqual(strikingParts([spine, part('head', 90), part('head', 10), part('arm', 60)], 1), [false, true, true, true], 'wszystkie głowy');
  assert.deepEqual(strikingParts([spine, part('head', 90), part('tail', 100, true), part('wing', 200)], 1), [false, false, true, false], 'ogon rani, skrzydło nie');
  const bites = (name) => parseFighter(FIGHTER_DRAWINGS[name]).fighter.chains.some(({ role, strikes }) => role === 'head' && strikes);
  assert.deepEqual([bites('stickman'), bites('squat'), bites('dragon')], [false, false, true]);
});

test('szkic: cechy są od pierwszej kreski kręgosłupa, bez dzielenia przez zero', () => {
  const sketch = (...strokes) => parseSketch(drawingOf(...strokes)).fighter.traits;
  assert.deepEqual({ ...sketch(['spine', line(500, 345, 500, 760)]) }, { reach: 0, power: 0, weight: 1, jump: 0, sight: 0 });
  const withLeg = sketch(['spine', line(500, 345, 500, 760)], ['leg', line(500, 760, 400, 1120)]);
  assert.ok(Object.values(withLeg).every((value) => value >= 0 && value <= 1));
  assert.ok(withLeg.jump > 0 && withLeg.power > 0);
});

test('mnożniki: pasek w połowie niczego nie zmienia, a pusty i pełny dochodzą do ustawionych granic', () => {
  const traits = (level) => Object.fromEntries(TRAIT_NAMES.map((name) => [name, level]));
  for (const [effect, spread] of Object.entries(TRAITS.spread)) {
    assert.equal(factorOf(traits(0.5), effect), 1, effect);
    near(factorOf(traits(0), effect), 1 - spread, 1e-12, effect);
    near(factorOf(traits(1), effect), 1 + spread, 1e-12, effect);
  }
});

test('gotowi zawodnicy też mają cechy, a skrzydła nie liczą się do żadnej', () => {
  for (const name of ROSTER_NAMES) {
    const { traits, mass } = rosterFighter(name);
    assert.ok(TRAIT_NAMES.every((trait) => traits[trait] > 0 && traits[trait] <= 1), `${name}: ${JSON.stringify(traits)}`);
    near(mass, BODY.figureMass, BODY.figureMass * TRAITS.spread.mass, name);
  }
  const dragon = rosterFighter('dragon');
  const plucked = withTraits({ ...dragon, chains: dragon.chains.map((chain) => (chain.role === 'wing' ? { ...chain, masses: chain.masses.map((mass) => 3 * mass) } : chain)) });
  for (const name of TRAIT_NAMES) near(plucked.traits[name], dragon.traits[name], 1e-9, name);
});
