// Mecz host–gość (E17-02) na atrapie sieci i aren. Host: kiedy sesja go zaczyna i kończy, co wtedy dostaje gość i co
// z jego wiadomości trafia do walki. Gość: co pokazuje, co wysyła i kiedy wraca do kartki. Na końcu prawdziwy mecz przez
// obie sesje.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { APP_CONFIG } from '../../src/config/app-config.js';
import { createDrawing } from '../../src/drawing/strokes.js';
import { createBot } from '../../src/fight/bot.js';
import { createFightPoseCapture, isFightPose, packFightEvent } from '../../src/fight/fight-pose.js';
import { createFightWorld } from '../../src/fight/fight-world.js';
import { FIGHTER_DRAWINGS } from '../../src/fight/fighter-drawings.js';
import { parseFighter } from '../../src/fight/fighter-parser.js';
import { packFighter, unpackFighter } from '../../src/fight/fighter-wire.js';
import { createMatch } from '../../src/fight/match.js';
import { rosterFighter } from '../../src/fight/roster.js';
import { createGuestFightSession, createHostFightSession } from '../../src/network/fight-session.js';
import { ARENA_NAME, barePose, createFakeArena, matchState } from './match-arena.js';
import { createFakeNetwork } from './session-network.js';

const { guestSilenceMs, heartbeatIntervalMs, fightPoseIntervalMs, fightPoseMaxLagMs, fightSeenSlackMs, intentBurst } = APP_CONFIG.network;
const TAP = { type: 'tap', x: 10, y: 20, power: 0.5 };
const PRESS = { type: 'guard', down: true };
const RELEASE = { type: 'guard', down: false };

function draw(drawing, x = 100) {
  const id = drawing.beginStroke(x, 100);
  drawing.addPoint(id, x + 50, 200);
  drawing.endStroke(id);
}

// Sesja hosta z połączonym gościem, którego wiadomości wysyła test. `sent()` — co gość dostał od ostatniego pytania.
function setup(t, { openArena } = {}) {
  t.mock.method(console, 'warn', () => {});
  const net = createFakeNetwork();
  const beats = new Set();
  const shown = [];
  const arenas = [];
  const guestDrawing = createDrawing();
  let checked = 0;
  const session = createHostFightSession({
    guestDrawing,
    canEnter() {
      checked += 1;
      return true;
    },
    show: (state) => shown.push(state),
    openArena(choice, { onExit }) {
      const arena = openArena ? openArena(choice, { onExit }) : createFakeArena(choice, onExit);
      arenas.push(arena);
      return arena;
    },
    clock: {
      every(ms, callback) {
        assert.equal(ms, fightPoseIntervalMs);
        beats.add(callback);
        return () => beats.delete(callback);
      },
    },
  });
  session.attach(net.host);
  net.connect();
  net.fromGuest({ type: 'ready', ready: false }); // ekran gościa podaje swoją gotowość po każdym połączeniu
  net.deliver();
  let read = net.host.sent.length;
  const host = {
    net,
    session,
    shown,
    arenas,
    guestDrawing,
    beats,
    get checked() {
      return checked;
    },
    get arena() {
      return arenas.at(-1);
    },
    sent() {
      const fresh = net.host.sent.slice(read);
      read = net.host.sent.length;
      return fresh;
    },
    tick: () => [...beats].forEach((beat) => beat()),
    say(message) {
      net.fromGuest(message);
      net.deliver();
    },
    act: (intent, { number = 1, seenAt = 3.5 } = {}) => host.say({ type: 'intent', number, intent, seenAt }),
    start() {
      session.setFree(true);
      host.say({ type: 'ready', ready: true });
      session.setReady(true);
      return host.sent();
    },
  };
  return host;
}

const types = (messages) => messages.map(({ type }) => type);

test('mecz rusza, gdy gotowi są obaj: gość dostaje stan i obu zawodników, a gotowość się zużywa', (t) => {
  const host = setup(t);
  draw(host.guestDrawing);
  const sent = host.start();
  assert.equal(host.arenas.length, 1);
  assert.deepEqual(host.arena.choice, { drawing: host.guestDrawing.snapshot() }, 'arena dostaje rysunek gościa');
  assert.deepEqual(host.arena.readiness, [[0, true], [1, true]]);
  assert.deepEqual(sent, [
    { type: 'ready', ready: false }, // odpowiedź na gotowość gościa
    { type: 'ready', ready: true },
    { type: 'fight', active: true, number: 1, arena: ARENA_NAME, state: matchState(), paused: false },
    { type: 'fighter', number: 1, index: 0, fighter: { name: 'panda' } },
    { type: 'fighter', number: 1, index: 1, fighter: { name: 'hydra' } },
  ]);
  assert.deepEqual(host.shown.at(-1), { ready: false, opponent: 'drawing' });
});

test('gotowy zawodnik gościa (E17-05): arena dostaje samą nazwę, a w następnym meczu gość może grać rysunkiem', (t) => {
  const host = setup(t);
  draw(host.guestDrawing);
  host.session.setFree(true);
  host.say({ type: 'ready', ready: true, fighter: 'hydra' });
  host.session.setReady(true);
  assert.deepEqual(host.arena.choice, { name: 'hydra' });
  host.say({ type: 'ready', ready: true }); // w trakcie meczu to „Jeszcze raz”, a nie nowy wybór
  assert.equal(host.arenas.length, 1);
  host.say({ type: 'fight-leave', number: 1 });
  host.say({ type: 'ready', ready: true });
  host.session.setReady(true);
  assert.deepEqual(host.arena.choice, { drawing: host.guestDrawing.snapshot() });
});

test('gość gotowy po hoście też zaczyna mecz, a jeden gotowy — nie', (t) => {
  const host = setup(t);
  host.session.setFree(true);
  host.session.setReady(true);
  assert.equal(host.arenas.length, 0);
  host.say({ type: 'ready', ready: true });
  assert.equal(host.arenas.length, 1);
  assert.deepEqual(types(host.sent()), ['ready', 'ready', 'fight', 'fighter', 'fighter'], 'odpowiedź o gotowości przed meczem');
});

test('host zajęty (gra z botem): gotowi czekają, a cofnięta w tym czasie gotowość odwołuje mecz', (t) => {
  const host = setup(t);
  host.session.setReady(true);
  host.say({ type: 'ready', ready: true });
  assert.equal(host.arenas.length, 0);
  host.say({ type: 'ready', ready: false });
  host.session.setFree(true);
  assert.equal(host.arenas.length, 0);
  host.session.setFree(false);
  host.say({ type: 'ready', ready: true });
  assert.equal(host.arenas.length, 0);
  host.session.setFree(true);
  assert.equal(host.arenas.length, 1);
});

test('stan i zdarzenia idą od razu, a poza co takt — tylko nowa i tylko, gdy łącze nadąża', (t) => {
  const host = setup(t);
  host.start();
  const { arena, net } = host;
  arena.change({ phase: 'countdown', round: 1, count: 3 });
  const event = { type: 'ringout', victim: 1, time: 2.5, since: 2.5 };
  arena.emit(event);
  assert.deepEqual(host.sent(), [
    { type: 'fight', active: true, number: 1, arena: ARENA_NAME, state: matchState({ phase: 'countdown', round: 1, count: 3 }), paused: false },
    { type: 'fight-event', number: 1, event },
  ]);
  host.tick();
  assert.deepEqual(host.sent(), [], 'przed pierwszą klatką nie ma pozy');
  arena.lastPose = barePose(100);
  host.tick();
  host.tick();
  assert.deepEqual(host.sent(), [{ type: 'fight-pose', number: 1, ...barePose(100) }], 'ta sama poza idzie raz');
  arena.lastPose = barePose(120);
  net.host.clogged = true;
  host.tick();
  assert.deepEqual(host.sent(), []);
  net.host.clogged = false;
  net.host.lagMs = fightPoseMaxLagMs + 1; // kanał już pusty, ale gość jeszcze nie potwierdził tego, co jest w drodze
  host.tick();
  assert.deepEqual(host.sent(), []);
  net.host.lagMs = fightPoseMaxLagMs;
  arena.lastPose = barePose(140);
  host.tick();
  assert.deepEqual(host.sent().map(({ time }) => time), [140], 'po zatorze idzie świeża');
});

test('zamiary gościa sterują tylko jego zawodnikiem i niosą chwilę, którą widział', (t) => {
  const host = setup(t);
  host.start();
  host.act(TAP);
  host.act(PRESS, { seenAt: 7 });
  host.act({ type: 'walk', x: -1 });
  assert.deepEqual(host.arena.acts, [
    [1, { ...TAP, seenAt: 3.5 }],
    [1, { ...PRESS, seenAt: 7 }],
    [1, { type: 'walk', x: -1, seenAt: 3.5 }],
  ]);
  host.act(TAP, { number: 2 });
  assert.equal(host.arena.acts.length, 3, 'zamiar z innego meczu przepada');
});

test('zmyślona chwila obrony (E17-04): najdawniej ta, na którą pozwala zmierzone opóźnienie; stuknięcie zachowuje swoją', (t) => {
  let now = 0;
  t.mock.method(performance, 'now', () => now);
  const { net, ...host } = setup(t);
  host.start();
  const arena = host.arenas[0];
  for (; now <= 1000; now += 20) {
    arena.lastPose = barePose(now); // czas świata tej pozy to now / 1000
    host.tick();
  }
  now = 1000;
  net.host.delayMs = 80;
  const limit = (now - net.host.delayMs - fightSeenSlackMs) / 1000;
  const seenAts = [limit + 0.05, 0.1].map((seenAt) => {
    host.act(PRESS, { seenAt });
    return arena.acts.at(-1)[1].seenAt;
  });
  assert.deepEqual(seenAts, [limit + 0.05, limit]);
  host.act(TAP, { seenAt: 0.1 });
  assert.equal(arena.acts.at(-1)[1].seenAt, 0.1);
});

test('droga do gościa (E17-04): arena hosta dostaje ją z taktem póz, a gdy nie wiadomo, ile trwa, zostaje poprzednia', (t) => {
  const host = setup(t);
  host.start();
  host.tick();
  assert.equal(host.arena.trip, null);
  host.net.host.tripMs = 48;
  host.tick();
  assert.equal(host.arena.trip, 48);
  host.net.host.tripMs = null;
  host.tick();
  assert.equal(host.arena.trip, 48);
});

test('zalew stuknięć: do walki wchodzi tyle, ile wolno naraz, a puszczenie obrony i marsz zawsze', (t) => {
  t.mock.method(performance, 'now', () => 1000);
  const host = setup(t);
  host.start();
  for (let i = 0; i < 30; i += 1) host.act(TAP);
  assert.equal(host.arena.acts.length, intentBurst);
  host.act(RELEASE);
  host.act({ type: 'walk', x: 0 });
  assert.deepEqual(host.arena.acts.slice(intentBurst).map(([, { type }]) => type), ['guard', 'walk']);
});

test('w trakcie meczu gotowość i rysunek gościa niczego nie zmieniają w poczekalni ani nie zaczynają drugiego meczu', (t) => {
  const host = setup(t);
  draw(host.guestDrawing);
  host.start();
  const [checked, shown] = [host.checked, host.shown.length];
  // Odświeżona strona gościa: podaje, że rysuje, i przysyła rysunek od nowa; a potem ktoś, kto nie trzyma się zasad.
  host.say({ type: 'ready', ready: false });
  host.guestDrawing.load(host.guestDrawing.snapshot());
  host.say({ type: 'ready', ready: true });
  draw(host.guestDrawing, 300);
  host.session.setReady(true);
  assert.equal(host.checked, checked, 'rysunku nikt nie sprawdza');
  assert.equal(host.shown.length, shown);
  assert.equal(host.arenas.length, 1);
  assert.equal(host.arena.destroyed, 0);
  assert.deepEqual(host.sent(), [{ type: 'ready', ready: false }, { type: 'ready', ready: false }], 'tylko odpowiedzi');
  // O tym, czy gotowość coś znaczy, rozstrzyga mecz: w rundzie ją odrzuca, a po końcu to „Jeszcze raz”.
  assert.deepEqual(host.arena.readiness.slice(2), [[1, false], [1, true]]);
});

for (const [who, leave] of [
  ['host', (host) => host.arena.onExit()],
  ['gość', (host) => host.say({ type: 'fight-leave', number: 1 })],
]) {
  test(`${who} wychodzi z meczu: arena znika, gość wraca do kartki i nic więcej nie dostaje`, (t) => {
    const host = setup(t);
    host.start();
    leave(host);
    const { arena } = host;
    assert.equal(arena.destroyed, 1);
    assert.equal(arena.listeners, 0);
    assert.equal(host.beats.size, 0);
    assert.deepEqual(host.sent(), [{ type: 'fight', active: false }]);
    host.act(TAP);
    leave(host);
    assert.deepEqual(arena.acts, []);
    assert.equal(arena.destroyed, 1);
    assert.deepEqual(host.sent(), []);
    assert.deepEqual(host.shown.at(-1), { ready: false, opponent: 'drawing' });
  });
}

test('następny mecz chce nowej gotowości obu i ma następny numer, a spóźnione wiadomości poprzedniego go nie ruszają', (t) => {
  const host = setup(t);
  host.start();
  host.arena.onExit();
  host.session.setReady(true);
  assert.equal(host.arenas.length, 1, 'gotowość gościa zużył pierwszy mecz');
  host.say({ type: 'ready', ready: true });
  assert.equal(host.arenas.length, 2);
  assert.ok(host.sent().filter(({ type }) => type === 'fighter').every(({ number }) => number === 2));
  host.act(TAP, { number: 1 });
  host.say({ type: 'fight-leave', number: 1 });
  assert.deepEqual(host.arena.acts, []);
  assert.equal(host.arena.destroyed, 0);
});

test('arena, która się nie otwiera: ślad w dzienniku, kartka hosta się odblokowuje, a druga próba należy do niego', (t) => {
  const errors = t.mock.method(console, 'error', () => {});
  let isBroken = true;
  const host = setup(t, {
    openArena(choice, { onExit }) {
      if (isBroken) throw new Error('arena nie wstała (test)');
      return createFakeArena(choice, onExit);
    },
  });
  assert.deepEqual(host.start(), [{ type: 'ready', ready: false }, { type: 'ready', ready: true }, { type: 'ready', ready: false }]);
  assert.equal(errors.mock.callCount(), 1);
  assert.deepEqual(host.shown.at(-1), { ready: false, opponent: 'ready' });
  isBroken = false;
  host.session.setReady(true);
  assert.deepEqual(host.sent().map(({ number }) => number), [undefined, 1, 1, 1], 'nieudana próba nie zabiera numeru');
});

test('destroy w trakcie meczu („Wstecz” hosta) kończy go gościowi, a potem nic już nie zaczyna meczu', (t) => {
  const host = setup(t);
  host.start();
  host.session.destroy();
  assert.equal(host.arena.destroyed, 1);
  assert.equal(host.beats.size, 0);
  assert.deepEqual(host.sent(), [{ type: 'fight', active: false }]);
  host.session.setFree(true);
  host.arena.onExit();
  assert.deepEqual(host.sent(), []);
  assert.equal(host.arenas.length, 1);
});

// --- Przerwy i powroty u hosta ---

const pauses = (messages) => messages.filter(({ type }) => type === 'fight').map(({ paused }) => paused);

test('zerwanie wstrzymuje mecz i puszcza marsz oraz obronę gościa; wznawia go gotowość, a nie samo powitanie', (t) => {
  const host = setup(t);
  host.start();
  const { arena, net } = host;
  arena.lastPose = barePose(100);
  host.tick();
  host.sent();
  net.cut();
  assert.equal(arena.paused, true);
  assert.deepEqual(arena.acts, [[1, { type: 'walk', x: 0 }], [1, RELEASE]]);
  net.connect();
  host.tick();
  assert.equal(arena.paused, true, 'odświeżona strona nie ma jeszcze ekranu');
  assert.deepEqual(host.sent(), []);
  host.say({ type: 'ready', ready: false });
  assert.equal(arena.paused, false);
  host.tick();
  assert.deepEqual(host.sent(), [
    { type: 'fight', active: true, number: 1, arena: ARENA_NAME, state: matchState(), paused: false },
    { type: 'fighter', number: 1, index: 0, fighter: { name: 'panda' } },
    { type: 'fighter', number: 1, index: 1, fighter: { name: 'hydra' } },
    { type: 'ready', ready: false },
    { type: 'fight-pose', number: 1, ...barePose(100) }, // ta sama co przed przerwą: gość ma co pokazać od razu
  ]);
  assert.equal(host.arenas.length, 1);
});

test('gość odświeżył stronę, zanim host zauważył przerwę: mecz też czeka na jego gotowość', (t) => {
  const host = setup(t);
  host.start();
  host.net.connect(); // samo powitanie: stan hosta zostaje „connected”
  assert.equal(host.arena.paused, true);
  host.say({ type: 'ready', ready: false });
  assert.equal(host.arena.paused, false);
});

test('cisza gościa ponad próg wstrzymuje mecz, a pierwsza oznaka życia go wznawia', (t) => {
  assert.ok(guestSilenceMs > heartbeatIntervalMs, 'bezczynny gość odzywa się tylko pulsem');
  const host = setup(t);
  host.start();
  host.net.host.quietMs = guestSilenceMs;
  host.tick();
  assert.equal(host.arena.paused, false);
  host.net.host.quietMs = guestSilenceMs + 1;
  host.tick();
  host.tick();
  assert.equal(host.arena.paused, true);
  assert.deepEqual(pauses(host.sent()), [true], 'gość dowiaduje się raz');
  assert.deepEqual(host.arena.acts, [], 'połączenie trwa, więc to, co gość trzyma, zostaje');
  host.net.host.quietMs = 0;
  host.tick();
  assert.equal(host.arena.paused, false);
  assert.deepEqual(pauses(host.sent()), [false]);
});

test('ukryta karta hosta wstrzymuje mecz od razu, także zaczęty w tle; wznawia go dopiero brak wszystkich powodów', (t) => {
  const host = setup(t);
  host.session.setHidden(true);
  assert.equal(pauses(host.start()).at(-1), true);
  assert.equal(host.arena.paused, true);
  host.session.setHidden(false);
  assert.equal(host.arena.paused, false);
  assert.deepEqual(pauses(host.sent()), [false]);
  host.session.setHidden(true);
  host.net.host.quietMs = guestSilenceMs + 1;
  host.tick();
  host.session.setHidden(false);
  assert.equal(host.arena.paused, true, 'gość nadal milczy');
  host.net.host.quietMs = 0;
  host.tick();
  assert.equal(host.arena.paused, false);
});

test('ukryta karta gościa (E18-04) też wstrzymuje mecz, a to, co gość trzyma, zostaje; z innego meczu się nie liczy', (t) => {
  const host = setup(t);
  host.start();
  host.say({ type: 'fight-away', number: 2, away: true });
  assert.equal(host.arena.paused, false);
  host.say({ type: 'fight-away', number: 1, away: true });
  host.say({ type: 'fight-away', number: 1, away: true });
  assert.equal(host.arena.paused, true, 'od razu, bez czekania na takt');
  assert.deepEqual(pauses(host.sent()), [true]);
  assert.deepEqual(host.arena.acts, []);
  host.say({ type: 'fight-away', number: 1, away: false });
  assert.equal(host.arena.paused, false);
  assert.deepEqual(pauses(host.sent()), [false]);
});

test('do pokoju wchodzi inny gość: mecz poprzedniego się kończy, a nowy zaczyna od kartki', (t) => {
  const host = setup(t);
  host.start();
  host.net.host.emit({ type: 'welcome', guestId: 'innygosc1234' });
  assert.equal(host.arena.destroyed, 1);
  host.sent();
  host.say({ type: 'ready', ready: false });
  assert.deepEqual(host.sent(), [{ type: 'fight', active: false }, { type: 'ready', ready: false }]);
});

test('host bez meczu mówi to gościowi raz po każdym powitaniu, a nie przy każdej gotowości', (t) => {
  const host = setup(t);
  host.say({ type: 'ready', ready: true });
  assert.deepEqual(types(host.sent()), ['ready']);
  host.net.connect();
  host.say({ type: 'ready', ready: true });
  host.say({ type: 'ready', ready: false });
  assert.deepEqual(types(host.sent()), ['fight', 'ready', 'ready']);
});

// --- Gość ---

const DRAWING = { ready: false, opponent: 'drawing' };

// Arena gościa: zapisuje, co miała pokazać.
function createShownArena(fighters, handlers) {
  const arena = {
    fighters: structuredClone(fighters),
    ...handlers,
    states: [],
    poses: [],
    events: [],
    destroyed: 0,
    show: (state, paused) => arena.states.push([state, paused]),
    pose: (pose) => arena.poses.push(pose),
    event: (event) => arena.events.push(event),
    destroy: () => (arena.destroyed += 1),
  };
  return arena;
}

// Połączeni host i gość. `isFree` — arena gościa jest już wczytana; `openGuestArena` i `openHostArena` — własne areny.
function setupPair(t, { isFree = true, openGuestArena = createShownArena, openHostArena = (choice, { onExit }) => createFakeArena(choice, onExit) } = {}) {
  t.mock.method(console, 'warn', () => {});
  const net = createFakeNetwork();
  const beats = new Set();
  const pair = { net, hostArenas: [], guestArenas: [], shown: [], hostShown: [], refusals: 0 };
  // openHost i openGuest — nowa strona, jak po odświeżeniu: nowa sesja na tej samej sieci. Stara znika bez słowa, więc
  // najpierw się odpina: samo destroy to „Wstecz”.
  const [leaveHost, leaveGuest] = ['host', 'guest'].map((name) => () => {
    pair[`${name}Detach`]?.();
    pair[name]?.destroy();
  });
  pair.openHost = () => {
    leaveHost();
    pair.host = createHostFightSession({
      guestDrawing: createDrawing(),
      canEnter: () => true,
      show: (state) => pair.hostShown.push(state),
      openArena(...args) {
        pair.hostArenas.push(openHostArena(...args));
        return pair.hostArena;
      },
      clock: {
        every(ms, callback) {
          beats.add(callback);
          return () => beats.delete(callback);
        },
      },
    });
    pair.hostDetach = pair.host.attach(net.host);
    pair.host.setFree(true);
  };
  pair.openGuest = () => {
    leaveGuest();
    pair.guest = createGuestFightSession({
      show: (state) => pair.shown.push(state),
      onRefused: () => (pair.refusals += 1),
      openArena(...args) {
        const arena = openGuestArena(...args);
        pair.guestArenas.push(arena);
        return arena;
      },
    });
    pair.guestDetach = pair.guest.attach(net.guest);
    pair.guest.setFree(isFree);
  };
  Object.defineProperties(pair, {
    hostArena: { get: () => pair.hostArenas.at(-1) },
    guestArena: { get: () => pair.guestArenas.at(-1) },
  });
  pair.tick = () => {
    for (const beat of [...beats]) beat();
    net.deliver();
  };
  pair.start = () => {
    pair.host.setReady(true);
    pair.guest.setReady(true);
    net.deliver();
  };
  pair.reconnect = () => {
    net.connect();
    net.deliver();
  };
  pair.openHost();
  pair.openGuest();
  pair.reconnect();
  net.guest.sent.length = 0;
  return pair;
}

test('gość dostaje arenę z obu zawodnikami i stanem, a jego gotowość się zużywa', (t) => {
  const pair = setupPair(t);
  pair.start();
  assert.equal(pair.guestArenas.length, 1);
  assert.deepEqual(pair.guestArena.fighters, [{ name: 'panda' }, { name: 'hydra' }]);
  assert.equal(pair.guestArena.arena, ARENA_NAME, 'gość stawia arenę, którą wybrał host');
  assert.deepEqual(pair.guestArena.states, [[matchState(), false]]);
  assert.deepEqual(pair.shown.at(-1), DRAWING);
  pair.guest.setReady(true);
  assert.deepEqual(types(pair.net.guest.sent), ['ready'], 'kartka pod areną nic już nie wysyła');
});

test('stan, zdarzenia i pozy trafiają do areny w kolejności hosta', (t) => {
  const pair = setupPair(t);
  pair.start();
  const { hostArena, guestArena } = pair;
  hostArena.change({ phase: 'round', round: 1 });
  const event = { type: 'ringout', victim: 1, time: 2.5, since: 2.5 };
  hostArena.emit(event);
  hostArena.lastPose = barePose(100);
  pair.tick();
  assert.deepEqual(guestArena.states.at(-1), [matchState({ phase: 'round', round: 1 }), false]);
  assert.deepEqual(guestArena.events, [event]);
  assert.equal(guestArena.poses.length, 1);
  const { time, world, round, left, fighters } = guestArena.poses[0];
  assert.deepEqual({ time, world, round, left, fighters }, barePose(100));
});

test('zamiar gościa dochodzi do jego zawodnika z chwilą, którą widział; bez połączenia nie wychodzi', (t) => {
  const pair = setupPair(t);
  pair.start();
  assert.equal(pair.guestArena.act(TAP, 4.25), true);
  pair.net.deliver();
  assert.deepEqual(pair.hostArena.acts, [[1, { ...TAP, seenAt: 4.25 }]]);
  pair.net.cut();
  assert.equal(pair.guestArena.act(TAP, 4.5), false);
});

test('arena jeszcze się wczytuje: mecz czeka z ostatnim stanem, a nie z pierwszym', (t) => {
  const pair = setupPair(t, { isFree: false });
  pair.start();
  pair.hostArena.change({ phase: 'countdown', round: 1, count: 2 });
  pair.hostArena.lastPose = barePose(50);
  pair.tick();
  assert.equal(pair.guestArenas.length, 0);
  assert.deepEqual(pair.shown.at(-1), DRAWING);
  pair.guest.setFree(true);
  assert.deepEqual(pair.guestArena.states, [[matchState({ phase: 'countdown', round: 1, count: 2 }), false]]);
  pair.hostArena.lastPose = barePose(66);
  pair.tick();
  assert.equal(pair.guestArena.poses.length, 1);
});

test('„Jeszcze raz” gościa dochodzi do meczu, a po zerwaniu gość podaje to, co host już wie', (t) => {
  const pair = setupPair(t);
  pair.start();
  pair.hostArena.change({ phase: 'over', winner: 0 });
  pair.net.deliver();
  pair.guestArena.onAgain();
  pair.net.deliver();
  assert.deepEqual(pair.hostArena.readiness.at(-1), [1, true]);
  pair.hostArena.change({ phase: 'over', winner: 0, ready: [false, true] });
  pair.net.deliver();
  pair.net.cut();
  pair.net.connect();
  pair.net.deliver();
  assert.deepEqual(pair.hostArena.readiness.at(-1), [1, true], 'zamówienie nie przepada');
  assert.equal(pair.guestArenas.length, 1);
});

test('gość, który po zerwaniu wrócił już po końcu meczu, nie zamawia przypadkiem „Jeszcze raz”', (t) => {
  const pair = setupPair(t);
  pair.start();
  pair.net.cut();
  pair.hostArena.change({ phase: 'over', winner: 0 });
  pair.net.connect();
  pair.net.deliver();
  assert.deepEqual(pair.hostArena.readiness.at(-1), [1, false]);
});

test('gość wychodzi: kartka od razu, arena hosta się zamyka, a następny mecz to nowa arena', (t) => {
  const pair = setupPair(t);
  pair.start();
  pair.guestArena.onExit();
  assert.equal(pair.guestArena.destroyed, 1, 'nie czeka na hosta');
  pair.net.deliver();
  assert.equal(pair.hostArena.destroyed, 1);
  assert.deepEqual(pair.shown.at(-1), DRAWING);
  pair.start();
  assert.equal(pair.guestArenas.length, 2);
  assert.equal(pair.guestArena.destroyed, 0);
});

test('wiadomości, które minęły się z wyjściem gościa, nie otwierają areny od nowa', (t) => {
  const pair = setupPair(t);
  pair.start();
  pair.hostArena.change({ phase: 'round', round: 1 });
  pair.hostArena.lastPose = barePose(100);
  pair.guestArena.onExit();
  pair.tick();
  assert.equal(pair.guestArenas.length, 1);
  assert.deepEqual(pair.guestArena.states.length, 1);
  assert.equal(pair.hostArena.destroyed, 1);
});

test('host wychodzi: arena gościa się zamyka i gość wraca do kartki', (t) => {
  const pair = setupPair(t);
  pair.start();
  pair.hostArena.onExit();
  pair.net.deliver();
  assert.equal(pair.guestArena.destroyed, 1);
  assert.deepEqual(pair.shown.at(-1), DRAWING);
  pair.guest.setReady(true);
  assert.deepEqual(pair.shown.at(-1), { ready: true, opponent: 'drawing' });
});

test('arena gościa, która się nie otwiera (nieznany zawodnik): ślad w dzienniku i koniec meczu u obu', (t) => {
  const errors = t.mock.method(console, 'error', () => {});
  const pair = setupPair(t, {
    openGuestArena() {
      throw new Error('nieznany zawodnik (test)');
    },
  });
  pair.start();
  assert.equal(errors.mock.callCount(), 1);
  assert.equal(pair.hostArena.destroyed, 1);
  assert.deepEqual(pair.shown.at(-1), DRAWING);
  assert.deepEqual(types(pair.net.guest.sent), ['ready', 'fight-leave', 'ready']);
});

test('host bez meczu mówi to gotowemu gościowi: gotowość zostaje', (t) => {
  const pair = setupPair(t);
  pair.guest.setReady(true);
  pair.net.fromHost({ type: 'fight', active: false });
  pair.net.deliver();
  assert.equal(pair.shown.at(-1).ready, true);
});

test('gość zakrywa kartę: mecz stoi u obu, także zaczęty w tle i po zerwaniu, a po powrocie na kartę rusza', (t) => {
  const pair = setupPair(t);
  const isPaused = () => {
    pair.net.deliver();
    assert.equal(pair.guestArena.states.at(-1)[1], pair.hostArena.paused, 'oba ekrany mówią to samo');
    return pair.hostArena.paused;
  };
  pair.guest.setHidden(true); // bez meczu nie ma o czym mówić
  assert.deepEqual(pair.net.guest.sent, []);
  pair.start();
  assert.equal(isPaused(), true, 'host zaczął, gdy gość był w innej aplikacji');
  pair.guest.setHidden(false);
  assert.equal(isPaused(), false);
  pair.guest.setHidden(true);
  assert.equal(isPaused(), true);
  pair.net.cut();
  pair.reconnect();
  assert.equal(isPaused(), true, 'połączenie wróciło, ale gość dalej nie patrzy');
  pair.guest.setHidden(false);
  assert.equal(isPaused(), false);
  assert.equal(pair.guestArenas.length, 1);
});

test('gość odsłania kartę w przerwie połączenia: po powrocie mecz rusza', (t) => {
  const pair = setupPair(t);
  pair.start();
  pair.guest.setHidden(true);
  pair.net.deliver();
  pair.net.cut();
  pair.guest.setHidden(false);
  pair.reconnect();
  assert.equal(pair.hostArena.paused, false);
});

test('odmowa gotowości działa jak dotąd, a „Wstecz” gościa w trakcie meczu kończy go hostowi i nic już nie wychodzi', (t) => {
  const pair = setupPair(t);
  pair.guest.setReady(true);
  pair.net.fromHost({ type: 'ready-refused' });
  pair.net.deliver();
  assert.equal(pair.refusals, 1);
  pair.start();
  pair.guest.destroy();
  assert.equal(pair.guestArena.destroyed, 1);
  assert.equal(pair.net.guest.sent.at(-1).type, 'fight-leave');
  const count = pair.net.guest.sent.length;
  pair.guestArena.onExit();
  pair.guest.setFree(true);
  pair.net.deliver();
  assert.equal(pair.hostArena.destroyed, 1);
  assert.equal(pair.net.guest.sent.length, count);
  assert.equal(pair.guestArenas.length, 1);
});

test('„Wstecz” hosta w trakcie meczu: gość wraca do kartki, zanim pokój się zamknie', (t) => {
  const pair = setupPair(t);
  pair.start();
  pair.host.destroy();
  pair.net.deliver();
  assert.equal(pair.guestArena.destroyed, 1);
  assert.deepEqual(pair.shown.at(-1), DRAWING);
});

test('koniec prób łączenia zamyka arenę gościa, a „Połącz ponownie” otwiera ją z bieżącym stanem', (t) => {
  const pair = setupPair(t);
  pair.start();
  pair.net.cut();
  assert.equal(pair.guestArena.destroyed, 0, 'dopóki gość próbuje, arena czeka');
  pair.net.giveUp();
  assert.equal(pair.guestArena.destroyed, 1);
  assert.deepEqual(pair.shown.at(-1), { ready: false, opponent: 'absent' });
  pair.hostArena.change({ phase: 'round', round: 2 });
  pair.reconnect();
  assert.equal(pair.guestArenas.length, 2);
  assert.deepEqual(pair.guestArena.states.at(-1), [matchState({ phase: 'round', round: 2 }), false]);
  assert.equal(pair.hostArena.destroyed, 0);
});

test('„Jeszcze raz” gościa nie staje się gotowością do nowego meczu, gdy starego już nie ma', (t) => {
  const pair = setupPair(t);
  const askAgain = () => {
    pair.start();
    pair.hostArena.change({ phase: 'over', winner: 0, ready: [false, true] });
    pair.net.deliver();
    pair.net.cut();
  };
  askAgain();
  pair.openHost(); // host odświeża stronę
  pair.host.setReady(true);
  pair.reconnect();
  assert.equal(pair.guestArena.destroyed, 1);
  assert.deepEqual(pair.hostShown.at(-1), { ready: true, opponent: 'drawing' });
  assert.equal(pair.hostArenas.length, 1);
  askAgain();
  pair.hostArena.onExit(); // host wychodzi w przerwie i od razu jest gotowy
  pair.host.setReady(true);
  pair.reconnect();
  assert.equal(pair.hostArenas.length, 2);
  assert.deepEqual(pair.hostShown.at(-1), { ready: true, opponent: 'drawing' });
  pair.guest.setReady(true);
  pair.net.deliver();
  assert.equal(pair.hostArenas.length, 3);
});

test('gość wyszedł w przerwie i już wybrał następnego zawodnika: po powrocie host zna jego gotowość', (t) => {
  const pair = setupPair(t);
  pair.start();
  pair.net.cut();
  pair.guestArena.onExit();
  pair.guest.setReady(true, 'panda');
  pair.reconnect();
  assert.equal(pair.hostArena.destroyed, 1);
  assert.deepEqual(pair.hostShown.at(-1), { ready: false, opponent: 'ready' });
  assert.deepEqual(pair.shown.at(-1), { ready: true, opponent: 'drawing' });
  pair.host.setReady(true);
  pair.net.deliver();
  assert.deepEqual(pair.hostArena.choice, { name: 'panda' });
  assert.equal(pair.guestArenas.length, 2);
});

test('zerwanie: arena gościa stoi, a po powrocie ta sama arena idzie dalej', (t) => {
  const pair = setupPair(t);
  pair.start();
  pair.hostArena.change({ phase: 'round', round: 2 });
  pair.net.deliver();
  pair.net.cut();
  assert.deepEqual(pair.guestArena.states.at(-1), [matchState({ phase: 'round', round: 2 }), true]);
  assert.equal(pair.hostArena.paused, true);
  pair.reconnect();
  assert.deepEqual(pair.guestArena.states.at(-1), [matchState({ phase: 'round', round: 2 }), false]);
  assert.equal(pair.hostArena.paused, false);
  assert.equal(pair.guestArenas.length, 1);
  assert.equal(pair.guestArena.destroyed, 0);
});

test('odświeżenie gościa w trakcie: nowa strona od razu dostaje arenę z bieżącym stanem, a mecz idzie dalej', (t) => {
  const pair = setupPair(t);
  pair.start();
  pair.hostArena.change({ phase: 'round', round: 2, wins: [1, 0] });
  pair.net.deliver();
  pair.net.connect();
  pair.openGuest();
  pair.net.deliver();
  assert.equal(pair.guestArenas.length, 2);
  assert.deepEqual(pair.guestArena.states, [[matchState({ phase: 'round', round: 2, wins: [1, 0] }), false]]);
  assert.equal(pair.hostArenas.length, 1);
  assert.equal(pair.hostArena.destroyed, 0);
  assert.equal(pair.guestArena.act(TAP, 1), true);
  pair.net.deliver();
  assert.deepEqual(pair.hostArena.acts.at(-1), [1, { ...TAP, seenAt: 1 }]);
});

test('odświeżenie hosta kończy mecz: gość wraca do kartki, a następny mecz zaczyna numery od nowa', (t) => {
  const pair = setupPair(t);
  pair.start();
  pair.net.cut();
  pair.openHost();
  pair.reconnect();
  assert.equal(pair.guestArena.destroyed, 1);
  assert.deepEqual(pair.shown.at(-1), DRAWING);
  pair.start();
  assert.equal(pair.guestArenas.length, 2);
  // Tak samo, gdy z meczu o tym numerze gość sam wyszedł tuż przed przerwą.
  pair.guestArena.onExit();
  pair.net.cut();
  pair.openHost();
  pair.reconnect();
  pair.start();
  assert.equal(pair.guestArenas.length, 3);
  assert.equal(pair.guestArena.destroyed, 0);
});

test('wyjście w przerwie połączenia — gościa albo hosta — druga strona poznaje po powrocie', (t) => {
  const pair = setupPair(t);
  pair.start();
  pair.net.cut();
  pair.guestArena.onExit();
  assert.equal(pair.guestArena.destroyed, 1);
  assert.equal(pair.hostArena.destroyed, 0);
  pair.reconnect();
  assert.equal(pair.hostArena.destroyed, 1);
  assert.equal(pair.guestArenas.length, 1, 'arena nie wraca');
  pair.start();
  pair.net.cut();
  pair.hostArena.onExit();
  assert.equal(pair.guestArena.destroyed, 0);
  pair.reconnect();
  assert.equal(pair.guestArena.destroyed, 1);
  assert.deepEqual(pair.shown.at(-1), DRAWING);
});

test('prawdziwy mecz przez obie sesje: gość gra zamiarami do końca, widzi to samo co host i chce jeszcze raz', (t) => {
  // Bot gościa stuka częściej niż człowiek, więc zegar bramki idzie razem z walką, a nie z testem.
  const clock = { ms: 0 };
  t.mock.method(performance, 'now', () => clock.ms);
  const fighters = [parseFighter(FIGHTER_DRAWINGS.stickman).fighter, rosterFighter('hydra')];
  let match;
  const pair = setupPair(t, {
    openHostArena() {
      match = createMatch(createFightWorld(fighters));
      const capture = createFightPoseCapture(match);
      return {
        ...match,
        fighters: fighters.map(packFighter),
        subscribe(listener) {
          const stops = [match.subscribe((event) => listener(packFightEvent(event))), match.onMove((move) => listener({ type: 'move', ...move }))];
          return () => stops.forEach((stop) => stop());
        },
        pose: () => capture(clock.ms),
        destroy() {},
      };
    },
    openGuestArena(wires, handlers) {
      const seen = wires.map((wire) => unpackFighter(wire));
      assert.ok(seen.every(Boolean), 'gość zna obu zawodników');
      const counts = seen.map(({ chains }) => chains.reduce((sum, { nodes }) => sum + nodes.length / 2, 0));
      const arena = createShownArena(wires, handlers);
      return Object.assign(arena, {
        pose(pose) {
          assert.ok(isFightPose(pose, counts));
          arena.poses.push(pose);
        },
      });
    },
  });
  pair.start();
  const arena = pair.guestArena;
  assert.equal(arena.states[0][0].phase, 'countdown', 'pierwszy stan to już odliczanie');
  const heard = [];
  match.subscribe((event) => heard.push(event.type));
  match.onMove(({ player, move }) => heard.push(`${move} ${player}`));
  let seed = 5;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const seenAt = () => arena.poses.at(-1)?.world ?? 0;
  const bots = [
    createBot(match, 0, { level: 'easy', random }),
    createBot({ ...match, act: (_, intent) => arena.act(intent, seenAt()) }, 1, { level: 'hard', random }),
  ];
  for (let step = 0; match.state().phase !== 'over' && step < 40_000; step += 1) {
    for (const bot of bots) bot.step();
    pair.net.deliver();
    match.update(1000 / 60);
    clock.ms += 1000 / 60;
    if (step % 4 === 0) pair.tick();
  }
  pair.net.deliver();
  const [state] = arena.states.at(-1);
  assert.equal(state.phase, 'over');
  assert.deepEqual(state, match.state());
  assert.ok(state.wins[1] > 0, `gość naprawdę walczy (${state.wins.join(':')})`);
  assert.deepEqual(arena.events.map(({ type, player, move }) => (type === 'move' ? `${move} ${player}` : type)), heard);
  for (const move of ['tap 0', 'tap 1']) assert.ok(heard.includes(move), `gość słyszy ${move}`);
  assert.ok(arena.poses.length > 100);

  arena.onAgain();
  pair.net.deliver();
  assert.deepEqual(arena.states.at(-1)[0].ready, [false, true], 'czeka na hosta');
  match.setReady(0, true);
  pair.net.deliver();
  assert.equal(arena.states.at(-1)[0].phase, 'countdown');
  assert.deepEqual(arena.states.at(-1)[0].wins, [0, 0]);
  assert.equal(pair.guestArenas.length, 1, 'ta sama arena');
});
