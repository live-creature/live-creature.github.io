// Tryb Pojedynek (D-22, §1.5): gra 1 na 1. Poczekalnia (E10-05) z pokojem, stanem połączenia i kartką, na której host
// i gość rysują każdy swojego zawodnika i potwierdzają gotowość (E15, ui/fighter-sheet-ui.js, network/fight-session.js),
// a u hosta także mecz z botem (E16-07, bot-fight.js). Pokój działa pod nim dalej: gość, który przyjdzie w trakcie,
// rysuje i czeka, aż host wróci do poczekalni. Walkę z gościem dokłada etap 17.
// app.js wczytuje ten moduł przez import() dopiero przy wejściu w tryb, więc strona Zabawy go nie pobiera. Ekrany
// mają ten sam kształt co w Zabawie (modes/play-mode.js), więc pokój, trasy i stan połączenia app.js prowadzi jednym
// kodem dla obu trybów.
// Nic nie robi przy imporcie (§4.1).

import { createDrawing } from '../drawing/strokes.js';
import { canFight } from '../fight/fighter-entry.js';
import { previewFighter } from '../fight/fighter-preview.js';
import { createGuestFightSession, createHostFightSession } from '../network/fight-session.js';
import { createLobbyGuestView, createLobbyHostView } from '../ui/fight-lobby-ui.js';
import { logger } from '../utils/logger.js';
import { keepInTab } from './tab-drawing.js';

// Zawodnicy w pamięci karty (D-05), osobno od rysunku Zabawy: tamten nie ma ról, więc zawodnik z niego nie powstanie.
const HOST_FIGHTER_KEY = 'live-creature.hostFighter';
const GUEST_FIGHTER_KEY = 'live-creature.guestFighter';

/**
 * Ekran hosta Pojedynku: poczekalnia z pokojem i kartką zawodnika. Rysunki są dwa: na kartce host rysuje własnego
 * zawodnika, a sesja pokoju wypełnia osobny model zawodnikiem gościa (K-2) — walkę liczy host, ale do areny go nie
 * pokazuje (D-37). Zawodnik hosta należy do karty, a nie do pokoju: wraca po odświeżeniu, także gdy pokój dostał przy
 * tym nowy kod, i czeka na następny pokój w tej karcie.
 * @param {HTMLElement} root
 * @param {{ storage: Storage | null, sound: object }} options storage — pamięć karty z app.js (null, gdy przeglądarka
 *   jej nie daje); sound — dźwięk ekranu z app.js, na razie dla meczu z botem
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
  let isClosed = false;
  async function fightBot() {
    try {
      const { createBotFight } = await import('./bot-fight.js');
      if (isClosed) return;
      botFight ??= createBotFight(root, { drawing: fighter, sound, onCover: view.setCovered });
      await botFight.open();
    } catch (error) {
      logger.error('fight', error);
      if (!isClosed) view.showBotFailed();
    }
  }
  const view = createLobbyHostView(root, {
    drawing: fighter,
    preview: previewFighter,
    canFight,
    onReady: (ready) => session.setReady(ready),
    onFightBot: fightBot,
  });
  const session = createHostFightSession({ guestDrawing: guestFighter, canFight, show: view.showLobby });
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
      botFight?.destroy();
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
 * @param {{ roomCode: string, storage: Storage | null }} options roomCode — poprawny kod pokoju; storage — jak u hosta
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
export function openGuest(root, { roomCode, storage }) {
  const drawing = createDrawing();
  const kept = keepInTab(drawing, { key: GUEST_FIGHTER_KEY, roomCode, storage });
  const view = createLobbyGuestView(root, {
    roomCode,
    drawing,
    preview: previewFighter,
    canFight,
    onReady: (ready) => session.setReady(ready),
  });
  const session = createGuestFightSession({ show: view.showLobby, onRefused: view.showRefused });
  return {
    drawing,
    attach: session.attach,
    setStatus: view.setStatus,
    showNotice: view.showNotice,
    hideNotice: view.hideNotice,
    stop: session.destroy,
    destroy() {
      kept.destroy();
      view.destroy();
    },
  };
}
