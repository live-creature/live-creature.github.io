// Udawany kanał danych WebRTC w jedną stronę: uporządkowany i bez strat, jak prawdziwy (R-12) — zgubiony pakiet wstrzymuje
// wszystkie następne wiadomości, aż dojdzie powtórzony. Do pomiarów opóźnienia walki (tools/fight-stage-tests.mjs, E17-04);
// prawdziwej sieci nie zastępuje. Plik nie jest testem (nazwa bez `.test`).
//
// Zasady z domyślnych ustawień dcSCTP w WebRTC (dcsctp_options.h, outstanding_data.cc, odczyt 2026-12-23):
//   - pakiet do 1191 B; naraz w drodze najwyżej okno, na początku 10 pakietów;
//   - powtórka po trzech potwierdzeniach późniejszych pakietów, okno maleje wtedy o połowę, najwyżej do 4 pakietów;
//   - bez potwierdzeń — po czasie: zmierzona droga w obie strony z zapasem na wahania, od 400 ms do 3 s, za każdym razem
//     dwa razy dłużej, aż do nowego pomiaru; okno maleje do jednego pakietu, więc powtórki nie zatykają łącza.
// Uproszczenia: okno nie rośnie ponad początkowe, a potwierdzenia nie giną.

const PACKET_BYTES = 1160; // danych w pakiecie (fight-pose.test.js)
const HEADER_BYTES = 100; // nagłówki SCTP, DTLS, UDP i IP razem, w zaokrągleniu
const [WINDOW_BYTES, REDUCED_BYTES] = [10 * PACKET_BYTES, 4 * PACKET_BYTES];
const NACKS = 3;
const [RTO_FIRST_MS, RTO_MIN_MS, RTO_MAX_MS, RTT_VARIANCE_MS] = [500, 400, 3000, 220];

/**
 * @typedef {{ delayMs: number, jitterMs: number, loss: number, stallMs?: number, stallEveryMs?: number, bytesPerS?: number }} Link
 *   delayMs — najkrótsza droga w jedną stronę; jitterMs — średni dodatek (rozkład wykładniczy); loss — część zgubionych
 *   pakietów; stallMs, stallEveryMs — co tyle łącze staje na tyle czasu, a pakiety z tej chwili dochodzą po nim; bytesPerS —
 *   przepustowość
 */

/**
 * @param {Link} link
 * @param {() => number} random 0…1
 * @returns {{
 *   send: (now: number, bytes: number, payload: unknown) => void,
 *   receive: (now: number) => Array<{ at: number, payload: unknown }>,
 *   bufferedAmount: () => number,
 * }} send — wiadomość w chwili now (ms); receive — co doszło do chwili now, w kolejności, z chwilą dojścia; bufferedAmount —
 *   ile bajtów czeka jeszcze u nadawcy, zanim pierwszy raz wyjdzie, jak w RTCDataChannel; czas w wywołaniach nie maleje
 */
export function createLinkModel({ delayMs, jitterMs, loss, stallMs = 0, stallEveryMs = Infinity, bytesPerS = Infinity }, random) {
  // Pakiety po kolei: { bytes, message, state, sentAt, sends, nacks, received }; state: 'new' | 'flying' | 'lost' | 'acked'.
  const packets = [];
  const messages = []; // { payload, left }
  const events = []; // { at, run }, najwcześniejsze na końcu
  let nextToSend = 0;
  let nextToDeliver = 0;
  let oldestUnacked = 0;
  let flightBytes = 0;
  let windowBytes = WINDOW_BYTES;
  let waitingBytes = 0;
  let linkFreeAt = 0;
  let delivered = [];
  let roundTrip = NaN; // średnia droga w obie strony i jej wahania (RFC 6298)
  let variance = 0;
  let backoff = 1;
  let timer = null; // jeden na całe połączenie; stary po wymianie nic nie robi
  const stallShift = random() * (stallEveryMs === Infinity ? 0 : stallEveryMs);

  function schedule(at, run) {
    let i = events.length;
    while (i > 0 && events[i - 1].at <= at) i -= 1;
    events.splice(i, 0, { at, run });
  }
  const travel = () => delayMs - jitterMs * Math.log(1 - random());
  /** Najbliższa chwila od `at`, w której łącze działa. */
  function afterStall(at) {
    if (stallMs === 0) return at;
    const phase = (at + stallShift) % stallEveryMs;
    return phase < stallMs ? at + stallMs - phase : at;
  }

  function startTimer(now) {
    const base = Number.isNaN(roundTrip) ? RTO_FIRST_MS : Math.max(RTO_MIN_MS, roundTrip + Math.max(RTT_VARIANCE_MS, 4 * variance));
    const own = {};
    timer = own;
    schedule(now + Math.min(RTO_MAX_MS, base * backoff), (at) => {
      if (timer === own) giveUpWaiting(at);
    });
  }

  function giveUpWaiting(now) {
    timer = null;
    backoff *= 2;
    windowBytes = PACKET_BYTES;
    for (let i = oldestUnacked; i < nextToSend; i += 1) if (packets[i].state === 'flying') packets[i].state = 'lost';
    flightBytes = 0;
    fill(now);
  }

  function transmit(index, now) {
    const packet = packets[index];
    Object.assign(packet, { state: 'flying', sentAt: now, sends: packet.sends + 1, nacks: 0 });
    flightBytes += packet.bytes;
    linkFreeAt = Math.max(now, linkFreeAt) + (1000 * (packet.bytes + HEADER_BYTES)) / bytesPerS;
    if (random() >= loss) schedule(afterStall(linkFreeAt + travel()), (at) => arrive(index, at));
    if (timer === null) startTimer(now);
  }

  /** Wysyła, ile mieści okno: najpierw powtórki, potem nowe; jeden pakiet zawsze może być w drodze. */
  function fill(now) {
    const hasRoom = (packet) => flightBytes === 0 || flightBytes + packet.bytes <= windowBytes;
    for (let i = oldestUnacked; i < nextToSend; i += 1) {
      if (packets[i].state !== 'lost') continue;
      if (!hasRoom(packets[i])) return;
      transmit(i, now);
    }
    while (nextToSend < packets.length && hasRoom(packets[nextToSend])) {
      waitingBytes -= packets[nextToSend].bytes;
      nextToSend += 1;
      transmit(nextToSend - 1, now);
    }
  }

  function arrive(index, now) {
    packets[index].received = true;
    while (nextToDeliver < packets.length && packets[nextToDeliver].received) {
      const message = messages[packets[nextToDeliver].message];
      message.left -= 1;
      if (message.left === 0) delivered.push({ at: now, payload: message.payload });
      nextToDeliver += 1;
    }
    schedule(afterStall(now + travel()), (at) => acknowledge(index, at));
  }

  /** Pomiar drogi z pakietu wysłanego raz: przy powtórzonym nie wiadomo, który z nich potwierdzono. */
  function measureRoundTrip(sample) {
    if (Number.isNaN(roundTrip)) [roundTrip, variance] = [sample, sample / 2];
    variance += (Math.abs(sample - roundTrip) - variance) / 4;
    roundTrip += (sample - roundTrip) / 8;
    backoff = 1;
  }

  /** Potwierdzenie pakietu: wcześniejsze, których brakuje, zbierają po jednym zgłoszeniu. */
  function acknowledge(index, now) {
    const packet = packets[index];
    if (packet.state === 'acked') return;
    if (packet.state === 'flying') flightBytes -= packet.bytes;
    if (packet.sends === 1) measureRoundTrip(now - packet.sentAt);
    packet.state = 'acked';
    windowBytes = Math.min(WINDOW_BYTES, windowBytes + packet.bytes);
    if (index === oldestUnacked) {
      while (oldestUnacked < nextToSend && packets[oldestUnacked].state === 'acked') oldestUnacked += 1;
      timer = null;
      if (oldestUnacked < nextToSend) startTimer(now);
    }
    for (let i = oldestUnacked; i < index; i += 1) {
      const missing = packets[i];
      if (missing.state !== 'flying' || missing.received || missing.sends > 1) continue;
      missing.nacks += 1;
      if (missing.nacks < NACKS) continue;
      windowBytes = Math.max(REDUCED_BYTES, windowBytes / 2);
      flightBytes -= missing.bytes;
      transmit(i, now);
    }
    fill(now);
  }

  function runUntil(now) {
    while (events.length > 0 && events.at(-1).at <= now) {
      const { at, run } = events.pop();
      run(at);
    }
  }

  return {
    send(now, bytes, payload) {
      runUntil(now);
      const count = Math.ceil(bytes / PACKET_BYTES);
      messages.push({ payload, left: count });
      for (let i = 0; i < count; i += 1) {
        packets.push({ bytes: Math.min(PACKET_BYTES, bytes - i * PACKET_BYTES), message: messages.length - 1, state: 'new', sentAt: 0, sends: 0, nacks: 0, received: false });
      }
      waitingBytes += bytes;
      fill(now);
    },
    receive(now) {
      runUntil(now);
      const list = delivered;
      delivered = [];
      return list;
    },
    bufferedAmount: () => waitingBytes,
  };
}
