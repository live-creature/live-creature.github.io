// Panel wysuwany z lewej (E8-03) — wspólny dla trybów hosta i sterów gościa. Na telefonie przyciski trybów
// zabierały stworkowi miejsce (E6-07), więc chowają się w panelu otwieranym uchwytem. Wybór opcji od razu działa
// (robi to jej własny przycisk) i zamyka panel; stuknięcie w tło, ✕ i Esc — na Androidzie także „Wstecz” —
// zamykają go bez zmian.
// O tym, czy panel się wysuwa, decyduje CSS (base.css, „mało miejsca”, jak układ telefonu w widokach): na większym
// ekranie uchwyt, nagłówek panelu i tło są schowane, a panel stoi w układzie widoku jak dotąd. Moduł sprawdza
// tylko, czy uchwyt jest na ekranie.
// Otwarty panel działa jak okno modalne: reszta widoku jest nieczynna (inert — fokus, klawiatura, czytnik ekranu
// i dotyk zostają w panelu), a po zamknięciu fokus wraca na uchwyt.

import { APP_CONFIG } from '../config/app-config.js';
import { t } from '../i18n/i18n.js';

// Atrybuty okna modalnego na czas otwarcia; po zamknięciu panel odzyskuje własne (np. grupę ze swoją nazwą).
const DIALOG_ATTRIBUTES = ['role', 'aria-modal', 'aria-labelledby'];

/**
 * @param {{ root: HTMLElement, panel: HTMLElement, title: string, className: string, choices: string }} options
 *   root — widok: przy otwartym panelu reszta jego elementów jest nieczynna;
 *   panel — element z id wewnątrz root, który na telefonie staje się panelem wysuwanym;
 *   title — podpis uchwytu i nagłówek panelu; className — klasa uchwytu, którą widok ustawia go w swoim układzie;
 *   choices — selektor przycisków opcji: kliknięcie takiego przycisku w otwartym panelu zamyka panel
 * @returns {{
 *   handle: HTMLButtonElement,
 *   setAvailable: (available: boolean) => void,
 *   destroy: () => void,
 * }} handle — uchwyt do wstawienia w układ widoku; setAvailable — panel i uchwyt widoczne albo nie (np. tylko
 *   przy stworku); schowanie zamyka panel
 */
export function createDrawer({ root, panel, title, className, choices }) {
  const titleId = `${panel.id}-title`;
  const handle = document.createElement('button');
  handle.type = 'button';
  handle.className = `button button--small drawer-handle ${className}`;
  handle.hidden = true;
  handle.setAttribute('aria-controls', panel.id);
  handle.setAttribute('aria-expanded', 'false');
  handle.innerHTML = `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
      <path d="M4 7h16M4 12h10M4 17h16" />
    </svg><span></span>`;
  // Teksty jako tekst, nie HTML: moduł nie zakłada, skąd przyjdą (jak confirm-dialog.js).
  handle.querySelector('span').textContent = title;

  const header = document.createElement('div');
  header.className = 'drawer-header';
  header.innerHTML = `<h2 class="drawer-header__title" id="${titleId}"></h2>
    <button type="button" class="button button--small drawer-close">
      <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
        <path d="M6 6l12 12M18 6L6 18" />
      </svg>
    </button>`;
  header.querySelector('.drawer-header__title').textContent = title;
  const closeButton = header.querySelector('.drawer-close');
  closeButton.setAttribute('aria-label', t('drawer.close'));
  closeButton.title = t('drawer.close');

  // Tło pod panelem: przyciemnia resztę widoku i przejmuje stuknięcie obok panelu, żeby nie trafiło w stworka.
  const scrim = document.createElement('div');
  scrim.className = 'drawer-scrim';

  const ownAttributes = DIALOG_ATTRIBUTES.map((name) => [name, panel.getAttribute(name)]);
  panel.classList.add('drawer');
  panel.prepend(header);
  panel.before(scrim);

  // Reszta widoku: rodzeństwo panelu i jego przodków aż do korzenia widoku — bez tła, które zamyka panel.
  const background = () => {
    const elements = [];
    for (let node = panel; node !== root && node.parentElement; node = node.parentElement) {
      for (const sibling of node.parentElement.children) {
        if (sibling !== node && sibling !== scrim) elements.push(sibling);
      }
    }
    return elements;
  };

  let open = false;
  let openedAt = 0;
  let inerted = []; // tylko elementy wyłączone przez panel — te, które były nieczynne wcześniej, takie zostają
  let watcher = null;

  // Esc i gest „Wstecz” jak w natywnym oknie (confirm-dialog.js): bez tego „Wstecz” przy otwartym panelu wychodziłby
  // z widoku, a u hosta zamykał pokój. CloseWatcher ma Chromium; gdzie go nie ma, zostaje sam Esc.
  const onCloseRequest = () => setOpen(false);
  const onKeyDown = (event) => {
    if (event.key === 'Escape') setOpen(false);
  };
  // Okno urosło (obrót tabletu, większe okno) i panel wrócił do układu widoku: reszta widoku nie może zostać nieczynna.
  // Otwarty panel trzymał fokus u siebie, a ✕ w układzie widoku znika — fokus z niego (albo już spadły na stronę)
  // przechodzi na pierwszą czynną opcję panelu, żeby użytkownik klawiatury czy czytnika ekranu nie zgubił miejsca.
  const onResize = () => {
    if (handle.getClientRects().length) return;
    setOpen(false, { returnFocus: false });
    const focused = document.activeElement;
    if (!focused || focused === document.body || (panel.contains(focused) && !focused.getClientRects().length)) {
      const option = [...panel.querySelectorAll(choices)].find((element) => !element.disabled && element.getClientRects().length);
      option?.focus({ preventScroll: true });
    }
  };

  function setOpen(next, { returnFocus = true } = {}) {
    if (next === open) return;
    open = next;
    handle.setAttribute('aria-expanded', String(open));
    panel.toggleAttribute('data-open', open);
    scrim.toggleAttribute('data-open', open);
    if (open) {
      panel.setAttribute('role', 'dialog');
      panel.setAttribute('aria-modal', 'true');
      panel.setAttribute('aria-labelledby', titleId);
      inerted = background().filter((element) => !element.inert);
      for (const element of inerted) element.inert = true;
      openedAt = performance.now();
      if (typeof globalThis.CloseWatcher === 'function') {
        watcher = new globalThis.CloseWatcher();
        watcher.addEventListener('close', onCloseRequest);
      } else {
        document.addEventListener('keydown', onKeyDown);
      }
      window.addEventListener('resize', onResize);
      // Bez przewijania: panel dopiero wjeżdża, a widok ma overflow: hidden — przewinięty nie wróciłby sam.
      closeButton.focus({ preventScroll: true });
      return;
    }
    for (const [name, value] of ownAttributes) {
      if (value === null) panel.removeAttribute(name);
      else panel.setAttribute(name, value);
    }
    for (const element of inerted) element.inert = false;
    inerted = [];
    watcher?.removeEventListener('close', onCloseRequest);
    watcher?.destroy();
    watcher = null;
    document.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('resize', onResize);
    if (returnFocus) handle.focus({ preventScroll: true });
  }

  const onHandleClick = () => setOpen(true);
  const onCloseClick = () => setOpen(false);
  // Stuknięcie w tło zamyka panel, ale nie tuż po otwarciu (APP_CONFIG.dialog): tam trafia drugie stuknięcie
  // podwójnego naciśnięcia uchwytu.
  const onScrimClick = () => {
    if (performance.now() - openedAt >= APP_CONFIG.dialog.backdropCloseDelayMs) setOpen(false);
  };
  // Wciśnięcie w tło nie zabiera fokusu z panelu (domyślnie przenosi go na stronę): gdy tło stuknięcia jeszcze
  // nie przyjmuje, panel zostaje otwarty — z fokusem w środku.
  const onScrimPress = (event) => event.preventDefault();
  // Wybór opcji: nasłuch na panelu dostaje kliknięcie po przycisku, więc opcja już zadziałała — panel tylko się zamyka.
  const onPanelClick = (event) => {
    if (open && event.target.closest(choices)) setOpen(false);
  };
  handle.addEventListener('click', onHandleClick);
  closeButton.addEventListener('click', onCloseClick);
  scrim.addEventListener('click', onScrimClick);
  scrim.addEventListener('mousedown', onScrimPress);
  panel.addEventListener('click', onPanelClick);

  return {
    handle,
    setAvailable(available) {
      if (!available) setOpen(false, { returnFocus: false });
      panel.hidden = !available;
      handle.hidden = !available;
    },
    destroy() {
      setOpen(false, { returnFocus: false });
      handle.removeEventListener('click', onHandleClick);
      closeButton.removeEventListener('click', onCloseClick);
      scrim.removeEventListener('click', onScrimClick);
      scrim.removeEventListener('mousedown', onScrimPress);
      panel.removeEventListener('click', onPanelClick);
    },
  };
}
