// Scena walki (E11-04, E12-02): płótno, na którym widać zawodników. Dwa widoki:
//   - poza z rysunku (show): jeden zawodnik w kadrze postaci — podgląd, jak program zrozumiał rysunek; przerysowuje
//     się tylko wtedy, gdy coś się zmieni;
//   - arena (watch): świat walki w ruchu, w kadrze całej areny — jedna pętla klatek (§4.4): czas klatki do świata, pozy
//     do skór, jedno przerysowanie.
// Postacie rysuje skóra zawodnika (fighter-skin.js) rendererem stworka, więc kreski i oczy wyglądają jak w Zabawie.
// Scena nic nie wie o kartce ani o zasadach walki. Jeden z modułów Pojedynku z prawem do DOM (§3.6).

import { createCreatureRenderer } from '../creature/render/creature-renderer.js';
import { applySheetTransform, createCanvas, sceneToSheet, sheetScale } from '../drawing/canvas.js';
import { FIGHT_CONFIG } from './fight-config.js';
import { createFighterSkin } from './fighter-skin.js';
import { drawXray } from './fighter-xray.js';

/**
 * Tworzy scenę w kontenerze (rozmiar z CSS strony). Etykietę dla czytnika ekranu daje kontener widoku.
 * @param {HTMLElement} container
 * @param {{ config?: typeof FIGHT_CONFIG }} [options]
 * @returns {{
 *   show: (fighter: import('./fighter-parser.js').Fighter | null) => void,
 *   watch: (world: ReturnType<typeof import('./fight-world.js').createFightWorld>) => void,
 *   setXray: (visible: boolean) => void,
 *   fighter: () => import('./fighter-parser.js').Fighter | null,
 *   world: () => ReturnType<typeof import('./fight-world.js').createFightWorld> | null,
 *   pokeTarget: (clientX: number, clientY: number) => { x: number, y: number, reach: number } | null,
 *   destroy: () => void,
 * }} show — zawodnik w pozie z rysunku zamiast tego, co było, null — pusta scena; watch — świat walki w ruchu: scena
 *   przesuwa go o czas każdej klatki, aż do następnego show, watch albo destroy; setXray — rentgen: szkielet
 *   w kolorach części na przygaszonym rysunku; fighter, world — co jest na scenie; pokeTarget — punkt
 *   zdarzenia wskaźnika (clientX, clientY) w jednostkach areny, z zasięgiem trafienia gotowym dla poke ciała; null bez
 *   świata albo bez rozmiaru sceny; destroy — zatrzymuje pętlę
 *   i usuwa płótno, po nim metody nic nie robią
 */
export function createFightScene(container, { config = FIGHT_CONFIG } = {}) {
  if (!container) throw new TypeError('Scena walki potrzebuje kontenera.');
  // Ten sam atrament co kartka (zmienna --ink z miejsca osadzenia), jak w scenie stworka.
  const style = {
    color: getComputedStyle(container).getPropertyValue('--ink').trim() || config.scene.fallbackInk,
  };
  /** @type {Array<{ fighter: object, skin: object, renderer: object }>} postacie na scenie */
  let actors = [];
  let frame = null; // kadr wpisany w scenę, w jednostkach areny
  let world = null;
  let frameRequest = 0;
  let lastFrameTime = 0;
  let xray = false;
  let destroyed = false;

  const canvas = createCanvas(container, {
    draw(ctx, size) {
      if (frame === null) return;
      if (world !== null) drawPlatform(ctx, size);
      for (let i = 0; i < actors.length; i += 1) {
        const { fighter, skin, renderer } = actors[i];
        ctx.save();
        if (xray) ctx.globalAlpha = config.scene.inkUnderXray;
        renderer.draw(ctx, size);
        ctx.restore();
        if (!xray) continue;
        enterArena(ctx, size);
        drawXray(ctx, fighter, skin.chains, config.xray);
        ctx.restore();
      }
    },
  });

  /** Odtąd rysowanie w jednostkach areny, aż do ctx.restore(). */
  function enterArena(ctx, size) {
    ctx.save();
    applySheetTransform(ctx, frame, size);
    ctx.translate(-frame.x, -frame.y);
  }

  /** Blok platformy do samego dołu płótna (na wysokim ekranie pod kadrem zostaje miejsce) i linia, na której się stoi. */
  function drawPlatform(ctx, size) {
    enterArena(ctx, size);
    const { y, minX, maxX } = world.arena.platform;
    const { platformAlpha, platformLine } = config.scene;
    ctx.fillStyle = style.color;
    ctx.globalAlpha = platformAlpha;
    ctx.fillRect(minX, y, maxX - minX, frame.y + frame.height - y + size.height / sheetScale(frame, size));
    ctx.globalAlpha = 1;
    ctx.fillRect(minX, y, maxX - minX, platformLine);
    ctx.restore();
  }

  function actorOf(fighter, skin = createFighterSkin(fighter)) {
    const renderer = createCreatureRenderer({ ...frame, strokes: skin.strokes, style, eyes: skin.eyes, frame });
    return { fighter, skin, renderer };
  }

  function onFrame(time) {
    frameRequest = requestAnimationFrame(onFrame);
    world.update(lastFrameTime === 0 ? 0 : time - lastFrameTime); // pierwsza klatka nie ma poprzedniej
    lastFrameTime = time;
    for (let i = 0; i < actors.length; i += 1) {
      world.show(i, actors[i].skin);
      actors[i].skin.pose();
    }
    canvas.redraw();
  }

  /** Zatrzymuje pętlę i opróżnia scenę. */
  function clear() {
    cancelAnimationFrame(frameRequest);
    frameRequest = 0;
    lastFrameTime = 0;
    world = null;
    actors = [];
    frame = null;
  }

  return {
    show(fighter) {
      if (destroyed) return;
      clear();
      if (fighter !== null) {
        const skin = createFighterSkin(fighter);
        frame = frameOf(skin.strokes, fighter.size * config.scene.margin);
        actors = [actorOf(fighter, skin)];
      }
      canvas.requestRedraw();
    },
    watch(next) {
      if (destroyed) return;
      clear();
      world = next;
      frame = world.arena.view;
      actors = world.fighters.map(({ fighter }) => actorOf(fighter));
      frameRequest = requestAnimationFrame(onFrame);
    },
    setXray(visible) {
      if (destroyed || visible === xray) return;
      xray = visible;
      if (world === null) canvas.requestRedraw(); // arenę i tak przerysuje najbliższa klatka
    },
    fighter: () => actors[0]?.fighter ?? null,
    world: () => world,
    pokeTarget(clientX, clientY) {
      if (world === null) return null;
      const size = canvas.canvas.getBoundingClientRect();
      const scale = sheetScale(frame, size);
      if (!(scale > 0)) return null;
      const point = sceneToSheet(frame, size, clientX - size.left, clientY - size.top);
      return { x: frame.x + point.x, y: frame.y + point.y, reach: config.scene.hitSlopPx / scale };
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      clear();
      canvas.destroy();
    },
  };
}

/** Kadr podglądu pozy: ramka tuszu z marginesem, w jednostkach areny. */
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
