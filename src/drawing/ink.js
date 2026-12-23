// Tusz zawodnika (E15-03, D-27): obaj gracze mają go tyle samo, a kreska zużywa go tyle, ile ma długości. Pióro
// z limitem ma to samo wejście co model (beginStroke, addPoint, endStroke), więc wejście wskaźnika (input.js) nic
// o limicie nie wie, a Zabawa rysuje wprost w modelu. Limit dotyczy tylko pióra: gumka i „Cofnij” zmieniają model
// z pominięciem limitu, więc działają zawsze i oddają tusz.
//
// Znak gotowego oka (D-34) nie jest tuszem postaci: wskazuje tylko miejsce i wielkość (isInk). Nic więc nie kosztuje
// i da się go postawić także wtedy, gdy tusz się skończył.
//
// Zużycie liczy się ze zdarzeń modelu, a nie z ruchów pióra: wtedy zgadza się też po starciu, cofnięciu,
// wyczyszczeniu i po wczytaniu rysunku z pamięci karty.

import { APP_CONFIG } from '../config/app-config.js';
import { clampToSheet } from './strokes.js';

const { eyeSpotRole } = APP_CONFIG;
const { coordinateDecimals, defaultLineWidth } = APP_CONFIG.drawing;

// Kreska ucięta przez limit kończy się o krok zaokrąglenia współrzędnych (K-1) wcześniej: po zaokrągleniu jej końca
// zużycie nigdy nie przekracza limitu, więc host może sprawdzić rysunek gościa tą samą miarą.
const CUT_MARGIN = 10 ** -coordinateDecimals;

/**
 * Czy kreska jest tuszem postaci, a nie znakiem gotowego oka. Z samych znaków postać nie powstanie.
 * @param {{ role?: string }} stroke kreska K-1
 */
export const isInk = ({ role }) => role !== eyeSpotRole;

/**
 * Tusz jednej kreski w jednostkach rysunku: długość łamanej jej punktów, a kropka — także zapisana kilkoma punktami
 * w jednym miejscu, co może przyjść z sieci — zużywa tyle, ile ma średnicy. Grubość
 * pióra poza tym nic nie kosztuje, bo tak samo liczy masę silnik (pointWeight w fight/fighter-parser.js). Znak gotowego
 * oka nie zużywa nic.
 * @param {{ points: ReadonlyArray<number>, lineWidth: number, role?: string }} stroke kreska K-1
 */
export function strokeInk({ points, lineWidth, role }) {
  if (!isInk({ role })) return 0;
  let length = 0;
  for (let i = 2; i < points.length; i += 2) length += Math.hypot(points[i] - points[i - 2], points[i + 1] - points[i - 1]);
  return length > 0 ? length : lineWidth;
}

/**
 * Pióro z limitem tuszu — podaje się je wejściu wskaźnika zamiast modelu.
 * @param {ReturnType<typeof import('./strokes.js').createDrawing>} drawing
 * @param {{ limit: number, onLevel: (level: number) => void, onEmpty: () => void }} options
 *   limit — tusz na cały rysunek, w jednostkach rysunku; onLevel — ile tuszu zostało, od 1 (pełno) do 0: od razu przy
 *   tworzeniu i po każdej zmianie zużycia; onEmpty — tusz przerwał kreskę albo nie pozwolił jej zacząć. Przerwana kreska
 *   jest wtedy już skończona, chociaż palec jest jeszcze na kartce — gracz od razu widzi dlaczego
 */
export function createInkPen(drawing, { limit, onLevel, onEmpty }) {
  /** @type {Map<number, number>} kreska → jej tusz */
  const spent = new Map();
  let used = 0;
  let cutId = null; // kreska skończona przez limit: dalszy ruch tego samego palca już do niej nie dopisuje

  function measure(id) {
    const stroke = drawing.getStroke(id);
    if (!stroke) return; // kreskę usunięto, zanim doszło to zdarzenie — o niej powie „stroke-remove”
    const ink = strokeInk(stroke);
    used += ink - (spent.get(id) ?? 0);
    spent.set(id, ink);
  }

  function forget(id) {
    used -= spent.get(id) ?? 0;
    spent.delete(id);
    if (spent.size === 0) used = 0; // bez resztek po zaokrągleniach: pusta kartka to dokładnie pełny tusz
  }

  function measureAll() {
    spent.clear();
    used = 0;
    for (const { id } of drawing.strokes) measure(id);
  }

  const report = () => onLevel(Math.max(0, limit - used) / limit);

  const unsubscribe = drawing.subscribe(({ type, id }) => {
    if (type === 'stroke-start' || type === 'stroke-points') measure(id);
    else if (type === 'stroke-remove') forget(id);
    else if (type === 'clear' || type === 'load') measureAll();
    else return;
    report();
  });
  measureAll();
  report();

  return {
    get width() {
      return drawing.width;
    },
    get height() {
      return drawing.height;
    },

    /** Jak w modelu; null także wtedy, gdy tuszu nie starczy nawet na kropkę. */
    beginStroke(x, y, options = {}) {
      if (isInk(options) && used + (options.lineWidth ?? defaultLineWidth) > limit) {
        onEmpty();
        return null;
      }
      return drawing.beginStroke(x, y, options);
    },

    /** Jak w modelu, ale odcinek, na który brakuje tuszu, jest skracany, a kreska się na nim kończy. */
    addPoint(id, x, y) {
      const stroke = drawing.getStroke(id);
      if (!stroke || id === cutId) return false;
      if (!isInk(stroke)) return drawing.addPoint(id, x, y);
      const { points } = stroke;
      const fromX = points[points.length - 2];
      const fromY = points[points.length - 1];
      // Odcinek do punktu przyciętego do kartki, bo taki zapisze model: palec za krawędzią nie zużywa tuszu.
      const dx = clampToSheet(x, drawing.width) - fromX;
      const dy = clampToSheet(y, drawing.height) - fromY;
      const step = Math.hypot(dx, dy);
      const ink = spent.get(id);
      const length = points.length > 2 ? ink : 0; // tusz kropki zamienia się w długość kreski
      const room = limit - (used - ink) - length;
      if (!(step > room)) return drawing.addPoint(id, x, y); // także NaN — odrzuci go model
      const part = Math.max(0, room - CUT_MARGIN) / step;
      drawing.addPoint(id, fromX + dx * part, fromY + dy * part);
      cutId = id;
      drawing.endStroke(id);
      onEmpty();
      return false;
    },

    /** Jak w modelu; kreski skończonej przez limit nie kończy drugi raz. */
    endStroke: (id) => id !== cutId && drawing.endStroke(id),

    destroy: unsubscribe,
  };
}
