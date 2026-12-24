// Tryb Pojedynek (D-22, §1.5): gra 1 na 1. Poczekalnia (E10-05) z pokojem, stanem połączenia i kartką, na której host
// i gość rysują każdy swojego zawodnika albo wybierają gotowego (E17-05, fighter-pick.js) i potwierdzają gotowość (E15,
// ui/fighter-sheet-ui.js, network/fight-session.js), a po niej ich mecz na całym ekranie (E17-02): host-match.js u hosta,
// guest-match.js u gościa. U hosta jest też mecz z botem (E16-07, bot-fight.js). Pokój działa pod nim dalej: gość, który
// przyjdzie w trakcie, rysuje i czeka, aż host wróci do poczekalni.
// app.js wczytuje ten moduł przez import() dopiero przy wejściu w tryb, więc strona Zabawy go nie pobiera. Ekrany
// mają ten sam kształt co w Zabawie (modes/play-mode.js), więc pokój, trasy i stan połączenia app.js prowadzi jednym
// kodem dla obu trybów.
// Nic nie robi przy imporcie (§4.1).

import { createDrawing } from '../drawing/strokes.js';
import { FIGHT_CONFIG } from '../fight/fight-config.js';
import { canEnter } from '../fight/fighter-entry.js';
import { previewFighter } from '../fight/fighter-preview.js';
import { createGuestFightSession, createHostFightSession } from '../network/fight-session.js';
import { createLobbyGuestView, createLobbyHostView } from '../ui/fight-lobby-ui.js';
import { logger } from '../utils/logger.js';
import { createPageClock } from './page-clock.js';
import { keepInTab } from './tab-drawing.js';

// Zawodnicy w pamięci karty (D-05), osobno od rysunku Zabawy: tamten nie ma ról, więc zawodnik z niego nie powstanie.
const HOST_FIGHTER_KEY = 'live-creature.hostFighter';
const GUEST_FIGHTER_KEY = 'live-creature.guestFighter';

let sharedClock = null; // jeden na stronę, jak w Zabawie (play-mode.js)
const pageClock = () => (sharedClock ??= createPageClock());

/**
 * Otwiera arenę nad poczekalnią, a po jej zamknięciu poczekalnię odsłania. Gracz, który sam nie wychodził, dowiaduje się,
 * dlaczego znowu widzi kartkę.
 * @template {{ destroy: () => void }} Arena
 * @param {HTMLElement} root ekran poczekalni razem z jej oknami
 * @param {{ setCovered: (covered: boolean) => void, showLeft: () => void }} view
 * @param {() => void} onExit
 * @param {(onExit: () => void) => Arena} open rzuca, gdy arena się nie otwiera
 * @returns {Arena}
 */
function openOverLobby(root, view, onExit, open) {
  let isOwnExit = false;
  view.setCovered(true);
  // Gość, który odświeżył stronę, mógł przed powrotem do meczu otworzyć okno kartki, a ono stałoby nad areną.
  for (const dialog of root.querySelectorAll('dialog[open]')) dialog.close();
  try {
    const arena = open(() => {
      isOwnExit = true;
      onExit();
    });
    return {
      ...arena,
      destroy() {
        arena.destroy();
        view.setCovered(false);
        if (!isOwnExit) view.showLeft();
      },
    };
  } catch (error) {
    view.setCovered(false);
    throw error;
  }
}

/**
 * Mówi sesji, czy kartę tej strony widać: zakryta wstrzymuje mecz u obu (§1.2).
 * @param {{ setHidden: (hidden: boolean) => void }} session
 * @returns {() => void} koniec
 */
function followVisibility(session) {
  const follow = () => session.setHidden(document.visibilityState === 'hidden');
  document.addEventListener('visibilitychange', follow);
  follow();
  return () => document.removeEventListener('visibilitychange', follow);
}

/**
 * Okno „kim gram” (fighter-pick.js), wczytywane dopiero po pierwszym „Gotowy”.
 * @param {HTMLElement} root
 * @param {{ drawing: object, ink: string, onFailed: (error: Error) => void }} options ink — kolor gracza na arenie
 */
function createLazyPick(root, { drawing, ink, onFailed }) {
  let pick = null;
  let isClosed = false;
  return {
    async load() {
      try {
        const { createFighterPick } = await import('./fighter-pick.js');
        if (isClosed) return null;
        pick ??= createFighterPick(root, { drawing, ink });
        return pick.open;
      } catch (error) {
        onFailed(error);
        return null;
      }
    },
    destroy() {
      isClosed = true;
      pick?.destroy();
    },
  };
}

/**
 * Ekran hosta Pojedynku: poczekalnia z pokojem i kartką zawodnika. Rysunki są dwa: na kartce host rysuje własnego
 * zawodnika, a sesja pokoju wypełnia osobny model zawodnikiem gościa (K-2) — walkę liczy host, ale do areny go nie
 * pokazuje (D-37). Zawodnik hosta należy do karty, a nie do pokoju: wraca po odświeżeniu, także gdy pokój dostał przy
 * tym nowy kod, i czeka na następny pokój w tej karcie.
 * @param {HTMLElement} root
 * @param {{ storage: Storage | null, sound: object }} options storage — pamięć karty z app.js (null, gdy przeglądarka
 *   jej nie daje); sound — dźwięk ekranu z app.js
 * @returns {{
 *   drawing: ReturnType<typeof createDrawing>,
 *   attach: (session: object) => () => void,
 *   setStatus: (state: string, label?: string) => void,
 *   setRoom: (room: { code: string, link: string } | null) => void,
 *   setRoomVisible: (visible: boolean) => void,
 *   showNotice: (content: object) => void,
 *   hideNotice: () => void,
 *   focus: () => void,
 *   stop: () => void,
 *   destroy: () => void,
 * }} jak ekran hosta Zabawy (play-mode.js); drawing — zawodnik gościa z sieci
 */
export function openHost(root, { storage, sound }) {
  const guestFighter = createDrawing();
  const fighter = createDrawing();
  const kept = keepInTab(fighter, { key: HOST_FIGHTER_KEY, storage });
  let botFight = null;
  let isWithBot = false;
  let hostMatch = null; // moduł host-match.js
  let readyName = null; // gotowy zawodnik hosta; null — walczy jego rysunek
  let isClosed = false;

  const followFree = () => session.setFree(hostMatch !== null && !isWithBot);
  function showLoadFailed(error) {
    logger.error('fight', error);
    if (!isClosed) view.showLoadFailed();
  }

  async function fightBot() {
    isWithBot = true;
    followFree();
    try {
      const { createBotFight } = await import('./bot-fight.js');
      if (isClosed) return;
      botFight ??= createBotFight(root, { drawing: fighter, sound, onCover: view.setCovered });
      await botFight.open();
    } catch (error) {
      showLoadFailed(error);
    } finally {
      isWithBot = false;
      followFree();
    }
  }

  // Mecz z gościem wczytuje się po „Gotowy” hosta, bo wcześniej i tak się nie zacznie. Nieudane wczytanie cofa gotowość:
  // następne „Gotowy” to druga próba.
  async function loadMatch() {
    if (hostMatch) return;
    try {
      hostMatch = await import('./host-match.js');
      followFree();
    } catch (error) {
      session.setReady(false);
      showLoadFailed(error);
    }
  }
  const pick = createLazyPick(root, { drawing: fighter, ink: FIGHT_CONFIG.scene.fighterInks[0], onFailed: showLoadFailed });
  const view = createLobbyHostView(root, {
    drawing: fighter,
    preview: previewFighter,
    loadPick: pick.load,
    onReady(ready, name) {
      readyName = name;
      session.setReady(ready);
      if (ready) loadMatch();
    },
    onFightBot: fightBot,
  });
  const session = createHostFightSession({
    guestDrawing: guestFighter,
    canEnter,
    show: view.showLobby,
    openArena(guest, { onExit }) {
      const own = readyName === null ? { drawing: fighter.snapshot() } : { name: readyName };
      return openOverLobby(root, view, onExit, (exit) =>
        hostMatch.openHostMatch(root, { choices: [own, guest], sound, onExit: exit }),
      );
    },
    clock: pageClock(),
  });
  const stopFollowing = followVisibility(session);
  return {
    drawing: guestFighter,
    attach: session.attach,
    setStatus: view.setStatus,
    setRoom: view.setRoom,
    setRoomVisible: view.setRoomVisible,
    showNotice: view.showNotice,
    hideNotice: view.hideNotice,
    focus: view.focus,
    stop: session.destroy,
    destroy() {
      isClosed = true;
      stopFollowing();
      botFight?.destroy();
      pick.destroy();
      kept.destroy();
      view.destroy();
    },
  };
}

/**
 * Ekran gościa Pojedynku: poczekalnia z kartką zawodnika. Kreski mają role części ciała (K-1, D-24) i idą do hosta tym
 * samym kanałem co w Zabawie — walkę liczy host, ale rysunku gościa nie pokazuje (D-37). Po odświeżeniu rysunek tego
 * pokoju wraca (D-05).
 * @param {HTMLElement} root
 * @param {{ roomCode: string, storage: Storage | null, sound: object }} options roomCode — poprawny kod pokoju; storage,
 *   sound — jak u hosta
 * @returns {{
 *   drawing: ReturnType<typeof createDrawing>,
 *   attach: (connection: object) => () => void,
 *   setStatus: (state: string, label?: string) => void,
 *   showNotice: (content: object) => void,
 *   hideNotice: () => void,
 *   stop: () => void,
 *   destroy: () => void,
 * }} jak ekran gościa Zabawy (play-mode.js)
 */
export function openGuest(root, { roomCode, storage, sound }) {
  const drawing = createDrawing();
  const kept = keepInTab(drawing, { key: GUEST_FIGHTER_KEY, roomCode, storage });
  let isClosed = false;
  const pick = createLazyPick(root, {
    drawing,
    ink: FIGHT_CONFIG.scene.fighterInks[1],
    onFailed(error) {
      logger.error('fight', error);
      if (!isClosed) view.showLoadFailed();
    },
  });
  const view = createLobbyGuestView(root, {
    roomCode,
    drawing,
    preview: previewFighter,
    loadPick: pick.load,
    onReady: (ready, name) => session.setReady(ready, name),
  });
  let guestMatch = null; // moduł guest-match.js
  const session = createGuestFightSession({
    show: view.showLobby,
    onRefused: view.showRefused,
    openArena(fighters, { arena, act, onAgain, onExit }) {
      if (guestMatch === null) {
        view.showLoadFailed();
        throw new Error('Moduł meczu się nie wczytał.');
      }
      try {
        return openOverLobby(root, view, onExit, (exit) =>
          guestMatch.openGuestMatch(root, { fighters, arena, sound, act, onAgain, onExit: exit }),
        );
      } catch (error) {
        // Host ma nowszą grę, z zawodnikiem albo areną, których ta karta nie zna: bez słowa gość widziałby samą kartkę.
        view.showOtherVersion();
        throw error;
      }
    },
  });
  // Od razu, a nie po „Gotowy”: odświeżona strona gościa może wejść w sam środek meczu. Bez modułu gość i tak jest
  // „wolny”: arena, która się nie otworzy, kończy mecz, a inaczej host walczyłby z kimś, kto nic nie widzi.
  import('./guest-match.js')
    .then((module) => {
      guestMatch = module;
    })
    .catch((error) => logger.error('fight', error))
    .finally(() => session.setFree(true));
  const stopFollowing = followVisibility(session);
  return {
    drawing,
    attach: session.attach,
    setStatus: view.setStatus,
    showNotice: view.showNotice,
    hideNotice: view.hideNotice,
    stop: session.destroy,
    destroy() {
      isClosed = true;
      stopFollowing();
      pick.destroy();
      kept.destroy();
      view.destroy();
    },
  };
}
