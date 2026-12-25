// Smuga za szarżującym (E20-07): kilka cienkich, bladych kresek jego atramentu po drodze, którą właśnie przeleciał. Szarża
// różni się od zwykłego susa ceną i siłą ciosu, a z boku wyglądała tak samo. Smuga ma być lekka (życzenie użytkownika):
// zaczyna się dopiero za zawodnikiem, zwęża do zera na obu końcach i znika razem z szarżą.
// To sam wygląd: droga jest z położeń środka ciała, które widzi ta strona, więc nic nie idzie siecią. Czas bierze ze świata,
// jak plamy tuszu (ink-splash.js): po ciosie smuga staje razem z walką.
// Bez alokacji w klatce (§4.4) i bez DOM: rysuje na podanym kontekście, w jednostkach areny. Parametry w fight-config.js
// (grupa scene.trail).

import { FIGHT_CONFIG } from './fight-config.js';

/**
 * @param {number} size wielkość zawodnika w jednostkach areny
 * @param {typeof FIGHT_CONFIG} [config]
 * @returns {{
 *   follow: (x: number, y: number, time: number, isDashing: boolean) => void,
 *   draw: (ctx: CanvasRenderingContext2D, color: string) => void,
 * }} follow — raz na klatkę: środek ciała i chwila świata w sekundach; isDashing — czy zawodnik jest w szarży; draw — smuga
 *   w podanym atramencie; bez świeżej szarży nie rysuje nic
 */
export function createDashTrail(size, config = FIGHT_CONFIG) {
  const { fromS, lifeS, widestAt, step, line, alpha, streaks } = config.scene.trail;
  // Ślady drogi w kółko: najstarszy ustępuje nowemu. Tyle miejsca starcza na całą smugę najszybszego wystrzału.
  const capacity = 2 + Math.ceil((lifeS * config.controls.dash.maxSpeed) / step);
  const xs = new Float64Array(capacity);
  const ys = new Float64Array(capacity);
  const times = new Float64Array(capacity);
  let count = 0;
  let newest = 0;
  let now = 0;

  /** Numer śladu, za którym jest back nowszych. */
  const past = (back) => (newest - back + capacity) % capacity;

  /** Punkt brzegu kreski przy jednym śladzie: side 1 i −1 to dwa brzegi, a tam, gdzie kreski już nie ma, schodzą się. */
  function putEdge(ctx, back, offset, untilS, side, isFirst) {
    const at = past(back);
    // Kierunek drogi między sąsiednimi śladami; na końcach z jednej strony.
    const ahead = past(Math.max(0, back - 1));
    const behind = past(Math.min(count - 1, back + 1));
    const alongX = xs[ahead] - xs[behind];
    const alongY = ys[ahead] - ys[behind];
    const length = Math.sqrt(alongX * alongX + alongY * alongY);
    const share = (now - times[at] - fromS) / (untilS - fromS); // 0 — początek kreski za ciałem, 1 — koniec
    const width = line * Math.max(0, Math.min(share / widestAt, (1 - share) / (1 - widestAt)));
    const across = length > 0 ? (offset * size + (side * width) / 2) / length : 0;
    const x = xs[at] - alongY * across;
    const y = ys[at] + alongX * across;
    if (isFirst) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }

  return {
    follow(x, y, time, isDashing) {
      now = time;
      while (count > 0 && !(now - times[past(count - 1)] <= lifeS)) count -= 1;
      if (!isDashing) return;
      const movedX = x - xs[newest];
      const movedY = y - ys[newest];
      if (count > 0 && movedX * movedX + movedY * movedY < step * step * size * size) return;
      newest = (newest + 1) % capacity;
      xs[newest] = x;
      ys[newest] = y;
      times[newest] = time;
      count = Math.min(capacity, count + 1);
    },
    draw(ctx, color) {
      if (count < 2) return;
      ctx.fillStyle = color;
      ctx.globalAlpha = alpha;
      ctx.beginPath();
      for (let i = 0; i < streaks.length; i += 1) {
        const { offset, long } = streaks[i];
        const untilS = lifeS * long;
        for (let back = 0; back < count; back += 1) putEdge(ctx, back, offset, untilS, 1, back === 0);
        for (let back = count - 1; back >= 0; back -= 1) putEdge(ctx, back, offset, untilS, -1, false);
      }
      ctx.fill();
    },
  };
}
