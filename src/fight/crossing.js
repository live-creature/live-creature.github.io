// Przejście przez odcinek (E14-02): czy punkt, który w podkroku przebył prostą drogę, przeciął w tym czasie odcinek,
// który też się przesuwał i obracał. Samo ułożenie po ruchu tego nie mówi: przy największej prędkości ręka narysowana
// kreską przeskakuje przez drugą w jednym podkroku. Czysta geometria bez stanu, bez DOM i bez alokacji; używa jej
// contacts.js. Tablice mają postać [x0, y0, …], a miejsca w nich to numery liczb, nie węzłów.

// Zapas na zaokrąglenia przy końcu odcinka: przejście dokładnie przez węzeł łańcucha należy do obu jego odcinków.
const END_SLACK = 1e-9;

/** Po której stronie prostej odcinka od miejsca at leży punkt: znak; wartość to odległość razy długość odcinka. */
export function sideOfLine(x, y, line, at) {
  return (line[at + 2] - line[at]) * (y - line[at + 1]) - (line[at + 3] - line[at + 1]) * (x - line[at]);
}

/** Czy dwa odcinki się przecinają: od miejsca p w pierwszej tablicy i od q w drugiej. Samo dotknięcie to nie przecięcie. */
export function crosses(first, p, second, q) {
  return (
    sideOfLine(first[p], first[p + 1], second, q) * sideOfLine(first[p + 2], first[p + 3], second, q) < 0 &&
    sideOfLine(second[q], second[q + 1], first, p) * sideOfLine(second[q + 2], second[q + 3], first, p) < 0
  );
}

/**
 * Czy punkt przeszedł przez odcinek na jego drugą stronę. Ruch jest prosty i równy, więc chwile, w których punkt leży
 * na prostej odcinka, to pierwiastki równania kwadratowego.
 * @param {ArrayLike<number>} pointFrom położenia na początku podkroku
 * @param {ArrayLike<number>} pointNow położenia na końcu
 * @param {number} p miejsce punktu w obu tablicach
 * @param {ArrayLike<number>} lineFrom jak wyżej, dla końców odcinka: od miejsca q cztery liczby
 * @param {ArrayLike<number>} lineNow
 * @param {number} q
 * @param {boolean} flipped czy punkt leży teraz po innej stronie prostej niż na początku — wtedy taka chwila jest
 *   jedna. Po tej samej stronie bywają dwie: przejście przez odcinek i powrót dookoła jego końca też jest przejściem
 */
export function passedThrough(pointFrom, pointNow, p, lineFrom, lineNow, q, flipped) {
  // Odcinek i punkt względem jego początku, a z przedrostkiem move — ich zmiana w podkroku.
  const lineX = lineFrom[q + 2] - lineFrom[q];
  const lineY = lineFrom[q + 3] - lineFrom[q + 1];
  const spotX = pointFrom[p] - lineFrom[q];
  const spotY = pointFrom[p + 1] - lineFrom[q + 1];
  const moveLineX = lineNow[q + 2] - lineNow[q] - lineX;
  const moveLineY = lineNow[q + 3] - lineNow[q + 1] - lineY;
  const moveSpotX = pointNow[p] - lineNow[q] - spotX;
  const moveSpotY = pointNow[p + 1] - lineNow[q + 1] - spotY;
  const quadratic = moveLineX * moveSpotY - moveLineY * moveSpotX;
  const linear = lineX * moveSpotY + moveLineX * spotY - lineY * moveSpotX - moveLineY * spotX;
  const constant = lineX * spotY - lineY * spotX;
  const under = linear * linear - 4 * quadratic * constant;
  if (!flipped && !(under > 0 && quadratic !== 0)) return false;
  const root = Math.sqrt(Math.max(0, under));
  const half = -(linear + (linear < 0 ? -root : root)) / 2; // bez odejmowania bliskich liczb
  const one = half !== 0 ? constant / half : 0;
  const two = quadratic !== 0 ? half / quadratic : one;
  const oneIn = one >= 0 && one <= 1;
  if (flipped) {
    const when = oneIn ? one : Math.min(1, Math.max(0, two));
    return isInside(lineX + moveLineX * when, lineY + moveLineY * when, spotX + moveSpotX * when, spotY + moveSpotY * when);
  }
  if (!oneIn || !(two >= 0 && two <= 1)) return false;
  return (
    isInside(lineX + moveLineX * one, lineY + moveLineY * one, spotX + moveSpotX * one, spotY + moveSpotY * one) !==
    isInside(lineX + moveLineX * two, lineY + moveLineY * two, spotX + moveSpotX * two, spotY + moveSpotY * two)
  );
}

/** Czy punkt (x, y) leżący na prostej odcinka od początku układu do (dx, dy) leży na samym odcinku. */
function isInside(dx, dy, x, y) {
  const square = dx * dx + dy * dy;
  if (square === 0) return true;
  const along = (x * dx + y * dy) / square;
  return along >= -END_SLACK && along <= 1 + END_SLACK;
}
