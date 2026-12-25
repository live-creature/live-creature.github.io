// Dymek z wiadomością (D-47, E20-09) — ten sam u osoby, która napisała, i u tej, do której pisała. Dymki czekają w kolejce:
// gdy jeden zgaśnie, w jego miejscu pojawia się następny. Dymek idzie za głową stworka (K-3 wersja 15) w klatkach jego sceny —
// własnej pętli nie ma (§4.4) — a gdy stworka nie widać, bo gość rysuje albo telefon prosi o obrót, staje u góry, bez
// ogonka. Niczego nie blokuje: stuknięcia i kreski przechodzą przez niego.

import { APP_CONFIG } from '../config/app-config.js';
import { speechBubbles, speechMs } from '../utils/speech.js';
import { createBubblePlace, createOutline } from './speech-geometry.js';

const { maxWaiting, fadeMs, place, follow } = APP_CONFIG.speech;
const LONGEST_STEP_S = 0.1; // po przerwie w klatkach dymek dogania głowę, zamiast przeskoczyć
const REDRAW_PX = 0.5; // mniejszego ruchu ogonka nie widać

/** Krok w stronę celu: po czasie `slowness` zostaje ok. 1/3 drogi, niezależnie od liczby klatek na sekundę. */
const chase = (from, to, seconds, slowness) => from + (to - from) * (1 - Math.exp(-seconds / slowness));

/**
 * @param {{
 *   className: string,
 *   scene: HTMLElement,
 *   followHead: (listener: (head: import('../creature/head.js').HeadView) => void) => () => void,
 * }} options className — klasa, która kładzie warstwę dymka dokładnie na polu stworka; scene — to pole; followHead — położenie
 *   głowy w tym polu, co klatkę sceny
 * @returns {{ element: HTMLElement, say: (text: string) => void, refresh: () => void, destroy: () => void }}
 *   say — wiadomość do pokazania; refresh — stworek w widoku się pojawił albo zniknął
 */
export function createSpeechBubble({ className, scene, followHead }) {
  const element = document.createElement('div');
  element.className = `speech ${className}`;
  element.setAttribute('role', 'status');
  element.innerHTML = `
    <div class="speech__bubble" hidden>
      <svg class="speech__shape" aria-hidden="true"><path class="speech__halo" /><path class="speech__line" /></svg>
      <p class="speech__text" dir="auto"></p>
    </div>`;
  const bubble = element.querySelector('.speech__bubble');
  const paths = element.querySelectorAll('path');
  const line = element.querySelector('.speech__text');

  const waiting = [];
  const spot = createBubblePlace();
  const target = { x: 0, y: 0, tipX: 0, tipY: 0 };
  // Pola obiektu, a nie zmienne: ułamek zapisany do zmiennej z domknięcia to w V8 nowy obiekt w każdej klatce (§4.4).
  const shown = { x: 0, y: 0, tipX: NaN, tipY: NaN, at: 0, width: 0, height: 0 };
  let outline = null;
  let seed = 0;
  let isPlaced = false; // dymek zna już swoje miejsce: następne dogania, a do pierwszego przeskakuje
  let stopFollowing = () => {};
  let timer = 0;
  let isHolding = false; // dymek wisi i odlicza swój czas

  function move(x, y, tipX, tipY) {
    shown.x = x;
    shown.y = y;
    bubble.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
    const nearX = tipX - x;
    const nearY = tipY - y;
    if (Math.abs(nearX - shown.tipX) < REDRAW_PX && Math.abs(nearY - shown.tipY) < REDRAW_PX) return;
    shown.tipX = nearX;
    shown.tipY = nearY;
    const d = outline(nearX, nearY);
    for (let i = 0; i < paths.length; i += 1) paths[i].setAttribute('d', d);
  }

  function onHead(head) {
    const now = performance.now();
    const seconds = isPlaced ? Math.min((now - shown.at) / 1000, LONGEST_STEP_S) : 0;
    spot.find(head, shown.width, shown.height, seconds, target);
    if (isPlaced) {
      target.x = chase(shown.x, target.x, seconds, follow.sideS);
      target.y = chase(shown.y, target.y, seconds, target.y < shown.y ? follow.riseS : follow.fallS);
    }
    shown.at = now;
    isPlaced = true;
    move(target.x, target.y, target.tipX, target.tipY);
  }

  /** Mierzy tekst i stawia dymek od nowa: za głową, jeśli stworka widać, albo u góry pola. */
  function settle() {
    stopFollowing();
    const isSceneSeen = scene.getClientRects().length > 0 && getComputedStyle(scene).visibility === 'visible';
    bubble.classList.toggle('speech__bubble--top', !isSceneSeen);
    // Tekst łamany w równe wiersze zostawia obok nich puste miejsce, więc dymek dostaje szerokość samych wierszy.
    line.style.width = '';
    const words = document.createRange();
    words.selectNodeContents(line);
    line.style.width = `${Math.ceil(words.getBoundingClientRect().width)}px`;
    shown.width = bubble.offsetWidth;
    shown.height = bubble.offsetHeight;
    shown.tipX = NaN;
    outline = createOutline(shown.width, shown.height, seed);
    isPlaced = false;
    spot.renew();
    if (isSceneSeen) {
      stopFollowing = followHead(onHead);
    } else {
      stopFollowing = () => {};
      // Kartka w poziomie jest niska, więc na środku dymek zasłaniałby głowę rysunku, a w lewym rogu stoi zdanie na kartce
      // (sheet.css) — zostaje prawy.
      const room = element.clientWidth - shown.width;
      const isWide = element.clientWidth > element.clientHeight;
      move(isWide ? room - place.edge : room / 2, place.edge, NaN, NaN);
    }
  }

  function hold() {
    clearTimeout(timer);
    isHolding = true;
    // Czas liczy się tylko wtedy, gdy stronę widać: kto wróci do karty, dostaje dymek od początku.
    if (!document.hidden) timer = setTimeout(fade, speechMs(line.textContent));
  }

  function fade() {
    isHolding = false;
    bubble.classList.remove('speech__bubble--shown');
    timer = setTimeout(showNext, fadeMs);
  }

  function showNext() {
    timer = 0;
    line.textContent = waiting.shift() ?? '';
    bubble.hidden = line.textContent === '';
    if (bubble.hidden) {
      stopFollowing();
      spot.forget();
      return;
    }
    seed += 1;
    settle();
    bubble.classList.add('speech__bubble--shown');
    hold();
  }

  const refresh = () => {
    if (!bubble.hidden) settle();
  };
  const onVisibility = () => {
    if (isHolding) hold();
  };
  window.addEventListener('resize', refresh);
  document.addEventListener('visibilitychange', onVisibility);

  return {
    element,
    say(text) {
      waiting.push(...speechBubbles(text).slice(0, maxWaiting - waiting.length));
      if (bubble.hidden && waiting.length > 0) showNext();
    },
    refresh,
    destroy() {
      clearTimeout(timer);
      stopFollowing();
      window.removeEventListener('resize', refresh);
      document.removeEventListener('visibilitychange', onVisibility);
      element.remove();
    },
  };
}
