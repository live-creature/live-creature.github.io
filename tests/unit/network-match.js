// Cały mecz host–gość na udawanym łączu (network-model.js), bez przeglądarki: walka u hosta, jej wysyłanie (match-link.js),
// protokół K-2 z prawdziwymi rozmiarami ramek i lustro u gościa. Do pomiarów opóźnienia i uczciwości walki (E17-04).
// Klatki obu stron idą 60 razy na sekundę, a zegar gościa ma inny początek i jego klatka wypada między klatkami hosta.
// Plik nie jest testem (nazwa bez `.test`).

import { APP_CONFIG } from '../../src/config/app-config.js';
import { createFightMirror } from '../../src/fight/fight-mirror.js';
import { createFightPoseCapture, packFightEvent } from '../../src/fight/fight-pose.js';
import { createFightWorld } from '../../src/fight/fight-world.js';
import { createIntentDelay } from '../../src/fight/intent-delay.js';
import { packFighter, unpackFighter } from '../../src/fight/fighter-wire.js';
import { createMatch } from '../../src/fight/match.js';
import { createLagMeter } from '../../src/network/lag-meter.js';
import { createGuestMatchLink, createHostMatchLink } from '../../src/network/match-link.js';
import { createMessageDecoder, encodeMessage } from '../../src/network/protocol.js';
import { createLinkModel } from './network-model.js';

const FRAME_MS = 1000 / 60;
const GUEST_FRAME_MS = 9; // o tyle klatka gościa jest późniejsza od klatki hosta
const GUEST_CLOCK_MS = 5000; // o tyle zegar strony gościa wyprzedza zegar strony hosta
const PAST_FRAMES = 60 * 20; // starszego obrazu nie daje nawet łącze zatkane bez żadnego progu
const GUEST_ID = 'k3x9q2m7a1b4';
const { sendHighWaterBytes } = APP_CONFIG.network;

/**
 * Mecz z lustra dla bota (bot.js): to, co gracz odczytuje z obrazu — prędkość z ruchu środka ciała i kolejne ataki z ruchów.
 * @param {ReturnType<typeof createFightMirror>['match']} mirror
 * @returns {{ world: Parameters<typeof import('../../src/fight/bot.js').createBot>[0], look: () => void }} world — świat dla
 *   createBot; look — nowy obraz, przed każdym krokiem bota
 */
export function createBotView(mirror) {
  const attacks = [0, 0];
  let [round, time] = [mirror.state().round, mirror.time()];
  mirror.onMove(({ player, move }) => {
    if (move === 'tap' || move === 'dash') attacks[player] += 1;
  });
  const seen = mirror.fighters.map(({ body }) => ({ x: body.centerX(), y: body.centerY(), velocities: [0, 0] }));
  const fighters = mirror.fighters.map((entry, index) => ({
    ...entry,
    // Sama prędkość środka: bot i tak pyta tylko o nią, a z obrazu więcej nie widać.
    body: { ...entry.body, masses: [1], velocities: seen[index].velocities },
    controls: { ...entry.controls, attack: () => attacks[index] },
  }));
  return {
    // Lustro nie mówi, czy zamiar zadziałał; gracz zakłada, że tak.
    world: { arena: mirror.arena, fighters, time: mirror.time, act: (index, intent) => mirror.act(index, intent) || true },
    look() {
      const [next, elapsed] = [mirror.state().round, mirror.time() - time];
      if (next !== round) attacks.fill(0);
      round = next;
      if (elapsed <= 0) return;
      time += elapsed;
      mirror.fighters.forEach(({ body }, index) => {
        const [x, y] = [body.centerX(), body.centerY()];
        const last = seen[index];
        last.velocities[0] = (x - last.x) / elapsed;
        last.velocities[1] = (y - last.y) / elapsed;
        [last.x, last.y] = [x, y];
      });
    },
  };
}

/**
 * @param {readonly [object, object]} fighters zawodnicy hosta i gościa (K-5)
 * @param {{ link: import('./network-model.js').Link, random: () => number, claim?: (seenAt: number) => number }} options
 *   link — to samo łącze w obie strony; claim — jaką chwilę podaje gość zamiast tej, którą widział: gość, który oszukuje
 * @returns {{
 *   match: ReturnType<typeof createMatch>,
 *   mirror: ReturnType<typeof createFightMirror>['match'],
 *   now: () => number,
 *   imageAge: () => number | null,
 *   frame: (steps?: { host?: () => void, guest?: () => void }) => boolean,
 *   sentPoses: () => number,
 * }} match — mecz u hosta, z zamiarami opóźnionymi jak u niego; mirror — to, co widzi gość; jego zamiary idą przez mirror.act(1, …); now — zegar hosta w ms;
 *   imageAge — o ile ms obraz gościa jest za walką hosta; null, gdy świat akurat stoi, bo wtedy nie widać, z której klatki
 *   jest obraz; frame — jedna klatka obu stron: host — przed krokiem walki, guest — po pokazaniu obrazu; zwraca, czy obraz gościa się
 *   zmienił; sentPoses — ile póz wyszło
 */
export function createNetworkMatch(fighters, { link, random, claim = (seenAt) => seenAt }) {
  const match = createMatch(createFightWorld(fighters));
  const capture = createFightPoseCapture(match);
  const delay = createIntentDelay(match);
  const [down, up] = [createLinkModel(link, random), createLinkModel(link, random)];
  const [fromHost, fromGuest] = [createMessageDecoder({ sender: 'host' }), createMessageDecoder({ sender: 'guest' })];
  const lag = createLagMeter();
  let clock = 0;
  let guestClock = 0;
  let frameAt = null;
  let beat = null; // takt wysyłania póz: { ms, callback, next }
  let mirror = null;
  let sentPoses = 0;
  const past = []; // ostatnie klatki hosta: { at, world }, od najstarszej

  function sendOver(channel, message, at) {
    for (const frame of encodeMessage({ ...message, guestId: GUEST_ID })) channel.send(at, frame.length, frame);
    return true;
  }
  // Sesje hosta i gościa z network.js w skrócie: bez powitania i pulsu, z tą samą regułą sendLatest.
  const hostNetwork = {
    state: 'connected',
    guestQuietMs: () => 0,
    guestDelayMs: () => lag.answeredMs(clock),
    guestTripMs: lag.tripMs,
    send: (message) => sendOver(down, message, clock),
    sendLatest(message, { maxLagMs }) {
      if (down.bufferedAmount() > sendHighWaterBytes || lag.lagMs(clock) > maxLagMs) return false;
      sentPoses += 1;
      return sendOver(down, message, clock) && sendOver(down, { type: 'ping', seq: lag.start(clock) }, clock);
    },
  };

  const host = createHostMatchLink({
    number: 1,
    arena: {
      name: match.arena.name,
      fighters: fighters.map(packFighter),
      state: match.state,
      setReady: match.setReady,
      act: match.act,
      onChange: match.onChange,
      subscribe(listener) {
        const stops = [
          match.subscribe((event) => listener(packFightEvent(event))),
          match.onMove((move) => listener({ type: 'move', ...move })),
        ];
        return () => stops.forEach((stop) => stop());
      },
      pose: () => (frameAt === null ? null : capture(frameAt)),
      setPaused: match.setPaused,
      setTrip: delay.setTrip,
      destroy() {},
    },
    network: () => hostNetwork,
    clock: {
      now: () => clock, // symulacja biegnie szybciej niż czas strony, a bramka zamiarów liczy działania na sekundę
      every(ms, callback) {
        beat = { ms, callback, next: ms };
        return () => (beat = null);
      },
    },
  });
  const guest = createGuestMatchLink({
    number: 1,
    openArena(packed, { act }) {
      const view = createFightMirror(packed.map((fighter) => unpackFighter(fighter)), { send: (intent, seenAt) => act(intent, claim(seenAt)), clock: () => guestClock });
      mirror = view.match;
      return { show: view.state, pose: view.pose, event: view.event, destroy() {} };
    },
    network: () => ({ state: 'connected', send: (message) => sendOver(up, message, clock + GUEST_FRAME_MS) }),
    onExit() {
      throw new Error('Gość nie otworzył areny.');
    },
  });

  function read(decoder, frame) {
    const result = decoder.decode(frame);
    if (result.status === 'error') throw new Error(`Dekoder odrzucił ramkę: ${result.error} ${result.detail ?? ''}`);
    return result.status === 'message' ? result.message : null;
  }

  // Mecz zaczyna się od gotowości obu, a gość ma już wtedy otwartą arenę.
  host.sendAll();
  guest.open();
  for (let wait = 0; mirror === null; wait += 1) {
    if (wait > 600) throw new Error('Gość nie dostał zawodników.');
    clock += FRAME_MS;
    for (const { payload } of down.receive(clock)) guest.hear(read(fromHost, payload));
  }
  beat.next = clock + beat.ms;

  return {
    // Zamiar hosta czeka tak jak na jego ekranie (host-match.js); bot ma grać tak, jakby zadziałał.
    match: { ...match, act: (index, intent) => delay.act(index, intent) || true },
    mirror,
    now: () => clock,
    imageAge() {
      const world = mirror.time();
      const next = past.findIndex((one) => one.world > world);
      if (next < 1 || past[next - 1].world === world) return null;
      const [from, to] = [past[next - 1], past[next]];
      return clock + GUEST_FRAME_MS - (from.at + ((world - from.world) / (to.world - from.world)) * (to.at - from.at));
    },
    frame({ host: hostStep = () => {}, guest: guestStep = () => {} } = {}) {
      const start = clock + FRAME_MS;
      // Takt póz i wiadomości gościa działają między klatkami hosta, każde w swojej chwili.
      const arrived = up.receive(start);
      while (arrived.length > 0 || beat.next <= start) {
        if (arrived.length > 0 && arrived[0].at <= beat.next) {
          const { at, payload } = arrived.shift();
          clock = Math.max(clock, at);
          const message = read(fromGuest, payload);
          if (message?.type === 'pong') lag.answer(message.seq, clock);
          else if (message !== null) host.hear(message);
        } else {
          clock = Math.max(clock, beat.next);
          beat.next += beat.ms;
          beat.callback();
        }
      }
      clock = start;
      hostStep();
      delay.update(FRAME_MS);
      match.update(FRAME_MS);
      frameAt = clock;
      past.push({ at: clock, world: match.time() });
      if (past.length > PAST_FRAMES) past.shift();

      const guestAt = clock + GUEST_FRAME_MS;
      for (const { at, payload } of down.receive(guestAt)) {
        guestClock = at + GUEST_CLOCK_MS;
        const message = read(fromHost, payload);
        if (message?.type === 'ping') sendOver(up, { type: 'pong', seq: message.seq }, Math.max(at, clock));
        else if (message !== null) guest.hear(message);
      }
      guestClock = guestAt + GUEST_CLOCK_MS;
      const changed = mirror.update(FRAME_MS) > 0;
      guestStep();
      return changed;
    },
    sentPoses: () => sentPoses,
  };
}
