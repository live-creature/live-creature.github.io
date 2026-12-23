// Podpięcie sesji trybu do sieci: sesja stworka (creature-session.js) i pojedynku (fight-session.js) żyją tyle co ekran,
// a połączenie pod nimi może się zmienić — nowy pokój, nowe połączenie gościa. Z sieci znają tylko poniższe API sesji
// hosta i połączenia gościa (network.js), więc testy podstawiają za nie atrapę.

import { logger } from '../utils/logger.js';

/**
 * Sieć widziana przez sesję trybu: sesja hosta albo połączenie gościa z network.js.
 * @typedef {Pick<ReturnType<typeof import('./network.js').createHostSession>, 'state' | 'subscribe' | 'send' | 'sendLatest'>} NetworkSession
 */

/**
 * Wysyłka, która nie rzuca: wiadomość, której koder K-2 nie przyjmie, to błąd programu — ślad w dzienniku (§4.1),
 * a strona działa dalej.
 * @param {() => boolean | undefined} send
 * @returns {boolean} czy wiadomość poszła — false także bez połączenia i przy zatkanym łączu (sendLatest)
 */
export function trySend(send) {
  try {
    return send() === true;
  } catch (error) {
    logger.error('network', error);
    return false;
  }
}

/**
 * Podpięta sieć: subskrypcja jej zdarzeń. Nowa sieć zastępuje poprzednią, a odpięcie starej po podpięciu nowej
 * niczego już nie rusza.
 * @param {(event: import('./network.js').SessionEvent) => void} onEvent
 */
export function createAttachment(onEvent) {
  /** @type {{ network: NetworkSession, unsubscribe: () => void } | null} */
  let attached = null;
  const release = () => {
    attached?.unsubscribe();
    attached = null;
  };
  return {
    /** @returns {NetworkSession | null} */
    get current() {
      return attached?.network ?? null;
    },
    /**
     * @param {NetworkSession} network
     * @returns {() => boolean} odpięcie; true, gdy ta sieć była jeszcze podpięta
     */
    attach(network) {
      release();
      // Własny słuchacz na każde podpięcie: wypisanie się starego nie wypisze nowego z tej samej sieci.
      const entry = { network, unsubscribe: network.subscribe((event) => onEvent(event)) };
      attached = entry;
      return () => {
        if (attached !== entry) return false;
        release();
        return true;
      };
    },
    release,
  };
}
