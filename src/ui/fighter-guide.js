// Manekin na pustej kartce zawodnika (E15-02): blada postać z części w kolorach palety podpowiada, gdzie co narysować.
// Wybrana część jest na nim wyraźniejsza, więc widać, co powstanie z następnej kreski. To zwykłe kreski z rolami (K-1),
// rysowane tą samą funkcją co rysunek gracza: kto je obrysuje, dostaje poprawnego zawodnika (sprawdza to
// fighter-guide.test.js), bo części stykają się tak, jak wymaga tego silnik (D-24). Manekin nie trafia do modelu.

import { drawStrokes } from '../drawing/canvas.js';

// Ile krycia ma manekin i jego wybrana część. Kreska gracza kryje w pełni, więc nie da się ich pomylić.
const FAINT = 0.28;
const CHOSEN = 0.75;
// Linia przerywana w jednostkach rysunku: kreska i przerwa, która zostaje widoczna mimo okrągłych końców. Oczy i włosy są
// na nią za małe — rozpadają się na kawałki — więc mają ciągłą.
const DASH = Object.freeze([14, 22]);
const SOLID = Object.freeze([]);
const SOLID_ROLES = Object.freeze(['eye', 'detail']);
const LINE_WIDTH = 9.5;

/** Owal z punktów kontrolnych gładkiej krzywej, zamknięty w punkcie startu (u dołu). */
function oval(x, y, radiusX, radiusY, steps) {
  return Array.from({ length: steps + 1 }, (_, i) => {
    const angle = Math.PI / 2 + (2 * Math.PI * i) / steps;
    return [Math.round(x + radiusX * Math.cos(angle)), Math.round(y + radiusY * Math.sin(angle))];
  }).flat();
}

const circle = (x, y, radius, steps) => oval(x, y, radius, radius, steps);

const stroke = (role, points) => Object.freeze({ role, lineWidth: LINE_WIDTH, points: Object.freeze(points) });

/**
 * Manekin na kwadratowej kartce, wpisywany w kartkę gracza z zachowaniem proporcji. U dołu zostaje wolny pas na
 * podpowiedź, a u góry — na zdanie, które mówi kartka. Ręce i nogi zaczynają się na kręgosłupie, a nie na brzegu
 * tułowia: tułów jest nieobowiązkowy, więc manekin obrysowany bez niego też musi być połączony.
 */
export const FIGHTER_GUIDE = Object.freeze({
  width: 1000,
  height: 1000,
  strokes: Object.freeze([
    stroke('spine', [500, 400, 500, 480, 500, 560, 500, 640]),
    stroke('body', oval(500, 520, 78, 124, 16)),
    stroke('head', circle(500, 290, 110, 16)),
    stroke('arm', [500, 460, 400, 505, 330, 600]),
    stroke('arm', [500, 460, 600, 505, 670, 600]),
    stroke('leg', [500, 615, 425, 735, 380, 840]),
    stroke('leg', [500, 615, 575, 735, 620, 840]),
    stroke('eye', circle(460, 280, 14, 8)),
    stroke('eye', circle(540, 280, 14, 8)),
    stroke('detail', [462, 187, 440, 152]),
    stroke('detail', [500, 180, 500, 150]),
    stroke('detail', [538, 187, 560, 152]),
  ]),
});

/**
 * Rysuje manekina w pikselach CSS (jak `draw` z createCanvas).
 * @param {CanvasRenderingContext2D} ctx
 * @param {{ width: number, height: number }} size
 * @param {{ colors: Readonly<Record<string, string>>, chosen: string | null }} style colors — rola → kolor;
 *   chosen — wybrana część, wyraźniejsza od reszty
 */
export function drawFighterGuide(ctx, size, { colors, chosen }) {
  const { width, height, strokes } = FIGHTER_GUIDE;
  ctx.save();
  for (const part of strokes) {
    ctx.setLineDash(SOLID_ROLES.includes(part.role) ? SOLID : DASH);
    ctx.globalAlpha = part.role === chosen ? CHOSEN : FAINT;
    drawStrokes(ctx, { width, height, strokes: [part] }, size, { color: colors[part.role], roleColors: colors });
  }
  ctx.restore();
}
