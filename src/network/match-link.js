// Jeden mecz Pojedynku między hostem a gościem (E17-02, D-02), z obu stron: co z meczu, który liczy host, dostaje gość
// i co z tego, co przysyła gość, trafia do meczu. Kiedy mecz się zaczyna i kończy, wie sesja (fight-session.js). Bez DOM i bez efektów
// ubocznych przy imporcie (§4.1); walki moduł nie zna (§3.3) — dostaje ją jako arenę, a jej dane są już w zapisie K-2.
//
// Mecz ma numer, a wiadomości innego numeru się nie liczą: spóźniony zamiar z poprzedniego meczu nie ruszy zawodnika
// w następnym. „Jeszcze raz” zostaje pod tym samym numerem, bo na arenie stoją ci sami zawodnicy.
//
// Mecz stoi, gdy jednej strony nie ma: połączenie zerwane, gość milczy dłużej niż guestSilenceMs albo zakryto kartę hosta
// lub gościa — kartę gościa trzeba zgłosić, bo w tle połączenie działa dalej, więc sama cisza by nie przyszła.
// Po powrocie gość jest obecny dopiero, gdy poda gotowość, a nie od powitania — odświeżona strona nie ma jeszcze ekranu,
// a bez niego zbierałby ciosy, nic nie widząc.

import { APP_CONFIG } from '../config/app-config.js';
import { logger } from '../utils/logger.js';
import { trySend } from './attachment.js';
import { createIntentGate } from './intent-gate.js';
import { createSeenLimit } from './seen-limit.js';

const { guestSilenceMs, fightPoseIntervalMs, fightPoseMaxLagMs, fightSeenSlackMs } = APP_CONFIG.network;
const GUEST = 1; // numer zawodnika gościa (K-2); host ma 0

/**
 * Otwarta arena hosta: mecz K-6 razem z ekranem; tworzy ją tryb Pojedynku.
 * @typedef {{
 *   name: string,
 *   fighters: readonly [object, object],
 *   state: () => import('../fight/match.js').MatchState,
 *   setReady: (index: 0 | 1, ready: boolean) => boolean,
 *   act: (index: 0 | 1, intent: import('../fight/controls.js').Intent) => boolean,
 *   onChange: (listener: (state: import('../fight/match.js').MatchState) => void) => () => void,
 *   subscribe: (listener: (event: object) => void) => () => void,
 *   pose: () => import('../fight/fight-pose.js').FightPose | null,
 *   setPaused: (paused: boolean) => void,
 *   setTrip: (ms: number) => void,
 *   destroy: () => void,
 * }} HostArena
 *   name — nazwa areny, po której gość stawia u siebie taką samą;
 *   fighters — obaj zawodnicy w zapisie K-5 dla sieci (packFighter); state, setReady, act, onChange — jak w meczu;
 *   subscribe — zdarzenia walki w zapisie K-2 (packFightEvent) razem z ruchami obu (`move`); pose — poza z ostatniej klatki, null przed pierwszą;
 *   setPaused — czy mecz stoi: jego czas nie płynie, poza się nie zmienia, a działania obu przepadają; setTrip — ile trwa droga
 *   do gościa i z powrotem: arena wyrównuje nią szanse hosta; destroy — zamyka arenę
 *
 * Sieć hosta: do tego, co zna każda sesja trybu, dochodzi cisza gościa i pomiar drogi do niego.
 * @typedef {import('./attachment.js').NetworkSession & {
 *   guestQuietMs: () => number,
 *   guestDelayMs: () => number,
 *   guestTripMs: () => number | null,
 * }} HostNetwork
 */

/**
 * Host: rozsyła mecz gościowi i przyjmuje jego zamiary.
 * @param {{
 *   number: number,
 *   arena: HostArena,
 *   network: () => HostNetwork | null,
 *   clock: Pick<import('./creature-session.js').Clock, 'every' | 'now'>,
 * }} options number — numer meczu; network — bieżąca sieć (może się zmienić w trakcie); clock — takt póz i ciszy gościa oraz czas
 *   dla bramki zamiarów i dla chwil podanych przez gościa: ten sam, którym poza liczy swoje `time`
 * @returns {{
 *   sendAll: () => void,
 *   hear: (message: object) => void,
 *   loseGuest: () => void,
 *   setHidden: (hidden: boolean) => void,
 *   stop: () => void,
 * }} sendAll — wszystko, czego gość potrzebuje, żeby pokazać mecz od tej chwili; hear — wiadomość gościa; loseGuest —
 *   połączenie zerwane albo zaczęte od nowa: mecz czeka na gotowość gościa; setHidden — kartę hosta zakryto albo
 *   odsłonięto; stop — koniec wysyłania, areny nie zamyka
 */
export function createHostMatchLink({ number, arena, network, clock }) {
  const now = clock.now ?? (() => performance.now());
  const passes = createIntentGate({ now });
  const seen = createSeenLimit(fightSeenSlackMs);
  let sentPoseTime = null; // czas ostatniej wysłanej pozy: walka, która stoi, oddaje wciąż tę samą
  let isGuestHere = true; // mecz zaczyna się od jego gotowości
  let isGuestAway = false; // karta gościa jest zakryta
  let isHidden = false;
  let paused = false;

  const send = (message) => trySend(() => network()?.send(message));
  const sendState = () => send({ type: 'fight', active: true, number, arena: arena.name, state: arena.state(), paused });

  /** Czy mecz ma stać; zwraca, czy to się zmieniło. */
  function updatePause() {
    const next = isHidden || !isGuestHere || isGuestAway || network()?.guestQuietMs() > guestSilenceMs;
    if (next === paused) return false;
    paused = next;
    arena.setPaused(paused);
    return true;
  }

  // Gdy łącze nie nadąża, poza przepada (sendLatest), a następny takt wysyła świeższą.
  function sendPose() {
    if (network()?.state !== 'connected') return;
    const pose = arena.pose();
    if (pose === null || pose.time === sentPoseTime) return;
    seen.record(pose.time, pose.world);
    if (trySend(() => network().sendLatest({ type: 'fight-pose', number, ...pose }, { maxLagMs: fightPoseMaxLagMs }))) sentPoseTime = pose.time;
  }

  const stops = [
    arena.onChange(sendState),
    arena.subscribe((event) => send({ type: 'fight-event', number, event })),
    clock.every(fightPoseIntervalMs, () => {
      if (updatePause()) sendState();
      sendPose();
      const trip = network()?.guestTripMs() ?? null;
      if (trip !== null) arena.setTrip(trip); // po powrocie gościa, do pierwszego pomiaru, zostaje poprzednia
    }),
  ];

  function sendAll() {
    sendState();
    arena.fighters.forEach((fighter, index) => send({ type: 'fighter', number, index, fighter }));
    sentPoseTime = null; // gość po powrocie ma dostać pozę, choćby mecz stał
  }

  return {
    sendAll,
    hear(message) {
      // Poza przerwą między meczami gotowość nic nie zmienia (K-6), więc odświeżona strona gościa, która podaje swoją
      // przy powitaniu, nie rusza trwającego meczu; po jego końcu to „Jeszcze raz”.
      if (message.type === 'ready') {
        arena.setReady(GUEST, message.ready);
        if (isGuestHere) return;
        isGuestHere = true;
        updatePause();
        sendAll();
      } else if (message.type === 'fight-away' && message.number === number) {
        isGuestAway = message.away;
        if (updatePause()) sendState();
      } else if (message.type === 'intent' && message.number === number && passes(message.intent)) {
        const { intent, seenAt } = message;
        // Zmyślona chwila daje coś tylko obronie; stuknięciu i szarży zostaje dokładnie ta, którą gość widział.
        const isGuard = intent.type === 'guard';
        arena.act(GUEST, { ...intent, seenAt: isGuard ? seen.apply(seenAt, now(), network()?.guestDelayMs() ?? Infinity) : seenAt });
      }
    },
    loseGuest() {
      isGuestAway = false; // nowe połączenie powie to od nowa
      if (!isGuestHere) return;
      isGuestHere = false;
      // Puszczony w przerwie drążek albo przycisk już nie dojdzie, więc zawodnik wróciłby w marszu albo w obronie.
      arena.act(GUEST, { type: 'walk', x: 0 });
      arena.act(GUEST, { type: 'guard', down: false });
      updatePause();
    },
    setHidden(hidden) {
      isHidden = hidden;
      if (updatePause()) sendState();
    },
    stop() {
      for (const stop of stops) stop();
    },
  };
}

/**
 * Otwarta arena gościa: pokazuje mecz z wiadomości hosta; tworzy ją tryb Pojedynku.
 * @typedef {{
 *   show: (state: import('../fight/match.js').MatchState, paused: boolean) => void,
 *   pose: (pose: import('../fight/fight-pose.js').FightPose) => void,
 *   event: (event: object) => void,
 *   destroy: () => void,
 * }} GuestArena
 *   show — stan meczu, od razu po otwarciu i po każdej zmianie; pose, event — poza i zdarzenie sprawdzone przez protokół
 *   co do kształtu; czy pasują do zawodników, sprawdza arena; destroy — zamyka ją
 */

/**
 * Gość: składa mecz z wiadomości hosta, a gdy ma stan i obu zawodników — otwiera arenę. Do tej chwili pozy i zdarzenia
 * przepadają, bo nie ma ich gdzie pokazać, a następne i tak mówią wszystko.
 * @param {{
 *   number: number,
 *   openArena: (fighters: readonly [object, object], handlers: {
 *     arena: string | undefined,
 *     act: (intent: import('../fight/controls.js').Intent, seenAt: number) => boolean,
 *     onAgain: () => void,
 *     onExit: () => void,
 *   }) => GuestArena,
 *   network: () => import('./attachment.js').NetworkSession | null,
 *   onExit: () => void,
 * }} options openArena — arena dla zapisów K-5 z sieci; rzuca, gdy zawodnika albo areny nie da się pokazać; arena — jej
 *   nazwa od hosta; act — zamiar własnego zawodnika i czas świata pozy, na którą patrzył gracz; false — nie wyszedł;
 *   onExit — gość wychodzi z meczu, także dlatego, że arena się nie otwiera
 * @returns {{
 *   number: number,
 *   wantsAgain: () => boolean,
 *   open: () => void,
 *   hear: (message: object) => void,
 *   loseHost: () => void,
 *   sendAway: (away: boolean) => void,
 *   stop: () => void,
 * }} wantsAgain — czy gość chce grać jeszcze raz, tak jak wie to host; open — arenę można już otworzyć; hear — wiadomość
 *   hosta o tym meczu; loseHost — połączenie zerwane: mecz stoi, aż host przyśle jego stan; sendAway — mówi hostowi, że
 *   kartę gościa zakryto albo odsłonięto; stop — zamyka arenę
 */
export function createGuestMatchLink({ number, openArena, network, onExit }) {
  const fighters = [null, null];
  let arenaName; // nazwa areny od hosta
  let state = null;
  let paused = false;
  let canOpen = false;
  /** @type {GuestArena | null} */
  let arena = null;

  const send = (message) => trySend(() => network()?.send(message));

  function openIfComplete() {
    if (arena || !canOpen || state === null || fighters.includes(null)) return;
    try {
      arena = openArena(fighters, {
        arena: arenaName,
        act: (intent, seenAt) => send({ type: 'intent', number, intent, seenAt }),
        // Bez zmiany u siebie: co z tego wynikło, mówi następny stan meczu.
        onAgain: () => send({ type: 'ready', ready: true }),
        onExit,
      });
    } catch (error) {
      // Np. gotowy zawodnik albo arena, których ta wersja aplikacji nie zna. Host nie może walczyć z kimś, kto nic nie widzi.
      logger.error('fight', error);
      onExit();
      return;
    }
    arena.show(state, paused);
  }

  return {
    number,
    wantsAgain: () => state !== null && state.ready[GUEST],
    open() {
      canOpen = true;
      openIfComplete();
    },
    hear(message) {
      if (message.type === 'fight') {
        ({ state, paused, arena: arenaName } = message);
        arena?.show(state, paused);
        openIfComplete();
      } else if (message.type === 'fighter') {
        fighters[message.index] = message.fighter;
        openIfComplete();
      } else if (message.type === 'fight-pose') arena?.pose(message);
      else if (message.type === 'fight-event') arena?.event(message.event);
    },
    loseHost() {
      paused = true;
      arena?.show(state, paused);
    },
    sendAway: (away) => send({ type: 'fight-away', number, away }),
    stop() {
      arena?.destroy();
      arena = null;
      canOpen = false;
    },
  };
}
