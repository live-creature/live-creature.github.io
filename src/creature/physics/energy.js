// Energia ruchu (E12-05, D-32, D-25): ile siły ciało ma na skoki i odskoki. Każde pchnięcie całego ciała kosztuje, a
// energia wraca z czasem — na podłożu szybko, w powietrzu powoli — więc serią stuknięć od dołu nie da się utrzymać
// w locie. Bez energii pchnięcie jest słabe, a nie martwe: na podłożu ciało zawsze trochę drgnie, a dotknięta część
// ugina się zawsze (body-poke.js: whole). W powietrzu najsłabszego pchnięcia nie ma: gęste stukanie składałoby się na
// lot bez końca. Jeden mechanizm dla stworka Zabawy i zawodnika (E13-02). Czysta logika bez DOM (D-16).

import { CREATURE_CONFIG } from '../creature-config.js';

/**
 * @param {{ pushCost: number, groundRate: number, airRate: number, weakPush: number }} [options] domyślnie grupa energy; pushCost — koszt
 *   zwykłego pchnięcia jako część pełnej energii; groundRate, airRate — ile wraca na sekundę na podłożu i w powietrzu;
 *   weakPush — najsłabsze pchnięcie na podłożu (ułamek zwykłego)
 * @returns {{
 *   level: () => number,
 *   step: (dt: number, grounded: boolean) => void,
 *   preview: (grounded: boolean, cost?: number) => number,
 *   spend: (grounded: boolean, cost?: number) => number,
 *   refill: () => void,
 * }} level — energia 0…1 (na starcie 1); step — upływ czasu w sekundach; spend — płaci za pchnięcie (cost —
 *   wielokrotność zwykłego) i zwraca jego siłę 0…1: pełną, gdy energii starcza, inaczej tyle, na ile jej zostało;
 *   preview — ta sama siła bez płacenia, gdy nie wiadomo jeszcze, czy pchnięcie trafi;
 *   refill — pełna energia, np. na początku rundy
 */
export function createEnergy({ pushCost, groundRate, airRate, weakPush } = CREATURE_CONFIG.energy) {
  let level = 1;
  function preview(grounded, cost = 1) {
    const price = pushCost * cost;
    const share = price > 0 ? Math.min(1, level / price) : 1;
    return grounded ? Math.max(weakPush, share) : share;
  }
  return {
    level: () => level,
    step(dt, grounded) {
      level = Math.min(1, level + dt * (grounded ? groundRate : airRate));
    },
    preview,
    spend(grounded, cost = 1) {
      const share = preview(grounded, cost);
      if (cost > 0) level = Math.max(0, level - pushCost * cost);
      return share;
    },
    refill() {
      level = 1;
    },
  };
}
