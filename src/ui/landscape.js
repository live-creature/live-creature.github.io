// Pełny ekran z blokadą poziomu na telefonie (E18-04, D-36, D-38). W poziomie pasek adresu i paski systemu zabierają prawie
// ćwierć wysokości ekranu, a blokada obraca obraz także wtedy, gdy telefon ma wyłączone samo obracanie.
// Pełny ekran przeglądarka daje tylko w odpowiedzi na gest, a kończy go, kiedy chce („Wstecz”, wejście w inną aplikację),
// więc enter wolno wołać przy każdej okazji. Gdzie go nie ma (Safari na iPhonie), wszystko działa w zwykłym widoku.

import { logger } from '../utils/logger.js';

/**
 * @param {{
 *   page?: Pick<Document, 'fullscreenEnabled' | 'fullscreenElement' | 'documentElement' | 'exitFullscreen' |
 *     'addEventListener' | 'removeEventListener'>,
 *   orientation?: { lock?: (side: string) => Promise<void>, unlock?: () => void },
 *   activation?: { isActive: boolean },
 * }} [environment] przeglądarka; w testach atrapy
 * @returns {{ canTurn: boolean, enter: () => Promise<void>, release: () => boolean }}
 *   canTurn — przeglądarka umie sama obrócić ekran; enter — pełny ekran w poziomie, jeśli przeglądarka go teraz da, a bez
 *   świeżego gestu nic; release — koniec: orientacja wraca, a pełny ekran znika, chyba że gracz włączył go wcześniej sam;
 *   true, gdy pełny ekran właśnie się stąd kończy
 */
export function createLandscape({
  page = document,
  orientation = globalThis.screen?.orientation,
  activation = globalThis.navigator?.userActivation,
} = {}) {
  let isWanted = false;
  let isAsking = false;
  let isOwn = false; // pełny ekran jest stąd, a nie z przycisku gracza
  let isLocked = false;

  // Skończony pełny ekran przestaje być stąd: następny gracz może włączyć sam, więc ma zostać.
  const onChange = () => {
    if (!page.fullscreenElement) isOwn = false;
  };

  function restore() {
    if (isLocked) orientation.unlock();
    isLocked = false;
    const isLeaving = isOwn && Boolean(page.fullscreenElement);
    // Odmowa przeglądarki zostawia pełny ekran — wyjdzie z niego gracz, więc wystarczy ślad w dzienniku.
    if (isLeaving) page.exitFullscreen().catch((error) => logger.info('fullscreen', error));
    isOwn = false;
    return isLeaving;
  }

  return {
    canTurn: page.fullscreenEnabled === true && typeof orientation?.lock === 'function',
    async enter() {
      if (!isWanted) page.addEventListener('fullscreenchange', onChange);
      isWanted = true;
      if (isAsking || !page.fullscreenEnabled) return;
      isAsking = true;
      try {
        if (!page.fullscreenElement) {
          if (activation?.isActive === false) return; // odmowa trafiłaby tylko do konsoli
          await page.documentElement.requestFullscreen({ navigationUI: 'hide' });
          isOwn = true;
        }
        if (isWanted && orientation?.lock) {
          await orientation.lock('landscape');
          isLocked = true;
        }
      } catch (error) {
        logger.info('fullscreen', error); // np. tablet bez blokady obrotu: prośba o obrót i tak stoi na ekranie
      } finally {
        isAsking = false;
        if (!isWanted) restore(); // koniec przyszedł, zanim przeglądarka zdążyła włączyć pełny ekran
      }
    },
    release() {
      if (!isWanted) return false;
      isWanted = false;
      page.removeEventListener('fullscreenchange', onChange);
      return restore();
    },
  };
}
