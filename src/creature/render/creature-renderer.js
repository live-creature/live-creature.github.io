// Renderer stworka (E4-04/05): rysuje zdeformowane kreski z szkieletu (rig.strokes) i oczy na scenie.
// Kreski idą przez drawStroke z drawing/canvas.js — K-1 wymaga, żeby host i stworek rysowali je tą
// samą funkcją (te same gładkie krzywe, kropki jako koła, grubość każdej kreski): ożywiony rysunek
// wygląda dokładnie jak na kartce, różni się tylko pozą.
// Oczy (E5-07): mrugnięcie ściska oko wokół jego bieżącego środka wzdłuż kierunku powiek z blinking.js
// (obraca się razem z głową, nie stoi w pionie ekranu) — kreskę narysowanego oka albo oko gotowe.
// Oko gotowe (D-34) to otwór w tuszu, przez który widać tło sceny, z obwódką i źrenicą w kolorze tuszu:
// jest widoczne także na tuszu ciała i przy każdym zestawie kolorów sceny. Wzrok: źrenica oka
// gotowego i cała kreska oka narysowanego przesuwają się o lookX/lookY z blinking.js.
// Kadr (E6-06): lustro u gościa wpisuje w swoją scenę kadr — widoczną scenę hosta w jednostkach rysunku —
// żeby gość widział stworka w tym miejscu pola hosta, w którym ten naprawdę jest. U hosta w scenę wpisany
// jest prostokąt kamery (E8-05, camera.js): przy 100% wielkości to kartka.
// Wszystko, co klatkowe, jest nadpisywane w miejscu (poza w rig.strokes, stan oczu z blinking.js, kadr
// lustra) — klatka niczego nie tworzy (§4.4).

import { applySheetTransform, drawReadyEye, drawStroke } from '../../drawing/canvas.js';

/**
 * Ściska rysowanie wokół środka oka wzdłuż kierunku powiek: macierz I + (otwarcie − 1)·l·lᵀ
 * (l — jednostkowy kierunek powiek) zapisana względem środka oka. Bez funkcji trygonometrycznych
 * i bez obrotu tam i z powrotem — jedno wywołanie na oko.
 * @param {CanvasRenderingContext2D} ctx
 * @param {{ x: number, y: number, openness: number, lidX?: number, lidY?: number }} eye
 *   bez kierunku powiek oko ściska się w pionie rysunku
 */
function squeezeAlongLids(ctx, eye) {
  const lidX = eye.lidX ?? 0;
  const lidY = eye.lidY ?? 1;
  const k = eye.openness - 1;
  const a = 1 + k * lidX * lidX;
  const b = k * lidX * lidY;
  const d = 1 + k * lidY * lidY;
  ctx.transform(a, b, b, d, eye.x - (a * eye.x + b * eye.y), eye.y - (b * eye.x + d * eye.y));
}

/**
 * @param {{
 *   width: number,
 *   height: number,
 *   strokes: Array<{ points: Float64Array | number[], lineWidth: number }>,
 *   style: { color: string },
 *   eyes?: Array<{ strokeIndex: number, x: number, y: number, radius: number, openness: number,
 *     lidX?: number, lidY?: number, lookX?: number, lookY?: number, pupils?: number[] }>,
 *   frame?: { x: number, y: number, width: number, height: number },
 * }} options wymiary kartki z migawki K-1 (skala stworka), zdeformowane kreski z rig-a,
 *   styl atramentu sceny i stan oczu z blinking.js (aktualizowany w miejscu);
 *   frame — prostokąt w jednostkach rysunku wpisywany w scenę zamiast kartki (kadr lustra u gościa,
 *   kamera u hosta — obaj nadpisują go w miejscu, renderer czyta przy każdym rysowaniu); bez niego — kartka
 * @returns {{ draw: (ctx: CanvasRenderingContext2D, size: { width: number, height: number }) => void }}
 *   draw pasuje do wywołania z createCanvas: scena w pikselach CSS, kartka (albo kadr) wpisana
 *   i wyśrodkowana.
 */
export function createCreatureRenderer({ width, height, strokes, style, eyes = [], frame }) {
  // Wpisywany prostokąt: kadr lustra, kamera hosta albo kartka. Kamera przy 100% to kartka z rogiem
  // w zerze, a przesunięcie o zero nie zmienia przekształcenia — obraz co do piksela jak przed E8-05.
  const view = frame ?? { width, height };
  // Rola kresek narysowanych oczu — raz, nie w klatce: obrys oka albo jego źrenica (blinking.js
  // podaje numery kresek źrenic). Obrys ze źrenicą stoi w miejscu, a patrzy sama źrenica;
  // oko bez źrenicy przesuwa się całe.
  const roles = new Map();
  for (const eye of eyes) {
    if (eye.strokeIndex < 0) continue;
    const pupils = eye.pupils ?? [];
    roles.set(eye.strokeIndex, { eye, pupil: false, moves: pupils.length === 0 });
    for (const index of pupils) roles.set(index, { eye, pupil: true, moves: true });
  }
  return {
    draw(ctx, size) {
      ctx.save();
      applySheetTransform(ctx, view, size);
      if (frame) ctx.translate(-frame.x, -frame.y);
      ctx.strokeStyle = style.color;
      ctx.fillStyle = style.color;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      for (let i = 0; i < strokes.length; i += 1) {
        const role = roles.get(i);
        const eye = role?.eye;
        const lookX = role?.moves ? (eye.lookX ?? 0) : 0;
        const lookY = role?.moves ? (eye.lookY ?? 0) : 0;
        const looking = lookX !== 0 || lookY !== 0;
        if (role && (eye.openness < 1 || looking)) {
          ctx.save();
          if (role.pupil) {
            // Źrenica: ścisk wokół środka oka obejmuje też jej przesunięcie — w zamkniętym oku
            // chowa się w szparce, dokądkolwiek patrzyła.
            if (eye.openness < 1) squeezeAlongLids(ctx, eye);
            if (looking) ctx.translate(lookX, lookY);
          } else {
            // Obrys oka (albo oko bez źrenicy, przesuwane w całości): ścisk wokół bieżącego środka.
            if (looking) ctx.translate(lookX, lookY);
            if (eye.openness < 1) squeezeAlongLids(ctx, eye);
          }
          drawStroke(ctx, strokes[i]);
          ctx.restore();
        } else {
          drawStroke(ctx, strokes[i]);
        }
      }
      // Gotowe oczy, nad kreskami.
      for (let i = 0; i < eyes.length; i += 1) {
        const eye = eyes[i];
        if (eye.strokeIndex >= 0) continue;
        const blinking = eye.openness < 1;
        if (blinking) {
          ctx.save();
          squeezeAlongLids(ctx, eye);
        }
        drawReadyEye(ctx, eye);
        if (blinking) ctx.restore();
      }
      ctx.restore();
    },
  };
}
