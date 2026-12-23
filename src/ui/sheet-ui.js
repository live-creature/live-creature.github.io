// Kartka do rysowania z narzędziami (E15-01): płótno z podpowiedzią, trzy grubości pióra, gumka z kołem zasięgu,
// „Cofnij”, „Wyczyść” z potwierdzeniem i dopasowanie pustej kartki do ekranu. Wspólna dla gościa w Zabawie i dla obu
// graczy w Pojedynku: widok daje jej miejsce na scenie i w pasku narzędzi, a układ ekranu, komunikaty i to, co stoi
// obok kartki albo zamiast niej, zostają w widoku. Wygląd: styles/sheet.css.
// Pusta kartka przyjmuje proporcje wolnego miejsca w bieżącej orientacji; pierwsza kreska je zamraża
// aż do wyczyszczenia (D-14) — potem obrót telefonu tylko zmniejsza kartkę, nie zmienia jej kształtu.

import { APP_CONFIG } from '../config/app-config.js';
import { createCanvas, drawStrokes } from '../drawing/canvas.js';
import { createHistory } from '../drawing/history.js';
import { attachPointerInput } from '../drawing/input.js';
import { sheetFrame } from '../drawing/strokes.js';
import { t } from '../i18n/i18n.js';
import { createConfirmDialog } from './confirm-dialog.js';

// Nazwy rozmiarów pióra z APP_CONFIG.drawing.penLineWidths (klucze słownika) — dla czytnika ekranu i w podpowiedzi
// myszy.
const PEN_LABELS = Object.freeze({ thin: 'sheet.pen.thin', medium: 'sheet.pen.medium', thick: 'sheet.pen.thick' });

/**
 * Wstawia kartkę do widoku, który jest już na stronie: pierwszy pomiar wolnego miejsca idzie od razu.
 * @param {{
 *   name: string,
 *   stage: HTMLElement,
 *   tools: HTMLElement,
 *   dialogParent: HTMLElement,
 *   drawing: ReturnType<typeof import('../drawing/strokes.js').createDrawing>,
 *   label: string,
 *   hint: string,
 *   pen?: Parameters<typeof attachPointerInput>[1],
 *   roles: { colors: Readonly<Record<string, string>>, next: () => string | undefined, allowed?: () => boolean },
 *   drawEmpty?: (ctx: CanvasRenderingContext2D, size: Readonly<{ width: number, height: number }>) => void,
 *   drawUnder?: (ctx: CanvasRenderingContext2D, size: Readonly<{ width: number, height: number }>) => void,
 *   drawOver?: (ctx: CanvasRenderingContext2D, size: Readonly<{ width: number, height: number }>) => void,
 *   emptyAction?: HTMLElement,
 * }} options
 *   name — przedrostek klas widoku (np. „guest” daje guest__sheet i guest__undo), po którym odróżnia się kartki;
 *   stage — scena: kartka staje w niej pierwsza i wpisuje się w jej obszar treści; rozmiar sceny musi wynikać z układu
 *   widoku, a nie z kartki, i scena jest kontenerem wymiarów z pozycją (container-type: size, position: relative), bo
 *   z niej liczą się rozmiar kartki i miejsce zdania;
 *   tools — pasek narzędzi: pióra, „Cofnij” i „Wyczyść” stają w nim pierwsze; dialogParent — gdzie stoi okno
 *   potwierdzenia; drawing — model rysunku (K-1); label — nazwa kartki dla czytnika ekranu; hint — podpowiedź na pustej
 *   kartce; pen — czym rysuje wskaźnik: domyślnie sam model, a na kartce zawodnika pióro z limitem tuszu
 *   (drawing/ink.js); roles — role kresek (K-1) z palety widoku: colors — rola → jej kolor, a kreska bez roli i każda
 *   inna jest atramentem; next — rola następnej kreski albo undefined; allowed — czy wolno ją zacząć (domyślnie
 *   zawsze), a dlaczego nie, mówi widok; drawEmpty — co widać na płótnie pustej kartki, pod podpowiedzią
 *   (w pikselach CSS, jak draw z createCanvas); znika z pierwszą kreską; drawUnder, drawOver — co widać pod kreskami
 *   i nad nimi, gdy kartka nie jest pusta; emptyAction — przycisk, który stoi na kartce tylko wtedy, gdy jest pusta
 * @returns {{
 *   whenFree: (key: string, action: () => void) => void,
 *   say: (text: string, options?: { insist?: boolean }) => void,
 *   setLocked: (locked: boolean) => void,
 *   showPicture: (draw: ((ctx: CanvasRenderingContext2D, size: Readonly<{ width: number, height: number }>) => void) | null) => void,
 *   usePen: () => void,
 *   requestRedraw: () => void,
 *   setVisible: (visible: boolean) => void,
 *   focus: () => void,
 *   destroy: () => void,
 * }} whenFree — robi coś, co może przesunąć albo schować kartkę: od razu, a w trakcie kreski albo starcia dopiero po
 *   ich końcu, żeby kartka nie uciekła spod palca; z czekających o tym samym kluczu liczy się tylko ostatnia;
 *   say — zdanie u góry kartki, np. dlaczego nie rysuje (pusty napis je chowa); w trakcie kreski i starcia go nie
 *   widać, żeby nie zasłaniało miejsca pod palcem; insist — zdanie mrugnie i zostanie ogłoszone także wtedy, gdy już
 *   tam stoi: odpowiada na coś, co gracz właśnie zrobił; setLocked — zablokowana kartka nie rysuje ani nie ściera,
 *   a jej narzędzia nie działają (blokować poza kreską i starciem — przez whenFree); showPicture — obrazek zamiast
 *   rysunku na zablokowanej kartce (null — znowu rysunek); usePen — gumka wraca do ostatniego pióra; requestRedraw —
 *   odświeżenie płótna, gdy zmieniło się to, co rysują drawEmpty, drawUnder i drawOver; setVisible — kartka razem ze
 *   swoimi narzędziami; focus — fokus na wybranym piórze albo gumce
 */
export function createSheet({
  name,
  stage,
  tools,
  dialogParent,
  drawing,
  label,
  hint,
  pen = drawing,
  roles,
  drawEmpty,
  drawUnder,
  drawOver,
  emptyAction,
}) {
  const box = document.createElement('div');
  box.className = `sheet ${name}__sheet`;
  const hintText = document.createElement('p');
  hintText.className = `sheet__hint ${name}__hint`;
  hintText.textContent = hint;
  box.append(hintText);
  stage.prepend(box);

  const pens = document.createElement('div');
  pens.className = 'pens';
  pens.setAttribute('role', 'group');
  pens.setAttribute('aria-label', t('sheet.pens'));
  const actionButton = (action, text) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `button ${name}__${action}`;
    button.textContent = text;
    button.disabled = true;
    return button;
  };
  const undoButton = actionButton('undo', t('sheet.undo'));
  const clearButton = actionButton('clear', t('sheet.clear'));
  tools.prepend(pens, undoButton, clearButton);

  // Kolor tuszu z motywu (--ink w base.css), żeby kreski i podpowiedź miały jedno źródło koloru.
  const strokeStyle = {
    color: getComputedStyle(box).getPropertyValue('--ink').trim(),
    roleColors: roles.colors,
  };
  let picture = null; // showPicture
  const sheet = createCanvas(box, {
    label,
    draw(ctx, size) {
      if (picture) {
        picture(ctx, size);
        return;
      }
      if (drawing.isEmpty) {
        drawEmpty?.(ctx, size);
        return;
      }
      drawUnder?.(ctx, size);
      drawStrokes(ctx, drawing, size, strokeStyle);
      drawOver?.(ctx, size);
    },
  });
  // Historia dla „Cofnij” — przed słuchaczem rysunku niżej, bo ten czyta canUndo (history.js).
  const history = createHistory(drawing);

  // Pióro: trzy grubości w jednostkach rysunku (E3-09), i gumka (E3-10) — jeden przełącznik, wybrane jest
  // zawsze dokładnie jedno. Wejście czyta wybór na początku kreski, więc zmiana dotyczy następnej kreski.
  // Wzór na przycisku pokazuje kolejność grubości, a nie dokładną grubość — ta zależy od wielkości kartki.
  const { penLineWidths, defaultPen, eraserRadius } = APP_CONFIG.drawing;
  let penWidth = penLineWidths[defaultPen];
  let eraserChosen = false;
  let locked = false;
  const toolButton = (tool, toolLabel, icon, choose) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'pen';
    button.dataset.pen = tool;
    button.title = toolLabel;
    button.setAttribute('aria-label', toolLabel);
    button.setAttribute('aria-pressed', String(tool === defaultPen));
    button.append(icon);
    button.addEventListener('click', () => {
      choose();
      if (!eraserChosen) lastPen = button;
      for (const other of toolButtons) other.setAttribute('aria-pressed', String(other === button));
    });
    return button;
  };
  const toolButtons = Object.entries(penLineWidths).map(([pen, width]) => {
    const sample = document.createElement('span');
    sample.className = 'pen__sample';
    sample.style.setProperty('--pen-width', String(width));
    return toolButton(pen, t(PEN_LABELS[pen]), sample, () => {
      penWidth = width;
      eraserChosen = false;
      hideRing();
    });
  });
  const eraserIcon = document.createElement('span');
  eraserIcon.className = 'pen__eraser';
  toolButtons.push(toolButton('eraser', t('sheet.eraser'), eraserIcon, () => (eraserChosen = true)));
  pens.append(...toolButtons);
  let lastPen = toolButtons.find((button) => button.dataset.pen === defaultPen); // do niego wraca usePen

  // Rozmiar gumki zależy od wskaźnika (decyzja użytkownika po teście E3-10): palcem większa, myszą i rysikiem
  // dwa razy mniejsza. Nieznany rodzaj wskaźnika — jak palec.
  const eraserRadiusFor = (pointerType) =>
    Object.hasOwn(eraserRadius, pointerType) ? eraserRadius[pointerType] : eraserRadius.touch;

  // Zasięg gumki: koło nad kartką pod wskaźnikiem — tusz w środku znika. Myszą widać je już przy najechaniu,
  // palcem w trakcie ścierania. Rozmiar w jednostkach rysunku, więc na ekranie zależy od wielkości kartki.
  const ring = document.createElement('div');
  ring.className = 'eraser-ring';
  ring.hidden = true;
  // Zdanie na kartce stoi nad płótnem i nie przechwytuje dotyku. Jego miejscem jest scena, a nie sama kartka: po
  // obrocie telefonu kartka bywa tak wąska, że zdanie łamałoby się w niej na kilka wierszy. Element jest zawsze, także
  // pusty: czytnik ekranu ogłasza zmianę treści, a nie pojawienie się nowego elementu.
  const message = document.createElement('p');
  message.className = 'sheet__message';
  message.setAttribute('role', 'status');
  box.append(ring);
  if (emptyAction) box.append(emptyAction);
  box.after(message);
  const messageCalm = () => message.classList.remove('sheet__message--insist');
  message.addEventListener('animationend', messageCalm);
  let ringSize = 0;
  const showRing = (event) => {
    if (!eraserChosen || locked) return;
    const rect = sheet.canvas.getBoundingClientRect();
    const size = (2 * eraserRadiusFor(event.pointerType) * rect.width) / drawing.width;
    if (size !== ringSize) {
      ringSize = size;
      ring.style.width = `${size}px`;
      ring.style.height = `${size}px`;
    }
    ring.style.transform = `translate(${event.clientX - rect.left - size / 2}px, ${event.clientY - rect.top - size / 2}px)`;
    if (ring.hidden) ring.hidden = false;
  };
  function hideRing() {
    if (!ring.hidden) ring.hidden = true;
  }
  const ringEvents = [
    ['pointerdown', showRing],
    ['pointermove', showRing],
    ['pointerleave', hideRing],
    ['pointercancel', hideRing],
  ];
  for (const [type, listener] of ringEvents) sheet.canvas.addEventListener(type, listener);

  // Kreska albo starcie w toku. Ścieranie idzie przez historię: jedno starcie — jedna czynność dla „Cofnij”.
  let strokeInProgress = null;
  let erasingNow = false;
  const busy = () => strokeInProgress !== null || erasingNow;
  const showBusy = () => message.classList.toggle('sheet__message--away', busy());
  const waiting = new Map(); // klucz → to, co czeka na koniec kreski albo starcia (whenFree)
  const gestureEnded = () => {
    showBusy();
    // Kawałki po gumce też są kreskami, więc „koniec kreski” przychodzi i w trakcie starcia.
    if (busy() || waiting.size === 0) return;
    const actions = [...waiting.values()];
    waiting.clear();
    for (const action of actions) action();
  };
  const input = attachPointerInput(sheet.canvas, pen, {
    lineWidth: () => penWidth,
    role: roles.next,
    allowed: () => !locked && (roles.allowed?.() ?? true),
    eraser: {
      active: () => eraserChosen && !locked,
      along: (path, pointerType) => {
        if (!erasingNow) {
          erasingNow = true;
          showBusy();
        }
        history.eraseAlong(path, eraserRadiusFor(pointerType));
      },
      end: () => {
        erasingNow = false;
        history.endErase();
        gestureEnded();
      },
    },
  });

  // Kształt kartki na ekranie zawsze wynika z modelu: CSS wpisuje ją w wolne miejsce z tymi proporcjami.
  const showSheetShape = () =>
    box.style.setProperty('--sheet-aspect', String(drawing.width / drawing.height));

  // Wolne miejsce na kartkę (obszar treści sceny) — zapamiętane, bo po wyczyszczeniu rysunku
  // kartka dopasowuje się od nowa, a obserwator nie zgłosi rozmiaru, który się nie zmienił.
  let stageWidth = 0;
  let stageHeight = 0;
  // Kartka pusta, ale z czynnością do cofnięcia (gumka starła wszystko) czeka: cofnięcie przywróci
  // kreski, a te pasują tylko do obecnej kartki.
  const fitSheet = () => {
    const frame = drawing.isEmpty && !history.canUndo ? sheetFrame(stageWidth, stageHeight) : null;
    if (frame) drawing.setSheet(frame);
  };
  // Scena ma rozmiar z siatki widoku, a nie z kartki, więc dopasowanie kartki nie zmienia sceny (bez pętli).
  const stageObserver = new ResizeObserver(([entry]) => {
    stageWidth = entry.contentRect.width;
    stageHeight = entry.contentRect.height;
    fitSheet();
  });
  stageObserver.observe(stage);
  // Pierwszy pomiar od razu, a nie dopiero w obserwatorze (po klatce): ekran gościa tworzony po powitaniu hosta
  // (E10-03) wysyła migawkę zaraz, więc host dostaje od razu kartkę w proporcjach ekranu gościa, a nie domyślną.
  // Obszar treści jak w contentRect obserwatora: prostokąt sceny bez jej wewnętrznych odstępów.
  {
    const rect = stage.getBoundingClientRect();
    const style = getComputedStyle(stage);
    stageWidth = Math.max(0, rect.width - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight));
    stageHeight = Math.max(0, rect.height - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom));
    if (stageWidth > 0 && stageHeight > 0) fitSheet();
  }

  // Poprawianie pomyłek: „Cofnij” cofa ostatnią czynność — kreskę albo starcie gumką (kolejne naciśnięcia —
  // kolejne czynności), „Wyczyść” usuwa wszystko, ale dopiero po potwierdzeniu, bo tego nie da się cofnąć.
  const confirmClear = createConfirmDialog(dialogParent, {
    title: t('sheet.clearTitle'),
    message: t('sheet.clearMessage'),
    confirmLabel: t('sheet.clear'),
  });
  undoButton.addEventListener('click', () => history.undo());
  clearButton.addEventListener('click', async () => {
    if (await confirmClear.ask()) drawing.clear();
  });

  // Pusta kartka: podpowiedź widoczna, „Wyczyść” wyłączone; „Cofnij” — gdy nie ma czego cofnąć (po starciu
  // wszystkiego kartka jest pusta, a „Cofnij” działa). Atrybuty zmieniane tylko przy zmianie stanu —
  // inaczej każde zdarzenie wskaźnika przeliczałoby style strony.
  let shownEmpty = null;
  let shownUndo = null;
  const showInvitation = () => {
    const isHidden = !drawing.isEmpty || picture !== null;
    hintText.hidden = isHidden;
    if (emptyAction) emptyAction.hidden = isHidden;
  };
  const showButtons = () => {
    const empty = drawing.isEmpty;
    if (empty !== shownEmpty) {
      shownEmpty = empty;
      showInvitation();
      clearButton.disabled = empty;
    }
    const { canUndo } = history;
    if (canUndo !== shownUndo) {
      shownUndo = canUndo;
      undoButton.disabled = !canUndo;
    }
  };

  const strokeFinished = (change) =>
    change.type === 'clear' ||
    change.type === 'load' ||
    ((change.type === 'stroke-end' || change.type === 'stroke-remove') && change.id === strokeInProgress);

  const unsubscribe = drawing.subscribe((change) => {
    if (change.type === 'stroke-start') {
      strokeInProgress = change.id;
      showBusy();
    } else if (strokeInProgress !== null && strokeFinished(change)) {
      // Wyczyszczona albo usunięta kreska nie dostanie już „stroke-end”, więc to też jej koniec.
      strokeInProgress = null;
      gestureEnded();
    }
    if (change.type === 'sheet' || change.type === 'load') showSheetShape();
    if (change.type === 'clear' || change.type === 'load') fitSheet();
    showButtons();
    sheet.requestRedraw();
  });
  // Po cofnięciu ostatniej kreski kartka jest znowu pusta, więc znowu dopasowuje się do ekranu (D-14).
  // Historia powiadamia po zakończonym cofnięciu — w jego trakcie kartka bywa pusta tylko na chwilę.
  const unsubscribeHistory = history.subscribe(() => {
    fitSheet();
    showButtons();
  });
  showSheetShape();
  showButtons();

  return {
    whenFree(key, action) {
      if (busy()) waiting.set(key, action);
      else action();
    },
    say(text, { insist = false } = {}) {
      if (insist || message.textContent !== text) message.textContent = text;
      messageCalm();
      if (!insist) return;
      void message.offsetWidth; // bez przeliczenia układu przeglądarka nie zauważy, że klasa zniknęła i wróciła
      message.classList.add('sheet__message--insist');
    },
    setLocked(next) {
      locked = next;
      if (locked) hideRing();
      box.classList.toggle('sheet--locked', locked);
      for (const element of [pens, undoButton, clearButton]) element.inert = locked;
    },
    showPicture(draw) {
      picture = draw;
      showInvitation();
      sheet.requestRedraw();
    },
    usePen() {
      if (eraserChosen) lastPen.click();
    },
    requestRedraw: sheet.requestRedraw,
    setVisible(visible) {
      for (const element of [box, message, pens, undoButton, clearButton]) element.hidden = !visible;
    },
    focus: () => toolButtons.find((button) => button.getAttribute('aria-pressed') === 'true').focus(),
    destroy() {
      for (const [type, listener] of ringEvents) sheet.canvas.removeEventListener(type, listener);
      // Widok znika: kreska przerwana przez input.destroy() kończy się w modelu, ale kartki już nie rusza.
      unsubscribe();
      unsubscribeHistory();
      confirmClear.destroy();
      input.destroy();
      history.destroy();
      stageObserver.disconnect();
      sheet.destroy();
      for (const element of [box, message, pens, undoButton, clearButton]) element.remove();
    },
  };
}
