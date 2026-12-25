// Ekran walki Pojedynku (E16-03): arena na cały ekran, a na niej nakładka z punktami tej areny (score-overlay.js), paski
// życia i energii, napisy rund, odliczanie i sterowanie — na telefonie pad (D-39), na komputerze dwa przyciski obok
// myszy. Na telefonie walka wchodzi na pełny ekran z blokadą poziomu, a trzymany pionowo pokazuje zamiast areny prośbę
// o obrót (D-36).
// Widok nie zna walki (§3.3): dostaje stan meczu z K-6 jako dane i co klatkę liczby do pasków, a scenę i wejście
// podpina do jego elementów tryb. Zawodnik numer 0 stoi z lewej, więc jego pasek też; „You” jest przy tym, którym steruje
// ta strona. Style: styles/arena.css.

import { APP_CONFIG } from '../config/app-config.js';
import { t } from '../i18n/i18n.js';
import { awaitCloseRequest } from './close-request.js';
import { createConfirmDialog } from './confirm-dialog.js';
import { createFullscreenButton } from './fullscreen-button.js';
import { createLandscape } from './landscape.js';
import { createMuteButton } from './mute-button.js';
import { createRotatePrompt } from './rotate-prompt.js';
import { createScoreOverlay } from './score-overlay.js';

// Ile widać napis, który nie czeka na zmianę stanu: „Fight!” i dogrywka.
const FLASH_MS = 1100;
// Kim jest przeciwnik → nazwa nad jego paskiem i w napisach rund.
const FOES = Object.freeze({ bot: 'fight.bot', player: 'fight.opponent' });

/** Pasek 0…1: styl i wartość dla czytnika ekranu zmieniają się tylko razem z liczbą (§4.4). */
function createBar(element) {
  const fill = element.firstElementChild;
  let shown = -1;
  let percent = -1;
  return (value) => {
    if (value === shown) return;
    shown = value;
    fill.style.transform = `scaleX(${value})`;
    const next = Math.round(100 * value);
    if (next === percent) return;
    percent = next;
    element.setAttribute('aria-valuenow', String(percent));
  };
}

/** Znak z kodu klawisza (event.code): „KeyS” to S. */
const keyName = (code) => code.replace(/^(Key|Digit)/, '');

/**
 * Przycisk walki. Na komputerze stoi na nim klawisz i to, co z nim zrobić, bo prawa ręka trzyma wtedy mysz, a w trakcie
 * walki nie ma czasu szukać instrukcji; na telefonie sama nazwa — tam działanie jest pod kciukiem.
 */
function padButton(name, label, key = null, hint = '') {
  const kind = `type="button" class="pad__button pad__button--${name}"`;
  if (key === null) return `<button ${kind}>${label}</button>`;
  return `
        <button ${kind} aria-keyshortcuts="${keyName(key)}">
          <kbd class="pad__key" aria-hidden="true">${keyName(key)}</kbd><span>${label} <small>${hint}</small></span>
        </button>`;
}

const bar = (className, label) =>
  `<div class="fight__bar ${className}" role="meter" aria-label="${label}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="100"><div class="fight__fill"></div></div>`;

/**
 * @param {HTMLElement} container
 * @param {{
 *   player: 0 | 1,
 *   foe: 'bot' | 'player',
 *   arena: import('../../tools/import-arena.mjs').ArenaPicture,
 *   winsNeeded: number,
 *   chargeS: number,
 *   touch: boolean,
 *   canMute: boolean,
 *   onMute: (muted: boolean) => void,
 *   onAgain: () => void,
 *   onExit: () => void,
 * }} options player — numer zawodnika, którym steruje ta strona; foe — czy przeciwnikiem jest bot, czy drugi gracz;
 *   arena — wygląd areny: papier, kadr i nakładka z punktami, a w niej kolory graczy; winsNeeded — ile wygranych rund
 *   daje mecz; chargeS — ile trwa pełne ładowanie skoku i szarży; touch — sterowanie padem; onAgain — „Jeszcze raz” po
 *   meczu; onExit — wyjście, w trakcie meczu po potwierdzeniu
 * @returns {{
 *   sceneMount: HTMLElement,
 *   controls: { stick: HTMLElement, base: HTMLElement, jumpButton: HTMLElement, dashButton: HTMLElement, guardButton: HTMLElement },
 *   showMatch: (state: import('../fight/match.js').MatchState) => void,
 *   showFrame: (lives: ReadonlyArray<number>, energy: number, dashWait: number, guardWait: number, timeLeft: number) => void,
 *   setPaused: (paused: boolean) => void,
 *   isCovered: () => boolean,
 *   setMuted: (muted: boolean) => void,
 *   focus: () => void,
 *   destroy: () => void,
 * }} sceneMount — miejsce na arenę; controls — elementy dla pada albo wejścia myszy; showMatch — po każdej zmianie stanu
 *   meczu; showFrame — raz na klatkę: życie obu 0…1, a własnego zawodnika energia i przerwy, i sekundy do dogrywki;
 *   setPaused — mecz stoi i czeka na drugiego gracza: mówi o tym napis zamiast stanu meczu, a po jego końcu — pod
 *   wynikiem, i „Jeszcze raz” wtedy nie działa, bo nie miałoby do kogo dojść;
 *   isCovered — areny teraz nie widać (pytanie o wyjście albo telefon w pionie), więc walka z botem może poczekać
 */
export function createFightView(container, { player, foe, arena, winsNeeded, chargeS, touch, canMute, onMute, onAgain, onExit }) {
  const view = document.createElement('section');
  view.className = `fight ${touch ? 'fight--touch' : 'fight--mouse'}`;
  view.setAttribute('aria-label', t('fight.view'));
  view.tabIndex = -1;
  view.dataset.arena = arena.name; // na której arenie toczy się mecz: losuje ją dopiero otwarcie
  view.style.setProperty('--paper', arena.paper);
  view.style.setProperty('--frame-width', arena.width);
  view.style.setProperty('--frame-height', arena.height);
  const foeName = t(FOES[foe]);
  const playerPanel = (index) => `
      <div class="fight__player ${index === 1 ? 'fight__player--right' : ''}">
        ${bar('fight__bar--life', t(index === player ? 'fight.yourLife' : 'fight.foeLife'))}
        ${index === player ? bar('fight__bar--energy', t('fight.energy')) : ''}
      </div>`;
  const keys = touch ? null : APP_CONFIG.fightKeys;
  // Napisy ze słownika (D-33) to czysty tekst bez znaczników, więc wolno je wpisać w szablon.
  view.innerHTML = `
    <div class="fight__scene" role="img" aria-label="${t('fight.arena')}"></div>
    <div class="pad ${touch ? 'pad--touch' : 'pad--mouse'}">
      <div class="pad__stick" role="img" aria-label="${t('fight.stick')}"><div class="pad__base"><div class="pad__knob"></div></div></div>
      <div class="pad__buttons">
        ${padButton('dash', t('fight.dash'), keys?.dash, t('fight.dashHint'))}
        ${padButton('guard', t('fight.guard'), keys?.guard, t('fight.guardHint'))}
        ${padButton('jump', t('fight.jump'))}
      </div>
    </div>
    <div class="fight__hud">
      <button type="button" class="button fight__tool fight__exit" aria-label="${t('fight.exit')}" title="${t('fight.exit')}">
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
      </button>
      ${playerPanel(0)}
      ${playerPanel(1)}
    </div>
    <p class="fight__message" role="status"></p>
    <div class="fight__over" hidden>
      <button type="button" class="button button--primary fight__again">${t('fight.again')}</button>
      <button type="button" class="button fight__leave">${t('fight.leave')}</button>
    </div>`;
  const find = (selector) => view.querySelector(selector);
  const panels = [...view.querySelectorAll('.fight__player')];
  const nameOf = (index) => (index === player ? t('fight.you') : foeName);
  const score = createScoreOverlay(arena, { names: [nameOf(0), nameOf(1)], rounds: winsNeeded });
  find('.fight__scene').after(score.element);
  view.style.setProperty('--score-room', score.room);
  const colors = arena.score.players.map(({ color }) => color);
  panels.forEach((panel, index) => panel.style.setProperty('--player', colors[index]));
  const showLives = panels.map((panel) => createBar(panel.querySelector('.fight__bar--life')));
  const showEnergy = createBar(find('.fight__bar--energy'));
  const [dashButton, guardButton, jumpButton] = view.querySelectorAll('.pad__button');
  find('.pad').style.setProperty('--charge-s', `${chargeS}s`);
  find('.pad').style.setProperty('--player', colors[player]); // ładowany przycisk wypełnia się kolorem gracza
  const message = find('.fight__message');
  const over = find('.fight__over');
  const again = find('.fight__again');

  // Na komputerze pełny ekran włącza przycisk pod wyciszeniem (E20-05), a na telefonie walka wchodzi na niego sama.
  const mute = canMute ? createMuteButton({ className: 'fight__tool', onToggle: onMute }) : null;
  const fullscreen = touch ? null : createFullscreenButton({ className: 'fight__tool' });
  const tools = document.createElement('div');
  tools.className = 'fight__tools';
  tools.append(...[mute, fullscreen].filter(Boolean).map(({ element }) => element));
  find('.fight__hud').append(tools);
  const landscape = createLandscape();
  if (touch) {
    const leave = document.createElement('button');
    leave.type = 'button';
    leave.className = 'button fight__leave';
    leave.textContent = t('fight.leave');
    view.append(createRotatePrompt({ className: 'fight__rotate', text: t('fight.rotate'), landscape, buttons: [leave] }));
  }
  container.append(view);

  const dialog = createConfirmDialog(view, { title: t('fight.exitTitle'), message: t('fight.exitText'), confirmLabel: t('fight.leave') });
  const portrait = window.matchMedia('(orientation: portrait)');
  let isAsking = false;
  let isPaused = false;
  let phase = 'ready';
  async function askExit() {
    if (phase === 'over') return onExit(); // wynik już jest, nie ma czego stracić
    stopAwaiting(); // otwarte okno samo przyjmuje Esc i „Wstecz”: to rezygnacja z wyjścia
    isAsking = true;
    const isSure = await dialog.ask();
    isAsking = false;
    if (isSure) onExit();
    else if (view.isConnected) stopAwaiting = awaitCloseRequest(askExit);
  }
  let stopAwaiting = awaitCloseRequest(askExit);
  find('.fight__exit').addEventListener('click', askExit);
  for (const button of view.querySelectorAll('.fight__leave')) button.addEventListener('click', askExit);
  again.addEventListener('click', onAgain);

  // Mecz otwarty wiadomością z sieci nie ma świeżego gestu, a „Wstecz” od krawędzi najpierw kończy pełny ekran: oba
  // przypadki naprawia następne dotknięcie pada albo areny. Przyciski u góry i okno wyjścia go nie włączają.
  if (touch) {
    landscape.enter();
    const onTouched = () => {
      if (!document.fullscreenElement) landscape.enter();
    };
    for (const selector of ['.fight__scene', '.pad']) {
      for (const type of ['pointerup', 'touchend']) find(selector).addEventListener(type, onTouched);
    }
  }

  let flash = 0;
  /** Napis na środku: duży i pod nim mały; hideAfterMs — znika sam, bez zmiany stanu meczu. */
  function say(big, small = '', hideAfterMs = 0) {
    clearTimeout(flash);
    message.textContent = big;
    if (small !== '') {
      const line = document.createElement('small');
      line.textContent = small;
      message.append(line);
    }
    if (hideAfterMs > 0) flash = setTimeout(() => say(''), hideAfterMs);
  }

  /** Mały napis pod wynikiem: na kogo czeka „Jeszcze raz”, a zanim ktoś je wybierze — punkty. Bot zawsze już czeka. */
  function rematchNews({ ready, wins: points }) {
    if (isPaused || ready[player]) return t('fight.waiting');
    return foe === 'player' && ready[1 - player] ? t('fight.rematch') : points.join(' : ');
  }

  function announce(state) {
    const { outcome, winner } = state;
    if (state.phase === 'countdown') say(String(state.count), t('fight.round', { number: state.round }));
    else if (state.count > 0) say(String(state.count), t('fight.resume'));
    else if (state.phase === 'round' && state.overtime) say(t('fight.overtime'), t('fight.overtimeText'), 2 * FLASH_MS);
    else if (state.phase === 'round') say(t('fight.go'), '', FLASH_MS);
    else if (state.phase === 'result') {
      if (outcome.winner === null) say(t('fight.draw'), t('fight.drawText'));
      else say(t(outcome.by === 'ko' ? 'fight.ko' : 'fight.ringout'), t('fight.roundTo', { name: nameOf(outcome.winner) }));
    } else if (state.phase === 'over') say(t(winner === player ? 'fight.won' : 'fight.lost'), rematchNews(state));
    else say('');
  }

  let latest = null; // ostatni stan meczu
  function showNews() {
    if (isPaused && phase !== 'over') say(t('fight.paused'), t('fight.waiting'));
    else if (latest !== null) announce(latest);
  }

  let shownClock = -1;
  const shownWaits = [-1, -1];
  return {
    sceneMount: find('.fight__scene'),
    controls: { stick: find('.pad__stick'), base: find('.pad__base'), jumpButton, dashButton, guardButton },
    showMatch(state) {
      const wasOver = phase === 'over';
      phase = state.phase;
      latest = state;
      showNews();
      score.showMatch(state);
      over.hidden = phase !== 'over';
      // Drugie „Jeszcze raz” nic by nie zmieniło; schowany przycisk oddaje fokus sąsiadowi.
      if (state.ready[player] && document.activeElement === again) find('.fight__over .fight__leave').focus();
      again.hidden = state.ready[player];
      if (phase === 'over' && !wasOver) again.focus();
      if (phase !== 'over' && wasOver) view.focus(); // przycisk z fokusem właśnie zniknął
    },
    showFrame(lives, energy, dashWait, guardWait, timeLeft) {
      showLives[0](lives[0]);
      showLives[1](lives[1]);
      showEnergy(energy);
      if (dashWait !== shownWaits[0]) dashButton.style.setProperty('--wait', String(dashWait));
      if (guardWait !== shownWaits[1]) guardButton.style.setProperty('--wait', String(guardWait));
      shownWaits[0] = dashWait;
      shownWaits[1] = guardWait;
      const seconds = Math.ceil(timeLeft);
      if (seconds === shownClock) return;
      shownClock = seconds;
      score.showClock(seconds);
    },
    setPaused(paused) {
      if (paused === isPaused) return;
      isPaused = paused;
      if (paused && document.activeElement === again) find('.fight__over .fight__leave').focus();
      again.disabled = paused;
      showNews();
    },
    isCovered: () => isAsking || (touch && portrait.matches),
    setMuted: (muted) => mute?.set(muted),
    focus: () => view.focus(),
    destroy() {
      clearTimeout(flash);
      stopAwaiting();
      dialog.destroy();
      mute?.destroy();
      fullscreen?.destroy(); // włączony przez gracza zostaje także w poczekalni
      landscape.release();
      view.remove();
    },
  };
}
