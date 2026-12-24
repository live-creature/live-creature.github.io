// Jedyny moduł, który zna PeerJS (D-11): ładuje bibliotekę, rejestruje peera na serwerze sygnalizacji,
// zestawia i zamyka połączenia danych. Na zewnątrz wychodzą tylko napisy, zdarzenia i własne kody błędów,
// więc wymiana PeerJS na inną technikę dotyczy wyłącznie tego pliku. Nie dotyka DOM i nic nie robi
// przy imporcie: bibliotekę wczytuje dopiero openPeer() — przy tworzeniu pokoju lub dołączaniu.

import { APP_CONFIG } from '../config/app-config.js';
import { logger } from '../utils/logger.js';

const { signaling, iceServers, peerIdPrefix, libraryTimeoutMs, signalingTimeoutMs, answerTimeoutMs, connectTimeoutMs, maxFrameBytes } =
  APP_CONFIG.network;

// Wersja przeglądarkowa PeerJS nie jest modułem ES: import() ją wykonuje, a ona zostawia window.peerjs.
const LIBRARY_URL = new URL('../../vendor/peerjs/peerjs.min.js', import.meta.url).href;

// `raw` — PeerJS przenosi napisy bez zmian (format i podział na ramki to sprawa protokołu K-2).
// `reliable` — kanał uporządkowany i niezawodny; bez tej opcji PeerJS tworzy kanał bez zachowania kolejności.
const CONNECTION_OPTIONS = Object.freeze({ serialization: 'raw', reliable: true });

/**
 * Kody błędów połączenia (`error.code`):
 * - `library` — nie udało się wczytać biblioteki (także w `libraryTimeoutMs`);
 * - `unsupported` — przeglądarka bez WebRTC;
 * - `signaling` — brak łączności z serwerem sygnalizacji (albo jej utrata);
 * - `room-code-taken` — identyfikator pokoju jest już zajęty na serwerze;
 * - `room-not-found` — pod tym kodem nie ma pokoju;
 * - `no-answer` — pokój jest, ale host nie odpowiedział na zgłoszenie gościa w `answerTimeoutMs`;
 * - `p2p-failed` — host odpowiedział, ale urządzenia nie zestawiły połączenia ani bezpośrednio, ani przez
 *   przekaźnik (APP_CONFIG.network.iceServers) — np. sieć blokuje też port przekaźnika;
 * - `internal` — błąd, którego użytkownik nie naprawi.
 */
const PEER_ERROR_CODES = Object.freeze({
  'browser-incompatible': 'unsupported',
  'unavailable-id': 'room-code-taken',
  'peer-unavailable': 'room-not-found',
  network: 'signaling',
  'server-error': 'signaling',
  'socket-error': 'signaling',
  'socket-closed': 'signaling',
  'ssl-unavailable': 'signaling',
  disconnected: 'signaling',
  webrtc: 'p2p-failed',
  'negotiation-failed': 'p2p-failed',
  'connection-closed': 'p2p-failed',
});

const codeOf = (peerError) =>
  typeof peerError?.type === 'string' && Object.hasOwn(PEER_ERROR_CODES, peerError.type)
    ? PEER_ERROR_CODES[peerError.type]
    : 'internal';

function connectionError(code, cause) {
  const error = new Error(`Połączenie: ${code}`, { cause });
  error.code = code;
  return error;
}

/**
 * Identyfikator hosta na serwerze sygnalizacji dla kodu pokoju.
 * @param {string} roomCode
 */
export function hostPeerId(roomCode) {
  return `${peerIdPrefix}${roomCode}`;
}

let libraryPromise = null;

// Obietnica z limitem czasu. Wczytywania pliku nie da się przerwać, ale nikt już na nie nie czeka: następna próba
// czeka na to samo wczytywanie (loadPeerLibrary je pamięta) z nowym limitem.
function withinTime(promise, ms, timeoutError) {
  let timer;
  const timeout = new Promise((resolve, reject) => {
    timer = setTimeout(() => reject(timeoutError()), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

/**
 * Wczytuje PeerJS raz na stronę. Nieudane wczytanie nie zostaje zapamiętane — następna próba zacznie od nowa.
 * @returns {Promise<{ Peer: Function }>}
 */
export function loadPeerLibrary() {
  libraryPromise ??= import(LIBRARY_URL)
    .then(() => {
      const Peer = globalThis.peerjs?.Peer;
      if (typeof Peer !== 'function') throw new Error('Biblioteka nie udostępniła klasy Peer.');
      return { Peer };
    })
    .catch((error) => {
      libraryPromise = null;
      throw connectionError('library', error);
    });
  return libraryPromise;
}

// Jeden odbiorca zdarzeń. Zdarzenia sprzed listen() czekają w kolejce: nic nie ginie, nawet gdy
// odbiorca podłączy się chwilę po powstaniu obiektu. Błąd odbiorcy nie przerywa obsługi PeerJS.
function createEventQueue() {
  let listener = null;
  const queued = [];
  const deliver = (event) => {
    try {
      listener(event);
    } catch (error) {
      logger.error('peer', error);
    }
  };
  return {
    emit(event) {
      if (listener) deliver(event);
      else queued.push(event);
    },
    listen(next) {
      listener = next;
      while (listener && queued.length > 0) deliver(queued.shift());
    },
  };
}

/**
 * @typedef {{ kind: 'direct' | 'relay', protocol: 'udp' | 'tcp' | 'tls' | null }} Route
 *   Droga otwartego połączenia: `direct` — bezpośrednio między urządzeniami (także przez adres z STUN), `relay` —
 *   przez przekaźnik TURN po którejkolwiek stronie; `protocol` — czym ta strona wysyła: do przekaźnika (UDP, TCP
 *   albo TLS), a przy drodze bezpośredniej — do drugiego urządzenia; null, gdy statystyki tego nie podają.
 */

/**
 * Droga połączenia ze statystyk WebRTC (`RTCPeerConnection.getStats()`): wybrana para kandydatów — wskazana przez
 * statystykę transportu (Chrome, Edge) albo oznaczona `selected` (Firefox) — i typy jej kandydatów.
 * @param {{ values: () => Iterable<any>, get: (id: string) => any }} report
 * @returns {Route | null} null, gdy żadna para nie jest wybrana (połączenie jeszcze albo już bez drogi)
 */
export function routeFromStats(report) {
  const stats = [...report.values()];
  const transport = stats.find((entry) => entry.type === 'transport' && entry.selectedCandidatePairId);
  const pair = transport
    ? report.get(transport.selectedCandidatePairId)
    : stats.find((entry) => entry.type === 'candidate-pair' && entry.selected);
  if (!pair) return null;
  const local = report.get(pair.localCandidateId);
  const remote = report.get(pair.remoteCandidateId);
  if (!local || !remote) return null;
  const relayed = local.candidateType === 'relay' || remote.candidateType === 'relay';
  // Kandydat przekaźnika po tej stronie podaje drogę do przekaźnika w `relayProtocol`; w `protocol` stoi wtedy
  // droga za przekaźnikiem (zawsze UDP), która o sieci tego urządzenia nic nie mówi.
  const protocol = local.candidateType === 'relay' ? local.relayProtocol : local.protocol;
  return { kind: relayed ? 'relay' : 'direct', protocol: ['udp', 'tcp', 'tls'].includes(protocol) ? protocol : null };
}

/**
 * @typedef {{
 *   remoteId: string,
 *   send: (text: string) => boolean,
 *   bufferedAmount: () => number,
 *   route: () => Promise<Route | null>,
 *   close: () => void,
 *   listen: (listener: (event: LinkEvent) => void) => void,
 * }} Link
 *   Otwarte połączenie danych. `send` zwraca false, gdy połączenie jest już zamknięte albo zamknęło się w trakcie
 *   wysyłania (`close` przychodzi wtedy zaraz po nim, nigdy w środku); `bufferedAmount` — ile bajtów wysłanych
 *   przez `send` jeszcze nie wyszło (podstawa kontroli przepływu, transport-queue.js);
 *   `route` — droga połączenia (routeFromStats), null, gdy jej nie da się odczytać (np. połączenie zamknięte).
 * @typedef {{ type: 'data', data: unknown } | { type: 'ice', state: string } | { type: 'close' }} LinkEvent
 *   `data` — odebrana ramka (z tej aplikacji zawsze napis); `ice` — stan ICE, np. chwilowe
 *   `disconnected` (PeerJS niczego wtedy nie zamyka); `close` — połączenie zamknięte, nie wróci.
 */

function wrapLink(conn) {
  const events = createEventQueue();
  conn.on('data', (data) => events.emit({ type: 'data', data }));
  conn.on('iceStateChanged', (state) => events.emit({ type: 'ice', state }));
  // Gdy kanał właśnie się zamyka i odmawia wysłania, PeerJS nie rzuca wyjątku, tylko od razu, w środku send(), zamyka
  // połączenie. Sesja dowiaduje się o tym dopiero po wysłaniu: inaczej gość znikał jej w połowie instrukcji — między pozą
  // a pingiem, który idzie za nią — i kończyło się to błędem na stronie hosta (test etapu 18).
  let isSending = false;
  conn.on('close', () => {
    if (isSending) queueMicrotask(() => events.emit({ type: 'close' }));
    else events.emit({ type: 'close' });
  });
  // Po otwarciu błąd połączenia to np. wysłanie do zamykanego kanału — o zamknięciu powie samo `close`.
  conn.on('error', (error) => logger.warn('peer', error));
  return {
    remoteId: conn.peer,
    send(text) {
      if (!conn.open) return false;
      isSending = true;
      conn.send(text);
      isSending = false;
      return conn.open;
    },
    // Bufor kanału WebRTC plus wiadomości, które PeerJS odłożył u siebie — robi to dopiero, gdy w kanale
    // czeka ponad 8 MiB, więc przy kontroli przepływu aplikacji to tylko zabezpieczenie (liczone jako pełne ramki).
    bufferedAmount: () => (conn.dataChannel?.bufferedAmount ?? 0) + (conn.bufferSize ?? 0) * maxFrameBytes,
    // PeerJS zeruje `peerConnection` przy zamknięciu, a zamknięte połączenie statystyk już nie oddaje — wtedy null.
    async route() {
      const peerConnection = conn.peerConnection;
      if (typeof peerConnection?.getStats !== 'function') return null;
      try {
        return routeFromStats(await peerConnection.getStats());
      } catch (error) {
        logger.info('peer', `Droga połączenia nieznana: ${error?.message ?? error}`);
        return null;
      }
    },
    close: () => conn.close(),
    listen: events.listen,
  };
}

// Czeka na otwarcie połączenia danych. Porażka negocjacji (ICE) przychodzi jako błąd połączenia,
// brak pokoju — jako błąd peera (stąd `fail` na zewnątrz). Każda porażka, także przekroczenie czasu,
// zamyka połączenie: PeerJS zostawiłby je zawieszone na zawsze.
// U gościa (`onAnswer`) łączenie ma dwa kroki z osobnymi limitami (E9-03): najpierw odpowiedź hosta — jego opis
// połączenia w RTCPeerConnection gościa (PeerJS tworzy je od razu w peer.connect) — potem droga. Dzięki temu
// host, który milczy, nie wygląda jak sieć bez drogi. Połączenie bez RTCPeerConnection (inna wersja PeerJS)
// ma tylko limit drogi. `pathTimeoutMs` — limit drogi: u gościa od odpowiedzi hosta, u hosta od zgłoszenia gościa.
function whenOpen(conn, { onAnswer, pathTimeoutMs = connectTimeoutMs } = {}) {
  let fail;
  const promise = new Promise((resolve, reject) => {
    let timer = null;
    const waitForPath = () => {
      clearTimeout(timer);
      timer = setTimeout(() => fail(connectionError('p2p-failed', 'przekroczony czas zestawiania drogi')), pathTimeoutMs);
    };
    const peerConnection = onAnswer && typeof conn.peerConnection?.addEventListener === 'function' ? conn.peerConnection : null;
    const onSignalingState = () => {
      if (!peerConnection.remoteDescription) return;
      peerConnection.removeEventListener('signalingstatechange', onSignalingState);
      waitForPath();
      try {
        onAnswer();
      } catch (error) {
        logger.error('peer', error);
      }
    };
    if (peerConnection) {
      timer = setTimeout(() => fail(connectionError('no-answer', 'host nie odpowiedział')), answerTimeoutMs);
      peerConnection.addEventListener('signalingstatechange', onSignalingState);
    } else {
      waitForPath();
    }
    const cleanup = () => {
      clearTimeout(timer);
      peerConnection?.removeEventListener('signalingstatechange', onSignalingState);
      conn.off('open', onOpen);
      conn.off('error', onError);
    };
    const onOpen = () => {
      cleanup();
      resolve(wrapLink(conn));
    };
    const onError = (error) => fail(connectionError(codeOf(error), error));
    fail = (error) => {
      cleanup();
      conn.close();
      reject(error);
    };
    conn.on('open', onOpen);
    conn.on('error', onError);
  });
  return { promise, fail };
}

/**
 * @typedef {{
 *   id: string,
 *   listen: (listener: (event: PeerEvent) => void) => void,
 *   connect: (roomCode: string, options?: { onAnswer?: () => void }) => Promise<Link>,
 *   reconnect: () => boolean,
 *   destroy: () => void,
 * }} PeerHandle
 *   `connect` — u gościa; `onAnswer` — host odpowiedział i zaczyna się szukanie drogi (krok łączenia, E9-03).
 *   `reconnect` — po utracie serwera rejestruje peera ponownie pod tym samym identyfikatorem (wynik przychodzi
 *   jako `signaling-restored` albo kolejne `signaling-lost`); false, gdy peer nie jest odłączony od serwera
 *   (np. ponowna rejestracja właśnie trwa) albo jest już zamknięty.
 * @typedef {{ type: 'incoming', link: Link } | { type: 'signaling-lost' } | { type: 'signaling-restored' }
 *   | { type: 'error', error: Error }} PeerEvent
 *   `incoming` — u hosta otwarte połączenie od gościa; `signaling-lost` — utrata serwera sygnalizacji
 *   (otwarte połączenia działają dalej, ale nowe nie powstaną); `signaling-restored` — peer znów jest
 *   zarejestrowany po reconnect(); `error` — błąd z kodem w `error.code`.
 */

/**
 * Rejestruje peera na serwerze sygnalizacji. Host podaje kod pokoju — z niego powstaje identyfikator,
 * pod którym znajdzie go gość; gość nie podaje kodu i dostaje identyfikator losowy.
 * @param {{ roomCode?: string }} [options]
 * @param {{ loadLibrary?: typeof loadPeerLibrary }} [deps] w testach — atrapa biblioteki
 * @returns {Promise<PeerHandle>} odrzucenie niesie błąd z kodem (`error.code`)
 */
export async function openPeer({ roomCode } = {}, { loadLibrary = loadPeerLibrary } = {}) {
  const { Peer } = await withinTime(loadLibrary(), libraryTimeoutMs, () => connectionError('library', 'przekroczony czas wczytania'));
  return new Promise((resolve, reject) => {
    const events = createEventQueue();
    let opened = false;
    // Po destroy() PeerJS zgłasza jeszcze rozłączenie i zamknięcie — odbiorca, który sam zamknął peera,
    // nie powinien ich dostać jako awarii.
    let destroyed = false;
    /** u gościa: trwające connect() — błąd peera w tym czasie dotyczy właśnie jego */
    let pending = null;
    let peer;
    try {
      peer = new Peer(roomCode === undefined ? undefined : hostPeerId(roomCode), {
        ...signaling,
        config: { iceServers: structuredClone(iceServers) },
        debug: 0, // własny dziennik zamiast konsoli PeerJS
      });
    } catch (error) {
      reject(connectionError('internal', error));
      return;
    }

    const failOpen = (error) => {
      clearTimeout(timer);
      peer.destroy();
      reject(error);
    };
    const timer = setTimeout(() => failOpen(connectionError('signaling', 'przekroczony czas rejestracji')), signalingTimeoutMs);

    // Gość łączy się z identyfikatorem pokoju. Połączenie z innymi opcjami nie pochodzi z tej aplikacji,
    // więc host je zamyka, zamiast zgadywać jego format.
    const acceptIncoming = (conn) => {
      if (conn.serialization !== CONNECTION_OPTIONS.serialization || !conn.reliable) {
        logger.warn('peer', `Odrzucam połączenie z innymi opcjami (${conn.serialization}).`);
        conn.close();
        return;
      }
      // Host liczy od zgłoszenia gościa, a gość limit drogi — od odpowiedzi hosta: host odpowiadający z opóźnieniem
      // (karta w tle) nie może zamknąć połączenia, zanim gość wykorzysta swój czas na drogę.
      whenOpen(conn, { pathTimeoutMs: answerTimeoutMs + connectTimeoutMs }).promise.then(
        (link) => events.emit({ type: 'incoming', link }),
        // Sieć gościa bez drogi albo gość, który zrezygnował — zwykła sytuacja sieci, nie błąd programu: gość ma
        // swój komunikat, a konsola hosta dostaje to tylko w trybie diagnostycznym (jak logFailure w network.js).
        (error) => logger.info('peer', `Połączenie od gościa nie otworzyło się (${error.code}).`),
      );
    };

    peer.on('open', (id) => {
      // Kolejne `open` to udana ponowna rejestracja po reconnect() — ten sam identyfikator, ten sam uchwyt.
      if (opened) {
        if (!destroyed) events.emit({ type: 'signaling-restored' });
        return;
      }
      clearTimeout(timer);
      opened = true;
      resolve({
        id,
        listen: events.listen,
        connect(code, { onAnswer = () => {} } = {}) {
          if (pending) return Promise.reject(connectionError('internal', 'poprzednie łączenie trwa'));
          const conn = peer.connect(hostPeerId(code), CONNECTION_OPTIONS);
          // PeerJS po utracie serwera nie tworzy połączenia (i sam zgłasza błąd `disconnected`).
          if (!conn) return Promise.reject(connectionError('signaling', 'brak serwera sygnalizacji'));
          pending = whenOpen(conn, { onAnswer });
          return pending.promise.finally(() => {
            pending = null;
          });
        },
        // Serwer pamięta peera po identyfikatorze i tokenie tej instancji, więc ponowna rejestracja odzyskuje
        // identyfikator także wtedy, gdy serwer nie zauważył jeszcze zerwania. PeerJS rzuca wyjątkiem, gdy peer
        // nie jest odłączony — stąd sprawdzenie przed wywołaniem.
        reconnect() {
          if (destroyed || peer.destroyed || !peer.disconnected) return false;
          try {
            peer.reconnect();
            return true;
          } catch (error) {
            logger.warn('peer', error);
            return false;
          }
        },
        destroy() {
          destroyed = true;
          pending?.fail(connectionError('internal', 'peer zamknięty'));
          peer.destroy();
        },
      });
    });
    peer.on('error', (peerError) => {
      if (destroyed) return;
      const error = connectionError(codeOf(peerError), peerError);
      if (!opened) failOpen(error);
      else if (pending) pending.fail(error);
      else events.emit({ type: 'error', error });
    });
    peer.on('disconnected', () => {
      if (opened && !destroyed) events.emit({ type: 'signaling-lost' });
    });
    peer.on('connection', acceptIncoming);
  });
}
