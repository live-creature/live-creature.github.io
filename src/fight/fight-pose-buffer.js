// Bufor póz walki u gościa (E17-03): pozy hosta (fight-pose.js) przychodzą nierówno, a ekran gościa rysuje w każdej klatce.
// Kiedy którą pokazać, liczy odtwarzanie wspólne z Zabawą (createPlayback); tu jest to, co wynika z walki — czego między
// dwiema pozami nie wolno wygładzać, bo host przeskoczył:
//   - nowa runda: zawodnicy wracają na miejsca startu, więc do jej pierwszej pozy zostaje obraz końca poprzedniej;
//   - zmiana strony: ciało odbija się w jednej chwili i węzły przechodzą przez jego środek, więc wygładzone zwinęłyby
//     postać; ten zawodnik czeka w pozie sprzed zwrotu, a krótki obrót rysuje potem samo lustro;
//   - życie i stany: cios ma zabrać życie w tej samej klatce, w której go widać, a nie płynnie przed nim.
// Czysta logika bez DOM, bez alokacji w klatce (§4.4).

import { createPlayback } from '../creature/render/pose-buffer.js';
import { FIGHT_CONFIG } from './fight-config.js';
import { readNodes } from './fight-pose.js';

/**
 * @typedef {{ side: 1 | -1, nodes: Float64Array, life: number, energy: number, dashWait: number, guardWait: number,
 *   grounded: boolean, stunned: boolean, out: boolean, parry: boolean, block: boolean }} ShownFighter
 *   zawodnik na chwilę odtwarzania: nodes — węzły wszystkich części [x0, y0, …] w jednostkach areny; paski i stany jak
 *   w FighterPose
 * @typedef {{ time: number, world: number, round: number, left: number, fighters: [ShownFighter, ShownFighter] }} ShownPose
 *   pola jak w FightPose (fight-pose.js)
 */

const BARS = Object.freeze(['life', 'energy', 'dashWait', 'guardWait']); // kolejność z pozy
const STATES = Object.freeze(['grounded', 'stunned', 'out', 'parry', 'block']);

/** @returns {ShownPose} */
const createShown = (counts) => ({
  time: 0,
  world: 0,
  round: 0,
  left: 0,
  fighters: counts.map((count) => ({
    side: 1,
    nodes: new Float64Array(2 * count),
    life: 1,
    energy: 1,
    dashWait: 0,
    guardWait: 0,
    grounded: false,
    stunned: false,
    out: false,
    parry: false,
    block: false,
  })),
});

function write(shown, pose) {
  shown.world = pose.world;
  shown.round = pose.round;
  shown.left = pose.left;
  for (let i = 0; i < 2; i += 1) {
    const { side, bars, states, nodes } = pose.fighters[i];
    const fighter = shown.fighters[i];
    fighter.side = side;
    for (let k = 0; k < BARS.length; k += 1) fighter[BARS[k]] = bars[k];
    for (let k = 0; k < STATES.length; k += 1) fighter[STATES[k]] = states.includes(STATES[k]);
    readNodes(nodes, fighter.nodes);
  }
}

function blend(from, to, fraction, out) {
  const share = from.round === to.round ? fraction : 0;
  const mix = (before, after) => before + (after - before) * share;
  out.world = mix(from.world, to.world);
  out.round = from.round;
  out.left = mix(from.left, to.left);
  for (let i = 0; i < 2; i += 1) {
    const [before, after, fighter] = [from.fighters[i], to.fighters[i], out.fighters[i]];
    fighter.side = before.side;
    fighter.life = before.life;
    fighter.energy = mix(before.energy, after.energy);
    fighter.dashWait = mix(before.dashWait, after.dashWait);
    fighter.guardWait = mix(before.guardWait, after.guardWait);
    for (let k = 0; k < STATES.length; k += 1) fighter[STATES[k]] = before[STATES[k]];
    if (before.side !== after.side) fighter.nodes.set(before.nodes);
    else for (let k = 0; k < fighter.nodes.length; k += 1) fighter.nodes[k] = mix(before.nodes[k], after.nodes[k]);
  }
}

/**
 * @param {readonly [number, number]} counts ile węzłów ma każdy zawodnik (wszystkie części razem)
 * @param {typeof FIGHT_CONFIG} [config]
 * @returns {import('../creature/render/pose-buffer.js').Playback<import('./fight-pose.js').FightPose, ShownPose>} push
 *   przyjmuje pozę sprawdzoną przez isFightPose
 */
export function createFightPoseBuffer(counts, config = FIGHT_CONFIG) {
  return createPlayback({ create: () => createShown(counts), write, blend }, config.mirror);
}
