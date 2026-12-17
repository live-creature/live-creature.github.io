// Podłoże pod stworkiem na ekranie (E12-05): pas od podłogi do dołu sceny. Silnik podaje tylko jego górę w zmiennej
// CSS --ground-top, a wygląd ma styl strony (klasa creature-scene, styles/base.css) — jak atrament w drugą stronę:
// silnik czyta --ink z tego samego kontenera (K-3). Podłoże stoi w miejscu, gdy stworek się rusza, więc nie trzeba go
// przerysowywać w każdej klatce, a na płótnie zostaje sam tusz.

const PROPERTY = '--ground-top';
// Mniejszej zmiany (piksele) nie widać: kadr lustra jest zaokrąglony i podłoga drgałaby przy każdej pozie.
const STEP_PX = 0.5;

/**
 * @param {{ style: { setProperty: (name: string, value: string) => void, removeProperty: (name: string) => void } }} container
 *   element sceny
 * @returns {{ show: (top: number) => void, clear: () => void }} show — góra podłoża w pikselach CSS od góry sceny
 *   (wartość nieskończona — bez zmian); clear — scena bez podłoża
 */
export function createSceneGround({ style }) {
  let shown = NaN;
  return {
    show(top) {
      if (!Number.isFinite(top) || Math.abs(top - shown) < STEP_PX) return;
      shown = top;
      style.setProperty(PROPERTY, `${top.toFixed(1)}px`);
    },
    clear() {
      shown = NaN;
      style.removeProperty(PROPERTY);
    },
  };
}
