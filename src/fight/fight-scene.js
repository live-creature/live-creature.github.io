// Scena walki (E11-04, E12-02): płótno, na którym widać zawodników. Dwa widoki:
//   - poza z rysunku (show): jeden zawodnik w kadrze postaci — podgląd, jak program zrozumiał rysunek; przerysowuje
//     się tylko wtedy, gdy coś się zmieni;
//   - arena (watch): świat walki w ruchu, w kadrze całej areny — jedna pętla klatek (§4.4): czas klatki do świata, pozy
//     do skór, jedno przerysowanie, a po nim onFrame strony — paski i przyciski odświeża ta sama pętla.
// Na arenie scena rysuje też linię celowania szarży (E13-03): wejście gracza podaje tylko miejsce palca, a wystrzał
// liczy ta sama funkcja co sterowanie (controls.js), więc strzałka pokazuje wystrzał przy pełnej energii — i blednie,
// gdy szarża teraz tak nie wystrzeli (przerwa, obrona, ogłuszenie, za mało energii). Tak samo pierścień
// ładowania stuknięcia przy palcu (E13-05): wejście podaje miejsce i chwilę naciśnięcia, a siłę liczy krzywa
// sterowania. Obręcz obrony wokół zawodnika scena bierze wprost ze stanu jego sterowania.
// Postacie rysuje skóra zawodnika (fighter-skin.js) rendererem stworka, więc kreski i oczy wyglądają jak w Zabawie.
// Scena nic nie wie o kartce ani o zasadach walki. Jeden z modułów Pojedynku z prawem do DOM (§3.6).

import { createCreatureRenderer } from '../creature/render/creature-renderer.js';
import { applySheetTransform, createCanvas, sceneToSheet, sheetScale } from '../drawing/canvas.js';
import { dashVelocity, tapPower } from './controls.js';
import { FIGHT_CONFIG } from './fight-config.js';
import { createFighterSkin } from './fighter-skin.js';
import { drawXray } from './fighter-xray.js';

/**
 * Tworzy scenę w kontenerze (rozmiar z CSS strony). Etykietę dla czytnika ekranu daje kontener widoku.
 * @param {HTMLElement} container
 * @param {{ config?: typeof FIGHT_CONFIG, onFrame?: () => void }} [options] onFrame — wołane po każdej klatce areny,
 *   już po przerysowaniu: tu strona odświeża to, co pokazuje obok sceny (paski, przerwy na przyciskach)
 * @returns {{
 *   show: (fighter: import('./fighter-parser.js').Fighter | null) => void,
 *   watch: (world: ReturnType<typeof import('./fight-world.js').createFightWorld>) => void,
 *   setXray: (visible: boolean) => void,
 *   setAim: (index: number, point: { x: number, y: number } | null) => void,
 *   setCharge: (point: { x: number, y: number } | null, sinceMs: number) => void,
 *   fighter: () => import('./fighter-parser.js').Fighter | null,
 *   world: () => ReturnType<typeof import('./fight-world.js').createFightWorld> | null,
 *   pokeTarget: (clientX: number, clientY: number) => { x: number, y: number } | null,
 *   destroy: () => void,
 * }} show — zawodnik w pozie z rysunku zamiast tego, co było, null — pusta scena; watch — świat walki w ruchu: scena
 *   przesuwa go o czas każdej klatki, aż do następnego show, watch albo destroy; setXray — rentgen: szkielet
 *   w kolorach części na przygaszonym rysunku; setAim — linia celowania szarży zawodnika o tym numerze: miejsce palca
 *   w jednostkach areny (z pokeTarget) albo null — koniec celowania; rysuje się tylko na arenie, a nowy widok ją
 *   kasuje; setCharge — pierścień ładowania stuknięcia: miejsce palca w jednostkach areny i chwila naciśnięcia na
 *   zegarze klatek ekranu (ms, jak event.timeStamp) albo null — koniec; fighter, world — co jest na scenie;
 *   pokeTarget — punkt zdarzenia wskaźnika (clientX, clientY) w jednostkach areny, gotowy dla zamiaru gracza (K-6);
 *   null bez świata albo bez rozmiaru sceny; destroy — zatrzymuje pętlę i usuwa płótno, po nim metody nic nie robią
 */
export function createFightScene(container, { config = FIGHT_CONFIG, onFrame = () => {} } = {}) {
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
  let aiming = false; // czy gracz celuje szarżą
  const aim = { index: 0, x: 0, y: 0 }; // czyj zawodnik i gdzie jest palec, w jednostkach areny
  const shot = { x: 0, y: 0, power: 0, cost: 0 };
  // Ramiona grotu strzałki odchylone od kierunku lotu.
  const headCos = Math.cos((config.scene.aim.headAngle * Math.PI) / 180);
  const headSin = Math.sin((config.scene.aim.headAngle * Math.PI) / 180);
  let charging = false; // czy gracz ładuje stuknięcie
  const charge = { x: 0, y: 0, since: 0 }; // gdzie jest palec i kiedy nacisnął (zegar klatek, ms)
  let frameTime = 0; // chwila bieżącej klatki na zegarze ekranu, ms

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
      if (world === null) return;
      drawGuards(ctx, size);
      if (aiming) drawAim(ctx, size);
      if (charging) drawCharge(ctx, size);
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

  /**
   * Linia celowania szarży: gumka procy od środka masy do palca i strzałka wystrzału w przeciwną stronę. Wystrzału
   * może nie być (za krótki naciąg, stojący wycelowany w platformę) — zostaje wtedy sama gumka.
   */
  function drawAim(ctx, size) {
    const entry = world.fighters[aim.index];
    if (entry.isOut()) return;
    const { body, controls } = entry;
    const { band, bandAlpha, line, alpha, waitAlpha, flightS, head } = config.scene.aim;
    const fromX = body.centerX();
    const fromY = body.centerY();
    enterArena(ctx, size);
    ctx.strokeStyle = style.color;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.globalAlpha = bandAlpha;
    ctx.lineWidth = band;
    ctx.beginPath();
    ctx.moveTo(fromX, fromY);
    ctx.lineTo(aim.x, aim.y);
    ctx.stroke();
    if (dashVelocity(aim.x - fromX, aim.y - fromY, body.grounded(), body.size, shot, config)) {
      const toX = fromX + shot.x * flightS;
      const toY = fromY + shot.y * flightS;
      const length = Math.hypot(shot.x, shot.y);
      const backX = (-shot.x / length) * head * body.size;
      const backY = (-shot.y / length) * head * body.size;
      // Blada strzałka: puszczenie teraz nie da takiego wystrzału — albo żadnego.
      const ready = controls.dashWait() <= 0 && controls.guard() === 'none' && !body.isStunned() && controls.energy() >= shot.cost;
      ctx.globalAlpha = ready ? alpha : waitAlpha;
      ctx.lineWidth = line;
      ctx.beginPath();
      ctx.moveTo(fromX, fromY);
      ctx.lineTo(toX, toY);
      ctx.moveTo(toX + backX * headCos - backY * headSin, toY + backY * headCos + backX * headSin);
      ctx.lineTo(toX, toY);
      ctx.lineTo(toX + backX * headCos + backY * headSin, toY + backY * headCos - backX * headSin);
      ctx.stroke();
    }
    ctx.restore();
  }

  /** Obręcz obrony wokół zawodnika (E13-04): gruba w oknie parowania, cieńsza w bloku. */
  function drawGuards(ctx, size) {
    const { radius, parryLine, parryAlpha, blockLine, blockAlpha } = config.scene.guard;
    for (let i = 0; i < world.fighters.length; i += 1) {
      const { body, controls, isOut } = world.fighters[i];
      const state = controls.guard();
      if (state === 'none' || isOut()) continue;
      enterArena(ctx, size);
      ctx.strokeStyle = style.color;
      ctx.globalAlpha = state === 'parry' ? parryAlpha : blockAlpha;
      ctx.lineWidth = state === 'parry' ? parryLine : blockLine;
      ctx.beginPath();
      ctx.arc(body.centerX(), body.centerY(), radius * body.size, 0, 2 * Math.PI);
      ctx.stroke();
      ctx.restore();
    }
  }

  /** Pierścień ładowania stuknięcia przy palcu: blady tor i łuk od góry, który domyka się, gdy siła jest pełna. */
  function drawCharge(ctx, size) {
    const scale = sheetScale(frame, size);
    if (!(scale > 0)) return;
    const { radiusPx, linePx, trackAlpha, alpha } = config.scene.charge;
    const power = tapPower((frameTime - charge.since) / 1000, config);
    enterArena(ctx, size);
    ctx.strokeStyle = style.color;
    ctx.lineCap = 'round';
    ctx.lineWidth = linePx / scale;
    ctx.globalAlpha = trackAlpha;
    ctx.beginPath();
    ctx.arc(charge.x, charge.y, radiusPx / scale, 0, 2 * Math.PI);
    ctx.stroke();
    ctx.globalAlpha = alpha;
    ctx.beginPath();
    ctx.arc(charge.x, charge.y, radiusPx / scale, -Math.PI / 2, -Math.PI / 2 + power * 2 * Math.PI);
    ctx.stroke();
    ctx.restore();
  }

  function actorOf(fighter, skin = createFighterSkin(fighter)) {
    const renderer = createCreatureRenderer({ ...frame, strokes: skin.strokes, style, eyes: skin.eyes, frame });
    return { fighter, skin, renderer };
  }

  function runFrame(time) {
    frameRequest = requestAnimationFrame(runFrame);
    world.update(lastFrameTime === 0 ? 0 : time - lastFrameTime); // pierwsza klatka nie ma poprzedniej
    lastFrameTime = time;
    frameTime = time;
    for (let i = 0; i < actors.length; i += 1) {
      world.show(i, actors[i].skin);
      actors[i].skin.pose();
    }
    canvas.redraw();
    onFrame();
  }

  /** Zatrzymuje pętlę i opróżnia scenę. */
  function clear() {
    cancelAnimationFrame(frameRequest);
    frameRequest = 0;
    lastFrameTime = 0;
    world = null;
    actors = [];
    frame = null;
    aiming = false;
    charging = false;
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
      frameRequest = requestAnimationFrame(runFrame);
    },
    setXray(visible) {
      if (destroyed || visible === xray) return;
      xray = visible;
      if (world === null) canvas.requestRedraw(); // arenę i tak przerysuje najbliższa klatka
    },
    setAim(index, point) {
      if (destroyed || world === null) return;
      aiming = point !== null && Number.isInteger(index) && index >= 0 && index < world.fighters.length && Number.isFinite(point.x + point.y);
      if (!aiming) return;
      aim.index = index;
      aim.x = point.x;
      aim.y = point.y;
    },
    setCharge(point, sinceMs) {
      if (destroyed || world === null) return;
      charging = point !== null && Number.isFinite(point.x + point.y + sinceMs);
      if (!charging) return;
      charge.x = point.x;
      charge.y = point.y;
      charge.since = sinceMs;
    },
    fighter: () => actors[0]?.fighter ?? null,
    world: () => world,
    pokeTarget(clientX, clientY) {
      if (world === null) return null;
      const size = canvas.canvas.getBoundingClientRect();
      const scale = sheetScale(frame, size);
      if (!(scale > 0)) return null;
      const point = sceneToSheet(frame, size, clientX - size.left, clientY - size.top);
      return { x: frame.x + point.x, y: frame.y + point.y };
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
