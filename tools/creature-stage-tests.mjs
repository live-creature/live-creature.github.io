// Testy ruchu stworka na realistycznych rysunkach — lista „Testy etapu” z etapu 5 planu jako jawne
// sprawdzenia: oczy i głowa, ruchy łagodne i gwałtowne, długie kończyny, rysunki rzadkie i gęste,
// dużo niezależnych kresek, brak eksplozji energii, brak drgań w spoczynku, kształt zachowany przy
// skręcaniu; od E6-00 także szturchnięcie: trafienie w sylwetkę, kołysanie i powrót, seria stuknięć,
// odruch mrugania, a od E12-06 (D-32, grawitacja i podłoga) wstawanie z każdej pozycji, rzut z boku, skok od dołu
// z limitem energii, seria rzutów w ścianę i oczy w locie; od E6-01 zachowania (K-4) — prawdziwy rejestr trybów razem z trybami
// testowymi w prawdziwej scenie hosta (podłoga, ściany i sufit z kamery silnika): przełączenie trybu w ruchu i szybkie
// wielokrotne przełączanie, bez błędów trybów w dzienniku; odkrywca — minuta zwiedzania ze skokami (wyprawy, pokrycie
// sceny, ściany, kształt, marsz bez odruchu mrugania) i rzut w marszu; podążanie — minuta kursora po scenie
// (z zawracaniem i zatrzymaniem na kursorze, wzrok na punkcie), punkt za sceną i rzut w marszu; tryb najgrubszy
// z dozwolonych: seria kopnięć i rzutów w ścianę; impreza — minuta tańca (bez wędrowania, przysiad, wychylenie i wzrok
// na uderzeniach), rzut w tańcu i wyjście z tańca; lustro u gościa — poza hosta przez JSON i sieć z rozrzutem, zatorami
// i luką do bufora i ciała lustra (wierność tuszu, płynność, opóźnienie) i jego koszt przy limicie K-1; wielkość
// stworka — największe powiększenie na laptopie i telefonie: ściany i tryby w ciasnej scenie, tusz w scenie.
// Pełny potok parser → rig w Node, bez przeglądarki i bez zależności (D-16).
//
// Po co osobne narzędzie obok testów jednostkowych: testy modułów sprawdzają pojedyncze reguły na
// prostych kształtach, a wady jakości ruchu wychodzą dopiero na całych rysunkach (w etapie 5 ten
// zestaw wykrył łamanie się grubych stworków i schodkowanie ruchu, w E6-00 — chybianie stuknięć
// w widoczny tusz zgiętego, szerokiego stworka, a w E12-06 — rozrywanie kresek po stuknięciu i bieg do dawnego
// miejsca; testy modułów tego nie widziały).
// Uruchamiaj po zmianach w fizyce, deformacji, oczach, szturchnięciu, zachowaniach albo ich parametrach
// i na koniec etapu.
//
// Użycie (z folderu projektu):
//   node tools/creature-stage-tests.mjs      wynik PASS albo FAIL (kod wyjścia 1), ok. 4 min
//
// Rysunki są syntetyczne, ale budowane jak z ręki: punkty co kilka jednostek, drżenie dłoni,
// zaokrąglenie do 0,1 (K-1); losowość ma stałe ziarno, więc wyniki są powtarzalne. Progi stoją
// w LIMITS z uzasadnieniem — zmiana progu wymaga tego samego co zmiana kodu: powodu i pomiaru.

import { parseDrawing, skeletonOf } from '../src/creature/creature-parser.js';
import { createRig } from '../src/creature/rig.js';
import { createBehaviorManager } from '../src/creature/animation/behavior-manager.js';
import { BEHAVIORS } from '../src/creature/animation/behaviors/registry.js';
import { createEyes } from '../src/creature/animation/blinking.js';
import { CREATURE_CONFIG } from '../src/creature/creature-config.js';
import { capturePose, isPose } from '../src/creature/pose.js';
import { createPoseBuffer } from '../src/creature/render/pose-buffer.js';
import { createMirrorBody } from '../src/creature/mirror.js';
import { cameraHold, inkHeight, maxCameraScale, placeCamera, sceneGround, visibleScene } from '../src/creature/camera.js';

const LIMITS = Object.freeze({
  // Falowanie spoczynkowe ma być widoczne, ale łagodne: połowa zakresu ruchu węzła w minucie jako ułamek osi (pomiar
  // E12-06: 0,7–3,1%)…
  restAmplitudeMin: 0.004,
  restAmplitudeMax: 0.045,
  // …bez skoków: największe przesunięcie węzła w jednej klatce 60 Hz (ułamek osi; pomiar: do 0,19%, a drobiazg, który
  // faluje najszybciej, 0,57%)…
  restFrameStep: 0.008,
  // …i bez wędrowania po podłodze: zakres środka ciała w minucie (ułamek osi; pomiar: do 3,1%).
  restWander: 0.05,
  // Rysowana poza ma się przesuwać równo z czasem: jej nierówność najwyżej tyle razy większa od
  // wzorca bez schodków (klatka równa dokładnie dwóm krokom fizyki).
  poseUnevenness: 1.2,
  // Bez falowania i oddechu stworek po impulsie nieruchomieje w kształcie rysunku (ułamek osi, osi/s; pomiar: kształt
  // co do 1e-5, prędkość do 2,4e-5 — podłoga niesie ciało impulsami, więc to nie równe zero).
  restShape: 1e-3,
  restSpeed: 2e-4,
  // Spokój: stworek stoi w kształcie rysunku i prosto, jak przy zwykłym falowaniu. Przechył liczy się od rysunku:
  // postać na nierównych nogach stoi trochę krzywo (pomiar: do 11° — poGumce).
  settledShape: 0.04,
  settledTilt: 0.22,
  settledStretch: 0.06,
  // Po serii kopnięć, stuknięciu i rzucie staje prosto najpóźniej po tylu sekundach (pomiar: do 1,6 s)…
  settleSeconds: 4,
  // …a z losowej pozycji nad podłogą — po tylu (pomiar: do 4,3 s, patyczak).
  standUpSeconds: 6,
  // Odcinek kręgosłupa przy kopnięciach: pasmo z ustawień (play.stretch 12%) i zapas na jeden krok uderzenia
  // (pomiar: do 14,5%).
  kickStretch: 0.2,
  // Tusz przy skrajnej serii kopnięć: żaden odcinek kreski nie rozciąga się ponad tyle razy, a ponad
  // trzykrotnie rozciąga się najwyżej taki ułamek próbek. Pilnuje tego limit zgięcia od obwodu (play.maxInkFanning):
  // bez niego było ×328, a po zwykłej serii stuknięć ×16; z nim do ×4,9 (pomiar E12-06).
  inkStretchMax: 6,
  inkStretchNoticeable: 3,
  inkStretchShare: 0.02,
  // Energia nie kumuluje się: tuż przed kolejnym kopnięciem (8 s po poprzednim, razem z lotem i wstawaniem) najwyżej
  // tyle razy przekracza największą energię samego falowania (pomiar: do 0,96).
  energyBeforeKick: 1.5,
  // Zgięty kręgosłup: poza punktu odsuniętego od osi nie skacze na granicy segmentów (ułamek osi).
  bendJump: 1e-5,
  // Limity K-1 (1000 kresek, 20 000 punktów): fizyka i poza mieszczą się w połowie klatki 60 Hz (ms).
  frameBudgetMs: 8,
  // Szturchnięcie (E6-00). Punkt odsunięty od ramki tuszu o taki ułamek jej przekątnej (w obu
  // osiach) nie trafia — sylwetka nie wychodzi daleko poza rysunek.
  pokeFarFraction: 0.25,
  // Kołysanie po stuknięciu „spring” w bok tułowia: największe przesunięcie węzła jako ułamek osi — wyraźnie ponad
  // falowanie, ale bez rozlatywania się (pomiar E12-06: 6–24%)…
  pokeOffsetMin: 0.05,
  pokeOffsetMax: 0.35,
  // …a potem powrót na swoje miejsce (ułamek osi; pomiar: do 1,6%, samo falowanie).
  springLeft: 0.04,
  // Zapas trafienia (ułamek osi) — tyle daje hitSlopPx (16 px) przy typowej skali sceny ~0,6 px na jednostkę i osi
  // ~750 j.
  pokeSlopAxes: 0.03,
  // Odruch mrugania po stuknięciu najpóźniej po tylu sekundach (pomiar: 17–33 ms).
  blinkReflexSeconds: 0.1,
  // Rzut („push”, D-32) w wielkościach postaci: droga w bok (pomiar: 0,34–0,60)…
  throwTravelMin: 0.25,
  throwTravelMax: 0.8,
  // …wysokość skoku po stuknięciu od dołu (pomiar: 0,33–0,40) i czas lotu…
  jumpHeightMin: 0.25,
  jumpHeightMax: 0.55,
  flightSeconds: 1.2,
  // …a stukany od dołu bez przerwy dostaje najwyżej tyle sekund lotu, bo energia się kończy (pomiar: 1,2–2,2 s,
  // najdłużej w pierwszej serii z pełną energią).
  hoverSeconds: 2.5,
  // Seria rzutów prosto w ścianę: tusz wystaje za scenę najwyżej o tyle osi (pomiar E12-06: do 2,1%, przy najgrubszym
  // ciele do 1,9%; przed wspólnym ciałem do 8%).
  wallOvershootAxes: 0.05,
  // W rzucie oczy patrzą w stronę lotu co najmniej na taki ułamek pełnego wychylenia (pomiar: 90–98%).
  glideGazeMin: 0.6,
  // Zachowania (E6-01). Chwila przełączenia między trybami o stałych poziomach: tusz w pierwszej klatce odchodzi od
  // bliźniaka bez przełączenia najwyżej o taki ułamek osi (pomiar E12-06: do 0,11%; przełączenie natychmiastowe: od 3%).
  switchJump: 0.002,
  // Wyjście z trybu pulsującego grubością: poziomy zamierają w migawce, puls staje, więc tusz zostaje za bliźniakiem
  // najwyżej o jego krok klatki (pomiar: do 0,24 kroku) — skok byłby większy.
  switchPulseShare: 1,
  // Przejście poziomów i grubości: najszybsza klatka to najwyżej taki ułamek całej zmiany — smoothstep w blendS daje
  // 1/24, ruch ciała dokłada trochę (pomiar: do 9,3%).
  switchSpread: 0.12,
  // Szybkie przełączanie ze stuknięciami: tusz za sceną. Więcej niż przy rzutach w ścianę, bo stworek pogrubiony
  // trybem testowym i obrócony bywa wyższy niż pokój od podłogi do sufitu (pomiar: 13%, czworonóg; pozostałe do 1,2%).
  switchOvershootAxes: 0.16,
  // Stoi w miejscu: środek ciała wolniejszy niż tyle osi na sekundę — falowanie kołysze nim do 0,06.
  restingSpeed: 0.08,
  // Odkrywca (E6-02, E12-06), minuta zwiedzania: co najmniej tyle postojów po ruchu (pomiar: 18–42, liczą się też
  // lądowania między podskokami)…
  explorerTripsMin: 8,
  // …zwiedzona taka część zakresu między ścianami, ale nie więcej niż tyle osi (pomiar: 44–84% zakresu; drobiazg
  // w wielkiej scenie 5 osi)…
  explorerCoverage: 0.4,
  explorerCoverageAxes: 3,
  // …tusz nie podchodzi do ściany bliżej niż na tyle osi (pomiar: od 0,09 — wąż w scenie niewiele szerszej od niego)…
  explorerMargin: 0.05,
  // …i nie wychodzi za scenę (pomiar: 0).
  explorerOvershootAxes: 0.005,
  // Ruch bez skoków obrazu: najdalszy krok klatki punktu tuszu (ułamek osi; pomiar: do 5,4% — kleks ugina się przy
  // lądowaniu), a tusz rozciąga się najwyżej tyle razy (pomiar: do ×3,15 — kleks; pozostałe do ×1,94).
  explorerFrameStep: 0.07,
  explorerInkMax: 4,
  // Najdłuższy lot w skoku (pomiar: 0,7 s).
  explorerFlightSeconds: 1,
  // Rzut w marszu: stuknięcie, gdy stworek idzie co najmniej tak szybko (osi/s), a leci od palca co najmniej o tyle
  // wielkości postaci — mniej niż z postoju, gdy szedł ku palcowi (pomiar: od 0,12).
  explorerWalkSpeed: 0.3,
  walkThrowMin: 0.1,
  // Podążanie (E6-03), minuta kursora: krok klatki punktu tuszu (pomiar: do 2,8%)…
  followerFrameStep: 0.045,
  // …szarpnięcie głowy najwyżej taką częścią progu odruchu mrugania, także przy zawracaniu w pełnym marszu (pomiar: do
  // 31 osi/s² przy progu 60)…
  followerJoltShare: 0.7,
  // …stworek dochodzi do punktu najpóźniej po tylu sekundach (pomiar: do 45 s — drobiazg w scenie na 35 osi; pozostałe do
  // 9 s) i patrzy na niego z odchyłką najwyżej takiej części pełnego wychylenia (pomiar: do 0,009).
  followerCatchUpS: 70,
  followerGazeError: 0.03,
  // Punkt za sceną: staje najdalej tyle osi od granicy zakresu (odstęp celu 0,1 i dojście; pomiar: do 0,15) i nie drepcze
  // — środek ciała rusza się najwyżej o tyle (pomiar: do 2,4%, samo falowanie).
  followerEdgeAxes: 0.2,
  followerShift: 0.04,
  // Po rzucie w marszu rusza za punktem najpóźniej po tylu sekundach od lądowania (pomiar: 0,1).
  followerRestartS: 0.5,
  // Impreza (E6-04), minuta tańca: środek ciała najdalej tyle osi od miejsca (pomiar: do 7%, a bazgroł 21% — jego oś jest
  // ukośna, więc przysiad przesuwa go bokiem; po tańcu wraca)…
  partyStrayed: 0.25,
  // …ale nie wędruje: średnie miejsce z ostatnich 20 s różni się od średniego z 20 s wcześniej najwyżej o tyle.
  partyDrift: 0.03,
  // …krok klatki punktu tuszu (pomiar: do 3,7% — nogi czworonoga rozchylają się z pulsem grubości), a szarpnięcie głowy
  // najwyżej taką częścią progu odruchu mrugania — w tańcu i przy wyjściu z niego (pomiar: do 20 osi/s² przy progu 60)…
  partyFrameStep: 0.05,
  partyJoltShare: 0.5,
  // …na uderzeniach przysiad co najmniej taką częścią zadanego (pomiar: 0,74–1,30), na akcencie co najmniej tyle razy
  // głębszy niż najgłębszy zwykły (pomiar: 1,11–1,53 przy akcencie 1,5; najmniej wąż, który leży), wychylenie w takich
  // widełkach zadanego, zawsze na przemian. Szeroko stojące i leżące postacie wychylają się tułowiem i słabiej niż
  // wysokie (pomiar: czworonóg i wąż od ok. 0,2, kleks do 1,44), a oczy patrzą w stronę wychylenia co najmniej na taką
  // część pełnego (pomiar: od 0,75).
  partyDipShare: 0.65,
  partyAccentRatio: 1.05,
  partyLeanMin: 0.1,
  partyLeanMax: 1.7,
  partyGazeMin: 0.5,
  // Lustro u gościa (E6-06): tusz lustra od tuszu hosta w tej samej chwili, w ułamkach osi. Średnio —
  // zaokrąglenie pozy i interpolacja między pozami (pomiar: 0,10–0,50%). Najwięcej — tylko w ok. 80 ms
  // po szturchnięciu: impuls to załom ruchu, który interpolacja liniowa między pozami co 66 ms wygładza
  // (pomiar E12-06: do 20,4% — drobiazg rzucony szturchnięciem; pozostałe do 9,7%). Pomiar przy 20 i 30 pozach na sekundę: 8,3% i 6,3% — załomu nie odda
  // żadna rozsądna częstość, więc zostaje kilkanaście póz na sekundę (K-2).
  mirrorInkWorstAxes: 0.25,
  mirrorInkMeanAxes: 0.01,
  // Średnie opóźnienie lustra za hostem przy sieci z sekcji „lustro” (pomiar: 257 ms — 40 ms sieci,
  // 150 ms bufora i doganianie po zatorach).
  mirrorLagMeanMs: 350,
  // Ustawienie lustra z próbki bufora przy limicie K-1 (pomiar: 3,4 ms) — jak fizyka hosta, z zapasem.
  mirrorFrameMs: 8,
});

const FRAME_MS = 1000 / 60;
const TAU = 2 * Math.PI;

/** Losowość ze stałym ziarnem — rysunki i kopnięcia są te same w każdym przebiegu. */
function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const round = (value) => Math.round(value * 10) / 10;

/** Kreska „z ręki”: krzywa fn(0…1) próbkowana co `spacing` jednostek, z drżeniem dłoni. */
function handPath(fn, spacing, random, jitter = 1.2) {
  const points = [];
  let [previousX, previousY] = fn(0);
  points.push(round(previousX), round(previousY));
  for (let i = 1; i <= 2000; i += 1) {
    const [x, y] = fn(i / 2000);
    if (Math.hypot(x - previousX, y - previousY) >= spacing || i === 2000) {
      points.push(round(x + (random() - 0.5) * jitter), round(y + (random() - 0.5) * jitter));
      previousX = x;
      previousY = y;
    }
  }
  return points;
}

/** Migawka K-1 z listy kresek (płaskie listy punktów); grubość pióra domyślna. */
function snapshot(width, height, strokes) {
  return {
    version: 1,
    width,
    height,
    strokes: strokes.map((points, index) => ({ id: index + 1, points, lineWidth: 12 })),
  };
}

/** Ten sam rysunek z kreskami o podanych numerach zaznaczonymi jako oczy (D-34). */
function withEyes(drawing, indices) {
  return { ...drawing, strokes: drawing.strokes.map((stroke, i) => (indices.includes(i) ? { ...stroke, role: 'eye' } : stroke)) };
}

/** Ten sam rysunek z dwojgiem gotowych oczu (D-34) przy głowie, po obu stronach osi. */
function withReadyEyes(drawing) {
  const { headX, headY, dirX, dirY, normX, normY, length } = parseDrawing(drawing).axis;
  const spots = [-0.09, 0.09].map((across, i) => ({
    id: drawing.strokes.length + i + 1,
    points: [headX + (0.16 * dirX + across * normX) * length, headY + (0.16 * dirY + across * normY) * length],
    lineWidth: 12,
    role: 'eye-spot',
  }));
  return { ...drawing, strokes: [...drawing.strokes, ...spots] };
}

/** Rysunki do sprawdzeń ruchu. Kolejność budowania jest częścią ziarna — nie przestawiać. */
function buildDrawings() {
  const random = seeded(20261210);
  const drawings = {};

  // Czworonóg z boku: tułów, głowa z lewej, cztery długie nogi, długi ogon, dwoje oczu-kropek.
  drawings.czworonog = snapshot(1833.3, 1000, [
    handPath((t) => [500 + 260 * Math.cos(TAU * t), 470 + 150 * Math.sin(TAU * t)], 8, random),
    handPath((t) => [235 + 95 * Math.cos(TAU * t), 380 + 90 * Math.sin(TAU * t)], 8, random),
    ...[360, 460, 560, 660].map((x) => handPath((t) => [x + 14 * t, 610 + 260 * t], 7, random)),
    handPath((t) => [755 + 220 * t, 430 - 160 * t + 45 * Math.sin(5 * t)], 7, random),
    [205, 355],
    [258, 350],
  ]);

  // Patyczak od frontu: głowa, tułów, długie ręce i nogi, dwoje oczu.
  drawings.patyczak = snapshot(1000, 1833.3, [
    handPath((t) => [500 + 70 * Math.cos(TAU * t), 180 + 70 * Math.sin(TAU * t)], 8, random),
    handPath((t) => [500, 250 + 400 * t], 8, random),
    handPath((t) => [500 - 260 * t, 350 + 160 * t], 7, random),
    handPath((t) => [500 + 260 * t, 350 + 160 * t], 7, random),
    handPath((t) => [500 - 140 * t, 650 + 380 * t], 7, random),
    handPath((t) => [500 + 140 * t, 650 + 380 * t], 7, random),
    [478, 165],
    [522, 163],
  ]);

  // Wąż: jedna falująca kreska i oko-kropka przy lewym końcu.
  drawings.waz = snapshot(1833.3, 1000, [
    handPath((t) => [80 + 840 * t, 500 + 70 * Math.sin(6.5 * t)], 8, random),
    [95, 470],
  ]);

  // Kleks: ślimakowaty bazgroł wypełniający koło i dwoje oczu — okrągły, gruby stworek.
  drawings.kleks = snapshot(1000, 1400, [
    handPath((t) => [500 + (40 + 160 * t) * Math.cos(11 * t), 520 + (40 + 150 * t) * Math.sin(11 * t)], 8, random),
    [455, 430],
    [545, 428],
  ]);

  // Bazgroł: 60 niezależnych kresek kreskowania — gęsty rysunek bez wyraźnego ciała.
  {
    const strokes = [];
    for (let i = 0; i < 60; i += 1) {
      const x0 = 250 + random() * 480;
      const y0 = 300 + random() * 380;
      const angle = random() * Math.PI;
      const length = 60 + random() * 120;
      strokes.push(handPath((t) => [x0 + Math.cos(angle) * length * t, y0 + Math.sin(angle) * length * t], 7, random));
    }
    drawings.bazgrol = snapshot(1000, 1300, strokes);
  }

  // Drobiazg: kropka i krótka kreska — rysunek rzadki, oś ma długość minimalną.
  drawings.drobiazg = snapshot(1000, 1600, [[500, 500], handPath((t) => [470 + 60 * t, 540 + 8 * t], 6, random)]);

  // Po gumce: 30 drobnych kawałków rozsianych szeroko — resztki startego rysunku.
  {
    const strokes = [];
    for (let i = 0; i < 30; i += 1) {
      let x = 120 + random() * 760;
      let y = 200 + random() * 900;
      const points = [];
      for (let p = 0; p < 2 + Math.floor(random() * 3); p += 1) {
        points.push(round(x), round(y));
        x += (random() - 0.5) * 22;
        y += (random() - 0.5) * 22;
      }
      strokes.push(points);
    }
    drawings.poGumce = snapshot(1000, 1500, strokes);
  }

  // Stres: limity K-1 — 1000 kresek po 20 punktów.
  {
    const strokes = [];
    for (let i = 0; i < 1000; i += 1) {
      const x0 = 60 + random() * 880;
      const y0 = 60 + random() * 880;
      const angle = random() * TAU;
      const points = [];
      for (let p = 0; p < 20; p += 1) {
        points.push(round(x0 + Math.cos(angle) * 6 * p + (random() - 0.5) * 3), round(y0 + Math.sin(angle) * 6 * p + (random() - 0.5) * 3));
      }
      strokes.push(points);
    }
    drawings.stres = snapshot(1000, 1000, strokes);
  }

  // Oczy zaznacza gracz (D-34): narysowane, gotowe, a bazgroł i stres zostają bez oczu.
  drawings.czworonog = withEyes(drawings.czworonog, [7, 8]);
  drawings.patyczak = withEyes(drawings.patyczak, [6, 7]);
  drawings.waz = withEyes(drawings.waz, [1]);
  drawings.kleks = withEyes(drawings.kleks, [1, 2]);
  drawings.drobiazg = withEyes(drawings.drobiazg, [0]);
  drawings.poGumce = withReadyEyes(drawings.poGumce);
  return drawings;
}

/** Rysunki tylko do sprawdzeń oczu i głowy (osobne ziarno — nie zmieniają rysunków ruchu). */
function buildEyeDrawings(drawings) {
  const random = seeded(77);
  const extra = {};

  // Czworonóg o zwykłych proporcjach (krótsze nogi i ogon niż w rysunku do testów ruchu): oś wzdłuż
  // tułowia, głowa przy oczach. Długonogi wariant z buildDrawings ma dziś oś pionową — przy nogach
  // dłuższych niż ok. 240 j. tusz przestaje być wydłużony i rysunek liczy się jak stojący (znane
  // ograniczenie wspólnego szkieletu, ryzyko R-2 w planie), więc tam sprawdzamy same oczy.
  const low = snapshot(1833.3, 1000, [
    handPath((t) => [500 + 260 * Math.cos(TAU * t), 470 + 150 * Math.sin(TAU * t)], 8, random),
    handPath((t) => [235 + 95 * Math.cos(TAU * t), 380 + 90 * Math.sin(TAU * t)], 8, random),
    ...[360, 460, 560, 660].map((x) => handPath((t) => [x + 14 * t, 610 + 180 * t], 7, random)),
    handPath((t) => [755 + 170 * t, 430 - 120 * t + 45 * Math.sin(5 * t)], 7, random),
    [205, 355],
    [258, 350],
  ]);
  extra.czworonogNiski = withEyes(low, [7, 8]);

  // Ten sam czworonóg z dwiema plamkami pyłu po gumce nad ogonem: głowa ma zostać przy oczach.
  extra.czworonogPyl = {
    ...extra.czworonogNiski,
    strokes: [
      ...extra.czworonogNiski.strokes,
      { id: 100, points: [880, 230], lineWidth: 6 },
      { id: 101, points: [905, 236], lineWidth: 6 },
    ],
  };

  // Robak z wielkimi oczami: kółka, w każdym źrenica.
  const ringEye = (cx) => {
    const points = handPath((t) => [cx + 75 * Math.cos(TAU * t), 220 + 75 * Math.sin(TAU * t)], 8, random);
    points.push(points[0], points[1]); // domknięte kółko
    return points;
  };
  const worm = snapshot(1000, 1400, [
    handPath((t) => [500 + 12 * Math.sin(7 * t), 330 + 570 * t], 8, random),
    ringEye(400),
    ringEye(600),
    [400, 220],
    [600, 220],
  ]);
  extra.wielkooki = withEyes(worm, [1, 2, 3, 4]);

  // Cętkowany: tułów i dwadzieścia kropek, z których gracz nie zaznaczył żadnej — to nie oczy.
  {
    const strokes = [handPath((t) => [500 + 220 * Math.cos(TAU * t), 650 + 300 * Math.sin(TAU * t)], 8, random)];
    for (let i = 0; i < 20; i += 1) strokes.push([round(360 + random() * 280), round(420 + random() * 440)]);
    extra.cetkowany = snapshot(1000, 1400, strokes);
  }

  return extra;
}

/**
 * Stan ciała względem rysunku położonego tam, gdzie stworek naprawdę jest (najlepsze dopasowanie przesunięcia
 * i obrotu): shape — największe odkształcenie węzła (ułamek osi), tilt — obrót całego ciała (radiany), stretch — zmiana
 * długości odcinka kręgosłupa, bend — zgięcie w węźle (radiany), energy — suma kwadratów prędkości węzłów.
 */
function bodyState(rig, axisLength) {
  const { positions: p, velocities: v, restPose: rest, count } = rig.chain;
  let [px, py, rx, ry, energy] = [0, 0, 0, 0, 0];
  let finite = true;
  for (let i = 0; i < count; i += 1) {
    px += p[2 * i] / count;
    py += p[2 * i + 1] / count;
    rx += rest[2 * i] / count;
    ry += rest[2 * i + 1] / count;
    energy += v[2 * i] ** 2 + v[2 * i + 1] ** 2;
    if (!Number.isFinite(p[2 * i] + p[2 * i + 1] + v[2 * i] + v[2 * i + 1])) finite = false;
  }
  let [cos, sin] = [0, 0];
  for (let i = 0; i < count; i += 1) {
    const [ax, ay, bx, by] = [rest[2 * i] - rx, rest[2 * i + 1] - ry, p[2 * i] - px, p[2 * i + 1] - py];
    cos += ax * bx + ay * by;
    sin += ax * by - ay * bx;
  }
  const tilt = Math.atan2(sin, cos);
  const [c, s] = [Math.cos(tilt), Math.sin(tilt)];
  let [shape, stretch, bend] = [0, 0, 0];
  for (let i = 0; i < count; i += 1) {
    const [ax, ay] = [rest[2 * i] - rx, rest[2 * i + 1] - ry];
    shape = Math.max(shape, Math.hypot(px + c * ax - s * ay - p[2 * i], py + s * ax + c * ay - p[2 * i + 1]));
    if (i === count - 1) continue;
    const dx = p[2 * i + 2] - p[2 * i];
    const dy = p[2 * i + 3] - p[2 * i + 1];
    const restLength = Math.hypot(rest[2 * i + 2] - rest[2 * i], rest[2 * i + 3] - rest[2 * i + 1]);
    stretch = Math.max(stretch, Math.abs(Math.hypot(dx, dy) - restLength) / restLength);
    if (i > 0) {
      const ex = p[2 * i] - p[2 * i - 2];
      const ey = p[2 * i + 1] - p[2 * i - 1];
      bend = Math.max(bend, Math.abs(Math.atan2(ex * dy - ey * dx, ex * dx + ey * dy)));
    }
  }
  return { shape: shape / axisLength, tilt: Math.abs(tilt), stretch, bend, energy, finite };
}

/** Czy stworek odzyskał spokój: stoi prosto na podłodze w kształcie z rysunku, jak w zwykłym falowaniu. */
function isSettled(rig, state) {
  return rig.place.standing() && !rig.place.thrown() && state.shape <= LIMITS.settledShape && state.tilt <= LIMITS.settledTilt && state.stretch <= LIMITS.settledStretch;
}

/** Licznik spokoju: po ilu sekundach od początku stworek się uspokoił i już tak został; Infinity — wcale. */
function settling() {
  let since = Infinity;
  let time = 0;
  return {
    watch(settled) {
      if (!settled) since = Infinity;
      else if (since === Infinity) since = time;
      time += FRAME_MS / 1000;
    },
    after: () => since,
  };
}

/** Rozciąg tuszu w bieżącej pozie: odstęp sąsiednich punktów kreski względem odstępu na rysunku. */
function inkStretch(rig, description) {
  let worst = 0;
  let samples = 0;
  let noticeable = 0;
  let finite = true;
  for (let s = 0; s < rig.strokes.length; s += 1) {
    const now = rig.strokes[s].points;
    const drawn = description.strokes[s].points;
    for (let i = 0; i < now.length; i += 1) if (!Number.isFinite(now[i])) finite = false;
    for (let i = 2; i < now.length; i += 2) {
      const base = Math.hypot(drawn[i] - drawn[i - 2], drawn[i + 1] - drawn[i - 1]);
      if (base < 3) continue; // punkty prawie w jednym miejscu: stosunek nic nie mówi
      const ratio = Math.hypot(now[i] - now[i - 2], now[i + 1] - now[i - 1]) / base;
      worst = Math.max(worst, ratio);
      samples += 1;
      if (ratio > LIMITS.inkStretchNoticeable) noticeable += 1;
    }
  }
  return { worst, samples, noticeable, finite };
}

/**
 * Miejsce stuknięcia: punkt tuszu najbliżej położenia s wzdłuż osi (0 — głowa, 1 — ogon), a spośród
 * leżących w tym paśmie — najdalej od osi, czyli brzeg ciała. Wynik to ten punkt w bieżącej,
 * rysowanej pozie — tam, gdzie widzi go użytkownik.
 */
function pickInk(rig, description, s) {
  let nearest = Infinity;
  for (const { pins } of description.strokes) {
    for (let i = 0; i < pins.length; i += 2) nearest = Math.min(nearest, Math.abs(pins[i] - s));
  }
  let best = null;
  let reach = -1;
  rig.pose();
  description.strokes.forEach(({ pins }, stroke) => {
    for (let i = 0; i < pins.length; i += 2) {
      if (Math.abs(pins[i] - s) > nearest + 0.05 || Math.abs(pins[i + 1]) <= reach) continue;
      reach = Math.abs(pins[i + 1]);
      best = [rig.strokes[stroke].points[i], rig.strokes[stroke].points[i + 1]];
    }
  });
  return best;
}

/** Najdalsze wyjście tuszu bieżącej pozy za scenę (ułamek osi; 0 — cały tusz w scenie). */
function inkOutside(rig, scene, axisLength) {
  let out = 0;
  for (const { points } of rig.strokes) {
    for (let i = 0; i < points.length; i += 2) {
      out = Math.max(out, scene.minX - points[i], points[i] - scene.maxX, scene.minY - points[i + 1], points[i + 1] - scene.maxY);
    }
  }
  return out / axisLength;
}

/**
 * Odchyłka wzroku od wskazanego punktu (x, y): spojrzenie ma iść w stronę punktu, pełne, gdy punkt
 * leży dalej niż gaze.targetReachAxes od środka oczu (gaze.js), a u stworka bez oczu — od głowy. Wynik — ułamek
 * pełnego wychylenia.
 */
function gazeError(rig, eyes, axisLength, x, y) {
  let [centerX, centerY] = eyes.eyes.length > 0 ? [0, 0] : rig.chain.positions;
  for (const eye of eyes.eyes) {
    centerX += eye.x / eyes.eyes.length;
    centerY += eye.y / eyes.eyes.length;
  }
  let wantX = (x - centerX) / axisLength / CREATURE_CONFIG.gaze.targetReachAxes;
  let wantY = (y - centerY) / axisLength / CREATURE_CONFIG.gaze.targetReachAxes;
  const want = Math.hypot(wantX, wantY);
  if (want > 1) {
    wantX /= want;
    wantY /= want;
  }
  return Math.hypot(eyes.gazeX() - wantX, eyes.gazeY() - wantY);
}

/**
 * Czy kotwica stoi przy brzegu zakresu celów chodu: odstęp walk.edgeInsetAxes od granicy zakresu
 * kotwicy, z zapasem dwóch odległości dojścia (walk.js) — tam staje stworek, gdy punkt leży dalej.
 */
function atWalkEdge(limits, x, y, axisLength) {
  const edge = (CREATURE_CONFIG.walk.edgeInsetAxes + 2 * CREATURE_CONFIG.walk.arriveAxes) * axisLength;
  return x <= limits.lowX + edge || x >= limits.highX - edge || y <= limits.lowY + edge || y >= limits.highY - edge;
}

/**
 * Nierówność ruchu: średnia zmiana przesunięcia węzłów między kolejnymi klatkami (ułamek osi).
 * `drawn` wybiera rysowaną pozę (rig.locate) zamiast surowego stanu fizyki.
 */
function unevenness(description, frameMs, frames, drawn) {
  const rig = createRig(description);
  const nodes = rig.chain.count;
  const target = { x: 0, y: 0 };
  const last = new Float64Array(nodes * 2);
  const lastStep = new Float64Array(nodes * 2);
  let sum = 0;
  for (let frame = 0; frame < frames; frame += 1) {
    rig.update(frameMs);
    for (let i = 0; i < nodes; i += 1) {
      let x = rig.chain.positions[2 * i];
      let y = rig.chain.positions[2 * i + 1];
      if (drawn) {
        rig.locate(i / (nodes - 1), 0, target);
        x = target.x;
        y = target.y;
      }
      const stepX = x - last[2 * i];
      const stepY = y - last[2 * i + 1];
      if (frame > 1) sum += Math.hypot(stepX - lastStep[2 * i], stepY - lastStep[2 * i + 1]);
      lastStep[2 * i] = stepX;
      lastStep[2 * i + 1] = stepY;
      last[2 * i] = x;
      last[2 * i + 1] = y;
    }
  }
  return sum / ((frames - 2) * nodes) / description.axis.length;
}

// Tryby testowe zachowań (K-4, E6-01), dokładane do prawdziwego rejestru. Razem ćwiczą wszystkie
// kanały kontekstu ciała: poziomy tła życia i stałą własną grubość (puff), siły na łańcuchu, grubość
// zmienianą w każdym kroku i wzrok (wiggle) oraz marsz, przechył i skoki z losowością (roam). Siły są celowo
// mocne — taniec wygina ciało o 12% osi — żeby ograniczenia ciała pracowały. Tryby
// z rejestru (E6-02…E6-04) przechodzą przez te same sprawdzenia bez zmian w tym pliku.
const TEST_MODES = [
  {
    name: 'puff', // napuszony: bez falowania i oddechu, o 30% grubszy
    create: (body) => ({
      sway: 0,
      breath: 0,
      girth: new Float64Array(body.chain.count).fill(1.3),
      enter() {},
      update() {},
      exit() {},
    }),
  },
  {
    name: 'wiggle', // taniec: fala boczna wzdłuż ciała, puls grubości, wzrok w bok
    create(body, config) {
      const { chain, axis, masses } = body;
      const spring = (2 * Math.PI * config.play.stiffnessHz) ** 2;
      const girth = new Float64Array(chain.count).fill(1);
      return {
        sway: 0.3,
        breath: 1,
        girth,
        enter() {
          body.lookAt(axis.headX + axis.normX * axis.length, axis.headY + axis.normY * axis.length);
        },
        update(dt, weight) {
          const v = chain.velocities;
          for (let i = 0; i < chain.count; i += 1) {
            const phase = TAU * (1.5 * body.time() - i / (chain.count - 1));
            const push = (weight * 0.12 * axis.length * spring * Math.sin(phase)) / masses[i];
            v[2 * i] += axis.normX * push * dt;
            v[2 * i + 1] += axis.normY * push * dt;
            girth[i] = 1 + 0.15 * Math.sin(phase);
          }
        },
        exit() {},
      };
    },
  },
  {
    name: 'roam', // wędrówka: co 0,8 s marsz w losową stronę albo skok; chudszy, ciszej faluje
    create(body) {
      let next = 0;
      let pace = 0;
      return {
        sway: 0.6,
        breath: 1,
        girth: new Float64Array(body.chain.count).fill(0.85),
        enter() {
          next = body.time();
          pace = 0;
        },
        update(dt, weight) {
          if (body.time() >= next) {
            next = body.time() + 0.8;
            pace = (body.random() - 0.5) * 2.4 * body.axis.length;
            if (body.random() < 0.3 && weight >= 1) body.place.jump(pace / 3, 0.2 * body.axis.length);
          }
          body.place.walk(weight * pace);
          body.place.lean(weight * 0.1 * Math.sign(pace));
        },
        exit() {},
      };
    },
  },
];
const ALL_BEHAVIORS = Object.freeze([...BEHAVIORS, ...TEST_MODES]);
// Tryby z rejestru poza spoczynkiem — każdy dostaje własne pary przełączeń w ruchu.
const REGISTRY_MODES = BEHAVIORS.map(({ name }) => name).filter((name) => name !== 'idle');
// Przełączenie natychmiastowe — wzorzec skoku, który przejście ma usuwać.
const INSTANT_SWITCH = { ...CREATURE_CONFIG, behaviors: { blendS: 0 } };

/** Scena testów zachowań: kartka i pas obok niej (jak u hosta), w jednostkach rysunku. */
function sceneOf(drawing, axisLength) {
  return {
    minX: -0.3 * axisLength,
    minY: -0.3 * axisLength,
    maxX: drawing.width + 0.3 * axisLength,
    maxY: drawing.height + 0.3 * axisLength,
  };
}

// Sceny dla powiększenia (E8-05): proporcje pola stworka u hosta — laptop i telewizor, telefon w pionie
// i w poziomie (pomiary E8-03: 336×241 i 364×139 px). Granica wielkości zależy od proporcji sceny,
// nie od jej pikseli.
const CAMERA_SCREENS = Object.freeze([
  ['laptop', { width: 1600, height: 900 }],
  ['telefon', { width: 336, height: 241 }],
  ['tel. poziomo', { width: 364, height: 139 }],
]);

/**
 * Stworek z menedżerem zachowań (rejestr i tryby testowe) i oczami; scena — hosta albo podana. Błędy trybów
 * nie idą do konsoli, tylko do `errors`: menedżer łapie je i wraca do spoczynku, więc bez tej listy
 * zepsuty tryb przeszedłby sprawdzenia jako spokojny stworek.
 */
function behaving(description, drawing, config, seed, scene = hostScene(description, drawing)) {
  const rig = createRig(description, config);
  rig.setBounds(scene.minX, scene.minY, scene.maxX, scene.maxY);
  const eyes = createEyes(description, rig, config, { random: seeded(seed), gazeRandom: seeded(seed + 1) });
  const errors = [];
  const manager = createBehaviorManager({
    rig,
    eyes,
    description,
    behaviors: ALL_BEHAVIORS,
    config,
    random: seeded(seed + 2),
    log: { error: (context, detail) => errors.push(`${context}: ${detail?.message ?? detail}`) },
  });
  return {
    rig,
    manager,
    errors,
    eyes,
    frame() {
      rig.update(FRAME_MS, manager.step);
      rig.pose();
      eyes.update(rig.time());
    },
  };
}

/**
 * Przełączenie from → to w ruchu — 10 klatek po stuknięciu „spring” w bok tułowia — u jednego z dwóch identycznych
 * stworków (rzut dawałby różnicę z lądowania: napuszony staje na podłodze wcześniej niż bliźniak); drugi (bliźniak) zostaje w trybie from. Wyniki w ułamkach osi:
 * first — rozjazd tuszu w pierwszej klatce po przełączeniu, twinStep — krok klatki bliźniaka w tej
 * klatce, growth — największy przyrost rozjazdu na klatkę w ciągu `framesAfter` klatek; errors —
 * błędy trybów z dziennika obu stworków.
 */
function switchInMotion(description, drawing, config, from, to, framesAfter) {
  const axisLength = description.axis.length;
  const moved = behaving(description, drawing, config, 21);
  const twin = behaving(description, drawing, config, 21);
  const twinBefore = twin.rig.strokes.map(({ points }) => Float64Array.from(points));
  let first = 0;
  let twinStep = 0;
  let growth = 0;
  let gap = 0;
  let finite = true;
  for (let frame = 0; frame < 160 + framesAfter; frame += 1) {
    for (const creature of [moved, twin]) {
      if (frame === 60) creature.manager.select(from);
      if (frame === 150) {
        const [x, y] = pickInk(creature.rig, description, 0.5);
        creature.rig.poke(x, y, 0, 'spring');
      }
    }
    if (frame === 160) moved.manager.select(to);
    twin.rig.strokes.forEach(({ points }, s) => twinBefore[s].set(points));
    moved.frame();
    twin.frame();
    if (frame < 160) continue;
    let now = 0;
    for (let s = 0; s < moved.rig.strokes.length; s += 1) {
      const p = moved.rig.strokes[s].points;
      const q = twin.rig.strokes[s].points;
      const before = twinBefore[s];
      for (let i = 0; i < p.length; i += 2) {
        if (!Number.isFinite(p[i] + p[i + 1])) finite = false;
        now = Math.max(now, Math.hypot(p[i] - q[i], p[i + 1] - q[i + 1]) / axisLength);
        if (frame === 160) twinStep = Math.max(twinStep, Math.hypot(q[i] - before[i], q[i + 1] - before[i + 1]) / axisLength);
      }
    }
    if (frame === 160) first = now;
    growth = Math.max(growth, now - gap);
    gap = now;
  }
  return { first, twinStep, growth, finite, errors: [...moved.errors, ...twin.errors] };
}

// Mnożnik grubości trybu na górnej granicy widełek (K-4, squashStretch.maxScale) — najgrubszy stworek,
// jakiego może chcieć tryb. Przed wspólnym limitem grubości (E6-04) tusz rozciągał się przy nim w serii
// kopnięć do ×7,9, a seria stuknięć wypychała go za scenę do 34% osi; progi są te same co dla ciała
// z rysunku.
const HEAVY_GIRTH = CREATURE_CONFIG.squashStretch.maxScale;
const HEAVY_LABEL = `grubość trybu ×${String(HEAVY_GIRTH).replace('.', ',')}`;

/**
 * Scena hosta tak, jak liczy ją silnik (creature.js): widoczny prostokąt, podłoga nad pasem podłoża i sufit.
 * `size` — ekran, `zoom` — największa wielkość stworka (E8-05) zamiast 100%. W jednostkach rysunku; frame — kadr dla
 * lustra, maxScale — największa wielkość w tej scenie.
 */
function hostScene(description, drawing, size = CAMERA_SCREENS[0][1], zoom = false) {
  const { camera } = CREATURE_CONFIG;
  const { frame, margin } = cameraHold(createRig(description), description.axis.length, CREATURE_CONFIG);
  const sheet = { width: drawing.width, height: drawing.height };
  const maxScale = maxCameraScale(sheet, frame, margin, size, camera.maxScale);
  const ink = inkHeight(drawing.strokes);
  const ground = sceneGround(sheet, ink, size, camera);
  const view = { x: 0, y: 0, width: 0, height: 0 };
  placeCamera(view, { sheet, frame, margin, ground, size, scale: zoom ? maxScale : 1, maxScale });
  const visible = visibleScene(view, size);
  return {
    maxScale,
    frame: { x: visible.minX, y: visible.minY, width: visible.maxX - visible.minX, height: visible.maxY - visible.minY },
    minX: visible.minX,
    maxX: visible.maxX,
    minY: Math.min(visible.minY, ground.y - (1 + camera.headroom) * ink),
    maxY: ground.y,
  };
}

/** Stoi w miejscu: na podłodze i najwyżej tyle się przesuwa, ile przy falowaniu. */
const isResting = (rig, axisLength) => rig.place.standing() && Math.abs(rig.place.speed()) < LIMITS.restingSpeed * axisLength;

/**
 * Zapis ruchu stworka w trybie, klatka po klatce: kształt, tusz za sceną, krok klatki tuszu, droga, postoje, loty
 * i szarpnięcia głowy przy oczach — to je oczy biorą za wstrząs i mrugają odruchowo (blinking.startleAccelAxes).
 */
function recording(creature, description, scene) {
  const { rig, eyes } = creature;
  const axisLength = description.axis.length;
  const { velocities, count } = rig.chain;
  const eyeNode = 2 * Math.round(eyes.eyes.reduce((sum, { s }) => sum + s / eyes.eyes.length, 0) * (count - 1));
  const before = rig.strokes.map(({ points }) => Float64Array.from(points));
  const seen = { finite: true, bend: 0, worstInk: 0, overshoot: 0, step: 0, path: 0, stops: 0, jumps: 0, flight: 0, margin: Infinity, west: Infinity, east: -Infinity };
  const jolts = [];
  const flying = [];
  let [vx, vy] = [velocities[eyeNode], velocities[eyeNode + 1]];
  let x = rig.place.x();
  let moving = false;
  let air = 0;
  return {
    seen,
    frame() {
      rig.strokes.forEach(({ points }, s) => before[s].set(points));
      creature.frame();
      const state = bodyState(rig, axisLength);
      const ink = inkStretch(rig, description);
      if (!state.finite || !ink.finite) seen.finite = false;
      seen.bend = Math.max(seen.bend, state.bend);
      seen.worstInk = Math.max(seen.worstInk, ink.worst);
      seen.overshoot = Math.max(seen.overshoot, inkOutside(rig, scene, axisLength));
      rig.strokes.forEach(({ points }, s) => {
        for (let i = 0; i < points.length; i += 2) {
          seen.step = Math.max(seen.step, Math.hypot(points[i] - before[s][i], points[i + 1] - before[s][i + 1]) / axisLength);
        }
      });
      jolts.push(Math.hypot(velocities[eyeNode] - vx, velocities[eyeNode + 1] - vy) / (FRAME_MS / 1000) / axisLength);
      [vx, vy] = [velocities[eyeNode], velocities[eyeNode + 1]];
      const now = rig.place.x();
      seen.path += Math.abs(now - x) / axisLength;
      x = now;
      seen.west = Math.min(seen.west, x);
      seen.east = Math.max(seen.east, x);
      for (const { points } of rig.strokes) {
        for (let i = 0; i < points.length; i += 2) seen.margin = Math.min(seen.margin, (points[i] - scene.minX) / axisLength, (scene.maxX - points[i]) / axisLength);
      }
      if (Math.abs(rig.place.speed()) > 0.2 * axisLength) {
        moving = true;
      } else if (moving && isResting(rig, axisLength)) {
        moving = false;
        seen.stops += 1;
      }
      const standing = rig.place.standing();
      flying.push(!standing);
      air = standing ? 0 : air + 1;
      if (air === 8) seen.jumps += 1; // krócej to drgnięcie stopy, nie lot
      seen.flight = Math.max(seen.flight, air / 60);
      return state;
    },
    /** Największe szarpnięcie głowy poza skokami: od przysiadu przed wybiciem do uspokojenia po lądowaniu. */
    jolt() {
      const next = new Array(flying.length).fill(Infinity); // najbliższa klatka lotu od tej chwili
      for (let i = flying.length - 1, at = Infinity; i >= 0; i -= 1) {
        if (flying[i]) at = i;
        next[i] = at;
      }
      let worst = 0;
      let last = -Infinity; // ostatnia klatka lotu
      flying.forEach((inAir, i) => {
        if (inAir) last = i;
        if (i - last > 25 && next[i] - i > 20) worst = Math.max(worst, jolts[i]);
      });
      return worst;
    },
  };
}

/** Klatki aż do chwili, gdy stworek pół sekundy stoi w miejscu (najwyżej `seconds`); zwraca czas albo Infinity. */
function waitForRest(creature, axisLength, seconds) {
  let still = 0;
  for (let frames = 0; frames < seconds * 60; frames += 1) {
    creature.frame();
    still = isResting(creature.rig, axisLength) ? still + 1 : 0;
    if (still >= 30) return frames / 60;
  }
  return Infinity;
}

const badModes = (errors) => (errors.length ? `; BŁĘDY TRYBÓW: ${errors.length}, pierwszy — ${errors[0]}` : '');

/** Przestronny pokój na podłodze pod rysunkiem: side — miejsce na boki i w górę w wielkościach postaci. */
function roomOf({ bounds, axis }, side = 2) {
  const free = side * Math.max(bounds.diag, axis.length);
  return { minX: bounds.minX - free, minY: bounds.minY - free, maxX: bounds.maxX + free, maxY: bounds.maxY };
}

/** Przestawia ciało: obrót wokół środka węzłów i podniesienie (jednostki rysunku), bez prędkości. */
function tumble(rig, angle, up) {
  const { positions: p, velocities, count } = rig.chain;
  let [x, y] = [0, 0];
  for (let i = 0; i < count; i += 1) {
    x += p[2 * i] / count;
    y += p[2 * i + 1] / count;
  }
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
  for (let i = 0; i < count; i += 1) {
    const [dx, dy] = [p[2 * i] - x, p[2 * i + 1] - y];
    p[2 * i] = x + cos * dx - sin * dy;
    p[2 * i + 1] = y - up + sin * dx + cos * dy;
  }
  velocities.fill(0);
}

/** Punkt tuszu do rzutu: side 1 — lewy brzeg w połowie wysokości, −1 — prawy, 0 — dół w połowie szerokości. */
function edgeInk(rig, side) {
  rig.pose();
  let [minX, minY, maxX, maxY] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const { points } of rig.strokes) {
    for (let i = 0; i < points.length; i += 2) {
      minX = Math.min(minX, points[i]);
      maxX = Math.max(maxX, points[i]);
      minY = Math.min(minY, points[i + 1]);
      maxY = Math.max(maxY, points[i + 1]);
    }
  }
  let best = null;
  let nearest = Infinity;
  for (const { points } of rig.strokes) {
    for (let i = 0; i < points.length; i += 2) {
      const gap =
        side === 0
          ? Math.abs(points[i] - (minX + maxX) / 2) + 4 * (maxY - points[i + 1])
          : Math.abs(points[i + 1] - (minY + maxY) / 2) + 4 * (side > 0 ? points[i] - minX : maxX - points[i]);
      if (gap >= nearest) continue;
      nearest = gap;
      best = [points[i], points[i + 1]];
    }
  }
  return best;
}

/** Śledzi `frames` klatek ruchu: najgorsze zgięcie i rozciągnięcie tuszu oraz chwila spokoju. each — krok przed klatką. */
function follow(rig, description, frames) {
  const axisLength = description.axis.length;
  const calm = settling();
  let [bend, worstInk, finite] = [0, 0, true];
  return {
    each(act) {
      for (let frame = 0; frame < frames; frame += 1) {
        act(frame);
        rig.update(FRAME_MS);
        rig.pose();
        const state = bodyState(rig, axisLength);
        const ink = inkStretch(rig, description);
        if (!state.finite || !ink.finite) finite = false;
        bend = Math.max(bend, state.bend);
        worstInk = Math.max(worstInk, ink.worst);
        calm.watch(isSettled(rig, state));
      }
    },
    bend: () => bend,
    worstInk: () => worstInk,
    finite: () => finite,
    settled: calm.after,
  };
}

/**
 * Ruchy gwałtowne: 20 s kopnięć z pełną dozwoloną prędkością co 0,3 s w losowe węzły i strony (ziarno stałe) w pokoju
 * ze ścianami, potem 8 s powrotu. `girth` — mnożnik grubości trybu (pokrętło rig-a, K-4) przez cały czas, 1 — ciało
 * z rysunku. Wynik: największy rozciąg segmentów i zgięcie (radiany), najgorsze rozciągnięcie tuszu i udział próbek
 * ponad inkStretchNoticeable, czas do spokoju (s).
 */
function violentKicks(description, girth) {
  const axisLength = description.axis.length;
  const rig = createRig(description);
  const room = roomOf(description);
  rig.setBounds(room.minX, room.minY, room.maxX, room.maxY);
  rig.controls.girth.fill(girth);
  const random = seeded(7);
  let [stretch, bend, worstInk, inkSamples, inkNoticeable, finite] = [0, 0, 0, 0, 0, true];
  for (let frame = 0; frame < 1200; frame += 1) {
    if (frame % 18 === 0) {
      const node = Math.floor(random() * rig.chain.count);
      const angle = random() * TAU;
      rig.chain.velocities[2 * node] = Math.cos(angle) * topSpeed(description);
      rig.chain.velocities[2 * node + 1] = Math.sin(angle) * topSpeed(description);
    }
    rig.update(FRAME_MS);
    rig.pose();
    const state = bodyState(rig, axisLength);
    const ink = inkStretch(rig, description);
    if (!state.finite || !ink.finite) finite = false;
    stretch = Math.max(stretch, state.stretch);
    bend = Math.max(bend, state.bend);
    worstInk = Math.max(worstInk, ink.worst);
    inkSamples += ink.samples;
    inkNoticeable += ink.noticeable;
  }
  const calm = settling();
  for (let frame = 0; frame < 480; frame += 1) {
    rig.update(FRAME_MS);
    calm.watch(isSettled(rig, bodyState(rig, axisLength)));
  }
  return { stretch, bend, worstInk, inkShare: inkNoticeable / Math.max(inkSamples, 1), settled: calm.after(), finite };
}

/**
 * Brzeg sceny: seria rzucających stuknięć prosto w ścianę — co 24 klatki przez 10 s w punkt tuszu
 * najdalej od ściany, potem 5 s spokoju — przy każdej ze ścian, podłodze i suficie; scena jak u hosta (sceneOf)
 * albo podana (powiększenie kamery, E8-05), stuknięcia rzucające albo w trybie `mode`.
 * `girth` jak w violentKicks. Wynik: najdalsze wyjście tuszu za scenę (ułamek osi) i strona, po której padło,
 * zgięcie (radiany) i rozciągnięcie tuszu.
 */
function wallSeries(description, drawing, girth, scene = sceneOf(drawing, description.axis.length), mode = 'push') {
  const axisLength = description.axis.length;
  let [overshoot, worstWall, bend, worstInk, finite] = [0, '', 0, 0, true];
  for (const [label, wallX, wallY] of [
    ['prawa', 1, 0],
    ['lewa', -1, 0],
    ['dolna', 0, 1],
    ['górna', 0, -1],
  ]) {
    const rig = createRig(description);
    rig.controls.girth.fill(girth);
    rig.setBounds(scene.minX, scene.minY, scene.maxX, scene.maxY);
    for (let frame = 0; frame < 900; frame += 1) {
      if (frame % 24 === 0 && frame < 600) {
        // Punkt tuszu najdalej od ściany: rzut pcha ciało prosto na nią.
        rig.pose();
        let back = Infinity;
        let tapX = 0;
        let tapY = 0;
        for (const { points } of rig.strokes) {
          for (let i = 0; i < points.length; i += 2) {
            const along = points[i] * wallX + points[i + 1] * wallY;
            if (along < back) {
              back = along;
              tapX = points[i];
              tapY = points[i + 1];
            }
          }
        }
        rig.poke(tapX, tapY, LIMITS.pokeSlopAxes * axisLength, mode);
      }
      rig.update(FRAME_MS);
      const state = bodyState(rig, axisLength);
      if (!state.finite) finite = false;
      bend = Math.max(bend, state.bend);
      if (frame % 2 !== 0) continue;
      rig.pose();
      worstInk = Math.max(worstInk, inkStretch(rig, description).worst);
      const out = inkOutside(rig, scene, axisLength);
      if (out > overshoot) [overshoot, worstWall] = [out, label];
    }
  }
  return { overshoot, worstWall, bend, worstInk, finite };
}

const degrees = (radians) => ((radians * 180) / Math.PI).toFixed(1);
const seconds = (value) => (value === Infinity ? 'nigdy' : value.toFixed(1));

const results = [];
function check(group, name, ok, detail) {
  results.push({ group, name, ok, detail });
}
const percent = (value, digits = 2) => `${(value * 100).toFixed(digits)}%`;

const drawings = buildDrawings();

// --- Oczy i głowa: oczy tylko tam, gdzie zaznaczył je gracz (D-34; −1 to gotowe oko, pusta lista — brak oczu). ---
{
  const eyeDrawings = { ...drawings, ...buildEyeDrawings(drawings) };
  const expected = {
    czworonog: { eyes: [7, 8] },
    czworonogNiski: { eyes: [7, 8], head: 'lewo' },
    czworonogPyl: { eyes: [7, 8], head: 'lewo' },
    patyczak: { eyes: [6, 7], head: 'góra' },
    waz: { eyes: [1], head: 'lewo' },
    kleks: { eyes: [1, 2], head: 'góra' },
    drobiazg: { eyes: [0] },
    bazgrol: { eyes: [] },
    poGumce: { eyes: [-1, -1] },
    cetkowany: { eyes: [] },
    wielkooki: { eyes: [1, 2], pupils: [[3], [4]], head: 'góra' },
  };
  for (const [name, want] of Object.entries(expected)) {
    const description = parseDrawing(eyeDrawings[name]);
    const eyes = description.eyes.map((eye) => eye.strokeIndex);
    const pupils = description.eyes.map((eye) => eye.pupils);
    const { headX, headY, tailX, tailY } = description.axis;
    const head = Math.abs(headY - tailY) >= Math.abs(headX - tailX) ? (headY < tailY ? 'góra' : 'dół') : headX < tailX ? 'lewo' : 'prawo';
    const ok =
      JSON.stringify(eyes) === JSON.stringify(want.eyes) &&
      (!want.pupils || JSON.stringify(pupils) === JSON.stringify(want.pupils)) &&
      (!want.head || head === want.head);
    const found = eyes.length === 0 ? 'brak' : eyes[0] < 0 ? `gotowe (${eyes.length})` : `kreski ${eyes.join(', ')}`;
    check('oczy i głowa', name, ok, `oczy: ${found}${want.pupils ? `, źrenice: ${JSON.stringify(pupils)}` : ''}, głowa: ${head}`);
  }
}

// Bez falowania i oddechu: porusza się tylko to, co test poruszył.
const CALM = {
  ...CREATURE_CONFIG,
  idle: { ...CREATURE_CONFIG.idle, swayFraction: 0 },
  breathing: { ...CREATURE_CONFIG.breathing, depth: 0 },
};
// Najmocniejsze, co może spotkać pojedynczy węzeł: limit prędkości ciała (wielkości postaci na sekundę).
const sizeOf = ({ bounds, axis }) => Math.max(bounds.diag, axis.length);
const topSpeed = (description) => CREATURE_CONFIG.body.maxSpeed * sizeOf(description);

for (const [name, drawing] of Object.entries(drawings)) {
  const description = parseDrawing(drawing);
  const axisLength = description.axis.length;
  const size = sizeOf(description);

  // --- Ruchy łagodne: minuta spoczynku na podłodze z falowaniem i oddechem. ---
  {
    const rig = createRig(description);
    const count = rig.chain.count * 2;
    const previous = new Float64Array(count);
    const low = new Float64Array(count).fill(Infinity);
    const high = new Float64Array(count).fill(-Infinity);
    let [frameStep, lifted, west, east] = [0, 0, Infinity, -Infinity];
    let finite = true;
    for (let frame = 0; frame < 3600; frame += 1) {
      previous.set(rig.chain.positions);
      rig.update(FRAME_MS);
      if (!bodyState(rig, axisLength).finite) finite = false;
      if (frame <= 120) continue;
      for (let i = 0; i < count; i += 1) {
        const value = rig.chain.positions[i];
        low[i] = Math.min(low[i], value);
        high[i] = Math.max(high[i], value);
        frameStep = Math.max(frameStep, Math.abs(value - previous[i]) / axisLength);
      }
      west = Math.min(west, rig.place.x());
      east = Math.max(east, rig.place.x());
      if (!rig.place.standing()) lifted += 1;
    }
    const amplitude = Math.max(...high.map((value, i) => (value - low[i]) / 2)) / axisLength;
    const wander = (east - west) / axisLength;
    check(
      'ruchy łagodne',
      name,
      finite &&
        amplitude > LIMITS.restAmplitudeMin &&
        amplitude < LIMITS.restAmplitudeMax &&
        frameStep < LIMITS.restFrameStep &&
        wander < LIMITS.restWander &&
        lifted === 0,
      `amplituda ${percent(amplitude)} osi, największy krok klatki ${percent(frameStep, 3)} osi, środek ciała w zakresie ${percent(wander, 1)} osi, klatek nad podłogą ${lifted}`,
    );
  }

  // --- Brak drgań w spoczynku: rysowana poza równo z czasem, a bez falowania — pełny bezruch. ---
  {
    const stepMs = CREATURE_CONFIG.physics.stepMs;
    const smooth = unevenness(description, 2 * stepMs, 1250, false) * (FRAME_MS / (2 * stepMs)) ** 2;
    const shown = unevenness(description, FRAME_MS, 1200, true);
    check(
      'brak drgań w spoczynku',
      name,
      shown < smooth * LIMITS.poseUnevenness,
      `nierówność ruchu pozy ${(shown * 1e4).toFixed(2)}e-4 osi, wzorzec bez schodków ${(smooth * 1e4).toFixed(2)}e-4`,
    );

    const rig = createRig(description, CALM);
    rig.chain.velocities[0] = topSpeed(description) * description.axis.normX;
    rig.chain.velocities[1] = topSpeed(description) * description.axis.normY;
    for (let frame = 0; frame < 1800; frame += 1) rig.update(FRAME_MS);
    const state = bodyState(rig, axisLength);
    let speed = 0;
    for (const value of rig.chain.velocities) speed = Math.max(speed, Math.abs(value));
    check(
      'brak drgań w spoczynku (bez falowania)',
      name,
      state.shape < LIMITS.restShape && speed / axisLength < LIMITS.restSpeed && state.tilt < LIMITS.settledTilt,
      `30 s po impulsie: kształt ${(state.shape * 100).toExponential(1)}% osi, prędkość ${(speed / axisLength).toExponential(1)} osi/s, przechył ${degrees(state.tilt)}°`,
    );
  }

  // --- Ruchy gwałtowne: 20 s kopnięć z pełną dozwoloną prędkością co 0,3 s, potem powrót. ---
  {
    const kicks = violentKicks(description, 1);
    const shapeOk = (run) => run.finite && run.stretch <= LIMITS.kickStretch && run.worstInk < LIMITS.inkStretchMax && run.inkShare < LIMITS.inkStretchShare;
    check(
      'ruchy gwałtowne',
      name,
      kicks.finite && kicks.stretch <= LIMITS.kickStretch && kicks.settled < LIMITS.settleSeconds,
      `rozciąg segmentów ${percent(kicks.stretch)}, zgięcie ${degrees(kicks.bend)}°, stoi prosto po ${seconds(kicks.settled)} s`,
    );
    const inkDetail = `największe rozciągnięcie odcinka tuszu ×${kicks.worstInk.toFixed(2)}, ponad ×${LIMITS.inkStretchNoticeable}: ${percent(kicks.inkShare)} próbek`;
    if (name === 'czworonog' || name === 'patyczak') check('długie kończyny', name, shapeOk(kicks), inkDetail);
    if (name === 'drobiazg') check('rysunki rzadkie', name, shapeOk(kicks), inkDetail);
    if (name === 'bazgrol' || name === 'poGumce' || name === 'stres') check('rysunki gęste i dużo kresek', name, shapeOk(kicks), inkDetail);
    // Tryb najgrubszy z dozwolonych (E6-04): te same progi. Tusz leży dalej od osi, więc limit zgięcia jest ostrzejszy.
    const heavy = violentKicks(description, HEAVY_GIRTH);
    check(
      `${HEAVY_LABEL}: ruchy gwałtowne`,
      name,
      shapeOk(heavy) && heavy.settled < LIMITS.settleSeconds,
      `tusz ×${heavy.worstInk.toFixed(2)} (ciało z rysunku ×${kicks.worstInk.toFixed(2)}), ponad ×${LIMITS.inkStretchNoticeable}: ${percent(heavy.inkShare)} próbek, zgięcie ${degrees(heavy.bend)}° (z rysunku ${degrees(kicks.bend)}°), stoi prosto po ${seconds(heavy.settled)} s`,
    );
  }

  // --- Wstawanie: z 24 losowych obrotów nad podłogą stworek ląduje i staje prosto. ---
  {
    const random = seeded(3);
    let slowest = 0;
    let fallen = 0;
    for (let trial = 0; trial < (name === 'stres' ? 6 : 24); trial += 1) {
      const rig = createRig(description);
      const room = roomOf(description);
      rig.setBounds(room.minX, room.minY, room.maxX, room.maxY);
      tumble(rig, random() * TAU, 0.3 * size);
      const calm = settling();
      for (let frame = 0; frame < 480; frame += 1) {
        rig.update(FRAME_MS);
        calm.watch(isSettled(rig, bodyState(rig, axisLength)));
      }
      if (calm.after() === Infinity) fallen += 1;
      else slowest = Math.max(slowest, calm.after());
    }
    check('wstawanie z każdej pozycji', name, fallen === 0 && slowest < LIMITS.standUpSeconds, `nie wstał ${fallen} razy, najwolniej ${seconds(slowest)} s`);
  }

  // --- Szturchnięcie (E6-00): trafienie w sylwetkę na całym rysunku. ---
  {
    const rig = createRig(description);
    let inkMisses = 0;
    let inkTotal = 0;
    const points = description.strokes.flatMap((stroke) => Array.from({ length: stroke.points.length / 2 }, (_, i) => [stroke.points[2 * i], stroke.points[2 * i + 1]]));
    // Każde stuknięcie liczy całą pozę, więc z 20 000 punktów wystarcza co któryś.
    const every = Math.ceil(points.length / 1500);
    for (let i = 0; i < points.length; i += every) {
      inkTotal += 1;
      if (!rig.poke(points[i][0], points[i][1], 0)) inkMisses += 1;
      rig.chain.velocities.fill(0); // sprawdzamy samo trafienie, bez ruchu
    }
    const { minX, minY, maxX, maxY, diag } = description.bounds;
    const away = LIMITS.pokeFarFraction * diag;
    let farHits = 0;
    for (const [x, y] of [
      [minX - away, minY - away],
      [maxX + away, minY - away],
      [minX - away, maxY + away],
      [maxX + away, maxY + away],
    ]) {
      if (rig.poke(x, y, 0)) farHits += 1;
    }
    check(
      'szturchnięcie: trafienie',
      name,
      inkMisses === 0 && farHits === 0,
      `pudła na tuszu: ${inkMisses}/${inkTotal}, trafienia daleko od tuszu: ${farHits}/4`,
    );
  }

  // --- Szturchnięcie „spring” w bok tułowia: widoczne kołysanie w miejscu i powrót do rysunku. ---
  {
    const rig = createRig(description);
    for (let frame = 0; frame < 60; frame += 1) rig.update(FRAME_MS);
    const [x, y] = pickInk(rig, description, 0.5);
    const from = Float64Array.from(rig.chain.positions);
    const home = rig.place.x();
    const hit = rig.poke(x, y, LIMITS.pokeSlopAxes * axisLength, 'spring');
    const run = follow(rig, description, 360);
    let peak = 0;
    run.each(() => {
      for (let i = 0; i < from.length; i += 2) {
        peak = Math.max(peak, Math.hypot(rig.chain.positions[i] - from[i], rig.chain.positions[i + 1] - from[i + 1]) / axisLength);
      }
    });
    const left = Math.abs(rig.place.x() - home) / axisLength;
    check(
      'szturchnięcie: kołysanie i powrót',
      name,
      hit &&
        run.finite() &&
        peak >= LIMITS.pokeOffsetMin &&
        peak <= LIMITS.pokeOffsetMax &&
        run.worstInk() < LIMITS.inkStretchMax &&
        run.settled() < LIMITS.settleSeconds &&
        left < LIMITS.springLeft,
      `odskok ${percent(peak, 1)} osi, zgięcie ${degrees(run.bend())}°, tusz ×${run.worstInk().toFixed(2)}, spokój po ${seconds(run.settled())} s, ${percent(left, 1)} osi od swojego miejsca`,
    );
  }

  // --- Seria szybkich stuknięć „spring”: 30 stuknięć w 3 s w widoczny tusz bieżącej pozy. ---
  {
    const rig = createRig(description);
    for (let frame = 0; frame < 60; frame += 1) rig.update(FRAME_MS);
    const home = rig.place.x();
    const random = seeded(11);
    let hits = 0;
    const taps = follow(rig, description, 180);
    taps.each((frame) => {
      if (frame % 6 !== 0) return;
      const stroke = rig.strokes[Math.floor(random() * rig.strokes.length)].points;
      const point = 2 * Math.floor((random() * stroke.length) / 2);
      if (rig.poke(stroke[point], stroke[point + 1], LIMITS.pokeSlopAxes * axisLength)) hits += 1;
    });
    const after = follow(rig, description, 360);
    after.each(() => {});
    const left = Math.abs(rig.place.x() - home) / axisLength;
    check(
      'szturchnięcie: seria stuknięć',
      name,
      taps.finite() &&
        hits === 30 &&
        taps.worstInk() < LIMITS.inkStretchMax &&
        after.settled() < LIMITS.settleSeconds &&
        left < LIMITS.springLeft,
      `trafienia ${hits}/30, zgięcie ${degrees(taps.bend())}°, tusz ×${taps.worstInk().toFixed(2)}, spokój po ${seconds(after.settled())} s, ${percent(left, 1)} osi od swojego miejsca`,
    );
  }

  // --- Odruch mrugania: stuknięty stworek kołysze się cały, więc mruga od razu, gdziekolwiek go dotknąć. ---
  {
    const blinkAfterPoke = (s) => {
      const rig = createRig(description);
      // Zwykłe mrugnięcia dopiero po ~5,5 s — w oknie pomiaru mruga tylko odruch.
      const eyes = createEyes(description, rig, CREATURE_CONFIG, { random: () => 0.999, gazeRandom: () => 0.999 });
      for (let frame = 0; frame < 60; frame += 1) {
        rig.update(FRAME_MS);
        eyes.update(rig.time());
      }
      const start = rig.time();
      if (s !== null) {
        const [x, y] = pickInk(rig, description, s);
        rig.poke(x, y, LIMITS.pokeSlopAxes * axisLength);
      }
      for (let frame = 0; frame < 120; frame += 1) {
        rig.update(FRAME_MS);
        eyes.update(rig.time());
        if (eyes.openness() < 1) return rig.time() - start;
      }
      return Infinity;
    };
    const show = (value) => (value === Infinity ? 'brak' : `po ${Math.round(value * 1000)} ms`);
    const [head, middle, idle] = [0.05, 0.5, null].map(blinkAfterPoke);
    check(
      'szturchnięcie: odruch mrugania',
      name,
      head < LIMITS.blinkReflexSeconds && middle < LIMITS.blinkReflexSeconds && idle === Infinity,
      `głowa: mrugnięcie ${show(head)}, środek ciała: ${show(middle)}, bez stuknięcia: ${show(idle)}`,
    );
  }

  // --- Rzut („push”, D-32): z boku łukiem od palca, od dołu skok; ląduje, staje prosto i wraca do kształtu. ---
  for (const [label, side] of [['z lewej', 1], ['z prawej', -1], ['od dołu', 0]]) {
    const rig = createRig(description);
    const room = roomOf(description, 4);
    rig.setBounds(room.minX, room.minY, room.maxX, room.maxY);
    for (let frame = 0; frame < 60; frame += 1) rig.update(FRAME_MS);
    const { positions, count } = rig.chain;
    const middleY = () => positions.reduce((sum, value, i) => (i % 2 === 1 ? sum + value / count : sum), 0);
    const [x, y] = edgeInk(rig, side);
    const [fromX, fromY] = [rig.place.x(), middleY()];
    const reach = LIMITS.pokeSlopAxes * axisLength;
    const hit = rig.poke(x - (side * reach) / 2, side === 0 ? y + reach / 2 : y, reach, 'push');
    let [high, air, flight] = [0, 0, 0];
    const run = follow(rig, description, 480);
    run.each(() => {
      high = Math.max(high, (fromY - middleY()) / size);
      air = rig.place.standing() ? 0 : air + FRAME_MS / 1000;
      flight = Math.max(flight, air);
    });
    const travel = (rig.place.x() - fromX) / size;
    const wayOk = side === 0 ? high >= LIMITS.jumpHeightMin && high <= LIMITS.jumpHeightMax : side * travel >= LIMITS.throwTravelMin && side * travel <= LIMITS.throwTravelMax;
    check(
      `rzut ${label}`,
      name,
      hit && run.finite() && wayOk && flight < LIMITS.flightSeconds && run.worstInk() < LIMITS.inkStretchMax && run.settled() < LIMITS.settleSeconds,
      `droga ${travel.toFixed(2)} i wysokość ${high.toFixed(2)} wielkości, lot ${flight.toFixed(1)} s, zgięcie ${degrees(run.bend())}°, tusz ×${run.worstInk().toFixed(2)}, stoi prosto po ${seconds(run.settled())} s`,
    );
  }

  // --- Energia (D-32): stukany od dołu 20 razy na sekundę nie wisi w powietrzu. ---
  {
    const rig = createRig(description);
    const room = roomOf(description, 4);
    rig.setBounds(room.minX, room.minY, room.maxX, room.maxY);
    let [air, flight] = [0, 0];
    for (let frame = 0; frame < 900; frame += 1) {
      if (frame % 3 === 0) {
        rig.pose();
        const [x, y] = edgeInk(rig, 0);
        rig.poke(x, y, LIMITS.pokeSlopAxes * axisLength, 'push');
      }
      rig.update(FRAME_MS);
      air = rig.place.standing() ? 0 : air + FRAME_MS / 1000;
      flight = Math.max(flight, air);
    }
    check('skok od dołu: limit energii', name, flight < LIMITS.hoverSeconds, `najdłuższy lot ${flight.toFixed(1)} s w 15 s stukania`);
  }

  // --- Brzeg sceny: seria rzucających stuknięć prosto w ścianę, podłogę i sufit. ---
  {
    const wall = wallSeries(description, drawing, 1);
    check(
      'brzeg sceny: seria rzutów w ścianę',
      name,
      wall.finite && wall.overshoot <= LIMITS.wallOvershootAxes && wall.worstInk < LIMITS.inkStretchMax,
      `tusz za sceną najwyżej ${percent(wall.overshoot, 1)} osi${wall.worstWall ? ` (${wall.worstWall})` : ''}, zgięcie ${degrees(wall.bend)}°, tusz ×${wall.worstInk.toFixed(2)}`,
    );
    const heavy = wallSeries(description, drawing, HEAVY_GIRTH);
    check(
      `${HEAVY_LABEL}: brzeg sceny`,
      name,
      heavy.finite && heavy.overshoot <= LIMITS.wallOvershootAxes && heavy.worstInk < LIMITS.inkStretchMax,
      `tusz za sceną najwyżej ${percent(heavy.overshoot, 1)} osi (ciało z rysunku ${percent(wall.overshoot, 1)}), zgięcie ${degrees(heavy.bend)}°, tusz ×${heavy.worstInk.toFixed(2)}`,
    );
  }

  // --- Oczy w rzucie: wzrok w stronę lotu. ---
  {
    const rig = createRig(description);
    const room = roomOf(description, 4);
    rig.setBounds(room.minX, room.minY, room.maxX, room.maxY);
    const eyes = createEyes(description, rig, CREATURE_CONFIG, { random: () => 0.999, gazeRandom: () => 0.999 });
    for (let frame = 0; frame < 60; frame += 1) {
      rig.update(FRAME_MS);
      eyes.update(rig.time());
    }
    rig.pose();
    const [x, y] = edgeInk(rig, 1);
    const reach = LIMITS.pokeSlopAxes * axisLength;
    rig.poke(x - reach / 2, y, reach, 'push');
    let along = 0;
    for (let frame = 0; frame < 60; frame += 1) {
      rig.update(FRAME_MS);
      rig.pose();
      eyes.update(rig.time());
      along = Math.max(along, eyes.gazeX());
    }
    check('rzut: oczy', name, along >= LIMITS.glideGazeMin, `wzrok w stronę lotu do ${percent(along, 0)} pełnego wychylenia`);
  }

  if (name === 'stres') continue; // dziesięć minut i zgięcia na 20 000 punktów niczego nie dodają

  // --- Brak eksplozji energii: 10 minut z kopnięciem co 8 s; energia mierzona tuż przed kopnięciem. ---
  {
    let restEnergy = 0;
    const quiet = createRig(description);
    for (let frame = 0; frame < 3600; frame += 1) {
      quiet.update(FRAME_MS);
      if (frame > 120) restEnergy = Math.max(restEnergy, bodyState(quiet, axisLength).energy);
    }
    const rig = createRig(description);
    const random = seeded(5);
    let beforeKick = 0;
    let finite = true;
    for (let frame = 0; frame < 36000; frame += 1) {
      if (frame % 480 === 0) {
        if (frame > 0) beforeKick = Math.max(beforeKick, bodyState(rig, axisLength).energy);
        const node = Math.floor(random() * rig.chain.count);
        rig.chain.velocities[2 * node] += (random() - 0.5) * 2 * topSpeed(description);
        rig.chain.velocities[2 * node + 1] += (random() - 0.5) * 2 * topSpeed(description);
      }
      rig.update(FRAME_MS);
      if (!bodyState(rig, axisLength).finite) finite = false;
    }
    check(
      'brak eksplozji energii',
      name,
      finite && beforeKick <= restEnergy * LIMITS.energyBeforeKick,
      `energia tuż przed kolejnym kopnięciem najwyżej ${(beforeKick / restEnergy).toFixed(2)}× energii spoczynku (75 kopnięć w 10 min)`,
    );
  }

  // --- Kształt zachowany przy skręcaniu: czyste zgięcie pozy o 60° i 120°, punkty daleko od osi. ---
  {
    const rig = createRig(description);
    const { chain } = rig;
    const segmentLength = axisLength / (chain.count - 1);
    const probe = { x: 0, y: 0 };
    const offset = 0.25 * axisLength;
    let jump = 0;
    let reversals = 0;
    for (const totalDegrees of [60, 120]) {
      const turn = ((totalDegrees / 180) * Math.PI) / (chain.count - 2);
      let x = chain.restPose[0];
      let y = chain.restPose[1];
      let angle = Math.atan2(description.axis.dirY, description.axis.dirX);
      for (let i = 1; i < chain.count; i += 1) {
        x += Math.cos(angle) * segmentLength;
        y += Math.sin(angle) * segmentLength;
        chain.positions[2 * i] = x;
        chain.positions[2 * i + 1] = y;
        angle += turn;
      }
      for (let node = 1; node < chain.count - 1; node += 1) {
        const s = node / (chain.count - 1);
        rig.locate(s - 1e-6, offset, probe);
        const beforeX = probe.x;
        const beforeY = probe.y;
        rig.locate(s + 1e-6, offset, probe);
        jump = Math.max(jump, Math.hypot(probe.x - beforeX, probe.y - beforeY) / axisLength);
      }
      if (totalDegrees !== 60) continue;
      // Przy zgięciu 60° tusz po obu stronach osi nie zawraca (przy 120° szerokie ciało ma prawo się fałdować).
      for (const side of [-1, 1]) {
        let previousX = 0;
        let previousY = 0;
        let stepX = 0;
        let stepY = 0;
        for (let i = 0; i <= 400; i += 1) {
          rig.locate(i / 400, side * offset, probe);
          if (i > 1 && (probe.x - previousX) * stepX + (probe.y - previousY) * stepY < 0) reversals += 1;
          stepX = probe.x - previousX;
          stepY = probe.y - previousY;
          previousX = probe.x;
          previousY = probe.y;
        }
      }
    }
    check(
      'kształt zachowany przy skręcaniu',
      name,
      jump < LIMITS.bendJump && reversals === 0,
      `skok pozy przy węźle ${(jump * 100).toExponential(1)}% osi, zawrócenia tuszu przy 60°: ${reversals}`,
    );
  }

  const startle = CREATURE_CONFIG.blinking.startleAccelAxes;

  // --- Zachowania (E6-01): przełączenie trybu w ruchu — bez skoku pozy, zmiana rozłożona na przejście. ---
  {
    let jump = 0; // rozjazd w pierwszej klatce między trybami o stałych poziomach
    let instantJump = Infinity; // to samo przy przełączeniu natychmiastowym — dowód, że pomiar widzi skok
    let pulse = 0; // wyjście z trybu pulsującego: rozjazd w pierwszej klatce jako ułamek kroku bliźniaka
    let spread = 0; // przejście poziomów: najszybsza klatka jako ułamek całej zmiany
    let finite = true;
    const errors = [];
    for (const [from, to] of [
      ['idle', 'puff'],
      ['puff', 'idle'],
      ['puff', 'roam'],
      ['roam', 'idle'],
      ['idle', 'wiggle'],
      ['puff', 'wiggle'],
      ['wiggle', 'roam'],
      ['wiggle', 'idle'],
      // Każdy tryb z rejestru: wejście z trybu o stałych poziomach i z tańca, wyjście do spoczynku.
      ...REGISTRY_MODES.flatMap((mode) => [
        ['idle', mode],
        ['puff', mode],
        ['wiggle', mode],
        [mode, 'idle'],
      ]),
    ]) {
      const smooth = switchInMotion(description, drawing, CREATURE_CONFIG, from, to, 60);
      if (!smooth.finite) finite = false;
      errors.push(...smooth.errors);
      // Wyjście z trybu, którego poziomy mogą zmieniać się w każdym kroku: poza ciągła, ale ruch
      // tego kroku zamiera w migawce — miarą jest krok klatki bliźniaka.
      if (from === 'wiggle' || REGISTRY_MODES.includes(from)) {
        pulse = Math.max(pulse, smooth.first / smooth.twinStep);
        continue;
      }
      jump = Math.max(jump, smooth.first);
      // Same poziomy i grubość, bez sił: cała zmiana to skok przełączenia natychmiastowego.
      if (to === 'puff' || (from === 'puff' && to === 'idle')) {
        const instant = switchInMotion(description, drawing, INSTANT_SWITCH, from, to, 1);
        instantJump = Math.min(instantJump, instant.first);
        spread = Math.max(spread, smooth.growth / instant.first);
      }
    }
    check(
      'zachowania: przełączenie w ruchu',
      name,
      finite &&
        errors.length === 0 &&
        jump <= LIMITS.switchJump &&
        instantJump > LIMITS.switchJump &&
        pulse <= LIMITS.switchPulseShare &&
        spread <= LIMITS.switchSpread,
      `skok w chwili przełączenia ${percent(jump, 3)} osi (natychmiastowe: od ${percent(instantJump, 1)}), wyjście z pulsu ${pulse.toFixed(2)} kroku klatki, najszybsza klatka przejścia ${percent(spread, 1)} zmiany${errors.length ? `; BŁĘDY TRYBÓW: ${errors.length}, pierwszy — ${errors[0]}` : ''}`,
    );
  }

  // --- Zachowania (E6-01): szybkie wielokrotne przełączanie — 20 s losowych trybów co 0,1–0,6 s ze stuknięciami. ---
  {
    const scene = hostScene(description, drawing);
    const creature = behaving(description, drawing, CREATURE_CONFIG, 31, scene);
    const { rig, manager, errors } = creature;
    const record = recording(creature, description, scene);
    const random = seeded(41);
    let nextSwitch = 30;
    let switches = 0;
    let pokes = 0;
    for (let frame = 0; frame < 1200; frame += 1) {
      if (frame >= nextSwitch) {
        // Liczymy tylko prawdziwe zmiany: wybór trybu, który już trwa, niczego nie przełącza.
        const before = manager.current();
        manager.select(ALL_BEHAVIORS[Math.floor(random() * ALL_BEHAVIORS.length)].name);
        if (manager.current() !== before) switches += 1;
        nextSwitch = frame + 6 + Math.floor(random() * 30);
      }
      if (frame % 40 === 20) {
        const stroke = rig.strokes[Math.floor(random() * rig.strokes.length)].points;
        const point = 2 * Math.floor((random() * stroke.length) / 2);
        const mode = Math.floor(frame / 40) % 2 === 0 ? 'spring' : 'push';
        if (rig.poke(stroke[point], stroke[point + 1], LIMITS.pokeSlopAxes * axisLength, mode)) pokes += 1;
      }
      record.frame();
    }
    manager.select('idle');
    const calm = settling();
    for (let frame = 0; frame < 480; frame += 1) {
      creature.frame();
      calm.watch(isSettled(rig, bodyState(rig, axisLength)));
    }
    const { controls } = rig;
    const rest = controls.sway === 1 && controls.breath === 1 && controls.girth.every((value) => value === 1);
    const { seen } = record;
    check(
      'zachowania: szybkie przełączanie',
      name,
      seen.finite &&
        errors.length === 0 &&
        seen.overshoot <= LIMITS.switchOvershootAxes &&
        seen.worstInk < LIMITS.inkStretchMax &&
        calm.after() < LIMITS.settleSeconds &&
        rest,
      `przełączeń ${switches}, stuknięć ${pokes}; zgięcie ${degrees(seen.bend)}°, tusz ×${seen.worstInk.toFixed(2)}, za sceną ${percent(seen.overshoot, 1)} osi, stoi prosto po ${seconds(calm.after())} s, pokrętła spoczynku ${rest ? 'dokładnie 1' : 'ZŁE'}${badModes(errors)}`,
    );
  }

  // --- Odkrywca (E6-02, E12-06): minuta zwiedzania — wyprawy i podskoki, ściany, kształt, gładkość, marsz bez odruchu. ---
  {
    const scene = hostScene(description, drawing);
    const creature = behaving(description, drawing, CREATURE_CONFIG, 51, scene);
    const { rig, manager, errors } = creature;
    for (let frame = 0; frame < 180; frame += 1) creature.frame();
    manager.select('explorer');
    const record = recording(creature, description, scene);
    for (let frame = 0; frame < 3600; frame += 1) record.frame();
    const { seen } = record;
    const { low, high } = rig.place.limits;
    const visited = (seen.east - seen.west) / axisLength;
    const room = (high - low) / axisLength;
    // Połowa zakresu, ale nie więcej niż kilka osi: maleńki stworek w wielkiej scenie nie obejdzie jej w minutę.
    const needed = Math.min(LIMITS.explorerCoverage * room, LIMITS.explorerCoverageAxes);
    manager.select('idle');
    const settled = waitForRest(creature, axisLength, 8);
    const jolt = record.jolt();
    check(
      'odkrywca: zwiedzanie sceny',
      name,
      seen.finite &&
        errors.length === 0 &&
        seen.stops >= LIMITS.explorerTripsMin &&
        visited >= needed &&
        seen.margin >= LIMITS.explorerMargin &&
        seen.overshoot <= LIMITS.explorerOvershootAxes &&
        seen.worstInk < LIMITS.explorerInkMax &&
        seen.step <= LIMITS.explorerFrameStep &&
        seen.flight < LIMITS.explorerFlightSeconds &&
        jolt <= startle &&
        settled < LIMITS.settleSeconds,
      `postojów ${seen.stops}, skoków ${seen.jumps} (najdłuższy lot ${seen.flight.toFixed(1)} s), droga ${seen.path.toFixed(1)} osi, zwiedzone ${visited.toFixed(2)} z ${room.toFixed(2)} osi, tusz od ścian co najmniej ${seen.margin.toFixed(2)} osi, tusz za sceną ${percent(seen.overshoot, 1)} osi; tusz ×${seen.worstInk.toFixed(2)}, krok klatki ${percent(seen.step, 2)} osi, szarpnięcie głowy w marszu ${jolt.toFixed(1)} osi/s² (odruch od ${startle}), staje po ${seconds(settled)} s${badModes(errors)}`,
    );
  }

  /** Rzut w marszu: rozpędzonego stworka szturcha od strony `side` (1 — z lewej, −1 — z prawej); wynik — prędkość marszu, trafienie, droga od palca i czas do lądowania. */
  const throwWalking = (creature, side = 1) => {
    const { rig } = creature;
    const speedOf = () => Math.abs(rig.place.speed()) / axisLength;
    for (let frame = 0; frame < 1800 && !(speedOf() >= LIMITS.explorerWalkSpeed && rig.place.standing()); frame += 1) creature.frame();
    const walking = speedOf();
    const from = rig.place.x();
    const [x, y] = edgeInk(rig, side);
    const reach = LIMITS.pokeSlopAxes * axisLength;
    const hit = rig.poke(x - (side * reach) / 2, y, reach, 'push');
    let landing = 0;
    for (; landing < 480 && rig.place.thrown(); landing += 1) creature.frame();
    return { walking, hit, away: (side * (rig.place.x() - from)) / size, landed: rig.place.thrown() ? Infinity : landing / 60 };
  };
  const thrownOk = ({ walking, hit, away, landed }) => walking >= LIMITS.explorerWalkSpeed && hit && away >= LIMITS.walkThrowMin && landed < LIMITS.settleSeconds;
  const thrownText = ({ walking, hit, away, landed }) =>
    `marsz ${walking.toFixed(2)} osi/s, stuknięcie ${hit ? 'trafione' : 'CHYBIONE'}, odleciał od palca o ${away.toFixed(2)} wielkości, stanął po ${seconds(landed)} s`;

  // --- Odkrywca (E6-02): rzut w marszu — leci od palca, ląduje, odpoczywa i zwiedza dalej. ---
  {
    const scene = hostScene(description, drawing);
    const creature = behaving(description, drawing, CREATURE_CONFIG, 53, scene);
    const { rig, manager, errors } = creature;
    for (let frame = 0; frame < 120; frame += 1) creature.frame();
    manager.select('explorer');
    const thrown = throwWalking(creature);
    let resumed = 0;
    for (; resumed < 900 && Math.abs(rig.place.speed()) < LIMITS.explorerWalkSpeed * axisLength; resumed += 1) creature.frame();
    check(
      'odkrywca: rzut w marszu',
      name,
      thrownOk(thrown) && resumed < 900 && resumed / 60 >= 0.8 * CREATURE_CONFIG.explorer.restMinS && errors.length === 0,
      `${thrownText(thrown)}, znów w drodze ${resumed < 900 ? `${(resumed / 60).toFixed(1)} s po lądowaniu` : 'NIE'}${badModes(errors)}`,
    );
  }

  // Podążanie (E6-03): środek osi stworka idzie w poziomie do wskazanego miejsca (follower.js); stoi, gdy punkt jest
  // najwyżej reach + start od niego.
  const midX = (description.axis.headX + description.axis.tailX) / 2;
  const { reachAxes, startAxes } = CREATURE_CONFIG.follower;
  const { edgeInsetAxes, arriveAxes } = CREATURE_CONFIG.walk;
  const nearAxes = reachAxes + startAxes + 2 * arriveAxes;
  const gapOf = (rig, x) => Math.abs(x - midX - rig.place.x()) / axisLength;
  /** Czy stworek stoi przy brzegu zakresu celów chodu: tam zostaje, gdy punkt leży dalej. */
  const atEdge = ({ place }) => {
    const edge = (edgeInsetAxes + 3 * arriveAxes) * axisLength;
    return place.x() <= place.limits.low + edge || place.x() >= place.limits.high - edge;
  };

  // --- Podążanie (E6-03): minuta kursora po scenie — dojście, ściany, kształt, gładkość, wzrok na punkcie. ---
  {
    const scene = hostScene(description, drawing);
    const creature = behaving(description, drawing, CREATURE_CONFIG, 61, scene);
    const { rig, manager, errors, eyes } = creature;
    const random = seeded(71);
    for (let frame = 0; frame < 180; frame += 1) creature.frame();
    manager.select('follower');
    const record = recording(creature, description, scene);
    // Kursor hosta: sunie gładko (1–4 osi/s) w losowe miejsce sceny albo na stworka (jak przed stuknięciem) i stoi tam
    // 0,2–1,5 s; czasem schodzi ze sceny na 1–2 s i wraca gdzie indziej — wtedy stworek zawraca w pełnym marszu.
    let [cursorX, cursorY] = [(midX + scene.maxX) / 2, (scene.minY + scene.maxY) / 2];
    let [fromX, fromY, toX, toY] = [cursorX, cursorY, cursorX, cursorY];
    let live = true;
    let [moveFrames, moved, holdFrames, moves, leaves, onto, halts] = [0, 0, 0, 0, 0, 0, 0];
    let wasNear = false;
    for (let frame = 0; frame < 3600; frame += 1) {
      if (moved >= moveFrames && holdFrames <= 0) {
        const kind = random();
        moves += 1;
        if (kind < 0.12) {
          leaves += 1;
          live = false;
          cursorX = scene.minX + random() * (scene.maxX - scene.minX);
          cursorY = scene.minY + random() * (scene.maxY - scene.minY);
          moveFrames = 0;
          holdFrames = 60 + Math.floor(random() * 60);
        } else {
          live = true;
          [fromX, fromY] = [cursorX, cursorY];
          if (kind < 0.32) {
            onto += 1;
            toX = midX + rig.place.x() + (random() - 0.5) * 0.3 * axisLength;
            toY = rig.chain.positions[1];
          } else {
            toX = scene.minX + random() * (scene.maxX - scene.minX);
            toY = scene.minY + random() * (scene.maxY - scene.minY);
          }
          const handSpeed = (1 + 3 * random()) * axisLength;
          moveFrames = Math.max(1, Math.round((Math.hypot(toX - fromX, toY - fromY) / handSpeed) * 60));
          holdFrames = 12 + Math.floor(random() * 78);
        }
        moved = 0;
      }
      if (moved < moveFrames) {
        moved += 1;
        const f = moved / moveFrames;
        const ease = f * f * (3 - 2 * f);
        cursorX = fromX + (toX - fromX) * ease;
        cursorY = fromY + (toY - fromY) * ease;
      } else {
        holdFrames -= 1;
      }
      manager.input('point', live ? { x: cursorX, y: cursorY } : null);
      // Kursor wszedł na stworka idącego w marszu — stworek staje od razu.
      const near = live && gapOf(rig, cursorX) <= reachAxes && Math.abs(rig.place.speed()) >= LIMITS.explorerWalkSpeed * axisLength;
      if (near && !wasNear) halts += 1;
      wasNear = near;
      record.frame();
    }
    const { seen } = record;
    // Na koniec kursor staje po drugiej stronie zakresu: stworek dochodzi i patrzy na kursor.
    const { low, high } = rig.place.limits;
    const endX = midX + (rig.place.x() > (low + high) / 2 ? low + 0.1 * (high - low) : high - 0.1 * (high - low));
    const endY = (scene.minY + scene.maxY) / 2;
    manager.input('point', { x: endX, y: endY });
    const caught = waitForRest(creature, axisLength, LIMITS.followerCatchUpS);
    const endGap = gapOf(rig, endX);
    const arrived = caught < Infinity && (endGap <= nearAxes || atEdge(rig));
    const gaze = gazeError(rig, eyes, axisLength, endX, endY);
    const jolt = record.jolt();
    check(
      'podążanie: kursor po scenie',
      name,
      seen.finite &&
        errors.length === 0 &&
        seen.margin >= LIMITS.explorerMargin &&
        seen.overshoot <= LIMITS.explorerOvershootAxes &&
        seen.worstInk < LIMITS.inkStretchNoticeable &&
        seen.step <= LIMITS.followerFrameStep &&
        seen.jumps === 0 &&
        jolt <= LIMITS.followerJoltShare * startle &&
        arrived &&
        gaze <= LIMITS.followerGazeError,
      `ruchów kursora ${moves} (na stworka ${onto}, poza scenę ${leaves}), postojów ${seen.stops}, zatrzymań na kursorze ${halts}, droga ${seen.path.toFixed(1)} osi, tusz od ścian co najmniej ${seen.margin.toFixed(2)} osi, tusz za sceną ${percent(seen.overshoot, 1)} osi; tusz ×${seen.worstInk.toFixed(2)}, krok klatki ${percent(seen.step, 2)} osi, szarpnięcie głowy ${jolt.toFixed(1)} osi/s² (odruch od ${startle}), oderwań ${seen.jumps}; dojście ${arrived ? `po ${caught.toFixed(1)} s` : 'NIE'}, ${endGap.toFixed(2)} osi od kursora, wzrok ±${gaze.toFixed(3)}${badModes(errors)}`,
    );
  }

  // --- Podążanie (E6-03): punkt za sceną — stworek idzie, ile może, staje przy brzegu zakresu i stamtąd patrzy. ---
  {
    const scene = hostScene(description, drawing);
    const creature = behaving(description, drawing, CREATURE_CONFIG, 63, scene);
    const { rig, manager, errors, eyes } = creature;
    for (let frame = 0; frame < 180; frame += 1) creature.frame();
    manager.select('follower');
    // Punkty 2 osie za sceną: za prawą i lewą ścianą i nad prawym rogiem; po dojściu jeszcze 3 s — bez dreptania.
    const outside = 2 * axisLength;
    const middleY = (scene.minY + scene.maxY) / 2;
    let [nearest, farthest, slowest, shift, overshoot, gaze] = [Infinity, 0, 0, 0, 0, 0];
    for (const [x, y] of [
      [scene.maxX + outside, middleY],
      [scene.minX - outside, middleY],
      [scene.maxX + outside, scene.minY - outside],
    ]) {
      manager.input('point', { x, y });
      slowest = Math.max(slowest, waitForRest(creature, axisLength, LIMITS.followerCatchUpS));
      const { low, high } = rig.place.limits;
      const edge = (x > midX ? high - rig.place.x() : rig.place.x() - low) / axisLength;
      nearest = Math.min(nearest, edge);
      farthest = Math.max(farthest, edge);
      const stood = rig.place.x();
      for (let frame = 0; frame < 180; frame += 1) {
        creature.frame();
        overshoot = Math.max(overshoot, inkOutside(rig, scene, axisLength));
        shift = Math.max(shift, Math.abs(rig.place.x() - stood) / axisLength);
      }
      gaze = Math.max(gaze, gazeError(rig, eyes, axisLength, x, y));
    }
    check(
      'podążanie: punkt za sceną',
      name,
      errors.length === 0 &&
        slowest < Infinity &&
        nearest >= LIMITS.explorerMargin &&
        farthest <= LIMITS.followerEdgeAxes &&
        shift <= LIMITS.followerShift &&
        overshoot <= LIMITS.explorerOvershootAxes &&
        gaze <= LIMITS.followerGazeError,
      `3 punkty 2 osie za sceną: staje ${nearest.toFixed(2)}–${farthest.toFixed(2)} osi od granicy zakresu (odstęp celu ${edgeInsetAxes}), najdłużej po ${seconds(slowest)} s, potem rusza się o ${percent(shift, 1)} osi, tusz za sceną ${percent(overshoot, 1)} osi, wzrok ±${gaze.toFixed(3)}${badModes(errors)}`,
    );
  }

  // --- Podążanie (E6-03): rzut w marszu — leci od palca, ląduje i od razu znów idzie za punktem. ---
  {
    const scene = hostScene(description, drawing);
    const creature = behaving(description, drawing, CREATURE_CONFIG, 65, scene);
    const { rig, manager, errors, eyes } = creature;
    for (let frame = 0; frame < 180; frame += 1) creature.frame();
    manager.select('follower');
    // Punkt przy dalszej ścianie, w scenie: rzut od jego strony odrzuca stworka z powrotem.
    const side = rig.place.limits.high > -rig.place.limits.low ? -1 : 1;
    const pointX = side > 0 ? scene.minX + 0.05 * axisLength : scene.maxX - 0.05 * axisLength;
    const pointY = (scene.minY + scene.maxY) / 2;
    manager.input('point', { x: pointX, y: pointY });
    const thrown = throwWalking(creature, side);
    const stopGap = gapOf(rig, pointX);
    const mustGo = stopGap > reachAxes + startAxes && !atEdge(rig);
    let wait = 0;
    if (mustGo) for (; wait < 300 && Math.abs(rig.place.speed()) < LIMITS.explorerWalkSpeed * axisLength; wait += 1) creature.frame();
    const caught = waitForRest(creature, axisLength, LIMITS.followerCatchUpS);
    const endGap = gapOf(rig, pointX);
    const arrived = caught < Infinity && (endGap <= nearAxes || atEdge(rig));
    const gaze = gazeError(rig, eyes, axisLength, pointX, pointY);
    check(
      'podążanie: rzut w marszu',
      name,
      thrownOk(thrown) && wait / 60 < LIMITS.followerRestartS && arrived && gaze <= LIMITS.followerGazeError && errors.length === 0,
      `${thrownText(thrown)}, ${stopGap.toFixed(2)} osi od punktu, ${mustGo ? `rusza po ${(wait / 60).toFixed(1)} s` : 'przy punkcie albo przy ścianie'}, dojście ${arrived ? `po ${caught.toFixed(1)} s` : 'NIE'} (${endGap.toFixed(2)} osi od punktu), wzrok ±${gaze.toFixed(3)}${badModes(errors)}`,
    );
  }

  // Impreza (E6-04): zegar trybu rusza z jego wyborem, a po startBeats uderzeń taniec jest pełny.
  const party = CREATURE_CONFIG.party;
  const beatS = 60 / party.tempoBpm;
  const accentOf = (beat) => (beat % party.beatsPerBar === 0 ? party.accent : 1);
  /** Głowa względem drugiego końca ciała, w osiach: wzdłuż osi (ku ogonowi — przysiad) i w poprzek (wychylenie). */
  const headShift = ({ chain }) => {
    const { positions: p, restPose: r, count } = chain;
    const { dirX, dirY, normX, normY } = description.axis;
    const tail = 2 * count - 2;
    const dx = p[0] - p[tail] - r[0] + r[tail];
    const dy = p[1] - p[tail + 1] - r[1] + r[tail + 1];
    return [(dx * dirX + dy * dirY) / axisLength, (dx * normX + dy * normY) / axisLength];
  };
  /** Wychylenie w uderzeniach: postać może stać krzywo, więc liczy się od środka między kolejnymi uderzeniami. */
  const swings = (sides) => sides.slice(1).map((side, i) => (side - sides[i]) / 2);
  const alternates = (parts) => parts.every((value, i) => i === 0 || Math.sign(value) === -Math.sign(parts[i - 1]));

  // --- Impreza (E6-04): minuta tańca — w miejscu, kształt z zapasem, gładko, bez odruchu mrugania; takt i wzrok. ---
  {
    const scene = hostScene(description, drawing);
    const creature = behaving(description, drawing, CREATURE_CONFIG, 81, scene);
    const { rig, manager, errors, eyes } = creature;
    const { normX, normY } = description.axis;
    for (let frame = 0; frame < 180; frame += 1) creature.frame();
    manager.select('party');
    const start = rig.time();
    const home = rig.place.x();
    const record = recording(creature, description, scene);
    const beats = [];
    let nextBeat = party.startBeats;
    let last = null;
    let strayed = 0;
    const means = [0, 0, 0]; // średnie miejsce w kolejnych 20 s
    for (let frame = 0; frame < 3600; frame += 1) {
      record.frame();
      strayed = Math.max(strayed, Math.abs(rig.place.x() - home) / axisLength);
      means[Math.floor(frame / 1200)] += rig.place.x() / 1200 / axisLength;
      const [along, across] = headShift(rig);
      const now = {
        t: rig.time() - start,
        along,
        across,
        // Wzrok w poprzek osi jako ułamek pełnego wychylenia oka.
        gaze: eyes.gazeX() * normX + eyes.gazeY() * normY,
      };
      const at = nextBeat * beatS;
      if (last !== null && last.t < at && now.t >= at) {
        beats.push({ beat: nextBeat, ...(at - last.t < now.t - at ? last : now) });
        nextBeat += 1;
      }
      last = now;
    }
    const { seen } = record;
    const jolt = record.jolt();
    const drift = Math.abs(means[2] - means[1]);
    check(
      'impreza: minuta tańca',
      name,
      seen.finite &&
        errors.length === 0 &&
        strayed <= LIMITS.partyStrayed &&
        drift <= LIMITS.partyDrift &&
        seen.overshoot <= LIMITS.explorerOvershootAxes &&
        seen.worstInk < LIMITS.inkStretchNoticeable &&
        seen.step <= LIMITS.partyFrameStep &&
        jolt <= LIMITS.partyJoltShare * startle,
      `środek ciała do ${percent(strayed, 1)} osi od miejsca, wędrowanie ${percent(drift, 1)} osi na 20 s, tusz za sceną ${percent(seen.overshoot, 1)} osi; zgięcie ${degrees(seen.bend)}°, tusz ×${seen.worstInk.toFixed(2)}, krok klatki ${percent(seen.step, 2)} osi, szarpnięcie głowy ${jolt.toFixed(1)} osi/s² (odruch od ${startle})${badModes(errors)}`,
    );
    // Takt: przysiad na każdym uderzeniu (głębszy na akcencie), wychylenie na przemian, wzrok w jego stronę.
    const dips = beats.map(({ beat, along }) => along / (party.dipAxes * accentOf(beat)));
    const accented = Math.min(...beats.filter(({ beat }) => accentOf(beat) > 1).map(({ along }) => along));
    const plain = Math.max(...beats.filter(({ beat }) => accentOf(beat) === 1).map(({ along }) => along));
    const leans = swings(beats.map(({ across }) => across));
    // Przez pierwsze trzy takty postać dobiera jeszcze, ile dokłada tułowiem (party.bowLearn).
    const sizes = leans.slice(3 * party.beatsPerBar).map((lean) => Math.abs(lean) / party.leanAxes);
    const alternate = alternates(leans);
    const gazeLow = Math.min(...leans.map((lean, i) => beats[i + 1].gaze * Math.sign(lean)));
    check(
      'impreza: takt i wzrok',
      name,
      beats.length >= 100 &&
        Math.min(...dips) >= LIMITS.partyDipShare &&
        accented >= LIMITS.partyAccentRatio * plain &&
        Math.min(...sizes) >= LIMITS.partyLeanMin &&
        Math.max(...sizes) <= LIMITS.partyLeanMax &&
        alternate &&
        gazeLow >= LIMITS.partyGazeMin,
      `uderzeń ${beats.length}: przysiad ${Math.min(...dips).toFixed(2)}–${Math.max(...dips).toFixed(2)} zadanego, na akcencie ${(accented / plain).toFixed(2)}× najgłębszego zwykłego; wychylenie ${Math.min(...sizes).toFixed(2)}–${Math.max(...sizes).toFixed(2)} zadanego, ${alternate ? 'na przemian' : 'NIE NA PRZEMIAN'}; wzrok w stronę wychylenia od ${gazeLow.toFixed(2)} pełnego`,
    );
  }

  // --- Impreza (E6-04): rzut w tańcu — leci od palca, ląduje i tańczy dalej w nowym miejscu, w tym samym takcie. ---
  {
    const scene = hostScene(description, drawing);
    const creature = behaving(description, drawing, CREATURE_CONFIG, 83, scene);
    const { rig, manager, errors } = creature;
    for (let frame = 0; frame < 180; frame += 1) creature.frame();
    manager.select('party');
    const start = rig.time();
    while (rig.time() - start < (party.startBeats + 1.5) * beatS) creature.frame();
    const from = rig.place.x();
    const [x, y] = edgeInk(rig, 1);
    const reach = LIMITS.pokeSlopAxes * axisLength;
    const hit = rig.poke(x - reach / 2, y, reach, 'push');
    const record = recording(creature, description, scene);
    let landing = 0;
    for (; landing < 480 && rig.place.thrown(); landing += 1) record.frame();
    const away = (rig.place.x() - from) / size;
    // Trzy uderzenia na uspokojenie, potem dwa takty tańca wokół nowego miejsca.
    const settle = rig.time() + 3 * beatS;
    while (rig.time() < settle) record.frame();
    const placed = rig.place.x();
    let beat = Math.ceil((rig.time() - start) / beatS);
    const sides = [];
    let strayed = 0;
    for (let n = 0; n <= 2 * party.beatsPerBar; n += 1, beat += 1) {
      while (rig.time() - start + FRAME_MS / 2000 < beat * beatS) record.frame();
      sides.push(headShift(rig)[1]);
      strayed = Math.max(strayed, Math.abs(rig.place.x() - placed) / axisLength);
    }
    const leans = swings(sides);
    const sizes = leans.map((lean) => Math.abs(lean) / party.leanAxes);
    const alternate = alternates(leans);
    const { seen } = record;
    check(
      'impreza: rzut w tańcu',
      name,
      hit &&
        seen.finite &&
        errors.length === 0 &&
        away >= LIMITS.walkThrowMin &&
        landing / 60 < LIMITS.settleSeconds &&
        strayed <= LIMITS.partyStrayed &&
        Math.min(...sizes) >= LIMITS.partyLeanMin &&
        Math.max(...sizes) <= LIMITS.partyLeanMax &&
        alternate &&
        seen.worstInk < LIMITS.inkStretchMax,
      `stuknięcie ${hit ? 'trafione' : 'CHYBIONE'}, odleciał od palca o ${away.toFixed(2)} wielkości, stanął po ${(landing / 60).toFixed(1)} s; w nowym miejscu wychylenie ${Math.min(...sizes).toFixed(2)}–${Math.max(...sizes).toFixed(2)} zadanego, ${alternate ? 'na przemian' : 'NIE NA PRZEMIAN'}, środek ciała do ${percent(strayed, 1)} osi od niego; zgięcie ${degrees(seen.bend)}°, tusz ×${seen.worstInk.toFixed(2)}${badModes(errors)}`,
    );
  }

  // --- Impreza (E6-04): wyjście z tańca w ośmiu fazach uderzenia — powrót do spoczynku bez łamania tuszu i odruchu. ---
  {
    const scene = hostScene(description, drawing);
    let [bend, worstInk, jolt, settledWorst, finite] = [0, 0, 0, 0, true];
    const errors = [];
    for (let phase = 0; phase < 8; phase += 1) {
      const creature = behaving(description, drawing, CREATURE_CONFIG, 85, scene);
      const { rig, manager } = creature;
      for (let frame = 0; frame < 180; frame += 1) creature.frame();
      manager.select('party');
      const start = rig.time();
      while (rig.time() - start < (party.startBeats + 2 + phase / 8) * beatS) creature.frame();
      manager.select('idle');
      const record = recording(creature, description, scene);
      const calm = settling();
      for (let frame = 0; frame < 360; frame += 1) {
        const state = record.frame();
        calm.watch(isSettled(rig, state));
      }
      if (!record.seen.finite) finite = false;
      bend = Math.max(bend, record.seen.bend);
      worstInk = Math.max(worstInk, record.seen.worstInk);
      jolt = Math.max(jolt, record.jolt());
      settledWorst = Math.max(settledWorst, calm.after());
      errors.push(...creature.errors);
    }
    check(
      'impreza: wyjście z tańca',
      name,
      finite &&
        errors.length === 0 &&
        worstInk < LIMITS.inkStretchNoticeable &&
        jolt <= LIMITS.partyJoltShare * startle &&
        settledWorst < LIMITS.settleSeconds,
      `8 faz uderzenia: zgięcie do ${degrees(bend)}°, tusz ×${worstInk.toFixed(2)}, szarpnięcie głowy ${jolt.toFixed(1)} osi/s² (odruch od ${startle}), spokój po ${seconds(settledWorst)} s${badModes(errors)}`,
    );
  }

  // --- Wielkość (E8-05): największe powiększenie — kamera trzyma w scenie ramkę najgrubszego ciała z zapasem, więc
  // miejsca na ruch jest mało albo wcale. Ściany (rzuty — ciało z rysunku i najgrubsze, stuknięcia sprężyste —
  // najgrubsze), pół minuty odkrywcy i imprezy, kursor podążania daleko za rogiem sceny: tusz w scenie z progami dużej
  // sceny, bez błędów trybów. Rysunek, który w tej scenie nie urośnie (×1,00), sprawdzają grupy wyżej. ---
  for (const [screen, screenSize] of CAMERA_SCREENS) {
    const scene = hostScene(description, drawing, screenSize, true);
    if (scene.maxScale <= 1) {
      check('wielkość: największe powiększenie', `${name} ${screen}`, true, '×1,00 — rysunek nie urośnie w tej scenie, bez powiększenia');
      continue;
    }
    const wall = wallSeries(description, drawing, 1, scene);
    const heavy = wallSeries(description, drawing, HEAVY_GIRTH, scene);
    const spring = wallSeries(description, drawing, HEAVY_GIRTH, scene, 'spring');
    const placed = createRig(description);
    placed.setBounds(scene.minX, scene.minY, scene.maxX, scene.maxY);
    const { low, high, up } = placed.place.limits;
    let finite = wall.finite && heavy.finite && spring.finite;
    const errors = [];
    const modes = [];
    for (const [mode, frames, seed] of [
      ['explorer', 1800, 91],
      ['party', 1800, 93],
      ['follower', 900, 95],
    ]) {
      const creature = behaving(description, drawing, CREATURE_CONFIG, seed, scene);
      const { rig, manager } = creature;
      for (let frame = 0; frame < 180; frame += 1) creature.frame();
      manager.select(mode);
      if (mode === 'follower') manager.input('point', { x: scene.maxX + 2 * axisLength, y: scene.maxY + 2 * axisLength });
      let overshoot = 0;
      for (let frame = 0; frame < frames; frame += 1) {
        creature.frame();
        if (!bodyState(rig, axisLength).finite) finite = false;
        if (frame % 2 === 0) overshoot = Math.max(overshoot, inkOutside(rig, scene, axisLength));
      }
      errors.push(...creature.errors);
      modes.push({ mode, overshoot });
    }
    const calm = Math.max(...modes.map(({ overshoot }) => overshoot));
    check(
      'wielkość: największe powiększenie',
      `${name} ${screen}`,
      finite &&
        errors.length === 0 &&
        Math.max(wall.overshoot, heavy.overshoot, spring.overshoot) <= LIMITS.wallOvershootAxes &&
        Math.max(wall.worstInk, heavy.worstInk, spring.worstInk) < LIMITS.inkStretchMax &&
        calm <= LIMITS.explorerOvershootAxes,
      `×${scene.maxScale.toFixed(2)}, miejsca na boki ${((high - low) / axisLength).toFixed(2)} i nad głową ${(up / axisLength).toFixed(2)} osi; ściany: tusz za sceną ${percent(wall.overshoot, 1)} osi ${wall.worstWall} (najgrubsze ${percent(heavy.overshoot, 1)} ${heavy.worstWall}, sprężyste ${percent(spring.overshoot, 1)} ${spring.worstWall}); tryby: ${modes.map(({ mode, overshoot }) => `${mode} ${percent(overshoot, 1)}`).join(', ')}${badModes(errors)}`,
    );
  }
}

// --- Lustro u gościa (E6-06, D-02): cały łańcuch od silnika hosta do ekranu gościa. Host: 40 s trybów
// (odkrywca, podążanie, impreza, spoczynek) ze szturchnięciami, klatki 60 Hz. Poza z ostatniej narysowanej
// klatki co 66 ms z własnego zegara (jak setInterval w modes/play-mode.js — niezgrany z klatkami), przez JSON. Sieć:
// opóźnienie 40 ms z rozrzutem do 50 ms, co 5 s zator na 250 ms (Wi-Fi telefonu w oszczędzaniu energii),
// raz luka 1,5 s; dostawa w kolejności wysłania (kanał uporządkowany, K-2). Gość: zegar z innym zerem,
// ekran 90 Hz, bufor póz i ciało lustra. Wzorzec: tusz hosta z każdej klatki 60 Hz, interpolowany do
// chwili hosta, którą lustro w danej klatce pokazuje. ---
{
  const SECONDS = 40;
  const SEND_MS = 66;
  const GUEST_FRAME_MS = 1000 / 90;
  const GUEST_CLOCK = 123_456.7; // zegar gościa = zegar hosta + stała (strony mają różne zera)
  const GAP = [25_000, 26_500]; // długa luka: pozy wysłane w tym czasie dochodzą dopiero po niej
  const { clockSlew } = CREATURE_CONFIG.mirror;
  const modes = ['explorer', 'follower', 'party', 'idle'];
  for (const [name, drawing] of Object.entries(drawings)) {
    if (name === 'stres') continue; // limit K-1 — osobno: wydajność lustra niżej
    const description = parseDrawing(drawing);
    const axisLength = description.axis.length;
    const scene = hostScene(description, drawing);
    const frameRect = scene.frame;
    const host = behaving(description, drawing, CREATURE_CONFIG, 6060, scene);
    const { rig, eyes, manager } = host;
    const body = createMirrorBody(drawing, JSON.parse(JSON.stringify(skeletonOf(description))));
    const buffer = createPoseBuffer({ count: body.count, ...CREATURE_CONFIG.mirror });
    const network = seeded(31337);

    // Klatki hosta z ostatnich 4 s: czas i kopia tuszu — wzorzec dla lustra (opóźnienie z luką < 4 s).
    const HISTORY = 240;
    const inkSize = rig.strokes.reduce((sum, stroke) => sum + stroke.points.length, 0);
    const history = Array.from({ length: HISTORY }, () => ({ frame: -1, ink: new Float64Array(inkSize) }));
    const reference = new Float64Array(inkSize);

    const inFlight = [];
    let lastArrival = -Infinity;
    let lastSentTime = -Infinity;
    let nextSend = 0;
    let nextGuest = 5.3; // klatki gościa w czasie hosta (przesunięte względem klatek hosta)
    let invalid = 0;
    let previousShown = NaN;
    let worst = 0;
    let errorSum = 0;
    let errorCount = 0;
    let lagSum = 0;
    let lagCount = 0;
    let backward = 0;
    const jumps = [];
    let holdFrames = 0;
    let holds = 0;
    let holding = false;
    const delayFor = (sent) => {
      if (sent >= GAP[0] && sent < GAP[1]) return GAP[1] + 40 - sent;
      const phase = sent % 5000;
      if (phase >= 2000 && phase < 2250) return 2250 + 40 - phase;
      return 40 + network() * 50;
    };

    for (let f = 0; f <= SECONDS * 60; f += 1) {
      const hostTime = f * FRAME_MS;
      if (f % 600 === 0) manager.select(modes[(f / 600) % modes.length]);
      const t = f / 60;
      manager.input('point', {
        x: (scene.minX + scene.maxX) / 2 + 0.35 * (scene.maxX - scene.minX) * Math.cos(0.7 * t),
        y: (scene.minY + scene.maxY) / 2 + 0.35 * (scene.maxY - scene.minY) * Math.sin(0.9 * t),
      });
      if (f % 150 === 75) {
        const { positions } = rig.chain;
        rig.poke(positions[6] + 0.02 * axisLength, positions[7], 0.2 * axisLength, f % 300 === 75 ? 'spring' : 'push');
      }
      host.frame();
      const slot = history[f % HISTORY];
      slot.frame = f;
      let k = 0;
      for (const stroke of rig.strokes) for (let p = 0; p < stroke.points.length; p += 1) slot.ink[k++] = stroke.points[p];

      // Zegar wysyłki hosta: chwile w [ta klatka, następna) widzą tę klatkę jako ostatnią narysowaną;
      // ta sama klatka drugi raz nie wychodzi (stworek bez nowej klatki nie ma nowej pozy).
      while (nextSend < hostTime + FRAME_MS) {
        if (hostTime > lastSentTime) {
          const text = JSON.stringify(
            capturePose({
              time: hostTime,
              nodes: rig.nodes,
              widths: rig.widths,
              open: eyes.openness(),
              lookX: eyes.gazeX(),
              lookY: eyes.gazeY(),
              frame: frameRect,
            }),
          );
          lastArrival = Math.max(lastArrival, nextSend + delayFor(nextSend));
          inFlight.push({ arrival: lastArrival, text });
          lastSentTime = hostTime;
        }
        nextSend += SEND_MS;
      }

      // Klatki gościa do tej chwili hosta.
      while (nextGuest < hostTime + FRAME_MS) {
        const now = nextGuest + GUEST_CLOCK;
        while (inFlight.length > 0 && inFlight[0].arrival <= nextGuest) {
          const { arrival, text } = inFlight.shift();
          const pose = JSON.parse(text);
          if (isPose(pose, body.count)) buffer.push(pose, arrival + GUEST_CLOCK);
          else invalid += 1;
        }
        const sample = buffer.sample(now);
        if (sample !== null) {
          body.show(sample);
          // Wzorzec: tusz hosta w chwili sample.time — między dwiema sąsiednimi klatkami 60 Hz.
          const fa = Math.floor(sample.time / FRAME_MS + 1e-9);
          const a = history[fa % HISTORY];
          const b = history[(fa + 1) % HISTORY];
          if (a.frame === fa && b.frame === fa + 1) {
            const w = sample.time / FRAME_MS - fa;
            let frameWorst = 0;
            let i = 0;
            for (const stroke of body.strokes) {
              for (let p = 0; p < stroke.points.length; p += 1, i += 1) {
                reference[i] = a.ink[i] + (b.ink[i] - a.ink[i]) * w;
                frameWorst = Math.max(frameWorst, Math.abs(stroke.points[p] - reference[i]));
              }
            }
            worst = Math.max(worst, frameWorst / axisLength);
            errorSum += frameWorst / axisLength;
            errorCount += 1;
          }
        }
        // Płynność: chwila hosta widoczna w tej klatce gościa (klatka bez zmian — poprzednia).
        const visible = sample !== null ? sample.time : previousShown;
        if (!Number.isNaN(visible)) {
          if (!Number.isNaN(previousShown)) {
            const step = visible - previousShown;
            if (step < -1e-9) backward += 1;
            if (step > GUEST_FRAME_MS * (1 + clockSlew) + 1e-6) jumps.push(Math.round(nextGuest));
            if (step === 0 && visible > 0) {
              holdFrames += 1;
              if (!holding) holds += 1;
              holding = true;
            } else holding = false;
          }
          lagSum += nextGuest - visible;
          lagCount += 1;
          previousShown = visible;
        }
        nextGuest += GUEST_FRAME_MS;
      }
    }
    const lag = lagSum / lagCount;
    const mean = errorSum / errorCount;
    check(
      'lustro u gościa',
      name,
      invalid === 0 &&
        host.errors.length === 0 &&
        backward === 0 &&
        // Przeskok tylko po długiej luce (ponad resyncMs): lustro przechodzi wtedy do bieżącej chwili.
        jumps.every((at) => at >= GAP[1] && at <= GAP[1] + 500) &&
        worst <= LIMITS.mirrorInkWorstAxes &&
        mean <= LIMITS.mirrorInkMeanAxes &&
        lag <= LIMITS.mirrorLagMeanMs,
      `tusz od hosta: najwięcej ${percent(worst)} osi, średnio ${percent(mean, 3)}; opóźnienie średnio ${lag.toFixed(0)} ms; postoje: ${holds} (${(holdFrames * GUEST_FRAME_MS / 1000).toFixed(1)} s); przeskoki: ${jumps.length ? jumps.join(', ') + ' ms' : 'brak'}; cofnięcia: ${backward}${invalid ? `; BŁĘDNE POZY: ${invalid}` : ''}${host.errors.length ? `; BŁĘDY TRYBÓW: ${host.errors.length}` : ''}`,
    );
  }
}

// --- Lustro przy limicie K-1: ustawienie ciała z próbki bufora mieści się w budżecie klatki gościa. ---
{
  const description = parseDrawing(drawings.stres);
  const rig = createRig(description);
  for (let frame = 0; frame < 120; frame += 1) {
    rig.update(FRAME_MS);
    rig.pose();
  }
  const body = createMirrorBody(drawings.stres, skeletonOf(description));
  const sample = { nodes: rig.nodes, widths: rig.widths, open: 1, lookX: 0, lookY: 0 };
  const start = performance.now();
  for (let i = 0; i < 300; i += 1) body.show(sample);
  const perFrame = (performance.now() - start) / 300;
  check(
    'lustro u gościa',
    'stres: wydajność',
    perFrame < LIMITS.mirrorFrameMs,
    `ustawienie lustra ${perFrame.toFixed(2)} ms na klatkę przy 20 000 punktów (klatka 60 Hz to 16,7 ms)`,
  );
}

// --- Wydajność przy limitach K-1. ---
{
  const description = parseDrawing(drawings.stres);
  const rig = createRig(description);
  const start = performance.now();
  for (let frame = 0; frame < 600; frame += 1) {
    rig.update(FRAME_MS);
    rig.pose();
  }
  const perFrame = (performance.now() - start) / 600;
  check(
    'rysunki gęste i dużo kresek',
    'stres: wydajność',
    perFrame < LIMITS.frameBudgetMs,
    `fizyka i poza ${perFrame.toFixed(2)} ms na klatkę przy 20 000 punktów (klatka 60 Hz to 16,7 ms)`,
  );
}

// Wyniki grupami, w kolejności pierwszego wystąpienia grupy (sprawdzenia powstają rysunek po rysunku).
const groups = new Map();
for (const result of results) {
  if (!groups.has(result.group)) groups.set(result.group, []);
  groups.get(result.group).push(result);
}
let failed = 0;
for (const [group, checks] of groups) {
  console.log(`\n${group}`);
  for (const result of checks) {
    if (!result.ok) failed += 1;
    console.log(`  ${result.ok ? 'PASS' : 'FAIL'}  ${result.name.padEnd(18)} ${result.detail}`);
  }
}
console.log(`\nWYNIK: ${failed === 0 ? 'PASS' : 'FAIL'} — ${results.length - failed}/${results.length} sprawdzeń`);
process.exitCode = failed === 0 ? 0 : 1;
