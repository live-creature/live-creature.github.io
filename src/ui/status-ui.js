// Stan połączenia i komunikaty o nim: kropka w kolorze stanu z krótkim opisem (inny dla hosta i gościa)
// oraz komunikat z wyjaśnieniem i przyciskami, gdy połączenie się nie udało. Pokazuje wyłącznie to,
// co mu się poda — o stanie decyduje sieć (network.js), a o tym, co robią przyciski, app.js.

import { t } from '../i18n/i18n.js';
import { logger } from '../utils/logger.js';

export const STATUS_STATES = Object.freeze([
  'idle',
  'waiting',
  'connecting',
  'connected',
  'reconnecting',
  'disconnected',
  'error',
]);

// Opisy stanów — klucze słownika (D-33); napis powstaje przy pokazaniu, więc idzie za bieżącym językiem.
const LABELS = Object.freeze({
  host: {
    idle: 'status.host.idle',
    waiting: 'status.host.waiting',
    connecting: 'status.host.connecting',
    connected: 'status.host.connected',
    reconnecting: 'status.host.reconnecting',
    disconnected: 'status.host.disconnected',
    error: 'status.host.error',
  },
  guest: {
    idle: 'status.guest.idle',
    waiting: 'status.guest.waiting',
    connecting: 'status.guest.connecting',
    connected: 'status.guest.connected',
    // Po zerwaniu gość łączy się sam (network.js) — rysuje dalej, a host dostanie rysunek po połączeniu.
    reconnecting: 'status.guest.reconnecting',
    disconnected: 'status.guest.disconnected',
    error: 'status.guest.error',
  },
});

/**
 * @param {'host' | 'guest'} role
 * @param {string} state
 */
export function statusLabel(role, state) {
  const labels = LABELS[role];
  if (!labels || !Object.hasOwn(labels, state)) throw new Error(`Nieznany stan „${state}” dla roli „${role}”`);
  return t(labels[state]);
}

// Kroki łączenia gościa (network.js, zdarzenie `step`): w stanie `connecting` napis mówi, na co gość czeka —
// przy długim łączeniu widać, który krok się dłuży, a każdy ma własny limit i komunikat (E9-03). Najwyżej
// 22 znaki: tyle mieści pasek gościa przy 360 px (scenariusz connect-limits.json sprawdza ucięcie).
const GUEST_STEPS = Object.freeze({
  server: 'status.step.server',
  answer: 'status.step.answer',
  path: 'status.step.path',
  greeting: 'status.step.greeting',
});

/**
 * Krok łączenia gościa słowami; nieznany krok — pusty napis (wskaźnik zostaje przy opisie stanu).
 * @param {string} step krok z network.js (`ConnectStep`)
 */
export function stepLabel(step) {
  return Object.hasOwn(GUEST_STEPS, step) ? t(GUEST_STEPS[step]) : '';
}

/**
 * Droga połączenia słowami dla trybu diagnostycznego (E9-03): czy połączenie idzie bezpośrednio, czy przez
 * przekaźnik — na telefonie nie widać konsoli, więc test w prawdziwej sieci (§6.3) czyta to z ekranu.
 * Krótko, bo stoi w miejscu opisu stanu: dłuższy napis („Connected · via relay (UDP)”) ucina się
 * w pasku gościa przy 360 px i w panelu hosta (scenariusz relay.json).
 * @param {{ kind: string, protocol?: string | null }} route droga z network.js (zdarzenie `route`)
 */
export function routeLabel(route) {
  const base = t(route?.kind === 'relay' ? 'status.route.relay' : 'status.route.direct');
  return route?.protocol ? `${base} · ${String(route.protocol).toUpperCase()}` : base;
}

/**
 * Napis wskaźnika zamiast opisu stanu (E9-03) — jedna decyzja dla każdego ekranu z połączeniem: w stanie
 * `connecting` krok, na który gość czeka; w stanie `connected` i tylko w trybie diagnostycznym — droga połączenia.
 * Pusty — wskaźnik pokazuje opis stanu. Ekran kasuje krok i drogę przy każdej zmianie stanu, bo następna sesja
 * przynosi własne.
 * @param {{ state: string, step?: string | null, route?: { kind: string, protocol?: string | null } | null, debug?: boolean }} status
 */
export function connectionStatusLabel({ state, step = null, route = null, debug = false }) {
  if (state === 'connecting' && step) return stepLabel(step);
  if (state === 'connected' && debug && route) return routeLabel(route);
  return '';
}

/**
 * @param {'host' | 'guest'} role
 * @returns {{ element: HTMLElement, set: (state: string, label?: string) => void }}
 *   label — napis zamiast opisu stanu (droga połączenia w trybie diagnostycznym); kolor kropki i `data-state`
 *   zostają ze stanu. Pusty — opis stanu.
 */
export function createStatusIndicator(role) {
  const element = document.createElement('div');
  element.className = 'status';
  // role="status": czytnik ekranu odczyta zmianę stanu bez przerywania użytkownikowi
  element.setAttribute('role', 'status');
  element.innerHTML = '<span class="status__dot" aria-hidden="true"></span><span class="status__text"></span>';
  const text = element.querySelector('.status__text');

  function set(state, label = '') {
    // Nieznany stan (np. nowy stan sieci bez opisu) nie może zostawić na ekranie starego „Połączono”:
    // wskaźnik pokazuje błąd (bez podanego napisu), a pomyłka trafia do loggera.
    const shown = STATUS_STATES.includes(state) ? state : 'error';
    if (shown !== state) logger.error('status', `Nieznany stan „${state}” — pokazuję błąd`);
    text.textContent = label && shown === state ? label : statusLabel(role, shown);
    element.dataset.state = shown;
  }

  set('idle');
  return { element, set };
}

/** Działania, które komunikat może zaproponować, z kluczem podpisu w słowniku; co robią, podaje wywołujący (app.js). */
export const NOTICE_ACTIONS = Object.freeze({
  retry: 'action.retry',
  reconnect: 'action.reconnect',
  'change-code': 'action.change-code',
  reload: 'action.reload',
});

// Komunikaty dla kodów błędów z network.js (i stanu `disconnected`): co się stało, co można zrobić
// i które działania mają sens — pierwsze jest główne. Najpierw wersja dla roli, potem wspólna;
// nieznany kod dostaje komunikat `internal`.
// Tytuł i treść to klucze słownika (en.js: notice.<kod>.title i .text).
const NOTICES = Object.freeze({
  common: {
    signaling: { title: 'notice.signaling.title', text: 'notice.signaling.text', actions: ['retry'] },
    library: { title: 'notice.library.title', text: 'notice.library.text', actions: ['reload'] },
    unsupported: { title: 'notice.unsupported.title', text: 'notice.unsupported.text', actions: [] },
    // Host odpowiedział, a drogi nie ma ani bezpośrednio, ani przez przekaźnik (D-29) — sieć blokuje też jego port.
    'p2p-failed': { title: 'notice.p2p-failed.title', text: 'notice.p2p-failed.text', actions: ['retry'] },
    protocol: { title: 'notice.protocol.title', text: 'notice.protocol.text', actions: ['reload'] },
    // Moduł trybu (Pojedynek, import() w app.js — E10-05) się nie wczytał: sieć albo wdrożenie w trakcie.
    'mode-load': { title: 'notice.mode-load.title', text: 'notice.mode-load.text', actions: ['reload'] },
    internal: { title: 'notice.internal.title', text: 'notice.internal.text', actions: ['retry'] },
  },
  host: {
    // Host mówi o pokoju, który nie powstał — gość o połączeniu z pokojem.
    signaling: { title: 'notice.host-signaling.title', text: 'notice.host-signaling.text', actions: ['retry'] },
    'room-code-taken': { title: 'notice.room-code-taken.title', text: 'notice.room-code-taken.text', actions: ['retry'] },
  },
  guest: {
    'invalid-code': { title: 'notice.invalid-code.title', text: 'notice.invalid-code.text', actions: ['change-code'] },
    'room-not-found': {
      title: 'notice.room-not-found.title',
      text: 'notice.room-not-found.text',
      actions: ['retry', 'change-code'],
    },
    'room-busy': { title: 'notice.room-busy.title', text: 'notice.room-busy.text', actions: ['retry', 'change-code'] },
    // Pokój jest na serwerze, ale strona hosta milczy — to nie sieć gościa, więc podpowiedź dotyczy hosta.
    'no-answer': { title: 'notice.no-answer.title', text: 'notice.no-answer.text', actions: ['retry'] },
    handshake: { title: 'notice.handshake.title', text: 'notice.handshake.text', actions: ['retry'] },
    'room-closed': { title: 'notice.room-closed.title', text: 'notice.room-closed.text', actions: ['change-code'] },
    // Koniec serii prób bez pokoju na serwerze: zamknięta karta hosta albo host bez internetu — tego strona
    // nie odróżni, więc gość może jeszcze spróbować albo wpisać nowy kod.
    'room-gone': { title: 'notice.room-gone.title', text: 'notice.room-gone.text', actions: ['reconnect', 'change-code'] },
    disconnected: { title: 'notice.disconnected.title', text: 'notice.disconnected.text', actions: ['reconnect'] },
    // Host podał w powitaniu tryb pokoju, którego ta wersja aplikacji nie zna (E10-03) — zwykle starsza strona
    // gościa, więc pomaga odświeżenie (nowa wersja); kod jest dobry, więc „Wpisz inny kod” nie ma sensu.
    'unknown-mode': { title: 'notice.unknown-mode.title', text: 'notice.unknown-mode.text', actions: ['reload'] },
  },
});

/**
 * Komunikat dla kodu błędu połączenia, z przyciskami gotowymi dla createNotice().show().
 * @param {'host' | 'guest'} role
 * @param {string} code kod błędu z network.js albo `disconnected`
 * @param {Partial<Record<keyof typeof NOTICE_ACTIONS, () => void>>} [handlers] co robią działania;
 *   działanie bez obsługi nie dostaje przycisku
 * @returns {{ title: string, text: string, actions: Array<{ label: string, onSelect: () => void, primary: boolean }> }}
 */
export function connectionNotice(role, code, handlers = {}) {
  const own = NOTICES[role];
  if (!own) throw new Error(`Nieznana rola „${role}”`);
  let notice;
  if (typeof code === 'string' && Object.hasOwn(own, code)) notice = own[code];
  else if (typeof code === 'string' && Object.hasOwn(NOTICES.common, code)) notice = NOTICES.common[code];
  else {
    logger.warn('status', `Brak komunikatu dla „${code}” — pokazuję ogólny.`);
    notice = NOTICES.common.internal;
  }
  const actions = notice.actions
    .filter((key) => typeof handlers[key] === 'function')
    .map((key, index) => ({ label: t(NOTICE_ACTIONS[key]), onSelect: handlers[key], primary: index === 0 }));
  return { title: t(notice.title), text: t(notice.text), actions };
}

/**
 * Komunikat z przyciskami (np. „Spróbuj ponownie”). Ukryty, dopóki ktoś go nie pokaże.
 * @returns {{
 *   element: HTMLElement,
 *   show: (notice: { title: string, text: string,
 *     actions?: Array<{ label: string, onSelect: () => void, primary?: boolean }> }) => void,
 *   hide: () => void,
 * }}
 */
export function createNotice() {
  const element = document.createElement('div');
  element.className = 'notice';
  // role="alert": czytnik ekranu odczyta komunikat od razu, bo zmienia on to, co użytkownik może zrobić.
  element.setAttribute('role', 'alert');
  element.hidden = true;
  element.innerHTML = `
    <p class="notice__title"></p>
    <p class="notice__text"></p>
    <div class="notice__actions"></div>`;
  const title = element.querySelector('.notice__title');
  const text = element.querySelector('.notice__text');
  const actionsRow = element.querySelector('.notice__actions');
  let actions = [];

  // Jeden nasłuchiwacz na cały komunikat: przyciski powstają przy każdym pokazaniu od nowa.
  element.addEventListener('click', (event) => {
    const index = event.target.closest('button')?.dataset.action;
    if (index !== undefined) actions[Number(index)]?.onSelect();
  });

  return {
    element,
    show(notice) {
      title.textContent = notice.title;
      text.textContent = notice.text;
      actions = notice.actions ?? [];
      actionsRow.replaceChildren(
        ...actions.map((action, index) => {
          const button = document.createElement('button');
          button.type = 'button';
          button.className = `button button--small${action.primary ? ' button--primary' : ''}`;
          button.dataset.action = String(index);
          button.textContent = action.label;
          return button;
        }),
      );
      actionsRow.hidden = actions.length === 0;
      element.hidden = false;
    },
    hide() {
      element.hidden = true;
      actions = [];
      actionsRow.replaceChildren();
    },
  };
}
