import { test } from 'node:test';
import assert from 'node:assert/strict';
import { APP_CONFIG } from '../../src/config/app-config.js';
import { createHistory } from '../../src/drawing/history.js';
import { createDrawing, sheetFrame } from '../../src/drawing/strokes.js';
import { createGuestConnection, createGuestSession, createHostSession } from '../../src/network/network.js';
import { PROTOCOL_VERSION, createMessageDecoder, encodeMessage } from '../../src/network/protocol.js';
import { isValidRoomCode } from '../../src/network/room-code.js';
import { performanceMeter } from '../../src/utils/performance.js';

const {
  maxRoomCodeAttempts,
  handshakeTimeoutMs,
  closeLingerMs,
  pointBatchMs,
  sendHighWaterBytes,
  heartbeatIntervalMs,
  heartbeatTimeoutMs,
  reconnectDelaysMs,
  reconnectWindowMs,
} = APP_CONFIG.network;

// Sieć w pamięci z API peer-manager.js: uchwyt peera (listen, connect, reconnect, destroy) i połączenia (send,
// close, listen, bufferedAmount). Ramki docierają asynchronicznie (setImmediate), jak w prawdziwym kanale; zegary
// setTimeout testy przestawiają ręcznie. `buffered` udaje bajty czekające w kanale (zatkane łącze), a `lost` —
// ramki ginące po drodze bez zamknięcia połączenia (telefon bez zasięgu): true albo funkcja wybierająca ramki.
// Utrata serwera (loseSignaling) zabiera pokój z serwera, ale otwarte połączenia zostawia; ponowna rejestracja
// udaje się, gdy `signalingDown` jest false — póki jest true, nowy gość też się nie zarejestruje.
function createFakeNetwork() {
  const rooms = new Map();
  const handles = [];
  const pairs = [];
  /** błędy, którymi kończą się kolejne rejestracje hosta (np. zajęty kod) */
  const hostOpenErrors = [];
  /** kody, pod którymi host próbował się rejestrować — po kolei, także nieudane próby */
  const hostOpens = [];
  let nextGuest = 1;

  const codeError = (code) => Object.assign(new Error(code), { code });

  function eventQueue() {
    let listener = null;
    const queued = [];
    return {
      emit: (event) => (listener ? listener(event) : queued.push(event)),
      listen(next) {
        listener = next;
        while (queued.length) listener(queued.shift());
      },
    };
  }

  function createLink(remoteId) {
    const events = eventQueue();
    let other = null;
    const link = {
      remoteId,
      open: true,
      sent: [],
      buffered: 0,
      lost: false,
      bufferedAmount: () => link.buffered,
      // Droga połączenia (E9-03): domyślnie nieznana (null), jak bez statystyk; `routeFor` pozwala oddać ją później.
      route: () => (network.routeFor ? network.routeFor(link) : Promise.resolve(network.route)),
      connectTo(peer) {
        other = peer;
      },
      send(text) {
        if (!link.open) return false;
        link.sent.push(text);
        const lost = typeof link.lost === 'function' ? link.lost(text) : link.lost;
        if (!lost) setImmediate(() => other.receive(text));
        return true;
      },
      receive(text) {
        if (link.open) events.emit({ type: 'data', data: text });
      },
      // Jak w PeerJS: zamykający dostaje `close` od razu, druga strona — po chwili.
      close() {
        if (!link.open) return;
        link.open = false;
        events.emit({ type: 'close' });
        setImmediate(() => other.closeByRemote());
      },
      closeByRemote() {
        if (!link.open) return;
        link.open = false;
        events.emit({ type: 'close' });
      },
      listen: events.listen,
    };
    return link;
  }

  async function openPeer({ roomCode } = {}) {
    if (roomCode !== undefined) {
      hostOpens.push(roomCode);
      const failure = hostOpenErrors.shift();
      if (failure) throw codeError(failure);
      if (rooms.has(roomCode)) throw codeError('room-code-taken');
    } else if (network.signalingDown) {
      throw codeError('signaling');
    }
    const events = eventQueue();
    const links = [];
    const handle = {
      id: roomCode === undefined ? `gosc-${nextGuest++}` : `live-creature-${roomCode}`,
      roomCode,
      destroyed: false,
      disconnected: false,
      reconnects: 0,
      listen: events.listen,
      events,
      links,
      async connect(code, { onAnswer = () => {} } = {}) {
        const room = rooms.get(code);
        if (!room) throw codeError('room-not-found');
        // Kroki łączenia jak w peer-manager.js (E9-03): host milczy (`no-answer`) albo odpowiada, a drogi nie ma
        // (`p2p-failed`) — kolejne próby biorą kody z `connectFailures`.
        const failure = network.connectFailures.shift();
        if (failure !== 'no-answer') onAnswer();
        if (failure) throw codeError(failure);
        const guestSide = createLink(room.id);
        const hostSide = createLink(handle.id);
        guestSide.connectTo(hostSide);
        hostSide.connectTo(guestSide);
        links.push(guestSide);
        room.links.push(hostSide);
        pairs.push({ guestSide, hostSide });
        setImmediate(() => room.events.emit({ type: 'incoming', link: hostSide }));
        return guestSide;
      },
      // Jak w peer-manager.js: tylko odłączony peer rejestruje się ponownie, a wynik przychodzi zdarzeniem.
      reconnect() {
        if (handle.destroyed || !handle.disconnected) return false;
        handle.reconnects += 1;
        handle.disconnected = false;
        setImmediate(() => {
          if (handle.destroyed) return;
          if (network.signalingDown) {
            network.loseSignaling(handle);
          } else {
            if (roomCode !== undefined) rooms.set(roomCode, handle);
            events.emit({ type: 'signaling-restored' });
          }
        });
        return true;
      },
      destroy() {
        if (handle.destroyed) return;
        handle.destroyed = true;
        if (roomCode !== undefined) rooms.delete(roomCode);
        for (const link of links) link.close();
      },
    };
    if (roomCode !== undefined) rooms.set(roomCode, handle);
    handles.push(handle);
    return handle;
  }

  const network = {
    openPeer,
    rooms,
    handles,
    pairs,
    hostOpenErrors,
    hostOpens,
    signalingDown: false,
    /** kody, którymi kończą się kolejne łączenia gości z istniejącym pokojem */
    connectFailures: [],
    route: null,
    routeFor: null,
    // Serwer zgubił peera: nikt go nie znajdzie, ale jego połączenia działają dalej.
    loseSignaling(handle) {
      handle.disconnected = true;
      if (handle.roomCode !== undefined && rooms.get(handle.roomCode) === handle) rooms.delete(handle.roomCode);
      handle.events.emit({ type: 'error', error: codeError('signaling') });
      handle.events.emit({ type: 'signaling-lost' });
    },
    // Zerwanie sieci: obie strony dowiadują się o zamknięciu, nikt go nie zlecił.
    cutAll() {
      for (const { guestSide, hostSide } of pairs) {
        guestSide.closeByRemote();
        hostSide.closeByRemote();
      }
    },
  };
  return network;
}

// Ramki krążą przez setImmediate — kilka obrotów pętli wystarcza na powitanie i odpowiedzi.
async function settle(rounds = 20) {
  for (let i = 0; i < rounds; i += 1) await new Promise((resolve) => setImmediate(resolve));
}

// Zdarzenia sesji: stany, wiadomości, drogi i kroki łączenia (E9-03) oraz powitania (welcome — u hosta identyfikator
// przyjętego gościa, E6-06, u gościa tryb pokoju, E10-03). `sequence` — stany i kroki w kolejności nadejścia.
function record(session) {
  const states = [];
  const messages = [];
  const welcomes = [];
  const routes = [];
  const steps = [];
  const sequence = [];
  session.subscribe((event) => {
    if (event.type === 'state') {
      states.push(event.error ? `${event.state}:${event.error}` : event.state);
      sequence.push(states.at(-1));
    } else if (event.type === 'welcome') welcomes.push('guestId' in event ? event.guestId : event.mode);
    else if (event.type === 'route') routes.push(event.route);
    else if (event.type === 'step') {
      steps.push(event.step);
      sequence.push(`krok:${event.step}`);
    } else messages.push(event.message);
  });
  return { states, messages, welcomes, routes, steps, sequence };
}

// Date też: kolejka rysunku odmierza czas paczki zegarem.
async function connectedPair(t, { net = createFakeNetwork(), hostDrawing, guestDrawing } = {}) {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const host = createHostSession({ drawing: hostDrawing, openPeer: net.openPeer });
  const hostLog = record(host);
  await host.open();
  const guest = createGuestSession({ drawing: guestDrawing, openPeer: net.openPeer });
  const guestLog = record(guest);
  const joining = guest.join(host.roomCode);
  await settle();
  assert.equal(await joining, true);
  return { net, host, hostLog, guest, guestLog };
}

test('host otwiera pokój: opening → waiting, z poprawnym kodem w zdarzeniu', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const net = createFakeNetwork();
  const host = createHostSession({ openPeer: net.openPeer });
  const events = [];
  host.subscribe((event) => events.push(event));
  const code = await host.open();
  assert.ok(isValidRoomCode(code), code);
  assert.equal(host.roomCode, code);
  assert.deepEqual(events.map((event) => event.state), ['opening', 'waiting']);
  assert.equal(events[1].roomCode, code);
  assert.ok(net.rooms.has(code));
  await assert.rejects(host.open(), /tylko raz/);
});

test('zajęty kod: host losuje nowy bez pokazywania błędu; po wyczerpaniu prób — room-code-taken', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const net = createFakeNetwork();
  net.hostOpenErrors.push('room-code-taken', 'room-code-taken');
  const host = createHostSession({ openPeer: net.openPeer });
  const { states } = record(host);
  assert.ok(await host.open());
  assert.deepEqual(states, ['opening', 'waiting']);
  assert.equal(net.handles.length, 1);

  const unlucky = createFakeNetwork();
  unlucky.hostOpenErrors.push(...Array(maxRoomCodeAttempts).fill('room-code-taken'));
  const host2 = createHostSession({ openPeer: unlucky.openPeer });
  const log2 = record(host2);
  assert.equal(await host2.open(), null);
  assert.deepEqual(log2.states, ['opening', 'error:room-code-taken']);
  assert.equal(unlucky.hostOpenErrors.length, 0, `${maxRoomCodeAttempts} prób`);
});

test('błąd serwera przy otwieraniu pokoju: stan error z kodem', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const net = createFakeNetwork();
  net.hostOpenErrors.push('signaling');
  const host = createHostSession({ openPeer: net.openPeer });
  const { states } = record(host);
  assert.equal(await host.open(), null);
  assert.deepEqual(states, ['opening', 'error:signaling']);
  assert.equal(host.send({ type: 'snapshot-request' }), false);
});

test('gość z kodem w złym formacie: invalid-code, bez łączenia', async () => {
  const net = createFakeNetwork();
  const guest = createGuestSession({ openPeer: net.openPeer });
  const { states } = record(guest);
  assert.equal(await guest.join('ABCD'), false);
  assert.deepEqual(states, ['error:invalid-code']);
  assert.equal(net.handles.length, 0);
  assert.throws(() => createGuestSession({ guestId: 'ZŁY' }), TypeError);
});

test('nieistniejący pokój: room-not-found', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const net = createFakeNetwork();
  const guest = createGuestSession({ openPeer: net.openPeer });
  const { states } = record(guest);
  assert.equal(await guest.join('K7QM'), false);
  assert.deepEqual(states, ['connecting', 'error:room-not-found']);
  assert.ok(net.handles[0].destroyed, 'peer gościa zwolniony');
});

test('powitanie: obie strony połączone dopiero po hello → welcome; wiadomości płyną z guestId', async (t) => {
  const { host, hostLog, guest, guestLog } = await connectedPair(t);
  assert.deepEqual(guestLog.states, ['connecting', 'connected']);
  assert.deepEqual(hostLog.states, ['opening', 'waiting', 'connecting', 'connected']);
  assert.equal(host.guestId, guest.guestId);

  assert.equal(guest.send({ type: 'stroke-end', strokeId: 1 }), true);
  assert.equal(host.send({ type: 'creature', alive: true }), true);
  // Rysunek ponad jedną ramkę: idzie w częściach i wraca w całości.
  const points = Array.from({ length: 6000 }, (_, i) => (i % 2 ? 999.9 : 1999.9));
  const drawing = { version: 1, width: 2000, height: 1000, strokes: [{ id: 7, points }] };
  assert.equal(guest.send({ type: 'snapshot', drawing }), true);
  await settle();

  assert.deepEqual(hostLog.messages, [
    { type: 'stroke-end', guestId: guest.guestId, strokeId: 1 },
    { type: 'snapshot', guestId: guest.guestId, drawing },
  ]);
  assert.deepEqual(guestLog.messages, [{ type: 'creature', guestId: guest.guestId, alive: true }]);
});

test('pokój zajęty: drugi gość dostaje room-busy, pierwszy zostaje połączony', async (t) => {
  const { net, host, hostLog, guest } = await connectedPair(t);
  const intruder = createGuestSession({ openPeer: net.openPeer });
  const { states } = record(intruder);
  const joining = intruder.join(host.roomCode);
  await settle();
  assert.equal(await joining, false);
  assert.deepEqual(states, ['connecting', 'error:room-busy']);
  assert.equal(host.state, 'connected');
  assert.equal(host.guestId, guest.guestId);
  assert.equal(hostLog.states.at(-1), 'connected');
  t.mock.timers.tick(closeLingerMs);
  await settle();
  assert.equal(guest.state, 'connected');
});

test('ten sam gość nowym połączeniem (odświeżenie strony) zastępuje stare', async (t) => {
  const { net, host, hostLog, guest } = await connectedPair(t);
  const again = createGuestSession({ guestId: guest.guestId, openPeer: net.openPeer });
  const againLog = record(again);
  const joining = again.join(host.roomCode);
  await settle();
  assert.equal(await joining, true);
  assert.equal(guest.state, 'disconnected', 'stare połączenie zamknięte przez hosta');
  assert.equal(host.state, 'connected');
  assert.ok(!hostLog.states.slice(3).includes('waiting'), 'host nie pokazuje „czekam na gościa” w trakcie podmiany');
  host.send({ type: 'snapshot-request' });
  await settle();
  assert.deepEqual(againLog.messages, [{ type: 'snapshot-request', guestId: guest.guestId }]);
});

test('host zgłasza każde przyjęcie gościa (welcome, E6-06) — także tego samego ponownie, gdy stan się nie zmienia', async (t) => {
  const { net, host, hostLog, guest } = await connectedPair(t);
  assert.deepEqual(hostLog.welcomes, [guest.guestId]);
  // Aplikacja odpowiada na przyjęcie pełnym stanem: gość dostaje go po welcome, już połączony.
  host.subscribe((event) => {
    if (event.type === 'welcome') host.send({ type: 'creature', alive: false });
  });
  // Ten sam gość nowym połączeniem (odświeżenie strony): stan hosta zostaje `connected` bez zdarzenia stanu,
  // więc o ponownym przyjęciu mówi tylko welcome.
  const again = createGuestSession({ guestId: guest.guestId, openPeer: net.openPeer });
  const againLog = record(again);
  const joining = again.join(host.roomCode);
  await settle();
  assert.equal(await joining, true);
  assert.deepEqual(hostLog.states, ['opening', 'waiting', 'connecting', 'connected'], 'bez nowego zdarzenia stanu');
  assert.deepEqual(hostLog.welcomes, [guest.guestId, guest.guestId]);
  assert.deepEqual(againLog.states, ['connecting', 'connected']);
  assert.deepEqual(againLog.messages, [{ type: 'creature', guestId: guest.guestId, alive: false }]);
  // Odmowa (pokój zajęty) nie jest przyjęciem.
  const intruder = createGuestSession({ openPeer: net.openPeer });
  const intruding = intruder.join(host.roomCode);
  await settle();
  assert.equal(await intruding, false);
  assert.deepEqual(hostLog.welcomes, [guest.guestId, guest.guestId]);
});

test('tryb pokoju (E10-03): host podaje go w każdym welcome, a gość dostaje go zdarzeniem tuż przed connected', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const net = createFakeNetwork();
  const host = createHostSession({ mode: 'duel', openPeer: net.openPeer });
  await host.open();
  const connection = createGuestConnection({ openPeer: net.openPeer });
  const order = [];
  connection.subscribe((event) => {
    if (event.type === 'state') order.push(event.state);
    else if (event.type === 'welcome') order.push(`welcome:${event.mode}`);
  });
  connection.join(host.roomCode);
  await settle();
  assert.deepEqual(order, ['connecting', 'welcome:duel', 'connected']);
  // Każde ponowne powitanie (po zerwaniu) niesie tryb od nowa — host mógł się w przerwie zmienić.
  net.cutAll();
  await settle();
  t.mock.timers.tick(reconnectDelaysMs[0]);
  await settle();
  assert.deepEqual(order.slice(3), ['reconnecting', 'welcome:duel', 'connected']);
  // Host bez trybu (sprzed E10-03) — gość dostaje null i sam przyjmuje Zabawę.
  const oldHost = createHostSession({ openPeer: net.openPeer });
  await oldHost.open();
  const guest = createGuestSession({ openPeer: net.openPeer });
  const guestLog = record(guest);
  const joining = guest.join(oldHost.roomCode);
  await settle();
  assert.equal(await joining, true);
  assert.deepEqual(guestLog.welcomes, [null]);
  assert.throws(() => createHostSession({ mode: 'Duel' }), TypeError);
});

test('słuchacz welcome może zamknąć sesję gościa (tryb, którego aplikacja nie zna): bez connected i bez migawki', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const net = createFakeNetwork();
  const hostDrawing = createDrawing();
  const host = createHostSession({ drawing: hostDrawing, mode: 'team-2', openPeer: net.openPeer });
  const hostLog = record(host);
  await host.open();
  const guest = createGuestSession({ drawing: createDrawing(), openPeer: net.openPeer });
  const guestLog = record(guest);
  guest.subscribe((event) => {
    if (event.type === 'welcome') guest.close();
  });
  const joining = guest.join(host.roomCode);
  await settle();
  assert.equal(await joining, false);
  assert.deepEqual(guestLog.states, ['connecting', 'closed']);
  assert.deepEqual(guestLog.welcomes, ['team-2']);
  const sentTypes = () => net.pairs[0].guestSide.sent.map((frame) => JSON.parse(frame).type);
  assert.deepEqual(sentTypes(), ['hello'], 'zamknięta sesja nie wysyła migawki');
  t.mock.timers.tick(heartbeatIntervalMs * 3);
  t.mock.timers.tick(closeLingerMs);
  await settle();
  assert.deepEqual(sentTypes(), ['hello'], 'ani pulsu');
  assert.equal(host.state, 'waiting', 'pokój wolny dla następnego gościa');
  assert.equal(hostLog.states.at(-1), 'waiting');
});

test('droga połączenia (E9-03): po powitaniu host i gość ogłaszają ją zdarzeniem route, a odmowa drogi nie ma', async (t) => {
  const relayed = { kind: 'relay', protocol: 'udp' };
  const net = createFakeNetwork();
  net.route = relayed;
  const { host, hostLog, guestLog } = await connectedPair(t, { net });
  await settle();
  assert.deepEqual(hostLog.routes, [relayed]);
  assert.deepEqual(guestLog.routes, [relayed]);
  assert.deepEqual([hostLog.messages, guestLog.messages], [[], []], 'droga to nie wiadomość od drugiej strony');

  // Odmowa (pokój zajęty) nie ma drogi do ogłoszenia — host ogłasza tylko przyjęte połączenie.
  const intruder = createGuestSession({ openPeer: net.openPeer });
  const intruderLog = record(intruder);
  intruder.join(host.roomCode);
  await settle();
  assert.deepEqual(hostLog.routes, [relayed]);
  assert.deepEqual(intruderLog.routes, []);
});

test('droga zmienia się w trakcie (przekaźnik → bezpośrednio): odczyt co kilka pulsów i zdarzenie tylko przy zmianie', async (t) => {
  const relayed = { kind: 'relay', protocol: 'udp' };
  const direct = { kind: 'direct', protocol: 'udp' };
  const net = createFakeNetwork();
  net.route = relayed;
  const { hostLog, guestLog } = await connectedPair(t, { net });
  await settle();
  // Ta sama droga przy kolejnych odczytach niczego nie ogłasza.
  await passGradually(t, 4 * heartbeatIntervalMs * 3);
  assert.deepEqual([hostLog.routes, guestLog.routes], [[relayed], [relayed]]);
  // ICE przeszło na drogę bezpośrednią — obie strony dowiadują się przy najbliższym odczycie (co 3 pulsy).
  net.route = direct;
  await passGradually(t, heartbeatIntervalMs * 3);
  assert.deepEqual([hostLog.routes, guestLog.routes], [[relayed, direct], [relayed, direct]]);
  // Droga chwilowo nieznana (statystyki bez pary) nie jest zmianą.
  net.route = null;
  await passGradually(t, heartbeatIntervalMs * 3);
  net.route = direct;
  await passGradually(t, heartbeatIntervalMs * 3);
  assert.deepEqual([hostLog.routes, guestLog.routes], [[relayed, direct], [relayed, direct]]);
});

test('droga nieznana (statystyki bez wybranej pary): połączenie działa, zdarzenia route nie ma', async (t) => {
  const { guest, hostLog, guestLog } = await connectedPair(t);
  await settle();
  assert.equal(guest.state, 'connected');
  assert.deepEqual([hostLog.routes, guestLog.routes], [[], []]);
});

test('droga, która przychodzi po końcu połączenia, przepada', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const net = createFakeNetwork();
  const late = [];
  net.routeFor = () =>
    new Promise((resolve) => {
      late.push(resolve);
    });
  const host = createHostSession({ openPeer: net.openPeer });
  const hostLog = record(host);
  await host.open();
  const guest = createGuestSession({ openPeer: net.openPeer });
  const guestLog = record(guest);
  guest.join(host.roomCode);
  await settle();
  assert.equal(late.length, 2, 'obie strony pytają o drogę po powitaniu');
  guest.close();
  t.mock.timers.tick(closeLingerMs);
  await settle();
  for (const resolve of late) resolve({ kind: 'direct', protocol: 'udp' });
  await settle();
  assert.deepEqual([hostLog.routes, guestLog.routes], [[], []]);
});

test('połączenie gościa przekazuje drogę każdej udanej sesji, także po ponownym połączeniu', async (t) => {
  const direct = { kind: 'direct', protocol: 'udp' };
  const net2 = createFakeNetwork();
  net2.route = direct;
  const { log } = await connectedGuest(t, { net: net2 });
  await settle();
  assert.deepEqual(log.routes, [direct]);
  net2.cutAll();
  await settle();
  t.mock.timers.tick(reconnectDelaysMs[0]);
  await settle();
  assert.deepEqual(log.routes, [direct, direct]);
  assert.deepEqual(log.messages, []);
});

test('sendLatest (E6-06): wiadomość idzie, gdy łącze nadąża, a przy zatkanym przepada zamiast czekać w kolejce', async (t) => {
  const { net, host, guest, guestLog } = await connectedPair(t);
  const hostLink = net.pairs[0].hostSide;
  const pose = (time) => ({
    type: 'pose',
    number: 1,
    time,
    spine: [500, 200, 500, 400, 500, 600],
    girth: [1, 1.05, 0.98],
    open: 1,
    look: [0, 0],
    frame: [-200, 0, 1400, 1000],
  });
  assert.equal(host.sendLatest(pose(16)), true);
  hostLink.buffered = sendHighWaterBytes + 1;
  assert.equal(host.sendLatest(pose(33)), false, 'zatkane łącze — poza przepada');
  assert.equal(host.send({ type: 'snapshot-request' }), true, 'zwykła wysyłka nie przepada');
  hostLink.buffered = sendHighWaterBytes;
  assert.equal(host.sendLatest(pose(50)), true, 'na progu łącze jeszcze nadąża');
  await settle();
  assert.deepEqual(
    guestLog.messages.map((message) => message.time ?? message.type),
    [16, 'snapshot-request', 50],
  );
  assert.deepEqual(guestLog.messages[0], { ...pose(16), guestId: guest.guestId });
  guest.close();
  await settle();
  assert.equal(host.sendLatest(pose(66)), false, 'bez gościa');
  host.close();
  assert.equal(host.sendLatest(pose(83)), false, 'po zamknięciu pokoju');
});

test('sendLatest z maxLagMs (E17-04): za wiadomością idzie ping, a gdy odpowiedzi nie wracają, następna przepada', async (t) => {
  const { net, host, guest } = await connectedPair(t);
  const [hostLink, guestLink] = [net.pairs[0].hostSide, net.pairs[0].guestSide];
  const message = { type: 'control', granted: true };
  const sentSince = (count) => hostLink.sent.slice(count).map((text) => JSON.parse(text).type);
  let before = hostLink.sent.length;
  assert.equal(host.sendLatest(message, { maxLagMs: 400 }), true);
  assert.deepEqual(sentSince(before), ['control', 'ping']);
  await settle();

  // Odpowiedź wróciła, więc czas bez pingów w drodze niczego nie blokuje.
  t.mock.timers.tick(500);
  guestLink.lost = (text) => JSON.parse(text).type === 'pong';
  assert.equal(host.sendLatest(message, { maxLagMs: 400 }), true);
  await settle();
  t.mock.timers.tick(400);
  assert.equal(host.sendLatest(message, { maxLagMs: 400 }), true, 'na progu łącze jeszcze nadąża');
  t.mock.timers.tick(1);
  before = hostLink.sent.length;
  assert.equal(host.sendLatest(message, { maxLagMs: 400 }), false, 'gość nie potwierdza');
  assert.equal(host.sendLatest(message), true, 'bez progu liczy się tylko kolejka kanału');
  assert.deepEqual(sentSince(before), ['control']);
  assert.equal(guest.state, 'connected');
});

test('stery gościa (E6-07): polecenia gościa idą do aplikacji hosta obok rysunku; sendLatest gościa przy zatkanym łączu przepada', async (t) => {
  const { hostDrawing, guestDrawing } = drawingPair();
  const { net, host, hostLog, guest, guestLog } = await connectedPair(t, { hostDrawing, guestDrawing });
  const guestLink = net.pairs[0].guestSide;
  const point = (x) => ({ type: 'point', x, y: 400 });
  const poke = { type: 'poke', x: 120, y: 400, mode: 'push', reach: 53.3, seenAt: 4321.5 };
  assert.equal(createGuestSession({ openPeer: net.openPeer }).sendLatest(point(1)), false, 'przed powitaniem');
  assert.equal(host.send({ type: 'control', granted: true }), true);
  assert.equal(guest.sendLatest(point(100)), true);
  guestLink.buffered = sendHighWaterBytes + 1;
  assert.equal(guest.sendLatest(point(110)), false, 'zatkane łącze — punkt przepada');
  assert.equal(guest.send(poke), true, 'szturchnięcie nie przepada');
  assert.equal(guest.send({ type: 'point' }), true, 'palec zszedł z lustra — tego też nie wolno zgubić');
  guestLink.buffered = sendHighWaterBytes;
  assert.equal(guest.sendLatest(point(130)), true, 'na progu łącze jeszcze nadąża');
  assert.equal(guest.send({ type: 'behavior-request', name: 'follow' }), true);
  drawStroke(guestDrawing, 50, 50);
  await pass(t, pointBatchMs);
  const id = guest.guestId;
  assert.deepEqual(guestLog.messages, [{ type: 'control', guestId: id, granted: true }]);
  // Rysunek nanosi sesja na model hosta, a polecenia trafiają do aplikacji — w kolejności wysłania.
  assert.deepEqual(hostLog.messages, [
    { ...point(100), guestId: id },
    { ...poke, guestId: id },
    { type: 'point', guestId: id },
    { ...point(130), guestId: id },
    { type: 'behavior-request', guestId: id, name: 'follow' },
  ]);
  assert.deepEqual(picture(hostDrawing), picture(guestDrawing));
  guest.close();
  assert.equal(guest.sendLatest(point(140)), false, 'po wyjściu');
  // Pożegnanie musi dojść w tym teście: obsłużone w następnym, odwołałoby zegar o tym samym numerze z jego atrapy.
  await settle();
});

test('wiadomość gościa o rysunku (E15-05): host ma już wszystkie wcześniejsze kreski, także przy zatkanym łączu', async (t) => {
  const { hostDrawing, guestDrawing } = drawingPair();
  const { net, host, guest } = await connectedPair(t, { hostDrawing, guestDrawing });
  const seen = [];
  host.subscribe((event) => {
    if (event.type === 'message') seen.push({ ready: event.message.ready, picture: picture(hostDrawing) });
  });
  net.pairs[0].guestSide.buffered = sendHighWaterBytes + 1;
  drawStroke(guestDrawing, 50, 50);
  drawStroke(guestDrawing, 150, 80);
  await pass(t, pointBatchMs);
  assert.equal(hostDrawing.strokes.length, 0, 'kreski czekają na wolne łącze');
  assert.equal(guest.send({ type: 'ready', ready: true }), true);
  const whenReady = picture(guestDrawing);
  drawStroke(guestDrawing, 250, 90); // kreska po wiadomości czeka dalej
  await pass(t, pointBatchMs);
  assert.deepEqual(seen, [{ ready: true, picture: whenReady }]);
  assert.equal(hostDrawing.strokes.length, 2);
  net.pairs[0].guestSide.buffered = 0;
  await pass(t, pointBatchMs);
  assert.deepEqual(picture(hostDrawing), picture(guestDrawing));
  guest.close();
  await settle();
});

test('gość wychodzi (bye): host wraca do czekania i nie ma do kogo wysyłać', async (t) => {
  const { host, hostLog, guest, guestLog } = await connectedPair(t);
  guest.close();
  assert.equal(guest.state, 'closed');
  await settle();
  assert.equal(host.state, 'waiting');
  assert.equal(host.guestId, null);
  assert.equal(host.send({ type: 'creature', alive: false }), false);
  assert.equal(guest.send({ type: 'stroke-end', strokeId: 1 }), false);
  assert.deepEqual(hostLog.messages, [], 'bye nie trafia do aplikacji jako wiadomość');
  assert.equal(guestLog.states.at(-1), 'closed');
});

test('zerwanie sieci: gość disconnected, host czeka na powrót gościa', async (t) => {
  const { net, host, guest } = await connectedPair(t);
  net.cutAll();
  await settle();
  assert.equal(guest.state, 'disconnected');
  assert.equal(host.state, 'waiting');
  assert.ok(net.handles.find((handle) => handle.roomCode === undefined).destroyed, 'peer gościa zwolniony');
});

test('host zamyka pokój: gość dostaje room-closed, peer hosta znika po chwili', async (t) => {
  const { net, host, guest } = await connectedPair(t);
  host.close();
  assert.equal(host.state, 'closed');
  await settle();
  assert.equal(guest.state, 'error');
  assert.equal(guest.error, 'room-closed');
  const hostHandle = net.handles.find((handle) => handle.roomCode !== undefined);
  assert.equal(hostHandle.destroyed, false, 'pożegnanie ma czas dojść');
  t.mock.timers.tick(closeLingerMs);
  assert.equal(hostHandle.destroyed, true);
  assert.equal(net.rooms.size, 0);
});

test('host nie odpowiada na powitanie: gość kończy z błędem handshake', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const net = createFakeNetwork();
  await net.openPeer({ roomCode: 'K7QM' }); // „host”, który niczego nie odsyła
  const guest = createGuestSession({ openPeer: net.openPeer });
  const { states } = record(guest);
  const joining = guest.join('K7QM');
  await settle();
  t.mock.timers.tick(handshakeTimeoutMs);
  assert.equal(await joining, false);
  assert.deepEqual(states, ['connecting', 'error:handshake']);
});

test('kroki łączenia gościa (E9-03): serwer → odpowiedź hosta → droga → powitanie, wszystkie przed połączeniem', async (t) => {
  const { guestLog, hostLog } = await connectedPair(t);
  assert.deepEqual(guestLog.sequence, ['connecting', 'krok:server', 'krok:answer', 'krok:path', 'krok:greeting', 'connected']);
  assert.deepEqual(hostLog.steps, [], 'host nie ma kroków gościa');
});

test('host milczy albo sieć nie ma drogi: osobne kody i kroki, na których łączenie stanęło', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const net = createFakeNetwork();
  const host = createHostSession({ openPeer: net.openPeer });
  await host.open();
  for (const [failure, lastStep] of [['no-answer', 'answer'], ['p2p-failed', 'path']]) {
    net.connectFailures.push(failure);
    const guest = createGuestSession({ openPeer: net.openPeer });
    const log = record(guest);
    assert.equal(await guest.join(host.roomCode), false);
    assert.deepEqual(log.states, ['connecting', `error:${failure}`]);
    assert.equal(log.steps.at(-1), lastStep, failure);
  }
  assert.equal(host.state, 'waiting');
});

test('host milczy: pierwsze dołączenie kończy się no-answer od razu, a po zerwaniu seria prób trwa dalej', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const net = createFakeNetwork();
  const host = createHostSession({ openPeer: net.openPeer });
  await host.open();
  net.connectFailures.push('no-answer');
  const first = createGuestConnection({ openPeer: net.openPeer });
  const firstLog = record(first);
  first.join(host.roomCode);
  await settle();
  assert.deepEqual(firstLog.states, ['connecting', 'error:no-answer']);
  await passGradually(t, reconnectWindowMs);
  assert.equal(first.state, 'error', 'pierwsze dołączenie się nie powtarza');
  first.close();
});

test('host milczy w trakcie serii prób (np. wraca z uśpienia): gość łączy się, gdy host znów odpowiada', async (t) => {
  const { net, connection, log } = await connectedGuest(t);
  assert.deepEqual(log.steps, ['server', 'answer', 'path', 'greeting'], 'połączenie gościa przekazuje kroki');
  net.connectFailures.push('no-answer', 'no-answer');
  net.cutAll();
  await passGradually(t, reconnectDelaysMs[0] + reconnectDelaysMs[1] + reconnectDelaysMs[2] + 500);
  assert.equal(connection.state, 'connected');
  assert.deepEqual(log.states, ['connecting', 'connected', 'reconnecting', 'connected']);
  assert.equal(net.connectFailures.length, 0);
});

test('połączenie bez powitania jest zamykane po czasie i nie blokuje pokoju', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const net = createFakeNetwork();
  const host = createHostSession({ openPeer: net.openPeer });
  await host.open();
  const silent = await (await net.openPeer()).connect(host.roomCode);
  await settle();
  assert.equal(host.state, 'connecting');
  t.mock.timers.tick(handshakeTimeoutMs);
  await settle();
  assert.equal(host.state, 'waiting');
  assert.equal(silent.open, false);
});

test('zamknięcie pokoju w trakcie powitania odwołuje zegar powitania', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const net = createFakeNetwork();
  const host = createHostSession({ openPeer: net.openPeer });
  await host.open();
  await (await net.openPeer()).connect(host.roomCode);
  await settle();
  assert.equal(host.state, 'connecting');
  host.close();
  t.mock.timers.tick(closeLingerMs); // peer hosta znika i sam zamyka swoje połączenia
  const closes = t.mock.method(net.pairs[0].hostSide, 'close');
  t.mock.timers.tick(handshakeTimeoutMs);
  assert.equal(closes.mock.callCount(), 0, 'po końcu pokoju zegar powitania niczego już nie zamyka');
});

test('inna wersja protokołu: host odmawia (protocol) i czeka dalej; gość rozpoznaje starszego hosta', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const net = createFakeNetwork();
  const host = createHostSession({ openPeer: net.openPeer });
  await host.open();
  const newer = await (await net.openPeer()).connect(host.roomCode);
  const replies = [];
  newer.listen((event) => event.type === 'data' && replies.push(JSON.parse(event.data)));
  newer.send(JSON.stringify({ protocol: PROTOCOL_VERSION + 1, type: 'hello', guestId: 'nowszygosc12' }));
  await settle();
  assert.deepEqual(replies, [{ protocol: PROTOCOL_VERSION, type: 'reject', guestId: 'nowszygosc12', reason: 'protocol' }]);
  t.mock.timers.tick(closeLingerMs);
  await settle();
  assert.equal(newer.open, false);
  assert.equal(host.state, 'waiting');

  // Gość i host w innej wersji: odpowiedź hosta nie przechodzi przez dekoder gościa.
  const olderHost = await net.openPeer({ roomCode: 'B86X' });
  olderHost.listen((event) => {
    if (event.type !== 'incoming') return;
    event.link.listen((linkEvent) => {
      if (linkEvent.type !== 'data') return;
      const { guestId } = JSON.parse(linkEvent.data);
      event.link.send(JSON.stringify({ protocol: PROTOCOL_VERSION + 1, type: 'welcome', guestId }));
    });
  });
  const guest = createGuestSession({ openPeer: net.openPeer });
  const { states } = record(guest);
  const joining = guest.join('B86X');
  await settle();
  assert.equal(await joining, false);
  assert.deepEqual(states, ['connecting', 'error:protocol']);
});

test('host pomija wiadomości przed powitaniem, z cudzym guestId i po odmowie', async (t) => {
  const { net, host, hostLog, guest } = await connectedPair(t);
  const rogue = await (await net.openPeer()).connect(host.roomCode);
  const send = (message) => encodeMessage(message).forEach((frame) => rogue.send(frame));
  send({ type: 'stroke-end', guestId: 'obcygosc1234', strokeId: 3 }); // przed powitaniem
  send({ type: 'hello', guestId: 'obcygosc1234' }); // pokój zajęty → odmowa
  send({ type: 'hello', guestId: guest.guestId }); // po odmowie — bez znaczenia, choć to „właściwy” gość
  await settle();
  assert.deepEqual(hostLog.messages, []);
  assert.equal(host.guestId, guest.guestId);
  assert.equal(guest.state, 'connected');

  // Ramka z identyfikatorem innego gościa na połączeniu przyjętego gościa też nie przechodzi.
  const guestLink = net.pairs[0].guestSide;
  encodeMessage({ type: 'stroke-end', guestId: 'obcygosc1234', strokeId: 4 }).forEach((frame) => guestLink.send(frame));
  await settle();
  assert.deepEqual(hostLog.messages, []);
});

test('zamknięcie w trakcie łączenia: closed, join kończy się false, peer zwolniony', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const net = createFakeNetwork();
  const host = createHostSession({ openPeer: net.openPeer });
  await host.open();
  const guest = createGuestSession({ openPeer: net.openPeer });
  const { states } = record(guest);
  const joining = guest.join(host.roomCode);
  guest.close();
  await settle();
  assert.equal(await joining, false);
  assert.deepEqual(states, ['connecting', 'closed']);
  t.mock.timers.tick(closeLingerMs + handshakeTimeoutMs);
  await settle();
  assert.ok(net.handles.filter((handle) => handle.roomCode === undefined).every((handle) => handle.destroyed));
  assert.equal(host.state, 'waiting');
});

test('dekoder gościa w teście czyta odmowę hosta — kontrola atrapy', () => {
  // Atrapa przenosi ramki bez zmian; tu tylko upewnienie, że odmowa to poprawna wiadomość K-2.
  const [frame] = encodeMessage({ type: 'reject', guestId: 'abcdefgh1234', reason: 'room-busy' });
  assert.equal(createMessageDecoder({ sender: 'host' }).decode(frame).message.reason, 'room-busy');
});

// --- Rysunek na żywo (E3-06) ---

// Rysunek bez identyfikatorów kresek: host numeruje kreski po swojemu (K-2), porównuje się kartkę, kształt i grubość.
function picture(drawing) {
  const { version, width, height, strokes } = drawing.snapshot();
  return { version, width, height, strokes: strokes.map(({ id, ...stroke }) => stroke) };
}

function drawingPair() {
  const hostDrawing = createDrawing();
  const guestDrawing = createDrawing();
  guestDrawing.setSheet(sheetFrame(360, 560));
  return { hostDrawing, guestDrawing };
}

// Czas mija, a ramki dochodzą.
async function pass(t, ms) {
  t.mock.timers.tick(ms);
  await settle();
}

const sentOfType = (link, type) => link.sent.filter((frame) => frame.includes(`"type":"${type}"`)).length;

test('rysunek podany po powitaniu (E10-03): w zdarzeniu welcome migawka jest pierwszą wiadomością, a później idzie od razu', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const net = createFakeNetwork();
  const { hostDrawing, guestDrawing } = drawingPair();
  const early = guestDrawing.beginStroke(10, 10);
  guestDrawing.addPoint(early, 50, 80);
  guestDrawing.endStroke(early);
  const host = createHostSession({ drawing: hostDrawing, mode: 'play', openPeer: net.openPeer });
  await host.open();
  // Gość bez trybu w adresie: ekran trybu i jego rysunek powstają dopiero w pierwszym zdarzeniu welcome.
  const connection = createGuestConnection({ openPeer: net.openPeer });
  let screenReady = false;
  connection.subscribe((event) => {
    if (event.type !== 'welcome' || screenReady) return;
    screenReady = true;
    connection.useDrawing(guestDrawing);
  });
  connection.join(host.roomCode);
  await settle();
  assert.equal(connection.state, 'connected');
  const sentTypes = (link) => link.sent.map((frame) => JSON.parse(frame).type);
  assert.deepEqual(sentTypes(net.pairs[0].guestSide), ['hello', 'snapshot']);
  assert.deepEqual(picture(hostDrawing), picture(guestDrawing));
  assert.throws(() => connection.useDrawing(createDrawing()), /ma już rysunek/);
  // Następna sesja (po zerwaniu) zaczyna od migawki tego samego rysunku, jak z rysunkiem z opcji.
  const line = guestDrawing.beginStroke(200, 300);
  guestDrawing.addPoint(line, 220, 330);
  net.cutAll();
  await settle();
  guestDrawing.endStroke(line);
  await pass(t, reconnectDelaysMs[0]);
  assert.equal(connection.state, 'connected');
  assert.deepEqual(sentTypes(net.pairs[1].guestSide).slice(0, 2), ['hello', 'snapshot']);
  assert.deepEqual(picture(hostDrawing), picture(guestDrawing));

  // Rysunek podany, gdy sesja jest już połączona (tryb wczytywany przez import()): migawka idzie od razu.
  const late = createGuestSession({ openPeer: net.openPeer });
  const lateDrawing = createDrawing();
  connection.close();
  await pass(t, closeLingerMs);
  const joining = late.join(host.roomCode);
  await settle();
  assert.equal(await joining, true);
  assert.deepEqual(sentTypes(net.pairs[2].guestSide), ['hello']);
  late.useDrawing(lateDrawing);
  await settle();
  assert.deepEqual(sentTypes(net.pairs[2].guestSide), ['hello', 'snapshot']);
  assert.deepEqual(picture(hostDrawing), picture(lateDrawing));
});

test('rysunek na żywo: host ma ten sam rysunek co gość po kreskach, cofaniu, czyszczeniu i ponownym połączeniu', async (t) => {
  const { hostDrawing, guestDrawing } = drawingPair();
  // Kreska sprzed dołączenia przychodzi w migawce zaraz po powitaniu.
  const early = guestDrawing.beginStroke(10, 10);
  guestDrawing.addPoint(early, 50, 80);
  guestDrawing.endStroke(early);
  const { net, host, hostLog, guest, guestLog } = await connectedPair(t, { hostDrawing, guestDrawing });
  assert.deepEqual(picture(hostDrawing), picture(guestDrawing));

  let seed = 5;
  const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const anywhere = () => [random() * guestDrawing.width, random() * guestDrawing.height];
  // Losowe rysowanie z cofaniem, czyszczeniem (z nową kartką) i chwilami zatkanego łącza.
  async function drawRandomly(rounds) {
    const link = net.pairs.at(-1).guestSide;
    for (let round = 0; round < rounds; round += 1) {
      if (random() < 0.1) link.buffered = link.buffered ? 0 : sendHighWaterBytes + 1;
      const roll = random();
      if (roll < 0.12 && !guestDrawing.isEmpty) {
        guestDrawing.removeStroke(guestDrawing.strokes.at(-1).id);
      } else if (roll < 0.16) {
        guestDrawing.clear();
        guestDrawing.setSheet(sheetFrame(300 + random() * 900, 600));
      } else {
        const id = guestDrawing.beginStroke(...anywhere(), { lineWidth: 3 + random() * 30 });
        const length = Math.floor(random() * 25);
        for (let i = 0; i < length; i += 1) {
          t.mock.timers.tick(Math.floor(random() * 20));
          guestDrawing.addPoint(id, ...anywhere());
          if (random() < 0.2) await settle(2); // część ramek dochodzi w trakcie kreski
        }
        guestDrawing.endStroke(id);
      }
      await pass(t, Math.floor(random() * 60));
    }
    link.buffered = 0;
    await pass(t, pointBatchMs);
  }

  await drawRandomly(120);
  assert.deepEqual(picture(hostDrawing), picture(guestDrawing));
  assert.ok(sentOfType(net.pairs[0].guestSide, 'stroke-points') > 50, 'punkty idą jako zmiany, nie tylko migawki');

  // Zerwanie w połowie kreski: gość rysuje i cofa bez połączenia; nowa sesja zaczyna od migawki,
  // a dalsze punkty tej samej kreski idą już jako zmiany.
  const open = guestDrawing.beginStroke(100, 100);
  guestDrawing.addPoint(open, 120, 130);
  await pass(t, pointBatchMs);
  net.cutAll();
  await settle();
  assert.equal(guest.state, 'disconnected');
  assert.equal(host.state, 'waiting');
  guestDrawing.addPoint(open, 140, 160);
  const finished = guestDrawing.strokes.find((stroke) => stroke.id !== open);
  if (finished) guestDrawing.removeStroke(finished.id);
  const again = createGuestSession({ guestId: guest.guestId, drawing: guestDrawing, openPeer: net.openPeer });
  const againLog = record(again);
  const joining = again.join(host.roomCode);
  await settle();
  assert.equal(await joining, true);
  assert.deepEqual(picture(hostDrawing), picture(guestDrawing));
  guestDrawing.addPoint(open, 160, 190);
  guestDrawing.endStroke(open);
  await pass(t, pointBatchMs);
  assert.deepEqual(picture(hostDrawing), picture(guestDrawing));

  await drawRandomly(60);
  assert.deepEqual(picture(hostDrawing), picture(guestDrawing));
  const hostSides = net.pairs.map((pair) => pair.hostSide);
  assert.equal(hostSides.reduce((sum, link) => sum + sentOfType(link, 'snapshot-request'), 0), 0, 'host ani razu nie prosił o migawkę');
  assert.deepEqual(hostLog.messages, [], 'wiadomości rysunku nie trafiają do subskrybentów hosta');
  assert.deepEqual([...guestLog.messages, ...againLog.messages], []);
});

test('rozjazd u hosta: prośba o migawkę, gość odsyła migawkę i rysunki znów są równe', async (t) => {
  const warnings = t.mock.method(console, 'warn', () => {});
  const { hostDrawing, guestDrawing } = drawingPair();
  const { net, guestLog } = await connectedPair(t, { hostDrawing, guestDrawing });
  const id = guestDrawing.beginStroke(20, 20);
  guestDrawing.addPoint(id, 40, 40);
  await pass(t, pointBatchMs);
  assert.equal(hostDrawing.strokes.length, 1);

  // Host gubi kreskę — dalsze punkty nie mają gdzie trafić, więc host nie zgaduje, tylko prosi o migawkę.
  hostDrawing.removeStroke(hostDrawing.strokes[0].id);
  guestDrawing.addPoint(id, 60, 70);
  guestDrawing.endStroke(id);
  await pass(t, pointBatchMs);
  assert.deepEqual(picture(hostDrawing), picture(guestDrawing));
  assert.equal(sentOfType(net.pairs[0].hostSide, 'snapshot-request'), 1);
  assert.equal(sentOfType(net.pairs[0].guestSide, 'snapshot'), 2, 'po powitaniu i na prośbę');
  assert.deepEqual(guestLog.messages, [], 'prośbę obsługuje sesja gościa, nie aplikacja');
  assert.equal(warnings.mock.callCount(), 1);

  // Po migawce zmiany znowu płyną normalnie.
  const next = guestDrawing.beginStroke(200, 300);
  guestDrawing.addPoint(next, 210, 320);
  guestDrawing.endStroke(next);
  await pass(t, pointBatchMs);
  assert.deepEqual(picture(hostDrawing), picture(guestDrawing));
});

test('gumka u gościa: host ma ten sam rysunek po starciach i ich cofnięciach, także przy zatkanym łączu', async (t) => {
  const { hostDrawing, guestDrawing } = drawingPair();
  const { net, hostLog } = await connectedPair(t, { hostDrawing, guestDrawing });
  const link = net.pairs[0].guestSide;
  let seed = 11;
  const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const anywhere = () => [random() * guestDrawing.width, random() * guestDrawing.height];
  // Kreski jak rysowane ręką: krokami po kilkadziesiąt jednostek, a nie skokami przez całą kartkę.
  for (let s = 0; s < 40; s += 1) {
    let [x, y] = anywhere();
    const id = guestDrawing.beginStroke(x, y, { lineWidth: 3 + random() * 30 });
    for (let i = 0; i < 30; i += 1) {
      [x, y] = [x + random() * 80 - 40, y + random() * 80 - 40];
      guestDrawing.addPoint(id, x, y);
    }
    guestDrawing.endStroke(id);
  }
  await pass(t, pointBatchMs);
  assert.deepEqual(picture(hostDrawing), picture(guestDrawing));

  // Starcia gumką (kilka ruchów od dotknięcia do puszczenia) przeplatane „Cofnij” z historii gościa,
  // także kilka razy z rzędu — przywrócone kreski idą do hosta jako nowe kreski.
  const history = createHistory(guestDrawing);
  let erased = 0;
  let undone = 0;
  for (let round = 0; round < 200; round += 1) {
    if (random() < 0.1) link.buffered = link.buffered ? 0 : sendHighWaterBytes + 1;
    if (history.canUndo && random() < 0.3) {
      history.undo();
      undone += 1;
    } else {
      let [x, y] = anywhere();
      const count = guestDrawing.strokes.length;
      history.eraseAlong([x, y, x, y]);
      for (let move = 0; move < 4; move += 1) {
        const [fromX, fromY] = [x, y];
        [x, y] = [x + random() * 60 - 30, y + random() * 60 - 30];
        history.eraseAlong([fromX, fromY, x, y]);
        if (random() < 0.3) await settle(2); // część ramek dochodzi w trakcie starcia
      }
      history.endErase();
      if (guestDrawing.strokes.length !== count) erased += 1;
    }
    await pass(t, Math.floor(random() * 60));
  }
  link.buffered = 0;
  await pass(t, pointBatchMs);

  assert.ok(erased > 30 && undone > 30, `starcia zmieniające liczbę kresek: ${erased}, cofnięcia: ${undone}`);
  assert.deepEqual(picture(hostDrawing), picture(guestDrawing));
  assert.ok(sentOfType(link, 'stroke-remove') > 10, 'starcia idą jako zmiany, nie tylko migawki');
  assert.equal(sentOfType(net.pairs[0].hostSide, 'snapshot-request'), 0, 'host ani razu nie prosił o migawkę');
  assert.deepEqual(hostLog.messages, []);
});

test('po wyjściu gościa zmiany rysunku nie idą już do sieci', async (t) => {
  const { hostDrawing, guestDrawing } = drawingPair();
  const { net, host, guest } = await connectedPair(t, { hostDrawing, guestDrawing });
  const link = net.pairs[0].guestSide;
  guest.close();
  const sent = link.sent.length;
  const id = guestDrawing.beginStroke(5, 5);
  guestDrawing.addPoint(id, 9, 9);
  guestDrawing.endStroke(id);
  await pass(t, pointBatchMs);
  assert.equal(link.sent.length, sent, 'połączenie żyje jeszcze chwilę po pożegnaniu, ale nic już nim nie idzie');
  assert.equal(host.state, 'waiting');
  assert.equal(hostDrawing.strokes.length, 0);
});

// Czas płynie krokami, a po każdym dochodzą ramki — puls i odpowiedzi krążą jak w prawdziwej sieci.
async function passGradually(t, ms, step = 500) {
  for (let done = 0; done < ms; done += step) await pass(t, Math.min(step, ms - done));
}

const seqsOfType = (link, type) =>
  link.sent.filter((frame) => frame.includes(`"type":"${type}"`)).map((frame) => JSON.parse(frame).seq);

test('puls: ciche połączenie trwa — ping co 2 s w obie strony, na każdy pong z tym samym numerem', async (t) => {
  const { net, host, hostLog, guest, guestLog } = await connectedPair(t);
  const { guestSide, hostSide } = net.pairs[0];
  await passGradually(t, 60_000);
  assert.equal(guest.state, 'connected');
  assert.equal(host.state, 'connected');
  assert.equal(seqsOfType(guestSide, 'ping').length, 60_000 / heartbeatIntervalMs);
  assert.equal(seqsOfType(hostSide, 'ping').length, 60_000 / heartbeatIntervalMs);
  assert.deepEqual(seqsOfType(hostSide, 'pong'), seqsOfType(guestSide, 'ping'), 'host odpowiada na każdy ping gościa');
  assert.deepEqual(seqsOfType(guestSide, 'pong'), seqsOfType(hostSide, 'ping'), 'gość odpowiada na każdy ping hosta');
  assert.deepEqual(hostLog.messages, [], 'puls nie trafia do aplikacji');
  assert.deepEqual(guestLog.messages, []);
});

test('cisza od hosta (ramki giną, połączenie formalnie otwarte): gość rozłączony po 10–12 s, nie wcześniej', async (t) => {
  const { net, host, guest } = await connectedPair(t);
  net.pairs[0].hostSide.lost = true;
  await passGradually(t, heartbeatTimeoutMs - 500);
  assert.equal(guest.state, 'connected', 'krótka cisza to jeszcze nie zerwanie');
  await passGradually(t, heartbeatIntervalMs + 1_000);
  assert.equal(guest.state, 'disconnected');
  assert.equal(guest.error, null);
  assert.ok(net.handles.find((handle) => handle.roomCode === undefined).destroyed, 'peer gościa zwolniony');
  assert.equal(host.state, 'waiting', 'host widzi zamknięcie połączenia i czeka na powrót gościa');
});

test('cisza od gościa: host po 10–12 s zamyka połączenie i czeka; ten sam gość wraca nowym połączeniem', async (t) => {
  const { net, host, guest } = await connectedPair(t);
  net.pairs[0].guestSide.lost = true;
  await passGradually(t, heartbeatTimeoutMs - 500);
  assert.equal(host.state, 'connected');
  await passGradually(t, heartbeatIntervalMs + 1_000);
  assert.equal(host.state, 'waiting');
  assert.equal(host.guestId, null);
  assert.equal(net.pairs[0].hostSide.open, false, 'host zamknął martwe połączenie');
  assert.equal(guest.state, 'disconnected', 'gość dowiaduje się o zamknięciu');

  const again = createGuestSession({ guestId: guest.guestId, openPeer: net.openPeer });
  const joining = again.join(host.roomCode);
  await settle();
  assert.equal(await joining, true);
  assert.equal(host.state, 'connected');
  assert.equal(host.guestId, guest.guestId);
});

test('cisza gościa (guestQuietMs, E17-02): bezczynny nie milczy dłużej niż puls, zgubiony coraz dłużej, a bez gościa zero', async (t) => {
  const { net, host } = await connectedPair(t);
  let longest = 0;
  for (let i = 0; i < 150; i += 1) {
    await passGradually(t, 200);
    longest = Math.max(longest, host.guestQuietMs());
  }
  assert.ok(longest > 0 && longest <= heartbeatIntervalMs, `najdłuższa cisza ${longest} ms`);
  net.pairs[0].guestSide.lost = true;
  const before = host.guestQuietMs();
  await passGradually(t, 5_000);
  assert.equal(host.guestQuietMs(), before + 5_000);
  await passGradually(t, heartbeatTimeoutMs);
  assert.equal(host.state, 'waiting');
  assert.equal(host.guestQuietMs(), 0);
});

test('guestDelayMs i guestTripMs (E17-04): jak dawno wyszło to, co gość już potwierdził, i ile trwa droga; bez gościa nie wiadomo', async (t) => {
  const { net, host } = await connectedPair(t);
  await passGradually(t, 2 * heartbeatIntervalMs);
  const known = host.guestDelayMs();
  assert.ok(known <= heartbeatIntervalMs + 200, `po pulsie ${known} ms`);
  host.sendLatest({ type: 'control', granted: true }, { maxLagMs: 400 });
  await settle();
  assert.equal(host.guestDelayMs(), 0, 'pomiar idzie za każdą taką wiadomością');
  await pass(t, 70);
  assert.equal(host.guestDelayMs(), 70);
  assert.equal(host.guestTripMs(), 0, 'w atrapie droga trwa zero');
  net.pairs[0].guestSide.lost = true;
  await passGradually(t, heartbeatTimeoutMs + heartbeatIntervalMs);
  assert.equal(host.state, 'waiting');
  assert.equal(host.guestDelayMs(), Infinity);
  assert.equal(host.guestTripMs(), null);
});

test('karta gościa w tle (jego zegary stoją, ale odbiera): odpowiedzi pong wystarczą, żeby host nie zerwał', async (t) => {
  const { net, host, guest } = await connectedPair(t);
  // Pingi gościa nie wychodzą (zegar karty w tle), ale odpowiedzi na pingi hosta — tak.
  net.pairs[0].guestSide.lost = (frame) => frame.includes('"type":"ping"');
  await passGradually(t, 3 * heartbeatTimeoutMs);
  assert.equal(host.state, 'connected');
  assert.equal(guest.state, 'connected');
});

// Połączenie gościa (createGuestConnection) po powitaniu z hostem — z zegarem i datą pod kontrolą testu.
async function connectedGuest(t, { net = createFakeNetwork(), hostDrawing, guestDrawing } = {}) {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const host = createHostSession({ drawing: hostDrawing, openPeer: net.openPeer });
  await host.open();
  const connection = createGuestConnection({ drawing: guestDrawing, openPeer: net.openPeer });
  const log = record(connection);
  connection.join(host.roomCode);
  await settle();
  assert.equal(connection.state, 'connected');
  return { net, host, connection, log };
}

// Każda próba gościa rejestruje nowego peera na serwerze — tak liczy się próby.
const guestAttempts = (net) => net.handles.filter((handle) => handle.roomCode === undefined).length;

// Pokój znika z serwera (host odświeża stronę), a połączenie zostaje zerwane.
function loseRoom(net, host) {
  const room = net.rooms.get(host.roomCode);
  net.rooms.delete(host.roomCode);
  net.cutAll();
  return () => net.rooms.set(host.roomCode, room);
}

// Ile prób zmieści się w oknie po zerwaniu przy odstępach z konfiguracji (gdy każda kończy się od razu).
function attemptsInWindow() {
  let at = 0;
  for (let count = 0; ; count += 1) {
    at += reconnectDelaysMs[Math.min(count, reconnectDelaysMs.length - 1)];
    if (at > reconnectWindowMs) return count;
  }
}

function drawStroke(drawing, x, y) {
  const id = drawing.beginStroke(x, y);
  drawing.addPoint(id, x + 40, y + 60);
  drawing.endStroke(id);
}

test('zerwanie: gość sam łączy się ponownie po 1 s, a host dostaje też kreskę narysowaną w przerwie', async (t) => {
  const { hostDrawing, guestDrawing } = drawingPair();
  const { net, host, connection, log } = await connectedGuest(t, { hostDrawing, guestDrawing });
  drawStroke(guestDrawing, 50, 50);
  await pass(t, pointBatchMs);
  net.cutAll();
  await settle();
  assert.equal(connection.state, 'reconnecting');
  assert.equal(host.state, 'waiting');
  drawStroke(guestDrawing, 200, 300);
  await passGradually(t, reconnectDelaysMs[0] - 100);
  assert.equal(connection.state, 'reconnecting', 'pierwsza próba dopiero po odstępie');
  await passGradually(t, 200);
  assert.equal(connection.state, 'connected');
  assert.equal(host.state, 'connected');
  assert.equal(hostDrawing.strokes.length, 2);
  assert.deepEqual(picture(hostDrawing), picture(guestDrawing));
  assert.deepEqual(log.states, ['connecting', 'connected', 'reconnecting', 'connected']);
});

test('stery przez połączenie gościa (E6-07): wysyłka bieżącą sesją; w przerwie polecenie przepada, po powrocie idzie nową', async (t) => {
  const { net, host, connection, log } = await connectedGuest(t);
  const hostLog = record(host);
  const id = connection.guestId;
  assert.equal(host.send({ type: 'control', granted: true }), true);
  assert.equal(connection.send({ type: 'behavior-request', name: 'party' }), true);
  assert.equal(connection.sendLatest({ type: 'point', x: 10, y: 20 }), true);
  await settle();
  assert.deepEqual(log.messages, [{ type: 'control', guestId: id, granted: true }], 'control dochodzi do aplikacji gościa');
  net.cutAll();
  await settle();
  assert.equal(connection.state, 'reconnecting');
  assert.equal(connection.send({ type: 'poke', x: 1, y: 2, mode: 'spring', reach: 30, seenAt: 100 }), false, 'w przerwie');
  assert.equal(connection.sendLatest({ type: 'point' }), false, 'w przerwie');
  await passGradually(t, reconnectDelaysMs[0] + 100);
  assert.equal(connection.state, 'connected');
  net.pairs.at(-1).guestSide.buffered = sendHighWaterBytes + 1;
  assert.equal(connection.sendLatest({ type: 'point', x: 30, y: 40 }), false, 'zatkane łącze nowej sesji');
  assert.equal(connection.send({ type: 'point' }), true);
  await settle();
  assert.deepEqual(hostLog.messages, [
    { type: 'behavior-request', guestId: id, name: 'party' },
    { type: 'point', guestId: id, x: 10, y: 20 },
    { type: 'point', guestId: id },
  ]);
  connection.close();
  assert.equal(connection.send({ type: 'point' }), false, 'po zamknięciu');
  assert.equal(connection.sendLatest({ type: 'point' }), false, 'po zamknięciu');
  await settle(); // pożegnanie dochodzi w tym teście (jak wyżej)
});

test('pokój chwilowo nieobecny (host odświeża): próby po 1, 2, 4 i 8 s; gdy pokój wraca — połączenie wraca', async (t) => {
  const { net, host, connection } = await connectedGuest(t);
  const restoreRoom = loseRoom(net, host);
  await settle();
  const before = guestAttempts(net);
  const triedBySecond = [];
  for (let second = 1; second <= 15; second += 1) {
    await passGradually(t, 1_000);
    triedBySecond.push(guestAttempts(net) - before);
  }
  // Próby w 1., 3., 7. i 15. sekundzie po zerwaniu.
  assert.deepEqual(triedBySecond, [1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 3, 3, 3, 3, 4]);
  assert.equal(connection.state, 'reconnecting');
  restoreRoom();
  await passGradually(t, reconnectDelaysMs.at(-1));
  assert.equal(connection.state, 'connected');
  assert.equal(host.state, 'connected');
});

test('pokoju nie ma przez całe okno prób (host zamknął kartę): disconnected z room-gone i cisza; „Połącz ponownie” łączy od razu', async (t) => {
  const { net, host, connection, log } = await connectedGuest(t);
  const restoreRoom = loseRoom(net, host);
  await settle();
  const before = guestAttempts(net);
  await passGradually(t, reconnectWindowMs + 5_000);
  assert.equal(connection.state, 'disconnected');
  assert.equal(connection.error, 'room-gone');
  const tried = guestAttempts(net) - before;
  assert.equal(tried, attemptsInWindow());
  await passGradually(t, 60_000);
  assert.equal(guestAttempts(net) - before, tried, 'po końcu serii nie ma nowych prób');
  assert.deepEqual(log.states, ['connecting', 'connected', 'reconnecting', 'disconnected:room-gone']);
  restoreRoom();
  connection.retry();
  await settle();
  assert.equal(connection.state, 'connected');
});

test('seria bez serwera (pokój mógł zostać): koniec bez room-gone — zwykłe „Połączenie zerwane”', async (t) => {
  const { net, connection } = await connectedGuest(t);
  net.signalingDown = true;
  net.cutAll();
  await passGradually(t, reconnectWindowMs + 5_000);
  assert.equal(connection.state, 'disconnected');
  assert.equal(connection.error, null);
});

test('powrót sieci lub na kartę (nudge) łączy od razu — w trakcie serii i po jej końcu', async (t) => {
  const { net, host, connection } = await connectedGuest(t);
  let restoreRoom = loseRoom(net, host);
  await passGradually(t, 1_500); // pierwsza próba nieudana, następna dopiero w 3. sekundzie
  restoreRoom();
  connection.nudge();
  await settle();
  assert.equal(connection.state, 'connected', 'bez czekania na kolejny odstęp');

  restoreRoom = loseRoom(net, host);
  await passGradually(t, reconnectWindowMs + 5_000);
  assert.equal(connection.state, 'disconnected');
  restoreRoom();
  connection.nudge();
  await settle();
  assert.equal(connection.state, 'connected');
});

test('bez ponawiania: błąd pierwszego dołączenia i zamknięcie pokoju przez hosta', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const net = createFakeNetwork();
  const typo = createGuestConnection({ openPeer: net.openPeer });
  typo.join('K7QM');
  await settle();
  assert.equal(typo.state, 'error');
  assert.equal(typo.error, 'room-not-found');
  typo.nudge();
  await passGradually(t, 20_000);
  assert.equal(guestAttempts(net), 1, 'pomyłki w kodzie nikt nie powtarza');

  const host = createHostSession({ openPeer: net.openPeer });
  await host.open();
  const connection = createGuestConnection({ openPeer: net.openPeer });
  connection.join(host.roomCode);
  await settle();
  assert.equal(connection.state, 'connected');
  host.close();
  await settle();
  assert.equal(connection.state, 'disconnected', 'połączenie działało — to rozłączenie, nie nieudane łączenie');
  assert.equal(connection.error, 'room-closed');
  const tried = guestAttempts(net);
  connection.nudge();
  await passGradually(t, 20_000);
  assert.equal(guestAttempts(net), tried);
});

test('pokój zajęty w trakcie przerwy: seria kończy się odmową room-busy', async (t) => {
  const { net, host, connection } = await connectedGuest(t);
  net.cutAll();
  await settle();
  const other = createGuestSession({ openPeer: net.openPeer });
  const joining = other.join(host.roomCode);
  await settle();
  assert.equal(await joining, true);
  await passGradually(t, reconnectDelaysMs[0] + 500);
  assert.equal(connection.state, 'error');
  assert.equal(connection.error, 'room-busy');
  assert.equal(host.guestId, other.guestId, 'host zostaje z nowym gościem');
  const tried = guestAttempts(net);
  await passGradually(t, 20_000);
  assert.equal(guestAttempts(net), tried);
});

test('close() w trakcie serii odwołuje zaplanowaną próbę', async (t) => {
  const { net, connection, log } = await connectedGuest(t);
  net.cutAll();
  await settle();
  const tried = guestAttempts(net);
  connection.close();
  await passGradually(t, 20_000);
  assert.equal(guestAttempts(net), tried);
  assert.equal(log.states.at(-1), 'closed');
});

// --- Odświeżenie hosta i utrata serwera (E3-07) ---

const opensOf = (net, code) => net.hostOpens.filter((opened) => opened === code).length;

test('host z dawnym kodem: wolny kod odzyskuje od razu; kod w złym formacie — nowy pokój', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const net = createFakeNetwork();
  const host = createHostSession({ roomCode: 'K7QM', openPeer: net.openPeer });
  const { states } = record(host);
  assert.equal(await host.open(), 'K7QM');
  assert.deepEqual(states, ['opening', 'waiting']);

  const odd = createHostSession({ roomCode: 'ZŁY!', openPeer: net.openPeer });
  const code = await odd.open();
  assert.ok(isValidRoomCode(code), code);
  assert.notEqual(code, 'K7QM');
  assert.equal(opensOf(net, 'ZŁY!'), 0);
});

test('odświeżenie hosta: nowa strona odzyskuje kod, a gość wraca sam i przywraca u niej rysunek', async (t) => {
  const { hostDrawing, guestDrawing } = drawingPair();
  const { net, host, connection } = await connectedGuest(t, { hostDrawing, guestDrawing });
  drawStroke(guestDrawing, 50, 50);
  await pass(t, pointBatchMs);
  const code = host.roomCode;
  // Strona hosta znika bez pożegnania: przeglądarka sama zamyka jej peera i kanał.
  net.rooms.get(code).destroy();
  await settle();
  assert.equal(connection.state, 'reconnecting');

  const reloadedDrawing = createDrawing();
  const reloaded = createHostSession({ drawing: reloadedDrawing, roomCode: code, openPeer: net.openPeer });
  assert.equal(await reloaded.open(), code);
  await passGradually(t, reconnectDelaysMs[0] + 500);
  assert.equal(connection.state, 'connected');
  assert.equal(reloaded.state, 'connected');
  assert.deepEqual(picture(reloadedDrawing), picture(guestDrawing));
});

test('dawny kod jeszcze zajęty (serwer trzyma poprzednią stronę): próby po 1, 2, 4 s, potem ten sam pokój', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const net = createFakeNetwork();
  const stale = await net.openPeer({ roomCode: 'K7QM' });
  const host = createHostSession({ roomCode: 'K7QM', openPeer: net.openPeer });
  const { states } = record(host);
  const opening = host.open();
  await settle();
  assert.equal(host.state, 'reconnecting');
  assert.equal(host.roomCode, null, 'kodu nie widać, póki pokój nie jest zarejestrowany');
  await passGradually(t, 4_000);
  assert.equal(opensOf(net, 'K7QM'), 1 + 3, 'rejestracja poprzedniej strony i próby w 0., 1. i 3. sekundzie');
  stale.destroy();
  await passGradually(t, 3_000);
  assert.equal(await opening, 'K7QM');
  assert.deepEqual(states, ['opening', 'reconnecting', 'waiting']);
});

test('dawny kod zajęty przez całe okno prób (np. zduplikowana karta): pokój dostaje nowy kod', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const net = createFakeNetwork();
  await net.openPeer({ roomCode: 'K7QM' });
  const host = createHostSession({ roomCode: 'K7QM', openPeer: net.openPeer });
  const opening = host.open();
  await settle();
  await passGradually(t, reconnectWindowMs - 1_000);
  assert.equal(host.state, 'reconnecting');
  await passGradually(t, 2_000);
  assert.equal(host.state, 'waiting', 'po oknie prób — nowy kod, bez dalszego czekania');
  const code = await opening;
  assert.ok(isValidRoomCode(code), code);
  assert.notEqual(code, 'K7QM');
  assert.equal(opensOf(net, 'K7QM'), 1 + 1 + attemptsInWindow(), 'pierwsza próba i te, które mieszczą się w oknie');
});

test('zamknięcie w trakcie odzyskiwania kodu: open kończy się null i nie ma dalszych prób', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const net = createFakeNetwork();
  await net.openPeer({ roomCode: 'K7QM' });
  const host = createHostSession({ roomCode: 'K7QM', openPeer: net.openPeer });
  const opening = host.open();
  await settle();
  host.close();
  assert.equal(await opening, null);
  await passGradually(t, 20_000);
  assert.equal(opensOf(net, 'K7QM'), 2);
  assert.equal(host.state, 'closed');
});

test('utrata serwera bez gościa: „łączę ponownie”, rejestracje po 1, 2, 4, 8 i co 15 s bez limitu; nudge — od razu', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const net = createFakeNetwork();
  const host = createHostSession({ openPeer: net.openPeer });
  const { states } = record(host);
  const code = await host.open();
  const [handle] = net.handles;
  net.signalingDown = true;
  net.loseSignaling(handle);
  await settle();
  assert.equal(host.state, 'reconnecting');
  assert.equal(host.roomCode, code);
  const triedBySecond = [];
  for (let second = 1; second <= 90; second += 1) {
    await passGradually(t, 1_000);
    if ([1, 2, 3, 7, 15, 30, 45, 60, 75, 90].includes(second)) triedBySecond.push(handle.reconnects);
  }
  assert.deepEqual(triedBySecond, [1, 1, 2, 3, 4, 5, 6, 7, 8, 9]);

  net.signalingDown = false;
  host.nudge();
  await settle();
  assert.equal(handle.reconnects, 10);
  assert.equal(host.state, 'waiting');
  assert.deepEqual(states, ['opening', 'waiting', 'reconnecting', 'waiting']);
  // Pokój znów jest na serwerze: nowy gość dołącza.
  const guest = createGuestSession({ openPeer: net.openPeer });
  const joining = guest.join(code);
  await settle();
  assert.equal(await joining, true);
  assert.equal(host.state, 'connected');
});

test('utrata serwera przy gościu: rysowanie trwa; gdy zerwie się też kanał, gość wraca po powrocie serwera', async (t) => {
  const { hostDrawing, guestDrawing } = drawingPair();
  const { net, host, connection } = await connectedGuest(t, { hostDrawing, guestDrawing });
  const hostHandle = net.handles.find((handle) => handle.roomCode !== undefined);
  net.signalingDown = true;
  net.loseSignaling(hostHandle);
  await settle();
  assert.equal(host.state, 'connected', 'przyjęty gość rysuje dalej');
  drawStroke(guestDrawing, 50, 50);
  await pass(t, pointBatchMs);
  assert.deepEqual(picture(hostDrawing), picture(guestDrawing));

  net.cutAll();
  await settle();
  assert.equal(host.state, 'reconnecting');
  assert.equal(connection.state, 'reconnecting');
  drawStroke(guestDrawing, 200, 300);
  await passGradually(t, 4_000);
  assert.equal(connection.state, 'reconnecting', 'pokoju nie ma na serwerze');
  net.signalingDown = false;
  await passGradually(t, 12_000);
  assert.equal(host.state, 'connected');
  assert.equal(connection.state, 'connected');
  assert.equal(hostDrawing.strokes.length, 2);
  assert.deepEqual(picture(hostDrawing), picture(guestDrawing));
});

test('zamknięcie pokoju bez serwera odwołuje ponowną rejestrację', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const net = createFakeNetwork();
  const host = createHostSession({ openPeer: net.openPeer });
  await host.open();
  const [handle] = net.handles;
  net.loseSignaling(handle);
  await settle();
  host.close();
  await passGradually(t, 20_000);
  assert.equal(handle.reconnects, 0);
  assert.ok(handle.destroyed);
});

test('miernik z trybu diagnostycznego (E19-01): zna typ i bajty każdej wiadomości w obie strony, także migawki w częściach', async (t) => {
  const { hostDrawing, guestDrawing } = drawingPair();
  const long = guestDrawing.beginStroke(10, 10);
  for (let i = 1; i < 3000; i += 1) guestDrawing.addPoint(long, (i * 7) % 900, (i * 13) % 1400);
  guestDrawing.endStroke(long);
  performanceMeter.start({ requestAnimationFrame() {}, document: { addEventListener() {} } });
  const { net, host } = await connectedPair(t, { hostDrawing, guestDrawing });
  drawStroke(guestDrawing, 200, 300);
  await pass(t, heartbeatIntervalMs);
  host.send({ type: 'creature', alive: false });
  await settle();

  const { guestSide, hostSide } = net.pairs[0];
  const frames = [...guestSide.sent, ...hostSide.sent];
  assert.ok(sentOfType(guestSide, 'part') > 1, 'migawka nie zmieściła się w jednej ramce');
  const { out, in: received } = performanceMeter.report();
  assert.equal(out.bytes, frames.reduce((sum, frame) => sum + frame.length, 0));
  // Test ma obie strony w jednym mierniku, a po drodze nic nie ginie: przychodzi dokładnie to, co wyszło.
  const byType = ({ types }) => types.toSorted((a, b) => a.type.localeCompare(b.type));
  assert.deepEqual(byType(received), byType(out));
  const counts = Object.fromEntries(out.types.map(({ type, messages }) => [type, messages]));
  assert.equal(counts.snapshot, 1);
  assert.equal(counts.part, undefined, 'część to ramka, a nie wiadomość');
  assert.equal(counts.creature, 1);
  assert.deepEqual([counts.ping, counts.pong], [2, 2]);
  const parts = guestSide.sent.filter((frame) => frame.includes('"type":"part"'));
  assert.equal(out.types.find(({ type }) => type === 'snapshot').bytes, parts.reduce((sum, frame) => sum + frame.length, 0));

  // Wiadomość do zamkniętego połączenia nie wyszła, więc się nie liczy.
  const before = performanceMeter.report().out.messages;
  net.cutAll();
  assert.equal(host.send({ type: 'creature', alive: false }), false);
  assert.equal(performanceMeter.report().out.messages, before);
});
