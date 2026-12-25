// Cechy zawodnika z proporcji rysunku (E18-01, D-27): każda część ciała daje coś innego — tułów z kręgosłupem wagę, nogi
// skoczność, głowa wzrok, a kończyny zasięg i siłę ciosu, zależnie od tego, czy są długie i cienkie, czy krótkie i grube.
// Siłę daje też wysoka sylwetka: za to, że łatwiej ją przewrócić.
// Liczy się udział tuszu części, a nie jego ilość: udziałów jest zawsze sto procent, więc więcej jednej cechy to mniej
// innych. Wielkość rysunku na kartce nic nie zmienia (silnik i tak skaluje każdą postać do tej samej), a prosty patyczak
// nie jest gorszy od postaci zamazanej do limitu.
// Z tego samego powodu masa ciała nie zależy od ilości tuszu, tylko od wagi: mały, gęsty rysunek ważył przedtem trzy razy
// tyle co patyczak i w zderzeniu odpychał go jak ściana. Tusz rozkłada masę między węzły, a jej sumę daje cecha.
// Pasek w połowie to zawodnik przeciętny: walczy dokładnie tak, jak mówią pozostałe grupy ustawień, a pusty i pełny
// zmieniają to o `spread` (fight-config.js, grupa traits).
// Czyste funkcje bez DOM.

import { FIGHT_CONFIG } from './fight-config.js';

/**
 * @typedef {Readonly<{ reach: number, power: number, weight: number, jump: number, sight: number }>} Traits
 *   cechy 0…1, 0,5 — przeciętna: reach — o ile części, które ranią, wyprzedzają resztę ciała od strony przeciwnika (działa
 *   sam z siebie: kto sięga dalej, trafia pierwszy); power — obrażenia zadawane; weight — masa, czyli słabszy odrzut,
 *   i mniejsze obrażenia przyjmowane; jump — siła stuknięcia i szybszy powrót energii; sight — dłuższe okno parowania
 *   i mniej bolesne trafienia w głowę
 */

/** Cechy w kolejności pasków na kartce. */
export const TRAIT_NAMES = Object.freeze(['reach', 'power', 'weight', 'jump', 'sight']);

// Cechy z samego udziału tuszu jednej części. Skrzydła mają już swój bonus — mniejszą grawitację — więc ich tusz nie
// liczy się do niczego.
const SOURCES = Object.freeze({ weight: 'spine', jump: 'leg', sight: 'head' });
// Którą cechą rządzi się każdy skutek w walce.
const EFFECTS = Object.freeze({ damage: 'power', mass: 'weight', hurt: 'weight', spring: 'jump', rest: 'jump', parry: 'sight', headache: 'sight' });
// Ręce i nogi ranią zawsze (D-31).
const LIMBS = Object.freeze(['arm', 'leg']);

const sum = (list) => list.reduce((total, value) => total + value, 0);
const clamp01 = (value) => Math.min(1, Math.max(0, value));

/** Jak daleko w stronę side sięgają części, które spełniają warunek; −Infinity — takich nie ma. */
function extent(chains, side, matches) {
  let far = -Infinity;
  for (const chain of chains) {
    if (matches(chain)) chain.radii.forEach((radius, i) => (far = Math.max(far, side * chain.nodes[2 * i] + radius)));
  }
  return far;
}

/**
 * Które części zadają ciosy: ręce i nogi (D-31), ogon gotowego zawodnika (D-35), a gdy głowa wystaje przed nie wszystkie —
 * także głowy. Taki zawodnik (smok na czterech nogach, wielka głowa na małym ciele) dotyka przeciwnika zawsze najpierw
 * głową, więc bez tego prawie nie ranił (pomiar E18-02: 10–16% wygranych rund).
 * @param {ReadonlyArray<{ role: string, nodes: ReadonlyArray<number>, radii: ReadonlyArray<number>, strikes?: boolean }>} chains
 *   części opisu K-5; strikes — część rani, choć nie jest ręką ani nogą (ogon)
 * @param {1 | -1} facing w którą stronę patrzy
 * @returns {boolean[]} w kolejności części
 */
export function strikingParts(chains, facing) {
  const isArmed = ({ role, strikes }) => LIMBS.includes(role) || strikes === true;
  const bites = extent(chains, facing, ({ role }) => role === 'head') > extent(chains, facing, isArmed);
  return chains.map((chain) => isArmed(chain) || (bites && chain.role === 'head'));
}

/**
 * Cechy z proporcji i masa, która z nich wynika.
 * @template {{ size: number, facing: 1 | -1, chains: ReadonlyArray<{ role: string, strikes: boolean, nodes: number[],
 *   radii: number[], masses: number[], axis: { length: number } }> }} Figure
 * @param {Figure} figure opis K-5 z masami prosto z tuszu
 * @param {typeof FIGHT_CONFIG} [config]
 * @param {Partial<Traits>} [boost] dodatek do cech gotowego zawodnika (roster.js); narysowany go nie ma
 * @returns {Figure & { mass: number, traits: Traits }} ten sam opis z masami przeliczonymi na wagę zawodnika
 */
export function withTraits(figure, config = FIGHT_CONFIG, boost = {}) {
  const { chains, size, facing } = figure;
  const { full, reach: reaches, power: sources } = config.traits;
  const bodily = chains.filter(({ role }) => role !== 'wing');
  const inkOf = (parts) => sum(parts.map(({ masses }) => sum(masses)));
  const all = inkOf(bodily);
  const share = ([name, source]) => [name, clamp01(inkOf(bodily.filter(({ role }) => role === source)) / all / full[name])];

  const strikers = bodily.filter(({ strikes }) => strikes);
  // Przeciwnik jest zawsze z przodu (facing.js), więc ręka z tyłu nie wydłuża zasięgu.
  const lead = (extent(strikers, facing, () => true) - extent(bodily, facing, ({ strikes }) => !strikes)) / size;
  const reach = clamp01((lead - reaches[0]) / (reaches[1] - reaches[0]));
  // Grubość: ile tuszu przypada na długość kończyn. Narysowana dłuższa jest cieńsza, a dołożenie drugiej pary rąk nie
  // daje siły za darmo.
  const thickness = (inkOf(strikers) / all) * (size / sum(strikers.map(({ axis }) => axis.length)));
  // Wysokość środka masy nad stopami (y = 0, oś w dół).
  const height = sum(bodily.flatMap(({ masses, nodes }) => masses.map((mass, i) => -mass * nodes[2 * i + 1]))) / all / size;
  const tall = clamp01((height - sources.height[0]) / (sources.height[1] - sources.height[0]));
  const power = strikers.length === 0 ? 0 : sources.thick * clamp01(thickness / sources.thickness) + sources.short * (1 - reach) + sources.tall * tall;
  const drawn = { reach, power, ...Object.fromEntries(Object.entries(SOURCES).map(share)) };
  const boosted = Object.entries(drawn).map(([name, value]) => [name, clamp01(value + (boost[name] ?? 0))]);
  const traits = Object.freeze(Object.fromEntries(boosted));

  const mass = config.body.figureMass * factorOf(traits, 'mass', config);
  const scale = mass / inkOf(chains);
  return { ...figure, mass, traits, chains: chains.map((chain) => ({ ...chain, masses: chain.masses.map((value) => value * scale) })) };
}

/**
 * Mnożnik, którym cecha zmienia walkę: 1 przy pasku w połowie.
 * @param {Traits} traits
 * @param {keyof typeof EFFECTS} effect
 * @param {typeof FIGHT_CONFIG} [config]
 */
export function factorOf(traits, effect, config = FIGHT_CONFIG) {
  return 1 + config.traits.spread[effect] * (2 * traits[EFFECTS[effect]] - 1);
}
