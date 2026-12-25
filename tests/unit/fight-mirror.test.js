// Testy lustra walki (E17-03): mecz hosta idzie przez JSON i sieć z nierównym opóźnieniem, a gość ma zobaczyć to samo co
// host — obraz, zdarzenia i stany — i wszystko w jednej chwili: napis ani dźwięk nie może wyprzedzić obrazu.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBot } from '../../src/fight/bot.js';
import { FIGHT_CONFIG } from '../../src/fight/fight-config.js';
import { createFightMirror } from '../../src/fight/fight-mirror.js';
import { createFightPoseCapture, packFightEvent } from '../../src/fight/fight-pose.js';
import { createFightWorld } from '../../src/fight/fight-world.js';
import { FIGHTER_DRAWINGS } from '../../src/fight/fighter-drawings.js';
import { parseFighter } from '../../src/fight/fighter-parser.js';
import { createFighterSkin } from '../../src/fight/fighter-skin.js';
import { packFighter, unpackFighter } from '../../src/fight/fighter-wire.js';
import { createMatch } from '../../src/fight/match.js';
import { rosterFighter } from '../../src/fight/roster.js';
import { matchState, TWO_ARENAS } from './match-arena.js';

const FRAME = 1000 / 60;
const { delayMs } = FIGHT_CONFIG.mirror;
const overNetwork = (value) => JSON.parse(JSON.stringify(value));
const drawn = (name) => parseFighter(FIGHTER_DRAWINGS[name]).fighter;
const guestOf = (pair) => pair.map((fighter) => unpackFighter(overNetwork(packFighter(fighter))));

/** Losowanie z ziarnem: ten sam przebieg przy każdym uruchomieniu. */
function seeded(seed) {
  let value = seed;
  return () => (value = (value * 16807) % 2147483647) / 2147483647;
}

/** Środek masy z węzłów, które widać: ciało hosta podaje go z ostatniego kroku fizyki, a obraz wypada między krokami. */
function centerOf({ chains }, skin) {
  let [mass, x, y] = [0, 0, 0];
  chains.forEach(({ masses }, c) =>
    masses.forEach((value, k) => {
      mass += value;
      x += value * skin.chains[c].nodes[2 * k];
      y += value * skin.chains[c].nodes[2 * k + 1];
    }),
  );
  return [x / mass, y / mass];
}

/** Lustro z zegarem prowadzonym ręcznie; frame(ms) — następna klatka ekranu gościa. */
function mirrorOf(fighters, options = {}) {
  const guest = { now: 50_000, sent: [], paused: [] };
  guest.mirror = createFightMirror(fighters, {
    send: (intent, seenAt) => guest.sent.push([intent, seenAt]) > 0,
    onPaused: (paused) => guest.paused.push(paused),
    clock: () => guest.now,
    ...options,
  });
  guest.match = guest.mirror.match;
  guest.frame = (elapsed = FRAME) => {
    guest.now += elapsed;
    return guest.match.update(elapsed);
  };
  return guest;
}

/** Poza stojących zawodników; part zmienia pierwszego. */
function standing(pair, time, part = {}, { round = 1, world = time / 1000 } = {}) {
  const match = createMatch(createFightWorld(pair));
  const pose = overNetwork(createFightPoseCapture(match)(time));
  Object.assign(pose, { round, world });
  Object.assign(pose.fighters[0], part);
  return pose;
}

test('gość stawia arenę o nazwie od hosta, a nie pierwszą z listy; nieznanej nie zastępuje inną (D-44)', () => {
  const pair = [drawn('stickman'), drawn('squat')];
  const host = createFightWorld(pair, TWO_ARENAS, 'proba');
  const { match } = mirrorOf(guestOf(pair), { config: TWO_ARENAS, arena: host.arena.name });
  assert.deepEqual(match.arena, host.arena);
  match.fighters.forEach(({ body }, i) => assert.ok(Math.abs(body.centerX() - host.arena.starts[i].x) < 1, `zawodnik ${i}`));
  assert.throws(() => mirrorOf(guestOf(pair), { config: TWO_ARENAS, arena: 'inna' }), /inna/);
});

test('cały mecz przez sieć z rozrzutem: te same stany i zdarzenia w tej samej kolejności, każde razem ze swoim obrazem', () => {
  const pair = [drawn('stickman'), drawn('squat')];
  const host = createMatch(createFightWorld(pair));
  const random = seeded(5);
  const bots = [0, 1].map((index) => createBot(host, index, { level: 'hard', random }));
  const capture = createFightPoseCapture(host);
  const guest = mirrorOf(guestOf(pair));
  const { mirror, match } = guest;

  // Kanał uporządkowany: wiadomość nie wyprzedza poprzedniej, choćby sama szła krócej.
  const network = seeded(99);
  const flying = [];
  let hostNow = 0;
  let lastArrival = 0;
  const send = (deliver) => {
    lastArrival = Math.max(lastArrival, hostNow + 20 + 60 * network());
    flying.push({ arrival: lastArrival, deliver });
  };
  const [sentStates, sentEvents, poses] = [[], [], new Map()];
  host.onChange((state) => {
    sentStates.push(state);
    const copy = overNetwork(state);
    send(() => mirror.state(copy, false));
  });
  host.subscribe((event) => {
    const packed = overNetwork(packFightEvent(event));
    sentEvents.push(packed);
    send(() => mirror.event(packed));
  });

  const [seenStates, seenEvents] = [[], []];
  match.onChange((state) => {
    seenStates.push(state);
    if (state.phase === 'result') assert.ok(['ko', 'ringout'].includes(seenEvents.at(-1)?.type), 'wynik rundy nie wyprzedza jej końca');
    if (state.phase === 'countdown' && state.count === Math.ceil(FIGHT_CONFIG.match.countdownS)) assert.equal(match.fighters[0].life(), 1, 'nowa runda od razu na miejscach startu');
  });
  match.subscribe((event) => {
    seenEvents.push(event);
    // 0,1 ms: tyle ma zaokrąglenie czasu świata w pozie.
    assert.ok(match.time() >= event.time - 1e-4, `${event.type} z chwili ${event.time}, a na obrazie ${match.time()}`);
    assert.ok(match.time() - event.time < 0.2, `${event.type} spóźnione o ${match.time() - event.time} s`);
    if (event.type === 'hit') assert.ok(match.fighters[event.victim].life() <= event.life + 0.006, 'życie spadło w tej samej klatce');
  });

  host.setReady(0, true);
  host.setReady(1, true);
  let frames = 0;
  while (frames < 60 * 300 && !(match.state().phase === 'over')) {
    hostNow += FRAME;
    if (host.state().phase !== 'over') for (const bot of bots) bot.step();
    host.update(FRAME);
    if (frames % 4 === 0) {
      const pose = overNetwork(capture(hostNow));
      poses.set(pose.time, pose);
      send(() => mirror.pose(pose));
    }
    guest.now = 50_000 + hostNow - FRAME;
    while (flying.length > 0 && flying[0].arrival <= hostNow) flying.shift().deliver();
    guest.frame();
    frames += 1;
  }
  assert.equal(match.state().phase, 'over');
  assert.deepEqual(seenStates, overNetwork(sentStates).slice(0, seenStates.length));
  assert.equal(seenStates.length, sentStates.length);
  assert.deepEqual(seenEvents, sentEvents.slice(0, seenEvents.length));
  assert.ok(seenEvents.some(({ type }) => type === 'hit') && seenEvents.length > 10, `zdarzeń ${seenEvents.length}`);
});

test('obraz gościa zgadza się z ekranem hosta: tusz, środek masy, paski i stany', () => {
  for (const pair of [[drawn('stickman'), drawn('fourArmsFourLegs')], [rosterFighter('hydra'), rosterFighter('panda')]]) {
    const host = createMatch(createFightWorld(pair));
    const random = seeded(7);
    const bots = [0, 1].map((index) => createBot(host, index, { level: 'normal', random }));
    const capture = createFightPoseCapture(host);
    const guest = mirrorOf(guestOf(pair));
    const { match } = guest;
    const hostSkins = pair.map((fighter) => createFighterSkin(fighter));
    const guestSkins = match.fighters.map(({ fighter }) => createFighterSkin(fighter));
    host.setReady(0, true);
    host.setReady(1, true);
    const gaps = [[], []]; // u każdego zawodnika największe odstępstwo tuszu w każdej pozie
    let center = 0;
    for (let frame = 1; frame <= 700; frame += 1) {
      for (const bot of bots) bot.step();
      host.update(FRAME);
      if (frame % 4 !== 0) continue;
      // Każda poza pokazana dokładnie w swojej chwili: następna przychodzi dopiero potem.
      guest.mirror.pose(overNetwork(capture(frame * FRAME)));
      guest.frame(1000);
      for (let i = 0; i < 2; i += 1) {
        const [mine, theirs] = [match.fighters[i], host.fighters[i]];
        assert.equal(mine.body.size, theirs.body.size);
        assert.equal(mine.body.facing(), theirs.body.facing());
        assert.equal(mine.body.grounded(), theirs.body.grounded());
        assert.equal(mine.body.isStunned(), theirs.body.isStunned());
        assert.equal(mine.isOut(), theirs.isOut());
        assert.equal(mine.controls.guard(), theirs.controls.guard());
        for (const [seen, real] of [
          [mine.life(), theirs.life()],
          [mine.controls.energy(), theirs.controls.energy()],
          [mine.controls.dashWait(), theirs.controls.dashWait()],
          [mine.controls.guardWait(), theirs.controls.guardWait()],
        ]) assert.ok(Math.abs(seen - real) <= 0.0051, `pasek ${seen} zamiast ${real}`);
        host.show(i, hostSkins[i]);
        match.show(i, guestSkins[i]);
        const [x, y] = centerOf(pair[i], hostSkins[i]);
        center = Math.max(center, Math.abs(mine.body.centerX() - x), Math.abs(mine.body.centerY() - y));
        for (const skin of [hostSkins[i], guestSkins[i]]) {
          skin.fold(0, 1); // obrót na ekranie zaczyna się u gościa od pozy, więc ma własny test
          skin.pose();
        }
        let ink = 0;
        hostSkins[i].strokes.forEach(({ points }, k) => points.forEach((value, n) => (ink = Math.max(ink, Math.abs(value - guestSkins[i].strokes[k].points[n])))));
        gaps[i].push(ink);
      }
      assert.ok(Math.abs(match.time() - host.time()) <= 1e-4 && Math.abs(match.timeLeft() - host.timeLeft()) <= 0.0051);
    }
    // Trzy jednostki to na telefonie jeden piksel. Zwykle odstaje o mniej niż pół, a więcej tylko w pojedynczej pozie, gdy
    // część złoży się prawie na pół i zaokrąglenie węzłów przestawia krzywą: w 360 walkach 26 póz ze 126 tysięcy, z tego
    // jedna o więcej niż 10 jednostek (pomiar w E20).
    for (const own of gaps) {
      const [far, most] = [own.filter((gap) => gap >= 3), Math.max(...own)];
      assert.ok(far.length <= 1 && most < 10, `tusz odstaje w ${far.length} z ${own.length} póz, o ${most.toFixed(2)} jednostki areny`);
    }
    assert.ok(center < 0.3, `środek masy odstaje o ${center.toFixed(2)}`);
  }
});

test('do pierwszej pozy zawodnicy stoją tak, jak host postawi ich na początku meczu', () => {
  const pair = [rosterFighter('panda'), drawn('squat')];
  const { match } = mirrorOf(guestOf(pair));
  const host = createMatch(createFightWorld(pair));
  match.fighters.forEach(({ fighter, body, life, isOut }, i) => {
    const [mine, theirs] = [createFighterSkin(fighter), createFighterSkin(pair[i])];
    match.show(i, mine);
    host.show(i, theirs);
    mine.chains.forEach(({ nodes, widths }, k) => {
      nodes.forEach((value, n) => assert.ok(Math.abs(value - theirs.chains[k].nodes[n]) < 0.2));
      assert.equal(widths[0], theirs.chains[k].widths[0], 'patrzą na siebie');
    });
    assert.ok(Math.abs(body.centerX() - host.fighters[i].body.centerX()) < 0.2);
    assert.deepEqual([life(), isOut(), body.grounded()], [1, false, true]);
  });
  assert.equal(match.state().phase, 'ready');
  assert.equal(match.timeLeft(), FIGHT_CONFIG.match.roundS);
  assert.deepEqual(match.arena, host.arena);
});

test('zmiana strony: obrót na ekranie trwa tyle co u hosta, a nowa runda stawia zawodników bez obrotu', () => {
  const pair = [drawn('stickman'), drawn('squat')];
  const guest = mirrorOf(guestOf(pair));
  const { mirror, match } = guest;
  const skin = { chains: [], fold: (x, share) => Object.assign(skin, { x, share }) };
  const show = (pose) => {
    mirror.pose(pose);
    guest.frame(1000);
    match.show(0, skin);
    return skin.share;
  };
  const { showS } = FIGHT_CONFIG.turn;
  const { side } = standing(pair, 0).fighters[0];
  assert.equal(show(standing(pair, 1000)), 1, 'pierwsza poza to nie zwrot');
  assert.equal(show(standing(pair, 2000, { side: -side }, { world: 2 })), -1, 'chwila zwrotu wygląda jak przed nim');
  assert.ok(Math.abs(show(standing(pair, 2050, { side: -side }, { world: 2 + showS / 2 }))) < 1e-6, 'w połowie sama kreska');
  assert.ok(Math.abs(skin.x - match.fighters[0].body.centerX()) < 1e-9);
  assert.equal(show(standing(pair, 2100, { side: -side }, { world: 2 + showS })), 1);
  assert.equal(show(standing(pair, 3000, { side }, { world: 3, round: 2 })), 1, 'nowa runda');
});

test('stan i zdarzenie czekają na pierwszą pozę, która przyszła po nich, a przed pierwszą pozą nie czekają', () => {
  const pair = [drawn('stickman'), drawn('squat')];
  const guest = mirrorOf(guestOf(pair));
  const { mirror, match } = guest;
  const seen = [];
  match.onChange(({ phase }) => seen.push(phase));
  match.subscribe(({ type }) => seen.push(type));
  match.onMove(({ player, move }) => seen.push(`${move} ${player}`));
  mirror.state(matchState({ phase: 'round', round: 1 }), false);
  assert.deepEqual(seen, ['round'], 'nie ma jeszcze obrazu, na który trzeba by czekać');

  mirror.pose(standing(pair, 1000));
  guest.frame();
  guest.now += 60;
  mirror.event({ type: 'move', player: 1, move: 'dash' });
  mirror.event({ type: 'ko', time: 1.05, since: 1, attacker: 1, victim: 0 });
  mirror.state(matchState({ phase: 'result', round: 1, wins: [0, 1] }), false);
  for (let i = 0; i < 30; i += 1) guest.frame();
  assert.deepEqual(seen, ['round'], 'poza się spóźnia, więc czekają razem z nią');
  assert.equal(match.state().phase, 'round');
  mirror.pose(standing(pair, 1600));
  guest.frame(1000);
  assert.deepEqual(seen, ['round', 'dash 1', 'ko', 'result']);
  assert.deepEqual(match.state().wins, [0, 1]);
});

test('przerwa: napis czeka najwyżej tyle, ile spóźnia się obraz, choć host nie wysyła już póz', () => {
  const pair = [drawn('stickman'), drawn('squat')];
  const guest = mirrorOf(guestOf(pair));
  const { mirror, match } = guest;
  mirror.pose(standing(pair, 1000));
  guest.frame();
  const state = matchState({ phase: 'round', round: 1 });
  mirror.state(state, true);
  guest.frame(delayMs - 20);
  assert.deepEqual(guest.paused, []);
  guest.frame(30);
  assert.deepEqual(guest.paused, [true]);
  mirror.state(state, true);
  guest.frame(delayMs + 10);
  assert.deepEqual(guest.paused, [true], 'powtórzony stan niczego nie zmienia');
  mirror.state(matchState({ phase: 'round', round: 1, count: 3 }), false);
  mirror.pose(standing(pair, 9000));
  guest.frame(1000);
  assert.deepEqual(guest.paused, [true, false]);
  assert.equal(match.state().count, 3);
});

test('zamiar gościa idzie do hosta z chwilą obrazu, a lustro nie udaje, że zadziałał', () => {
  const pair = [drawn('stickman'), drawn('squat')];
  const guest = mirrorOf(guestOf(pair));
  const { mirror, match } = guest;
  mirror.pose(standing(pair, 1000, {}, { world: 12.5 }));
  guest.frame();
  const tap = { type: 'tap', x: 200, y: 10, power: 0.5 };
  assert.equal(match.act(1, tap), false);
  assert.equal(match.act(0, tap), false);
  assert.deepEqual(guest.sent, [[tap, 12.5]], 'zawodnikiem hosta gość nie steruje');
});

test('drążek trzymany przez całą przerwę rusza zawodnika także po niej, a puszczony nie', () => {
  const pair = [drawn('stickman'), drawn('squat')];
  const guest = mirrorOf(guestOf(pair));
  const { mirror, match } = guest;
  const state = matchState({ phase: 'round', round: 1 });
  mirror.state(state, false);
  match.act(1, { type: 'walk', x: -1 });
  mirror.state(state, true);
  mirror.state(state, false);
  assert.deepEqual(guest.sent.map(([intent]) => intent.x), [-1, -1]);
  match.act(1, { type: 'walk', x: 0 });
  mirror.state(state, true);
  mirror.state(state, false);
  assert.deepEqual(guest.sent.map(([intent]) => intent.x), [-1, -1, 0]);
});

test('poza innych zawodników jest pomijana, a błąd słuchacza nie zatrzymuje obrazu', () => {
  const pair = [drawn('stickman'), drawn('squat')];
  const guest = mirrorOf(guestOf(pair));
  const { mirror, match } = guest;
  mirror.pose(standing([pair[0], drawn('fourArmsFourLegs')], 1000));
  mirror.pose(null);
  assert.equal(guest.frame(), 0);
  const seen = [];
  match.onChange(() => {
    throw new Error('zły słuchacz');
  });
  const stop = match.onChange(({ phase }) => seen.push(phase));
  mirror.state(matchState({ phase: 'countdown', round: 1, count: 3 }), false);
  stop();
  mirror.state(matchState({ phase: 'countdown', round: 1, count: 2 }), false);
  assert.deepEqual(seen, ['countdown']);
  assert.throws(() => match.subscribe(null), TypeError);
});

test('nierówne wołanie klatek nie szarpie obrazu, a po ukrytej karcie obraz od razu jest bieżący', () => {
  const pair = [drawn('stickman'), drawn('squat')];
  let late = 0;
  const guest = mirrorOf(guestOf(pair), { clock: () => guest.now + late });
  const { mirror, match } = guest;
  const jitter = seeded(3);
  const steps = [];
  let last = null;
  for (let frame = 0; frame < 240; frame += 1) {
    late = 0;
    if (frame % 2 === 0) mirror.pose(standing(pair, 1000 + frame * FRAME)); // jak fightPoseIntervalMs
    late = 12 * jitter(); // tyle strona zwlekała z zawołaniem klatki
    guest.frame();
    if (frame > 60) steps.push(match.time() - last);
    last = match.time();
  }
  assert.ok(Math.max(...steps) - Math.min(...steps) < 0.002, `krok obrazu od ${Math.min(...steps)} do ${Math.max(...steps)} s`);
  // Karta ukryta na 5 s: klatek nie ma, a pozy dalej przychodzą.
  late = 0;
  for (let time = 240 * FRAME; time < 5240; time += 2 * FRAME) {
    guest.now += 2 * FRAME;
    mirror.pose(standing(pair, 1000 + time));
  }
  match.update(FRAME);
  assert.ok(match.time() > 5.9, `obraz z chwili ${match.time()}`);
});
