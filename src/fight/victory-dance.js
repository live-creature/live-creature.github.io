// Taniec zwycięzcy (E18-03): od wyniku rundy do następnej ten, kto wygrał, podskakuje w takt z boku na bok, kołysze się
// i macha wszystkim, co nie jest nogą. Porusza nim zwykła fizyka, więc tańczy każdy rysunek — także bez rąk, na czterech
// nogach i z dwudziestoma pięcioma częściami — a gość widzi to samo z póz hosta.
// Taniec nie rani: ciosy zadaje tylko zawodnik po stuknięciu albo szarży (hits.js), a tu nikt nie steruje.
// Bez DOM i bez alokacji w kroku; parametry w fight-config.js (grupa finale.dance).

import { FIGHT_CONFIG } from './fight-config.js';

/**
 * @param {{ fighter: import('./fighter-parser.js').Fighter, body: Pick<ReturnType<typeof
 *   import('./fighter-body.js').createFighterBody>, 'stepMs' | 'chains' | 'centerX' | 'angle' | 'grounded' | 'isStunned' |
 *   'lean' | 'flex' | 'launch'> }} entry zawodnik świata walki
 * @param {number} centerX środek platformy: taniec znosi zwycięzcę od krawędzi w jego stronę
 * @param {typeof FIGHT_CONFIG} [config]
 * @returns {{ start: () => void, step: () => void, stop: () => void }} step — raz na krok świata, przed ruchem ciała;
 *   nic nie robi, gdy taniec nie trwa
 */
export function createVictoryDance({ fighter, body }, centerX, config = FIGHT_CONFIG) {
  const { beatS, sway, startS, maxTilt, hop, side, leap, leapEvery, home, wave, aside } = config.finale.dance;
  const { size } = fighter;
  const stepS = body.stepMs / 1000;
  const omega = Math.PI / beatS; // strona zmienia się co uderzenie
  // Machanie to powrót do pozy przesunięty o cel wychylenia: siła taka, z jaką ciało trzyma tę część (jak falowanie
  // w Zabawie, sway.js), więc wychylenie nie zależy od jej sztywności ani masy.
  const waving = fighter.chains.flatMap(({ role }, i) =>
    role in wave ? [{ chain: body.chains[i], pull: wave[role] * size * (2 * Math.PI * config.motion.stiffnessHz[role]) ** 2 }] : [],
  );
  let isDancing = false;
  let time = 0;
  let beat = -1; // ostatnie uderzenie, na które był podskok

  /** Każda część macha w górę i na zewnątrz, w poprzek siebie: zwisająca ręka w bok, a wyciągnięta do góry. */
  function swing() {
    const share = (0.5 - 0.5 * Math.cos(2 * omega * time)) * Math.min(1, time / startS);
    for (let k = 0; k < waving.length; k += 1) {
      const { chain, pull } = waving[k];
      const { positions, velocities, count } = chain;
      const alongX = positions[2 * count - 2] - positions[0];
      const alongY = positions[2 * count - 1] - positions[1];
      const length = Math.hypot(alongX, alongY);
      if (!(length > 0)) continue;
      // Na zewnątrz tym mocniej, im wyraźniej część wychodzi w bok: bez skoku kierunku, gdy zwisa pionowo.
      const outX = Math.max(-1, Math.min(1, alongX / (aside * size)));
      const along = (outX * alongX - alongY) / length;
      const pushX = outX - (along * alongX) / length;
      const pushY = -1 - (along * alongY) / length;
      for (let i = 1; i < count; i += 1) {
        const speed = (pull * share * stepS * i) / (count - 1);
        velocities[2 * i] += pushX * speed;
        velocities[2 * i + 1] += pushY * speed;
      }
    }
  }

  return {
    start() {
      isDancing = true;
      time = 0;
      beat = -1;
    },
    step() {
      // Kto wygrał ogłuszony albo w locie, najpierw wstaje i ląduje; takt czeka na niego.
      if (!isDancing || body.isStunned()) return;
      time += stepS;
      const reach = sway * Math.min(1, time / startS);
      body.lean(reach * Math.sin(omega * time), reach * omega * Math.cos(omega * time));
      if (waving.length > 0) body.flex(swing);
      const now = Math.floor(time / beatS);
      if (now === beat || !body.grounded() || Math.abs(body.angle()) > maxTilt) return;
      beat = now;
      // Co leapEvery uderzeń wysoki skok w miejscu, a między nimi podskoki w lewo i w prawo.
      const isLeap = now % leapEvery === leapEvery - 1;
      const away = (centerX - body.centerX()) / size;
      const back = Math.max(-home, Math.min(home, away * home));
      body.launch((back + (isLeap ? 0 : now % 2 === 0 ? side : -side)) * size, -(isLeap ? leap : hop) * size);
    },
    stop() {
      if (!isDancing) return;
      isDancing = false;
      body.lean(0);
    },
  };
}
