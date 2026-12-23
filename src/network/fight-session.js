// Sesja pojedynku (E15-05): co host i gość wiedzą o sobie w poczekalni — czy druga strona jest, rysuje czy potwierdziła
// gotowość. Bez DOM i bez efektów ubocznych przy imporcie (§4.1): widok i sprawdzenie zawodnika podaje tryb Pojedynku
// (modes/fight-mode.js), bo network/ nie zna fight/, a sieć — podpięcie (attachment.js).
//
// Własna gotowość należy do ekranu: przeżywa zerwanie, a odświeżona strona zaczyna od rysowania. O gotowości
// drugiej strony mówią tylko jej wiadomości, więc każde połączenie ustala ją od nowa: gość podaje swoją, gdy jest
// połączony i ma już ekran (po wejściu kodem ekran powstaje dopiero po powitaniu), a host odpowiada swoją. Host
// niczego nie wysyła sam przy powitaniu — gość bez ekranu nie miałby tego kto odebrać.

import { logger } from '../utils/logger.js';
import { createAttachment, trySend } from './attachment.js';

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

const opponentState = (ready) => (ready ? 'ready' : 'drawing');

/**
 * Poczekalnia u hosta. Host rozstrzyga, czy gość naprawdę jest gotowy: sprawdza jego rysunek i odmawia
 * (`ready-refused`), gdy nie da się nim walczyć — wtedy gość wraca do rysowania.
 * @param {{
 *   guestDrawing: ReturnType<typeof import('../drawing/strokes.js').createDrawing>,
 *   canFight: (snapshot: object) => boolean,
 *   show: (state: LobbyState) => void,
 * }} options
 *   guestDrawing — model, który sesja hosta wypełnia rysunkiem gościa; canFight — czy z migawki powstaje dozwolony
 *   zawodnik; show — stan poczekalni: od razu przy tworzeniu i po każdej zmianie
 */
export function createHostFightSession({ guestDrawing, canFight, show }) {
  const lobby = createLobby(show);
  const network = createAttachment((event) => onSessionEvent(event));
  let destroyed = false;
  let fits = null; // czy bieżącym rysunkiem gościa da się walczyć; null — jeszcze nie sprawdzony

  const sendReady = () => trySend(() => network.current?.send({ type: 'ready', ready: lobby.ready }));

  // Silnik, który rzuca na czyimś rysunku, to błąd programu: ślad w dzienniku i odmowa, bo walka też by nie ruszyła.
  function guestCanFight() {
    try {
      return canFight(guestDrawing.snapshot());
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
    fits ??= guestCanFight();
    if (fits) lobby.update({ opponent: 'ready' });
    else refuseGuest('Zawodnik gościa nie może walczyć');
  }

  function onSessionEvent(event) {
    if (event.type === 'welcome') {
      // Każde powitanie to gość od zera, także ten sam po odświeżeniu, gdy stan zostaje `connected`.
      lobby.update({ opponent: 'drawing' });
    } else if (event.type === 'message' && event.message.type === 'ready') {
      if (event.message.ready) judgeGuest();
      else lobby.update({ opponent: 'drawing' });
      sendReady();
    } else if (event.type === 'state') {
      followNetwork();
    }
  }

  // Bez połączonego gościa nie ma przeciwnika; połączony, o którym nic jeszcze nie wiadomo, rysuje.
  function followNetwork() {
    if (network.current?.state !== 'connected') lobby.update({ opponent: 'absent' });
    else if (lobby.opponent === 'absent') lobby.update({ opponent: 'drawing' });
  }

  // Kartka gotowego gościa jest zablokowana, więc jego rysunek zmienia się tylko migawką, o którą host sam poprosił po
  // rozjeździe — wtedy liczy się nowy rysunek. Kreski przysyła tylko gość, który nie trzyma się zasad, a każdy ich punkt
  // to osobne zdarzenie: sprawdzanie zawodnika przy każdym zawiesiłoby kartę hosta, więc po prostu nie jest już gotowy.
  const unsubscribe = guestDrawing.subscribe(({ type }) => {
    fits = null;
    if (lobby.opponent !== 'ready') return;
    if (type === 'load') judgeGuest();
    else refuseGuest('Gotowy gość zmienia rysunek');
  });

  return {
    /**
     * Podpina sesję hosta (network.js) w miejsce poprzedniej — ponowna próba po błędzie pokoju to nowa sesja.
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
     * Własna gotowość hosta i jej cofnięcie; bez gościa czeka na niego.
     * @param {boolean} ready
     */
    setReady(ready) {
      if (destroyed || ready === lobby.ready) return;
      lobby.update({ ready });
      sendReady();
    },

    destroy() {
      destroyed = true;
      unsubscribe();
      network.release();
    },
  };
}

/**
 * Poczekalnia u gościa.
 * @param {{ show: (state: LobbyState) => void, onRefused: () => void }} options
 *   show — jak u hosta; onRefused — host odrzucił gotowego zawodnika: gotowość jest już cofnięta, a gracz musi się
 *   dowiedzieć dlaczego
 */
export function createGuestFightSession({ show, onRefused }) {
  const lobby = createLobby(show);
  const network = createAttachment((event) => onConnectionEvent(event));
  let destroyed = false;

  const sendReady = () => trySend(() => network.current?.send({ type: 'ready', ready: lobby.ready }));

  function setReady(ready) {
    if (destroyed || ready === lobby.ready) return;
    lobby.update({ ready });
    sendReady();
  }

  function onConnectionEvent(event) {
    if (event.type === 'state') {
      followNetwork();
    } else if (event.type === 'message' && event.message.type === 'ready') {
      lobby.update({ opponent: opponentState(event.message.ready) });
    } else if (event.type === 'message' && event.message.type === 'ready-refused' && lobby.ready) {
      setReady(false);
      onRefused();
    }
  }

  // Nowe połączenie: gość podaje swoją gotowość, a odpowiedź hosta mówi, co z nim. Do niej host „rysuje”.
  function followNetwork() {
    if (network.current?.state !== 'connected') {
      lobby.update({ opponent: 'absent' });
    } else {
      lobby.update({ opponent: 'drawing' });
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
     * Własna gotowość gościa i jej cofnięcie; w przerwie połączenia host dowie się o niej po powrocie.
     * @param {boolean} ready
     */
    setReady,

    destroy() {
      destroyed = true;
      network.release();
    },
  };
}
