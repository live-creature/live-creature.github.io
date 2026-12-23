// Rysunek ekranu w pamięci karty (D-05) — wspólne dla gościa Zabawy i obu graczy Pojedynku. Zapis po zmianach robi
// drawing/drawing-storage.js, które nie zna DOM; tu jest to, co zależy od strony: ukrycie karty i odświeżenie zapisują
// rysunek od razu, bo ukrytą kartę Android może wyrzucić z pamięci bez kolejnego zdarzenia.

import { keepDrawing } from '../drawing/drawing-storage.js';

/**
 * Przywraca rysunek zapisany w tej karcie i pilnuje jego zapisu do końca ekranu. Wywołaj przed utworzeniem widoku
 * i połączenia: oba mają zacząć od rysunku, który wrócił.
 * @param {Parameters<typeof keepDrawing>[0]} drawing pusty model, który dopiero powstał
 * @param {Parameters<typeof keepDrawing>[1]} options klucz, pokój i magazyn (jak w keepDrawing)
 * @returns {{ destroy: () => void }} destroy — zapisuje zaległą zmianę; wywołaj, zanim zniknie widok
 */
export function keepInTab(drawing, options) {
  const kept = keepDrawing(drawing, options);
  const saveNow = () => kept.save();
  const onVisibility = () => {
    if (document.visibilityState !== 'visible') saveNow();
  };
  window.addEventListener('pagehide', saveNow);
  document.addEventListener('visibilitychange', onVisibility);
  return {
    destroy() {
      window.removeEventListener('pagehide', saveNow);
      document.removeEventListener('visibilitychange', onVisibility);
      kept.destroy();
    },
  };
}
