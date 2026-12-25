// Opis zawodnika z rysunku (E11-02, kontrakt K-5): części ciała z fighter-parts.js zamienione w szkielet z tuszem —
// osobny łańcuch węzłów dla kręgosłupa, każdej głowy, ręki i nogi. Łańcuch biegnie osią tuszu swojej części
// (ink-axis.js): kręgosłup od miednicy do szyi, a pozostałe od miejsca zaczepienia do czubka głowy, dłoni albo
// stopy. Do łańcucha przypięty jest tusz części (ink-pins.js), jej oczy i następne części, a ilość i rozrzut tuszu
// dają masy i promienie węzłów (§3.6). Opis jest w jednostkach areny: każda postać ma tę samą wielkość, niezależnie
// od tego, ile miejsca zajęła na kartce. Rysunek, z którego zawodnik nie powstaje, kończy się listą powodów, a nie
// wyjątkiem. Węzły i promienie są zarazem kształtem kolizji (E14-02): koło węzła mieści się w narysowanym kształcie
// (ink-profile.js), a największe koło części — środek głowy na długiej szyi — ma własny węzeł.
// Czysta funkcja bez DOM; parametry w fight-config.js.

import { APP_CONFIG } from '../config/app-config.js';
import { drawnFacing } from './facing.js';
import { FIGHT_CONFIG } from './fight-config.js';
import { findParts } from './fighter-parts.js';
import { strikingParts, withTraits } from './fighter-traits.js';
import { createInkGraph, farthestNode, inkDistances, lineLength, nearestNode, pointsAlong, resampleLine, traceAxis } from './ink-axis.js';
import { coverPoints, createPinner, pinDetail } from './ink-pins.js';
import { createInkProfile, inkReach } from './ink-profile.js';

/**
 * @typedef {{ strokeIndex: number, x: number, y: number, s: number, d: number, radius: number, pupils: number[],
 *   inner: number, pupilRadius: number }} ChainEye
 *   oko jak w opisie stworka: strokeIndex i pupils — numery kresek tego łańcucha, −1 — gotowe oko aplikacji
 * @typedef {{
 *   role: 'spine' | 'head' | 'arm' | 'leg' | 'tail' | 'wing',
 *   parent: number | null,
 *   joint: { s: number, d: number } | null,
 *   strikes: boolean,
 *   nodes: number[],
 *   axis: { dirX: number, dirY: number, normX: number, normY: number, length: number },
 *   strokes: Array<{ id: number, lineWidth: number, points: number[], pins: number[] }>,
 *   details: Array<{ id: number, lineWidth: number, points: number[], pins: number[], along: number[] }>,
 *   masses: number[],
 *   radii: number[],
 *   supports?: Array<{ s: number, d: number, radius: number }>,
 *   eyes: ChainEye[],
 * }} FighterChain
 *   parent — numer łańcucha, z którego ten wyrasta (0 — kręgosłup, null — sam kręgosłup); joint — miejsce pierwszego
 *   węzła w przypięciu do tamtego łańcucha; strikes — część zadaje ciosy; nodes — węzły w pozie z rysunku
 *   [x0, y0, …]: co najmniej trzy, sąsiednie w różnych miejscach; axis — układ odniesienia skóry i oczu: kierunek
 *   łańcucha przy oczach, a bez nich od początku do końca, i długość łańcucha; strokes — tusz z przypięciami
 *   [s0, d0, …] jak w skórze; details — ozdoby (E20-06): kreski jak w strokes, a along to przesunięcie każdego punktu
 *   wzdłuż łańcucha, bo ozdoba wystaje za jego końce; poza wyglądem nic od nich nie zależy; masses, radii — masa
 *   i promień kolizji w każdym węźle; kształt kolizji części to koła węzłów i odcinki między nimi o promieniu
 *   zmieniającym się równo od węzła do węzła; supports — końce błony skrzydła, którymi opiera się o podłoże. Role tail
 *   i wing i pole supports ma tylko gotowy zawodnik (roster.js)
 * @typedef {{ size: number, mass: number, scale: number, origin: { x: number, y: number }, facing: 1 | -1,
 *   traits: import('./fighter-traits.js').Traits, chains: FighterChain[], name?: string }} Fighter
 *   name — tylko u gotowego zawodnika; size — wielkość postaci w jednostkach areny: przekątna ramki jej tuszu bez
 *   ozdób; mass — suma mas, zależna od cechy weight; traits — cechy z proporcji; chains — kręgosłup pierwszy, a każdy
 *   następny po tym, z którego wyrasta. Układ postaci: x = 0 pod środkiem masy, y = 0 na najniższym brzegu tuszu, oś y
 *   w dół, więc postać stoi na y = 0. Punkt kartki to origin + punkt / scale; facing — w którą stronę patrzy: 1 — w prawo,
 *   −1 — w lewo (facing.js)
 */

/**
 * @param {{ strokes: ReadonlyArray<{ id: number, points: ReadonlyArray<number>, lineWidth: number, role?: string }> }} snapshot
 *   migawka rysunku (K-1)
 * @param {typeof FIGHT_CONFIG} [config]
 * @returns {{ fighter: Fighter | null, problems: import('./fighter-parts.js').FighterProblem[] }} null z powodami
 */
export function parseFighter(snapshot, config = FIGHT_CONFIG) {
  const found = findParts(snapshot, config);
  const { problems } = found;
  return { fighter: problems.length > 0 ? null : buildFighter(snapshot, found, config), problems };
}

/**
 * Niedokończony rysunek (podgląd na kartce, fighter-preview.js): opis z części, które są już połączone z kręgosłupem.
 * Do walki się nie nadaje — może nie mieć głowy albo kończyn — a kompletny rysunek daje to samo co parseFighter.
 * @param {Parameters<typeof parseFighter>[0]} snapshot migawka rysunku (K-1)
 * @param {typeof FIGHT_CONFIG} [config]
 * @returns {ReturnType<typeof parseFighter>} fighter jest null tylko bez kręgosłupa; powody jak w parseFighter
 */
export function parseSketch(snapshot, config = FIGHT_CONFIG) {
  const found = findParts(snapshot, config);
  const hasSpine = found.parts[0]?.role === 'spine';
  return { fighter: hasSpine ? buildFighter(snapshot, found, config) : null, problems: found.problems };
}

/** Szkielet z tuszem z rozpoznanych części; pierwszą musi być kręgosłup. */
function buildFighter(snapshot, { parts, eyes, size }, config) {
  const axes = traceChains(parts, size, config.skeleton);
  const inks = parts.map((part, index) => inkOf(snapshot, part, eyes.filter((eye) => eye.part === index)));
  // Wielkość do areny to cały narysowany zawodnik. `size` z rozpoznania jest miarą progów: przy krótkim tułowiu bywa
  // mniejsza, a przeskalowana nią wielkogłowa postać byłaby na arenie większa od innych.
  const frame = inkFrame(inks.flatMap(({ strokes }) => strokes));
  const figure = frame.size;

  // Kręgosłup ma węzły zawsze równo: na nim zaczepiają się wszystkie części, a tusz szerokiego tułowia leży daleko
  // od osi i przy nierównych odcinkach rwałby się w zgięciu (pomiar E14-02: tułów kota o 6,6 jednostki areny zamiast
  // o 2,6).
  const places = axes.map((axis, index) => placeNodes(axis, inks[index].strokes, size, config, index === 0));
  // Od końców do kręgosłupa: łańcuch obejmuje swój tusz i początki łańcuchów, które z niego wyrastają.
  const nodes = [];
  const settle = (index) => {
    const children = parts.map((_, i) => i).filter((i) => parts[i].parent === index);
    const joints = children.map((child) => settle(child).slice(0, 2));
    const eyeCenters = inks[index].eyes.map(({ x, y }) => [x, y]);
    const placed = pointsAlong(axes[index].line, places[index].slice(1, -1));
    nodes[index] = coverPoints(placed, [...inks[index].strokes.map((stroke) => stroke.points), ...eyeCenters, ...joints]);
    return nodes[index];
  };
  settle(0);

  const pinners = nodes.map(createPinner);
  const { maxReach, maxStretch, stretchSlack } = config.details;
  const drawn = parts.map(({ role, parent }, index) => {
    const pinned = pinInk(inks[index], pinners[index]);
    const chain = { length: lineLength(nodes[index]), maxStretch, slack: size * stretchSlack };
    const pinWorn = ({ hold, ...stroke }) => ({ ...stroke, ...pinDetail(pinners[index], stroke.points, hold, chain) });
    const joint = parent === null ? null : pinners[parent](nodes[index][0], nodes[index][1]);
    return {
      role,
      parent,
      joint: joint && { s: joint.s, d: joint.d },
      nodes: nodes[index],
      axis: frameOf(nodes[index], pinned.eyes),
      ...pinned,
      details: fitDetails(inks[index].details, frame, figure * maxReach).map(pinWorn),
      ...weighInk(pinned.strokes, nodes[index], size, figure, config),
    };
  });
  const facing = drawnFacing(drawn, figure, config);
  const strikes = strikingParts(drawn, facing);
  const chains = drawn.map((chain, index) => ({ ...chain, strikes: strikes[index] }));
  return withTraits({ ...toArena(chains, figure, config.arena.fighterSize), facing }, config);
}

// --- Osie łańcuchów ----------------------------------------------------------------------------------------------

/** Oś tuszu każdej części i liczba węzłów jej łańcucha (toAxis), w jednostkach rysunku. */
function traceChains(parts, size, settings) {
  const graphOf = (pieces) =>
    createInkGraph(pieces.map((piece) => piece.points), { cell: size * settings.cell, link: size * settings.link });
  // Szerokość części to cały tusz, który się z nią porusza: tułów rwie się na wygiętym kręgosłupie tak samo jak obrys.
  const inkOfPart = ({ pieces, carried }, graph) => (carried.length > 0 ? graphOf([...pieces, ...carried]) : graph);
  const step = size * settings.axisStep;
  const heads = parts.filter((part) => part.role === 'head' && part.parent === 0);
  const body = graphOf(parts[0].pieces);
  const bodyAxis = traceSpine(body, heads.flatMap((head) => head.roots), step);
  const spine = toAxis(bodyAxis, inkOfPart(parts[0], body), 'spine', size, settings);
  const pelvis = spine.line.slice(0, 2);
  const neck = spine.line.slice(-2);
  return parts.map((part, index) => {
    if (index === 0) return spine;
    const graph = graphOf(part.pieces);
    const starts = chooseRoots(part, part.role === 'leg' ? pelvis : neck, settings).map(([x, y]) => nearestNode(graph, x, y));
    return toAxis(traceAxis(graph, starts, { step }), inkOfPart(part, graph), part.role, size, settings);
  });
}

/**
 * Oś ciała od miednicy do szyi. Szyja to koniec ciała bliższy głowom, a miednica — miejsce najdalsze od niej wzdłuż
 * tuszu: u patyczaka drugi koniec kreski, a w obrysie tułowia jego przeciwna strona, więc oś biegnie środkiem brzucha.
 * @param {ReadonlyArray<number>} headRoots miejsca zaczepienia głów [x0, y0, …]; bez nich szyją jest góra ciała
 */
function traceSpine(graph, headRoots, step) {
  const count = headRoots.length / 2;
  const top = graph.reduce((highest, node, i) => (node.y < graph[highest].y ? i : highest), 0);
  const mean = (offset) => headRoots.reduce((sum, value, i) => (i % 2 === offset ? sum + value : sum), 0) / count;
  const neck = count > 0 ? nearestNode(graph, mean(0), mean(1)) : top;
  const pelvis = farthestNode(inkDistances(graph, [neck]));
  return traceAxis(graph, [pelvis], { step });
}

/**
 * Miejsca, od których zaczyna się oś części. Część dotykająca ciała dwoma końcami to obrys (oba końce są barkiem,
 * a oś biegnie środkiem) albo ręka oparta na biodrze — wtedy barkiem jest koniec bliższy szyi, a u nogi biodrem
 * koniec bliższy miednicy.
 */
function chooseRoots({ roots, pieces }, [bodyX, bodyY], settings) {
  const points = [];
  for (let i = 0; i < roots.length; i += 2) points.push([roots[i], roots[i + 1]]);
  const toBody = ([x, y]) => Math.hypot(x - bodyX, y - bodyY);
  const main = points.reduce((nearest, point) => (toBody(point) < toBody(nearest) ? point : nearest));
  return points.filter((point) => {
    if (point === main) return true;
    const width = Math.hypot(point[0] - main[0], point[1] - main[1]);
    let depth = 0;
    for (const { points: ink } of pieces) {
      for (let i = 0; i < ink.length; i += 2) depth = Math.max(depth, distanceToSegment(ink[i], ink[i + 1], main, point));
    }
    return width <= settings.outlineRootWidth * depth;
  });
}

function distanceToSegment(x, y, [ax, ay], [bx, by]) {
  const [dx, dy] = [bx - ax, by - ay];
  const square = dx * dx + dy * dy;
  const t = square > 0 ? Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / square)) : 0;
  return Math.hypot(x - ax - dx * t, y - ay - dy * t);
}

// Kierunek części narysowanej kropką: głowa i szyja w górę, noga w dół, ręka w bok.
const DOT_DIRECTION = Object.freeze({ spine: [0, -1], head: [0, -1], arm: [1, 0], leg: [0, 1] });

/**
 * Oś łańcucha i liczba jego węzłów: tyle, ile zgięć potrzebuje długość osi; oś za krótka na łańcuch rośnie do minimum.
 * @returns {{ line: number[], count: number }}
 */
function toAxis(axis, graph, role, size, settings) {
  const shortest = size * settings.minLength;
  let line = straighten(axis, graph, settings);
  let length = lineLength(line);
  if (length < shortest) {
    const [x, y, endX, endY] = [line[0], line[1], line.at(-2), line.at(-1)];
    const span = Math.hypot(endX - x, endY - y);
    const [dirX, dirY] = span > 1e-6 ? [(endX - x) / span, (endY - y) / span] : DOT_DIRECTION[role];
    line = [x, y, x + dirX * shortest, y + dirY * shortest];
    length = shortest;
  }
  const wanted = Math.round(length / (size * settings.segment)) + 1;
  return { line, count: Math.min(settings.maxNodes, Math.max(settings.minNodes[role], wanted)) };
}

/**
 * Miejsca węzłów na osi części. Kształtem kolizji są koła węzłów i odcinki między nimi, więc węzły stoją równo
 * tylko wtedy, gdy taki kształt obejmuje rysunek: głowa na długiej szyi wypada między węzłami, a tępy koniec ręki
 * z obrysu zostaje poza stożkiem do ostatniego węzła. Wtedy jeden węzeł — najbliższy — staje tam, gdzie kształt
 * zostawia najmniej tuszu poza sobą (środek głowy, miejsce o promień przed końcem dłoni), a pozostałe rozkładają się
 * równo po obu jego stronach. Miejsce wybiera pole tuszu poza kształtem, a o samym przesunięciu decyduje wyraźna
 * poprawa (placeGain, placeArea w fight-config.js): drżenie ręki na zwykłej kresce jej nie daje.
 * @param {boolean} even bez przesuwania: węzły równo, a gdy to wyraźnie poprawia kształt — o jeden więcej (okrągły
 *   brzuch przy parzystej liczbie węzłów nie ma żadnego w środku, więc koła są za małe na jego boki)
 * @returns {number[]} odległości węzłów od początku osi, wzdłuż niej
 */
function placeNodes({ line, count }, strokes, size, config, even) {
  const { skeleton } = config;
  const total = lineLength(line);
  const evenly = (nodes) => Array.from({ length: nodes }, (_, i) => (total * i) / (nodes - 1));
  const uniform = evenly(count);
  const { profile, halfWidth } = profileOf(line, strokes, size, config);
  const { length, before, after } = profile;
  /** Tusz poza kształtem przy węzłach w podanych miejscach; skrajne węzły obejmą tusz za końcami osi. */
  const spill = (places) => {
    const centers = places.map((at, i) => (i === 0 ? -before : i === places.length - 1 ? length + after : at));
    const radii = centers.map((center, i) => roomAt(profile, halfWidth, places[i], center + before, length + after - center));
    return profile.spill(centers, radii);
  };

  // Równy rozstaw zostaje, dopóki przesunięcie węzła nie poprawia wyraźnie: postacie z kresek się nie zmieniają.
  // Samo wystawanie nie wystarcza przy głowie z czułkami: te wystają tak samo w każdym układzie, a głowa już nie.
  const [gain, area] = [size * skeleton.placeGain, size * size * skeleton.placeArea];
  const plain = spill(uniform);
  if (plain.depth <= gain && plain.area <= area) return uniform; // nie ma czego poprawiać: większość części z kresek
  const better = (spilled) => plain.depth - spilled.depth > gain || plain.area - spilled.area > area;
  if (even) {
    const denser = evenly(Math.min(skeleton.maxNodes, count + 1));
    return better(spill(denser)) ? denser : uniform;
  }

  const scan = Math.max(2, Math.ceil((length * SCANS_PER_CELL) / (size * skeleton.profileStep)));
  let [best, least] = [uniform, { area: Infinity, depth: Infinity }];
  for (let k = 1; k < scan; k += 1) {
    const center = (length * k) / scan;
    const node = Math.min(count - 2, Math.max(1, Math.round((center / length) * (count - 1))));
    // Odcinki po obu stronach przesuniętego węzła, razem z tym, o co łańcuch wydłuży się na końcach.
    const [near, far] = [center / node, (length - center) / (count - 1 - node)];
    const spans = [near + (node === 1 ? before : 0), far + (node === count - 2 ? after : 0), near, far];
    if (Math.max(...spans) > skeleton.maxSpanRatio * Math.min(...spans)) continue;
    const places = uniform.map((_, i) =>
      i <= node ? (center * i) / node : center + ((length - center) * (i - node)) / (count - 1 - node),
    );
    const spilled = spill(places);
    if (spilled.area < least.area) [best, least] = [places, spilled];
  }
  return better(least) ? best : uniform;
}

// Miejsca przeglądu osi na komórkę profilu przy szukaniu miejsca węzła.
const SCANS_PER_CELL = 4;

/** Profil tuszu części wzdłuż łamanej (osi tuszu albo łańcucha) i połowa grubości jej najcieńszej kreski. */
function profileOf(line, strokes, size, { skeleton, body }) {
  const profile = createInkProfile(line, strokes, { step: size * skeleton.profileStep, share: body.radiusPercentile });
  return { profile, halfWidth: Math.min(...strokes.map((stroke) => stroke.lineWidth)) / 2 };
}

/**
 * Promień największego koła, które mieści się w kształcie części: w zasięgu tuszu wokół (profil) i przed końcami
 * łańcucha. Za końcem tusz się kończy, więc większe koło wystawałoby poza rysunek, a postać stałaby nad podłożem;
 * przy początku część bywa otwarta — obrys ręki zaczyna się dwoma końcami po bokach osi, a za nimi jest ciało.
 * @param {number} toStart odległość od początku łańcucha wzdłuż niego
 * @param {number} toEnd odległość od końca
 */
function roomAt(profile, halfWidth, at, toStart, toEnd) {
  return Math.min(profile.room(at), toEnd + halfWidth, Math.hypot(toStart, profile.mouth) + halfWidth);
}

/** Prostuje oś szerokiej części w stronę odcinka między jej końcami (dlaczego — straightFrom w fight-config.js). */
function straighten(axis, graph, { straightInkShare, straightFrom, straightFull }) {
  const length = lineLength(axis);
  if (length === 0) return axis;
  const reaches = graph.map(({ x, y, weight }) => {
    let reach = Infinity;
    for (let i = 2; i < axis.length; i += 2) {
      reach = Math.min(reach, distanceToSegment(x, y, [axis[i - 2], axis[i - 1]], [axis[i], axis[i + 1]]));
    }
    return { reach, weight };
  });
  const share = Math.min(1, Math.max(0, (inkReach(reaches, straightInkShare) / length - straightFrom) / (straightFull - straightFrom)));
  if (share === 0) return axis;
  const straight = resampleLine([axis[0], axis[1], axis.at(-2), axis.at(-1)], axis.length / 2);
  return axis.map((value, i) => value + (straight[i] - value) * share);
}

// --- Tusz na łańcuchu --------------------------------------------------------------------------------------------

/** Kreski poruszające się z częścią (jej tusz, drobiazgi i narysowane oczy), oczy z numerami tych kresek i ozdoby. */
function inkOf(snapshot, part, partEyes) {
  const strokes = [...part.pieces, ...part.carried].map(({ strokeIndex, points }) => toStroke(snapshot, strokeIndex, points));
  const addWhole = (strokeIndex) => strokes.push(toStroke(snapshot, strokeIndex, snapshot.strokes[strokeIndex].points)) - 1;
  const eyes = partEyes.map(({ strokeIndex, x, y, radius, pupils, inner, pupilRadius }) => ({
    strokeIndex: strokeIndex < 0 ? -1 : addWhole(strokeIndex),
    x,
    y,
    radius,
    pupils: pupils.map(addWhole),
    inner,
    pupilRadius,
  }));
  const toDetail = ({ strokeIndex, points, hold }) => ({ ...toStroke(snapshot, strokeIndex, points), hold });
  return { strokes, eyes, details: part.details.map(toDetail) };
}

function toStroke(snapshot, strokeIndex, points) {
  const { id, lineWidth = APP_CONFIG.drawing.defaultLineWidth } = snapshot.strokes[strokeIndex]; // brak — domyślna (K-1)
  return { id, lineWidth, points: [...points] };
}

/**
 * Ozdoba, która wystaje poza ramkę postaci dalej niż o `reach`, maleje ku miejscu, którego się trzyma (dlaczego —
 * maxReach w fight-config.js). Ozdoby jednego miejsca maleją razem, żeby pompon nie odpadł od kapelusza.
 */
function fitDetails(details, frame, reach) {
  const limits = [
    [frame.minX - reach, frame.maxX + reach],
    [frame.minY - reach, frame.maxY + reach],
  ];
  const shares = new Map(details.map(({ hold }) => [hold, 1]));
  for (const { points, hold } of details) {
    points.forEach((value, i) => {
      const [low, high] = limits[i % 2];
      const kept = Math.min(high, Math.max(low, value));
      const from = hold[i % 2]; // zawsze w ramce, bo to tusz postaci
      if (kept !== value) shares.set(hold, Math.min(shares.get(hold), (kept - from) / (value - from)));
    });
  }
  return details.map((detail) => {
    const { points, hold } = detail;
    const share = shares.get(hold);
    const pull = (value, i) => hold[i % 2] + share * (value - hold[i % 2]);
    return share === 1 ? detail : { ...detail, points: points.map(pull) };
  });
}

/** Ramka tuszu; size — jej przekątna, a w postaci z samych kropek co najmniej grubość kreski. */
function inkFrame(strokes) {
  let [minX, minY, maxX, maxY, thickest] = [Infinity, Infinity, -Infinity, -Infinity, 0];
  for (const { points, lineWidth } of strokes) {
    thickest = Math.max(thickest, lineWidth);
    for (let i = 0; i < points.length; i += 2) {
      minX = Math.min(minX, points[i]);
      maxX = Math.max(maxX, points[i]);
      minY = Math.min(minY, points[i + 1]);
      maxY = Math.max(maxY, points[i + 1]);
    }
  }
  return { minX, minY, maxX, maxY, size: Math.max(thickest, Math.hypot(maxX - minX, maxY - minY)) };
}

function pinInk({ strokes, eyes }, pin) {
  const pinsOf = (points) => {
    const pins = [];
    for (let i = 0; i < points.length; i += 2) {
      const { s, d } = pin(points[i], points[i + 1]);
      pins.push(s, d);
    }
    return pins;
  };
  return {
    strokes: strokes.map((stroke) => ({ ...stroke, pins: pinsOf(stroke.points) })),
    eyes: eyes.map((eye) => {
      const { s, d } = pin(eye.x, eye.y);
      return { ...eye, s, d };
    }),
  };
}

/**
 * Układ odniesienia łańcucha. Oczy zapamiętują kierunek powiek względem ciała przy oku (blinking.js), więc na
 * zgiętej szyi liczy się kierunek właśnie w tym miejscu, a nie od nasady do czubka.
 */
export function frameOf(nodes, eyes) {
  let [dirX, dirY] = [nodes.at(-2) - nodes[0], nodes.at(-1) - nodes[1]];
  if (eyes.length > 0) {
    const segments = nodes.length / 2 - 1;
    const s = eyes.reduce((sum, eye) => sum + eye.s, 0) / eyes.length;
    const i = 2 * Math.min(segments - 1, Math.floor(s * segments));
    [dirX, dirY] = [nodes[i + 2] - nodes[i], nodes[i + 3] - nodes[i + 1]];
  }
  const length = Math.hypot(dirX, dirY);
  // Łańcuch, który wraca do swojego początku, nie ma kierunku z końców — wystarczy dowolny.
  [dirX, dirY] = length > 1e-9 ? [dirX / length, dirY / length] : [0, 1];
  return { dirX, dirY, normX: -dirY, normY: dirX, length: lineLength(nodes) };
}

/**
 * Masa i promień każdego węzła z tuszu wokół niego. Masa to długość kresek (kropka waży tyle, ile jej średnica),
 * jak u stworka Zabawy; jednostką jest jeden odcinek łańcucha narysowany jedną kreską. Promień to rozrzut tuszu
 * w poprzek łańcucha razem z połową grubości kreski, ale najwyżej taki, żeby koło mieściło się w narysowanym
 * kształcie (roomAt) — liczonym od odcinków łańcucha, bo to one są osią kształtu kolizji.
 * @param {number} size wielkość z rozpoznania części: miara ustawień szkieletu
 * @param {number} figure wielkość całej postaci: miara masy
 */
function weighInk(strokes, nodes, size, figure, config) {
  const settings = config.body;
  const { profile, halfWidth } = profileOf(nodes, strokes, size, config);
  const count = nodes.length / 2;
  const segments = count - 1;
  const masses = new Array(count).fill(0);
  const around = Array.from({ length: count }, () => []);
  for (const { points, pins, lineWidth } of strokes) {
    for (let i = 0; i < points.length; i += 2) {
      const weight = pointWeight(points, i, lineWidth);
      const t = pins[i] * segments;
      const low = Math.min(segments - 1, Math.floor(t));
      masses[low] += weight * (low + 1 - t);
      masses[low + 1] += weight * (t - low);
      around[Math.round(t)].push({ reach: Math.abs(pins[i + 1]) + lineWidth / 2, weight });
    }
  }
  const unit = figure * settings.massUnit;
  return {
    masses: masses.map((mass) => Math.min(settings.maxMass, Math.max(settings.minMass, mass / unit))),
    radii: around.map((ink, i) => {
      const [toStart, toEnd] = [lineLength(nodes.slice(0, 2 * i + 2)), lineLength(nodes.slice(2 * i))];
      const room = roomAt(profile, halfWidth, toStart, toStart, toEnd);
      return Math.max(halfWidth, Math.min(room, inkReach(ink, settings.radiusPercentile)));
    }),
  };
}

/** Waga punktu kreski: połowa sąsiednich odcinków; kreska bez długości waży w pierwszym punkcie tyle, ile jej średnica. */
function pointWeight(points, i, lineWidth) {
  const span = (a, b) => (a >= 0 && b < points.length ? Math.hypot(points[b] - points[a], points[b + 1] - points[a + 1]) : 0);
  const weight = (span(i - 2, i) + span(i, i + 2)) / 2;
  return i === 0 && lineLength(points) === 0 ? lineWidth : weight;
}

// --- Jednostki areny ---------------------------------------------------------------------------------------------

/** Przelicza opis z jednostek rysunku na układ postaci w jednostkach areny (opis układu: typ Fighter). */
function toArena(chains, size, fighterSize) {
  const scale = fighterSize / size;
  let mass = 0;
  let center = 0;
  let ground = -Infinity;
  for (const { nodes, masses, strokes } of chains) {
    masses.forEach((value, i) => {
      mass += value;
      center += value * nodes[2 * i];
    });
    for (const { points, lineWidth } of strokes) {
      for (let i = 1; i < points.length; i += 2) ground = Math.max(ground, points[i] + lineWidth / 2);
    }
  }
  const origin = { x: center / mass, y: ground };
  const x = (value) => (value - origin.x) * scale;
  const y = (value) => (value - origin.y) * scale;
  const place = (points) => points.map((value, i) => (i % 2 === 0 ? x(value) : y(value)));
  const spread = (pins) => pins.map((value, i) => (i % 2 === 0 ? value : value * scale));
  const inkOnArena = ({ id, lineWidth, points, pins }) => ({
    id,
    lineWidth: lineWidth * scale,
    points: place(points),
    pins: spread(pins),
  });
  return {
    size: fighterSize,
    mass,
    scale,
    origin,
    chains: chains.map((chain) => ({
      ...chain,
      joint: chain.joint && { s: chain.joint.s, d: chain.joint.d * scale },
      nodes: place(chain.nodes),
      axis: { ...chain.axis, length: chain.axis.length * scale },
      strokes: chain.strokes.map(inkOnArena),
      details: chain.details.map((detail) => ({ ...inkOnArena(detail), along: detail.along.map((value) => value * scale) })),
      radii: chain.radii.map((radius) => radius * scale),
      eyes: chain.eyes.map((eye) => ({
        ...eye,
        x: x(eye.x),
        y: y(eye.y),
        d: eye.d * scale,
        radius: eye.radius * scale,
        inner: eye.inner * scale,
        pupilRadius: eye.pupilRadius * scale,
      })),
    })),
  };
}
