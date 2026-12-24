// Rysunki do turnieju balansu (E18-02): typy postaci, które gracz może narysować, a których nie ma wśród przykładów gry
// (src/fight/fighter-drawings.js) — tamte służą też piaskownicy i botom, więc skrajne postacie zmieniałyby grę.
// Każdy rysunek to jedna cecha doprowadzona do skraju i mieści się w limicie tuszu (D-27; pilnuje tego ink.test.js).
// Plik nie jest testem (nazwa bez `.test`).

import { drawingOf, line, oval } from '../../src/fight/fighter-drawings.js';

const eyes = (x, y, apart) => [['eye', [x - apart, y]], ['eye', [x + apart, y]]];

/** Zamazany owal: jedna kreska tam i z powrotem co gap jednostek. */
function scribble(x, y, radiusX, radiusY, gap) {
  const corners = [];
  let side = 1;
  for (let row = y - radiusY + gap; row < y + radiusY - gap / 2; row += gap) {
    const half = 0.9 * radiusX * Math.sqrt(Math.max(0, 1 - ((row - y) / radiusY) ** 2));
    corners.push(x - side * half, row, x + side * half, row);
    side = -side;
  }
  return line(...corners);
}

// Wielki, zamazany brzuch i krótkie kończyny: prawie cały tusz to waga.
const heavy = drawingOf(
  ['head', oval(500, 300, 70)],
  ['spine', line(500, 370, 500, 800)],
  ['body', oval(500, 600, 250, 230)],
  ['body', scribble(500, 600, 250, 230, 64)],
  ['arm', line(270, 520, 170, 620)],
  ['arm', line(730, 520, 830, 620)],
  ['leg', line(410, 815, 390, 960)],
  ['leg', line(590, 815, 610, 960)],
  ...eyes(500, 295, 22),
);

// Postać na jednej trzeciej kartki, gęsto zamazana: na swoją wielkość ma tuszu kilka razy więcej niż patyczak.
const small = drawingOf(
  ['head', oval(500, 600, 28.9)],
  ['head', scribble(500, 600, 28.9, 28.9, 8)],
  ['spine', line(500, 628.9, 500, 770)],
  ['body', oval(500, 698.6, 30.6, 68)],
  ['body', scribble(500, 698.6, 30.6, 68, 3)],
  ['arm', line(472.8, 668, 415, 715.6)],
  ['arm', line(527.2, 668, 585, 715.6)],
  ['leg', line(489.8, 763.2, 462.6, 892.4)],
  ['leg', line(510.2, 763.2, 537.4, 892.4)],
);

const manyHeads = drawingOf(
  ['spine', line(500, 520, 500, 860)],
  ...[-2, -1, 0, 1, 2].flatMap((k) => [
    ['head', line(500, 520, 500 + 130 * k, 340 + 40 * Math.abs(k))],
    ['head', oval(500 + 145 * k, 280 + 40 * Math.abs(k), 55)],
  ]),
  ['arm', line(500, 600, 300, 720)],
  ['arm', line(500, 600, 700, 720)],
  ['leg', line(500, 860, 410, 1180)],
  ['leg', line(500, 860, 590, 1180)],
);

// Osiem rąk i sześć nóg.
const manyLimbs = drawingOf(
  ['head', oval(500, 260, 80)],
  ['spine', line(500, 340, 500, 760)],
  ...Array.from({ length: 8 }, (_, k) => ['arm', line(500, 420 + 30 * k, k % 2 === 0 ? 190 : 810, 330 + 60 * k)]),
  ...Array.from({ length: 6 }, (_, k) => ['leg', line(500, 760, 250 + 100 * k, 1080)]),
);

const bigHead = drawingOf(
  ['head', oval(500, 400, 230)],
  ['spine', line(500, 630, 500, 850)],
  ['arm', line(500, 690, 380, 800)],
  ['arm', line(500, 690, 620, 800)],
  ['leg', line(500, 850, 430, 1050)],
  ['leg', line(500, 850, 570, 1050)],
  ...eyes(500, 400, 70),
);

const longLegs = drawingOf(
  ['head', oval(500, 250, 60)],
  ['spine', line(500, 310, 500, 520)],
  ['arm', line(500, 360, 390, 470)],
  ['arm', line(500, 360, 610, 470)],
  ['leg', line(500, 520, 380, 860, 360, 1200)],
  ['leg', line(500, 520, 620, 860, 640, 1200)],
);

// Jedna bardzo długa ręka wyciągnięta w stronę przeciwnika, a drugiej nie ma.
const oneArm = drawingOf(
  ['head', oval(400, 400, 60)],
  ['spine', line(400, 460, 400, 760)],
  ['arm', line(400, 520, 700, 420, 960, 420)],
  ['leg', line(400, 760, 340, 1000)],
  ['leg', line(400, 760, 460, 1000)],
);

export const BALANCE_DRAWINGS = Object.freeze({ heavy, small, manyHeads, manyLimbs, bigHead, longLegs, oneArm });
