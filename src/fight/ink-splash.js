// Plamy tuszu (E18-03): cios wybija z trafionego krople jego atramentu. Lecą od atakującego, spadają i zostają na
// platformie, aż wyschną — mocny cios widać więc jeszcze chwilę po nim, a po rundzie widać, gdzie toczyła się walka.
// To sam wygląd: krople niczego nie dotykają i nie są częścią walki, więc nie idą siecią — gość ma to samo zdarzenie (K-6)
// i własne krople. Czas bierze ze świata (shownTime), a nie z ekranu: stają razem z walką po ciosie i zwalniają po ostatnim.
// Koszt: stała liczba kropel i jedno wypełnienie na zawodnika, bez alokacji w klatce (§4.4).
// Bez DOM: rysuje na podanym kontekście, w jednostkach areny. Parametry w fight-config.js (grupa scene.splash).

import { FIGHT_CONFIG } from './fight-config.js';

const FREE = 0;
const FLYING = 1;
const STAIN = 2;
// Dłuższy skok czasu to nie ruch, tylko przerwa (gość dogania hosta): kropla przeleciałaby przez platformę.
const MAX_JUMP_S = 0.2;

/**
 * @param {import('./arena.js').Arena} arena
 * @param {{ config?: typeof FIGHT_CONFIG, random?: () => number }} [options]
 * @returns {{
 *   burst: (blow: { x: number, y: number, victim: number, damage: number, life: number, dash?: boolean },
 *     side: number) => void,
 *   step: (time: number) => void,
 *   drawStains: (ctx: CanvasRenderingContext2D, colors: ReadonlyArray<string>) => void,
 *   drawDrops: (ctx: CanvasRenderingContext2D, colors: ReadonlyArray<string>) => void,
 *   count: () => { drops: number, stains: number },
 * }} burst — cios (zdarzenie `hit` z K-6), side — w którą stronę leci tusz: 1 — w prawo; step — chwila świata w sekundach,
 *   raz na klatkę; drawStains — plamy na platformie (pod zawodnikami), drawDrops — krople w locie (nad nimi); colors —
 *   atrament każdego zawodnika
 */
export function createInkSplash(arena, { config = FIGHT_CONFIG, random = Math.random } = {}) {
  const { splash } = config.scene;
  const { capacity, drops, perDamage, dashFactor, lastFactor, radius, speed, fan, lift } = splash;
  const { stretch, maxStretch, stain, stainS, dryS, alpha } = splash;
  const size = config.arena.fighterSize;
  const gravity = config.motion.body.gravity * size;
  const { platform, view } = arena;
  const bottom = view.y + view.height + size;
  const state = new Uint8Array(capacity);
  const owner = new Uint8Array(capacity);
  const [x, y, velocityX, velocityY, radii, landedAt] = Array.from({ length: 6 }, () => new Float64Array(capacity));
  let next = 0; // najstarsza kropla ustępuje nowej
  let now = NaN;

  const between = ([from, to], share) => from + (to - from) * share;

  function land(k, time) {
    state[k] = STAIN;
    y[k] = platform.y;
    landedAt[k] = time;
  }

  return {
    burst(blow, side) {
      const factor = (blow.dash ? dashFactor : 1) * (blow.life === 0 ? lastFactor : 1);
      const count = Math.round((drops + perDamage * blow.damage) * factor);
      for (let i = 0; i < Math.min(count, capacity); i += 1) {
        const k = next;
        next = (next + 1) % capacity;
        const angle = fan * (random() - 0.5);
        // Wachlarz wokół kierunku ciosu, uniesiony: kropla lecąca płasko spadałaby od razu pod nogi.
        const [alongX, alongY] = [side * Math.cos(angle) + side * lift * Math.sin(angle), Math.sin(angle) - lift * Math.cos(angle)];
        const pace = (between(speed, random()) * size) / Math.hypot(1, lift);
        state[k] = FLYING;
        owner[k] = blow.victim;
        x[k] = blow.x;
        y[k] = blow.y;
        velocityX[k] = alongX * pace;
        velocityY[k] = alongY * pace;
        radii[k] = between(radius, random() ** 2); // dużo drobnych, mało wielkich
      }
    },
    step(time) {
      const dt = time - now;
      now = time;
      if (!(dt > 0 && dt <= MAX_JUMP_S)) return;
      for (let k = 0; k < capacity; k += 1) {
        if (state[k] === STAIN && time - landedAt[k] >= stainS) state[k] = FREE;
        if (state[k] !== FLYING) continue;
        velocityY[k] += gravity * dt;
        const before = y[k];
        x[k] += velocityX[k] * dt;
        y[k] += velocityY[k] * dt;
        const isOver = x[k] >= platform.minX && x[k] <= platform.maxX;
        if (isOver && before <= platform.y && y[k] >= platform.y) land(k, time);
        else if (y[k] > bottom) state[k] = FREE;
      }
    },
    drawStains(ctx, colors) {
      ctx.globalAlpha = alpha;
      for (let who = 0; who < colors.length; who += 1) {
        ctx.fillStyle = colors[who];
        ctx.beginPath();
        for (let k = 0; k < capacity; k += 1) {
          if (state[k] !== STAIN || owner[k] !== who) continue;
          // Schnie, kurcząc się: blaknięcie wymagałoby osobnego wypełnienia dla każdej plamy.
          const wet = Math.min(1, (stainS - (now - landedAt[k])) / dryS);
          if (!(wet > 0)) continue;
          ctx.moveTo(x[k] + stain[0] * radii[k] * wet, y[k]);
          ctx.ellipse(x[k], y[k], stain[0] * radii[k] * wet, stain[1] * radii[k] * wet, 0, 0, 2 * Math.PI);
        }
        ctx.fill();
      }
    },
    drawDrops(ctx, colors) {
      ctx.globalAlpha = alpha;
      for (let who = 0; who < colors.length; who += 1) {
        ctx.fillStyle = colors[who];
        ctx.beginPath();
        for (let k = 0; k < capacity; k += 1) {
          if (state[k] !== FLYING || owner[k] !== who) continue;
          // W locie kropla wyciąga się wzdłuż ruchu.
          const long = Math.min(maxStretch, 1 + (stretch * Math.hypot(velocityX[k], velocityY[k])) / size);
          const angle = Math.atan2(velocityY[k], velocityX[k]);
          ctx.moveTo(x[k] + radii[k] * long * Math.cos(angle), y[k] + radii[k] * long * Math.sin(angle));
          ctx.ellipse(x[k], y[k], radii[k] * long, radii[k] / long, angle, 0, 2 * Math.PI);
        }
        ctx.fill();
      }
    },
    count() {
      let [flying, stains] = [0, 0];
      for (let k = 0; k < capacity; k += 1) {
        if (state[k] === FLYING) flying += 1;
        else if (state[k] === STAIN) stains += 1;
      }
      return { drops: flying, stains };
    },
  };
}
