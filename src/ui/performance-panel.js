// Odczyt miernika na ekranie w trybie `?debug` (E19-01). Telefon nie pokazuje konsoli, więc klatki i ruch w sieci widać
// w pasku przy dolnej krawędzi, a stuknięcie kopiuje raport do wklejenia tam, gdzie ktoś go przeczyta. Moduł wczytuje
// app.js dopiero w tym trybie, więc zwykły użytkownik go nie pobiera. Raport nie zawiera kodu pokoju ani adresu strony.
// Wygląd i miejsce na ekranie: styles/base.css.

import { APP_CONFIG } from '../config/app-config.js';
import { t } from '../i18n/i18n.js';
import { performanceMeter } from '../utils/performance.js';
import { copyText } from './clipboard.js';

const { panelRefreshMs, panelWindowMs, reportWindowMs } = APP_CONFIG.performance;
const { copyFeedbackMs } = APP_CONFIG.room;

const NOTHING = '–';
const kibibytes = (bytes) => (bytes / 1024).toFixed(1);

/**
 * Liczby do paska jako napisy. Czas kodu to p95, a nie mediana: zderzenie albo cięcie gumki trwa kilka klatek na sekundę
 * i w medianie by zniknęło.
 * @param {import('../utils/performance.js').PerformanceReport} report
 * @returns {{ fps: string, work: string, out: string, in: string }} kreska — nie było czego mierzyć: bez pętli animacji
 *   nie ma klatek na sekundę, a bez żadnego rysowania także czasu kodu
 */
export function readingOf({ frames, out, in: incoming }) {
  return {
    fps: frames === null || frames.perSecond === null ? NOTHING : String(Math.round(frames.perSecond)),
    work: frames === null ? NOTHING : frames.work.p95.toFixed(1),
    out: kibibytes(out.bytesPerSecond),
    in: kibibytes(incoming.bytesPerSecond),
  };
}

/**
 * Raport do schowka: JSON, bo trafia do analizy, a nie na ekran. Trzy miejsca po przecinku wystarczą liczbom w
 * milisekundach i udziałom, a skracają tekst.
 * @param {Record<string, unknown>} parts
 */
export function reportText(parts) {
  return JSON.stringify(parts, (_, value) => (typeof value === 'number' ? Math.round(value * 1000) / 1000 : value));
}

/** Czego nie widać z liczb: na czym strona działa i w której wersji (dopisuje ją do adresu modułu mapa importów). */
const surroundings = () => ({
  version: new URL(import.meta.url).searchParams.get('v'),
  at: new Date().toISOString(),
  device: {
    agent: navigator.userAgent,
    cores: navigator.hardwareConcurrency,
    memoryGiB: navigator.deviceMemory, // tylko Chrome i Edge na stronie bezpiecznej
    screen: `${window.innerWidth}x${window.innerHeight}@${window.devicePixelRatio}`,
  },
});

/**
 * Pasek działa do końca życia strony, jak miernik, więc nie ma sprzątania.
 * @returns {HTMLElement} pasek do wstawienia w stronę
 */
export function createPerformancePanel() {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'performance-panel';
  const reading = document.createElement('span');
  const action = document.createElement('span');
  action.className = 'performance-panel__action';
  action.textContent = t('debug.copy');
  button.append(reading, action);

  const refresh = () => {
    reading.textContent = t('debug.reading', readingOf(performanceMeter.report(panelWindowMs)));
  };
  refresh();
  setInterval(refresh, panelRefreshMs);

  let feedbackTimer = 0;
  button.addEventListener('click', async () => {
    const copied = await copyText(
      reportText({ ...surroundings(), recent: performanceMeter.report(reportWindowMs), whole: performanceMeter.report() }),
    );
    action.textContent = t(copied ? 'debug.copied' : 'debug.copyFailed');
    clearTimeout(feedbackTimer);
    feedbackTimer = setTimeout(() => {
      action.textContent = t('debug.copy');
    }, copyFeedbackMs);
  });
  // Stuknięcie w pasek nie zabiera fokusu grze: spacja albo Enter kopiowałyby wtedy raport zamiast sterować.
  button.addEventListener('mousedown', (event) => event.preventDefault());
  return button;
}
