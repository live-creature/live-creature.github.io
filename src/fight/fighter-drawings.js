// Rysunki zawodników (E11-02) — migawki K-1 z rolami. Częścią z nich gra bot (modes/bot-fight.js, E16-07), więc zmiana
// rysunku zmienia przeciwnika w grze; wszystkie służą testom i piaskownicy zawodnika (E11-04). Kreski mają gęstość i drobne drżenie ręki, jak narysowane palcem; drżenie jest
// stałe, więc testy są powtarzalne. Plik nie jest testem (nazwa bez `.test`).

const SPACING = 9;
const WOBBLE = 1.6;
const round = (value) => Math.round(value * 10) / 10;

/** Łamana przez podane punkty z punktami co SPACING i drżeniem ręki. */
export function line(...corners) {
  const points = [];
  for (let i = 0; i < corners.length; i += 2) {
    const [x, y] = [corners[i], corners[i + 1]];
    if (i === 0) {
      points.push(x, y);
      continue;
    }
    const [fromX, fromY] = [corners[i - 2], corners[i - 1]];
    const count = Math.max(1, Math.round(Math.hypot(x - fromX, y - fromY) / SPACING));
    for (let k = 1; k <= count; k += 1) {
      const wave = k === count ? 0 : WOBBLE * Math.sin(k * 1.7 + i);
      const [across, along] = [(y - fromY) / (count * SPACING), (x - fromX) / (count * SPACING)];
      points.push(round(fromX + ((x - fromX) * k) / count - across * wave), round(fromY + ((y - fromY) * k) / count + along * wave));
    }
  }
  return points;
}

/** Owal od kąta `from` (radiany, 0 — prawo, π/2 — dół); nie domyka się co do punktu, jak rysowany ręką. */
export function oval(x, y, radiusX, radiusY = radiusX, { from = -Math.PI / 2, turn = 2 * Math.PI } = {}) {
  const count = Math.max(8, Math.round((Math.abs(turn) * (radiusX + radiusY)) / 2 / SPACING));
  const points = [];
  for (let k = 0; k <= count; k += 1) {
    const angle = from + (turn * k) / count;
    const wave = WOBBLE * Math.sin(k * 1.3);
    points.push(round(x + (radiusX + wave) * Math.cos(angle)), round(y + (radiusY + wave) * Math.sin(angle)));
  }
  return points;
}

/** Migawka K-1 z par [rola, punkty]. */
export function drawingOf(...strokes) {
  return {
    version: 1,
    width: 1000,
    height: 1400,
    strokes: strokes.map(([role, points, lineWidth = 9.5], index) => ({ id: index + 1, points, lineWidth, role })),
  };
}

const eyes = (x, y, apart = 30) => [['eye', [x - apart, y]], ['eye', [x + apart, y]]];

// Patyczak: każda kończyna osobną kreską, nogi stykają się w biodrze.
const stickman = drawingOf(
  ['head', oval(500, 260, 85)],
  ['spine', line(500, 345, 500, 760)],
  ['arm', line(500, 430, 330, 600)],
  ['arm', line(500, 430, 670, 600)],
  ['leg', line(500, 760, 400, 1120)],
  ['leg', line(500, 760, 600, 1120)],
  ...eyes(500, 250),
);

// Przysadzisty: wszystko obrysem — owalny tułów, kończyny jako pętle, głowa zachodzi na tułów, oczy ze źrenicami.
const squat = drawingOf(
  ['spine', oval(500, 750, 230, 260)],
  ['head', oval(500, 400, 140, 120)],
  ['arm', line(300, 620, 150, 700, 130, 760, 170, 790, 285, 720)],
  ['arm', line(700, 620, 850, 700, 870, 760, 830, 790, 715, 720)],
  ['leg', line(380, 985, 370, 1130, 460, 1130, 460, 1000)],
  ['leg', line(540, 1000, 540, 1130, 630, 1130, 620, 985)],
  ['eye', oval(445, 390, 30)],
  ['eye', [450, 392]],
  ['eye', oval(555, 390, 30)],
  ['eye', [560, 392]],
);

// Z tułowiem: kręgosłup jedną kreską w środku owalu, a ręce i nogi zaczepione na jego brzegu, daleko od kręgosłupa.
const roundBody = drawingOf(
  ['head', oval(500, 290, 95)],
  ['spine', line(500, 420, 500, 780)],
  ['body', oval(500, 600, 180, 215)],
  ['arm', line(345, 490, 160, 640)],
  ['arm', line(655, 490, 840, 640)],
  ['leg', line(415, 790, 380, 1120)],
  ['leg', line(585, 790, 620, 1120)],
  ...eyes(500, 280),
);

// Długie ręce: obie jedną kreską od dłoni do dłoni przez kręgosłup, obie nogi jedną kreską przez biodro.
const longArms = drawingOf(
  ['head', oval(500, 300, 70)],
  ['spine', line(500, 370, 500, 700)],
  ['arm', line(40, 760, 260, 380, 500, 440, 740, 380, 960, 760)],
  ['leg', line(420, 980, 500, 700, 580, 980)],
  ...eyes(500, 290, 25),
);

const noArms = drawingOf(
  ['head', oval(500, 260, 85)],
  ['spine', line(500, 345, 500, 760)],
  ['leg', line(500, 760, 400, 1120)],
  ['leg', line(500, 760, 600, 1120)],
);

// Prawa ręka narysowana daleko od ciała (kreska 3).
const detachedArm = drawingOf(
  ['head', oval(500, 260, 85)],
  ['spine', line(500, 345, 500, 760)],
  ['arm', line(500, 430, 330, 600)],
  ['arm', line(760, 430, 900, 600)],
  ['leg', line(500, 760, 400, 1120)],
  ['leg', line(500, 760, 600, 1120)],
);

// Smok: trzy głowy na długich szyjach z jednego miejsca (szyja i koło osobno), czułki na środkowej, cztery łapy
// pod poziomym tułowiem i po parze oczu na każdej głowie.
const dragon = drawingOf(
  ['spine', line(380, 700, 800, 740)],
  ['head', line(380, 700, 330, 560, 160, 480)],
  ['head', oval(105, 460, 60)],
  ['head', line(380, 700, 340, 480, 300, 330)],
  ['head', oval(290, 270, 62)],
  ['head', line(380, 700, 420, 500, 480, 380)],
  ['head', oval(510, 330, 58)],
  ['head', line(270, 211, 240, 130)],
  ['head', line(310, 211, 345, 130)],
  ['leg', line(430, 705, 400, 940)],
  ['leg', line(520, 714, 520, 950)],
  ['leg', line(690, 730, 690, 955)],
  ['leg', line(770, 737, 800, 950)],
  ...eyes(105, 455, 20),
  ...eyes(290, 265, 20),
  ...eyes(510, 325, 20),
);

const fourArmsFourLegs = drawingOf(
  ['head', oval(500, 230, 80)],
  ['spine', line(500, 310, 500, 760)],
  ['arm', line(500, 400, 250, 300)],
  ['arm', line(500, 400, 750, 300)],
  ['arm', line(500, 520, 240, 600)],
  ['arm', line(500, 520, 760, 600)],
  ['leg', line(500, 760, 220, 1000)],
  ['leg', line(500, 760, 410, 1080)],
  ['leg', line(500, 760, 590, 1080)],
  ['leg', line(500, 760, 780, 1000)],
  ...eyes(500, 220),
);

/**
 * Długa szyja (E14-02): głowa daleko od tułowia, szyja i koło osobnymi kreskami. Poza listą FIGHTER_DRAWINGS, bo ta
 * jest też listą przykładów piaskownicy; środek głowy to (500, 310), promień 90.
 */
export const LONG_NECK = drawingOf(
  ['spine', line(500, 700, 500, 1000)],
  ['head', line(500, 700, 500, 400)],
  ['head', oval(500, 310, 90)],
  ['arm', line(500, 760, 330, 900)],
  ['arm', line(500, 760, 670, 900)],
  ['leg', line(500, 1000, 400, 1300)],
  ['leg', line(500, 1000, 600, 1300)],
);

/** Rysunki, z których powstaje zawodnik, i rysunek z oderwaną ręką — ten kończy się odmową. */
export const FIGHTER_DRAWINGS = Object.freeze({ stickman, squat, roundBody, longArms, noArms, dragon, fourArmsFourLegs, detachedArm });
