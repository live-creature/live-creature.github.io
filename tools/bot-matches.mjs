// Mecze bot kontra bot w kilku wątkach (E16-02): silnik testów etapu walki i turniejów balansu (E18-02).
// Po co wątki: jeden mecz to ok. minuty gry i 1–2 s liczenia, więc dwieście po kolei trwałoby kilka minut. Każdy mecz ma
// własne ziarno, a wynik wraca na swoje miejsce, więc liczba wątków niczego w wynikach nie zmienia.
// Turniej liczy rundy, a nie mecze: w meczu do 3 wygranych mała przewaga jednej postaci rośnie, a połowa czasu to odliczanie.
// To nie jest osobne polecenie: importuje je tools/fight-stage-tests.mjs.

import { availableParallelism } from 'node:os';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import { CREATURE_CONFIG } from '../src/creature/creature-config.js';
import { createBot } from '../src/fight/bot.js';
import { FIGHT_CONFIG } from '../src/fight/fight-config.js';
import { createFightWorld } from '../src/fight/fight-world.js';
import { FIGHTER_DRAWINGS } from '../src/fight/fighter-drawings.js';
import { parseFighter } from '../src/fight/fighter-parser.js';
import { createMatch } from '../src/fight/match.js';
import { rosterFighter } from '../src/fight/roster.js';
import { logger } from '../src/utils/logger.js';
import { BALANCE_DRAWINGS } from '../tests/unit/balance-drawings.js';
import { seeded } from '../tests/unit/body-measure.js';
import { createTactic, TACTICS } from '../tests/unit/simple-tactics.js';

const STEP_MS = CREATURE_CONFIG.physics.stepMs;
// Tyle gry bez rozstrzygnięcia to zawieszenie: runda ma najwyżej ok. 80 s (match.js), a remisy zdarzają się rzadko.
const GIVE_UP_S = 900;
// Więcej wątków nie przyspiesza zauważalnie, a zabierałoby komputer użytkownikowi.
const MAX_THREADS = 8;
/** Mecz, który liczy same rundy: bez końca i prawie bez czekania między nimi. */
const ROUNDS_ONLY = Object.freeze({
  ...FIGHT_CONFIG,
  match: Object.freeze({ ...FIGHT_CONFIG.match, winsNeeded: Infinity, countdownS: 1, resultS: 0.5 }),
});
/** Przedrostek nazwy gotowego zawodnika (roster.js) w zleceniach i wynikach: `dragon` jest też wśród rysunków testowych. */
export const READY = 'gotowy ';

/**
 * @typedef {{ fighters: [string, string], levels: [string, string], seed: number, rounds?: number, sizes?: [number, number] }} MatchJob
 *   nazwy rysunków (fighter-drawings.js, balance-drawings.js) albo gotowych zawodników z przedrostkiem READY, poziomy botów
 *   albo proste taktyki (simple-tactics.js) w kolejności miejsc startu i ziarno; rounds — tyle rund zamiast całego meczu;
 *   sizes — wielkości narysowanych zawodników, zwykle standardowe (D-40)
 * @typedef {{ winner: number | null, wins: ReadonlyArray<number>, seconds: number, rounds: number, overtimes: number,
 *   draws: number, knockOuts: number, ringOuts: number, landed: [number, number], blocked: [number, number],
 *   parried: [number, number], warnings: number }} MatchResult
 *   winner — null, gdy mecz się nie skończył; wins — wygrane rundy; seconds — czas gry razem z odliczaniem; knockOuts,
 *   ringOuts — rundy rozstrzygnięte nokautem i wypadnięciem; landed, blocked, parried — ciosy, które każdy z graczy zadał,
 *   przyjął na blok i sparował; warnings — wpisy ostrzeżeń silnika
 */

function fighterOf(name, size = FIGHT_CONFIG.arena.fighterSize) {
  if (name.startsWith(READY)) return rosterFighter(name.slice(READY.length));
  const config = { ...FIGHT_CONFIG, arena: { ...FIGHT_CONFIG.arena, fighterSize: size } };
  return parseFighter(FIGHTER_DRAWINGS[name] ?? BALANCE_DRAWINGS[name], config).fighter;
}

/** @param {MatchJob} job @returns {MatchResult} */
function playMatch({ fighters, levels, seed, rounds = Infinity, sizes = [] }) {
  const world = createFightWorld(fighters.map((name, who) => fighterOf(name, sizes[who])));
  const match = createMatch(world, rounds === Infinity ? FIGHT_CONFIG : ROUNDS_ONLY);
  const bots = levels.map((level, who) => {
    const random = seeded(seed + who);
    return Object.hasOwn(TACTICS, level) ? createTactic(match, who, { tactic: level, random }) : createBot(match, who, { level, random });
  });
  const result = { winner: null, wins: [0, 0], seconds: 0, rounds: 0, overtimes: 0, draws: 0, knockOuts: 0, ringOuts: 0, landed: [0, 0], blocked: [0, 0], parried: [0, 0], warnings: 0 };
  const { warn } = logger;
  logger.warn = () => (result.warnings += 1);
  match.subscribe(({ type, attacker, victim, blocked }) => {
    if (type === 'hit') result.landed[attacker] += 1;
    if (type === 'hit' && blocked) result.blocked[victim] += 1;
    if (type === 'parry') result.parried[victim] += 1;
  });
  match.onChange(({ phase, overtime, outcome }) => {
    if (phase !== 'result') return;
    result.rounds += 1;
    // Według wyniku, a nie zdarzeń: po rozstrzygnięciu potrafi wypaść także zwycięzca.
    result[outcome.by === 'ko' ? 'knockOuts' : 'ringOuts'] += 1;
    if (overtime) result.overtimes += 1;
    if (outcome.winner === null) result.draws += 1;
  });
  [0, 1].forEach((index) => match.setReady(index, true));
  while (match.state().phase !== 'over' && result.rounds < rounds && result.seconds < GIVE_UP_S) {
    for (const bot of bots) bot.step();
    match.update(STEP_MS);
    result.seconds += STEP_MS / 1000;
  }
  logger.warn = warn;
  return { ...result, winner: match.state().winner, wins: match.state().wins };
}

/**
 * Rozgrywa mecze równolegle.
 * @param {ReadonlyArray<MatchJob>} jobs
 * @returns {Promise<MatchResult[]>} wyniki w kolejności zleceń; odrzucona, gdy wątek się wywróci
 */
export async function playMatches(jobs) {
  const threads = Math.min(jobs.length, MAX_THREADS, Math.max(1, availableParallelism() - 1));
  const results = new Array(jobs.length);
  await Promise.all(
    Array.from({ length: threads }, (_, thread) => new Promise((resolve, reject) => {
      const own = jobs.map((job, index) => ({ job, index })).filter(({ index }) => index % threads === thread);
      const worker = new Worker(new URL(import.meta.url), { argv: [], workerData: { botMatches: own } });
      worker.on('message', ({ index, result }) => (results[index] = result));
      worker.on('error', reject);
      worker.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`wątek meczów zakończony kodem ${code}`))));
    })),
  );
  return results;
}

if (!isMainThread && workerData?.botMatches !== undefined) {
  for (const { job, index } of workerData.botMatches) parentPort.postMessage({ index, result: playMatch(job) });
}
