// Mecze bot kontra bot w kilku wątkach (E16-02): silnik testów etapu walki, a później turniejów balansu (E18-02).
// Po co wątki: jeden mecz to ok. minuty gry i 1–2 s liczenia, więc dwieście po kolei trwałoby kilka minut. Każdy mecz ma
// własne ziarno, a wynik wraca na swoje miejsce, więc liczba wątków niczego w wynikach nie zmienia.
// To nie jest osobne polecenie: importuje je tools/fight-stage-tests.mjs.

import { availableParallelism } from 'node:os';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import { CREATURE_CONFIG } from '../src/creature/creature-config.js';
import { createBot } from '../src/fight/bot.js';
import { createFightWorld } from '../src/fight/fight-world.js';
import { parseFighter } from '../src/fight/fighter-parser.js';
import { createMatch } from '../src/fight/match.js';
import { rosterFighter } from '../src/fight/roster.js';
import { logger } from '../src/utils/logger.js';
import { seeded } from '../tests/unit/body-measure.js';
import { FIGHTER_DRAWINGS } from '../src/fight/fighter-drawings.js';

const STEP_MS = CREATURE_CONFIG.physics.stepMs;
// Tyle gry bez rozstrzygnięcia to zawieszenie: runda ma najwyżej ok. 80 s (match.js), a remisy zdarzają się rzadko.
const GIVE_UP_S = 900;
// Więcej wątków nie przyspiesza zauważalnie, a zabierałoby komputer użytkownikowi.
const MAX_THREADS = 8;
/** Przedrostek nazwy gotowego zawodnika (roster.js) w zleceniach i wynikach: `dragon` jest też wśród rysunków testowych. */
export const READY = 'gotowy ';

/**
 * @typedef {{ fighters: [string, string], levels: [string, string], seed: number }} MatchJob
 *   nazwy rysunków testowych albo gotowych zawodników z przedrostkiem READY, poziomy botów w kolejności miejsc startu i ziarno
 * @typedef {{ winner: number | null, seconds: number, rounds: number, overtimes: number, draws: number, knockOuts: number,
 *   ringOuts: number, hits: number, parries: number, warnings: number }} MatchResult
 *   winner — null, gdy mecz się nie skończył; seconds — czas gry razem z odliczaniem; warnings — wpisy ostrzeżeń silnika
 */

/** @param {MatchJob} job @returns {MatchResult} */
function playMatch({ fighters, levels, seed }) {
  const world = createFightWorld(fighters.map((name) => (name.startsWith(READY) ? rosterFighter(name.slice(READY.length)) : parseFighter(FIGHTER_DRAWINGS[name]).fighter)));
  const match = createMatch(world);
  const bots = levels.map((level, who) => createBot(match, who, { level, random: seeded(seed + who) }));
  const result = { winner: null, seconds: 0, rounds: 0, overtimes: 0, draws: 0, knockOuts: 0, ringOuts: 0, hits: 0, parries: 0, warnings: 0 };
  const { warn } = logger;
  logger.warn = () => (result.warnings += 1);
  const counted = { hit: 'hits', parry: 'parries', ko: 'knockOuts', ringout: 'ringOuts' };
  match.subscribe(({ type }) => (result[counted[type]] += 1));
  match.onChange(({ phase, overtime, outcome }) => {
    if (phase !== 'result') return;
    result.rounds += 1;
    if (overtime) result.overtimes += 1;
    if (outcome.winner === null) result.draws += 1;
  });
  [0, 1].forEach((index) => match.setReady(index, true));
  while (match.state().phase !== 'over' && result.seconds < GIVE_UP_S) {
    for (const bot of bots) bot.step();
    match.update(STEP_MS);
    result.seconds += STEP_MS / 1000;
  }
  logger.warn = warn;
  result.winner = match.state().winner;
  return result;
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
