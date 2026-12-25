// Tor szarży przy celowaniu (E20-07, D-25): którędy zawodnik poleci po puszczeniu procy i gdzie stanie. Prosta strzałka
// pokazywała tylko kierunek i ćwierć sekundy lotu, więc gracz nie wiedział, czy doleci do przeciwnika i czy nie wypadnie.
// Kropki idą po drodze środka masy: rzut z prędkością wystrzału (dashVelocity), a po lądowaniu poślizg aż do zatrzymania.
// Kółko leży tam, gdzie zawodnik stanie. Kto wypadnie za krawędź, ten kółka nie ma, a jego kropki spadają pod kadr.
// Lądowanie zabiera z prędkości w bok część prędkości spadania (bite), a resztę zjada tarcie (grip). Jeden wzór pasuje do
// wszystkich 16 zmierzonych postaci: stojąca staje zwykle o 0,02 swojej wielkości od kółka, najdalej o 0,12. Leżąca po
// lądowaniu dopiero wstaje i tam kółko myli się średnio o 0,3 (pomiar E20-07). Przeciwnika po drodze tor nie uwzględnia:
// co zrobi zderzenie, zależy także od niego.
// Łuk wypełnia się od zawodnika, gdy kończy się przerwa po szarży i wraca energia: cały pełny znaczy „puść teraz”.
// Bez alokacji w klatce (§4.4) i bez DOM: rysuje na podanym kontekście, w jednostkach areny. Parametry w fight-config.js
// (grupa scene.aim).

import { FIGHT_CONFIG } from './fight-config.js';
import { gravityOf } from './fighter-body.js';

// Krok, którym idzie się po torze: w tym czasie najszybszy wystrzał mija ok. setnej części wielkości postaci.
const STEP_S = 1 / 240;

/** Wysokość środka masy stojącego zawodnika nad podłożem: opis z rysunku stoi na y = 0 (K-5). */
function standingHeight({ chains }) {
  let [mass, height] = [0, 0];
  for (const { masses, nodes } of chains) {
    for (let i = 0; i < masses.length; i += 1) {
      mass += masses[i];
      height -= masses[i] * nodes[2 * i + 1];
    }
  }
  return height / mass;
}

/**
 * @param {import('./fighter-parser.js').Fighter} fighter kto szarżuje
 * @param {import('./arena.js').Arena} arena
 * @param {typeof FIGHT_CONFIG} [config]
 * @returns {{
 *   trace: (fromX: number, fromY: number, speedX: number, speedY: number) => void,
 *   standsAt: () => number,
 *   draw: (ctx: CanvasRenderingContext2D, color: string, ready: number) => void,
 * }} trace — nowy tor: środek masy i prędkość wystrzału, w jednostkach areny; standsAt — x, na którym zawodnik stanie, NaN —
 *   wypadnie; draw — łuk w podanym atramencie, ready — jaka część szarży jest już gotowa, 0…1
 */
export function createDashPath(fighter, { platform, view }, config = FIGHT_CONFIG) {
  const { gap, from, capacity, dot, thin, alpha, waitAlpha, spot, spotLine, grip, bite, edge } = config.scene.aim;
  const { size } = fighter;
  const gravity = gravityOf(fighter, config) * size;
  const standing = platform.y - standingHeight(fighter);
  const bottom = view.y + view.height + dot;
  const [firstX, lastX] = [platform.minX + edge * size, platform.maxX - edge * size]; // gdzie na pewno się ustoi
  const dots = new Float64Array(2 * capacity); // x, y kolejnych kropek
  let count = 0;
  let stop = NaN;

  function putDots(ctx, first, last) {
    ctx.beginPath();
    for (let i = first; i < last; i += 1) {
      const radius = dot * (1 - ((1 - thin) * i) / Math.max(1, count - 1));
      ctx.moveTo(dots[2 * i] + radius, dots[2 * i + 1]);
      ctx.arc(dots[2 * i], dots[2 * i + 1], radius, 0, 2 * Math.PI);
    }
    ctx.fill();
  }

  return {
    trace(fromX, fromY, speedX, speedY) {
      // Leżący nie wstanie w tak krótkim locie, więc ląduje na tej wysokości, z której ruszył.
      const level = fromY < platform.y ? Math.max(standing, fromY) : standing;
      let x = fromX;
      let y = fromY;
      let alongX = speedX;
      let alongY = speedY;
      let isSliding = false;
      let way = 0;
      let next = from * size;
      count = 0;
      stop = NaN;
      while (y < bottom) {
        const pull = isSliding ? 0 : gravity;
        const stepX = alongX * STEP_S;
        const stepY = (alongY + (pull * STEP_S) / 2) * STEP_S;
        x += stepX;
        y += stepY;
        alongY += pull * STEP_S;
        way += Math.sqrt(stepX * stepX + stepY * stepY);
        if (way >= next && count < capacity) {
          dots[2 * count] = x;
          dots[2 * count + 1] = y;
          count += 1;
          next += gap * size;
        }
        const isOver = x >= firstX && x <= lastX;
        if (isSliding) {
          const left = Math.abs(alongX) - grip * gravity * STEP_S;
          if (!isOver) isSliding = false; // zsunął się z krawędzi: dalej spada
          else if (left > 0) alongX = Math.sign(alongX) * left;
          else {
            stop = x;
            return;
          }
        } else if (isOver && alongY >= 0 && y >= level && y <= platform.y) {
          isSliding = true;
          alongX = Math.sign(alongX) * Math.max(0, Math.abs(alongX) - bite * alongY);
          alongY = 0;
        }
      }
    },
    standsAt: () => stop,
    draw(ctx, color, ready) {
      const full = ready >= 1 ? count : Math.floor(Math.max(0, ready) * count);
      ctx.fillStyle = color;
      ctx.globalAlpha = alpha;
      putDots(ctx, 0, full);
      ctx.globalAlpha = waitAlpha;
      putDots(ctx, full, count);
      if (Number.isNaN(stop)) return;
      ctx.strokeStyle = color;
      ctx.lineWidth = spotLine;
      ctx.globalAlpha = ready >= 1 ? alpha : waitAlpha;
      ctx.beginPath();
      ctx.ellipse(stop, platform.y - spotLine, spot[0] * size, spot[1] * size, 0, 0, 2 * Math.PI);
      ctx.stroke();
    },
  };
}
