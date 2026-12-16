// Widoki aplikacji, zanim powstanie ekran trybu (E10-05): wczytywanie modułu trybu (import() w app.js) i błąd
// wczytania. Pojedynek wczytuje się dopiero przy wejściu w tryb, więc między kliknięciem kafla, odświeżeniem strony
// albo linkiem gościa a ekranem trybu stoi ten widok.

import { t } from '../i18n/i18n.js';
import { createNotice } from './status-ui.js';

/**
 * Napis „wczytuję” jak w index.html przed startem aplikacji. Pojawia się z opóźnieniem (layout.css): moduł z pamięci
 * przeglądarki wczytuje się w ułamku sekundy, a napis mignąłby tylko między ekranami.
 * @param {HTMLElement} container
 * @returns {{ destroy: () => void }}
 */
export function createLoadingView(container) {
  const view = document.createElement('p');
  view.className = 'app__loading app__loading--late';
  view.setAttribute('role', 'status');
  view.textContent = t('app.loading');
  container.append(view);
  return {
    destroy() {
      view.remove();
    },
  };
}

/**
 * Moduł trybu się nie wczytał (sieć, błąd wdrożenia): komunikat z wyjściem, w miejscu ekranu trybu.
 * @param {HTMLElement} container
 * @param {Parameters<ReturnType<typeof createNotice>['show']>[0]} content treść i przyciski (status-ui.js)
 * @returns {{ destroy: () => void }}
 */
export function createLoadFailedView(container, content) {
  const view = document.createElement('section');
  view.className = 'app__failed';
  const notice = createNotice();
  view.append(notice.element);
  container.append(view);
  notice.show(content);
  return {
    destroy() {
      view.remove();
    },
  };
}
