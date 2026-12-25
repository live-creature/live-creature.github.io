// Testy pozy walki dla lustra gościa (E17-01): poza to dokładnie to, co host pokazał w klatce, mieści się w jednym pakiecie
// i ma własny czas, który idzie także wtedy, gdy walka staje po ciosie; zła poza z sieci jest odrzucana w całości.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBot } from '../../src/fight/bot.js';
import { FIGHT_CONFIG } from '../../src/fight/fight-config.js';
import { createFightPoseCapture, isFightPose, packFightEvent, readNodes } from '../../src/fight/fight-pose.js';
import { createFightWorld } from '../../src/fight/fight-world.js';
import { FIGHTER_DRAWINGS } from '../../src/fight/fighter-drawings.js';
import { parseFighter } from '../../src/fight/fighter-parser.js';
import { createFighterSkin } from '../../src/fight/fighter-skin.js';
import { packFighter, unpackFighter } from '../../src/fight/fighter-wire.js';
import { createMatch } from '../../src/fight/match.js';
import { rosterFighter } from '../../src/fight/roster.js';

const FRAME = 1000 / 60;
// Najwięcej danych w jednym pakiecie kanału WebRTC w Chrome: pakiet SCTP ma tam najwyżej 1191 B (kMaxSafeMTUSize
// w dcsctp_options.h), z czego 28 B to nagłówki, a dane są wyrównane do 4 B.
const PACKET_BYTES = 1160;
const ENVELOPE = { protocol: 1, type: 'fight-pose', guestId: 'k3x9q2m7a1b4', number: 1 };
const drawn = (name) => parseFighter(FIGHTER_DRAWINGS[name]).fighter;
const countOf = (fighter) => fighter.chains.reduce((sum, { nodes }) => sum + nodes.length / 2, 0);
const overNetwork = (value) => JSON.parse(JSON.stringify(value));

/** Mecz dwóch botów z powtarzalnym losowaniem; advance — jedna klatka. */
function fightOf(pair) {
  const match = createMatch(createFightWorld(pair));
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const bots = [0, 1].map((index) => createBot(match, index, { level: 'normal', random }));
  match.setReady(0, true);
  match.setReady(1, true);
  let now = 3_600_000; // host otwarty od godziny: czas klatki ma wtedy najwięcej cyfr
  return {
    match,
    advance() {
      for (const bot of bots) bot.step();
      match.update(FRAME);
      now += FRAME;
      return now;
    },
  };
}

test('poza ma oba czasy, rundę, zegar dogrywki i obu zawodników, a z JSON wraca bez strat', () => {
  const pair = [drawn('stickman'), drawn('squat')];
  const { match, advance } = fightOf(pair);
  const capture = createFightPoseCapture(match);
  let now = 0;
  while (match.state().phase !== 'round') now = advance();
  const pose = capture(now);
  assert.deepEqual(Object.keys(pose), ['time', 'world', 'round', 'left', 'fighters']);
  assert.ok(Math.abs(pose.time - now) <= 0.05 && Math.abs(pose.world - match.time()) <= 0.00005);
  assert.equal(pose.round, 1);
  assert.ok(Math.abs(pose.left - match.timeLeft()) <= 0.005);
  pose.fighters.forEach(({ side, bars, states, nodes }, index) => {
    assert.equal(side, match.fighters[index].body.facing());
    assert.deepEqual(bars, [1, 1, 0, 0], 'pełne życie i energia, szarża i obrona gotowe');
    assert.deepEqual(states, ['grounded']);
    assert.equal(nodes.length, 2 * countOf(pair[index]));
  });
  assert.notEqual(pose.fighters[0].side * pair[0].facing, pose.fighters[1].side * pair[1].facing, 'patrzą na siebie');
  const received = overNetwork(pose);
  assert.ok(isFightPose(received, pair.map(countOf)));
  assert.deepEqual(received, overNetwork(received));
});

test('tusz u gościa z odebranego opisu i pozy leży tam, gdzie host pokazał go w tej samej klatce', () => {
  for (const pair of [[drawn('stickman'), drawn('fourArmsFourLegs')], [rosterFighter('hydra'), rosterFighter('panda')]]) {
    const { match, advance } = fightOf(pair);
    const capture = createFightPoseCapture(match);
    const host = pair.map((fighter) => createFighterSkin(fighter));
    const guest = pair.map((fighter) => createFighterSkin(unpackFighter(overNetwork(packFighter(fighter)))));
    const gaps = [[], []]; // u każdego zawodnika największe odstępstwo w każdej pozie
    for (let frame = 0; frame < 500; frame += 1) {
      const pose = capture(advance());
      if (frame % 4 !== 0) continue;
      pose.fighters.forEach(({ side, nodes }, index) => {
        const flat = new Float64Array(nodes.length);
        readNodes(nodes, flat);
        match.show(index, host[index]);
        host[index].fold(0, 1); // obrót przy zmianie strony rysuje lustro samo, więc tu się nie liczy
        host[index].pose();
        let from = 0;
        for (const chain of guest[index].chains) {
          chain.nodes.set(flat.subarray(from, from + chain.nodes.length));
          chain.widths.fill(side);
          from += chain.nodes.length;
        }
        guest[index].pose();
        let most = 0;
        host[index].strokes.forEach(({ points }, i) => {
          points.forEach((value, k) => (most = Math.max(most, Math.abs(value - guest[index].strokes[i].points[k]))));
        });
        gaps[index].push(most);
      });
    }
    // Trzy jednostki to na telefonie jeden piksel. Zwykle odstaje o mniej niż pół, a więcej tylko w pojedynczej pozie, gdy
    // część złoży się prawie na pół i zaokrąglenie węzłów przestawia krzywą: w 360 walkach 26 póz ze 126 tysięcy, z tego
    // jedna o więcej niż 10 jednostek (pomiar w E20).
    for (const own of gaps) {
      const [far, most] = [own.filter((gap) => gap >= 3), Math.max(...own)];
      assert.ok(far.length <= 1 && most < 10, `tusz odstaje w ${far.length} z ${own.length} póz, o ${most.toFixed(2)} jednostki areny`);
    }
  }
});

test('prawie każda poza najcięższej pary gotowych zawodników mieści się w jednym pakiecie (R-12)', () => {
  const pair = [rosterFighter('hydra'), rosterFighter('hydra')]; // najwięcej węzłów
  const { match, advance } = fightOf(pair);
  const capture = createFightPoseCapture(match);
  const sizes = Array.from({ length: 1500 }, () => JSON.stringify({ ...ENVELOPE, ...capture(advance()) }).length);
  const inOne = sizes.filter((bytes) => bytes <= PACKET_BYTES).length / sizes.length;
  assert.ok(inOne >= 0.98, `w jednym pakiecie ${(100 * inOne).toFixed(1)}% póz, najdłuższa ${Math.max(...sizes)} B`);
});

test('poza jest z chwili klatki, a nie z ostatniego kroku symulacji', () => {
  const pair = [drawn('stickman'), drawn('stickman')];
  const match = createMatch(createFightWorld(pair));
  match.setReady(0, true);
  match.setReady(1, true);
  while (match.state().phase !== 'round') match.update(FRAME);
  match.act(0, { type: 'tap', x: match.fighters[0].body.centerX(), y: 40, power: 1 });
  match.update(8 * 6);
  const capture = createFightPoseCapture(match);
  const before = capture(0);
  assert.equal(match.update(4), 0, 'pół kroku: świat jeszcze nie ruszył');
  const after = capture(4);
  assert.equal(after.world, before.world);
  assert.notDeepEqual(after.fighters[0].nodes, before.fighters[0].nodes, 'obraz ruszył');
});

test('po ciosie czas świata stoi, a czas klatki idzie dalej', () => {
  const { match, advance } = fightOf([drawn('stickman'), drawn('stickman')]);
  const capture = createFightPoseCapture(match);
  let hit = null;
  // Po słabym ciosie walka staje krócej niż na klatkę, więc liczy się dopiero taki, po którym stoi co najmniej trzy.
  const strong = (3 * FRAME) / 1000 / FIGHT_CONFIG.hits.pause.perDamage;
  match.subscribe((event) => (hit ??= event.type === 'hit' && event.damage >= strong ? event : null));
  for (let frame = 0; frame < 3000 && hit === null; frame += 1) advance();
  assert.notEqual(hit, null, 'boty trafiły się mocno');
  const [first, second] = [capture(advance()), capture(advance())];
  assert.equal(first.world, second.world);
  assert.ok(first.world >= Math.floor(hit.time * 10_000) / 10_000, 'zdarzenie nie wyprzedza pozy, która je pokazuje');
  assert.ok(second.time > first.time);
});

test('zdarzenie do wysłania: resztka życia nie zaokrągla się do zera, bo zero znaczy ostatni cios (K-6)', () => {
  const sent = (life) => packFightEvent(Object.freeze({ type: 'hit', time: 1.234567, damage: 0.12345, life })).life;
  assert.deepEqual([sent(0), sent(0.0004), sent(0.45678), sent(1)], [0, 0.001, 0.457, 1]);
  assert.deepEqual(packFightEvent({ type: 'ringout', time: 2, since: 2, victim: 1 }), { type: 'ringout', time: 2, since: 2, victim: 1 });
});

test('stany mówią o tym, co trwa: obrona, ogłuszenie, wypadnięcie, zwrot i ubytek życia', () => {
  const match = createMatch(createFightWorld([drawn('stickman'), drawn('stickman')]));
  match.setReady(0, true);
  match.setReady(1, true);
  while (match.state().phase !== 'round') match.update(FRAME);
  const capture = createFightPoseCapture(match);
  const fighter = (index) => capture(0).fighters[index];
  match.act(0, { type: 'guard', down: true });
  assert.deepEqual(fighter(0).states, ['grounded', 'parry']);
  for (let i = 0; i < 40; i += 1) match.update(FRAME);
  assert.deepEqual(fighter(0).states, ['grounded', 'block']);
  assert.ok(fighter(0).bars[1] < 1, 'blok zjada energię');
  match.act(0, { type: 'guard', down: false });
  assert.ok(fighter(0).bars[3] > 0, 'przerwa po nietrafionej obronie');
  match.fighters[1].body.stun(1);
  assert.ok(fighter(1).states.includes('stunned'));
  const side = fighter(1).side;
  match.fighters[1].body.turn(0);
  assert.equal(fighter(1).side, -side);
  match.fighters[1].body.place(5000, 0);
  match.update(FRAME);
  assert.ok(fighter(1).states.includes('out') && !fighter(1).states.includes('grounded'));
});

test('kto wypadł, spada bez końca, a poza dalej jest poprawna', () => {
  const pair = [drawn('stickman'), drawn('stickman')];
  const match = createMatch(createFightWorld(pair));
  match.fighters[1].body.place(0, 1e9);
  const pose = overNetwork(createFightPoseCapture(match)(0));
  assert.ok(isFightPose(pose, pair.map(countOf)));
  const nodes = new Float64Array(pose.fighters[1].nodes.length);
  readNodes(pose.fighters[1].nodes, nodes);
  assert.ok(nodes.every(Number.isFinite) && nodes[1] === 1e5);
});

test('zbieranie póz nie zmienia walki', () => {
  const pair = [drawn('stickman'), drawn('squat')];
  const [watched, plain] = [fightOf(pair), fightOf(pair)];
  const capture = createFightPoseCapture(watched.match);
  for (let frame = 0; frame < 600; frame += 1) {
    capture(watched.advance());
    plain.advance();
  }
  watched.match.fighters.forEach(({ body }, i) => assert.deepEqual(body.positions, plain.match.fighters[i].body.positions));
});

test('zła poza z sieci jest odrzucana w całości, bez wyjątku', () => {
  const pair = [drawn('stickman'), drawn('squat')];
  const counts = pair.map(countOf);
  const good = overNetwork(createFightPoseCapture(createMatch(createFightWorld(pair)))(12.5));
  assert.ok(isFightPose(good, counts));
  assert.ok(!isFightPose(good, [counts[0], counts[1] + 1]), 'poza innego zawodnika');
  for (const wrong of [null, undefined, 'poza', 5, [], {}]) assert.equal(isFightPose(wrong, counts), false);
  const cases = {
    'czas null (NaN w JSON)': (pose) => (pose.time = null),
    'czas świata ujemny': (pose) => (pose.world = -1),
    'runda ułamkowa': (pose) => (pose.round = 1.5),
    'zegar napisem': (pose) => (pose.left = '60'),
    'jeden zawodnik': (pose) => pose.fighters.pop(),
    'zawodnik null': (pose) => (pose.fighters[1] = null),
    'strona zero': (pose) => (pose.fighters[0].side = 0),
    'trzy paski': (pose) => pose.fighters[0].bars.pop(),
    'życie ponad pełne': (pose) => (pose.fighters[0].bars[0] = 1.2),
    'nieznany stan': (pose) => pose.fighters[0].states.push('flying'),
    'stany nie są listą': (pose) => (pose.fighters[0].states = 'out'),
    'za dużo stanów': (pose) => (pose.fighters[0].states = Array(6).fill('out')),
    'węzeł ułamkowy': (pose) => (pose.fighters[0].nodes[3] = 0.5),
    'węzeł bez końca': (pose) => (pose.fighters[0].nodes[3] = 1e300),
    'brak węzła': (pose) => pose.fighters[0].nodes.pop(),
    'dziura w węzłach': (pose) => delete pose.fighters[0].nodes[4],
  };
  for (const [name, change] of Object.entries(cases)) {
    const pose = structuredClone(good);
    change(pose);
    assert.equal(isFightPose(pose, counts), false, name);
  }
});
