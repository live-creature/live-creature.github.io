// Gotowi zawodnicy (E16-05, D-35): z zapisanych danych (roster-data.js, zrobione z obrazków przez
// tools/import-fighter.mjs) powstaje zwykły opis zawodnika K-5, więc silnik nie odróżnia ich od narysowanych.
// W danych są tylko węzły, promienie i kreski; przypięcia, masy i układy części liczą się tutaj, tymi samymi funkcjami
// co przy rysunku: tak dane są kilka razy mniejsze, a gość w sieci policzy je sam z nazwy zawodnika (E17).
// Masa i cechy biorą się z obrysu części, a nie z ilości tuszu: na obrazku jedna część bywa narysowana kilka razy gęściej niż
// reszta i to ona, a nie proporcje, decydowałaby o tym, jak zawodnik walczy.
// Moduł jest duży (dane), więc strona wczytuje go przez import() dopiero wtedy, gdy gracz ma wybrać zawodnika.
// Czyste funkcje bez DOM; parametry w fight-config.js.

import { FIGHT_CONFIG } from './fight-config.js';
import { frameOf } from './fighter-parser.js';
import { strikingParts, withTraits } from './fighter-traits.js';
import { coverPoints, createPinner } from './ink-pins.js';
import { ROSTER_DATA } from './roster-data.js';

const built = new Map();

/**
 * @param {string} name nazwa z ROSTER_NAMES (roster-names.js); inna (np. z sieci) daje null
 * @returns {import('./fighter-parser.js').Fighter | null} opis K-5, wspólny dla wszystkich wywołań: nikt go nie zmienia
 */
export function rosterFighter(name) {
  const data = ROSTER_DATA.find((one) => one.name === name);
  if (data === undefined) return null;
  if (!built.has(name)) built.set(name, buildFighter(data));
  return built.get(name);
}

/**
 * @typedef {{
 *   name: string,
 *   size: number,
 *   chains: Array<{ role: string, parent: number | null, strikes: boolean, nodes: number[], radii: number[],
 *     tips?: number[], strokes: number[][] }>,
 *   eyes: Array<{ chain: number, at: [number, number], radius: number }>,
 *   boost?: Partial<import('./fighter-traits.js').Traits>,
 * }} RosterEntry
 *   size — wielkość na arenie (D-40), liczona bez skrzydeł; nodes, radii — węzły od zaczepienia do końca i promienie
 *   kolizji; tips — końce błony skrzydła, którymi opiera się ono o podłoże obok samych kości; strokes — kreski [grubość, x0, y0, …]; wszystko
 *   w jednostkach areny, y = 0 to podłoże pod stopami; eyes — gotowe oczy aplikacji: numer części, środek i promień;
 *   boost — dodatek do cech z rysunku: wyrównuje zawodnika, którego sam kształt jest słaby (hydra)
 */

/** @param {RosterEntry} data @param {typeof FIGHT_CONFIG} [config] */
export function buildFighter({ name, size, chains, eyes, boost }, config = FIGHT_CONFIG) {
  // Łańcuch obejmuje swój tusz i początki części, które z niego wyrastają: za końcem nie ma gdzie ich przypiąć.
  const nodes = [];
  const cover = (index) => {
    const joints = chains.flatMap((chain, i) => (chain.parent === index ? [cover(i).slice(0, 2)] : []));
    const { nodes: drawn, strokes, tips = [] } = chains[index];
    nodes[index] = coverPoints(drawn, [...strokes.map((stroke) => stroke.slice(1)), ...joints, tips]);
    return nodes[index];
  };
  cover(0);
  const pinners = nodes.map(createPinner);

  let mass = 0;
  let id = 0;
  const parts = chains.map(({ role, parent, strikes, nodes: drawn, radii, tips, strokes }, index) => {
    const pin = pinners[index];
    const pinsOf = (points) => {
      const pins = [];
      for (let i = 0; i < points.length; i += 2) {
        const { s, d } = pin(points[i], points[i + 1]);
        pins.push(s, d);
      }
      return pins;
    };
    const own = nodes[index];
    // Koniec łańcucha przesunął się za tusz, więc jego koło maleje o tyle samo: nadal kończy się tam, gdzie część.
    const stretched = Math.hypot(own.at(-2) - drawn.at(-2), own.at(-1) - drawn.at(-1));
    const thinnest = Math.min(...strokes.map(([lineWidth]) => lineWidth)) / 2;
    const reaches = radii.map((radius, i) => (i === radii.length - 1 ? Math.max(thinnest, radius - stretched) : radius));
    const masses = weighOutline(own, radii, size, config.body);
    mass += masses.reduce((sum, value) => sum + value, 0);
    const looks = eyes
      .filter((eye) => eye.chain === index)
      .map(({ at: [x, y], radius }) => {
        const { s, d } = pin(x, y);
        return { strokeIndex: -1, x, y, s, d, radius, pupils: [], inner: 0, pupilRadius: 0 };
      });
    const joint = parent === null ? null : pinners[parent](own[0], own[1]);
    return {
      role,
      parent,
      joint: joint && { s: joint.s, d: joint.d },
      strikes,
      nodes: own,
      axis: frameOf(own, looks),
      strokes: strokes.map(([lineWidth, ...points]) => ({ id: (id += 1), lineWidth, points, pins: pinsOf(points) })),
      details: [], // ozdoby gotowego zawodnika to zwykłe kreski jego części
      masses,
      radii: reaches,
      ...(tips && { supports: supportsOf(tips, pinsOf(tips), thinnest) }),
      eyes: looks,
    };
  });
  const facing = 1; // narzędzie odbija obrazki tak, żeby każdy gotowy zawodnik patrzył w prawo
  const striking = strikingParts(parts, facing);
  const armed = centered(parts, mass).map((chain, index) => ({ ...chain, strikes: striking[index] }));
  return withTraits({ name, size, scale: 1, origin: { x: 0, y: 0 }, facing, chains: armed }, config, boost);
}

/** Masa węzłów z obrysu części: dwa boki odcinków i półkola na końcach, w jednostkach masy z rysunku (fight-config.js). */
function weighOutline(nodes, radii, size, { massUnit, minMass, maxMass }) {
  const last = radii.length - 1;
  const outline = radii.map((radius, i) => {
    const side = (k) => (k < 0 || k >= last ? 0 : Math.hypot(nodes[2 * k + 2] - nodes[2 * k], nodes[2 * k + 3] - nodes[2 * k + 1]));
    return side(i - 1) + side(i) + (i === 0 || i === last ? Math.PI * radius : 0);
  });
  return outline.map((length) => Math.min(maxMass, Math.max(minMass, length / (size * massUnit))));
}

function supportsOf(tips, pins, radius) {
  return Array.from({ length: tips.length / 2 }, (_, i) => ({ s: pins[2 * i], d: pins[2 * i + 1], radius }));
}

/** Przesuwa postać tak, żeby x = 0 leżało pod środkiem masy (układ K-5). */
function centered(chains, mass) {
  const center = chains.reduce((sum, { nodes, masses }) => masses.reduce((part, value, i) => part + value * nodes[2 * i], sum), 0) / mass;
  const shift = (points) => points.map((value, i) => (i % 2 === 0 ? value - center : value));
  return chains.map((chain) => ({
    ...chain,
    nodes: shift(chain.nodes),
    strokes: chain.strokes.map((stroke) => ({ ...stroke, points: shift(stroke.points) })),
    eyes: chain.eyes.map((eye) => ({ ...eye, x: eye.x - center })),
  }));
}
