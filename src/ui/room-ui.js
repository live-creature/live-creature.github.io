// Panel pokoju hosta: kod, kod QR i link z przyciskiem kopiowania. Kod i link podaje app.js z sesji sieci;
// panel je pokazuje, rysuje z linku QR (qr-code.js) i kopiuje link do schowka. Kto już podał kod, zwija QR i link (E20-05):
// zostaje sam kod w jednym rzędzie, a miejsce po nich bierze kartka obok (układ: host.css, fight.css, klasa room--folded).

import { APP_CONFIG } from '../config/app-config.js';
import { t } from '../i18n/i18n.js';
import { logger } from '../utils/logger.js';
import { createQrSvg, loadQrLibrary, qrMatrix } from './qr-code.js';

const { copyFeedbackMs } = APP_CONFIG.room;

// Zastępnik kodu, zanim pokój powstanie (albo gdy nie powstał): kropki dla oka, zdanie dla czytnika ekranu.
function emptyCode() {
  const dots = document.createElement('span');
  dots.setAttribute('aria-hidden', 'true');
  dots.textContent = '····';
  const spoken = document.createElement('span');
  spoken.className = 'visually-hidden';
  spoken.textContent = t('room.codeMissing');
  return [dots, spoken];
}

/**
 * Czy adres prowadzi tylko do tego komputera (localhost, 127.x.x.x, ::1) — wtedy telefon go nie otworzy.
 * Zdarza się przy pracy na serwerze deweloperskim; na hostingu (D-15) nigdy.
 * @param {string} href
 */
export function isLocalOnlyUrl(href) {
  let host;
  try {
    host = new URL(href).hostname;
  } catch {
    return false;
  }
  return host === 'localhost' || host.endsWith('.localhost') || host === '[::1]' || /^127(\.\d{1,3}){3}$/.test(host);
}

/**
 * @param {{ whenFree?: (change: () => void) => void }} [options] whenFree — robi zmianę wysokości panelu wtedy, kiedy widok
 *   na to pozwala: w trakcie kreski kartka nie może uciec spod palca; domyślnie od razu
 * @returns {{
 *   element: HTMLElement,
 *   setRoom: (room: { code: string, link: string } | null) => void,
 *   destroy: () => void,
 * }} setRoom — istniejący pokój (kod i link dla gościa) albo null, gdy pokoju nie ma; nowy pokój pokazuje się rozwinięty,
 *   bo jego kod trzeba dopiero podać
 */
export function createRoomPanel({ whenFree = (change) => change() } = {}) {
  const element = document.createElement('section');
  element.className = 'room';
  element.setAttribute('aria-label', t('room.label'));
  element.innerHTML = `
    <div class="room__main">
      <div class="room__code-block">
        <p class="room__label"></p>
        <p class="room__code room__code--empty"></p>
        <button type="button" class="button button--small room__fold" disabled>
          <svg class="room__chevron" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor"
            stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M6 15l6-6 6 6" />
          </svg>
          <span class="room__fold-text"></span>
        </button>
      </div>
      <div class="room__qr" role="img"><span>QR</span></div>
    </div>
    <div class="room__link-row">
      <input class="input room__link" type="text" readonly value="">
      <button type="button" class="button button--small room__copy" disabled></button>
    </div>
    <p class="room__note room__copy-hint" hidden></p>
    <p class="room__note room__local-note" hidden></p>
    <p class="visually-hidden room__announce" aria-live="polite"></p>`;
  const codeElement = element.querySelector('.room__code');
  const linkInput = element.querySelector('.room__link');
  const copyButton = element.querySelector('.room__copy');
  const copyHint = element.querySelector('.room__copy-hint');
  const localNote = element.querySelector('.room__local-note');
  const announce = element.querySelector('.room__announce');
  const qrBox = element.querySelector('.room__qr');
  const foldButton = element.querySelector('.room__fold');
  const foldText = element.querySelector('.room__fold-text');
  // Napisy ze słownika (D-33) — jako tekst i atrybuty, nie jako HTML.
  element.querySelector('.room__label').textContent = t('room.codeLabel');
  codeElement.replaceChildren(...emptyCode());
  qrBox.setAttribute('aria-label', t('room.qrPlaceholder'));
  linkInput.placeholder = t('room.linkPlaceholder');
  linkInput.setAttribute('aria-label', t('room.linkLabel'));
  copyButton.textContent = t('room.copy');
  copyHint.textContent = t('room.copyHint');
  localNote.textContent = t('room.localNote');
  let feedbackTimer = null;
  // Numer ostatniego zlecenia QR: wynik wczytywania biblioteki dla poprzedniego pokoju (albo po zamknięciu
  // panelu) przychodzi za późno i jest pomijany.
  let qrRequest = 0;

  function showQrPlaceholder() {
    qrRequest += 1;
    qrBox.hidden = false;
    qrBox.classList.remove('room__qr--ready');
    qrBox.innerHTML = '<span>QR</span>';
    qrBox.setAttribute('aria-label', t('room.qrPlaceholder'));
  }

  async function showQr({ code, link }) {
    const request = qrRequest;
    try {
      const qrcode = await loadQrLibrary();
      if (request !== qrRequest) return;
      qrBox.replaceChildren(createQrSvg(qrMatrix(qrcode, link)));
      qrBox.classList.add('room__qr--ready');
      qrBox.setAttribute('aria-label', t('room.qrLabel', { code }));
    } catch (error) {
      if (request !== qrRequest) return;
      // Bez QR pokój działa dalej: zostają kod i link. Brak pliku biblioteki to błąd wdrożenia — do konsoli.
      logger.error('qr', error);
      qrBox.hidden = true;
    }
  }

  function resetCopyFeedback() {
    clearTimeout(feedbackTimer);
    copyButton.textContent = t('room.copy');
    copyHint.hidden = true;
    announce.textContent = '';
  }

  function showCopyResult(copied) {
    resetCopyFeedback();
    copyButton.textContent = t(copied ? 'room.copied' : 'room.selected');
    // Porażka zostawia zaznaczony link i podpowiedź na stałe (do następnej próby): użytkownik musi coś zrobić.
    copyHint.hidden = copied;
    announce.textContent = copied ? t('room.copiedNews') : copyHint.textContent;
    feedbackTimer = setTimeout(() => {
      copyButton.textContent = t('room.copy');
      announce.textContent = '';
    }, copyFeedbackMs);
  }

  // Schowek przez Clipboard API działa tylko na stronie bezpiecznej (HTTPS, localhost). Na adresie
  // http://192.168… z serwera deweloperskiego go nie ma — wtedy zostaje stare kopiowanie zaznaczenia,
  // a gdy i ono zawiedzie, zaznaczony link do skopiowania ręcznie.
  async function copyLink() {
    const link = linkInput.value;
    if (!link) return;
    let copied = false;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(link);
        copied = true;
      }
    } catch {
      /* brak zgody przeglądarki — niżej zapasowa droga */
    }
    if (linkInput.value !== link) return; // w międzyczasie zmienił się pokój
    if (!copied) {
      linkInput.focus();
      linkInput.select();
      try {
        copied = document.execCommand('copy');
      } catch {
        copied = false;
      }
    }
    showCopyResult(copied);
  }

  // Napis mówi, co zrobi kliknięcie, więc stan nie potrzebuje osobnego atrybutu.
  let folded = false;
  function setFolded(next) {
    folded = next;
    element.classList.toggle('room--folded', folded);
    foldText.textContent = t(folded ? 'room.showQr' : 'room.hideQr');
  }
  const toggleFold = () => whenFree(() => setFolded(!folded));
  foldButton.addEventListener('click', toggleFold);
  setFolded(false);

  // Kliknięcie w pole zaznacza cały link — do skopiowania ręcznego wystarczy wtedy skrót.
  const selectLink = () => linkInput.select();
  linkInput.addEventListener('focus', selectLink);
  copyButton.addEventListener('click', copyLink);

  // Sesja zgłasza każdą zmianę stanu (gość się łączy, wychodzi…), a pokój zostaje ten sam — wtedy nic
  // się nie zmienia: QR nie miga, a „Skopiowano” nie znika przed czasem.
  let shownKey = null;

  function setRoom(room) {
    const key = room ? `${room.code} ${room.link}` : null;
    if (key === shownKey) return;
    shownKey = key;
    codeElement.classList.toggle('room__code--empty', !room);
    // Kod i link trafiają na stronę wyłącznie jako tekst.
    if (room) codeElement.textContent = room.code;
    else codeElement.replaceChildren(...emptyCode());
    linkInput.value = room?.link ?? '';
    copyButton.disabled = !room;
    foldButton.disabled = !room;
    setFolded(false);
    localNote.hidden = !room || !isLocalOnlyUrl(room.link);
    resetCopyFeedback();
    showQrPlaceholder();
    if (room) showQr(room);
  }

  return {
    element,
    setRoom,
    destroy() {
      clearTimeout(feedbackTimer);
      qrRequest += 1;
      linkInput.removeEventListener('focus', selectLink);
      copyButton.removeEventListener('click', copyLink);
      foldButton.removeEventListener('click', toggleFold);
      element.remove();
    },
  };
}
