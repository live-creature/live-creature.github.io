// Punkt wejścia aplikacji: inicjalizacja, łączenie modułów i cykl życia ekranów.
// Nie zawiera fizyki ani szczegółów protokołu (§3.3). Nic nie robi przy imporcie —
// startuje dopiero po wywołaniu startApp() z index.html. Jako punkt wejścia dotyka przeglądarki
// wprost: adresu strony, historii, pamięci karty (sessionStorage), gestów na oknie (odblokowanie dźwięku)
// i globalnych błędów (§4.1).
// Ekrany hosta i gościa to powłoka pokoju wspólna dla trybów (D-22): sesja sieci, stan połączenia i jego napis
// (connectionStatusLabel), kod i link, pamięć karty i dźwięk ekranu. Widok, rysunek i to, co dzieje się w pokoju,
// daje tryb z modes/ — jego ekran wypełnia powłokę (opis ekranu: modes/play-mode.js).

import { APP_CONFIG } from './config/app-config.js';
import { logger } from './utils/logger.js';
import { performanceMeter } from './utils/performance.js';
import {
  createGuestId,
  createGuestConnection,
  createHostSession,
  guestSearch,
  guestUrl,
  isValidGuestId,
  isValidRoomCode,
  roomCodeFromInput,
  roomCodeFromSearch,
  roomModeFromSearch,
} from './network/network.js';
import { UNLOCK_EVENTS, audioSupported, createAudioManager } from './audio/audio-manager.js';
import * as playMode from './modes/play-mode.js';
import { createJoinView } from './ui/join-ui.js';
import { createLoadFailedView, createLoadingView } from './ui/loading-ui.js';
import { createStartView } from './ui/start-ui.js';
import { connectionNotice, connectionStatusLabel } from './ui/status-ui.js';

// Tryby pokoju (D-22, E10-03): identyfikator — w linku gościa (`&mode=`), we wpisie historii hosta i w powitaniu
// (K-2) — i wczytanie modułu z ekranami hosta i gościa (modes/). Tryb jest cechą pokoju: wybiera go host, a gość
// dostaje go w powitaniu. Zabawa jest w paczce startowej (import statyczny), a Pojedynek wczytuje się przez import()
// dopiero przy wejściu w tryb (E10-05, §3.6) — strona Zabawy nie pobiera gry, w którą nikt nie wszedł. Ekran startowy
// pokazuje kafel każdego trybu, w tej kolejności.
const ROOM_MODES = Object.freeze({
  play: async () => playMode,
  duel: () => import('./modes/fight-mode.js'),
});
// Moduły trybów już w pamięci: ekran takiego trybu powstaje od razu, bez widoku wczytywania — Zabawa zawsze, więc
// działa jak przed etapem 10.
const loadedModes = new Map([['play', playMode]]);
/** @returns {Promise<typeof playMode>} moduł trybu (po wczytaniu także w loadedModes) */
const loadMode = async (mode) => {
  const module = await ROOM_MODES[mode]();
  loadedModes.set(mode, module);
  return module;
};
// Tryb pokoju sprzed E10-03 — wpis historii hosta i powitanie bez trybu znaczą Zabawę, jedyny tryb tamtej wersji.
const DEFAULT_MODE = 'play';
const isRoomMode = (mode) => typeof mode === 'string' && Object.hasOwn(ROOM_MODES, mode);

// Widok hosta ma własny wpis w historii (ten sam adres, inny stan): „Wstecz” wraca z niego
// do ekranu startowego, zamiast wyrzucać ze strony. Wpis niesie tryb pokoju, więc odświeżona strona
// i „Dalej” otwierają pokój w tym samym trybie.
const HOST_HISTORY_STATE = 'host';

// Identyfikator gościa w pamięci karty: ta sama karta po odświeżeniu to ten sam gość, więc host podmienia
// jego połączenie, zamiast odmawiać (D-01); nowa karta to nowy gość.
const GUEST_ID_KEY = 'live-creature.guestId';

// Kanał między kartami tej przeglądarki (BroadcastChannel), na którym żywa karta gościa broni swojego
// identyfikatora przed kopią — zob. claimGuestId.
const GUEST_ID_CHANNEL = 'live-creature.guestId';

// Tryb diagnostyczny (§4.3): `debug` w adresie (np. `?room=K7QM&debug`) włącza w konsoli wpisy `info` —
// przyczyny błędów sieci, ciszę pulsu, utratę serwera — oraz miernik klatek i wiadomości z paskiem odczytu na ekranie
// (E19-01). Flaga zostaje w pamięci karty, więc przeżywa przejścia między ekranami i odświeżenie; nowa karta zaczyna
// bez niej.
const DEBUG_KEY = 'live-creature.debug';

// Kod pokoju hosta w pamięci karty: odświeżona strona hosta odzyskuje ten sam pokój, a gość — który zna tylko
// ten kod — wraca do niego sam. „Wstecz” (wyjście z widoku hosta) zamyka pokój i zapomina kod.
const HOST_ROOM_KEY = 'live-creature.hostRoom';

// Wyciszenie w pamięci karty (E8-03): odświeżenie strony ani przejście na inny ekran nie włącza dźwięku z powrotem;
// nowa karta zaczyna z dźwiękiem.
const MUTED_KEY = 'live-creature.muted';

/**
 * Uruchamia aplikację w podanym kontenerze.
 * @param {HTMLElement} root
 */
export function startApp(root) {
  watchGlobalErrors();
  const debug = enableDebugIfAsked();
  root.replaceChildren();

  let current = null;
  // Numer przejścia między ekranami: moduł trybu, który przyszedł po kolejnym przejściu („Wstecz”, inny kafel),
  // nie buduje już swojego ekranu.
  let navigation = 0;
  // Jeden ekran naraz: poprzedni sprząta swoje elementy, nasłuchiwacze i połączenia, zanim powstanie następny.
  const show = (createScreen) => {
    navigation += 1;
    current?.destroy();
    current = createScreen();
  };
  // Ekran trybu (E10-05): z modułem w pamięci powstaje od razu, a inaczej najpierw widok wczytywania i import().
  // Nowy ekran dostaje fokus, jeśli go przyjmuje (widok hosta): przycisk z fokusem zniknął razem z poprzednim
  // ekranem, a fokus na <body> czytnik ekranu by przeoczył.
  const showMode = (mode, createScreen) => {
    const open = (module) => {
      show(() => createScreen(module));
      current.focus?.();
    };
    if (loadedModes.has(mode)) {
      open(loadedModes.get(mode));
      return;
    }
    show(() => createLoadingView(root));
    const ticket = navigation;
    loadMode(mode).then(
      (module) => {
        if (ticket === navigation) open(module);
      },
      (error) => {
        logger.error('app', `Nie wczytałem trybu „${mode}”: ${error instanceof Error ? error.message : error}`);
        if (ticket !== navigation) return;
        const notice = connectionNotice('host', 'mode-load', { reload: () => window.location.reload() });
        show(() => createLoadFailedView(root, notice));
      },
    );
  };
  const startPath = () => window.location.pathname;

  // mode — tryb z podpowiedzi w linku, gdy aplikacja go zna; null — gość czeka na tryb z powitania.
  const showGuest = (roomCode, mode = null) => {
    const open = (module = null) =>
      openGuestScreen(root, roomCode, {
        mode,
        module,
        debug,
        // Nowy wpis w historii: „Wstecz” wraca do pokoju, z którego gość wyszedł poprawić kod.
        onChangeCode: () => {
          window.history.pushState(null, '', startPath());
          showStart({ code: roomCode });
        },
        // Powitanie podało inny znany tryb niż podpowiedź z linku: adres dostaje tryb hosta, a ekran powstaje
        // od nowa razem z połączeniem — rysunek i to, co płynie przez połączenie, należą do trybu.
        onModeChange: (next) => {
          window.history.replaceState(null, '', guestSearch(roomCode, next));
          showGuest(roomCode, next);
        },
      });
    if (mode) showMode(mode, open);
    else show(() => open());
  };
  const showHost = (mode) => showMode(mode, (module) => openHostScreen(root, module, { mode, debug }));
  // Ekran startowy to karta bez pokoju hosta: kod pokoju, który przeżył w pamięci karty bez ekranu hosta (odświeżony
  // pokój Pojedynku, z którego host wyszedł „Wstecz” w trakcie wczytywania albo po błędzie, wpis z nieznanym trybem),
  // nie może trafić do następnego pokoju — gość tamtego pokoju wszedłby do nowego (audyt E10, §1.2).
  const showStart = (options = {}) => {
    removeTabItem(tabStorage(), HOST_ROOM_KEY);
    show(() =>
      createStartView(root, {
        modes: Object.keys(ROOM_MODES),
        // Wpis historii hosta z trybem kafla, a widok wybiera route() — ta sama decyzja co przy odświeżeniu:
        // tryb, którego ta wersja nie ma, wraca do ekranu startowego.
        onCreateRoom: (mode) => {
          window.history.pushState({ view: HOST_HISTORY_STATE, mode }, '');
          route();
        },
        // Pole przyjmuje kod albo cały wklejony link; poprawny kod prowadzi pod ten sam adres co link —
        // jedna ścieżka wejścia, a odświeżenie strony zostawia gościa w pokoju.
        readCode: (text) => {
          const code = roomCodeFromInput(text);
          return isValidRoomCode(code) ? code : null;
        },
        onJoin: (code) => window.location.assign(guestSearch(code)),
        ...options,
      }),
    );
  };

  // `?room=KOD` to gość; wpis historii z kafla trybu — host (własnego adresu nie ma);
  // poza tym ekran startowy. Ta sama decyzja zapada przy starcie, odświeżeniu, „Wstecz”/„Dalej” i utworzeniu pokoju.
  const route = () => {
    const search = window.location.search;
    const roomCode = roomCodeFromSearch(search);
    if (roomCode && isValidRoomCode(roomCode)) {
      // Podpowiedź trybu z linku (E10-03): znany tryb — od razu jego ekran; brak albo tryb nieznany — widok
      // dołączania, a tryb przyjdzie w powitaniu (prawdą jest zawsze tryb hosta, K-2).
      const hint = roomModeFromSearch(search);
      showGuest(roomCode, isRoomMode(hint) ? hint : null);
    } else if (roomCode) {
      // Zły kod z linku: ekran startowy z tym kodem do poprawienia, a adres już bez niego —
      // odświeżenie nie powtórzy błędu.
      window.history.replaceState(null, '', startPath());
      showStart({ code: roomCode, codeInvalid: true });
    } else if (window.history.state?.view === HOST_HISTORY_STATE) {
      // Wpis sprzed E10-03 nie ma trybu — to Zabawa. Pokoju w trybie, którego ta wersja nie zna (wpis z innej
      // wersji aplikacji), nie da się otworzyć: wpis wraca do ekranu startowego.
      const mode = window.history.state.mode ?? DEFAULT_MODE;
      if (isRoomMode(mode)) {
        showHost(mode);
      } else {
        logger.info('app', `Nieznany tryb pokoju „${mode}” we wpisie historii — pokazuję ekran startowy.`);
        window.history.replaceState(null, '');
        showStart();
      }
    } else {
      showStart();
    }
  };
  window.addEventListener('popstate', route);
  route();
}

/**
 * Ekran hosta: ekran trybu i sesja sieci, która tworzy pokój. Pokój żyje tyle, co ekran — wyjście z widoku
 * („Wstecz”) zamyka sesję i zapomina kod — a odświeżenie strony go nie kończy: kod czeka w pamięci karty
 * i nowa sesja zaczyna od niego. Ponowna próba po błędzie też zaczyna od zapamiętanego kodu; bez niego
 * tworzy pokój z nowym. Stan pokoju (napis stanu, kod, link, komunikat) ekran pokazuje w widoku trybu,
 * a każdą nową sesję podpina do trybu. Tryb pokoju gość dostaje w powitaniu, a link niesie go jako podpowiedź.
 * @param {HTMLElement} root
 * @param {typeof playMode} modeModule wczytany moduł trybu pokoju (modes/)
 * @param {{ mode: string, debug?: boolean }} options mode — tryb pokoju (klucz ROOM_MODES); debug — tryb
 *   diagnostyczny: zamiast opisu stanu stoi droga połączenia z gościem
 */
function openHostScreen(root, modeModule, { mode, debug = false }) {
  const storage = tabStorage();
  const sound = openScreenSound(storage);
  const screen = modeModule.openHost(root, { storage, sound });
  let session = null;
  let unsubscribe = () => {};
  // Droga połączenia z przyjętym gościem (E9-03): w trybie diagnostycznym stoi w miejscu „Gość połączony”, żeby
  // test w prawdziwej sieci (§6.3) widział, czy połączenie idzie przez przekaźnik. Nowy gość przynosi nową drogę.
  let route = null;
  let shownState = 'idle';
  const showStatus = () => screen.setStatus(shownState, connectionStatusLabel({ state: shownState, route, debug }));

  const handlers = {
    retry: () => open(),
    reload: () => window.location.reload(),
  };
  const showState = ({ state, error, roomCode }) => {
    if (state === 'closed') return; // własne zamknięcie — ekran właśnie znika albo zaraz powstaje nowa sesja
    // Otwieranie pokoju to dla hosta wciąż „przygotowuję pokój”.
    shownState = state === 'opening' ? 'idle' : state;
    if (shownState !== 'connected') route = null;
    showStatus();
    // Po błędzie pokoju nie ma (błąd zdarza się tylko przy otwieraniu), więc znika cała część z kodem,
    // QR i linkiem — zostaje stan i komunikat z wyjściem.
    const failed = state === 'error';
    screen.setRoom(failed || !roomCode ? null : { code: roomCode, link: guestUrl(roomCode, window.location.href, mode) });
    screen.setRoomVisible(!failed);
    if (failed) screen.showNotice(connectionNotice('host', error, handlers));
    else screen.hideNotice();
  };

  function open() {
    unsubscribe();
    session?.close();
    session = createHostSession({ drawing: screen.drawing, roomCode: readTabItem(storage, HOST_ROOM_KEY), mode });
    route = null;
    // Tryb słucha przed widokiem stanu: stery wracają do hosta, zanim widok pokaże rozłączenie.
    const detachMode = screen.attach(session);
    const stopStates = session.subscribe((event) => {
      if (event.type === 'route') {
        route = event.route;
        showStatus();
      }
      if (event.type !== 'state') return;
      if (event.roomCode) writeTabItem(storage, HOST_ROOM_KEY, event.roomCode);
      showState(event);
    });
    unsubscribe = () => {
      stopStates();
      detachMode();
    };
    session.open();
  }
  open();

  // Powrót sieci albo na kartę: pokój, który stracił serwer, rejestruje się od razu.
  const nudge = () => session.nudge();
  const onVisibility = () => {
    if (document.visibilityState === 'visible') nudge();
  };
  window.addEventListener('online', nudge);
  document.addEventListener('visibilitychange', onVisibility);

  return {
    focus: screen.focus,
    destroy() {
      window.removeEventListener('online', nudge);
      document.removeEventListener('visibilitychange', onVisibility);
      // Tryb kończy swoją sesję przed odpięciem sieci, a widok — po zamknięciu pokoju (modes/play-mode.js).
      screen.stop();
      unsubscribe();
      session.close();
      removeTabItem(storage, HOST_ROOM_KEY);
      screen.destroy();
      sound.destroy();
    },
  };
}

/**
 * Ekran gościa: ekran trybu i połączenie z pokojem. Rysunek trybu żyje dłużej niż pojedyncza sesja — po zerwaniu
 * połączenie samo tworzy nowe (network.js), a kreski zostają (§1.2) i każda nowa sesja wysyła je hostowi. Stan
 * połączenia (napis i komunikat) ekran pokazuje w widoku trybu, a połączenie podpina do trybu.
 * Tryb pokoju (E10-03) przychodzi w powitaniu hosta (K-2). Z podpowiedzią w linku ekran trybu powstaje od razu;
 * bez niej (wpisany kod) do powitania stoi widok dołączania (ui/join-ui.js), a potem ekran trybu hosta, który
 * dostaje połączenie, zanim ono ogłosi `connected` — chyba że moduł trybu trzeba dopiero wczytać (Pojedynek, E10-05):
 * wtedy ekran powstaje po wczytaniu i podpina się do połączenia, które jest już zwykle połączone (jego stan czyta
 * z `connection.state`). Inny znany tryb niż ekran — onModeChange; tryb nieznany albo moduł, który się nie wczytał —
 * koniec połączenia i komunikat.
 * @param {HTMLElement} root
 * @param {string} roomCode poprawny kod pokoju
 * @param {{
 *   mode?: string | null,
 *   module?: typeof playMode | null,
 *   onChangeCode: () => void,
 *   onModeChange: (mode: string) => void,
 *   debug?: boolean,
 * }} actions
 *   mode — tryb z podpowiedzi w linku (klucz ROOM_MODES) albo null, module — jego wczytany moduł; debug — tryb
 *   diagnostyczny: zamiast opisu stanu stoi droga połączenia z hostem
 */
function openGuestScreen(root, roomCode, { mode: hintedMode = null, module = null, onChangeCode, onModeChange, debug = false }) {
  const storage = tabStorage();
  const sound = openScreenSound(storage);
  let mode = hintedMode;
  let screen = module ? module.openGuest(root, { roomCode, storage, sound }) : null;
  let joining = screen ? null : createJoinView(root, { roomCode });
  let closed = false; // ekran zamknięty — moduł trybu wczytany później nie buduje już widoku
  // Stan połączenia i komunikaty pokazuje ekran trybu albo — przed powitaniem gościa bez trybu — widok dołączania.
  let view = screen ?? joining;

  /** @type {ReturnType<typeof createGuestConnection> | null} powstaje, gdy identyfikator jest sprawdzony */
  let connection = null;
  let unsubscribe = () => {};
  let detachMode = () => {};

  const handlers = {
    retry: () => connection?.retry(),
    reconnect: () => connection?.retry(),
    'change-code': () => onChangeCode(),
    reload: () => window.location.reload(),
  };
  // Napis stanu (E9-03, connectionStatusLabel): przy pierwszym łączeniu — krok, na który gość czeka (w serii prób
  // zostaje „Łączę ponownie…”); po połączeniu w trybie diagnostycznym — droga do hosta, jak u hosta. Każda zmiana
  // stanu kasuje oba: następna sesja przynosi własne kroki i własną drogę.
  let step = null;
  let route = null;
  let shownState = 'idle';
  let noticeCode = null; // kod komunikatu na ekranie — przechodzi na ekran trybu, który zastępuje widok dołączania
  const showStatus = () => view.setStatus(shownState, connectionStatusLabel({ state: shownState, step, route, debug }));
  const showNotice = () => {
    if (noticeCode) view.showNotice(connectionNotice('guest', noticeCode, handlers));
    else view.hideNotice();
  };
  const showState = ({ state, error }) => {
    if (state === 'closed') return; // własne zamknięcie — ekran właśnie znika albo zaraz powstaje nowa sesja
    shownState = state;
    step = null;
    route = null;
    noticeCode = state === 'error' || state === 'disconnected' ? (error ?? state) : null;
    showStatus();
    showNotice();
  };
  // Koniec połączenia z powodu po stronie tej aplikacji (tryb, którego nie zna, albo jego moduł się nie wczytał):
  // host zwalnia pokój, a gość dostaje wyjaśnienie z odświeżeniem strony.
  const endWithNotice = (code) => {
    connection.close();
    shownState = 'error';
    step = null;
    route = null;
    noticeCode = code;
    showStatus();
    showNotice();
  };

  // Ekran trybu zastępuje widok dołączania: podaje połączeniu swój rysunek (migawka idzie zaraz po powitaniu, a po
  // wczytaniu modułu — od razu) i podpina się do niego. Adres dostaje tryb, więc odświeżenie otworzy od razu ekran
  // trybu; stan i komunikat przechodzą z widoku dołączania.
  const useModeScreen = (modeModule) => {
    joining.destroy();
    joining = null;
    screen = modeModule.openGuest(root, { roomCode, storage, sound });
    view = screen;
    connection.useDrawing(screen.drawing);
    detachMode = screen.attach(connection);
    window.history.replaceState(null, '', guestSearch(roomCode, mode));
    showStatus();
    showNotice();
  };

  // Tryb z powitania hosta — prawda o pokoju; powitanie bez trybu to host sprzed E10-03, czyli Zabawa.
  const enterMode = (welcomed) => {
    const next = welcomed ?? DEFAULT_MODE;
    if (next === mode) return; // także kolejne powitanie (po zerwaniu), gdy moduł trybu jeszcze się wczytuje
    if (!isRoomMode(next)) {
      // Tryb, którego ta wersja nie zna (zwykle starsza strona gościa) — nowa wersja może go znać.
      logger.info('app', `Nieznany tryb pokoju „${next}” — kończę połączenie.`);
      endWithNotice('unknown-mode');
      return;
    }
    if (screen) {
      onModeChange(next);
      return;
    }
    // Pierwsze powitanie gościa bez podpowiedzi. Moduł w pamięci (Zabawa): ekran powstaje, zanim połączenie ogłosi
    // `connected` — jak ekran zbudowany przed łączeniem. Inaczej połączenie idzie dalej, a ekran powstaje po
    // wczytaniu modułu.
    mode = next;
    if (loadedModes.has(mode)) {
      useModeScreen(loadedModes.get(mode));
      return;
    }
    loadMode(mode).then(
      (modeModule) => {
        // Moduł spóźniony: ekran zamknięty, ekran trybu już stoi albo kolejne powitanie zmieniło tryb (audyt E10).
        if (!closed && joining && mode === next) useModeScreen(modeModule);
      },
      (error) => {
        logger.error('app', `Nie wczytałem trybu „${next}”: ${error instanceof Error ? error.message : error}`);
        if (!closed) endWithNotice('mode-load');
      },
    );
  };

  // Połączenie powstaje po sprawdzeniu identyfikatora z innymi kartami — zwykle kilka milisekund,
  // a do tego czasu wskaźnik mówi „Przygotowuję połączenie”.
  const releaseGuestId = claimGuestId(storage, (guestId) => {
    connection = createGuestConnection({ guestId, drawing: screen?.drawing });
    // Widok stanu słucha przed trybem: gość widzi rozłączenie, zanim zgasną stery i stanie lustro.
    const stopStates = connection.subscribe((event) => {
      if (event.type === 'state') showState(event);
      else if (event.type === 'step') {
        step = event.step;
        showStatus();
      } else if (event.type === 'route') {
        route = event.route;
        showStatus();
      } else if (event.type === 'welcome') {
        enterMode(event.mode);
      }
    });
    if (screen) detachMode = screen.attach(connection);
    unsubscribe = () => {
      stopStates();
      detachMode();
    };
    connection.join(roomCode);
  });

  // Powrót sieci albo powrót na kartę (telefon odblokowany, gość wrócił z innej aplikacji): próba od razu,
  // bez czekania na kolejny odstęp — w tle przeglądarka i tak spowalnia zegary. Zapis rysunku przy ukryciu
  // karty należy do trybu.
  const nudge = () => connection?.nudge();
  const onVisibility = () => {
    if (document.visibilityState === 'visible') nudge();
  };
  window.addEventListener('online', nudge);
  document.addEventListener('visibilitychange', onVisibility);

  return {
    destroy() {
      closed = true;
      window.removeEventListener('online', nudge);
      document.removeEventListener('visibilitychange', onVisibility);
      releaseGuestId();
      // Tryb kończy swoją sesję przed odpięciem połączenia, a widok — po jego zamknięciu (modes/play-mode.js).
      screen?.stop();
      unsubscribe();
      connection?.close();
      screen?.destroy();
      joining?.destroy();
      sound.destroy();
    },
  };
}

/**
 * Dźwięk ekranu (E8-01; host i gość — D-17): menedżer dźwięku i jego odblokowanie gestem. Przeglądarka uruchamia
 * dźwięk tylko w obsłudze gestu użytkownika, a dźwięki grają później — po OŻYW, u gościa po wiadomości z sieci —
 * więc kontekst powstaje przy pierwszym geście na ekranie, a wstrzymany przez system wraca przy kolejnym. Nasłuch
 * w fazie przechwytywania na oknie: przed przyciskami i płótnem, które mogą zatrzymać zdarzenie; bierny, więc nie
 * opóźnia przewijania ani rysowania. Wyciszenie (E8-03) ekran bierze z pamięci karty i tam je zapisuje.
 * @param {Storage | null} storage pamięć karty (tabStorage)
 */
function openScreenSound(storage) {
  const audio = createAudioManager();
  audio.setMuted(readTabItem(storage, MUTED_KEY) !== null);
  const unlock = () => audio.unlock();
  for (const type of UNLOCK_EVENTS) window.addEventListener(type, unlock, { capture: true, passive: true });
  return {
    audio,
    // Bez Web Audio nie ma czego wyciszać, więc ekran nie pokazuje przycisku.
    canMute: audioSupported(),
    setMuted(muted) {
      audio.setMuted(muted);
      if (muted) writeTabItem(storage, MUTED_KEY, '1');
      else removeTabItem(storage, MUTED_KEY);
    },
    destroy() {
      for (const type of UNLOCK_EVENTS) window.removeEventListener(type, unlock, { capture: true });
      audio.destroy();
    },
  };
}

// Pamięć karty (sessionStorage) albo null, gdy przeglądarka jej nie daje (np. zablokowane dane witryn) —
// wtedy wszystko działa, tylko odświeżenie zaczyna rysunek od nowa.
function tabStorage() {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

// Odczyt, zapis i usunięcie wpisu pamięci karty; bez pamięci (albo przy jej błędzie, np. pełnej) — nic,
// a aplikacja działa dalej, tylko bez przywracania po odświeżeniu.
function readTabItem(storage, key) {
  try {
    return storage?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

function writeTabItem(storage, key, value) {
  try {
    storage?.setItem(key, value);
  } catch (error) {
    logger.warn('app', error);
  }
}

function removeTabItem(storage, key) {
  try {
    storage?.removeItem(key);
  } catch (error) {
    logger.warn('app', error);
  }
}

// Bez dostępu do sessionStorage (np. zablokowanego przez przeglądarkę) gość dostaje nowy identyfikator
// przy każdym wejściu: wszystko działa, tylko odświeżenie wygląda dla hosta jak nowy gość.
function rememberedGuestId(storage) {
  const saved = readTabItem(storage, GUEST_ID_KEY);
  return isValidGuestId(saved) ? saved : newGuestId(storage);
}

function newGuestId(storage) {
  const id = createGuestId();
  writeTabItem(storage, GUEST_ID_KEY, id);
  return id;
}

/**
 * Identyfikator gościa tej karty, sprawdzony z innymi kartami tej przeglądarki. „Duplikuj kartę” kopiuje
 * pamięć karty, więc kopia zaczęłaby z tym samym `guestId`, a host oddawałby pokój na zmianę jednej i drugiej
 * karcie (każda po zerwaniu sama łączy się ponownie) — bez końca. Dlatego karta najpierw pyta, czy ktoś go
 * używa: żywa karta odpowiada, a pytająca bierze nowy identyfikator i dostaje „Pokój jest zajęty” (§1.2).
 * Po odświeżeniu albo wyrzuceniu karty z pamięci stara strona już nie żyje i nie odpowie — identyfikator
 * zostaje (D-01). Karta odpowiada na pytania o swój identyfikator od początku sprawdzania aż do zwolnienia,
 * więc dwie kopie startujące naraz obie biorą nowe.
 * @param {Storage | null} storage pamięć karty
 * @param {(guestId: string) => void} onReady wywołane raz, z identyfikatorem do połączenia
 * @returns {() => void} zwolnienie: koniec odpowiadania i odwołanie `onReady`, jeśli jeszcze czeka
 */
function claimGuestId(storage, onReady) {
  let guestId = rememberedGuestId(storage);
  if (typeof BroadcastChannel !== 'function') {
    onReady(guestId);
    return () => {};
  }
  const channel = new BroadcastChannel(GUEST_ID_CHANNEL);
  let timer = null;
  const ready = () => {
    clearTimeout(timer);
    timer = null;
    onReady(guestId);
  };
  channel.onmessage = ({ data }) => {
    if (data?.guestId !== guestId) return;
    if (data.type === 'check') {
      channel.postMessage({ type: 'taken', guestId });
    } else if (data.type === 'taken' && timer !== null) {
      guestId = newGuestId(storage);
      ready();
    }
  };
  channel.postMessage({ type: 'check', guestId });
  timer = setTimeout(ready, APP_CONFIG.network.guestIdCheckMs);
  return () => {
    clearTimeout(timer);
    timer = null;
    channel.close();
  };
}

/** @returns {boolean} czy karta jest w trybie diagnostycznym */
function enableDebugIfAsked() {
  const storage = tabStorage();
  const asked = new URLSearchParams(window.location.search).has('debug');
  if (asked) writeTabItem(storage, DEBUG_KEY, '1');
  const debug = asked || readTabItem(storage, DEBUG_KEY) === '1';
  if (debug) {
    logger.setDebug(true);
    performanceMeter.start(window);
    showPerformancePanel();
  }
  return debug;
}

// Pasek z odczytem miernika stoi obok ekranów, a nie w nich, więc przeżywa przejścia między nimi. To tylko podgląd:
// gdy się nie wczyta, strona działa dalej.
async function showPerformancePanel() {
  try {
    const { createPerformancePanel } = await import('./ui/performance-panel.js');
    document.body.append(createPerformancePanel());
  } catch (error) {
    logger.warn('app', error);
  }
}

// Nieobsłużone błędy z dowolnego modułu trafiają do loggera zamiast ginąć w konsoli bez kontekstu.
function watchGlobalErrors() {
  window.addEventListener('error', (event) => logger.error('window', event.error ?? event.message));
  window.addEventListener('unhandledrejection', (event) => logger.error('promise', event.reason));
}
