// Kod pokoju: losowanie, walidacja, odczyt z tego, co wpisał lub wkleił gość, i zapis w adresie
// strony (`?room=KOD`) razem z podpowiedzią trybu pokoju (`&mode=play`, E10-03). Czysta logika bez DOM
// i bez sieci — tego samego adresu używa wejście gościa (app.js) i link udostępniany przez hosta (E3-05).
// Długość i alfabet kodu: APP_CONFIG.room.

import { APP_CONFIG } from '../config/app-config.js';
import { randomString } from '../utils/random.js';

const ROOM_PARAM = 'room';
// Podpowiedź trybu w linku: gość od razu buduje ekran trybu hosta, zamiast czekać na powitanie. To tylko
// podpowiedź — źródłem prawdy jest tryb z `welcome` (K-2), a o tym, czy tryb jest znany, decyduje aplikacja.
const MODE_PARAM = 'mode';
const { codeLength, codeAlphabet } = APP_CONFIG.room;

// Link wklejony zamiast kodu — sam albo w zdaniu z komunikatora: parametr od „?” lub „&”
// do pierwszej spacji, „&” lub „#”.
const ROOM_PARAM_IN_TEXT = new RegExp(`[?&]${ROOM_PARAM}=[^\\s&#]*`);

/**
 * Losuje kod pokoju z alfabetu bez mylących się znaków.
 * @param {(size: number) => number} [pick] źródło losowości (randomString); domyślnie `crypto`
 */
export function generateRoomCode(pick) {
  return randomString(codeAlphabet, codeLength, pick);
}

/**
 * Czy to poprawny kod pokoju: właściwa długość i tylko znaki alfabetu. Sprawdza kod już
 * ujednolicony (normalizeRoomCode, roomCodeFromInput) — małe litery nie przechodzą.
 * @param {unknown} code
 */
export function isValidRoomCode(code) {
  return (
    typeof code === 'string' &&
    code.length === codeLength &&
    [...code].every((char) => codeAlphabet.includes(char))
  );
}

/**
 * Ujednolica kod wpisany przez człowieka: bez spacji, wielkie litery.
 * @param {string | null | undefined} raw
 */
export function normalizeRoomCode(raw) {
  return (raw ?? '').replace(/\s+/g, '').toUpperCase();
}

/**
 * Kod z pola na ekranie startowym: wpisany ręcznie albo wklejony jako cały link (`…?room=KOD`).
 * Wynik jest ujednolicony, ale niesprawdzony — poprawność ocenia isValidRoomCode.
 * @param {string | null | undefined} raw
 */
export function roomCodeFromInput(raw) {
  const text = raw ?? '';
  const param = text.match(ROOM_PARAM_IN_TEXT);
  return param ? roomCodeFromSearch(param[0]) : normalizeRoomCode(text);
}

/**
 * Kod pokoju z części `?…` adresu; pusty napis, gdy adresu gościa w nim nie ma.
 * @param {string} search
 */
export function roomCodeFromSearch(search) {
  return normalizeRoomCode(new URLSearchParams(search).get(ROOM_PARAM));
}

/**
 * Podpowiedź trybu pokoju z części `?…` adresu, małymi literami; pusty napis, gdy jej nie ma.
 * Niesprawdzona — tryb ocenia aplikacja, która zna swoje tryby.
 * @param {string} search
 */
export function roomModeFromSearch(search) {
  return (new URLSearchParams(search).get(MODE_PARAM) ?? '').trim().toLowerCase();
}

/**
 * Część `?…` adresu widoku gościa dla kodu — ta sama dla linku i dla kodu wpisanego ręcznie (wtedy bez trybu).
 * @param {string} roomCode
 * @param {string} [mode] tryb pokoju jako podpowiedź dla gościa
 */
export function guestSearch(roomCode, mode) {
  const params = new URLSearchParams({ [ROOM_PARAM]: normalizeRoomCode(roomCode) });
  if (mode) params.set(MODE_PARAM, mode);
  return `?${params}`;
}

/**
 * Pełny link dla gościa: adres strony hosta z `?room=KOD` (i trybem pokoju) zamiast jego parametrów i bez `#…`.
 * Wynik `URL.href` jest zawsze ASCII (reszta zakodowana procentowo), więc nadaje się wprost do QR.
 * @param {string} roomCode
 * @param {string} pageUrl adres strony hosta
 * @param {string} [mode] tryb pokoju jako podpowiedź dla gościa
 */
export function guestUrl(roomCode, pageUrl, mode) {
  return new URL(guestSearch(roomCode, mode), pageUrl).href;
}
