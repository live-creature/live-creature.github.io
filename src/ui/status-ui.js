// Stan połączenia i komunikaty o nim: kropka w kolorze stanu z krótkim opisem (inny dla hosta i gościa)
// oraz komunikat z wyjaśnieniem i przyciskami, gdy połączenie się nie udało. Pokazuje wyłącznie to,
// co mu się poda — o stanie decyduje sieć (network.js), a o tym, co robią przyciski, app.js.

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

const LABELS = Object.freeze({
  host: {
    idle: 'Przygotowuję pokój',
    waiting: 'Czekam na gościa',
    connecting: 'Gość się łączy…',
    connected: 'Gość połączony',
    reconnecting: 'Łączę ponownie…',
    disconnected: 'Rozłączono',
    error: 'Błąd połączenia',
  },
  guest: {
    idle: 'Przygotowuję połączenie',
    waiting: 'Czekam na hosta',
    connecting: 'Łączę z pokojem…',
    connected: 'Połączono',
    // Po zerwaniu gość łączy się sam (network.js) — rysuje dalej, a host dostanie rysunek po połączeniu.
    reconnecting: 'Łączę ponownie…',
    disconnected: 'Rozłączono',
    error: 'Nie udało się połączyć',
  },
});

/**
 * @param {'host' | 'guest'} role
 * @param {string} state
 */
export function statusLabel(role, state) {
  const labels = LABELS[role];
  if (!labels || !Object.hasOwn(labels, state)) throw new Error(`Nieznany stan „${state}” dla roli „${role}”`);
  return labels[state];
}

// Kroki łączenia gościa (network.js, zdarzenie `step`): w stanie `connecting` napis mówi, na co gość czeka —
// przy długim łączeniu widać, który krok się dłuży, a każdy ma własny limit i komunikat (E9-03). Najwyżej
// 22 znaki: tyle mieści pasek gościa przy 360 px (scenariusz connect-limits.json sprawdza ucięcie).
const GUEST_STEPS = Object.freeze({
  server: 'Łączę z serwerem…',
  answer: 'Czekam na hosta…',
  path: 'Szukam drogi do hosta…',
  greeting: 'Witam się z hostem…',
});

/**
 * Krok łączenia gościa słowami; nieznany krok — pusty napis (wskaźnik zostaje przy opisie stanu).
 * @param {string} step krok z network.js (`ConnectStep`)
 */
export function stepLabel(step) {
  return Object.hasOwn(GUEST_STEPS, step) ? GUEST_STEPS[step] : '';
}

/**
 * Droga połączenia słowami dla trybu diagnostycznego (E9-03): czy połączenie idzie bezpośrednio, czy przez
 * przekaźnik — na telefonie nie widać konsoli, więc test w prawdziwej sieci (§6.3) czyta to z ekranu.
 * Krótko, bo stoi w miejscu opisu stanu: dłuższy napis („Połączono · przez przekaźnik (UDP)”) ucina się
 * w pasku gościa przy 360 px i w panelu hosta (scenariusz relay.json).
 * @param {{ kind: string, protocol?: string | null }} route droga z network.js (zdarzenie `route`)
 */
export function routeLabel(route) {
  const base = route?.kind === 'relay' ? 'Przekaźnik' : 'Bezpośrednio';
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

/** Działania, które komunikat może zaproponować; co robią, podaje wywołujący (app.js). */
export const NOTICE_ACTIONS = Object.freeze({
  retry: 'Spróbuj ponownie',
  reconnect: 'Połącz ponownie',
  'change-code': 'Wpisz inny kod',
  reload: 'Odśwież stronę',
});

// Komunikaty dla kodów błędów z network.js (i stanu `disconnected`): co się stało, co można zrobić
// i które działania mają sens — pierwsze jest główne. Najpierw wersja dla roli, potem wspólna;
// nieznany kod dostaje komunikat `internal`.
const NOTICES = Object.freeze({
  common: {
    signaling: {
      title: 'Brak połączenia z serwerem',
      text: 'Sprawdź, czy masz internet, i spróbuj ponownie.',
      actions: ['retry'],
    },
    library: {
      title: 'Nie udało się wczytać połączenia',
      text: 'Odśwież stronę. Jeśli to nie pomoże, sprawdź internet.',
      actions: ['reload'],
    },
    unsupported: {
      title: 'Ta przeglądarka nie obsługuje połączeń',
      text: 'Otwórz stronę w aktualnym Chrome albo Edge.',
      actions: [],
    },
    // Host odpowiedział, a drogi nie ma ani bezpośrednio, ani przez przekaźnik (D-29) — sieć blokuje też jego port.
    'p2p-failed': {
      title: 'Sieć blokuje połączenie',
      text:
        'Host odpowiada, ale sieć nie przepuszcza połączenia — tak bywa w sieciach firmowych i szkolnych. ' +
        'Spróbujcie innej sieci po jednej ze stron, np. danych komórkowych zamiast Wi-Fi.',
      actions: ['retry'],
    },
    protocol: {
      title: 'Różne wersje aplikacji',
      text: 'Odśwież stronę na obu urządzeniach, żeby miały tę samą wersję.',
      actions: ['reload'],
    },
    internal: {
      title: 'Coś poszło nie tak',
      text: 'Spróbuj ponownie. Jeśli błąd wraca, odśwież stronę.',
      actions: ['retry'],
    },
  },
  host: {
    signaling: {
      title: 'Pokój nie powstał',
      text: 'Brak połączenia z serwerem. Sprawdź, czy masz internet, i spróbuj ponownie.',
      actions: ['retry'],
    },
    'room-code-taken': {
      title: 'Pokój nie powstał',
      text: 'Nie udało się zarezerwować kodu pokoju. Spróbuj ponownie.',
      actions: ['retry'],
    },
  },
  guest: {
    'invalid-code': {
      title: 'To nie jest kod pokoju',
      text: 'Kod ma 4 znaki — przepisz go z ekranu hosta.',
      actions: ['change-code'],
    },
    'room-not-found': {
      title: 'Nie ma takiego pokoju',
      text: 'Sprawdź kod na ekranie hosta. Jeśli host zamknął kartę, poproś o nowy kod.',
      actions: ['retry', 'change-code'],
    },
    'room-busy': {
      title: 'Pokój jest zajęty',
      text: 'Ktoś inny już rysuje w tym pokoju — w pokoju jest miejsce dla jednego gościa.',
      actions: ['retry', 'change-code'],
    },
    // Pokój jest na serwerze, ale strona hosta milczy — to nie sieć gościa, więc podpowiedź dotyczy hosta.
    'no-answer': {
      title: 'Host nie odpowiada',
      text: 'Pokój jest, ale strona hosta nie odpowiada — np. komputer usnął. Poproś hosta, żeby wrócił do pokoju, i spróbuj ponownie.',
      actions: ['retry'],
    },
    handshake: {
      title: 'Host nie odpowiada',
      text: 'Połączenie powstało, ale host nie odpowiedział. Spróbuj ponownie za chwilę.',
      actions: ['retry'],
    },
    'room-closed': {
      title: 'Host zamknął pokój',
      text: 'Jeśli chcecie rysować dalej, poproś hosta o nowy kod.',
      actions: ['change-code'],
    },
    // Koniec serii prób bez pokoju na serwerze: zamknięta karta hosta albo host bez internetu — tego strona
    // nie odróżni, więc gość może jeszcze spróbować albo wpisać nowy kod.
    'room-gone': {
      title: 'Pokoju już nie ma',
      text:
        'Host zamknął stronę albo stracił internet. Rysunek został na tym urządzeniu — gdy host wróci, ' +
        'połącz się ponownie; jeśli dostaniesz nowy kod, wpisz go.',
      actions: ['reconnect', 'change-code'],
    },
    disconnected: {
      title: 'Połączenie zerwane',
      text: 'Rysunek został na tym urządzeniu. Połącz się ponownie, a host znowu go zobaczy.',
      actions: ['reconnect'],
    },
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
    .map((key, index) => ({ label: NOTICE_ACTIONS[key], onSelect: handlers[key], primary: index === 0 }));
  return { title: notice.title, text: notice.text, actions };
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
