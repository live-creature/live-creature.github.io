// Wiadomość do drugiej osoby (D-47, E20-09): jak tekst z okienka staje się dymkami. Każda linia to osobny dymek, a linia
// dłuższa niż dymek przechodzi w następny w przerwie między słowami. Siecią idzie sam tekst (K-2 `say`), a obie strony
// dzielą go tą samą funkcją, więc widzą te same dymki przez ten sam czas.

import { APP_CONFIG } from '../config/app-config.js';

const { maxLength, bubbleLength, hold } = APP_CONFIG.speech;

const NEW_LINE = /\r\n?|[\u0085\u2028\u2029]/g;
// Nie widać ich, a psują tekst drugiej osobie: znaki sterujące i odwracające kierunek pisma.
const HIDDEN = /[\u0000-\u0008\u000e-\u001f\u007f-\u009f\u200e\u200f\u202a-\u202e\u2066-\u2069]/g;
// O tyle znaków dalej od środka linii opłaca się ją przełamać po całym zdaniu albo po przecinku.
const SENTENCE_BONUS = 25;
const COMMA_BONUS = 10;

/** Początek tekstu o najwyżej `length` znakach, który nie przecina emoji zapisanego dwoma znakami. */
function headOf(text, length) {
  const last = text.charCodeAt(length - 1);
  const isCutInHalf = text.length > length && last >= 0xd800 && last <= 0xdbff;
  return text.slice(0, isCutInHalf ? length - 1 : length);
}

/**
 * Tekst wiadomości bez śmieci: linie bez spacji na brzegach, bez pustych i bez znaków, których nie widać, najwyżej
 * `maxLength` znaków.
 * @param {string} text
 * @returns {string} pusty, gdy nie zostało nic do pokazania
 */
export function cleanSpeech(text) {
  const lines = text
    .replace(NEW_LINE, '\n')
    .replace(HIDDEN, '')
    .replace(/[^\S\n]+/g, ' ')
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '');
  return headOf(lines.join('\n'), maxLength).trimEnd();
}

/** Ile znaków linii dłuższej niż dymek zostaje w tym dymku: kawałki mają być podobnej długości i kończyć się na słowie. */
function breakAt(line) {
  const goal = line.length / Math.ceil(line.length / bubbleLength);
  let best = 0;
  let bestCost = Infinity;
  for (let i = line.indexOf(' '); i !== -1 && i <= bubbleLength; i = line.indexOf(' ', i + 1)) {
    const before = line[i - 1];
    const bonus = '.!?…'.includes(before) ? SENTENCE_BONUS : ',;:'.includes(before) ? COMMA_BONUS : 0;
    const cost = Math.abs(i - goal) - bonus;
    if (cost < bestCost) {
      best = i;
      bestCost = cost;
    }
  }
  return best > 0 ? best : headOf(line, bubbleLength).length; // jedno słowo dłuższe niż dymek
}

/**
 * Dymki wiadomości, po kolei.
 * @param {string} text
 * @returns {string[]} pusta lista, gdy nie ma czego pokazać
 */
export function speechBubbles(text) {
  const bubbles = [];
  for (const line of cleanSpeech(text).split('\n')) {
    let rest = line;
    while (rest.length > bubbleLength) {
      const end = breakAt(rest);
      bubbles.push(rest.slice(0, end));
      rest = rest.slice(end).trimStart();
    }
    if (rest !== '') bubbles.push(rest);
  }
  return bubbles;
}

/** Jak długo wisi dymek z tym tekstem (ms). @param {string} bubble */
export function speechMs(bubble) {
  return Math.min(hold.maxMs, Math.max(hold.minMs, hold.baseMs + hold.perCharMs * bubble.length));
}
