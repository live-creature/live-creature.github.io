// Proste taktyki (E18-02): gracz, który w kółko robi jedno. Testy balansu grają nimi przeciw botowi, bo gra, w której
// wygrywa się samym blokiem albo samym stukaniem, przestaje być walką. Taktyka ma tu wszystko, co dałby jej człowiek:
// pełne tempo, na które pozwala energia, pilnowanie krawędzi i powrót na platformę — przegrywać ma sama taktyka, a nie
// niezdarność. Gra zamiarami z K-6, jak bot (src/fight/bot.js).
// Losowość dostaje z zewnątrz, więc to samo ziarno daje tę samą walkę. Plik nie jest testem (nazwa bez `.test`).

import { returnRise, travelOf } from '../../src/fight/bot.js';
import { FIGHT_CONFIG } from '../../src/fight/fight-config.js';

/** Czas między decyzjami i odpowiedź na to, co się stało (s) — szybki człowiek. */
const RHYTHM_S = 0.1;
const REACTION_S = 0.25;

export const TACTICS = Object.freeze({
  /** Obrona trzymana, dopóki się da; bije tylko przeciwnika, którego ogłuszyła parowaniem. */
  block: { guards: true, holds: true },
  /** Obrona naciskana na oślep, raz za razem: każde naciśnięcie otwiera okno parowania. */
  parry: { guards: true, holds: false },
  /** Krótkie stuknięcia w przeciwnika, jedno za drugim. */
  mash: { power: 0, rise: [0.1, 0.6] },
  /** W pełni naładowane stuknięcia, jedno za drugim. */
  charge: { power: 1, rise: [0.1, 0.6] },
  /** Skoki najwyżej, jak się da, i spadanie na przeciwnika. */
  fly: { power: 1, rise: [2, 4], flies: true },
  /** Szarża, gdy tylko jest gotowa; między szarżami stoi. */
  dash: { dashes: true, rise: [0.1, 0.4] },
});

/**
 * @param {Pick<ReturnType<typeof import('../../src/fight/fight-world.js').createFightWorld>, 'arena' | 'fighters' | 'act' | 'time'>} world
 *   mecz albo świat z dwoma zawodnikami
 * @param {number} who numer zawodnika, którym gra
 * @param {{ tactic: keyof typeof TACTICS, random?: () => number, config?: typeof FIGHT_CONFIG }} options
 * @returns {{ step: () => void }} step — wołane raz na każdy krok świata, przed nim
 */
export function createTactic(world, who, { tactic, random = Math.random, config = FIGHT_CONFIG }) {
  const { guards = false, holds = false, dashes = false, flies = false, power = 1, rise = [0.1, 0.6] } = TACTICS[tactic];
  const { tap, dash } = config.controls;
  const [me, foe] = [world.fighters[who], world.fighters[1 - who]];
  const { size } = me.fighter;
  const { y: top, minX, maxX } = world.arena.platform;
  const travel = travelOf(me.fighter, config);
  let nextAt = world.time() + RHYTHM_S * random();
  let stunnedAt = Infinity; // od kiedy przeciwnik jest ogłuszony

  const x = () => me.body.centerX();
  /** Zamiar, który niesie w stronę direction; up — ile w górę na jednostkę w bok, pull — odległość palca. */
  function push(type, direction, up, pull, share) {
    const side = (pull * size) / Math.hypot(1, up);
    const intent = { type, x: x() - direction * side, y: me.body.centerY() + up * side };
    return world.act(who, type === 'tap' ? { ...intent, power: share } : intent);
  }

  /** Atak w stronę przeciwnika, a gdy nie ma tam miejsca na wylądowanie — odskok w głąb platformy. */
  function strike(type, share) {
    const toward = foe.body.centerX() >= x() ? 1 : -1;
    const space = (toward > 0 ? maxX - x() : x() - minX) / size;
    const [near, far] = travel[type];
    const reach = near + (far - near) * share;
    const isBlocked = Math.abs(foe.body.centerX() - x()) < reach * size; // zatrzyma się na przeciwniku
    const direction = space >= reach || (isBlocked && space > near) ? toward : -toward;
    const up = rise[0] + (rise[1] - rise[0]) * random();
    return push(type, direction, up, type === 'dash' ? dash.minPull + (dash.maxPull - dash.minPull) * share : 0.5 * tap.reach, share);
  }

  return {
    step() {
      const time = world.time();
      if (!foe.body.isStunned()) stunnedAt = Infinity;
      else if (stunnedAt === Infinity) stunnedAt = time;
      if (time < nextAt || me.body.isStunned() || me.isOut()) return;
      nextAt = time + RHYTHM_S;
      if (x() < minX || x() > maxX) {
        const inward = x() > maxX ? -1 : 1;
        world.act(who, { type: 'guard', down: false });
        const up = returnRise((me.body.centerY() - top) / size, me.fighter, config);
        if (!push('dash', inward, up, dash.maxPull)) push('tap', inward, 1, 0.5 * tap.reach, 0);
        nextAt = time + REACTION_S;
        return;
      }
      const { controls, body } = me;
      if (guards) {
        const isPunishing = time >= stunnedAt + REACTION_S;
        if (controls.guard() !== 'none' && (isPunishing || !holds)) world.act(who, { type: 'guard', down: false });
        if (isPunishing) strike(controls.dashWait() === 0 ? 'dash' : 'tap', 1);
        else if (controls.guardReady()) world.act(who, { type: 'guard', down: true });
        return;
      }
      if (dashes) {
        if (controls.dashWait() === 0 && controls.energy() >= dash.minCost && body.grounded()) strike('dash', 1);
        return;
      }
      const cost = tap.minCost + (tap.maxCost - tap.minCost) * power;
      // W powietrzu energia prawie nie wraca, więc lecący stuka tym, co mu zostało.
      const isReady = body.grounded() ? controls.energy() >= cost : flies && controls.energy() > 0.1;
      if (!isReady) return;
      if (strike('tap', body.grounded() ? power : 0)) nextAt = time + Math.max(RHYTHM_S, power * tap.chargeS);
    },
  };
}
