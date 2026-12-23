// Atrapa sieci dla sesji trybów (creature-session, fight-session): sesja hosta i połączenie gościa z tym API
// network.js, którego one używają — `state`, `subscribe`, `send`, `sendLatest`. Wiadomość przechodzi przez prawdziwy
// koder K-2 (rzuca jak w sesji) i dekoder drugiej strony (nowy na każde połączenie), a ramki czekają w drodze do
// deliver() — kanał jest uporządkowany. Połączenie (connect) to u hosta stan i powitanie — także ponowne tego samego
// gościa, gdy stan zostaje `connected` — a u gościa stan; ramki starego łącza giną. Zerwanie (cut) gubi ramki w drodze.
// `clogged` — łącze tej strony nie nadąża: sendLatest odmawia, send działa; `lagMs` — o ile spóźniają się odpowiedzi drugiej
// strony: sendLatest odmawia ponad maxLagMs. `quietMs` — od kiedy host nie słyszy gościa, `delayMs` — jak dawno wyszło
// najnowsze z tego, co gość dostał, `tripMs` — ile trwa droga do niego i z powrotem. `sent` — wiadomości wysłane przez
// stronę (bez koperty), w kolejności. Plik nie jest testem (nazwa bez `.test`).

import { createMessageDecoder, encodeMessage } from '../../src/network/protocol.js';

const GUEST_ID = 'k3x9q2m7a1b4';

export function createFakeNetwork() {
  let linked = false;
  const sides = {};
  const createSide = (name, state, sender) => {
    const listeners = new Set();
    const side = {
      state,
      clogged: false,
      lagMs: 0,
      quietMs: 0,
      delayMs: Infinity,
      guestQuietMs: () => side.quietMs,
      guestDelayMs: () => side.delayMs,
      tripMs: null,
      guestTripMs: () => side.tripMs,
      sent: [],
      inbox: [],
      decoder: createMessageDecoder({ sender }),
      subscribe(listener) {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
      send(message) {
        if (!linked) return false;
        const frames = encodeMessage({ ...message, guestId: GUEST_ID });
        side.sent.push(message);
        sides[name === 'host' ? 'guest' : 'host'].inbox.push(...frames);
        return true;
      },
      sendLatest(message, { maxLagMs = Infinity } = {}) {
        return !side.clogged && side.lagMs <= maxLagMs && side.send(message);
      },
      emit(event) {
        for (const listener of [...listeners]) listener(event);
      },
      setState(next) {
        if (side.state === next) return;
        side.state = next;
        side.emit({ type: 'state', state: next, error: null, roomCode: 'K7QM' });
      },
      // Ramka, której dekoder nie przyjmie, to błąd sesji: wysłała coś spoza K-2.
      drain() {
        while (side.inbox.length > 0) {
          const result = side.decoder.decode(side.inbox.shift());
          if (result.status === 'message') side.emit({ type: 'message', message: result.message });
          else if (result.status !== 'pending') throw new Error(`${name}: dekoder odrzucił ramkę — ${JSON.stringify(result)}`);
        }
      },
      newLink() {
        side.inbox.length = 0;
        side.decoder = createMessageDecoder({ sender });
      },
    };
    return side;
  };
  sides.host = createSide('host', 'waiting', 'guest');
  sides.guest = createSide('guest', 'idle', 'host');
  return {
    host: sides.host,
    guest: sides.guest,
    connect() {
      linked = true;
      sides.host.newLink();
      sides.guest.newLink();
      sides.host.setState('connected');
      sides.host.emit({ type: 'welcome', guestId: GUEST_ID });
      sides.guest.setState('connected');
    },
    cut() {
      linked = false;
      sides.host.inbox.length = 0;
      sides.guest.inbox.length = 0;
      sides.host.setState('waiting');
      sides.guest.setState('reconnecting');
    },
    /** Koniec prób łączenia po zerwaniu: gość wraca już tylko po „Połącz ponownie” (connect). */
    giveUp() {
      sides.guest.setState('disconnected');
    },
    /** Doręcza wszystko, co jest w drodze — także odpowiedzi wysłane w trakcie. */
    deliver() {
      while (sides.host.inbox.length > 0 || sides.guest.inbox.length > 0) {
        sides.guest.drain();
        sides.host.drain();
      }
    },
    /** Surowa wiadomość hosta albo gościa w drodze — jak wysłana z pominięciem sesji trybu (`guestSend` w steering.json). */
    fromHost(message) {
      sides.guest.inbox.push(...encodeMessage({ ...message, guestId: GUEST_ID }));
    },
    fromGuest(message) {
      sides.host.inbox.push(...encodeMessage({ ...message, guestId: GUEST_ID }));
    },
  };
}
