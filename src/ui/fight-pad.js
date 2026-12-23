// Pad Pojedynku na telefonie (E16-08, D-39): dwa kciuki dają te same zamiary (K-6) co mysz w fight-input.js.
//   - Lewy: drążek. Pojawia się tam, gdzie kciuk dotknie lewej części ekranu, i prowadzi marsz, dopóki jest wychylony.
//   - Prawy: skok, szarża i obrona. Skok i szarża ładują się, póki przycisk jest trzymany, a ruszają po puszczeniu —
//     w stronę, w którą wychylony jest drążek. Bez drążka skok idzie w górę, a szarża na przeciwnika.
// Pad nie zna walki (§3.3): gdzie stoi zawodnik, dostaje od trybu, a zamiar z punktem buduje sam — mysz odpycha zawodnika
// od palca, więc punkt leży po przeciwnej stronie środka ciała niż kierunek ruchu.
// Wygląd: styles/arena.css; drążek i przyciski mają tam wielkość, a tu tylko położenie.

import { attachHoldButton } from './hold-button.js';

// Drążek: część promienia, poniżej której kciuk tylko leży (martwe pole), i od której marsz jest pełny; między nimi —
// pół prędkości. Dwa kroki zamiast płynnej prędkości, bo każda zmiana to wiadomość do hosta.
const DEAD_ZONE = 0.25;
const FULL_FROM = 0.6;
// Skok w bok wznosi się co najmniej tyle na jednostkę drogi: kciuk trzymany poziomo ma dawać skok, a nie ślizg.
const JUMP_RISE = 0.35;
// Odległość punktu stuknięcia od środka ciała, w wielkościach zawodnika: na pewno w zasięgu stuknięcia.
const TAP_REACH = 0.25;

/**
 * Podpina pad do gotowych elementów widoku; ich układ i nazwy należą do ekranu walki (fight-ui.js).
 * @param {{ stick: HTMLElement, base: HTMLElement, jumpButton: HTMLElement, dashButton: HTMLElement,
 *   guardButton: HTMLElement }} elements stick — część ekranu dla lewego kciuka; base — drążek w niej: jego szerokość to
 *   dwa promienie wychylenia, a wychylenie dostaje w zmiennych CSS --tilt-x i --tilt-y (−1…1)
 * @param {{
 *   self: () => { x: number, y: number, size: number, foeSide: number } | null,
 *   send: (intent: { type: string, x?: number, y?: number, power?: number, down?: boolean }) => void,
 *   tapPower: (heldS: number) => number,
 *   pull: Readonly<{ min: number, max: number }>,
 *   onAim?: (point: { x: number, y: number } | null) => void,
 * }} options self — środek ciała i wielkość własnego zawodnika w jednostkach areny i strona, po której jest przeciwnik
 *   (−1 albo 1), null — nie ma areny; send — odbiorca zamiarów; tapPower — siła 0…1 z czasu przytrzymania w sekundach,
 *   wspólna dla skoku i szarży; pull — najkrótszy i pełny naciąg szarży w wielkościach zawodnika; onAim — punkt naciągu
 *   do linii celowania, null — koniec
 * @returns {{ update: (nowMs: number) => void, destroy: () => void }} update — raz na klatkę, z chwilą na zegarze zdarzeń:
 *   linia celowania idzie za drążkiem, ładowaniem i zawodnikiem; destroy — puszcza wszystko, także marsz i obronę,
 *   i odpina pad
 */
export function attachFightPad({ stick, base, jumpButton, dashButton, guardButton }, { self, send, tapPower, pull, onAim = () => {} }) {
  const tilt = { x: 0, y: 0 }; // wychylenie drążka, w kole jednostkowym
  let pointer = null; // wskaźnik na drążku
  let walked = 0; // ostatnio wysłany marsz
  let dashSince = null; // od kiedy ładuje się szarża, null — nie ładuje się

  function walk() {
    const amount = Math.abs(tilt.x);
    const share = amount < DEAD_ZONE ? 0 : Math.sign(tilt.x) * (amount < FULL_FROM ? 0.5 : 1);
    if (share === walked) return;
    walked = share;
    send({ type: 'walk', x: share });
  }

  function moveStick(event) {
    const { left, top, width } = base.getBoundingClientRect();
    const radius = width / 2;
    if (!(radius > 0)) return;
    const x = (event.clientX - left - radius) / radius;
    const y = (event.clientY - top - radius) / radius;
    const over = Math.max(1, Math.hypot(x, y));
    tilt.x = x / over;
    tilt.y = y / over;
    base.style.setProperty('--tilt-x', String(tilt.x));
    base.style.setProperty('--tilt-y', String(tilt.y));
    walk();
  }

  function onDown(event) {
    if (event.button !== 0) return;
    // Drążek trzyma jeden kciuk, a inny palec go nie przejmuje. Wskaźnik, którego strefa już nie trzyma, zgubił puszczenie:
    // wtedy drążek bierze nowe dotknięcie.
    if (pointer !== null && event.pointerId !== pointer && stick.hasPointerCapture(pointer)) return;
    pointer = event.pointerId;
    // Drążek staje pod kciukiem: gracz nie patrzy na niego, tylko na walkę.
    const zone = stick.getBoundingClientRect();
    base.style.left = `${event.clientX - zone.left}px`;
    base.style.top = `${event.clientY - zone.top}px`;
    stick.classList.add('pad__stick--held');
    try {
      stick.setPointerCapture(event.pointerId);
    } catch {
      /* bez przechwycenia drążek działa w obrębie swojej części ekranu */
    }
    moveStick(event);
  }

  function onMove(event) {
    if (event.pointerId === pointer) moveStick(event);
  }

  function letGo() {
    pointer = null;
    stick.classList.remove('pad__stick--held');
    base.removeAttribute('style'); // wraca na miejsce z arkusza
    tilt.x = 0;
    tilt.y = 0;
    walk();
  }
  const onEnd = (event) => {
    if (event.pointerId === pointer) letGo();
  };

  /** Kierunek drążka wychylonego poza martwe pole; null — puszczony. */
  function direction() {
    const length = Math.hypot(tilt.x, tilt.y);
    return length < DEAD_ZONE ? null : { x: tilt.x / length, y: tilt.y / length };
  }

  /** Punkt areny po przeciwnej stronie zawodnika niż ruch w kierunku (x, y). */
  function behind(me, { x, y }, distance) {
    const length = Math.hypot(x, y);
    return { x: me.x - (x / length) * distance * me.size, y: me.y - (y / length) * distance * me.size };
  }

  function jump(heldS) {
    const me = self();
    if (me === null) return;
    const to = direction();
    // W dół się nie skacze: drążek ściągnięty do siebie daje skok w bok albo w miejscu.
    const aim = to === null || (to.x === 0 && to.y > 0) ? { x: 0, y: -1 } : { x: to.x, y: Math.min(to.y, -JUMP_RISE * Math.abs(to.x)) };
    send({ type: 'tap', ...behind(me, aim, TAP_REACH), power: tapPower(heldS) });
  }

  function dashPoint(heldS) {
    const me = self();
    if (me === null) return null;
    const power = tapPower(heldS);
    // O włos ponad najkrótszy naciąg: równy mógłby po zaokrągleniu znaczyć rezygnację.
    return behind(me, direction() ?? { x: me.foeSide, y: 0 }, pull.min * 1.01 + (pull.max - pull.min * 1.01) * power);
  }

  let jumpSince = 0;
  const holds = [
    attachHoldButton(jumpButton, {
      onPress: (atMs) => {
        jumpSince = atMs;
      },
      onRelease: (atMs, isDone) => {
        if (isDone) jump((atMs - jumpSince) / 1000);
      },
    }),
    attachHoldButton(dashButton, {
      onPress: (atMs) => {
        dashSince = atMs;
      },
      onRelease: (atMs, isDone) => {
        const point = isDone ? dashPoint((atMs - dashSince) / 1000) : null;
        dashSince = null;
        onAim(null);
        if (point !== null) send({ type: 'dash', ...point });
      },
    }),
    attachHoldButton(guardButton, {
      onPress: () => guard(true),
      onRelease: () => guard(false),
    }),
  ];
  let guarding = false;
  function guard(down) {
    if (down === guarding) return;
    guarding = down;
    send({ type: 'guard', down });
  }

  const preventDefault = (event) => event.preventDefault(); // przewijanie i menu długiego przytrzymania
  const listeners = [
    ['pointerdown', onDown],
    ['pointermove', onMove],
    ['pointerup', onEnd],
    ['pointercancel', onEnd],
    ['lostpointercapture', onEnd],
    ['contextmenu', preventDefault],
    ['touchstart', preventDefault, { passive: false }],
  ];
  for (const [type, listener, options] of listeners) stick.addEventListener(type, listener, options);

  return {
    update(nowMs) {
      if (dashSince !== null) onAim(dashPoint((nowMs - dashSince) / 1000));
    },
    destroy() {
      for (const [type, listener] of listeners) stick.removeEventListener(type, listener);
      letGo();
      for (const hold of holds) hold.destroy();
    },
  };
}
