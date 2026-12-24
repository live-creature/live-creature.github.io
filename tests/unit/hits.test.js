// Testy ciosów i życia (E14-03): obrażenia z prędkości, progi i mnożniki, jeden cios na działanie, obaj naraz; skutki —
// odrzut, ogłuszenie, zatrzymanie walki — oraz blok i parowanie. Najpierw same reguły na udawanym sterowaniu i ciele,
// potem prawdziwe zderzenia w świecie walki.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CREATURE_CONFIG } from '../../src/creature/creature-config.js';
import { FIGHT_CONFIG } from '../../src/fight/fight-config.js';
import { createFightWorld } from '../../src/fight/fight-world.js';
import { parseFighter } from '../../src/fight/fighter-parser.js';
import { createFighterSkin } from '../../src/fight/fighter-skin.js';
import { createHits, hitDamage } from '../../src/fight/hits.js';
import { FIGHTER_DRAWINGS } from '../../src/fight/fighter-drawings.js';
import { average } from './body-measure.js';

const { hits: HITS } = FIGHT_CONFIG;
const STEP_MS = CREATURE_CONFIG.physics.stepMs;
const SIZE = FIGHT_CONFIG.arena.fighterSize;
// Cechy z rysunku mają własne testy niżej, a reguły sprawdzają zawodnicy przeciętni.
const { stickman, squat, dragon, noArms, longArms } = Object.fromEntries(
  ['stickman', 'squat', 'dragon', 'noArms', 'longArms'].map((name) => [name, average(parseFighter(FIGHTER_DRAWINGS[name]).fighter)]),
);
const near = (value, wanted, message) => assert.ok(Math.abs(value - wanted) < 1e-9, `${message}: ${value} zamiast ${wanted}`);

const [SPINE, HEAD, ARM, LEG] = [0, 1, 2, 3];
/**
 * Same reguły: zawodnicy z czterech części, sterowanie i ciało ustawiane w teście. Pierwszy stoi z lewej.
 * @param {object[]} [changes] czym każdy z nich różni się od przeciętnego: size, traits i bites — głowa zadaje ciosy
 */
function rules(changes = [{}, {}]) {
  const chainsOf = (bites = false) => [{ role: 'spine', strikes: false }, { role: 'head', strikes: bites }, { role: 'arm', strikes: true }, { role: 'leg', strikes: true }];
  const states = [0, 1].map((i) => ({ attack: 0, active: false, dashing: false, guard: 'none', guardReady: true, parried: 0, x: i * 300, y: -200, grounded: true, stun: 0, launch: null, velocities: new Float64Array(4) }));
  const entries = states.map((state, i) => ({
    fighter: { size: changes[i].size ?? SIZE, chains: chainsOf(changes[i].bites), traits: { ...average({}).traits, ...changes[i].traits } },
    controls: {
      striking: (chain) => state.active && (chain >= ARM || (chain === HEAD && changes[states.indexOf(state)].bites === true)),
      dashing: () => state.dashing,
      attack: () => state.attack,
      guard: () => state.guard,
      guardReady: () => state.guardReady && state.guard === 'none',
      parried: () => (state.parried += 1) > 0,
    },
    body: {
      velocities: state.velocities,
      centerX: () => state.x,
      centerY: () => state.y,
      grounded: () => state.grounded,
      launch: (x, y) => (state.launch = [x / SIZE, y / SIZE]),
      stun: (seconds) => (state.stun = Math.max(state.stun, seconds)),
      knockOut: () => (state.stun = Infinity),
      wake: () => (state.stun = 0),
      isStunned: () => state.stun > 0,
    },
  }));
  const events = [];
  const hits = createHits(entries, (event) => events.push(event));
  /** Nowe działanie zawodnika. */
  const attack = (who, dashing = false) => Object.assign(states[who], { attack: states[who].attack + 1, active: true, dashing });
  return { hits, events, states, attack, touch: (a, b, speed) => hits.touch(a, b, speed * SIZE, 10, -20) };
}

test('obrażenia rosną z prędkością od progu do granicy, a głowa i szarża je mnożą', () => {
  assert.equal(hitDamage(HITS.minSpeed - 1e-6, 10), 0, 'poniżej progu dotyk nie rani, choćby najmocniejszy');
  for (const wrong of [0, -2, NaN]) assert.equal(hitDamage(wrong), 0);
  let last = 0;
  for (let speed = HITS.minSpeed; speed < 6; speed += 0.1) {
    const damage = hitDamage(speed);
    assert.ok(damage > last, `prędkość ${speed}`);
    last = damage;
  }
  near(hitDamage(2, 1.5), 1.5 * hitDamage(2), 'mnożnik');
  assert.equal(hitDamage(100), HITS.maxDamage);
  const blow = (part, dashing) => {
    const { hits, attack, touch } = rules();
    attack(0, dashing);
    touch(ARM, part, 2);
    hits.step(1);
    return 1 - hits.life(1);
  };
  near(blow(HEAD, false), HITS.headFactor * hitDamage(2), 'głowa');
  near(blow(SPINE, true), HITS.dashFactor * hitDamage(2), 'szarża');
});

test('rani tylko uderzająca ręka albo noga; dotyk wolniejszy od progu, głową i bez działania — nie', () => {
  const { hits, events, attack, touch } = rules();
  touch(ARM, SPINE, 2);
  hits.step(0.1);
  assert.equal(events.length, 0, 'bez działania ręka tylko dotyka');
  attack(0);
  touch(HEAD, SPINE, 3);
  touch(SPINE, HEAD, 3);
  touch(ARM, SPINE, 0.9 * HITS.minSpeed);
  hits.step(0.2);
  assert.equal(events.length, 0);
  assert.deepEqual([hits.life(0), hits.life(1)], [1, 1]);
  touch(ARM, SPINE, 2);
  hits.step(0.3);
  assert.equal(events.length, 1, 'wolny dotyk nie zużył ciosu');
  const [event] = events;
  assert.ok(Object.isFrozen(event));
  const damage = hitDamage(2);
  near(event.life, 1 - damage, 'życie w zdarzeniu');
  assert.deepEqual({ ...event, life: 0, damage: 0 }, { type: 'hit', time: 0.3, attacker: 0, victim: 1, limb: ARM, part: SPINE, x: 10, y: -20, speed: 2, damage: 0, life: 0, head: false, dash: false, blocked: false });
  near(event.damage, damage, 'obrażenia');
  near(hits.life(1), 1 - damage, 'życie trafionego');
  assert.equal(hits.life(0), 1, 'atakujący nic nie traci');
});

test('jedno działanie to najwyżej jeden cios, choć zawodnicy dotykają się dalej; następne działanie rani znowu', () => {
  const { hits, events, attack, touch } = rules();
  attack(0);
  for (let i = 0; i < 20; i += 1) {
    touch(ARM, SPINE, 2);
    touch(LEG, HEAD, 3);
    hits.step(i);
  }
  assert.equal(events.length, 1);
  attack(0);
  touch(LEG, SPINE, 1);
  hits.step(30);
  assert.equal(events.length, 2);
  near(hits.life(1), 1 - events[0].damage - events[1].damage, 'życie');
});

test('z dotknięć jednego kroku liczy się najboleśniejsze, w dowolnej kolejności', () => {
  const touches = [[ARM, SPINE, 2.2], [LEG, HEAD, 2], [ARM, ARM, 2.1]]; // głowa boli najbardziej, choć jest wolniejsza
  for (const order of [[0, 1, 2], [1, 0, 2], [2, 1, 0]]) {
    const { hits, events, attack, touch } = rules();
    attack(0);
    for (const i of order) touch(...touches[i]);
    hits.step(1);
    assert.equal(events.length, 1);
    assert.deepEqual([events[0].limb, events[0].part, events[0].head], [LEG, HEAD, true]);
  }
});

test('obaj mogą trafić się w tym samym kroku: każdy dostaje pełny cios', () => {
  const { hits, events, attack, touch } = rules();
  attack(0, true);
  attack(1);
  touch(ARM, LEG, 2);
  hits.step(1);
  assert.deepEqual(events.map(({ attacker, dash }) => [attacker, dash]), [[0, true], [1, false]]);
  near(hits.life(1), 1 - hitDamage(2, HITS.dashFactor), 'szarża');
  near(hits.life(0), 1 - hitDamage(2), 'stuknięcie');
  assert.deepEqual(events.map(({ limb, part }) => [limb, part]), [[ARM, LEG], [LEG, ARM]], 'każdy cios ma swoją stronę');
  // Drugi zawodnik ręką w głowę pierwszego: numery części z dotknięcia idą w kolejności zawodników, nie atakującego.
  attack(1);
  touch(HEAD, ARM, 1);
  hits.step(2);
  const { attacker, victim, limb, part, head } = events.at(-1);
  assert.deepEqual({ attacker, victim, limb, part, head }, { attacker: 1, victim: 0, limb: ARM, part: HEAD, head: true });
});

test('życie nie schodzi poniżej zera, zdarzenie mówi, ile naprawdę ubyło, a reset przywraca pełne', () => {
  const { hits, events, attack, touch } = rules();
  for (let i = 0; i < 40; i += 1) {
    attack(0, true);
    touch(LEG, HEAD, 9);
    hits.step(i);
  }
  assert.equal(hits.life(1), 0);
  const blows = events.filter(({ type }) => type === 'hit');
  near(blows.reduce((sum, { damage }) => sum + damage, 0), 1, 'suma obrażeń');
  assert.equal(blows.at(-1).life, 0);
  assert.equal(blows.length, Math.ceil(1 / HITS.maxDamage), 'bez życia nie ma czego zabrać');
  touch(LEG, HEAD, 9);
  hits.reset();
  hits.step(99);
  assert.equal(hits.life(1), 1, 'reset zapomina też dotknięcia, które czekały');
  attack(0);
  touch(ARM, SPINE, 2);
  hits.step(100);
  assert.ok(hits.life(1) < 1, 'po resecie ciosy działają od nowa');
});

/** Prędkość odrzutu w wielkościach postaci: cała postać dostaje tę samą. */
function pushOf({ velocities }) {
  assert.deepEqual([velocities[2], velocities[3]], [velocities[0], velocities[1]]);
  return [velocities[0] / SIZE, velocities[1] / SIZE];
}

test('odrzut: trafiony odlatuje od atakującego tym szybciej, im szybszy cios; stojący co najmniej niskim łukiem', () => {
  const { perSpeed, lift } = HITS.push;
  for (const speed of [1, 2]) {
    const { hits, states, attack, touch } = rules();
    attack(0);
    touch(ARM, SPINE, speed);
    hits.step(1);
    const [x, y] = pushOf(states[1]);
    near(x, perSpeed * speed, 'w bok');
    near(y, -lift * perSpeed * speed, 'niskim łukiem');
    assert.deepEqual([...states[0].velocities], [0, 0, 0, 0], 'atakujący nie dostaje odrzutu');
  }
  // Drugi trafia pierwszego: w drugą stronę. W powietrzu — dokładnie od środka masy atakującego, także w dół.
  const { hits, states, attack, touch } = rules();
  Object.assign(states[0], { grounded: false, x: 0, y: 100 });
  Object.assign(states[1], { x: 300, y: -300 });
  attack(1);
  touch(SPINE, LEG, 2);
  hits.step(1);
  const [x, y] = pushOf(states[0]);
  near(x, -0.6 * HITS.push.perSpeed * 2, 'w lewo');
  near(y, 0.8 * HITS.push.perSpeed * 2, 'w dół');
});

test('ogłuszenie i zatrzymanie walki rosną z obrażeniami, do granicy; lekki cios nie ogłusza', () => {
  const { stun, pause } = HITS;
  const one = (part, speed, dashing) => {
    const { hits, states, attack, touch } = rules();
    attack(0, dashing);
    touch(ARM, part, speed);
    const stop = hits.step(1);
    return { stop, stun: states[1].stun, damage: hitDamage(speed, (part === HEAD ? HITS.headFactor : 1) * (dashing ? HITS.dashFactor : 1)), attacker: states[0].stun };
  };
  const light = one(SPINE, 1, false);
  assert.ok(light.damage < stun.minDamage);
  assert.equal(light.stun, 0);
  assert.ok(light.stop > 0 && light.stop < pause.maxS, 'nawet lekki cios widać');
  const full = one(SPINE, 2, false);
  near(full.stun, stun.perDamage * full.damage, 'pełne stuknięcie');
  const dash = one(SPINE, 3, true);
  assert.ok(dash.stun > full.stun && dash.stop > full.stop);
  const huge = one(HEAD, 9, true);
  assert.deepEqual([huge.stun, huge.stop], [stun.maxS, pause.maxS]);
  assert.equal(dash.attacker, 0);
  assert.equal(rules().hits.step(1), 0, 'bez ciosu walka nie staje');
});

test('blok osłabia cios i odrzut i nie pozwala ogłuszyć, ale to dalej cios', () => {
  const { hits, events, states, attack, touch } = rules();
  states[1].guard = 'block';
  attack(0, true);
  touch(LEG, HEAD, 3);
  const stop = hits.step(1);
  const full = hitDamage(3, HITS.headFactor * HITS.dashFactor);
  const damage = HITS.block.damage * full;
  near(events[0].damage, damage, 'obrażenia');
  assert.equal(events[0].blocked, true);
  near(hits.life(1), 1 - damage, 'życie');
  near(pushOf(states[1])[0], HITS.block.push * HITS.push.perSpeed * 3, 'odrzut');
  assert.equal(states[1].stun, 0);
  assert.ok(stop > 0 && stop < HITS.pause.perDamage * full);
  assert.equal(states[1].parried, 0);
});

test('parowanie: broniący się nic nie traci, a atakujący odskakuje ogłuszony; to działanie już nie trafi', () => {
  const { hits, events, states, attack, touch } = rules();
  states[1].guard = 'parry';
  attack(0, true);
  touch(LEG, HEAD, 3);
  assert.equal(hits.step(1.5), HITS.parry.pauseS);
  assert.deepEqual(events, [{ type: 'parry', time: 1.5, attacker: 0, victim: 1, limb: LEG, part: HEAD, x: 10, y: -20, speed: 3, life: 1, late: false }]);
  assert.ok(Object.isFrozen(events[0]));
  assert.deepEqual([hits.life(0), hits.life(1)], [1, 1]);
  assert.equal(states[0].stun, HITS.parry.stunS);
  near(states[0].launch[0], -HITS.parry.push, 'odskok od broniącego się');
  near(states[0].launch[1], -HITS.push.lift * HITS.parry.push, 'niskim łukiem');
  assert.equal(states[1].parried, 1, 'sterowanie wie, że obrona się udała');
  assert.deepEqual([states[1].stun, ...states[1].velocities], [0, 0, 0, 0, 0]);
  // Okno parowania minęło, a ciała jeszcze się dotykają: ten sam atak nie może teraz zranić.
  states[1].guard = 'none';
  touch(LEG, HEAD, 3);
  hits.step(1.6);
  assert.equal(events.length, 1);
  // Dotknięcie zbyt wolne na cios nie jest też parowaniem.
  const slow = rules();
  slow.states[1].guard = 'parry';
  slow.attack(0);
  slow.touch(ARM, SPINE, 0.9 * HITS.minSpeed);
  assert.equal(slow.hits.step(1), 0);
  assert.equal(slow.events.length, 0);
});

const { parryS, rewindS } = FIGHT_CONFIG.controls.guard;

test('nokaut: ciało pada od razu, ale ogłoszenie czeka, aż ostatniego ciosu nie da się już cofnąć', () => {
  const { hits, events, states, attack, touch } = rules();
  const types = () => events.map(({ type }) => type);
  for (let i = 1; hits.life(1) > 0; i += 1) {
    attack(0, true);
    touch(LEG, HEAD, 9);
    hits.step(i);
  }
  const { time } = events.at(-1);
  assert.equal(states[1].stun, Infinity, 'wiotki');
  hits.step(time + 0.99 * rewindS);
  assert.ok(!types().includes('ko'));
  hits.step(time + 1.01 * rewindS);
  assert.deepEqual(events.at(-1), { type: 'ko', time: time + 1.01 * rewindS, since: time, attacker: 0, victim: 1 });
  // Po rundzie nikt już nie zadaje ciosów, a przegrany nie przegrywa drugi raz.
  const count = events.length;
  hits.fall(1, 20);
  attack(1);
  touch(HEAD, ARM, 3);
  hits.step(21);
  assert.equal(events.length, count);
  assert.equal(hits.life(0), 1);
  hits.reset();
  attack(1);
  touch(HEAD, ARM, 3);
  hits.step(22);
  assert.equal(events.length, count + 1, 'nowa runda');
});

test('wypadnięcie: ogłoszone od razu i raz; nokautowany, który wypadł przed ogłoszeniem, przegrał przez nokaut', () => {
  const plain = rules();
  plain.hits.fall(0, 2);
  plain.hits.fall(0, 3);
  assert.deepEqual(plain.events, [{ type: 'ringout', time: 2, since: 2, victim: 0 }]);
  plain.hits.fall(1, 4);
  assert.deepEqual(plain.events.at(-1), { type: 'ringout', time: 4, since: 4, victim: 1 }, 'drugi też może wypaść: rozstrzyga mecz');

  const { hits, events, attack, touch } = rules();
  for (let i = 1; hits.life(1) > 0; i += 1) {
    attack(0, true);
    touch(LEG, HEAD, 9);
    hits.step(i);
  }
  const { time } = events.at(-1);
  hits.fall(1, time + 0.1);
  hits.step(time + 2);
  assert.deepEqual(events.slice(-1), [{ type: 'ko', time: time + 0.1, since: time, attacker: 0, victim: 1 }]);
});

test('zwycięzca, który wypadł, zanim ogłoszono nokaut, nadal wygrywa: znokautowany przegrał wcześniej', () => {
  const { hits, events, attack, touch } = rules();
  for (let i = 1; hits.life(1) > 0; i += 1) {
    attack(0, true);
    touch(LEG, HEAD, 9);
    hits.step(i);
  }
  const { time } = events.at(-1);
  hits.fall(0, time + 0.2);
  hits.step(time + 2);
  const lost = events.filter(({ type }) => type !== 'hit');
  assert.deepEqual(lost.map(({ type, victim, since }) => [type, victim, since]), [['ko', 1, time], ['ringout', 0, time + 0.2]]);
  assert.ok(lost[0].since < lost[1].since, 'kolejność widać z samych zdarzeń');
});

test('nokaut obu naraz: dwa ogłoszenia w tym samym kroku', () => {
  const { hits, events, attack, touch } = rules();
  let time = 0;
  while (hits.life(0) > 0) {
    time += 1;
    attack(0, true);
    attack(1, true);
    touch(ARM, ARM, 9);
    hits.step(time);
  }
  hits.step(time + 1);
  assert.deepEqual(events.slice(-2).map(({ type, victim, time: at }) => [type, victim, at]), [['ko', 0, time + 1], ['ko', 1, time + 1]]);
});

test('spóźnione parowanie cofa cios: życie wraca, trafiony odzyskuje siły, a ogłuszony jest atakujący', () => {
  const setup = (change = {}) => {
    const one = rules();
    Object.assign(one.states[1], change);
    one.attack(0, true);
    one.touch(LEG, HEAD, 3);
    one.hits.step(10);
    return one;
  };
  const one = setup();
  const [hit] = one.events;
  assert.ok(one.states[1].stun > 0 && hit.life < 1);
  assert.equal(one.hits.rewind(1, 10 - 0.5 * parryS, 10.25), true);
  assert.equal(one.hits.life(1), 1);
  assert.equal(one.states[1].stun, 0);
  assert.equal(one.states[0].stun, HITS.parry.stunS);
  assert.ok(one.states[0].launch[0] < 0);
  assert.deepEqual(one.events.at(-1), { type: 'parry', time: 10.25, attacker: 0, victim: 1, limb: LEG, part: HEAD, x: 10, y: -20, speed: 3, life: 1, late: true });
  assert.equal(one.hits.rewind(1, 10 - 0.5 * parryS, 10.26), false, 'cios cofa się raz');

  // Naciśnięcie, które by tego ciosu nie sparowało, niczego nie cofa.
  const never = (label, at, now, change) => {
    const { hits, events } = setup(change);
    const life = hits.life(1);
    hits.step(now); // świat krokuje ciosy, zanim przyjmie zamiar: dawne przestają być do cofnięcia
    assert.equal(hits.rewind(1, at, now), false, label);
    assert.deepEqual([hits.life(1), events.length], [life, 1], label);
  };
  never('po ciosie', 10.01, 10.2);
  never('dokładnie w chwili ciosu: gracz już go widział', 10, 10.2);
  never('okno minęło przed ciosem', 10 - 1.01 * parryS, 10.2);
  never('za późno na korektę, choć chwila się zgadza', 10 - 0.5 * parryS, 10 + 1.01 * rewindS);
  never('w chwili ciosu był już ogłuszony', 10 - 0.5 * parryS, 10.2, { stun: 1 });
  never('w chwili ciosu nie mógł się bronić (przerwa, energia)', 10 - 0.5 * parryS, 10.2, { guardReady: false });
  never('cios poszedł w blok: obrona już trwała', 10 - 0.5 * parryS, 10.2, { guard: 'block' });
  for (const at of [NaN, undefined, Infinity, '9.9']) never('błędna chwila', at, 10.2);
  const other = setup();
  assert.equal(other.hits.rewind(0, 10 - 0.5 * parryS, 10.2), false, 'atakującego nikt nie trafił');
});

test('korekta cofa też ciosy, których ogłuszony atakujący by nie zadał, i odwołuje nieogłoszony nokaut', () => {
  const { hits, events, states, attack, touch } = rules();
  let time = 1;
  const strike = (at) => {
    attack(0, true);
    touch(LEG, HEAD, 9);
    hits.step(at);
  };
  strike(time);
  time = 10; // pierwszy cios jest dawny, dwa następne tuż po sobie: drugi z nich nokautuje
  states[1].stun = 0;
  strike(time);
  strike(time + 0.15);
  assert.equal(hits.life(1), 0);
  assert.equal(states[1].stun, Infinity);
  assert.equal(hits.rewind(1, time - 0.1, time + 0.3), true);
  near(hits.life(1), 1 - HITS.maxDamage, 'zostaje tylko dawny cios');
  near(events.at(-1).life, 1 - HITS.maxDamage, 'zdarzenie podaje życie po korekcie, także kilku ciosów');
  assert.equal(states[1].stun, 0);
  hits.step(time + 5);
  assert.ok(events.every(({ type }) => type !== 'ko'), 'nokautu nie było');

  // Ogłoszony nokaut jest ostateczny, choć ostatni cios dałoby się jeszcze cofnąć: znokautowany zdążył wypaść.
  for (const isAnnounced of [false, true]) {
    const late = rules();
    for (let i = 1; late.hits.life(1) > 0; i += 1) {
      late.states[1].stun = 0;
      late.attack(0, true);
      late.touch(LEG, HEAD, 9);
      late.hits.step(i);
    }
    const end = late.events.at(-1).time;
    if (isAnnounced) late.hits.fall(1, end + 0.05);
    assert.equal(late.hits.rewind(1, end - 0.1, end + 0.1), !isAnnounced);
    assert.equal(late.events.at(-1).type, isAnnounced ? 'ko' : 'parry');
  }
});

test('dogrywka: od wyznaczonej chwili życie obu ubywa równo z czasem, a równe kończy się remisem', () => {
  const { overtimeDrain } = FIGHT_CONFIG.match;
  const { hits, events, states } = rules();
  hits.drainFrom(10);
  hits.step(9.9);
  assert.deepEqual([hits.life(0), hits.life(1)], [1, 1], 'przed limitem nic nie ubywa');
  hits.step(10.5); // krok przez granicę: liczy się tylko czas po niej
  near(hits.life(0), 1 - 0.5 * overtimeDrain, 'pół sekundy dogrywki');
  hits.step(12);
  near(hits.life(1), 1 - 2 * overtimeDrain, 'dwie sekundy');
  assert.equal(events.length, 0, 'ubytek nie jest ciosem');
  const end = 10 + 1.01 / overtimeDrain;
  hits.step(end);
  assert.deepEqual(events, [0, 1].map((victim) => ({ type: 'ko', time: end, since: end, attacker: null, victim })));
  assert.deepEqual([states[0].stun, states[1].stun], [Infinity, Infinity]);
  hits.reset();
  hits.step(end + 5);
  assert.deepEqual([hits.life(0), events.length], [1, 2], 'reset kończy dogrywkę');
});

test('dogrywka: kto ma mniej życia, pada pierwszy, a po nim i po wypadnięciu ubytek staje', () => {
  const { overtimeDrain } = FIGHT_CONFIG.match;
  const setup = () => {
    const one = rules();
    one.hits.drainFrom(10);
    one.attack(0);
    one.touch(ARM, LEG, 2);
    one.hits.step(1);
    return one;
  };
  const { hits, events } = setup();
  const damage = hitDamage(2);
  const end = 10 + (1 - 0.99 * damage) / overtimeDrain;
  hits.step(end);
  assert.deepEqual(events.slice(1).map(({ type, victim, attacker }) => [type, victim, attacker]), [['ko', 1, null]]);
  const left = hits.life(0);
  assert.ok(left > 0);
  hits.step(end + 5);
  assert.deepEqual([hits.life(0), events.length], [left, 2], 'zwycięzca po rundzie już nie traci');

  const fallen = setup();
  fallen.hits.fall(0, 9);
  fallen.hits.step(30);
  assert.equal(fallen.hits.life(0), 1, 'runda rozstrzygnięta wypadnięciem');
});

test('dogrywka a korekta wstecz: ubytek czeka na nokaut, który da się cofnąć, i nie odbiera wygranej ani parowania', () => {
  const { overtimeDrain } = FIGHT_CONFIG.match;
  // Obaj mają resztkę życia: starczy jej na ćwierć okna korekty.
  const setup = () => {
    const one = rules();
    one.hits.drainFrom(10);
    const now = 10 + 1 / overtimeDrain - 0.25 * rewindS;
    one.hits.step(now - 0.01);
    one.attack(0);
    one.touch(ARM, LEG, 2);
    one.hits.step(now);
    return { ...one, now };
  };
  const { hits, events, now } = setup();
  assert.equal(hits.life(1), 0);
  const left = hits.life(0);
  assert.ok(left > 0);
  hits.step(now + 0.9 * rewindS);
  assert.deepEqual([hits.life(0), events.length], [left, 1], 'atakujący nie pada, choć jego życia już by nie starczyło');
  hits.step(now + 1.01 * rewindS);
  assert.deepEqual(events.slice(1).map(({ type, victim, attacker, since }) => [type, victim, attacker, since]), [['ko', 1, 0, now]]);

  const late = setup();
  late.hits.step(late.now + 0.5 * rewindS);
  assert.equal(late.hits.rewind(1, late.now - 0.5 * parryS, late.now + 0.5 * rewindS), true);
  assert.ok(late.hits.life(1) > 0, 'spóźnione parowanie odwołuje nokaut');
  late.hits.step(late.now + 2 * rewindS);
  assert.deepEqual(late.events.map(({ type }) => type), ['hit', 'parry', 'ko', 'ko'], 'a ubytek rusza dalej');

  // Obaj kończą życie w tej samej chwili, ale jednemu został cios do cofnięcia: ogłoszenia czekają na siebie.
  const both = rules();
  both.hits.drainFrom(10);
  const end = 10 + 1 / overtimeDrain;
  both.hits.step(end - 0.31);
  Object.assign(both.states[1], { guard: 'block' });
  both.attack(0);
  both.touch(ARM, LEG, 0.41);
  both.hits.step(end - 0.3);
  assert.ok(both.hits.life(1) > 0 && both.hits.life(1) < both.hits.life(0));
  both.hits.step(end + 0.01);
  assert.deepEqual([both.hits.life(0), both.hits.life(1), both.events.length], [0, 0, 1]);
  both.hits.step(end - 0.3 + 1.01 * rewindS);
  assert.deepEqual(both.events.slice(1).map(({ type, victim, attacker, since }) => [type, victim, attacker, since]), [0, 1].map((victim) => ['ko', victim, null, end + 0.01]));
});

test('korekta nie rusza ciosu sprzed naciśnięcia ani z poprzedniej rundy', () => {
  const { hits, states, attack, touch } = rules();
  const strike = (speed, at) => {
    states[1].stun = 0;
    attack(0);
    touch(ARM, SPINE, speed);
    hits.step(at);
  };
  strike(1, 10);
  strike(2, 10.15);
  assert.equal(hits.rewind(1, 10.05, 10.3), true, 'naciśnięte między ciosami');
  near(hits.life(1), 1 - hitDamage(1), 'pierwszy cios zostaje');
  strike(2, 11);
  hits.reset();
  assert.equal(hits.rewind(1, 10.95, 11.1), false, 'nowa runda nie pamięta ciosów');
  assert.equal(hits.life(1), 1);
});

// --- Prawdziwe zderzenia. ---

/** Jak daleko od środka masy sięga zawodnik w prawo (1) albo w lewo (−1). */
const extent = ({ chains }, side) => Math.max(...chains.flatMap(({ nodes, radii }) => radii.map((radius, i) => side * nodes[2 * i] + radius)));

/** Dwaj zawodnicy stojący na platformie zwróceni do siebie, między nimi podana przerwa (wielkości postaci); zdarzenia zbiera lista. */
function duel(first, second, gap, config = FIGHT_CONFIG) {
  const world = createFightWorld([first, second], config);
  const [a, b] = world.fighters;
  const distance = extent(first, first.facing) + extent(second, second.facing) + gap * SIZE;
  a.body.place(-distance / 2, 0);
  b.body.place(distance / 2, 0);
  const events = [];
  world.subscribe((event) => events.push(event));
  const run = (seconds) => {
    for (let i = 0; i < Math.round((seconds * 1000) / STEP_MS); i += 1) world.update(STEP_MS);
  };
  run(0.5);
  /** Zamiar pierwszego zawodnika w stronę drugiego. */
  const dash = (pull) => world.act(0, { type: 'dash', x: a.body.centerX() - pull * SIZE, y: a.body.centerY() });
  const tap = (power) => world.act(0, { type: 'tap', x: a.body.centerX() - 0.3 * SIZE, y: a.body.centerY() + 0.1 * SIZE, power });
  return { world, a, b, events, run, dash, tap };
}

test('szarża i stuknięcie w przeciwnika zabierają mu życie — tym więcej, im szybsze; stojący nie rani', () => {
  const { minPull, maxPull } = FIGHT_CONFIG.controls.dash;
  for (const [first, second] of [[stickman, squat], [longArms, stickman], [squat, dragon]]) {
    const damage = [(one) => one.tap(0), (one) => one.tap(1), (one) => one.dash(1.01 * minPull), (one) => one.dash(maxPull)].map((act) => {
      const one = duel(first, second, 0.1);
      assert.equal(one.events.length, 0, 'samo stanie obok nie rani');
      let [left, right] = [0, 0]; // gdzie obaj byli w chwili ciosu — zaraz potem odrzut ich roznosi
      one.world.subscribe(() => ([left, right] = [one.a.body.centerX(), one.b.body.centerX()]));
      assert.equal(act(one), true);
      one.run(1.2);
      assert.equal(one.events.length, 1, 'jeden cios na działanie');
      const [event] = one.events;
      assert.deepEqual([event.attacker, event.victim], [0, 1]);
      assert.ok(first.chains[event.limb].strikes);
      assert.equal(event.head, second.chains[event.part].role === 'head');
      near(one.b.life(), 1 - event.damage, 'życie trafionego');
      assert.equal(one.a.life(), 1);
      // Miejsce ciosu jest na styku ciał, a nie gdzieś na arenie.
      assert.ok(event.x > left - 0.1 * SIZE && event.x < right + 0.1 * SIZE && event.y < 5, `cios w ${event.x} między ${left} a ${right}`);
      const { role, strikes } = second.chains[event.part];
      return event.damage / (role !== 'head' ? 1 : strikes ? HITS.strikingHeadFactor : HITS.headFactor);
    });
    assert.ok(damage[0] < damage[1] && damage[1] < damage[3] && damage[2] < damage[3], `obrażenia ${damage}`);
  }
});

test('smok, którego głowy wystają przed nogi, gryzie: już słabe stuknięcie z bliska rani głową (E18-02)', () => {
  for (const act of [(one) => one.tap(0), (one) => one.dash(FIGHT_CONFIG.controls.dash.maxPull)]) {
    const one = duel(dragon, stickman, 0.1);
    assert.equal(act(one), true);
    one.run(1.2);
    assert.equal(one.events.length, 1);
    assert.equal(dragon.chains[one.events[0].limb].role, 'head');
  }
});

// --- Cechy z rysunku (E18-01): pusty i pełny pasek; przeciętny sprawdziły testy wyżej. ---

const SPREAD = FIGHT_CONFIG.traits.spread;

/** Jeden cios pierwszego zawodnika w część part drugiego. */
function blowOf(changes, { limb = ARM, part = SPINE, speed = 2 } = {}) {
  const { hits, events, states, attack, touch } = rules(changes);
  attack(0);
  touch(limb, part, speed);
  hits.step(1);
  return { event: events[0], damage: 1 - hits.life(1), push: pushOf(states[1])[0] * (SIZE / (changes[1].size ?? SIZE)) };
}

test('siła atakującego i waga trafionego zmieniają obrażenia, a waga także odrzut', () => {
  const plain = blowOf([{}, {}]);
  for (const [level, sign] of [[0, -1], [1, 1]]) {
    const strong = blowOf([{ traits: { power: level } }, {}]);
    near(strong.damage, plain.damage * (1 + sign * SPREAD.damage), 'siła');
    near(strong.push, plain.push, 'siła nie zmienia odrzutu');
    const heavy = blowOf([{}, { traits: { weight: level } }]);
    near(heavy.damage, plain.damage * (1 + sign * SPREAD.hurt), 'waga trafionego');
    near(heavy.push, plain.push / (1 + sign * SPREAD.mass), 'cięższy odlatuje wolniej');
    const own = blowOf([{ traits: { weight: level, sight: level, jump: level, reach: level } }, {}]);
    near(own.damage, plain.damage, 'inne cechy atakującego nic nie dają ciosowi');
  }
  assert.ok(SPREAD.damage > 0 && SPREAD.hurt < 0 && SPREAD.mass > 0);
});

test('wzrok: małą głowę trafienie boli bardziej, a dużą mniej; głowa, która gryzie, boli mało', () => {
  const plain = blowOf([{}, {}]).damage;
  const headOf = (change) => blowOf([{}, change], { part: HEAD }).damage / plain;
  near(headOf({}), HITS.headFactor, 'przeciętna');
  assert.ok(headOf({ traits: { sight: 0 } }) > HITS.headFactor && headOf({ traits: { sight: 1 } }) < 1);
  for (const sight of [0, 0.5]) near(headOf({ traits: { sight }, bites: true }), HITS.strikingHeadFactor, 'najwyżej tyle, gdy gryzie');
  near(headOf({ traits: { sight: 1 }, bites: true }), headOf({ traits: { sight: 1 } }), 'duża, która gryzie');
  assert.equal(blowOf([{ bites: true }, {}], { limb: HEAD }).event.limb, HEAD, 'gryząca głowa zadaje ciosy');
});

test('miara prędkości: cios większego liczy się częściowo w jego własnych wielkościach (D-40)', () => {
  const { ownSize } = HITS;
  assert.ok(ownSize > 0 && ownSize < 1);
  const size = 1.5 * SIZE;
  near(blowOf([{ size }, {}]).event.speed, 2 / (1 + 0.5 * ownSize), 'większy');
  near(blowOf([{}, { size }]).event.speed, 2, 'wielkość trafionego się nie liczy');
});

test('korekta wstecz: dłuższe okno parowania zawodnika z dużą głową działa też po ciosie', () => {
  const saved = (sight, before) => {
    const { hits, attack, touch } = rules([{}, { traits: { sight } }]);
    attack(0);
    touch(ARM, SPINE, 2);
    hits.step(10);
    return hits.rewind(1, 10 - before, 10.1);
  };
  const between = (1 + 0.5 * SPREAD.parry) * parryS; // za wcześnie dla przeciętnego
  assert.deepEqual([saved(0.5, between), saved(1, between)], [false, true]);
  assert.deepEqual([saved(0.5, 0.9 * parryS), saved(0, 0.9 * parryS)], [true, false]);
});

test('zawodnicy oparci o siebie nie ranią się, a stuknięcia bez energii popychają przeciwnika, ale nie ranią', () => {
  // Energia nie wraca, więc blok trzymany do pęknięcia zostawia zawodnika bez niej na stałe.
  const { controls } = FIGHT_CONFIG;
  const drained = { ...FIGHT_CONFIG, controls: { ...controls, energy: { ...controls.energy, groundRate: 0, airRate: 0 } } };
  for (const power of [0, 1]) {
    const { world, a, b, events, run, tap } = duel(stickman, squat, 0.01, drained);
    assert.equal(world.act(0, { type: 'guard', down: true }), true);
    run(4);
    assert.equal(a.controls.energy(), 0);
    const from = b.body.centerX();
    // Seria rozpędza zawodnika mocniej niż próg ciosu, a mimo to nie rani (pomiar E14-03: do 1,2 wielkości/s).
    for (let i = 0; i < 12; i += 1) {
      assert.equal(tap(power), true);
      run(0.06);
    }
    run(1);
    assert.ok(b.body.centerX() > from + 0.005 * SIZE, `przeciwnik popchnięty o ${(b.body.centerX() - from) / SIZE}`);
    assert.equal(events.length, 0);
    assert.equal(b.life(), 1);
  }
});

test('zdarzenia: po kroku świata, w kolejności, do każdego słuchacza; błąd jednego nie psuje walki', (t) => {
  t.mock.method(console, 'error', () => {});
  const { world, events, dash, run, a } = duel(stickman, squat, 0.1);
  const seen = [];
  world.subscribe(() => {
    throw new Error('słuchacz z błędem');
  });
  const off = world.subscribe((event) => {
    seen.push(event);
    world.reset(); // wolno: zdarzenie przychodzi po kroku, a nie w jego środku
  });
  assert.equal(dash(1), true);
  run(0.6);
  assert.equal(events.length, 1);
  assert.deepEqual(seen, events);
  assert.equal(console.error.mock.callCount(), 1);
  assert.equal(world.fighters[1].life(), 1, 'reset w słuchaczu przywrócił życie');
  assert.ok(Math.abs(a.body.centerX() - world.arena.starts[0].x) < 0.1 * SIZE);
  off();
  assert.throws(() => world.subscribe(null), TypeError);
});

test('reset w słuchaczu kasuje zdarzenia starej rundy, które jeszcze czekają', () => {
  const { world, a, b } = duel(stickman, squat, 0.5);
  const seen = [];
  world.subscribe((event) => {
    seen.push(event.type);
    world.reset();
  });
  a.body.place(2 * world.arena.bounds.minX, 0);
  b.body.place(2 * world.arena.bounds.maxX, 0);
  world.update(STEP_MS); // obaj wypadają w tym samym kroku
  assert.deepEqual(seen, ['ringout'], 'druga przegrana nie kończy nowej rundy');
  assert.deepEqual([a.isOut(), b.isOut()], [false, false]);
});

test('zawodnicy różnej wielkości: ten sam cios boli tyle samo, którykolwiek jest pierwszy (D-40)', () => {
  const { arena } = FIGHT_CONFIG;
  const big = parseFighter(FIGHTER_DRAWINGS.squat, { ...FIGHT_CONFIG, arena: { ...arena, fighterSize: 1.5 * arena.fighterSize } }).fighter;
  const damages = [[stickman, big], [big, stickman]].map((pair) => {
    const world = createFightWorld(pair);
    const who = pair.indexOf(stickman);
    const side = who === 0 ? 1 : -1;
    world.fighters[who].body.place(-side * 0.5 * SIZE, 0);
    world.fighters[1 - who].body.place(side * 0.5 * SIZE, 0);
    let hit = null;
    world.subscribe((event) => (hit ??= event));
    const { body } = world.fighters[who];
    body.launch(0, 0);
    assert.equal(world.act(who, { type: 'dash', x: body.centerX() - side * SIZE, y: body.centerY() }), true);
    for (let i = 0; i < 80; i += 1) world.update(STEP_MS);
    return hit.damage / (hit.head ? HITS.headFactor : 1);
  });
  assert.ok(Math.abs(damages[0] / damages[1] - 1) < 0.15, `obrażenia ${damages}`);
});

test('sam na arenie: życie pełne, ciosów nie ma', () => {
  const world = createFightWorld([stickman]);
  world.act(0, { type: 'dash', x: -900, y: -100 });
  for (let i = 0; i < 200; i += 1) world.update(STEP_MS);
  assert.equal(world.fighters[0].life(), 1);
});

test('w świecie: szarża w blok zabiera mniej życia i odrzuca bliżej, a w okno parowania — ogłusza szarżującego', () => {
  const { guard } = FIGHT_CONFIG.controls;
  const results = ['none', 'block', 'parry'].map((state) => {
    const one = duel(stickman, squat, 0.3);
    if (state !== 'none') assert.equal(one.world.act(1, { type: 'guard', down: true }), true);
    if (state === 'block') one.run(1.5 * guard.parryS);
    const from = one.b.body.centerX();
    assert.equal(one.dash(FIGHT_CONFIG.controls.dash.maxPull), true);
    let stunned = false;
    let back = 0;
    for (let i = 0; i < 150; i += 1) {
      one.run(STEP_MS / 1000);
      stunned ||= one.a.body.isStunned();
      if (one.events.length > 0) back = Math.min(back, one.a.body.centerX() - one.events[0].x);
    }
    assert.equal(one.events.length, 1, state);
    return { event: one.events[0], life: one.b.life(), far: (one.b.body.centerX() - from) / SIZE, stunned, back, wait: one.b.controls.guardWait() };
  });
  const [open, block, parry] = results;
  assert.deepEqual(results.map(({ event }) => [event.type, event.blocked ?? null]), [['hit', false], ['hit', true], ['parry', null]]);
  assert.ok(open.life < block.life && block.life < 1 && parry.life === 1, `życie ${open.life}, ${block.life}, ${parry.life}`);
  assert.ok(block.far < 0.7 * open.far, `droga trafionego ${open.far} i z blokiem ${block.far}`);
  assert.deepEqual(results.map(({ stunned }) => stunned), [false, false, true]);
  assert.ok(parry.back < -0.2 * SIZE, `szarżujący odskoczył o ${parry.back / SIZE}`);
});

test('zatrzymanie po ciosie: walka stoi przez kilka kroków, czas gry nie płynie, a obraz się nie cofa', () => {
  const { world, a, b, events, dash } = duel(stickman, squat, 0.1);
  dash(FIGHT_CONFIG.controls.dash.maxPull);
  while (events.length === 0) world.update(STEP_MS);
  const time = world.time();
  const still = [[...a.body.positions], [...b.body.positions]];
  const skin = createFighterSkin(squat);
  const shown = () => {
    world.show(1, skin);
    return skin.chains.flatMap(({ nodes }) => [...nodes]);
  };
  // Klatki krótsze od kroku: w zatrzymaniu poza jest cały czas ta sama, a po nim rusza stąd dalej.
  let stopped = 0;
  while (world.update(STEP_MS / 4) === 0) {
    stopped += 1;
    assert.deepEqual([[...a.body.positions], [...b.body.positions]], still);
    assert.deepEqual(shown(), still[1]);
    assert.equal(world.time(), time);
    if (stopped === 3) assert.equal(world.act(0, { type: 'tap', x: a.body.centerX() - 0.2 * SIZE, y: a.body.centerY() }), true, 'zamiar w zatrzymaniu działa');
  }
  const steps = (HITS.pause.perDamage * events[0].damage * 1000) / STEP_MS;
  assert.ok(Math.abs(stopped / 4 - steps) <= 1.5, `walka stała ${stopped / 4} kroków, miało być ${steps}`);
  assert.ok(world.time() > time);
  // Reset w środku zatrzymania: nowa runda rusza od razu.
  const next = duel(stickman, squat, 0.1);
  next.dash(FIGHT_CONFIG.controls.dash.maxPull);
  while (next.events.length === 0) next.world.update(STEP_MS);
  next.world.reset();
  assert.equal(next.world.update(STEP_MS), 1, 'reset nie zostawia zatrzymania');
});

test('podział czasu na klatki nie zmienia walki z ciosami', () => {
  const results = [[STEP_MS, 400], [STEP_MS / 2, 800], [STEP_MS * 5, 80]].map(([elapsed, frames]) => {
    const { world, a, b, events, dash } = duel(stickman, squat, 0.1);
    dash(FIGHT_CONFIG.controls.dash.maxPull);
    // Zegar gry co 80 ms: zatrzymanie trwa tyle samo przy każdej długości klatki, a nie tyle samo klatek.
    const clock = [];
    for (let i = 1; i <= frames; i += 1) {
      world.update(elapsed);
      if (Math.abs((i * elapsed) % 80) < 1e-9) clock.push(world.time().toFixed(3));
    }
    return { events, clock, life: b.life(), positions: [...a.body.positions, ...b.body.positions] };
  });
  assert.equal(results[0].events.length, 1);
  assert.deepEqual(results[1], results[0]);
  assert.deepEqual(results[2], results[0]);
});

test('w świecie: spóźniona obrona gościa cofa cios, a naciśnięta po ciosie działa jak zwykła', () => {
  const { guard } = FIGHT_CONFIG.controls;
  const play = (press) => {
    const one = duel(stickman, squat, 0.3);
    one.dash(FIGHT_CONFIG.controls.dash.maxPull);
    while (one.events.length === 0) one.run(STEP_MS / 1000);
    const hit = one.events[0].time;
    while (one.world.time() < hit + 0.2) one.world.update(STEP_MS); // tyle szła wiadomość
    const energy = one.b.controls.energy();
    const done = one.world.act(1, { type: 'guard', down: true, seenAt: hit + press });
    return { ...one, done, spent: energy - one.b.controls.energy() };
  };
  const late = play(-0.1);
  assert.equal(late.done, true);
  assert.equal(late.b.life(), 1);
  assert.equal(late.b.body.isStunned(), false);
  assert.equal(late.a.body.isStunned(), true);
  near(late.spent, guard.parryCost, 'obrona kosztuje jak zwykle');
  assert.equal(late.b.controls.guard(), 'block', 'okno minęło w drodze, a przycisk jest dalej trzymany');
  late.world.act(1, { type: 'guard', down: false });
  assert.equal(late.b.controls.guardWait(), 0, 'udana obrona nie zostawia przerwy');
  late.world.update(STEP_MS);
  assert.deepEqual(late.events.map(({ type }) => type), ['hit', 'parry']);

  const after = play(0.05);
  assert.ok(after.b.life() < 1, 'po ciosie nie ma czego cofać');
  assert.equal(after.a.body.isStunned(), false);
});

test('w świecie: okno parowania liczy się od naciśnięcia, a nie od dostawy; chwila z przyszłości to teraz', () => {
  const { guard } = FIGHT_CONFIG.controls;
  const open = (ago) => {
    const { world, a, run } = duel(stickman, squat, 1);
    run(1);
    assert.equal(world.act(0, { type: 'guard', down: true, seenAt: world.time() - ago }), true);
    let seconds = 0;
    while (a.controls.guard() === 'parry') {
      world.update(STEP_MS);
      seconds += STEP_MS / 1000;
    }
    return seconds;
  };
  const step = STEP_MS / 1000;
  assert.ok(Math.abs(open(0) - guard.parryS) <= 1.01 * step);
  assert.ok(Math.abs(open(0.12) - (guard.parryS - 0.12)) <= 1.01 * step);
  assert.equal(open(0.3), 0, 'od razu blok');
  assert.ok(Math.abs(open(-5) - guard.parryS) <= 1.01 * step, 'naciśnięcie z przyszłości to naciśnięcie teraz');
  assert.equal(open(1000), 0);
});

test('w świecie: runda do nokautu i do wypadnięcia; znokautowany nie steruje, a reset stawia go na nogi', () => {
  const one = duel(stickman, squat, 0.1);
  for (let i = 0; i < 40 && one.b.life() > 0; i += 1) {
    // Ustawiani na nowo tuż przed ciosem, żeby runda skończyła się życiem, a nie krawędzią.
    one.a.body.place(-160, 0);
    one.b.body.place(120, 0);
    one.run(0.4);
    one.dash(FIGHT_CONFIG.controls.dash.maxPull);
    one.run(1.4);
  }
  assert.equal(one.b.life(), 0);
  assert.equal(one.events.filter(({ type }) => type === 'ko').length, 1);
  assert.equal(one.b.body.isStunned(), true);
  one.run(5);
  assert.equal(one.b.body.isStunned(), true, 'nokaut nie mija');
  for (const intent of [{ type: 'tap', x: one.b.body.centerX(), y: one.b.body.centerY() }, { type: 'guard', down: true }]) assert.equal(one.world.act(1, intent), false);
  one.world.reset();
  assert.deepEqual([one.b.life(), one.b.body.isStunned()], [1, false]);
  one.run(1);
  assert.equal(one.b.body.grounded(), true);

  one.events.length = 0;
  one.b.body.place(3 * SIZE, 200);
  one.run(2);
  assert.deepEqual(one.events.map(({ type, victim }) => [type, victim]), [['ringout', 1]]);
  assert.equal(one.b.isOut(), true);
});
