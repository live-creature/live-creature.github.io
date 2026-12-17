// Kamera sceny stworka (E8-05, K-3 wersja 7): wielkość stworka względem rysunku. Wielkość 1 to kartka
// wpisana w scenę i wyśrodkowana, dokładnie jak przed E8-05. Mniej — stworek mniejszy i więcej miejsca
// wokół niego; więcej — stworek większy, a scena pokazuje mniejszą część rysunku. Fizyka, zachowania
// i pozy liczą się dalej w jednostkach rysunku, więc kamera zmienia tylko to, co widać: prostokąt rysunku
// wpisywany w scenę (renderer, przeliczanie punktów) i przez niego widoczną scenę w jednostkach rysunku
// (podłoga i ściany, kadr dla lustra gościa, które pokaże ten sam kadr bez zmian w protokole).
// Podłoże (E12-05, D-32): pas na dole sceny (sceneGround). Podłoga ma to samo miejsce w rysunku i na ekranie przy
// każdej wielkości, więc stworek rośnie i maleje od stóp. Gdyby kamera trzymała środek kartki, suwak wielkości
// przesuwałby podłogę, a stworek spadałby przy każdym jego ruchu.
// Powiększenie ma granicę: stworek ma zostać cały w scenie. Kamera trzyma w niej ramkę tuszu najgrubszego ciała
// (rig.frameFor) z zapasem: w pionie stojącą na podłodze, w poziomie pod miejscem z rysunku. Największa wielkość to ta,
// przy której ramka z zapasem mieści się w scenie — zależy od rysunku i od proporcji sceny — najwyżej górna granica
// z ustawień i nigdy mniej niż 1. W poziomie kamera odsuwa się od środka kartki tylko tyle, ile trzeba, i płynnie od
// 100%: suwak przesuwany od 100% nie szarpie obrazu, a przy 100% kamera stoi dokładnie na środku kartki.
// Bez DOM i bez stanu — same obliczenia (tests/unit/camera.test.js).

import { sheetScale } from '../drawing/canvas.js';

/**
 * Co kamera trzyma w scenie: ramkę tuszu najgrubszego ciała w miejscu z rysunku — każdy tryb może pogrubić ciało
 * do granicy squash & stretch — z zapasem od brzegu sceny (stride.edgeMarginAxes) i miejscem na ruch
 * (camera.roomAxes). Jedno źródło dla silnika i testów etapu (tools/creature-stage-tests.mjs), żeby testy
 * nie liczyły granicy wielkości po swojemu.
 * @param {{ frameFor: (girth: number) => { minX: number, minY: number, maxX: number, maxY: number } }} rig
 * @param {number} axisLength długość osi postaci (jednostki rysunku)
 * @param {{ squashStretch: { maxScale: number }, stride: { edgeMarginAxes: number }, camera: { roomAxes: number } }} config
 * @returns {{ frame: { minX: number, minY: number, maxX: number, maxY: number }, margin: number }}
 */
export function cameraHold(rig, axisLength, config) {
  return {
    frame: rig.frameFor(config.squashStretch.maxScale),
    margin: (config.stride.edgeMarginAxes + config.camera.roomAxes) * axisLength,
  };
}

/**
 * Największa wielkość stworka w scenie `size`: ramka tuszu `frame` z zapasem `margin` z każdej strony
 * mieści się w widocznej scenie. Wynik w przedziale 1…cap — rysunek, który już przy 100% nie mieści się
 * z zapasem, zostaje przy 100% (mniejsza wielkość to wybór, a nie granica).
 * @param {{ width: number, height: number }} sheet kartka (K-1)
 * @param {{ minX: number, minY: number, maxX: number, maxY: number }} frame ramka tuszu (jednostki rysunku)
 * @param {number} margin zapas wokół ramki (jednostki rysunku)
 * @param {{ width: number, height: number }} size scena w pikselach CSS, oba boki dodatnie
 * @param {number} cap górna granica wielkości (camera.maxScale)
 * @returns {number}
 */
export function maxCameraScale(sheet, frame, margin, size, cap) {
  const fit = sheetScale(sheet, size);
  const needX = frame.maxX - frame.minX + 2 * margin;
  const needY = frame.maxY - frame.minY + 2 * margin;
  const fitted = Math.min(size.width / (fit * needX), size.height / (fit * needY));
  // NaN (rozmiary nieskończone) i wartości poniżej 1 zostawiają 100%.
  return fitted >= 1 ? Math.min(cap, fitted) : 1;
}

/** Wysokość tuszu rysunku z grubością kresek. @param {ReadonlyArray<{ points: ReadonlyArray<number>, lineWidth: number }>} strokes */
export function inkHeight(strokes) {
  let low = Infinity;
  let high = -Infinity;
  for (const { points, lineWidth } of strokes) {
    for (let i = 1; i < points.length; i += 2) {
      low = Math.min(low, points[i] - lineWidth / 2);
      high = Math.max(high, points[i] + lineWidth / 2);
    }
  }
  return high - low;
}

/**
 * Podłoże sceny: podłoga w jednostkach rysunku i wysokość pasa pod nią przy wielkości 100%. Zależy tylko od rysunku
 * i proporcji sceny, więc host liczy je z rozmiaru sceny, a lustro gościa — z kadru, który i tak dostaje.
 * @param {{ width: number, height: number }} sheet kartka (K-1)
 * @param {number} ink wysokość tuszu (inkHeight)
 * @param {{ width: number, height: number }} size scena w pikselach albo kadr — liczą się proporcje
 * @param {{ groundShare: number, headroom: number }} camera groundShare — część wysokości sceny; pas zwęża się (do zera)
 *   pod rysunkiem, który zajmuje prawie całą wysokość: inaczej głowa wyszłaby za górny brzeg. headroom — zapas nad
 *   głową jako część wysokości tuszu
 * @returns {{ y: number, strip: number }}
 */
export function sceneGround(sheet, ink, size, { groundShare, headroom }) {
  const height = size.height / sheetScale(sheet, size);
  const strip = Math.max(0, Math.min(groundShare * height, height - (1 + headroom) * ink));
  return { y: (sheet.height + height) / 2 - strip, strip };
}

/**
 * Środek kamery w poziomie: środek kartki `mid`, przesunięty najmniej, jak trzeba, żeby przedział
 * [low, high] (ramka z zapasem) mieścił się w widocznym [środek − half, środek + half]. Przy 100% ten
 * warunek bywa nie do spełnienia wokół środka kartki (ramka z zapasem sięga za scenę, rysunek przy
 * brzegu kartki), a kamera ma tam stać na środku — więc dopuszczalny przedział poszerzamy dokładnie
 * o brakującą część, a poszerzenie maleje liniowo do zera przy największej wielkości (blend 0 → 1).
 * Przedział jest zawsze niepusty: szerokość ramki z zapasem nie przekracza widocznej sceny przy
 * największej wielkości, a scena maleje z wielkością.
 */
function cameraCenter(mid, low, high, half1, half, blend) {
  const widenFrom = Math.max(0, high - half1 - mid) * (1 - blend);
  const widenTo = Math.max(0, mid - (low + half1)) * (1 - blend);
  return Math.min(Math.max(mid, high - half - widenFrom), low + half + widenTo);
}

/**
 * Ustawia kamerę dla wielkości `scale`: pisze w `view` prostokąt rysunku wpisywany w scenę jak kartka
 * (renderer i przeliczanie punktów — frameToScene i sceneToFrame z mirror.js). Przy 100% `view` to
 * kartka co do bitu, a przy innej wielkości podłoga zostaje w tym samym miejscu ekranu.
 * @param {{ x: number, y: number, width: number, height: number }} view nadpisywany w miejscu
 * @param {{
 *   sheet: { width: number, height: number },
 *   frame: { minX: number, minY: number, maxX: number, maxY: number },
 *   margin: number,
 *   ground: { y: number, strip: number },
 *   size: { width: number, height: number },
 *   scale: number,
 *   maxScale: number,
 * }} camera kartka, ramka tuszu i zapas jak w maxCameraScale, podłoże z sceneGround, scena w pikselach CSS (oba boki
 *   dodatnie), wielkość (już przycięta do zakresu) i największa wielkość dla tej sceny
 */
export function placeCamera(view, { sheet, frame, margin, ground, size, scale, maxScale }) {
  let centerX = sheet.width / 2;
  let centerY = sheet.height / 2;
  // Przy 100% kamera stoi na środku kartki: tak wychodzi też z obliczeń, ale wprost — bez odejmowań,
  // które w liczbach zmiennoprzecinkowych mogłyby przesunąć ją o ułamek jednostki.
  if (scale !== 1) {
    const fit = sheetScale(sheet, size);
    // Dół sceny leży pod podłogą o pas, który na ekranie ma zawsze tę samą wysokość.
    centerY = ground.y + (ground.strip - size.height / (2 * fit)) / scale;
    if (scale > 1) {
      // Połowa szerokości widocznej sceny w jednostkach rysunku przy 100%.
      const halfX1 = size.width / (2 * fit);
      const blend = maxScale > 1 ? Math.min(1, (scale - 1) / (maxScale - 1)) : 1;
      centerX = cameraCenter(centerX, frame.minX - margin, frame.maxX + margin, halfX1, halfX1 / scale, blend);
    }
  }
  view.width = sheet.width / scale;
  view.height = sheet.height / scale;
  view.x = centerX - view.width / 2;
  view.y = centerY - view.height / 2;
}

/**
 * Widoczna scena w jednostkach rysunku: prostokąt sceny `size` przeliczony przez kamerę `view` — tym
 * samym przejściem co renderer (pas obok wpisanego prostokąta też jest sceną): rogi sceny przez
 * sceneToSheet z canvas.js, rozpisane tu, żeby przejście wielkości w pętli animacji pisało w gotowy
 * obiekt `out` zamiast tworzyć nowe w każdej klatce (§4.4).
 * @param {{ x: number, y: number, width: number, height: number }} view
 * @param {{ width: number, height: number }} size scena w pikselach CSS
 * @param {{ minX: number, minY: number, maxX: number, maxY: number }} [out] nadpisywany w miejscu
 * @returns {{ minX: number, minY: number, maxX: number, maxY: number }} `out`
 */
export function visibleScene(view, size, out = { minX: 0, minY: 0, maxX: 0, maxY: 0 }) {
  const scale = sheetScale(view, size);
  const left = (size.width - view.width * scale) / 2;
  const top = (size.height - view.height * scale) / 2;
  out.minX = (0 - left) / scale + view.x;
  out.minY = (0 - top) / scale + view.y;
  out.maxX = (size.width - left) / scale + view.x;
  out.maxY = (size.height - top) / scale + view.y;
  return out;
}
