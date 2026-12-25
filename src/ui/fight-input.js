// Wejście gracza w Pojedynku (E13-05, D-25): mysz, dotyk i klawisze zamienione na zamiary (K-6). Jeden moduł dla
// piaskownicy, hosta i gościa — dlatego nie zna walki (ui/ nie importuje z fight/, §3.3): przeliczenie punktu ekranu
// na arenę, krzywą ładowania i odbiorcę zamiarów dostaje z zewnątrz, a sam niczego nie rysuje.
//   - Arena: przytrzymanie i puszczenie to stuknięcie z siłą z czasu przytrzymania, w miejscu, w którym palec puścił.
//     Po uzbrojeniu szarży to samo przeciągnięcie jest procą: puszczenie wysyła szarżę i rozbraja ją.
//   - Szarża jednym ruchem (E20-07): trzymany klawisz celuje samą myszą, bez jej przycisku, a jego puszczenie strzela.
//   - Szarża w dwóch krokach: przycisk albo krótko naciśnięty klawisz uzbraja procę na jedno przeciągnięcie; drugie
//     naciśnięcie rozbraja.
//   - Obrona: działa, póki przycisk albo klawisz jest wciśnięty — zamiar idzie przy naciśnięciu i przy puszczeniu.
// Na arenie liczy się jeden wskaźnik naraz (drugi palec nie zaczyna drugiego stuknięcia), a przycisk obrony ma własny
// — kciuk drugiej ręki (hold-button.js). Na telefonie zamiast tych gestów jest pad (fight-pad.js, D-39). Przerwany gest
// (przeglądarka przejęła wskaźnik) niczego nie wysyła.

import { APP_CONFIG } from '../config/app-config.js';
import { attachHoldButton } from './hold-button.js';

// Gest zaczyna tylko główny przycisk: lewy przycisk myszy, dotyk palca albo czubek pióra.
const MAIN_BUTTON = 0;

// Style ustawiane na samych elementach, żeby wejście działało niezależnie od arkuszy CSS (jak na kartce, §4.2):
// touch-action: none — przeglądarka nie zabiera palca na przewijanie ani odświeżanie przeciągnięciem w dół, a proca
//   jest właśnie przeciągnięciem; user-select: none — długie przytrzymanie nie zaznacza tekstu.
const GESTURE_STYLE = Object.freeze({ touchAction: 'none', userSelect: 'none' });

// Pola, w których litery są tekstem, a nie klawiszami gry.
const TYPING_TAGS = Object.freeze(['INPUT', 'TEXTAREA', 'SELECT']);

/**
 * Podpina sterowanie zawodnikiem do areny i przycisków.
 * @param {HTMLElement} surface element areny: na nim gracz stuka i naciąga procę
 * @param {{
 *   toArena: (clientX: number, clientY: number) => { x: number, y: number } | null,
 *   send: (intent: { type: 'tap', x: number, y: number, power: number } | { type: 'dash', x: number, y: number }
 *     | { type: 'guard', down: boolean }) => void,
 *   tapPower: (heldS: number) => number,
 *   onCharge?: (point: { x: number, y: number } | null, sinceMs: number) => void,
 *   onAim?: (point: { x: number, y: number } | null) => void,
 *   dashButton?: HTMLElement | null,
 *   guardButton?: HTMLElement | null,
 *   keys?: { dash: string, guard: string } | null,
 *   keyHoldMs?: number,
 *   keyTarget?: EventTarget | null,
 * }} options
 *   toArena — punkt zdarzenia wskaźnika w jednostkach areny (scena: pokeTarget) albo null, gdy areny nie ma;
 *   send — odbiorca zamiarów (K-6): świat walki u hosta, sieć u gościa; tapPower — siła stuknięcia 0…1 z czasu
 *   przytrzymania w sekundach (controls.js); onCharge — ładowanie stuknięcia do pokazania: miejsce palca i chwila
 *   naciśnięcia na zegarze zdarzeń (ten sam co klatek ekranu), null — koniec; onAim — celowanie szarżą: miejsce
 *   palca, null — koniec; dashButton — przycisk szarży: kliknięcie uzbraja i rozbraja, stan w aria-pressed;
 *   guardButton — przycisk obrony, trzymany: stan w aria-pressed; keys — kody klawiszy (event.code), domyślnie
 *   z ustawień aplikacji, null — bez klawiszy; keyHoldMs — od tylu milisekund klawisz szarży jest trzymany, a nie krótko
 *   naciśnięty; keyTarget — skąd słuchać klawiszy i ruchu myszy, domyślnie okno
 * @returns {{ armDash: (on?: boolean) => void, dashArmed: () => boolean, destroy: () => void }}
 *   armDash — uzbraja albo rozbraja szarżę (bez argumentu przełącza); destroy — odpina wszystko, kończy gest w toku
 *   bez zamiaru i puszcza obronę
 */
export function attachFightInput(
  surface,
  {
    toArena,
    send,
    tapPower,
    onCharge = () => {},
    onAim = () => {},
    dashButton = null,
    guardButton = null,
    keys = APP_CONFIG.fightKeys,
    keyHoldMs = APP_CONFIG.fightKeyHoldMs,
    keyTarget = typeof window === 'undefined' ? null : window,
  },
) {
  let pointerId = null; // wskaźnik, który teraz stuka albo celuje na arenie
  let pointerType = '';
  let aiming = false; // czy ten wskaźnik naciąga procę (inaczej ładuje stuknięcie)
  let pressedAt = 0; // chwila naciśnięcia na zegarze zdarzeń, ms
  let last = null; // ostatnie znane miejsce palca na arenie
  let armed = false; // szarża uzbrojona na następne przeciągnięcie
  let dashKeyAt = null; // od kiedy klawisz szarży celuje myszą (ms), null — nie celuje
  let wasArmed = false; // czy szarża była uzbrojona już przed jego naciśnięciem
  const mouse = { x: 0, y: 0, isSeen: false }; // ostatnie miejsce myszy na ekranie
  let guardKey = false; // klawisz obrony wciśnięty
  let guardDown = false; // ostatnio wysłany stan obrony

  function setArmed(on) {
    if (on === armed) return;
    armed = on;
    dashButton?.setAttribute('aria-pressed', String(armed));
    if (armed) return;
    // Rozbrojenie w trakcie naciągania (klawiszem) kończy celowanie; palec dokończy ruch już bez skutku.
    if (pointerId !== null && aiming) cancelGesture();
    if (dashKeyAt === null) return;
    dashKeyAt = null;
    onAim(null);
  }

  /** Koniec gestu na arenie bez zamiaru: przerwanie, zgubione puszczenie, odpięcie. */
  function cancelGesture() {
    if (pointerId === null) return;
    pointerId = null;
    if (aiming) onAim(null);
    else onCharge(null, pressedAt);
  }

  function onDown(event) {
    if (event.button !== MAIN_BUTTON) return;
    if (pointerId !== null) {
      // Przeglądarka zgubiła puszczenie, gdy znowu „w dół” idzie ten sam wskaźnik albo nowy główny tego samego
      // rodzaju (jak na kartce, drawing/input.js). Stary gest przepada; inny palec jest po prostu drugim palcem.
      const lost = event.pointerId === pointerId || (event.isPrimary && event.pointerType === pointerType);
      if (!lost) return;
      cancelGesture();
    }
    const point = toArena(event.clientX, event.clientY);
    if (point === null) return;
    pointerId = event.pointerId;
    pointerType = event.pointerType;
    aiming = armed;
    dashKeyAt = null; // przeciągnięcie przejmuje procę od trzymanego klawisza: puszczenie go nie strzeli drugi raz
    pressedAt = event.timeStamp;
    last = point;
    if (aiming) onAim(point);
    else onCharge(point, pressedAt);
    // Przechwycenie: proca i ładowanie działają dalej, gdy palec wyjedzie poza arenę. Wskaźnik mógł już zniknąć —
    // wtedy rzuca wyjątek, a gest skończy puszczenie albo następne „w dół”.
    try {
      surface.setPointerCapture(event.pointerId);
    } catch {
      /* bez przechwycenia gest działa w obrębie areny */
    }
  }

  function onMove(event) {
    if (event.pointerId !== pointerId) return;
    const point = toArena(event.clientX, event.clientY);
    if (point === null) return;
    last = point;
    if (aiming) onAim(point);
    else onCharge(point, pressedAt);
  }

  function onUp(event) {
    if (event.pointerId !== pointerId) return;
    pointerId = null;
    // Zamiar idzie z miejsca, w którym palec puścił; gdy areny już nie da się przeliczyć — z ostatniego znanego.
    const { x, y } = toArena(event.clientX, event.clientY) ?? last;
    if (aiming) {
      onAim(null);
      setArmed(false);
      send({ type: 'dash', x, y });
    } else {
      onCharge(null, pressedAt);
      send({ type: 'tap', x, y, power: tapPower((event.timeStamp - pressedAt) / 1000) });
    }
  }

  // Anulowanie (gest systemu, odrzucenie dłoni) i utrata przechwycenia w trakcie gestu: nic nie wysyłamy, bo gracz
  // nie puścił palca tam, gdzie chciał. Uzbrojona szarża zostaje uzbrojona — można naciągnąć jeszcze raz.
  function onInterrupt(event) {
    if (event.pointerId === pointerId) cancelGesture();
  }

  /** Obrona jest wciśnięta, gdy trzyma ją przycisk albo klawisz; zamiar idzie tylko przy zmianie. */
  function updateGuard() {
    const down = guardHold?.held() === true || guardKey;
    guardButton?.setAttribute('aria-pressed', String(down));
    if (down === guardDown) return;
    guardDown = down;
    send({ type: 'guard', down });
  }
  const guardHold = guardButton === null ? null : attachHoldButton(guardButton, { onPress: updateGuard, onRelease: updateGuard });

  const typing = (target) => TYPING_TAGS.includes(target?.tagName) || target?.isContentEditable === true;

  /** Miejsce myszy na arenie; null, gdy jeszcze się nie ruszyła albo areny nie ma. */
  const mousePoint = () => (mouse.isSeen ? toArena(mouse.x, mouse.y) : null);

  function showKeyAim() {
    const point = mousePoint();
    if (point !== null) onAim(point);
  }

  // Mysz słyszana w całym oknie: gdy klawisz idzie w dół, trzeba już wiedzieć, gdzie ona jest. Palec nie wisi nad ekranem.
  function onMouse(event) {
    if (event.pointerType === 'touch') return;
    mouse.x = event.clientX;
    mouse.y = event.clientY;
    mouse.isSeen = true;
    if (dashKeyAt !== null) showKeyAim();
  }

  function pressDashKey(atMs) {
    if (pointerId !== null && aiming) {
      setArmed(false); // naciągana właśnie proca: klawisz z niej rezygnuje
      return;
    }
    wasArmed = armed;
    dashKeyAt = atMs;
    setArmed(true);
    showKeyAim();
  }

  function releaseDashKey(atMs) {
    if (dashKeyAt === null) return;
    const point = atMs - dashKeyAt < keyHoldMs ? null : mousePoint();
    dashKeyAt = null;
    onAim(null);
    // Krótkie naciśnięcie przełącza uzbrojenie: proca czeka na przeciągnięcie myszą.
    if (point === null) {
      if (wasArmed) setArmed(false);
      return;
    }
    setArmed(false);
    send({ type: 'dash', x: point.x, y: point.y });
  }

  function onKeyDown(event) {
    // Powtórzenia trzymanego klawisza i skróty przeglądarki (Ctrl+S) to nie polecenia gry.
    if (event.repeat || event.ctrlKey || event.metaKey || event.altKey || typing(event.target)) return;
    if (event.code === keys.dash) pressDashKey(event.timeStamp);
    else if (event.code === keys.guard) {
      guardKey = true;
      updateGuard();
    }
  }

  function onKeyUp(event) {
    if (event.code === keys.dash) releaseDashKey(event.timeStamp);
    if (event.code !== keys.guard) return;
    guardKey = false;
    updateGuard();
  }

  // Okno straciło klawiaturę: puszczenia klawisza już nie zobaczymy, więc obrona nie może zostać wciśnięta, a proca
  // naciągnięta.
  function onBlur() {
    if (dashKeyAt !== null) setArmed(false);
    guardKey = false;
    updateGuard();
  }

  // Menu kontekstowe otwiera na telefonie długie przytrzymanie palca — a ładowanie stuknięcia właśnie nim jest.
  const onContextMenu = (event) => event.preventDefault();
  // Odrzucony touchstart wyłącza gesty przeglądarki dla dotyku na arenie (jak na kartce): bez tego szybkie
  // przeciągnięcie procy bywa brane za przewijanie. Wymaga nasłuchu niepasywnego.
  const onTouchStart = (event) => event.preventDefault();

  const previousStyle = {};
  for (const [name, value] of Object.entries(GESTURE_STYLE)) {
    previousStyle[name] = surface.style[name];
    surface.style[name] = value;
  }
  const dashClick = () => setArmed(!armed);
  const listeners = [
    [surface, 'pointerdown', onDown],
    [surface, 'pointermove', onMove],
    [surface, 'pointerup', onUp],
    [surface, 'pointercancel', onInterrupt],
    [surface, 'lostpointercapture', onInterrupt],
    [surface, 'contextmenu', onContextMenu],
    [surface, 'touchstart', onTouchStart, { passive: false }],
    [dashButton, 'click', dashClick],
    ...(keys === null
      ? []
      : [
          [keyTarget, 'keydown', onKeyDown],
          [keyTarget, 'keyup', onKeyUp],
          [keyTarget, 'blur', onBlur],
          [keyTarget, 'pointermove', onMouse],
        ]),
  ].filter(([target]) => target !== null);
  for (const [target, type, listener, options] of listeners) target.addEventListener(type, listener, options);
  dashButton?.setAttribute('aria-pressed', 'false');

  return {
    armDash(on = !armed) {
      setArmed(Boolean(on));
    },
    dashArmed: () => armed,
    destroy() {
      for (const [target, type, listener] of listeners) target.removeEventListener(type, listener);
      Object.assign(surface.style, previousStyle);
      if (pointerId !== null) {
        try {
          surface.releasePointerCapture(pointerId);
        } catch {
          /* przechwycenie już wygasło */
        }
      }
      cancelGesture();
      setArmed(false);
      guardKey = false;
      guardHold?.destroy();
      updateGuard();
    },
  };
}
