// Sesja pojedynku (E15-05): co host i gość wiedzą o sobie w poczekalni — czy druga strona jest, rysuje czy potwierdziła
// gotowość — i kiedy zaczyna się i kończy ich mecz (E17-02); co się w nim przesyła, wie match-link.js. Bez DOM i bez
// efektów ubocznych przy imporcie (§4.1): widok, arenę i sprawdzenie zawodnika podaje tryb Pojedynku
// (modes/fight-mode.js), bo network/ nie zna fight/, a sieć — podpięcie (attachment.js).
//
// Własna gotowość należy do ekranu: przeżywa zerwanie, odświeżona strona zaczyna od rysowania, a początek meczu ją
// zużywa. Zostawiona do końca zamówiłaby „Jeszcze raz” za gościa, który wrócił po zerwaniu już po meczu. O gotowości
// drugiej strony mówią tylko jej wiadomości, więc każde połączenie ustala ją od nowa: gość podaje swoją, gdy jest
// połączony i ma już ekran (po wejściu kodem ekran powstaje dopiero po powitaniu), a host odpowiada swoją. Host
// niczego nie wysyła sam przy powitaniu — gość bez ekranu nie miałby tego kto odebrać.

import { logger } from '../utils/logger.js';
import { createAttachment, trySend } from './attachment.js';
import { createGuestMatchLink, createHostMatchLink } from './match-link.js';

/**
 * Stan poczekalni.
 * @typedef {{ ready: boolean, opponent: 'absent' | 'drawing' | 'ready' }} LobbyState
 *   ready — własna gotowość; opponent — druga strona: nie ma jej (także w przerwie połączenia), rysuje, gotowa
 */

// Wspólna część obu stron: stan poczekalni, ogłaszany tylko wtedy, gdy naprawdę się zmienił.
function createLobby(show) {
  /** @type {LobbyState} */
  let state = Object.freeze({ ready: false, opponent: 'absent' });
  show(state);
  return {
    get ready() {
      return state.ready;
    },
    get opponent() {
      return state.opponent;
    },
    update(change) {
      const next = Object.freeze({ ...state, ...change });
      if (next.ready === state.ready && next.opponent === state.opponent) return;
      state = next;
      show(state);
    },
  };
}

// Stany połączenia gościa, z których samo już nie wróci (network.js); w przerwie, która może się skończyć, jest inny.
const GIVEN_UP = Object.freeze(['disconnected', 'error', 'closed']);

const opponentState = (ready) => (ready ? 'ready' : 'drawing');

/**
 * Kim gra gość: gotowym zawodnikiem albo tym, co ma na kartce (FighterChoice z fight/fighter-entry.js).
 * @typedef {{ name: string } | { drawing: object }} GuestChoice
 */

/**
 * Sesja u hosta. Host rozstrzyga, czy gość naprawdę jest gotowy: sprawdza jego rysunek albo nazwę gotowego zawodnika
 * i odmawia (`ready-refused`), gdy nie da się nim walczyć — wtedy gość wraca do kartki. Mecz zaczyna się, gdy gotowi są obaj, a host ma na niego czas
 * (setFree); kończy go wyjście jednego z nich i wtedy obaj wracają do kartek. Zerwanie i odświeżenie strony gościa tylko
 * go wstrzymują, a odświeżenie strony hosta go gubi: nowa strona o nim nie wie i mówi to pierwszemu gościowi.
 * @param {{
 *   guestDrawing: ReturnType<typeof import('../drawing/strokes.js').createDrawing>,
 *   canEnter: (choice: GuestChoice) => boolean,
 *   show: (state: LobbyState) => void,
 *   openArena: (guest: GuestChoice, handlers: { onExit: () => void }) => import('./match-link.js').HostArena,
 *   clock: Pick<import('./creature-session.js').Clock, 'every' | 'now'>,
 * }} options
 *   guestDrawing — model, który sesja hosta wypełnia rysunkiem gościa; canEnter — czy tym wolno walczyć; show — stan poczekalni: od razu przy tworzeniu i po każdej zmianie; openArena — otwiera arenę z meczem
 *   przed odliczaniem (rzuca, gdy się nie da), a onExit woła, gdy host z niej wychodzi; clock — takt póz dla gościa
 */
export function createHostFightSession({ guestDrawing, canEnter, show, openArena, clock }) {
  const lobby = createLobby(show);
  const network = createAttachment((event) => onSessionEvent(event));
  let destroyed = false;
  let fits = null; // czy bieżącym rysunkiem gościa da się walczyć; null — jeszcze nie sprawdzony
  let guestName = null; // gotowy zawodnik, którym chce grać gość; null — własny rysunek
  let isFree = false; // czy host może zacząć mecz (setFree)
  let isHidden = false; // czy karta hosta jest zakryta (setHidden)
  let guestId = null; // przyjęty gość
  let isGuestNew = false; // po powitaniu gość nie dowiedział się jeszcze, czy trwa mecz
  let matchNumber = 0;
  /** @type {{ guestId: string | null, arena: import('./match-link.js').HostArena, link: ReturnType<typeof createHostMatchLink> } | null} */
  let match = null;

  const sendReady = () => trySend(() => network.current?.send({ type: 'ready', ready: lobby.ready }));

  const guestChoice = () => (guestName === null ? { drawing: guestDrawing.snapshot() } : { name: guestName });

  // Silnik, który rzuca na czyimś rysunku, to błąd programu: ślad w dzienniku i odmowa, bo walka też by nie ruszyła.
  function guestCanEnter() {
    try {
      return canEnter(guestChoice());
    } catch (error) {
      logger.error('fight', error);
      return false;
    }
  }

  function refuseGuest(reason) {
    logger.warn('network', `${reason} — odmawiam gotowości.`);
    lobby.update({ opponent: 'drawing' });
    trySend(() => network.current?.send({ type: 'ready-refused' }));
  }

  function judgeGuest() {
    // Rysunek liczy się raz, a nie przy każdym „Gotowy”, bo to długo trwa; nazwę wystarczy porównać z listą.
    const isAllowed = guestName === null ? (fits ??= guestCanEnter()) : guestCanEnter();
    if (isAllowed) lobby.update({ opponent: 'ready' });
    else refuseGuest('Zawodnik gościa nie może walczyć');
  }

  function startIfReady() {
    if (destroyed || match || !isFree || !lobby.ready || lobby.opponent !== 'ready') return;
    let arena;
    try {
      arena = openArena(guestChoice(), { onExit: endMatch });
    } catch (error) {
      // Kartka hosta się odblokowuje, a gość zostaje gotowy: następne „Gotowy” hosta to druga próba.
      logger.error('fight', error);
      lobby.update({ ready: false });
      sendReady();
      return;
    }
    matchNumber += 1;
    lobby.update({ ready: false, opponent: 'drawing' });
    arena.setReady(0, true);
    arena.setReady(1, true);
    match = { guestId, arena, link: createHostMatchLink({ number: matchNumber, arena, network: () => network.current, clock }) };
    match.link.setHidden(isHidden);
    match.link.sendAll();
  }

  function closeMatch() {
    const ended = match;
    match = null;
    ended?.link.stop();
    ended?.arena.destroy();
  }

  const sendNoMatch = () => trySend(() => network.current?.send({ type: 'fight', active: false }));

  function endMatch() {
    if (!match) return;
    closeMatch();
    sendNoMatch();
  }

  function hearGuest(message) {
    if (message.type === 'fight-leave') {
      if (message.number === matchNumber) endMatch();
      return;
    }
    if (match) match.link.hear(message);
    if (message.type !== 'ready') return;
    const isFirst = isGuestNew;
    isGuestNew = false;
    if (match) {
      sendReady();
      return;
    }
    // Gość może wciąż pokazywać mecz, który skończył się w przerwie połączenia albo zniknął z odświeżoną stroną hosta,
    // a wtedy jego „gotowy” znaczy „Jeszcze raz”. Na wieść, że meczu nie ma, poda gotowość z kartki — i ta się liczy.
    if (isFirst) sendNoMatch();
    else {
      guestName = message.fighter ?? null;
      if (message.ready) judgeGuest();
      else lobby.update({ opponent: 'drawing' });
    }
    sendReady();
    startIfReady();
  }

  function onSessionEvent(event) {
    if (event.type === 'welcome') {
      // Każde powitanie to gość od zera, także ten sam po odświeżeniu, gdy stan zostaje `connected`.
      lobby.update({ opponent: 'drawing' });
      guestId = event.guestId;
      isGuestNew = true;
      if (match?.guestId === guestId) match.link.loseGuest();
      else endMatch(); // inny gość: jego zawodnik nie stoi na tej arenie
    } else if (event.type === 'message') {
      hearGuest(event.message);
    } else if (event.type === 'state') {
      followNetwork();
    }
  }

  // Bez połączonego gościa nie ma przeciwnika; połączony, o którym nic jeszcze nie wiadomo, rysuje.
  function followNetwork() {
    if (network.current?.state !== 'connected') {
      lobby.update({ opponent: 'absent' });
      match?.link.loseGuest();
    } else if (lobby.opponent === 'absent') lobby.update({ opponent: 'drawing' });
  }

  // Kartka gotowego gościa jest zablokowana, więc jego rysunek zmienia się tylko migawką, o którą host sam poprosił po
  // rozjeździe — wtedy liczy się nowy rysunek. Kreski przysyła tylko gość, który nie trzyma się zasad, a każdy ich punkt
  // to osobne zdarzenie: sprawdzanie zawodnika przy każdym zawiesiłoby kartę hosta, więc po prostu nie jest już gotowy.
  // W trakcie meczu gość nie jest „gotowy”, a walczy zawodnik z migawki z jego początku — rysunek niczego nie rusza.
  const unsubscribe = guestDrawing.subscribe(({ type }) => {
    fits = null;
    if (lobby.opponent !== 'ready' || guestName !== null) return; // kto gra gotowym, temu rysunek nic nie zmienia
    if (type === 'load') judgeGuest();
    else refuseGuest('Gotowy gość zmienia rysunek');
  });

  return {
    /**
     * Podpina sesję hosta (network.js) w miejsce poprzedniej — ponowna próba po błędzie pokoju to nowa sesja.
     * @param {import('./match-link.js').HostNetwork} next
     * @returns {() => void} odpięcie
     */
    attach(next) {
      if (destroyed) return () => {};
      const detach = network.attach(next);
      followNetwork();
      return () => {
        if (detach()) followNetwork();
      };
    },

    /**
     * Własna gotowość hosta i jej cofnięcie; bez gościa czeka na niego. W trakcie meczu nic nie robi: „Jeszcze raz”
     * należy do areny.
     * @param {boolean} ready
     */
    setReady(ready) {
      if (destroyed || match || ready === lobby.ready) return;
      lobby.update({ ready });
      sendReady();
      startIfReady();
    },

    /**
     * Czy host może zacząć mecz z gościem: ma wczytaną arenę i nie gra z botem. Gotowi czekają, aż będzie mógł;
     * na początku nie może.
     * @param {boolean} free
     */
    setFree(free) {
      isFree = free;
      startIfReady();
    },

    /**
     * Karta hosta zakryta albo odsłonięta: zakryta nie liczy klatek, więc mecz i tak stoi — gość ma o tym wiedzieć.
     * @param {boolean} hidden
     */
    setHidden(hidden) {
      isHidden = hidden;
      match?.link.setHidden(hidden);
    },

    // „Wstecz” w trakcie meczu to też wyjście: bez wiadomości o nim gość zostałby na arenie, która stoi.
    destroy() {
      destroyed = true;
      endMatch();
      unsubscribe();
      network.release();
    },
  };
}

/**
 * Sesja u gościa. O początku i końcu meczu mówi mu host; sam może z niego tylko wyjść.
 * @param {{
 *   show: (state: LobbyState) => void,
 *   onRefused: () => void,
 *   openArena: Parameters<typeof createGuestMatchLink>[0]['openArena'],
 * }} options
 *   show — jak u hosta; onRefused — host odrzucił gotowego zawodnika: gotowość jest już cofnięta, a gracz musi się
 *   dowiedzieć dlaczego; openArena — otwiera arenę gościa (match-link.js)
 */
export function createGuestFightSession({ show, onRefused, openArena }) {
  const lobby = createLobby(show);
  const network = createAttachment((event) => onConnectionEvent(event));
  let destroyed = false;
  let isFree = false; // czy gość może pokazać mecz (setFree)
  /** @type {ReturnType<typeof createGuestMatchLink> | null} */
  let match = null;
  let leftNumber = 0; // mecz, z którego gość wyszedł; 0 — z żadnego
  let isHidden = false; // czy karta gościa jest zakryta (setHidden)
  let ownName = null; // gotowy zawodnik, którym gość jest gotowy; null — własny rysunek

  // W trakcie meczu gotowość znaczy „Jeszcze raz”: gość, który wrócił po zerwaniu, podaje to, co host już wie.
  function sendReady() {
    const ready = match ? match.wantsAgain() : lobby.ready;
    const isNamed = !match && ready && ownName !== null;
    trySend(() => network.current?.send(isNamed ? { type: 'ready', ready, fighter: ownName } : { type: 'ready', ready }));
  }

  function setReady(ready, name = null) {
    if (destroyed || match || ready === lobby.ready) return;
    ownName = name;
    lobby.update({ ready });
    sendReady();
  }

  function closeMatch() {
    const ended = match;
    match = null;
    ended?.stop();
  }

  function sendLeave() {
    trySend(() => network.current?.send({ type: 'fight-leave', number: leftNumber }));
  }

  // Gość wraca do kartki od razu, nie czekając na hosta.
  function leaveMatch() {
    if (!match) return;
    leftNumber = match.number;
    closeMatch();
    sendLeave();
  }

  function hearFight(message) {
    if (!message.active) {
      closeMatch();
      leftNumber = 0;
      // Gotowość podana wcześniej mogła przepaść: host wziął ją za „Jeszcze raz” w meczu, którego już nie ma.
      sendReady();
      return;
    }
    // Host jeszcze nie wie o wyjściu: wiadomości się minęły albo gość wyszedł w przerwie połączenia.
    if (message.number === leftNumber) {
      sendLeave();
      return;
    }
    if (match?.number !== message.number) {
      closeMatch();
      lobby.update({ ready: false, opponent: 'drawing' });
      match = createGuestMatchLink({ number: message.number, openArena, network: () => network.current, onExit: leaveMatch });
      if (isHidden) match.sendAway(true);
      if (isFree) match.open();
    }
    match.hear(message);
  }

  function hearHost(message) {
    if (message.type === 'ready') {
      lobby.update({ opponent: opponentState(message.ready) });
    } else if (message.type === 'ready-refused') {
      if (!lobby.ready) return;
      setReady(false);
      onRefused();
    } else if (message.type === 'fight') {
      hearFight(message);
    } else if (match && message.number === match.number) {
      match.hear(message);
    }
  }

  function onConnectionEvent(event) {
    if (event.type === 'state') followNetwork();
    else if (event.type === 'message') hearHost(event.message);
  }

  // Nowe połączenie: gość podaje swoją gotowość, a odpowiedź hosta mówi, co z nim. Do niej host „rysuje”.
  function followNetwork() {
    const state = network.current?.state;
    if (state !== 'connected') {
      lobby.update({ opponent: 'absent' });
      // Po ostatniej próbie łączenia arena nie ma na co czekać, a komunikat z „Połącz ponownie” leży pod nią. Gdy host
      // jeszcze gra, po powrocie przyśle cały mecz od nowa.
      if (GIVEN_UP.includes(state)) closeMatch();
      else match?.loseHost();
    } else {
      lobby.update({ opponent: 'drawing' });
      // Przed gotowością, bo to ona wznawia mecz: host ma już wiedzieć, że gość go nie widzi.
      if (isHidden) match?.sendAway(true);
      sendReady();
    }
  }

  return {
    /**
     * Podpina połączenie gościa (network.js) w miejsce poprzedniego — także takie, które jest już po powitaniu.
     * @param {import('./attachment.js').NetworkSession} next
     * @returns {() => void} odpięcie
     */
    attach(next) {
      if (destroyed) return () => {};
      const detach = network.attach(next);
      followNetwork();
      return () => {
        if (detach()) followNetwork();
      };
    },

    /**
     * Własna gotowość gościa i jej cofnięcie; w przerwie połączenia host dowie się o niej po powrocie. W trakcie meczu
     * nic nie robi, jak u hosta.
     * @param {boolean} ready
     * @param {string | null} [name] gotowy zawodnik; bez niego gość gra swoim rysunkiem
     */
    setReady,

    /**
     * Czy gość może pokazać mecz: ma wczytaną arenę; na początku nie może. Mecz, który już trwa, czeka na to z ostatnim
     * stanem.
     * @param {boolean} free
     */
    setFree(free) {
      isFree = free;
      if (free) match?.open();
    },

    /**
     * Karta gościa zakryta albo odsłonięta. W tle połączenie działa dalej, więc bez tej wiadomości przeciwnik biłby
     * kogoś, kto odebrał telefon.
     * @param {boolean} hidden
     */
    setHidden(hidden) {
      if (hidden === isHidden) return;
      isHidden = hidden;
      match?.sendAway(hidden);
    },

    // Jak u hosta: „Wstecz” w trakcie meczu to wyjście, a nie zerwanie, na którego koniec warto czekać.
    destroy() {
      leaveMatch();
      destroyed = true;
      network.release();
    },
  };
}
