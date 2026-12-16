// Scena walki u hosta (E11-04): płótno, na którym stoi zawodnik. Pierwsza wersja rysuje jednego, w pozie z rysunku,
// i przerysowuje się tylko wtedy, gdy coś się zmieni; pętlę z fizyką, arenę i drugiego zawodnika dokładają E12–E14.
// Postać rysuje skóra zawodnika (fighter-skin.js) rendererem stworka, więc jej kreski i oczy wyglądają jak w Zabawie.
// Nic nie wie o kartce ani o tym, skąd wziął się opis zawodnika. Jeden z modułów Pojedynku z prawem do DOM (§3.6).

import { createCreatureRenderer } from '../creature/render/creature-renderer.js';
import { applySheetTransform, createCanvas } from '../drawing/canvas.js';
import { FIGHT_CONFIG } from './fight-config.js';
import { createFighterSkin } from './fighter-skin.js';
import { drawXray } from './fighter-xray.js';

/**
 * Tworzy scenę w kontenerze (rozmiar z CSS strony). Etykietę dla czytnika ekranu daje kontener widoku.
 * @param {HTMLElement} container
 * @param {{ config?: typeof FIGHT_CONFIG }} [options]
 * @returns {{
 *   show: (fighter: import('./fighter-parser.js').Fighter | null) => void,
 *   setXray: (visible: boolean) => void,
 *   fighter: () => import('./fighter-parser.js').Fighter | null,
 *   destroy: () => void,
 * }} show — zawodnik na scenie zamiast poprzedniego, null — pusta scena; setXray — rentgen: szkielet w kolorach
 *   części na przygaszonym rysunku (zostaje dla następnych zawodników); fighter — kto stoi na scenie; destroy —
 *   usuwa płótno, po nim metody nic nie robią
 */
export function createFightScene(container, { config = FIGHT_CONFIG } = {}) {
  if (!container) throw new TypeError('Scena walki potrzebuje kontenera.');
  // Ten sam atrament co kartka (zmienna --ink z miejsca osadzenia), jak w scenie stworka.
  const style = {
    color: getComputedStyle(container).getPropertyValue('--ink').trim() || config.scene.fallbackInk,
  };
  /** @type {{ fighter: object, skin: object, frame: object, renderer: object } | null} */
  let shown = null;
  let xray = false;
  let destroyed = false;
  const canvas = createCanvas(container, {
    draw(ctx, size) {
      if (shown === null) return;
      const { fighter, skin, frame, renderer } = shown;
      ctx.save();
      if (xray) ctx.globalAlpha = config.scene.inkUnderXray;
      renderer.draw(ctx, size);
      ctx.restore();
      if (!xray) return;
      ctx.save();
      applySheetTransform(ctx, frame, size);
      ctx.translate(-frame.x, -frame.y);
      drawXray(ctx, fighter, skin.chains, config.xray);
      ctx.restore();
    },
  });

  return {
    show(fighter) {
      if (destroyed) return;
      shown = null;
      if (fighter !== null) {
        const skin = createFighterSkin(fighter);
        const frame = frameOf(skin.strokes, fighter.size * config.scene.margin);
        const renderer = createCreatureRenderer({ ...frame, strokes: skin.strokes, style, eyes: skin.eyes, frame });
        shown = { fighter, skin, frame, renderer };
      }
      canvas.requestRedraw();
    },
    setXray(visible) {
      if (destroyed || visible === xray) return;
      xray = visible;
      canvas.requestRedraw();
    },
    fighter: () => shown?.fighter ?? null,
    destroy() {
      if (destroyed) return;
      destroyed = true;
      shown = null;
      canvas.destroy();
    },
  };
}

/** Kadr wpisywany w scenę: ramka tuszu z marginesem, w jednostkach areny. Od E12-02 kadrem jest cała arena. */
function frameOf(strokes, margin) {
  let [minX, minY, maxX, maxY] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const { points } of strokes) {
    for (let i = 0; i < points.length; i += 2) {
      minX = Math.min(minX, points[i]);
      maxX = Math.max(maxX, points[i]);
      minY = Math.min(minY, points[i + 1]);
      maxY = Math.max(maxY, points[i + 1]);
    }
  }
  return { x: minX - margin, y: minY - margin, width: maxX - minX + 2 * margin, height: maxY - minY + 2 * margin };
}
