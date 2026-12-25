// Głowa stworka na scenie (K-3 wersja 15, E20-09): idzie za nią dymek z wiadomością (D-47). Miejsca — czubek głowy i twarz —
// wybiera się raz, z rysunku w spoczynku, i przypina do osi ciała jak oczy, więc klatka tylko je przelicza. Host i lustro
// gościa mają ten sam szkielet, więc dymek stoi u obu nad tym samym. Silnik mówi też, gdzie na scenie jest tusz: dymek ma
// go omijać. Bez DOM; gdy nikt za głową nie idzie, nic się nie liczy.

import { sheetScale } from '../drawing/canvas.js';
import { logger } from '../utils/logger.js';

// Bez oczu głową jest początek osi ciała — taka jej część.
const HEAD_SHARE = 0.25;

/**
 * Czubek głowy i twarz jako przypięcia do osi (s, d) — jak punkty kresek i oczy. Z oczami czubek to najwyższy tusz nad nimi
 * (włosy, uszy, kapelusz), a twarz ich środek; bez oczu — najwyższy tusz początku osi i sam ten początek.
 * @param {Pick<ReturnType<typeof import('./creature-parser.js').describeWithSkeleton>, 'axis' | 'strokes' | 'eyes'>} description
 *   opis postaci z parsera hosta albo ze szkieletu (lustro)
 * @returns {{ top: { s: number, d: number, rise: number }, face: { s: number, d: number } }} rise — o ile tusz (albo gotowe
 *   oko) sięga nad przypięty punkt, w jednostkach rysunku
 */
export function headSpot({ axis, strokes, eyes }) {
  const { headX, headY, dirX, dirY, normX, normY, length } = axis;
  const face = { s: HEAD_SHARE / 2, d: 0 };
  let from = -Infinity;
  let to = Infinity;
  if (eyes.length > 0) {
    from = Infinity;
    to = -Infinity;
    face.s = 0;
    for (const { s, d, radius } of eyes) {
      const x = headX + dirX * s * length + normX * d;
      from = Math.min(from, x - 2 * radius);
      to = Math.max(to, x + 2 * radius);
      face.s += s / eyes.length;
      face.d += d / eyes.length;
    }
  }
  let top = null;
  let highest = Infinity;
  const consider = (y, s, d, rise) => {
    if (y - rise >= highest) return;
    highest = y - rise;
    top = { s, d, rise };
  };
  for (const { s, d, radius } of eyes) consider(headY + dirY * s * length + normY * d, s, d, radius);
  const search = (isHead) => {
    for (const { points, pins, lineWidth } of strokes) {
      for (let i = 0; i < points.length; i += 2) {
        if (isHead(points[i], pins[i])) consider(points[i + 1], pins[i], pins[i + 1], lineWidth / 2);
      }
    }
  };
  search(eyes.length > 0 ? (x) => x >= from && x <= to : (x, s) => s <= HEAD_SHARE);
  // Oś kropki jest dłuższa niż kropka, więc jej tusz leży dalej niż głowa.
  if (top === null) search(() => true);
  return { top, face };
}

/**
 * Głowa na scenie w bieżącej klatce, w pikselach CSS od lewego górnego rogu sceny. Ten sam obiekt w każdej klatce.
 * @typedef {{
 *   x: number, y: number, faceX: number, faceY: number, width: number, height: number,
 *   inkTop: (fromX: number, toX: number) => number,
 *   inkSide: (fromY: number, toY: number, side: 1 | -1) => number,
 * }} HeadView
 *   x, y — czubek głowy; faceX, faceY — twarz; width, height — scena; inkTop — jak wysoko sięga tusz w tym pasie szerokości;
 *   inkSide — jak daleko w prawo (1) albo w lewo (−1) sięga w tym pasie wysokości; NaN, gdy go tam nie ma
 */

/**
 * @param {{
 *   description: Parameters<typeof headSpot>[0],
 *   strokes: ReadonlyArray<{ lineWidth: number, points: ArrayLike<number> }>,
 *   locate: ReturnType<typeof import('./skin.js').createSkin>['locate'],
 *   frame: { x: number, y: number, width: number, height: number },
 * }} options strokes i locate — kreski i punkt osi w bieżącej pozie; frame — prostokąt rysunku wpisywany w scenę, ten sam
 *   obiekt, który dostaje renderer
 * @returns {{
 *   follow: (listener: (head: HeadView) => void) => () => void,
 *   show: (size: { width: number, height: number }) => void,
 *   clear: () => void,
 * }} follow — słuchacz dostaje głowę od razu, jeśli scena jest już narysowana, a potem w każdej klatce; show — nowa klatka
 *   w scenie tego rozmiaru
 */
export function createHeadFollow({ description, strokes, locate, frame }) {
  const { top, face } = headSpot(description);
  const listeners = new Set();
  const place = { x: 0, y: 0, dirX: 0, dirY: 0 };
  // Przejście jednostki rysunku → piksele sceny: skala i położenie rogu rysunku. W tablicy, bo ułamek zapisany do zmiennej
  // z domknięcia to w V8 nowy obiekt w każdej klatce (§4.4).
  const view = new Float64Array(3);
  let drawnSize = null;

  const head = {
    x: 0,
    y: 0,
    faceX: 0,
    faceY: 0,
    width: 0,
    height: 0,
    inkTop(fromX, toX) {
      const scale = view[0];
      const offsetX = view[1];
      const offsetY = view[2];
      const from = (fromX - offsetX) / scale;
      const to = (toX - offsetX) / scale;
      let highest = Infinity;
      for (let k = 0; k < strokes.length; k += 1) {
        const { points, lineWidth } = strokes[k];
        for (let i = 0; i < points.length; i += 2) {
          if (points[i] >= from && points[i] <= to) highest = Math.min(highest, points[i + 1] - lineWidth / 2);
        }
      }
      return highest === Infinity ? NaN : highest * scale + offsetY;
    },
    inkSide(fromY, toY, side) {
      const scale = view[0];
      const offsetX = view[1];
      const offsetY = view[2];
      const from = (fromY - offsetY) / scale;
      const to = (toY - offsetY) / scale;
      let farthest = -Infinity;
      for (let k = 0; k < strokes.length; k += 1) {
        const { points, lineWidth } = strokes[k];
        for (let i = 0; i < points.length; i += 2) {
          if (points[i + 1] >= from && points[i + 1] <= to) farthest = Math.max(farthest, points[i] * side + lineWidth / 2);
        }
      }
      return farthest === -Infinity ? NaN : farthest * side * scale + offsetX;
    },
  };

  function measure(size) {
    const scale = sheetScale(frame, size);
    view[0] = scale;
    view[1] = (size.width - frame.width * scale) / 2 - frame.x * scale;
    view[2] = (size.height - frame.height * scale) / 2 - frame.y * scale;
    locate(top.s, top.d, place);
    head.x = place.x * scale + view[1];
    head.y = (place.y - top.rise) * scale + view[2];
    locate(face.s, face.d, place);
    head.faceX = place.x * scale + view[1];
    head.faceY = place.y * scale + view[2];
    head.width = size.width;
    head.height = size.height;
  }

  // Błąd słuchacza nie zatrzymuje animacji (§4.1).
  function tell(listener) {
    try {
      listener(head);
    } catch (error) {
      logger.error('creature', error);
    }
  }

  return {
    follow(listener) {
      listeners.add(listener);
      if (drawnSize !== null) {
        measure(drawnSize);
        tell(listener);
      }
      return () => {
        listeners.delete(listener);
      };
    },
    show(size) {
      drawnSize = size;
      if (listeners.size === 0) return;
      measure(size);
      for (const listener of listeners) tell(listener);
    },
    clear() {
      listeners.clear();
      drawnSize = null;
    },
  };
}
