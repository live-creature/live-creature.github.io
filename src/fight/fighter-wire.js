// Zawodnik przez sieć (E17-01): opis K-5 zapisany tak, żeby lustro gościa zbudowało dokładnie tego samego zawodnika, co
// host. Gotowy zawodnik to sama nazwa — jego dane ma też gość. Narysowany idzie bez tego, co wynika z reszty: pełny opis
// ma ok. 80 B na punkt i gęsty rysunek nie zmieściłby się w wiadomości (K-2).
// Kreska idzie jako przypięcia (s, d), a nie jako punkty, bo to z nich skóra rysuje ją w każdej pozie. Gość liczący
// przypięcia z zaokrąglonych punktów trafiał czasem w inne miejsce łańcucha i tusz odstawał od hosta do 7 jednostek
// areny (pomiar E17-01), a rozmiar jest ten sam. Sam rysunek (K-1) też nie wystarcza: parser dzieli kreski między części,
// a na innym urządzeniu mógłby podzielić je inaczej.
// Dane z sieci nigdy nie kończą się wyjątkiem: zły opis to null, jak nieznana nazwa.
// Moduł ciągnie dane gotowych zawodników, więc strona wczytuje go razem z walką, a nie z poczekalnią (roster.js).
// Czyste funkcje bez DOM.

import { APP_CONFIG } from '../config/app-config.js';
import { createSkin } from '../creature/skin.js';
import { FIGHT_CONFIG } from './fight-config.js';
import { frameOf } from './fighter-parser.js';
import { strikingParts, withTraits } from './fighter-traits.js';
import { rosterFighter } from './roster.js';

// Dokładność: jednostki areny co 0,01 (na dużym ekranie jednostka to ok. 1 px), miejsce na łańcuchu co 0,00001, bo mnoży
// się przez jego długość, a masa co 0,001.
const LENGTH = 100;
const PLACE = 100_000;
const MASS = 1000;
const round = (value, scale) => Math.round(value * scale) / scale;
const roundPins = (pins) => pins.map((value, i) => round(value, i % 2 === 0 ? PLACE : LENGTH));
const packDetail = ({ lineWidth, pins, along }) => [
  round(lineWidth, LENGTH),
  ...along.flatMap((value, i) => [round(pins[2 * i], PLACE), round(pins[2 * i + 1], LENGTH), round(value, LENGTH)]),
];

const DRAWN_ROLES = Object.freeze(['spine', 'head', 'arm', 'leg']); // ogon i skrzydła ma tylko gotowy zawodnik
const MIN_NODES = 3; // jak w K-5
// Sito na liczby bez sensu: arena ma ok. 2,5 tysiąca jednostek, a cały zawodnik waży kilkadziesiąt jednostek masy.
// Dolna granica to dokładność zapisu: masy bliższe zeru po przeliczeniu na wagę zawodnika (withTraits) dałyby nieskończone.
const MAX_LENGTH = 1e5;
const MIN_MASS = 1 / MASS;
const MAX_MASS = 1e3;
// Kreska podzielona między części ma w każdej własne końce, więc postać miewa trochę więcej punktów niż rysunek.
const MAX_POINTS = 2 * APP_CONFIG.drawing.maxPoints;
const MAX_EYES = APP_CONFIG.drawing.maxStrokes;

/**
 * @typedef {{ strokeIndex: number, s: number, d: number, radius: number, pupils: number[], inner: number,
 *   pupilRadius: number }} WireEye oko części: pola jak w K-5, bez miejsca w pozie z rysunku
 * @typedef {{ role: string, parent: number | null, joint: { s: number, d: number } | null, nodes: number[],
 *   masses: number[], radii: number[], strokes: number[][], details?: number[][], eyes: WireEye[] }} WireChain
 *   część zawodnika; strokes — kreski [grubość, s0, d0, s1, d1, …]; details — ozdoby [grubość, s0, d0, along0, s1, …]:
 *   starsza strona ich nie wysyła, a odebrane pomija
 * @typedef {{ name: string } | { size: number, facing: 1 | -1, chains: WireChain[] }} WireFighter
 *   zawodnik w wiadomości: nazwa gotowego albo opis narysowanego, w jednostkach areny
 */

/**
 * Zapis zawodnika do wysłania.
 * @param {import('./fighter-parser.js').Fighter} fighter opis K-5
 * @returns {WireFighter} nowy obiekt gotowy do JSON
 */
export function packFighter({ name, size, facing, chains }) {
  if (name !== undefined) return { name };
  return {
    size: round(size, LENGTH),
    facing,
    chains: chains.map(({ role, parent, joint, nodes, masses, radii, strokes, details, eyes }) => ({
      role,
      parent,
      joint: joint && { s: round(joint.s, PLACE), d: round(joint.d, LENGTH) },
      nodes: nodes.map((value) => round(value, LENGTH)),
      masses: masses.map((value) => round(value, MASS)),
      radii: radii.map((value) => round(value, LENGTH)),
      strokes: strokes.map(({ lineWidth, pins }) => [round(lineWidth, LENGTH), ...roundPins(pins)]),
      details: details.map(packDetail),
      eyes: eyes.map(({ strokeIndex, s, d, radius, pupils, inner, pupilRadius }) => ({
        strokeIndex,
        s: round(s, PLACE),
        d: round(d, LENGTH),
        radius: round(radius, LENGTH),
        pupils: [...pupils],
        inner: round(inner, LENGTH),
        pupilRadius: round(pupilRadius, LENGTH),
      })),
    })),
  };
}

/**
 * Zawodnik z odebranego zapisu.
 * @param {unknown} wire
 * @param {typeof FIGHT_CONFIG} [config]
 * @returns {import('./fighter-parser.js').Fighter | null} opis K-5 dla skóry i lustra; null — zapis jest zły albo to nazwa,
 *   której ta wersja aplikacji nie zna. Kreski mają własne numery, a scale i origin są obojętne (1 i zero): układ
 *   kartki zna tylko host
 */
export function unpackFighter(wire, config = FIGHT_CONFIG) {
  if (!isObject(wire)) return null;
  if (wire.name !== undefined) return rosterFighter(wire.name);
  if (!isDrawn(wire, config)) return null;

  let id = 0;
  const strikes = strikingParts(wire.chains, wire.facing);
  const chains = wire.chains.map((chain, index) => {
    const { role, parent, joint, nodes, masses, radii, strokes: lines, details: worn = [], eyes: looks } = chain;
    const axis = frameOf(nodes, looks);
    const pinned = lines.map(([lineWidth, ...pins]) => ({ id: (id += 1), lineWidth, points: pins, pins }));
    const details = worn.map(([lineWidth, ...marks]) => {
      const pins = marks.filter((_, i) => i % 3 < 2);
      return { id: (id += 1), lineWidth, points: pins, pins, along: marks.filter((_, i) => i % 3 === 2) };
    });
    const skin = createSkin({ spine: nodes, axis, strokes: [...pinned, ...details] });
    skin.pose(); // punkty kresek w pozie z rysunku wynikają z przypięć
    const placed = (stroke, i) => ({ ...stroke, points: Array.from(skin.strokes[i].points) });
    return {
      role,
      parent,
      joint: joint && { s: joint.s, d: joint.d },
      strikes: strikes[index],
      nodes: [...nodes],
      axis,
      strokes: pinned.map(placed),
      details: details.map((detail, i) => placed(detail, pinned.length + i)),
      masses: [...masses],
      radii: [...radii],
      eyes: looks.map(({ strokeIndex, s, d, radius, pupils, inner, pupilRadius }) => {
        const at = { x: 0, y: 0 };
        skin.locate(s, d, at);
        return { strokeIndex, x: at.x, y: at.y, s, d, radius, pupils: [...pupils], inner, pupilRadius };
      }),
    };
  });
  // Cechy wynikają z proporcji, które już tu są, więc gość liczy je sam, tak jak host.
  return withTraits({ size: wire.size, scale: 1, origin: { x: 0, y: 0 }, facing: wire.facing, chains }, config);
}

const isObject = (value) => typeof value === 'object' && value !== null && !Array.isArray(value);
const isIn = (value, low, high) => typeof value === 'number' && value >= low && value <= high;
const isLength = (value) => isIn(value, -MAX_LENGTH, MAX_LENGTH);
const isSize = (value) => isIn(value, Number.MIN_VALUE, MAX_LENGTH);

/** Lista od min do max wartości, z których każda spełnia warunek. Pętla po indeksach: dziura też jest błędem. */
function isList(value, min, max, check) {
  if (!Array.isArray(value) || value.length < min || value.length > max) return false;
  for (let i = 0; i < value.length; i += 1) if (!check(value[i], i)) return false;
  return true;
}

/** Czy to opis narysowanego zawodnika, z którego da się go zbudować. */
function isDrawn({ size, facing, chains }, { parts, skeleton }) {
  if (!isSize(size) || (facing !== 1 && facing !== -1)) return false;
  if (!isList(chains, 1, parts.maxParts + 1, (chain, index) => isChain(chain, index, skeleton.maxNodes))) return false;
  const countOf = (lines, size) => lines.reduce((sum, line) => sum + (line.length - 1) / size, 0);
  const points = chains.reduce((sum, { strokes, details = [] }) => sum + countOf(strokes, 2) + countOf(details, 3), 0);
  return points <= MAX_POINTS;
}

/** Kręgosłup jest pierwszy i jedyny, a każda następna część wyrasta z wcześniejszej (K-5). */
function isChain(chain, index, maxNodes) {
  if (!isObject(chain)) return false;
  const { role, parent, joint, nodes, masses, radii, strokes, details = [], eyes } = chain;
  if (!DRAWN_ROLES.includes(role) || (role === 'spine') !== (index === 0)) return false;
  const isRoot = parent === null && joint === null;
  const isJoined = Number.isInteger(parent) && parent >= 0 && parent < index && isObject(joint) && isIn(joint.s, 0, 1) && isLength(joint.d);
  if (!(index === 0 ? isRoot : isJoined)) return false;
  if (!isList(nodes, 2 * MIN_NODES, 2 * maxNodes, isLength) || nodes.length % 2 !== 0) return false;
  const count = nodes.length / 2;
  return (
    isList(masses, count, count, (value) => isIn(value, MIN_MASS, MAX_MASS)) &&
    isList(radii, count, count, isSize) &&
    isList(strokes, 0, MAX_POINTS, (stroke) => isInkLine(stroke, 2)) &&
    isList(details, 0, MAX_POINTS, (detail) => isInkLine(detail, 3)) &&
    isList(eyes, 0, MAX_EYES, (eye) => isEye(eye, strokes.length))
  );
}

/** Grubość i co najmniej jedno przypięcie z tylu liczb: miejsce na łańcuchu, a za nim odsunięcia. */
function isInkLine(line, size) {
  const isNumber = (value, i) => (i === 0 ? isSize(value) : i % size === 1 ? isIn(value, 0, 1) : isLength(value));
  return isList(line, 1 + size, 1 + size * MAX_POINTS, isNumber) && line.length % size === 1;
}

/** Oko: gotowe (−1) albo kreska tej samej części; źrenice też są jej kreskami. */
function isEye(eye, strokeCount) {
  const isIndex = (value) => Number.isInteger(value) && value >= 0 && value < strokeCount;
  return (
    isObject(eye) &&
    (eye.strokeIndex === -1 || isIndex(eye.strokeIndex)) &&
    isIn(eye.s, 0, 1) &&
    isLength(eye.d) &&
    isSize(eye.radius) &&
    isList(eye.pupils, 0, strokeCount, isIndex) &&
    isIn(eye.inner, 0, MAX_LENGTH) &&
    isIn(eye.pupilRadius, 0, MAX_LENGTH)
  );
}
