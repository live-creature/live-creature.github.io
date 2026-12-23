// Zawodnik ze skryptu (E14-04): gra tymi samymi zamiarami co człowiek (K-6), więc testy etapu walki mogą rozegrać całe
// rundy. To nie jest bot gry (src/fight/bot.js, z poziomami trudności), tylko prosty, powtarzalny sparingpartner: podchodzi,
// bije, czasem się broni i pilnuje krawędzi. Pomiary, z których wzięły się liczby ciosów (E14), są zrobione nim, więc
// zostaje niezmienną miarą, gdy bot się zmienia.
// Losowość dostaje z zewnątrz, więc ta sama daje tę samą walkę. Plik nie jest testem (nazwa bez `.test`).

/**
 * @param {ReturnType<typeof import('../../src/fight/fight-world.js').createFightWorld>} world świat z dwoma zawodnikami
 * @param {number} who numer zawodnika, którym gra
 * @param {{ random?: () => number, pace?: number, guardShare?: number }} [options] pace — średni odstęp działań
 *   w sekundach; guardShare — jaka część działań w zwarciu to obrona, 0…1
 * @returns {{ step: () => void }} step — wołane raz na każdy krok świata, przed nim albo po nim, byle zawsze tak samo
 */
export function createScriptPlayer(world, who, { random = Math.random, pace = 0.7, guardShare = 0.2 } = {}) {
  const me = world.fighters[who];
  const foe = world.fighters[1 - who];
  const { size } = me.fighter;
  const { minX, maxX } = world.arena.platform;
  const middle = (minX + maxX) / 2;
  const half = (maxX - minX) / 2;
  let nextAt = world.time() + pace * random();
  let guardUntil = -Infinity;

  /** Stuknięcie, które niesie zawodnika w stronę direction (−1 — lewo, 1 — prawo); rise — jak bardzo też w górę. */
  const hop = (direction, rise, power) =>
    world.act(who, { type: 'tap', x: me.body.centerX() - direction * 0.3 * size, y: me.body.centerY() + rise * 0.3 * size, power });
  const dash = (direction, rise, pull) =>
    world.act(who, { type: 'dash', x: me.body.centerX() - direction * pull * size, y: me.body.centerY() + rise * pull * size });

  return {
    step() {
      const time = world.time();
      if (guardUntil > -Infinity && time >= guardUntil) {
        world.act(who, { type: 'guard', down: false });
        guardUntil = -Infinity;
      }
      if (time < nextAt || guardUntil > -Infinity) return;
      nextAt = time + pace * (0.5 + random());
      const x = me.body.centerX() - middle;
      const toward = foe.body.centerX() >= me.body.centerX() ? 1 : -1;
      const inward = x > 0 ? -1 : 1;
      if (Math.abs(x) > 0.95 * half) {
        dash(inward, 0.5, 1.2); // za krawędzią: szarża do góry i do środka to ostatnia szansa
        return;
      }
      if (Math.abs(x) > 0.55 * half && toward !== inward) {
        hop(inward, 0.5, 0.5); // przy krawędzi nie atakuje się na zewnątrz
        return;
      }
      const distance = Math.abs(foe.body.centerX() - me.body.centerX()) / size;
      if (distance < 1.2 && random() < guardShare) {
        if (world.act(who, { type: 'guard', down: true })) guardUntil = time + 0.05 + 0.4 * random();
        return;
      }
      if (random() < 0.3) dash(toward, 0.1 * random(), 0.4 + 0.8 * random());
      else hop(toward, random(), distance > 1.2 ? 1 : random());
    },
  };
}
