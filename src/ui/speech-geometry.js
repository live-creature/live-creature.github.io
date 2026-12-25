// Geometria dymka z wiadomością (D-47, E20-09): gdzie stoi przy głowie stworka i jaki ma kontur. Dymek stoi nad głową, lekko
// z boku; gdy nad nią nie ma miejsca — obok, przy górnym brzegu sceny. Omija tusz, więc nie zasłania stworka, dopóki scena na
// to pozwala. Kontur wygląda jak narysowany ręką: gładka krzywa przez punkty lekko zepchnięte z prostokąta. Bez DOM.

import { APP_CONFIG } from '../config/app-config.js';

const { edge, gap, tail, maxTail, lean, returnS } = APP_CONFIG.speech.place;
const REACH = gap + tail;

// Miejsce, w pikselach CSS.
const INK_MARGIN = 8; // tusz tak blisko dymka też mu przeszkadza
const SQUEEZE = 10; // o tyle dymek może zejść bliżej głowy, zanim stanie obok niej
const FLIP = 24; // o tyle musi brakować miejsca, żeby zmienił stronę: przy krawędzi nie skacze tam i z powrotem
const TIP_ASIDE = 4; // koniec ogonka celuje w bok głowy po stronie dymka

// Kontur, w pikselach CSS.
const CORNER = 17;
const STEP = 19; // odstęp punktów krzywej
const WOBBLE = 1.6; // o tyle najwyżej punkt schodzi z prostokąta
const TAIL_HALF = 8; // połowa szerokości ogonka przy dymku
const TAIL_BEND = 3; // ugięcie ogonka

const clamp = (value, low, high) => Math.max(low, Math.min(high, value));

/**
 * Miejsce dymka z pamięcią wybranej strony i tego, że stoi obok głowy: bez niej skakałby z każdym ruchem stworka.
 * @typedef {{ x: number, y: number, tipX: number, tipY: number }} BubbleSpot lewy górny róg dymka i koniec ogonka
 * @returns {{
 *   find: (head: import('../creature/head.js').HeadView, width: number, height: number, seconds: number, out: BubbleSpot) => void,
 *   renew: () => void,
 *   forget: () => void,
 * }} find — miejsce dymka o tych wymiarach przy głowie z tej klatki (piksele sceny), `seconds` po poprzedniej; renew — dymek
 *   innej wielkości albo nowa scena: strona zostaje, a miejsca nad głową szuka od nowa; forget — także strona od nowa
 */
export function createBubblePlace() {
  // Pola obiektu, a nie zmienne: ułamek zapisany do zmiennej z domknięcia to w V8 nowy obiekt w każdej klatce (§4.4).
  const state = {
    side: 0, // 1 — na prawo od głowy, −1 — na lewo, 0 — jeszcze nie wybrana
    isBeside: false,
    roomS: 0, // od ilu sekund nad głową jest znowu miejsce
  };

  function chooseSide(roomRight, roomLeft) {
    if (state.side === 0) {
      state.side = roomRight >= 0 || roomRight >= roomLeft ? 1 : -1;
      return;
    }
    const here = state.side > 0 ? roomRight : roomLeft;
    const there = state.side > 0 ? roomLeft : roomRight;
    if (here < -FLIP && there > here + FLIP) state.side = -state.side;
  }

  const intoScene = (head, width, x) => clamp(x, edge, Math.max(edge, head.width - edge - width));
  const leaningX = (head, width) => intoScene(head, width, head.x - (state.side > 0 ? lean : 1 - lean) * width);
  /** Górna krawędź dymka stojącego nad głową i nad tuszem, który ma pod sobą, np. uniesioną ręką. */
  function topAbove(head, width, height) {
    const x = leaningX(head, width);
    const ink = head.inkTop(x - INK_MARGIN, x + width + INK_MARGIN);
    return (ink < head.y ? ink : head.y) - REACH - height;
  }
  /** Brzeg tuszu w pasie wysokości; gdy go tam nie ma, zostaje sama głowa. */
  function inkBeside(head, fromY, toY, side) {
    const ink = head.inkSide(fromY - INK_MARGIN, toY + INK_MARGIN, side);
    return Number.isNaN(ink) ? head.x : ink;
  }

  function standAbove(head, width, height, out) {
    const need = (1 - lean) * width + edge;
    chooseSide(head.width - head.x - need, head.x - need);
    const y = topAbove(head, width, height);
    if (y < edge - SQUEEZE) return false;
    out.x = leaningX(head, width);
    out.y = Math.max(edge, y);
    out.tipX = head.x + state.side * TIP_ASIDE;
    out.tipY = head.y - gap;
    return true;
  }

  function standBeside(head, width, height, out) {
    const need = REACH + width + edge;
    const right = inkBeside(head, edge, edge + height, 1);
    const left = inkBeside(head, edge, edge + height, -1);
    chooseSide(head.width - right - need, left - need);
    const { side } = state;
    out.x = intoScene(head, width, side > 0 ? right + REACH : left - REACH - width);
    out.y = edge;
    // Ogonek celuje w brzeg głowy od strony dymka. Głowa to tu elipsa: w bok sięga jak tusz na wysokości twarzy, w górę do
    // czubka.
    const { faceX, faceY } = head;
    const awayX = (side > 0 ? out.x : out.x + width) - faceX;
    const awayY = clamp(faceY, edge, edge + height) - faceY;
    const away = Math.sqrt(awayX * awayX + awayY * awayY) || 1;
    out.tipX = faceX + (awayX / away) * (Math.abs(inkBeside(head, faceY, faceY, side) - faceX) + gap);
    out.tipY = faceY + (awayY / away) * (faceY - head.y + gap);
  }

  return {
    find(head, width, height, seconds, out) {
      if (state.isBeside) {
        state.roomS = topAbove(head, width, height) >= edge ? state.roomS + seconds : 0;
        state.isBeside = state.roomS < returnS;
      }
      if (!state.isBeside && !standAbove(head, width, height, out)) {
        state.isBeside = true;
        state.roomS = 0;
      }
      if (state.isBeside) standBeside(head, width, height, out);
    },
    renew() {
      state.isBeside = false;
    },
    forget() {
      state.side = 0;
      state.isBeside = false;
    },
  };
}

/** Liczba z [−1, 1), zawsze ta sama dla tego samego dymka i punktu: kontur nie może drgać z klatki na klatkę. */
function wobble(seed, index) {
  let hash = Math.imul(seed ^ Math.imul(index + 1, 0x9e3779b1), 0x85ebca6b);
  hash = Math.imul(hash ^ (hash >>> 13), 0xc2b2ae35);
  return ((hash ^ (hash >>> 16)) >>> 0) / 2 ** 31 - 1;
}

/**
 * Punkt na brzegu zaokrąglonego prostokąta, `distance` pikseli od początku górnej krawędzi w prawo, zepchnięty na zewnątrz
 * o `push`.
 */
function borderPoint(width, height, corner, distance, push) {
  const across = width - 2 * corner;
  const down = height - 2 * corner;
  const arc = (Math.PI / 2) * corner;
  const reach = corner + push;
  let left = distance;
  // Krawędzie po kolei: górna, prawa, dolna, lewa; za każdą narożnik.
  const edges = [
    [across, corner, corner, 1, 0],
    [down, width - corner, corner, 0, 1],
    [across, width - corner, height - corner, -1, 0],
    [down, corner, height - corner, 0, -1],
  ];
  for (const [length, startX, startY, dirX, dirY] of edges) {
    // Normalna na zewnątrz to kierunek krawędzi obrócony w lewo.
    if (left <= length) return [startX + dirX * left + dirY * reach, startY + dirY * left - dirX * reach];
    left -= length;
    if (left <= arc) {
      const turn = left / corner;
      const outX = dirY * Math.cos(turn) + dirX * Math.sin(turn);
      const outY = -dirX * Math.cos(turn) + dirY * Math.sin(turn);
      return [startX + dirX * length + outX * reach, startY + dirY * length + outY * reach];
    }
    left -= arc;
  }
  return [corner, corner - reach];
}

/** Gdzie na brzegu zaczyna się ogonek: odległość jak w borderPoint i kierunek do jego końca. Null, gdy koniec leży w dymku. */
function tailBase(width, height, corner, tipX, tipY) {
  const nearX = clamp(tipX, corner, width - corner);
  const nearY = clamp(tipY, corner, height - corner);
  const length = Math.hypot(tipX - nearX, tipY - nearY);
  if (!(length > corner + 3)) return null; // także brak końca (NaN)
  const dirX = (tipX - nearX) / length;
  const dirY = (tipY - nearY) / length;
  const turn = (Math.atan2(dirX, -dirY) + 2 * Math.PI) % (2 * Math.PI); // od góry w prawo
  const across = width - 2 * corner;
  const down = height - 2 * corner;
  const along = [
    nearX - corner,
    across + nearY - corner,
    across + down + width - corner - nearX,
    2 * across + down + height - corner - nearY,
  ][Math.floor(turn / (Math.PI / 2)) % 4];
  return { distance: along + corner * turn, dirX, dirY, length: Math.min(length - corner, maxTail) };
}

const at = (x, y) => `${x.toFixed(1)} ${y.toFixed(1)}`;

/**
 * Kontur dymka o tych wymiarach, w jego własnych współrzędnych (0, 0 — lewy górny róg). Nierówności powstają raz, więc nie
 * drgają, a dymek idący za głową przerysowuje sam ogonek.
 * @param {number} width
 * @param {number} height
 * @param {number} seed liczba całkowita: każdy dymek ma swoje nierówności
 * @returns {(tipX: number, tipY: number) => string} ścieżka do atrybutu `d` z ogonkiem w stronę tego punktu; NaN — bez ogonka
 */
export function createOutline(width, height, seed) {
  const corner = Math.min(CORNER, width / 2, height / 2);
  const total = 2 * (width + height) - (8 - 2 * Math.PI) * corner;
  const count = Math.max(10, Math.round(total / STEP));
  const step = total / count;
  const border = (distance, push) => borderPoint(width, height, corner, (distance + total) % total, push);
  const points = Array.from({ length: count }, (_, k) => border(k * step, WOBBLE * wobble(seed, k)));
  // Gładka krzywa jak w kresce rysunku (drawing/smoothing.js): przez środki odcinków, a punkty są jej punktami kontrolnymi.
  const middles = points.map(([x, y], k) => {
    const [nextX, nextY] = points[(k + 1) % count];
    return at((x + nextX) / 2, (y + nextY) / 2);
  });
  const bends = points.map(([x, y]) => `Q${at(x, y)} `);
  const whole = `M${middles[count - 1]}${bends.map((bend, k) => bend + middles[k]).join('')}Z`;

  return (tipX, tipY) => {
    const base = tailBase(width, height, corner, tipX, tipY);
    if (base === null) return whole;
    const { distance, dirX, dirY, length } = base;
    // Ogonek zabiera punkty, na których stoi, a reszta konturu się nie rusza.
    const room = TAIL_HALF + STEP / 3;
    const first = Math.ceil((distance + room) / step);
    const last = Math.floor((distance - room + total) / step);
    const [fromX, fromY] = border(distance + TAIL_HALF, 0);
    const [toX, toY] = border(distance - TAIL_HALF, 0);
    const [rootX, rootY] = border(distance, 0);
    const endX = rootX + dirX * length;
    const endY = rootY + dirY * length;
    const from = at(fromX, fromY);
    const to = at(toX, toY);
    let path = `M${from}`;
    for (let k = first; k <= last; k += 1) path += bends[k % count] + (k < last ? middles[k % count] : to);
    // Oba boki ogonka uginają się w tę samą stronę, jak przy jednym ruchu ręki.
    const aside = (x, y) => at((x + endX) / 2 - dirY * TAIL_BEND, (y + endY) / 2 + dirX * TAIL_BEND);
    return `${path}Q${aside(toX, toY)} ${at(endX, endY)}Q${aside(fromX, fromY)} ${from}Z`;
  };
}
