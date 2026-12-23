// Ekran walki Pojedynku (E16-03): arena na cały ekran, a na niej paski życia i energii, wynik z zegarem, napisy rund,
// odliczanie i sterowanie — na telefonie pad (D-39), na komputerze dwa przyciski obok myszy. Telefon trzymany pionowo
// pokazuje zamiast areny prośbę o obrót (D-36).
// Widok nie zna walki (§3.3): dostaje stan meczu z K-6 jako dane i co klatkę liczby do pasków, a scenę i wejście
// podpina do jego elementów tryb. Zawodnik numer 0 stoi z lewej, więc jego pasek też; „You” jest przy tym, którym steruje
// ta strona. Style: styles/arena.css.

import { t } from '../i18n/i18n.js';
import { createConfirmDialog } from './confirm-dialog.js';
import { createMuteButton } from './mute-button.js';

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

const bar = (className, label) =>
  `<div class="fight__bar ${className}" role="meter" aria-label="${label}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="100"><div class="fight__fill"></div></div>`;

/**
 * @param {HTMLElement} container
 * @param {{
 *   player: 0 | 1,
 *   foe: 'bot' | 'player',
 *   colors: ReadonlyArray<string>,
 *   chargeS: number,
 *   touch: boolean,
 *   canMute: boolean,
 *   onMute: (muted: boolean) => void,
 *   onAgain: () => void,
 *   onExit: () => void,
 * }} options player — numer zawodnika, którym steruje ta strona; foe — czy przeciwnikiem jest bot, czy drugi gracz;
 *   colors — kolory zawodników, jak na arenie; chargeS — ile trwa pełne ładowanie skoku i szarży; touch — sterowanie padem;
 *   onAgain — „Jeszcze raz” po meczu; onExit — wyjście, w trakcie meczu po potwierdzeniu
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
export function createFightView(container, { player, foe, colors, chargeS, touch, canMute, onMute, onAgain, onExit }) {
  const view = document.createElement('section');
  view.className = `fight ${touch ? 'fight--touch' : 'fight--mouse'}`;
  view.setAttribute('aria-label', t('fight.view'));
  view.tabIndex = -1;
  const foeName = t(FOES[foe]);
  const playerPanel = (index) => `
      <div class="fight__player ${index === 1 ? 'fight__player--right' : ''}">
        <span class="fight__name"></span>
        ${bar('fight__bar--life', t(index === player ? 'fight.yourLife' : 'fight.foeLife'))}
        ${index === player ? bar('fight__bar--energy', t('fight.energy')) : ''}
      </div>`;
  // Napisy ze słownika (D-33) to czysty tekst bez znaczników, więc wolno je wpisać w szablon.
  view.innerHTML = `
    <div class="fight__scene" role="img" aria-label="${t('fight.arena')}"></div>
    <div class="pad ${touch ? 'pad--touch' : 'pad--mouse'}">
      <div class="pad__stick" role="img" aria-label="${t('fight.stick')}"><div class="pad__base"><div class="pad__knob"></div></div></div>
      <div class="pad__buttons">
        <button type="button" class="pad__button pad__button--guard">${t('fight.guard')}</button>
        <button type="button" class="pad__button pad__button--dash">${t('fight.dash')}</button>
        <button type="button" class="pad__button pad__button--jump">${t('fight.jump')}</button>
      </div>
    </div>
    <div class="fight__hud">
      <button type="button" class="button fight__tool fight__exit" aria-label="${t('fight.exit')}" title="${t('fight.exit')}">
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
      </button>
      ${playerPanel(0)}
      <div class="fight__score"><span class="fight__wins">0 : 0</span><span class="fight__clock" aria-hidden="true"></span></div>
      ${playerPanel(1)}
    </div>
    <p class="fight__message" role="status"></p>
    <div class="fight__over" hidden>
      <button type="button" class="button button--primary fight__again">${t('fight.again')}</button>
      <button type="button" class="button fight__leave">${t('fight.leave')}</button>
    </div>
    <div class="fight__rotate">
      <svg viewBox="0 0 48 48" width="72" height="72" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <rect x="8" y="6" width="16" height="28" rx="3" /><path d="M30 12a14 14 0 0 1 10 14M36 24l4 3 3-4" /><rect x="16" y="30" width="28" height="14" rx="3" stroke-dasharray="3 4" />
      </svg>
      <p>${t('fight.rotate')}</p>
      <button type="button" class="button fight__leave">${t('fight.leave')}</button>
    </div>`;
  const find = (selector) => view.querySelector(selector);
  const panels = [...view.querySelectorAll('.fight__player')];
  panels.forEach((panel, index) => {
    panel.style.setProperty('--player', colors[index]);
    panel.querySelector('.fight__name').textContent = index === player ? t('fight.you') : foeName;
  });
  const showLives = panels.map((panel) => createBar(panel.querySelector('.fight__bar--life')));
  const showEnergy = createBar(find('.fight__bar--energy'));
  const [guardButton, dashButton, jumpButton] = view.querySelectorAll('.pad__button');
  find('.pad').style.setProperty('--charge-s', `${chargeS}s`);
  const wins = find('.fight__wins');
  const clock = find('.fight__clock');
  const message = find('.fight__message');
  const over = find('.fight__over');
  const again = find('.fight__again');

  const mute = canMute ? createMuteButton({ className: 'fight__tool', onToggle: onMute }) : null;
  if (mute) find('.fight__hud').append(mute.element);
  container.append(view);

  const dialog = createConfirmDialog(view, { title: t('fight.exitTitle'), message: t('fight.exitText'), confirmLabel: t('fight.leave') });
  const portrait = window.matchMedia('(orientation: portrait)');
  let isAsking = false;
  let isPaused = false;
  let phase = 'ready';
  async function askExit() {
    if (phase === 'over') return onExit(); // wynik już jest, nie ma czego stracić
    isAsking = true;
    const isSure = await dialog.ask();
    isAsking = false;
    if (isSure) onExit();
  }
  find('.fight__exit').addEventListener('click', askExit);
  for (const button of view.querySelectorAll('.fight__leave')) button.addEventListener('click', askExit);
  again.addEventListener('click', onAgain);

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
    const nameOf = (index) => (index === player ? t('fight.you') : foeName);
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
      wins.textContent = state.wins.join(' : ');
      clock.classList.toggle('fight__clock--overtime', state.overtime);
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
      clock.textContent = String(seconds);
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
      dialog.destroy();
      mute?.destroy();
      view.remove();
    },
  };
}
