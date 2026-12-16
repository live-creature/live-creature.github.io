// Tryb Pojedynek (D-22, §1.5): gra 1 na 1. Od E10-05 — poczekalnia: pokój, stan połączenia i miejsca na kartkę
// zawodnika i arenę (ui/fight-lobby-ui.js); zawodnika, walkę, kartkę i sieć meczu dokładają etapy 11–17. app.js wczytuje
// ten moduł przez import() dopiero przy wejściu w tryb, więc strona Zabawy go nie pobiera. Ekrany mają ten sam kształt
// co w Zabawie (modes/play-mode.js), więc pokój, trasy i stan połączenia app.js prowadzi jednym kodem dla obu trybów.
// Nic nie robi przy imporcie (§4.1).

import { createDrawing } from '../drawing/strokes.js';
import { createLobbyGuestView, createLobbyHostView } from '../ui/fight-lobby-ui.js';

// Poczekalnia niczego z sieci jeszcze nie słucha — stan pokoju pokazuje app.js — więc nie ma czego odpinać.
const nothingToDetach = () => {};

/**
 * Ekran hosta Pojedynku: poczekalnia z pokojem. Sesja pokoju wymienia z gościem rysunek (K-2), więc ekran daje jej
 * model, którego poczekalnia nie pokazuje — rysunek zawodnika przyjdzie z kartką (E15).
 * @param {HTMLElement} root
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
 * }} jak ekran hosta Zabawy (play-mode.js)
 */
export function openHost(root) {
  const drawing = createDrawing();
  const view = createLobbyHostView(root);
  return {
    drawing,
    attach: () => nothingToDetach,
    setStatus: view.setStatus,
    setRoom: view.setRoom,
    setRoomVisible: view.setRoomVisible,
    showNotice: view.showNotice,
    hideNotice: view.hideNotice,
    focus: view.focus,
    stop: () => {},
    destroy: view.destroy,
  };
}

/**
 * Ekran gościa Pojedynku: poczekalnia z kodem pokoju i stanem połączenia. Rysunek dla połączenia jak u hosta — pusty
 * model, którego poczekalnia nie pokazuje.
 * @param {HTMLElement} root
 * @param {{ roomCode: string }} options roomCode — poprawny kod pokoju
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
export function openGuest(root, { roomCode }) {
  const drawing = createDrawing();
  const view = createLobbyGuestView(root, { roomCode });
  return {
    drawing,
    attach: () => nothingToDetach,
    setStatus: view.setStatus,
    showNotice: view.showNotice,
    hideNotice: view.hideNotice,
    stop: () => {},
    destroy: view.destroy,
  };
}
