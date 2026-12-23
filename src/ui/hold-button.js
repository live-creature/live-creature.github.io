// Przycisk trzymany palcem (E16-08): liczy się chwila naciśnięcia i chwila puszczenia, a nie kliknięcie. Wspólny dla
// obrony (fight-input.js) i przycisków pada na telefonie (fight-pad.js). Każdy taki przycisk ma własny wskaźnik, więc
// dwa kciuki działają naraz, a palec, który zjechał z przycisku, dalej go trzyma.

// Gest zaczyna tylko główny przycisk: lewy przycisk myszy, dotyk palca albo czubek pióra.
const MAIN_BUTTON = 0;

// Style ustawiane na samym elemencie, żeby działał niezależnie od arkuszy CSS (jak na kartce, §4.2): przeglądarka nie
// zabiera palca na przewijanie, a długie przytrzymanie nie zaznacza tekstu.
const GESTURE_STYLE = Object.freeze({ touchAction: 'none', userSelect: 'none' });

/**
 * @param {HTMLElement} button
 * @param {{ onPress: (atMs: number) => void, onRelease: (atMs: number, isDone: boolean) => void }} options
 *   onPress — naciśnięcie, chwila na zegarze zdarzeń; przychodzi drugi raz bez puszczenia, gdy przeglądarka zgubiła
 *   puszczenie poprzedniego wskaźnika i przycisk przejął nowy; onRelease — puszczenie; isDone: false — gest przerwał
 *   system albo odpięcie, a nie gracz
 * @returns {{ held: () => boolean, destroy: () => void }} destroy — puszcza trzymany przycisk i odpina wszystko
 */
export function attachHoldButton(button, { onPress, onRelease }) {
  let pointer = null; // wskaźnik, który trzyma przycisk

  function onDown(event) {
    if (event.button !== MAIN_BUTTON) return;
    // Nowe naciśnięcie przejmuje przycisk także wtedy, gdy poprzedni wskaźnik nie puścił: przeglądarka mogła zgubić
    // jego puszczenie, a wtedy przycisk zostałby wciśnięty na zawsze. Teraz puści go ten wskaźnik.
    pointer = event.pointerId;
    try {
      button.setPointerCapture(event.pointerId);
    } catch {
      /* bez przechwycenia puszczenie poza przyciskiem przepada — przycisk puści wtedy następne naciśnięcie */
    }
    button.setAttribute('aria-pressed', 'true');
    onPress(event.timeStamp);
  }

  function release(atMs, isDone) {
    pointer = null;
    button.setAttribute('aria-pressed', 'false');
    onRelease(atMs, isDone);
  }

  const onUp = (event) => {
    if (event.pointerId === pointer) release(event.timeStamp, true);
  };
  const onInterrupt = (event) => {
    if (event.pointerId === pointer) release(event.timeStamp, false);
  };
  // Menu kontekstowe otwiera na telefonie długie przytrzymanie palca.
  const onContextMenu = (event) => event.preventDefault();

  const previousStyle = {};
  for (const [name, value] of Object.entries(GESTURE_STYLE)) {
    previousStyle[name] = button.style[name];
    button.style[name] = value;
  }
  const listeners = [
    ['pointerdown', onDown],
    ['pointerup', onUp],
    ['pointercancel', onInterrupt],
    ['lostpointercapture', onInterrupt],
    ['contextmenu', onContextMenu],
  ];
  for (const [type, listener] of listeners) button.addEventListener(type, listener);
  button.setAttribute('aria-pressed', 'false');

  return {
    held: () => pointer !== null,
    destroy() {
      for (const [type, listener] of listeners) button.removeEventListener(type, listener);
      Object.assign(button.style, previousStyle);
      if (pointer === null) return;
      try {
        button.releasePointerCapture(pointer);
      } catch {
        /* przechwycenie już wygasło */
      }
      release(performance.now(), false);
    },
  };
}
