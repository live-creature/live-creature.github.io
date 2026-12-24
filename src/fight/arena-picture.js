// Rysunek areny (E19-07, D-42): kartka w kratkę, platforma i ozdoby z danych arena-data.js. Lewy górny róg kadru areny to
// lewy górny róg pliku, a piksel pliku to jednostka areny, więc rysunek i fizyka mają te same wymiary.
// Papier, a na nim kratka i margines, jeśli arena je ma, wypełniają całe płótno: ekran szerszy albo wyższy niż kadr
// pokazuje dalszy ciąg kartki, a nie puste pasy. Rysunek jest nieruchomy, więc scena trzyma go na własnym płótnie
// i nie rysuje w każdej klatce.

import { applySheetTransform, sheetScale } from '../drawing/canvas.js';
import { ARENA_DATA } from './arena-data.js';

/**
 * Wygląd areny z danych: rysunek i nakładka z punktami (opis pól: tools/import-arena.mjs).
 * @param {string} name nazwa areny (Arena.name): tak samo nazywa się jej wpis w arena-data.js
 * @returns {import('../../tools/import-arena.mjs').ArenaPicture}
 */
export function arenaLook(name) {
  const look = ARENA_DATA.find((one) => one.name === name);
  if (look === undefined) throw new Error(`Nie ma rysunku areny „${name}”.`);
  return look;
}

/**
 * @param {string} name nazwa areny, jak w arenaLook
 * @returns {{
 *   paper: string,
 *   inks: string[],
 *   draw: (
 *     ctx: CanvasRenderingContext2D,
 *     view: { width: number, height: number },
 *     size: { width: number, height: number },
 *   ) => void,
 * }} paper — kolor papieru, dla tła pod płótnem; inks — kolory graczy na tej arenie; draw — rysuje cały obraz areny
 *   w kadrze view wpisanym w obszar size (piksele CSS), tak samo wpisanym jak zawodnicy
 */
export function createArenaPicture(name) {
  const { paper, grid, margin, shapes, score } = arenaLook(name);
  let paths = null; // ścieżki zna tylko przeglądarka, więc powstają przy pierwszym rysowaniu

  return {
    paper,
    inks: score.players.map(({ color }) => color),
    draw(ctx, view, size) {
      const scale = sheetScale(view, size);
      if (!(scale > 0)) return;
      paths ??= shapes.map(({ d }) => new Path2D(d));
      ctx.save();
      applySheetTransform(ctx, view, size);
      // Całe płótno w jednostkach pliku: kadr i to, co widać obok niego.
      const [width, height] = [size.width / scale, size.height / scale];
      const [left, top] = [(view.width - width) / 2, (view.height - height) / 2];
      ctx.fillStyle = paper;
      ctx.fillRect(left, top, width, height);
      if (grid !== null) {
        ctx.strokeStyle = grid.color;
        ctx.lineWidth = grid.width;
        ctx.beginPath();
        const first = (from) => grid.from + grid.step * Math.floor((from - grid.from) / grid.step);
        for (let x = first(left); x <= left + width + grid.width; x += grid.step) {
          ctx.moveTo(x, top);
          ctx.lineTo(x, top + height);
        }
        for (let y = first(top); y <= top + height + grid.width; y += grid.step) {
          ctx.moveTo(left, y);
          ctx.lineTo(left + width, y);
        }
        ctx.stroke();
      }
      if (margin !== null) {
        ctx.fillStyle = margin.color;
        ctx.fillRect(margin.x - margin.width / 2, top, margin.width, height);
      }
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      shapes.forEach(({ fill, stroke, width: lineWidth, dash = [] }, i) => {
        if (fill !== undefined) {
          ctx.fillStyle = fill;
          ctx.fill(paths[i]);
        }
        if (stroke === undefined) return;
        ctx.strokeStyle = stroke;
        ctx.lineWidth = lineWidth;
        ctx.setLineDash(dash);
        ctx.stroke(paths[i]);
      });
      ctx.restore();
    },
  };
}
