// Szarża puszczona trochę za wcześnie (E20-07). Kto celuje w czasie przerwy po poprzedniej szarży, puszcza procę często
// o ułamek sekundy przed jej końcem, a wtedy cały gest przepadał bez śladu. Teraz taki wystrzał czeka: naciąg zostaje, jaki
// był względem zawodnika, łuk go dalej pokazuje, a szarża rusza, gdy tylko przerwa minie.
// Zamiar idzie do walki także od razu. Obraz gościa jest spóźniony, a zamiary hosta czekają (intent-delay.js), więc zanim
// tam dojdzie, przerwa może się już skończyć. Odrzucony nic nie kosztuje, a powtórzony po przyjętym trafia na nową przerwę.
// Działa po stronie gracza i zasad walki nie zmienia: przerwa trwa tyle samo, a kto puści jeszcze wcześniej, ten nadal traci
// wystrzał. Wspólne dla myszy i pada, hosta i gościa. Bez DOM; parametr patienceS w fight-config.js (grupa controls.dash).

import { FIGHT_CONFIG } from './fight-config.js';

/**
 * @param {{
 *   body: { centerX: () => number, centerY: () => number },
 *   controls: { dashWait: () => number },
 * }} self zawodnik gracza na obrazie: ze świata walki albo z lustra
 * @param {{
 *   act: (intent: import('./controls.js').Intent) => boolean,
 *   aim: (point: { x: number, y: number } | null) => void,
 *   isLive: () => boolean,
 * }} game act — odbiorca zamiarów gracza; aim — tor szarży na ekranie: miejsce palca albo null — koniec; isLive — walka
 *   trwa i gracz ją widzi. Poza nią nic nie czeka: w odliczaniu po przerwie w meczu czas świata stoi, więc wystrzał
 *   puszczony wtedy ruszyłby sam dopiero po „Fight!”, nawet kilka sekund później
 * @param {typeof FIGHT_CONFIG} [config]
 * @returns {{
 *   act: (intent: import('./controls.js').Intent) => boolean,
 *   aim: (point: { x: number, y: number } | null) => void,
 *   update: () => void,
 * }} act i aim — to samo, co w game, dla wejścia gracza: nowe działanie albo celowanie zastępuje wystrzał, który czeka;
 *   update — raz na klatkę
 */
export function createEarlyDash({ body, controls }, game, config = FIGHT_CONFIG) {
  const { patienceS, cooldownS } = config.controls.dash;
  const pull = { x: 0, y: 0 };
  const point = { x: 0, y: 0 };
  let isWaiting = false;
  let wait = 0; // ile przerwy zostało w poprzedniej klatce, 1…0

  function drop() {
    if (!isWaiting) return;
    isWaiting = false;
    game.aim(null);
  }

  return {
    act(intent) {
      const { type } = intent;
      if (type === 'tap' || type === 'dash' || (type === 'guard' && intent.down)) drop();
      const isDone = game.act(intent);
      wait = controls.dashWait();
      if (type === 'dash' && !isDone && game.isLive() && wait > 0 && wait * cooldownS <= patienceS) {
        isWaiting = true;
        pull.x = intent.x - body.centerX();
        pull.y = intent.y - body.centerY();
      }
      return isDone;
    },
    aim(next) {
      if (next !== null) drop();
      game.aim(next);
    },
    update() {
      if (!isWaiting) return;
      const before = wait;
      wait = controls.dashWait();
      // Nowa przerwa znaczy, że walka przyjęła zamiar wysłany od razu.
      if (wait > before || !game.isLive()) {
        drop();
        return;
      }
      point.x = body.centerX() + pull.x;
      point.y = body.centerY() + pull.y;
      if (wait > 0) {
        game.aim(point);
        return;
      }
      drop();
      game.act({ type: 'dash', x: point.x, y: point.y });
    },
  };
}
