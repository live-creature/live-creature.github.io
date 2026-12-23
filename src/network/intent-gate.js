// Bramka zamiarów gościa u hosta (E17-01): ile działań naraz przechodzi z sieci do walki. Kanał jest uporządkowany (R-12),
// więc po zatorze wszystko, co gość wystukał przez ten czas, dochodzi w jednej klatce, a pchnięcia z jednej klatki się
// sumują — także te bez energii. Bez bramki zacięcie sieci wyrzucałoby zawodnika za arenę, a gość, który nie trzyma się
// zasad, przerzucałby go dowolnie daleko.
//
// Marsz i puszczenie obrony to stany, a nie działania: obowiązują do następnej zmiany, więc przechodzą zawsze —
// zgubione zostawiłyby zawodnika w marszu albo w obronie. Nic nie kosztują, bo host tylko je zapisuje.

import { APP_CONFIG } from '../config/app-config.js';
import { logger } from '../utils/logger.js';

/**
 * Czy zamiar (K-6) to działanie — stuknięcie, szarża, naciśnięcie obrony — a nie stan. Działania przepadają też, gdy
 * gracz nie widzi areny.
 * @param {{ type: string, down?: boolean }} intent
 */
export const isAction = ({ type, down }) => type !== 'walk' && (type !== 'guard' || down === true);

/**
 * @param {{ perSecond?: number, burst?: number, now?: () => number }} [options]
 *   perSecond — ile działań jednego rodzaju przechodzi w dłuższym czasie; burst — ile naraz; now — zegar w ms. To czas
 *   strony, a nie świata walki, bo ten po ciosie staje
 * @returns {(intent: { type: string, down?: boolean }) => boolean} czy zamiar (K-6, po sprawdzeniu przez protokół)
 *   przekazać walce; odrzucony przepada, bo wykonany później trafiłby w inną chwilę walki
 */
export function createIntentGate({
  perSecond = APP_CONFIG.network.intentsPerSecond,
  burst = APP_CONFIG.network.intentBurst,
  now = () => performance.now(),
} = {}) {
  /** rodzaj działania → ile jeszcze może przejść i kiedy to policzono; osobno, żeby stukanie nie zabierało obrony */
  const stocks = new Map();

  return (intent) => {
    if (!isAction(intent)) return true;
    const time = now();
    const stock = stocks.get(intent.type) ?? { left: burst, at: time };
    stocks.set(intent.type, stock);
    stock.left = Math.min(burst, stock.left + (Math.max(0, time - stock.at) / 1000) * perSecond);
    stock.at = time;
    if (stock.left < 1) {
      // Bez ostrzeżenia: po zatorze zdarza się to też uczciwemu gościowi.
      logger.info('network', 'Za dużo działań gościa naraz — nadmiar pomijam.');
      return false;
    }
    stock.left -= 1;
    return true;
  };
}
