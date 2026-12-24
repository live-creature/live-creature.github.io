// Nakładka z punktami (E19-07, D-42): podpisy graczy, znaki wygranych rund i zegar, położone na arenie jako osobna warstwa.
// Każda arena ma własną: miejsca, wielkości, kolory i wygląd znaków są w jej danych (ze wzoru w pliku areny, opis pól:
// tools/import-arena.mjs). Tutaj jest tylko to, co wie mecz: kto gra, do ilu wygranych i ile już ich jest.
// Style: styles/arena.css; jednostką jest piksel rysunku (--unit), więc nakładka rośnie razem z areną.

// Szerokość litery grubego pisma względem jego wielkości: z niej wynika, ile miejsca zajmie najdłuższy podpis.
const LETTER_WIDTH = 0.62;

/**
 * @param {{ width: number, height: number, score: import('../../tools/import-arena.mjs').ArenaScore }} arena
 *   wymiary kadru i nakładka z danych areny
 * @param {{ names: ReadonlyArray<string>, rounds: number }} options names — podpisy graczy w kolejności miejsc startu;
 *   rounds — ile wygranych rund daje mecz, czyli ile znaków ma gracz
 * @returns {{
 *   element: HTMLElement,
 *   room: number,
 *   showMatch: (state: { wins: ReadonlyArray<number>, overtime: boolean }) => void,
 *   showClock: (seconds: number) => void,
 * }} element — warstwa na cały ekran walki; room — ile miejsca pośrodku ekranu zajmują podpisy, w pikselach rysunku:
 *   tyle zostawiają im paski życia
 */
export function createScoreOverlay({ width, height, score }, { names, rounds }) {
  const { players, clock: clockPlace, size, step, won, empty } = score;
  const place = (x, y) => `--x: ${x - width / 2}; --y: ${y - height / 2}`;
  const path = ({ d, fill = 'none', stroke = 'none', width: line = 0 }) =>
    `<path d="${d}" fill="${fill}" stroke="${stroke}" stroke-width="${line}" />`;
  const picture = ({ box, shapes }, name) =>
    `<svg class="score__${name}" viewBox="${box.join(' ')}">${shapes.map(path).join('')}</svg>`;
  const row = `<span class="score__mark">${picture(empty, 'empty')}${picture(won, 'won')}</span>`.repeat(rounds);

  const element = document.createElement('div');
  element.className = 'score';
  element.style.setProperty('--size', size);
  element.style.setProperty('--step', step);
  // Kształty i kolory sprawdziło już narzędzie, które je zapisało, więc wolno je wpisać w szablon. Znaki są dla oczu;
  // czytnik ekranu dostaje wynik słowami, z ukrytego „1 : 0”.
  element.innerHTML = `${players
    .map(({ color, x, nameY, marksY }) => `
    <span class="score__name" style="${place(x, nameY)}; color: ${color}"></span>
    <span class="score__marks" style="${place(x, marksY)}; color: ${color}" aria-hidden="true">${row}</span>`)
    .join('')}
    <span class="score__clock" style="${place(clockPlace.x, clockPlace.y)}" aria-hidden="true"></span>
    <span class="visually-hidden score__wins">0 : 0</span>`;
  element.querySelectorAll('.score__name').forEach((name, i) => (name.textContent = names[i]));
  const marks = [...element.querySelectorAll('.score__marks')].map(({ children }) => [...children]);
  const clock = element.querySelector('.score__clock');
  const words = element.querySelector('.score__wins');

  const widest = Math.max(rounds * step, LETTER_WIDTH * size * Math.max(...names.map((name) => name.length)));
  return {
    element,
    room: 2 * Math.max(...players.map(({ x }) => Math.abs(x - width / 2))) + widest,
    showMatch({ wins, overtime }) {
      words.textContent = wins.join(' : ');
      marks.forEach((mine, player) => mine.forEach((mark, i) => mark.classList.toggle('score__mark--won', i < wins[player])));
      clock.classList.toggle('score__clock--overtime', overtime);
    },
    showClock(seconds) {
      clock.textContent = String(seconds);
    },
  };
}
