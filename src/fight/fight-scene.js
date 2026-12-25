// Scena walki (E11-04, E12-02): płótno, na którym widać zawodników. Dwa widoki:
//   - poza z rysunku (show): jeden zawodnik w kadrze postaci — podgląd, jak program zrozumiał rysunek; przerysowuje
//     się tylko wtedy, gdy coś się zmieni;
//   - arena (watch): świat walki w ruchu, w kadrze całej areny — jedna pętla klatek (§4.4): czas klatki do świata, pozy
//     do skór, jedno przerysowanie, a po nim onFrame strony — paski i przyciski odświeża ta sama pętla.
// Na arenie scena rysuje też tor szarży (dash-path.js, E20-07): wejście gracza podaje tylko miejsce palca, a wystrzał
// liczy ta sama funkcja co sterowanie (controls.js), więc łuk pokazuje lot przy pełnej energii — a ile go jest pełne,
// tyle szarży jest już gotowe (przerwa, energia; w obronie i ogłuszeniu nic). Za tym, kto szarżuje, ciągnie się lekka
// smuga (dash-trail.js). Tak samo pierścień ładowania stuknięcia przy palcu (E13-05): wejście podaje miejsce i chwilę
// naciśnięcia, a siłę liczy krzywa sterowania. Obręcz obrony wokół zawodnika scena bierze wprost ze stanu jego
// sterowania, a ślad ciosu i parowania — ze zdarzeń świata (K-6). Ślad gaśnie na zegarze ekranu, a nie gry: po ciosie
// walka na chwilę staje i właśnie wtedy ma być widać, gdzie trafił. Z ciosu lecą też krople tuszu (ink-splash.js,
// E18-03), a ostatni cios wstrząsa całym obrazem.
// Postacie rysuje skóra zawodnika (fighter-skin.js) rendererem stworka, więc kreski i oczy wyglądają jak w Zabawie.
// Na arenie każdy zawodnik ma kolor swojego gracza (E14-01), a w tym kolorze także obręcz obrony, tor i smugę szarży.
// Oczy śledzą przeciwnika (D-39) tym samym wzrokiem co w Zabawie (gaze.js); ogłuszony i sam na arenie rozgląda się bez celu.
// Liczy je scena, a nie świat, bo to sam wygląd: u gościa wynikną z pokazanych póz, bez wysyłania.
// Gotowe oko to otwór w tuszu: renderer wycina go z tego, co już jest na płótnie — na arenie byłby to także tusz
// drugiego zawodnika i plamy. Zawodnik z gotowymi oczami rysuje się więc na własnej warstwie (płótno pomocnicze),
// a na płótno sceny trafia gotowy wycinek z jego ramką tuszu: otwór wycina tylko jego tusz i widać przez niego to,
// co jest za nim. Renderer zostaje wspólny z Zabawą, a zawodnik bez gotowych oczu rysuje się wprost, bez warstwy.
// Rysunek areny (arena-picture.js, D-42) leży na osobnym płótnie pod zawodnikami: jest nieruchomy, więc przerysowuje się
// tylko przy zmianie widoku i rozmiaru, a klatka go nie kosztuje.
// Scena nic nie wie o kartce ani o zasadach walki — pokazuje to, co świat ogłosił. Jeden z modułów Pojedynku z prawem do DOM (§3.6).

import { createGaze } from '../creature/animation/gaze.js';
import { createCreatureRenderer } from '../creature/render/creature-renderer.js';
import { applySheetTransform, createCanvas, sceneToSheet, sheetScale } from '../drawing/canvas.js';
import { dashVelocity, tapPower } from './controls.js';
import { createArenaPicture } from './arena-picture.js';
import { createDashPath } from './dash-path.js';
import { createDashTrail } from './dash-trail.js';
import { FIGHT_CONFIG } from './fight-config.js';
import { createFighterSkin } from './fighter-skin.js';
import { drawXray } from './fighter-xray.js';
import { createInkSplash } from './ink-splash.js';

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
 * }} show — zawodnik w pozie z rysunku zamiast tego, co było, w atramencie sceny, null — pusta scena; watch — świat
 *   walki w ruchu, zawodnicy w kolorach graczy z danych areny, w kolejności miejsc startu: scena
 *   przesuwa go o czas każdej klatki, aż do następnego show, watch albo destroy; setXray — rentgen: szkielet
 *   w kolorach części na przygaszonym rysunku; setAim — tor szarży zawodnika o tym numerze: miejsce palca
 *   w jednostkach areny (z pokeTarget) albo null — koniec celowania; rysuje się tylko na arenie, a nowy widok go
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
  // Wstrząs przesuwa samo płótno, a nie rysunek: przeglądarka robi to bez przerysowania, więc nic nie kosztuje klatki.
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  /**
   * @type {Array<{ fighter: object, skin: object, renderer: object, ink: { color: string }, holes: boolean, gaze: object }>}
   *   postacie na scenie; ink — styl atramentu tej postaci, holes — ma gotowe oczy, czyli otwory w tuszu, gaze — wzrok
   */
  let actors = [];
  let layer = null; // płótno pomocnicze zawodnika z gotowymi oczami; powstaje, gdy pierwszy raz jest potrzebne
  let layerCtx = null;
  const inkBox = { minX: 0, minY: 0, maxX: 0, maxY: 0 }; // ramka tuszu rysowanej postaci, w jednostkach areny
  let frame = null; // kadr wpisany w scenę, w jednostkach areny
  let world = null;
  let frameRequest = 0;
  let lastFrameTime = 0;
  let xray = false;
  let destroyed = false;
  let aiming = false; // czy gracz celuje szarżą
  const aim = { index: 0, x: 0, y: 0 }; // czyj zawodnik i gdzie jest palec, w jednostkach areny
  const shot = { x: 0, y: 0, power: 0, cost: 0 };
  // Kto jest w szarży, mówi sama przerwa po niej: tuż po wystrzale jest pełna. Ten odczyt ma i świat, i lustro u gościa.
  const dashingFrom = 1 - config.controls.dash.strikeS / config.controls.dash.cooldownS;
  let paths = []; // tor szarży i smuga każdego zawodnika na arenie, w ich kolejności
  let trails = [];
  let charging = false; // czy gracz ładuje stuknięcie
  const charge = { x: 0, y: 0, since: 0 }; // gdzie jest palec i kiedy nacisnął (zegar klatek, ms)
  let frameTime = 0; // chwila bieżącej klatki na zegarze ekranu, ms
  // Ślady ciosów: stała pula, najstarszy ustępuje nowemu. Obaj trafiają się naraz, więc bywa ich kilka.
  const impacts = Array.from({ length: 4 }, () => ({ x: 0, y: 0, reach: 0, since: -Infinity, color: '', isParry: false }));
  let nextImpact = 0;
  let splash = null; // krople i plamy tuszu na arenie
  let stopListening = null; // wypisanie się ze zdarzeń oglądanego świata
  let picture = null; // rysunek areny oglądanego świata

  // Pierwsze w kontenerze, więc pod zawodnikami.
  const backdrop = createCanvas(container, {
    draw(ctx, size) {
      if (picture !== null) picture.draw(ctx, frame, size);
    },
  });
  const canvas = createCanvas(container, {
    draw(ctx, size) {
      if (frame === null) return;
      if (world !== null) {
        drawInk(ctx, size, splash.drawStains);
        drawTrails(ctx, size);
      }
      const inkAlpha = xray ? config.scene.inkUnderXray : 1;
      for (let i = 0; i < actors.length; i += 1) {
        const { fighter, skin, renderer, holes } = actors[i];
        // W podglądzie pozy postać jest na płótnie sama, więc otwór oka nie ma czego zepsuć — warstwa tylko na arenie.
        if (!(world !== null && holes && drawThroughLayer(ctx, size, actors[i], inkAlpha))) {
          ctx.save();
          ctx.globalAlpha = inkAlpha;
          renderer.draw(ctx, size);
          ctx.restore();
        }
        if (!xray) continue;
        enterArena(ctx, size);
        drawXray(ctx, fighter, skin.chains, config.xray);
        ctx.restore();
      }
      if (world === null) return;
      drawInk(ctx, size, splash.drawDrops);
      drawGuards(ctx, size);
      drawImpacts(ctx, size);
      if (aiming) drawAim(ctx, size);
      if (charging) drawCharge(ctx, size);
    },
  });

  /**
   * Rysuje postać na warstwie i przenosi na płótno sceny wycinek z jej ramką tuszu, piksel w piksel. Wycinek zamiast
   * całej warstwy, bo postać zajmuje kilka procent płótna, a czyszczenie i przenoszenie całego ekranu w każdej klatce
   * byłoby na telefonie kosztem bez pożytku. Co zostaje na warstwie poza wycinkiem, nigdy nie trafia na scenę.
   * @returns {boolean} false — przeglądarka nie dała warstwy i postać trzeba narysować wprost
   */
  function drawThroughLayer(ctx, size, actor, alpha) {
    const target = ctx.canvas;
    if (layer === null) {
      layer = document.createElement('canvas');
      layerCtx = layer.getContext('2d');
    }
    if (layerCtx === null) return false;
    // Przypisanie rozmiaru czyści płótno i zwalnia jego pamięć, więc tylko przy rzeczywistej zmianie.
    if (layer.width !== target.width) layer.width = target.width;
    if (layer.height !== target.height) layer.height = target.height;
    // Ramka tuszu w pikselach płótna: to samo przejście, które ustawia renderer (kadr wpisany w scenę), i skala bufora.
    actor.skin.inkBounds(inkBox);
    const scale = sheetScale(frame, size);
    const perCssX = target.width / size.width;
    const perCssY = target.height / size.height;
    const originX = (size.width - frame.width * scale) / 2 - frame.x * scale;
    const originY = (size.height - frame.height * scale) / 2 - frame.y * scale;
    const pad = config.scene.layerPadPx;
    const left = Math.max(0, Math.floor((originX + inkBox.minX * scale) * perCssX) - pad);
    const top = Math.max(0, Math.floor((originY + inkBox.minY * scale) * perCssY) - pad);
    const width = Math.min(target.width, Math.ceil((originX + inkBox.maxX * scale) * perCssX) + pad) - left;
    const height = Math.min(target.height, Math.ceil((originY + inkBox.maxY * scale) * perCssY) + pad) - top;
    // Postać poza płótnem albo bez skończonych punktów: nie ma czego rysować.
    if (!(width > 0 && height > 0)) return true;
    layerCtx.setTransform(1, 0, 0, 1, 0, 0);
    layerCtx.clearRect(left, top, width, height);
    layerCtx.setTransform(perCssX, 0, 0, perCssY, 0, 0);
    actor.renderer.draw(layerCtx, size);
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = alpha;
    ctx.drawImage(layer, left, top, width, height, left, top, width, height);
    ctx.restore();
    return true;
  }

  /** Odtąd rysowanie w jednostkach areny, aż do ctx.restore(). */
  function enterArena(ctx, size) {
    ctx.save();
    applySheetTransform(ctx, frame, size);
    ctx.translate(-frame.x, -frame.y);
  }

  /**
   * Tor szarży. Kreski od zawodnika do palca nie ma: biegła w przeciwną stronę niż lot i myliła (uwaga użytkownika), a na
   * telefonie nie ma pod nią palca. Gdy wystrzału nie będzie (za krótki naciąg, stojący wycelowany w platformę), nie widać
   * nic.
   */
  function drawAim(ctx, size) {
    const { body, controls, isOut } = world.fighters[aim.index];
    if (isOut()) return;
    const fromX = body.centerX();
    const fromY = body.centerY();
    if (!dashVelocity(aim.x - fromX, aim.y - fromY, body.grounded(), body.size, shot, config)) return;
    // Obrona i ogłuszenie nie wpuszczają szarży wcale, a przerwa i energia wracają po trochu.
    const isBlocked = controls.guard() !== 'none' || body.isStunned();
    const ready = isBlocked ? 0 : Math.min(1 - controls.dashWait(), controls.energy() / shot.cost);
    const path = paths[aim.index];
    path.trace(fromX, fromY, shot.x, shot.y);
    enterArena(ctx, size);
    path.draw(ctx, actors[aim.index].ink.color, ready);
    ctx.restore();
  }

  /** Smugi za szarżującymi, w kolorach graczy. */
  function drawTrails(ctx, size) {
    enterArena(ctx, size);
    for (let i = 0; i < trails.length; i += 1) trails[i].draw(ctx, actors[i].ink.color);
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
      ctx.strokeStyle = actors[i].ink.color;
      ctx.globalAlpha = state === 'parry' ? parryAlpha : blockAlpha;
      ctx.lineWidth = state === 'parry' ? parryLine : blockLine;
      ctx.beginPath();
      ctx.arc(body.centerX(), body.centerY(), radius * body.size, 0, 2 * Math.PI);
      ctx.stroke();
      ctx.restore();
    }
  }

  /** Tusz wybity ciosami: plamy pod zawodnikami albo krople nad nimi, w kolorach graczy. */
  function drawInk(ctx, size, paint) {
    enterArena(ctx, size);
    paint(ctx, picture.inks);
    ctx.restore();
  }

  /** Wstrząs obrazu od uderzenia: drgania gasną, pierwsze odchylenie jest w stronę ciosu. */
  function shake(side) {
    if (reducedMotion.matches) return;
    const { x, y, swings, lifeS } = config.scene.shake;
    const frames = Array.from({ length: swings + 1 }, (_, i) => {
      const reach = 100 * (1 - i / swings) ** 2 * (i % 2 === 0 ? 1 : -1);
      return { transform: `translate(${side * x * reach}%, ${y * reach}%)` };
    });
    for (const { canvas: element } of [backdrop, canvas]) element.animate(frames, { duration: 1000 * lifeS });
  }

  /** Skutki zdarzenia na ekranie od bieżącej klatki: ślad ciosu albo parowania, tusz i wstrząs. */
  function markImpact(event) {
    if (event.type !== 'hit' && event.type !== 'parry') return;
    const isParry = event.type === 'parry';
    if (!isParry) {
      const [from, to] = [event.attacker, event.victim].map((index) => world.fighters[index].body.centerX());
      const side = to >= from ? 1 : -1;
      splash.burst(event, side);
      if (event.life === 0) shake(side);
    }
    const { reach, perDamage, parryReach } = config.scene.impact;
    const { fighter } = actors[event.attacker];
    const mark = impacts[nextImpact];
    nextImpact = (nextImpact + 1) % impacts.length;
    mark.x = event.x;
    mark.y = event.y;
    mark.reach = fighter.size * (isParry ? parryReach : reach + perDamage * event.damage);
    mark.since = frameTime;
    mark.color = actors[isParry ? event.victim : event.attacker].ink.color;
    mark.isParry = isParry;
  }

  /** Ślady ciosów: promienie albo obręcz, które rosną i bledną. */
  function drawImpacts(ctx, size) {
    const { lifeS, rays, line, alpha } = config.scene.impact;
    for (let k = 0; k < impacts.length; k += 1) {
      const { x, y, reach, since, color, isParry } = impacts[k];
      const age = (frameTime - since) / (1000 * lifeS);
      if (!(age >= 0 && age < 1)) continue;
      enterArena(ctx, size);
      ctx.strokeStyle = color;
      ctx.lineCap = 'round';
      ctx.lineWidth = line;
      ctx.globalAlpha = alpha * (1 - age * age);
      ctx.beginPath();
      if (isParry) ctx.arc(x, y, reach * (0.4 + 0.6 * age), 0, 2 * Math.PI);
      for (let i = 0; i < (isParry ? 0 : rays); i += 1) {
        const angle = (2 * Math.PI * (i + 0.5)) / rays;
        const inner = reach * (0.35 + 0.55 * age);
        const outer = reach * (0.75 + 0.25 * age);
        ctx.moveTo(x + inner * Math.cos(angle), y + inner * Math.sin(angle));
        ctx.lineTo(x + outer * Math.cos(angle), y + outer * Math.sin(angle));
      }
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

  function actorOf(fighter, skin, ink) {
    const renderer = createCreatureRenderer({ ...frame, strokes: skin.strokes, style: ink, eyes: skin.eyes, frame });
    return { fighter, skin, renderer, ink, holes: skin.eyes.some((eye) => eye.strokeIndex < 0), gaze: createGaze(config.gaze) };
  }

  /** Oczy zawodnika za przeciwnikiem: od środka ciała do środka ciała, więc patrzą w górę za tym, kto skacze. */
  function watchFoe(index, seconds) {
    const { gaze, skin, fighter } = actors[index];
    if (skin.eyes.length === 0) return;
    const { body } = world.fighters[index];
    const foe = actors.length > 1 && !body.isStunned() ? world.fighters[1 - index].body : null;
    const awayX = foe === null ? 0 : (foe.centerX() - body.centerX()) / fighter.size;
    const awayY = foe === null ? 0 : (foe.centerY() - body.centerY()) / fighter.size;
    gaze.update(seconds, 0, 0, foe !== null, awayX, awayY);
    skin.look(gaze.x, gaze.y);
  }

  function runFrame(time) {
    frameRequest = requestAnimationFrame(runFrame);
    const elapsed = lastFrameTime === 0 ? 0 : time - lastFrameTime; // pierwsza klatka nie ma poprzedniej
    lastFrameTime = time;
    frameTime = time; // przed krokiem świata: zdarzenia z tej klatki mają jej chwilę
    const current = world;
    current.update(elapsed);
    if (world !== current) return; // słuchacz zdarzenia przełączył widok albo zniszczył scenę
    const now = world.shownTime();
    splash.step(now);
    for (let i = 0; i < actors.length; i += 1) {
      const { body, controls, isOut } = world.fighters[i];
      const isDashing = controls.dashWait() > dashingFrom && !isOut() && !body.isStunned();
      trails[i].follow(body.centerX(), body.centerY(), now, isDashing);
      world.show(i, actors[i].skin);
      actors[i].skin.pose();
      watchFoe(i, elapsed / 1000);
    }
    canvas.redraw();
    onFrame();
  }

  /** Zatrzymuje pętlę i opróżnia scenę. */
  function clear() {
    cancelAnimationFrame(frameRequest);
    frameRequest = 0;
    lastFrameTime = 0;
    stopListening?.();
    stopListening = null;
    for (const mark of impacts) mark.since = -Infinity;
    splash = null;
    paths = [];
    trails = [];
    world = null;
    actors = [];
    frame = null;
    picture = null;
    container.style.backgroundColor = '';
    backdrop.requestRedraw();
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
        actors = [actorOf(fighter, skin, style)];
      }
      canvas.requestRedraw();
    },
    watch(next) {
      if (destroyed) return;
      clear();
      world = next;
      frame = world.arena.view;
      picture = createArenaPicture(world.arena.name);
      container.style.backgroundColor = picture.paper; // widać je na brzegu, gdy wstrząs przesuwa oba płótna
      splash = createInkSplash(world.arena, { config });
      paths = world.fighters.map(({ fighter }) => createDashPath(fighter, world.arena, config));
      trails = world.fighters.map(({ fighter }) => createDashTrail(fighter.size, config));
      const inks = picture.inks.map((color) => ({ color })); // gotowe style dla renderera — raz, nie w klatce
      actors = world.fighters.map(({ fighter }, i) => actorOf(fighter, createFighterSkin(fighter, { minLine: fighter.name === undefined ? config.scene.minLine : 0 }), inks[i % inks.length]));
      stopListening = world.subscribe(markImpact);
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
      backdrop.destroy();
      // Bufor warstwy ma rozmiar płótna sceny; zerowy rozmiar zwalnia go od razu, bez czekania na odśmiecanie.
      if (layer !== null) layer.width = layer.height = 0;
      layer = null;
      layerCtx = null;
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
