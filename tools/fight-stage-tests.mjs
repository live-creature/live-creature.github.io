// Testy etapu walki (E12-04) na całych rysunkach zawodników: fizyka ciała w świecie walki, od pozy z rysunku po minutę
// spoczynku i dziesięć minut pchnięć. Etapy 13–18 dokładają tu sterowanie, starcie i balans.
// Po co osobne narzędzie obok testów jednostkowych: testy modułów sprawdzają pojedyncze reguły w ułamku sekundy
// symulacji, a pełzanie, narastanie energii i wstawanie z rzadkiej pozycji widać dopiero na długich przebiegach wielu
// różnych postaci. Uruchamiaj po zmianach we wspólnym silniku (creature/body.js, creature/physics/), w fight/ i w ich
// parametrach oraz na koniec etapu.
//
// Użycie (z folderu projektu):
//   node tools/fight-stage-tests.mjs            wynik PASS albo FAIL (kod wyjścia 1), ok. 8 min
//   node tools/fight-stage-tests.mjs cialo      tylko część: cialo — jeden zawodnik, starcie — zderzenia dwóch, walka —
//                                               ciosy i całe rundy ze skryptu, siec — co widzi gość na udawanych łączach,
//                                               mecze — 200 meczów botów, balans — turnieje typów postaci i proste taktyki
//                                               (te dwie same dzielą się na wątki), koszt — czas klatki. Części cialo,
//                                               starcie, walka i siec wolno puścić naraz w osobnych oknach, a koszt sam:
//                                               na zajętym komputerze pomiar czasu kłamie
//   node tools/fight-stage-tests.mjs walka 1/3  co trzecia postać (para, łącze) tej części, od pierwszej: trzy takie kawałki
//                                               puszczone naraz sprawdzają razem dokładnie to samo co cała część
//
// Losowość ma stałe ziarno, więc wyniki są powtarzalne. Długości i prędkości są w wielkościach postaci. Progi stoją
// w LIMITS z uzasadnieniem — zmiana progu wymaga tego samego co zmiana kodu: powodu i pomiaru.

import { CREATURE_CONFIG } from '../src/creature/creature-config.js';
import { createBot } from '../src/fight/bot.js';
import { FIGHT_CONFIG } from '../src/fight/fight-config.js';
import { createFightWorld } from '../src/fight/fight-world.js';
import { parseFighter } from '../src/fight/fighter-parser.js';
import { gravityOf } from '../src/fight/fighter-body.js';
import { createFighterSkin } from '../src/fight/fighter-skin.js';
import { factorOf } from '../src/fight/fighter-traits.js';
import { ROSTER_NAMES } from '../src/fight/roster-names.js';
import { rosterFighter } from '../src/fight/roster.js';
import { logger } from '../src/utils/logger.js';
import { BALANCE_DRAWINGS } from '../tests/unit/balance-drawings.js';
import { average, measureBody, seeded } from '../tests/unit/body-measure.js';
import { drawingOf, FIGHTER_DRAWINGS, line, LONG_NECK, oval } from '../src/fight/fighter-drawings.js';
import { measureShape } from '../tests/unit/fighter-shape-measure.js';
import { createBotView, createNetworkMatch } from '../tests/unit/network-match.js';
import { measureOverlap } from '../tests/unit/overlap-measure.js';
import { createScriptPlayer } from '../tests/unit/script-player.js';
import { TACTICS } from '../tests/unit/simple-tactics.js';
import { playMatches, READY } from './bot-matches.mjs';

const LIMITS = Object.freeze({
  // Kształt kolizji — koła węzłów i odcinki między nimi — względem tuszu w pozie z rysunku (E14-02), w wielkościach
  // postaci. Tusz poza kształtem: bez 3% długości kresek, które wystają najdalej (cienkie ozdoby — czułki smoka),
  // i w całości; kształt poza tuszem: koło w pustym miejscu; środek i promień największego koła głowy względem
  // narysowanego koła. Pomiar E14-02: tusz 0,1–1,9% (przysadzisty: narożniki dłoni i stóp z obrysu), z czułkami 7,3%;
  // kształt poza tuszem do 2,8%; głowy do 0,3% od środka. Przed dopasowaniem: tusz do 4,9%, kształt do 4,0%, głowy
  // na długich szyjach 2,5–4,9% od środka.
  shapeInk: 0.025,
  shapeDetail: 0.08,
  shapeAir: 0.035,
  headCenter: 0.01,
  headRadius: 0.015,
  // Szkielet w platformie: poniżej grubości kreski, więc niewidoczny. Rękę najlżejszej postaci (25 części) cięższy
  // przeciwnik wciska najwyżej na 0,4% przez dwa kroki, czyli o jedną trzecią piksela telefonu (pomiar E18-01).
  depth: 0.005,
  // Rozejście stawu w chwili najmocniejszego uderzenia: zwykłe postacie do 2,1%, postać z 25 częściami do 3,4% (pomiar
  // E12-04). Na rysunku to mgnienie oka; w spoczynku stawy muszą się schodzić — pilnuje tego restJoint.
  jointGap: 0.04,
  restJoint: 0.002,
  // Odcinek trzyma długość w paśmie ±5%; w najmocniejszych uderzeniach przez pojedynczy krok (8 ms) dochodzi do ±22%,
  // a ponad ±15% jest przez mniej niż 0,01% czasu (pomiar E12-05: 72 serie pchnięć).
  stretch: 0.25,
  // Spoczynek: najszybszy węzeł (wielkości/s) i droga środka masy przez minutę — mniej niż piksel na telefonie.
  restSpeed: 0.005,
  restDrift: 0.02,
  restDeformation: 0.01,
  // Smok ma ciężar na skraju łap i stoi pochylony o ok. 4°; więcej znaczyłoby, że równowaga nie wystarcza.
  restAngle: 0.1,
  // „Stoi”: przechył i odkształcenie, od których postać wygląda jak na rysunku.
  standAngle: 0.18,
  standDeformation: 0.04,
  // Czas wstania z każdej pozycji leżącej (pomiar E12-03: do 2,0 s) i po upadku z trzech wysokości, razem z lotem.
  riseS: 2.5,
  fallS: 5,
  // Energia: tłumienie i podłoże tylko ją zabierają; zapas na błąd zaokrągleń i chwilowy podział na ruch i sprężystość.
  energyGrowth: 1.01,
  // Najwyższe odbicie środka masy ponad wysokość w staniu po upadku: postać ląduje, a nie skacze jak piłka.
  bounce: 0.35,
  // Długa seria pchnięć: prędkość tuż przed kolejnym (5 s po poprzednim) — nic się nie kumuluje.
  speedBeforePush: 0.02,
  // Prędkość w trakcie: limit silnika z zapasem na poprawki położeń w jednym kroku.
  speed: 1.6 * CREATURE_CONFIG.body.maxSpeed,
  // Stuknięcie gracza (E13-01), krótkie i w pełni naładowane: wysokość skoku od dołu i długość susa z boku
  // (wielkości postaci), znos w bok przy skoku z miejsca i czas, po którym zawodnik znów stoi. Widełki: krótkie
  // stuknięcie to wyraźny ruch, a pełne nie wynosi nad kadr (2,6 wielkości nad platformą) ani za krawędź ze środka
  // platformy (też 2,6). Pomiar E13-01 na siedmiu postaciach: skok 25% i 89%, sus 28% i 108–116%, znos do 13%
  // (panda z nogą wysuniętą do przodu 21%), zawodnik stoi najdalej po 1,9 s.
  tapJump: [[0.15, 0.4], [0.6, 1.2]],
  tapHop: [[0.15, 0.5], [0.8, 1.4]],
  tapDrift: 0.25,
  tapS: 2.5,
  // Energia (E13-02): seria stuknięć od dołu — krótkich w trzech tempach oraz naładowanego z krótkim zaraz po nim —
  // nie trzyma zawodnika w powietrzu i nie wynosi jego środka masy nad kadr: kadr sięga 2,6 wielkości nad platformę
  // (D-42), a środek masy stojącego jest na ok. 0,5. Pomiar E18-02 (skoczność podzielona, patrz leapOf): najdłużej 1,82 s
  // w powietrzu i najwyżej 1,84 wielkości nad miejscem startu — skoczny odzyskuje energię szybciej, więc naładowane
  // stuknięcie trafia czasem w jego odbicie od platformy; reszta do 1,6. Energia ma przy tym spaść do zera — inaczej
  // seria niczego nie sprawdza.
  seriesFlightS: 2,
  seriesRise: 1.9,
  // Szarża (E13-03) z miejsca startu w stronę środka platformy, przy najkrótszym i pełnym naciągu: zasięg po
  // platformie (wielkości postaci) — pełna sięga dalej niż naładowane stuknięcie o co najmniej dashOverTap i nie
  // wynosi za drugą krawędź (3,9 od miejsca startu) — oraz wysokość pełnej szarży w górę: w kadrze. Pomiar E13-03
  // na siedmiu postaciach: po platformie 1,13–1,17 i 1,80–1,83 (naładowane stuknięcie 1,12–1,17), w górę 0,89.
  dashNear: [0.9, 1.4],
  dashFar: [1.5, 2.1],
  dashOverTap: 0.3,
  dashRise: [0.6, 1.1],
  // Zderzenia (E14-02): osie części dwóch zawodników nigdy się nie krzyżują, a kształty wchodzą w siebie najwyżej o tyle
  // (wielkości postaci) — przy szarżach, upuszczeniu na przeciwnika i w przepychance. Pomiar E14-02: do 0,5%.
  contactDepth: 0.015,
  // Gotowi w przepychance: szeroka hydra potrafi zaklinować się z pandą i wtedy kształty wchodzą w siebie głębiej — raz na
  // 13 prób po 45 s ponad 1,5%, najwyżej 2,0%, czyli dwa piksele telefonu. Pomiar E19-07 na 120 próbach, tak samo przed
  // zmianą krawędzi i po niej; inne pary (132 próby) wchodzą najwyżej na 0,6%.
  readyDepth: 0.025,
  // Zderzenie czołowe przy limicie prędkości silnika, trzy razy szybsze od szarży: tu wolno rozepchnąć staw i splątać
  // części, ale najwyżej na tyle sekund — potem ciała mają być rozplątane, całe i bez przybywania energii.
  tangledS: 0.6,
  // Bijatyka: mocny cios w głowę potrafi rozchylić staw szyi, a w szparę wchodzi część przeciwnika (contacts.js, „przez
  // staw”). Pomiar E18-02 na 300 przebiegach: raz na 250 minut, na 0,14 s razem z rozsunięciem kształtów. Dlatego para ma
  // na splątanie w całej bijatyce tyle sekund, a w próbach samych zderzeń — zwykłe szarże, upuszczenie, przepychanka — zero.
  brawlTangledS: 0.3,
  // Energia w takim zderzeniu: w jednym podkroku ciała zbliżają się o 32 jednostki, więc w chwili styku duży krok
  // potrafi ją na moment zawyżyć (o ponad 0,1% raz na 150 zderzeń, najwyżej o 1,2%; przy czterech podkrokach wcale —
  // pomiar E14-02). Po zderzeniu ma jej być wyraźnie mniej. Szarże trzymają zwykły próg energyGrowth.
  clashGrowth: 1.02,
  clashLeft: 0.95,
  // Walka (E14-04). Zamiana stron: te same zamiary w lustrzanym odbiciu dają po mirrorS sekundach te same ciosy i położenia
  // z dokładnością do mirrorGap wielkości postaci. Dłużej nie ma sensu porównywać: zderzenia są chaotyczne i różnica
  // zaokrągleń po 5–7 s rozdziela przebiegi (pomiar E14-04: po 2 s najwyżej 0,0001 wielkości przy postaci z 25 częściami, przy zwykłych poniżej miliardowej).
  mirrorS: 2,
  mirrorGap: 0.001,
  // W rundach dwóch jednakowych zawodników żadna strona nie wygrywa częściej, niż pozwala przypadek: 84 rundy, trzy
  // odchylenia to 16 punktów. Pomiar E14-04 na 336 rundach: lewa 173, prawa 158, remis 5.
  sideShare: [0.34, 0.66],
  // Energia ruchu i wysokości w bijatyce (wielkości²/s² na jednostkę masy obu): szarża naprzeciw szarży to 4,5, odrzut
  // i skok dokładają resztę. Wybuch poznaje się po wartości, której działania graczy nie mogą dać.
  brawlEnergy: 12,
  // Mecze botów (E16-02), w sekundach gry razem z odliczaniem i wynikami rund: środkowy czas i najdłuższy mecz. Pomiar
  // E16-02 na 200 meczach: 32–179 s, środkowy 57 s.
  matchMedianS: [40, 150],
  matchLongestS: 400,
  // Silniejszy poziom ma wygrywać wyraźnie częściej — pomiar E16-02: 77% i 73% z 60 meczów, a dwa odchylenia to
  // 11 punktów — a na równych poziomach strona areny nie może dawać przewagi: przy 80 meczach trzy odchylenia to 17.
  levelShare: 0.6,
  matchSideShare: [0.33, 0.67],
  // Balans (E18-02), w udziałach wygranych rund. Typ postaci: 160 rund na liczbę (każdy z każdym, z obu stron areny), jedno
  // odchylenie to 4 punkty. Pomiar: 33–63%, na arenie z D-42 30–67%; przed wyważeniem 10–89%. Prosta taktyka: 160 rund;
  // najlepsze — sama szarża i samo stukanie — biorą ok. połowy rund ze zwykłym botem. Wielkość: ten sam rysunek tak duży
  // jak największy gotowy zawodnik (hydra) przeciw standardowemu (D-40), 80 rund — te same widełki. Krawędź kończy co
  // piątą rundę zwykłych botów i co trzecią trudnych: ma się liczyć tak samo jak życie (D-26).
  typeShare: [0.25, 0.75],
  tacticShare: 0.65,
  // Taktyka ma przegrywać sama, a nie przez usterkę skryptu, który nią gra. Dlatego w każdej rundzie robi co najmniej tyle
  // razy to, na czym polega: połowa najmniejszej liczby z pomiaru (bloki 2,9, parowania 1,0, trafienia 9,5, 4,9, 2,8 i 3,6).
  tacticDeeds: Object.freeze({ block: ['blocked', 1.4], parry: ['parried', 0.5], mash: ['landed', 4.7], charge: ['landed', 2.4], fly: ['landed', 1.4], dash: ['landed', 1.8] }),
  edgeShare: [0.1, 0.5],
  // Koszt dwóch zawodników na klatkę 60 Hz na komputerze (ms). Telefon jest kilka razy wolniejszy, a w klatce 16,7 ms
  // musi się zmieścić jeszcze rysowanie i sieć: fizyka bierze więc najwyżej 1/8 klatki komputera, także przy największej
  // liczbie części. Przeliczenie kresek zależy od ilości tuszu, nie od fizyki; przy największym rysunku K-1 ma ten sam
  // budżet co stworek Zabawy (frameBudgetMs w creature-stage-tests.mjs), a limit tuszu zawodnika zmniejszy go w E15-03.
  physicsMs: 2,
  // W samym zwarciu trochę więcej: na mniejszej arenie z E16-08 dwie postacie z 25 częściami — najwięcej, ile można
  // narysować — stykają się w 200 miejscach naraz zamiast w 147 i kosztują 2,0–2,2 ms, a zwykłe nadal 0,2–1 ms.
  clashMs: 2.5,
  inkMs: 8,
});

const PARTS = ['cialo', 'starcie', 'walka', 'siec', 'mecze', 'balans', 'koszt'];
const [only, shard = '1/1'] = process.argv.slice(2);
const [piece, pieces] = shard.split('/').map(Number);
if (!(Number.isInteger(piece) && Number.isInteger(pieces) && piece >= 1 && piece <= pieces)) {
  console.error(`Zły kawałek „${shard}” — ma być numer/liczba, np. 1/3.`);
  process.exit(1);
}
if (only !== undefined && !PARTS.includes(only)) {
  console.error(`Nieznana część „${only}” — do wyboru: ${PARTS.join(', ')}; bez argumentu wszystkie.`);
  process.exit(1);
}
/** Lista dla części testów: pusta, gdy wybrano inną, a przy podziale na kawałki — tylko ten kawałek. */
const when = (part, list) => (only === undefined || only === part ? list.filter((_, i) => i % pieces === piece - 1) : []);

const FRAME_MS = 1000 / 60;
const STEP_MS = CREATURE_CONFIG.physics.stepMs;
const TURN = Math.PI / 180;
/** Ile dalej, wyżej i dłużej leci skrzydlaty (D-35): widełki ruchu są zmierzone na postaciach ze zwykłą grawitacją. */
const glideOf = (fighter) => FIGHT_CONFIG.motion.body.gravity / gravityOf(fighter);
/** Ile dalej i wyżej niesie stuknięcie: skoczny odbija się szybciej (E18-01), a droga rośnie z kwadratem prędkości. */
const leapOf = (fighter) => glideOf(fighter) * factorOf(fighter.traits, 'spring') ** 2;
/** Okno parowania tego zawodnika (s): zależy od jego wzroku (E18-01). */
const parryOf = ({ traits }) => FIGHT_CONFIG.controls.guard.parryS * factorOf(traits, 'parry');

// Rysunki z E11 i dwa skrajne: najwięcej części, jakie zawodnik może mieć, i najgęstszy rysunek z K-1.
const limbs = [];
for (let k = 0; k < 12; k += 1) limbs.push(['arm', line(500, 420 + k * 15, k % 2 === 0 ? 100 : 900, 300 + k * 45)]);
for (let k = 0; k < 11; k += 1) limbs.push(['leg', line(500, 760, 120 + k * 76, 1120)]);
const manyLimbs = drawingOf(['head', oval(500, 260, 85)], ['spine', line(500, 345, 500, 760)], ...limbs);
const dense = (() => {
  const strokes = FIGHTER_DRAWINGS.stickman.strokes.map(({ role, points }) => [role, points]);
  const total = () => strokes.reduce((sum, [, points]) => sum + points.length / 2, 0);
  for (let k = 0; total() < 19_500; k += 1) strokes.push(['head', oval(500, 260, 40 + (k % 45), 40 + ((k * 7) % 45))]);
  return drawingOf(...strokes);
})();
const fighters = Object.entries({ ...FIGHTER_DRAWINGS, dlugaSzyja: LONG_NECK, wieleKonczyn: manyLimbs, gesty: dense })
  .map(([name, drawing]) => [name, parseFighter(drawing)])
  .filter(([name, { fighter, problems }]) => {
    if (fighter === null && name !== 'detachedArm') throw new Error(`rysunek ${name} nie daje zawodnika: ${JSON.stringify(problems)}`);
    return fighter !== null;
  })
  .map(([name, { fighter }]) => [name, fighter]);
// Gotowi zawodnicy (E16-05): opis z danych, a nie z kresek z rolami.
for (const name of ROSTER_NAMES) fighters.push([`${READY}${name}`, rosterFighter(name)]);
const bodies = fighters.filter(([name]) => name !== 'gesty'); // gęsty ma szkielet patyczaka, różni się tylko kosztem skóry

const tapReach = new Map(); // najdalszy sus naładowanego stuknięcia każdej postaci — miara dla szarży
const results = [];
function check(group, name, ok, detail) {
  results.push({ group, name, ok, detail });
}
const percent = (value, digits = 1) => `${(100 * value).toFixed(digits)}%`;

/** Świat z jednym zawodnikiem na środku platformy i pomiary jego ciała. */
function enter(fighter) {
  const world = createFightWorld([fighter]);
  const [entry] = world.fighters;
  const { body } = entry;
  body.place(0, 0);
  const measure = measureBody(fighter, body);
  const { platform } = world.arena;
  const worst = { depth: 0, joint: 0, stretch: 0, speed: 0 };
  return {
    world,
    body,
    measure,
    isOut: entry.isOut,
    height: -measure.center()[1],
    worst,
    /** Krokuje świat i zbiera najgorsze wartości bezpieczników; watch dostaje numer kroku. */
    run(seconds, watch = () => {}) {
      const steps = Math.round((seconds * 1000) / STEP_MS);
      for (let step = 0; step < steps; step += 1) {
        world.update(STEP_MS);
        worst.depth = Math.max(worst.depth, measure.boneDepth(platform));
        worst.joint = Math.max(worst.joint, measure.jointGap());
        worst.stretch = Math.max(worst.stretch, measure.stretch());
        worst.speed = Math.max(worst.speed, measure.fastest());
        watch(step);
      }
    },
    standing: () => body.grounded() && Math.abs(body.angle()) < LIMITS.standAngle && measure.deformation() < LIMITS.standDeformation,
  };
}

/** Bezpieczniki: szkielet nad podłożem, stawy i odcinki w całości, prędkości w limicie. */
function checkSafety(group, name, { depth, joint, stretch, speed }) {
  const ok = depth < LIMITS.depth && joint < LIMITS.jointGap && stretch < LIMITS.stretch && speed < LIMITS.speed;
  const detail = `w platformie ${percent(depth, 2)}, staw ${percent(joint)}, odcinek ±${percent(stretch)}, najszybciej ${speed.toFixed(1)} wielkości/s`;
  check(group, name, ok, detail);
}

// Naprawa wartości nieskończonej zostawia ślad w dzienniku świata — w testach nie ma prawa się zdarzyć.
let repairs = 0;
const { warn } = logger;
logger.warn = (...args) => {
  repairs += 1;
  warn(...args);
};

// --- Kształt kolizji w pozie z rysunku: tusz w kołach, koła przy tuszu, koło głowy w środku narysowanej głowy. ---
// Narysowane koła głów: środek i promień w jednostkach kartki (src/fight/fighter-drawings.js). Przysadzisty ma głowę
// owalną, a gęsty — zamazaną kołami różnej wielkości, więc ich promień nie jest promieniem jednego koła.
const HEADS = {
  stickman: [[500, 260, 85]],
  squat: [[500, 400, NaN]],
  roundBody: [[500, 290, 95]],
  longArms: [[500, 300, 70]],
  noArms: [[500, 260, 85]],
  dragon: [[105, 460, 60], [290, 270, 62], [510, 330, 58]],
  fourArmsFourLegs: [[500, 230, 80]],
  dlugaSzyja: [[500, 310, 90]],
  wieleKonczyn: [[500, 260, 85]],
  gesty: [[500, 260, NaN]],
};
for (const [name, fighter] of when('cialo', fighters)) {
  // Skrzydła się nie zderzają, więc ich błona może wystawać poza kształt. U gotowych kształt ustawia mapa, a cienkich ozdób
  // (pióra, kolce, chusta) jest na obrazku więcej niż na rysunku palcem.
  const isReady = name.startsWith(READY);
  const shape = measureShape(isReady ? { ...fighter, chains: fighter.chains.map((chain) => (chain.role === 'wing' ? { ...chain, strokes: [] } : chain)) } : fighter);
  const main = shape.uncoveredBy(isReady ? 0.1 : 0.03);
  const { overshoot } = isReady ? measureShape(fighter) : shape;
  const scale = isReady ? 2 : 1;
  check('kształt kolizji', name, main < scale * LIMITS.shapeInk && (isReady || shape.uncovered < LIMITS.shapeDetail) && overshoot < scale * LIMITS.shapeAir, `tusz poza kształtem ${percent(main)} (z ozdobami ${percent(shape.uncovered)}), kształt poza tuszem ${percent(overshoot)}`);
  const circles = fighter.chains.map((chain, i) => (chain.role === 'head' ? shape.widest(i) : null)).filter(Boolean);
  const toSize = fighter.scale / fighter.size;
  let [off, wrong] = [0, 0];
  if (!(name in HEADS)) continue; // gotowy: głowa smoka z rogami i pyskiem nie jest kołem
  for (const [x, y, radius] of HEADS[name]) {
    const circle = circles.reduce((a, b) => (Math.hypot(a.x - x, a.y - y) < Math.hypot(b.x - x, b.y - y) ? a : b));
    off = Math.max(off, Math.hypot(circle.x - x, circle.y - y) * toSize);
    // Promień koła kolizji sięga zewnętrznego brzegu kreski.
    if (!Number.isNaN(radius)) wrong = Math.max(wrong, Math.abs(circle.radius - (radius * toSize + fighter.chains[0].strokes[0].lineWidth / 2 / fighter.size)));
  }
  check('koło głowy', name, off < LIMITS.headCenter && wrong < LIMITS.headRadius, `środek ${percent(off)} od narysowanego, promień różni się o ${percent(wrong)}`);
}

// --- Minuta spoczynku. ---
for (const [name, fighter] of when('cialo', bodies)) {
  const { body, measure, run } = enter(fighter);
  run(5);
  const [from] = measure.center();
  let fastest = 0;
  run(60, () => (fastest = Math.max(fastest, measure.fastest())));
  const drift = Math.abs(measure.center()[0] - from);
  const ok = fastest < LIMITS.restSpeed && drift < LIMITS.restDrift && measure.deformation() < LIMITS.restDeformation && measure.jointGap() < LIMITS.restJoint && Math.abs(body.angle()) < LIMITS.restAngle;
  check('minuta spoczynku', name, ok, `drgania ${percent(fastest, 2)}/s, droga ${percent(drift, 2)}, ugięcie ${percent(measure.deformation(), 2)}, staw ${percent(measure.jointGap(), 2)}, przechył ${(body.angle() / TURN).toFixed(1)}°`);
}

// --- Upadki z wysokości, w różnych obrotach: energia, odbicie, wstanie. ---
for (const [name, fighter] of when('cialo', bodies)) {
  const world = enter(fighter);
  const { body, measure, run, height } = world;
  let [growth, bounce, slowest] = [0, 0, 0];
  for (const drop of [1, 2, 3]) {
    for (const degrees of [0, 50, 110, 180, -140, -70]) {
      body.place(0, -drop * body.size, degrees * TURN);
      const start = measure.energy(gravityOf(fighter));
      let landed = false;
      let lowest = -Infinity;
      let up = Infinity;
      run(LIMITS.fallS, (step) => {
        growth = Math.max(growth, measure.energy(gravityOf(fighter)) / start);
        const level = -measure.center()[1];
        landed ||= body.grounded();
        // Odbicie liczy się od najniższego miejsca po lądowaniu: wcześniej postać po prostu spada.
        if (landed) {
          lowest = Math.max(lowest, -level);
          if (lowest > -0.9 * height) bounce = Math.max(bounce, level - height);
        }
        if (!world.standing()) up = Infinity;
        else if (up === Infinity) up = ((step + 1) * STEP_MS) / 1000;
      });
      slowest = Math.max(slowest, up);
    }
  }
  check('upadki z 1–3 wysokości', name, slowest <= LIMITS.fallS, `z każdego z 18 upadków stoi najdalej po ${slowest.toFixed(1)} s od puszczenia`);
  check('energia w upadku', name, growth < LIMITS.energyGrowth && bounce < LIMITS.bounce * glideOf(fighter), `najwięcej ${growth.toFixed(3)} energii z chwili puszczenia, odbicie na ${percent(Math.max(0, bounce))} ponad stanie`);
  checkSafety('całość w upadku', name, world.worst);
}

// --- Wstawanie z każdej pozycji, co 15 stopni. ---
for (const [name, fighter] of when('cialo', bodies)) {
  const world = enter(fighter);
  let slowest = 0;
  let from = 0;
  for (let degrees = -180; degrees < 180; degrees += 15) {
    world.body.place(0, 0, degrees * TURN);
    const lift = world.measure.depth() * world.body.size; // najniższy punkt tuż nad platformą
    world.body.place(0, -lift, degrees * TURN);
    let up = Infinity;
    world.run(LIMITS.riseS + 0.5, (step) => {
      if (!world.standing()) up = Infinity;
      else if (up === Infinity) up = ((step + 1) * STEP_MS) / 1000;
    });
    if (up > slowest) [slowest, from] = [up, degrees];
  }
  check('wstawanie z leżenia', name, slowest <= LIMITS.riseS, `najdłużej ${slowest.toFixed(2)} s (z obrotu ${from}°)`);
}

// --- Dziesięć minut pchnięć i ogłuszeń: nic się nie kumuluje, ciało zostaje w całości. ---
for (const [name, fighter] of when('cialo', bodies)) {
  const world = enter(fighter);
  const { body, measure, run, isOut } = world;
  const random = seeded(23);
  let [before, pushes, falls, notUp] = [0, 0, 0, 0];
  for (let round = 0; round < 40; round += 1) {
    // Seria gwałtownych pchnięć co ułamek sekundy, czasem z ogłuszeniem, a potem 5 s spokoju.
    for (let k = 0; k < 25; k += 1) {
      const hit = Math.floor(random() * body.masses.length);
      const angle = random() * 2 * Math.PI;
      const [x, y] = [body.positions[2 * hit] - 8 * Math.cos(angle), body.positions[2 * hit + 1] - 8 * Math.sin(angle)];
      if (body.poke(x, y, { reach: 12, strength: 0.5 + 2 * random() }) !== null) pushes += 1;
      if (random() < 0.1) body.stun(0.3 + random());
      run(0.1 + 0.6 * random());
      if (!isOut()) continue;
      falls += 1;
      world.world.reset();
      body.place(0, -0.5 * body.size);
    }
    // Tak, jak leżał, ale cały nad platformą: spod jej góry podciągałby się jak ktoś, kto wraca zza krawędzi.
    const lying = body.angle();
    const height = measure.center()[1] < -1 ? body.size : 0;
    body.place(0, -height, lying);
    body.place(0, -height - Math.max(0, measure.depth()) * body.size, lying);
    run(5);
    before = Math.max(before, measure.fastest());
    if (!world.standing()) notUp += 1;
  }
  check('10 minut pchnięć', name, before < LIMITS.speedBeforePush && notUp === 0, `${pushes} pchnięć, ${falls} wypadnięć; po serii ruch najwyżej ${percent(before, 2)}/s, nie wstał ${notUp} razy`);
  checkSafety('całość w pchnięciach', name, world.worst);
}

// --- Stuknięcie gracza (E13-01): skok od dołu i sus z boku, krótkie i w pełni naładowane. ---
for (const [name, fighter] of when('cialo', bodies)) {
  const taps = { jump: [], hop: [] };
  let [drift, slowest, fell] = [0, 0, 0];
  const worst = { depth: 0, joint: 0, stretch: 0, speed: 0 };
  for (const power of [0, 1]) {
    for (const from of [0, -1, 1]) {
      const world = enter(fighter);
      const { body, measure, run } = world;
      run(1);
      // Od dołu: między stopami, tuż pod górą platformy. Z boku: na wysokości środka masy, przy skrajnym węźle.
      let [x, y] = [measure.center()[0] * body.size, 0.02 * body.size];
      if (from !== 0) {
        let edge = -Infinity;
        fighter.chains.forEach(({ radii }, chain) => radii.forEach((radius, i) => (edge = Math.max(edge, from * body.chains[chain].positions[2 * i] + radius))));
        [x, y] = [from * (edge + 0.1 * body.size), measure.center()[1] * body.size];
      }
      const [startX, startY] = measure.center();
      if (!world.world.act(0, { type: 'tap', x, y, power })) throw new Error(`${name}: stuknięcie ${from} nie trafiło`);
      let [rise, up] = [0, Infinity];
      run(LIMITS.tapS + 1, (step) => {
        rise = Math.max(rise, startY - measure.center()[1]);
        if (!world.standing()) up = Infinity;
        else if (up === Infinity) up = ((step + 1) * STEP_MS) / 1000;
      });
      const side = measure.center()[0] - startX;
      if (from === 0) {
        taps.jump[power] = rise;
        drift = Math.max(drift, Math.abs(side));
      } else {
        taps.hop[power] = Math.min(taps.hop[power] ?? Infinity, -from * side);
        taps.far = Math.max(taps.far ?? 0, -from * side);
      }
      slowest = Math.max(slowest, up);
      if (world.isOut()) fell += 1;
      for (const key of Object.keys(worst)) worst[key] = Math.max(worst[key], world.worst[key]);
    }
  }
  const leap = leapOf(fighter);
  const within = ([low, high], value) => value >= low && value <= high * leap;
  const ok = within(LIMITS.tapJump[0], taps.jump[0]) && within(LIMITS.tapJump[1], taps.jump[1]) && within(LIMITS.tapHop[0], taps.hop[0]) && within(LIMITS.tapHop[1], taps.hop[1]) && taps.far <= LIMITS.tapHop[1][1] * leap;
  check('stuknięcie: skok i sus', name, ok && drift < LIMITS.tapDrift && fell === 0, `skok ${percent(taps.jump[0], 0)} i ${percent(taps.jump[1], 0)}, sus ${percent(taps.hop[0], 0)} i ${percent(taps.hop[1], 0)} (najdalej ${percent(taps.far, 0)}), znos w skoku ${percent(drift, 0)}, wypadnięć ${fell}`);
  tapReach.set(name, taps.far);
  check('stuknięcie: znów stoi', name, slowest <= LIMITS.tapS, `najdłużej ${slowest.toFixed(2)} s od stuknięcia`);
  checkSafety('całość po stuknięciu', name, worst);
}

// --- Energia (E13-02): seriami stuknięć od dołu nie da się latać ani wyskoczyć z kadru. ---
for (const [name, fighter] of when('cialo', bodies)) {
  const worst = { depth: 0, joint: 0, stretch: 0, speed: 0 };
  let [longest, highest, least, outs] = [0, 0, 1, 0];
  // Krótkie stuknięcia w trzech tempach i najmocniejsze połączenie: naładowane, a zaraz po nim krótkie.
  for (const series of [{ every: 6 }, { every: 16 }, { every: 40 }, { combo: 250 }]) {
    const world = enter(fighter);
    const { body, measure, run, isOut } = world;
    const { controls } = world.world.fighters[0];
    run(1);
    const from = measure.center()[1];
    let flight = 0;
    run(12, (step) => {
      if (isOut()) {
        outs += 1;
        world.world.reset();
        body.place(0, 0);
      }
      const phase = series.combo ? step % series.combo : step % series.every;
      if (phase === 0 || (series.combo && phase === 3)) {
        const [x, y] = measure.center();
        world.world.act(0, { type: 'tap', x: x * body.size, y: body.grounded() ? 0.02 * body.size : (y + 0.45) * body.size, power: series.combo && phase === 0 ? 1 : 0 });
      }
      // Spadanie obok platformy to nie lot: seria znosi zawodnika po trochu w bok, aż zejdzie z krawędzi.
      const over = Math.abs(measure.center()[0] * body.size) <= world.world.arena.platform.maxX;
      flight = body.grounded() || !over ? 0 : flight + STEP_MS / 1000;
      longest = Math.max(longest, flight);
      highest = Math.max(highest, from - measure.center()[1]);
      least = Math.min(least, controls.energy());
    });
    for (const key of Object.keys(worst)) worst[key] = Math.max(worst[key], world.worst[key]);
  }
  const ok = longest <= LIMITS.seriesFlightS * glideOf(fighter) && highest <= LIMITS.seriesRise * leapOf(fighter) && least === 0;
  check('energia: seria stuknięć', name, ok, `najdłużej ${longest.toFixed(2)} s w powietrzu, najwyżej ${percent(highest, 0)} nad miejscem startu, energia do ${percent(least, 0)}, wypadnięć ${outs}`);
  checkSafety('całość w serii stuknięć', name, worst);
}

// --- Szarża (E13-03): zasięg po platformie, wysokość w górę, przerwa i koszt. ---
{
  const { dash } = FIGHT_CONFIG.controls;
  for (const [name, fighter] of when('cialo', bodies)) {
    const worst = { depth: 0, joint: 0, stretch: 0, speed: 0 };
    let [slowest, fell, refused] = [0, 0, 0];
    /** Szarża z naciągiem (wielkości postaci) z miejsca startu; wynik: droga w bok i wzniesienie. */
    const shoot = (pullX, pullY) => {
      const world = enter(fighter);
      const { body, measure, run } = world;
      world.world.reset(); // miejsce startu: do środka platformy 1,3 wielkości, do dalszej krawędzi 3,9
      run(1);
      const [startX, startY] = measure.center();
      if (!world.world.act(0, { type: 'dash', x: (startX + pullX) * body.size, y: (startY + pullY) * body.size })) throw new Error(`${name}: szarża nie wystrzeliła`);
      // W przerwie i bez energii druga szarża nie ma prawa ruszyć ciała.
      if (world.world.act(0, { type: 'dash', x: (startX + pullX) * body.size, y: (startY + pullY) * body.size })) refused += 1;
      let [rise, up] = [0, Infinity];
      run(LIMITS.tapS + 1, (step) => {
        rise = Math.max(rise, startY - measure.center()[1]);
        if (!world.standing()) up = Infinity;
        else if (up === Infinity) up = ((step + 1) * STEP_MS) / 1000;
      });
      slowest = Math.max(slowest, up);
      if (world.isOut()) fell += 1;
      for (const key of Object.keys(worst)) worst[key] = Math.max(worst[key], world.worst[key]);
      return { side: measure.center()[0] - startX, rise };
    };
    // Tuż ponad progiem rezygnacji: sam próg rozstrzyga zaokrąglenie środka masy.
    const near = shoot(-1.05 * dash.minPull, 0).side;
    const far = shoot(-dash.maxPull, 0).side;
    const high = shoot(0, dash.maxPull).rise;
    const within = ([low, top], value) => value >= low && value <= top * glideOf(fighter);
    const ok = within(LIMITS.dashNear, near) && within(LIMITS.dashFar, far) && far >= tapReach.get(name) + LIMITS.dashOverTap && within(LIMITS.dashRise, high);
    check('szarża: zasięg', name, ok && fell === 0 && refused === 0, `po platformie ${percent(near, 0)} i ${percent(far, 0)} (naładowane stuknięcie ${percent(tapReach.get(name), 0)}), w górę ${percent(high, 0)}, wypadnięć ${fell}, szarż w przerwie ${refused}`);
    check('szarża: znów stoi', name, slowest <= LIMITS.tapS, `najdłużej ${slowest.toFixed(2)} s od wystrzału`);
    checkSafety('całość po szarży', name, worst);
  }
}

// --- Koszt klatki: dwóch jednakowych zawodników w ruchu, fizyka i pozy z kreskami. ---
for (const [name, fighter] of when('koszt', fighters)) {
  const world = createFightWorld([fighter, fighter]);
  const skins = world.fighters.map(() => createFighterSkin(fighter));
  const random = seeded(5);
  let [physics, ink] = [0, 0];
  const frame = () => {
    const start = performance.now();
    world.update(FRAME_MS);
    const middle = performance.now();
    skins.forEach((skin, i) => {
      world.show(i, skin);
      skin.pose();
    });
    physics += middle - start;
    ink += performance.now() - middle;
  };
  for (let i = 0; i < 120; i += 1) frame(); // rozgrzewka: pomiar zoptymalizowanego kodu
  [physics, ink] = [0, 0];
  const frames = 600;
  for (let i = 0; i < frames; i += 1) {
    if (i % 40 === 0) {
      world.fighters.forEach(({ body }) => body.poke(body.positions[0] + 20 * (random() - 0.5), body.positions[1], { reach: 60 }));
      if (world.fighters.some(({ isOut }) => isOut())) world.reset();
    }
    frame();
  }
  physics /= frames;
  ink /= frames;
  const points = fighter.chains.reduce((sum, { strokes }) => sum + strokes.reduce((s, stroke) => s + stroke.points.length / 2, 0), 0);
  check('koszt klatki, dwóch zawodników', name, physics < LIMITS.physicsMs && ink < LIMITS.inkMs, `fizyka ${physics.toFixed(2)} ms, kreski ${ink.toFixed(2)} ms — części ${fighter.chains.length}, węzłów ${world.fighters[0].body.masses.length}, punktów rysunku ${points} na zawodnika`);
}

// --- Zderzenia dwóch zawodników: każda postać z następną z listy. ---
/** Świat z dwoma zawodnikami i pomiarami ich ciał oraz nałożenia. */
function pair(first, second) {
  const world = createFightWorld([first, second]);
  const [a, b] = world.fighters.map(({ body }) => body);
  const measures = [measureBody(first, a), measureBody(second, b)];
  const overlap = measureOverlap(first, second, a, b);
  const worst = { depth: 0, joint: 0, stretch: 0, speed: 0 };
  const clash = { crossed: 0, deepest: 0 };
  let isTangled = false;
  return {
    world,
    a,
    b,
    worst,
    clash,
    /** Energia ruchu i wysokości obu ciał razem (wielkości²/s²), na jednostkę ich masy. */
    energy: () => (first.mass * measures[0].energy(gravityOf(first)) + second.mass * measures[1].energy(gravityOf(second))) / (first.mass + second.mass),
    /** Krokuje świat; nałożenie mierzy co drugi krok, bo sprawdza każdą parę odcinków. */
    run(seconds, watch = () => {}) {
      const steps = Math.round((seconds * 1000) / STEP_MS);
      for (let step = 0; step < steps; step += 1) {
        watch(step);
        world.update(STEP_MS);
        for (const measure of measures) {
          worst.depth = Math.max(worst.depth, measure.boneDepth(world.arena.platform));
          worst.joint = Math.max(worst.joint, measure.jointGap());
          worst.stretch = Math.max(worst.stretch, measure.stretch());
          worst.speed = Math.max(worst.speed, measure.fastest());
        }
        if (step % 2 !== 0) continue;
        const depth = overlap.depth();
        // Splątane części rozsuwają się powoli: splątanie trwa, dopóki kształty nie wrócą do zwykłej granicy.
        isTangled = overlap.crossings() > 0 || (isTangled && depth >= LIMITS.contactDepth);
        if (isTangled) clash.crossed += (2 * STEP_MS) / 1000;
        else clash.deepest = Math.max(clash.deepest, depth);
      }
    },
  };
}
const { maxSpeed: dashSpeed } = FIGHT_CONFIG.controls.dash;
const { maxSpeed: topSpeed } = CREATURE_CONFIG.body;
const pairs = bodies.map(([name, fighter], i) => {
  const [other, rival] = bodies[(i + 1) % bodies.length];
  return [`${name} × ${other}`, fighter, rival];
});
const tilts = [0, 60, 145, 250];
for (const [name, first, second] of when('starcie', pairs)) {
  // Szarże w powietrzu, naprzeciw siebie, w różnych obrotach.
  const slow = pair(first, second);
  let added = 0;
  for (const tilt of tilts) {
    slow.world.reset();
    slow.a.place(-450, -500, tilt * TURN);
    slow.b.place(450, -480, -0.7 * tilt * TURN);
    slow.a.launch(dashSpeed * first.size, 0);
    slow.b.launch(-dashSpeed * first.size, 0);
    const start = slow.energy();
    slow.run(1.2, () => (added = Math.max(added, slow.energy() / start)));
  }
  check('zderzenie szarż', name, slow.clash.crossed === 0 && slow.clash.deepest < LIMITS.contactDepth && added < LIMITS.energyGrowth, `osie skrzyżowane ${slow.clash.crossed.toFixed(2)} s, najgłębiej ${percent(slow.clash.deepest, 2)}, energia najwyżej ${added.toFixed(3)} początkowej`);
  checkSafety('całość w zderzeniu szarż', name, slow.worst);

  // To samo przy limicie prędkości silnika: energii nie przybywa, a splątane części się rozchodzą.
  const fast = pair(first, second);
  let [growth, left, rest] = [0, 0, 0]; // energia w trakcie, czas splątania i energia na koniec
  for (const tilt of tilts) {
    fast.world.reset();
    fast.a.place(-500, -500, tilt * TURN);
    fast.b.place(500, -480, -0.7 * tilt * TURN);
    fast.a.launch(topSpeed * first.size, 0);
    fast.b.launch(-topSpeed * first.size, 0);
    const start = fast.energy();
    const before = fast.clash.crossed;
    fast.run(1.2, () => (growth = Math.max(growth, fast.energy() / start)));
    left = Math.max(left, fast.clash.crossed - before);
    rest = Math.max(rest, fast.energy() / start);
  }
  check('zderzenie przy limicie prędkości', name, left < LIMITS.tangledS && growth < LIMITS.clashGrowth && rest < LIMITS.clashLeft && fast.worst.speed < 2 * LIMITS.speed, `osie skrzyżowane najdłużej ${left.toFixed(2)} s, energia najwyżej ${growth.toFixed(3)}, a na koniec ${rest.toFixed(2)} początkowej, najszybciej ${fast.worst.speed.toFixed(1)}`);

  // Upuszczenie na stojącego przeciwnika z trzech wysokości.
  const drop = pair(first, second);
  let gained = 0;
  for (const [i, height] of [0.8, 1.6, 2.4].entries()) {
    drop.world.reset();
    drop.b.place(0, 0);
    drop.a.place(20 * (i - 1), -(1 + height) * first.size, i * 0.8);
    const start = drop.energy();
    drop.run(4, () => (gained = Math.max(gained, drop.energy() / start)));
  }
  check('upuszczenie na przeciwnika', name, drop.clash.crossed === 0 && drop.clash.deepest < LIMITS.contactDepth && gained < LIMITS.energyGrowth, `osie skrzyżowane ${drop.clash.crossed.toFixed(2)} s, najgłębiej ${percent(drop.clash.deepest, 2)}, energia najwyżej ${gained.toFixed(3)} początkowej`);

  // Przepychanka: obaj stukają i szarżują na siebie, czasem ktoś jest ogłuszony.
  const brawl = pair(first, second);
  const random = seeded(41);
  let [acts, falls] = [0, 0];
  brawl.run(45, () => {
    if (brawl.world.fighters.some(({ isOut }) => isOut())) {
      falls += 1;
      brawl.world.reset();
    }
    for (let who = 0; who < 2; who += 1) {
      if (random() > 0.015) continue;
      const [me, foe] = who === 0 ? [brawl.a, brawl.b] : [brawl.b, brawl.a];
      const toward = foe.centerX() > me.centerX() ? 1 : -1;
      const dash = random() < 0.35;
      const intent = dash
        ? { type: 'dash', x: me.centerX() - toward * (150 + 350 * random()), y: me.centerY() + 120 * (random() - 0.3) }
        : { type: 'tap', x: me.centerX() - toward * 120 * random(), y: me.centerY() + 250 * (random() - 0.2), power: random() };
      if (brawl.world.act(who, intent)) acts += 1;
      if (random() < 0.08) me.stun(0.8);
    }
  });
  const room = name.startsWith(READY) ? LIMITS.readyDepth : LIMITS.contactDepth;
  check('przepychanka', name, brawl.clash.crossed === 0 && brawl.clash.deepest < room && acts > 40, `45 s, działań ${acts}, wypadnięć ${falls}; osie skrzyżowane ${brawl.clash.crossed.toFixed(2)} s, najgłębiej ${percent(brawl.clash.deepest, 2)}`);
  checkSafety('całość w przepychance', name, brawl.worst);
}

// --- Walka: ciosy, obrona i całe rundy. Zawodnikami gra skrypt (tests/unit/script-player.js). ---
/** Zawodnik odbity w pionowym lustrze: węzły, stawy, końce skrzydeł, tusz z przypięciami i oczy. */
function mirrored(fighter) {
  const flip = (points) => points.map((value, i) => (i % 2 === 0 ? -value : value));
  const turn = (pins) => pins.map((value, i) => (i % 2 === 1 ? -value : value));
  return {
    ...fighter,
    facing: -fighter.facing,
    chains: fighter.chains.map((chain) => ({
      ...chain,
      joint: chain.joint && { s: chain.joint.s, d: -chain.joint.d },
      supports: chain.supports?.map((support) => ({ ...support, d: -support.d })),
      nodes: flip(chain.nodes),
      axis: { ...chain.axis, dirX: -chain.axis.dirX, normX: -chain.axis.dirY, normY: -chain.axis.dirX },
      strokes: chain.strokes.map((stroke) => ({ ...stroke, points: flip(stroke.points), pins: turn(stroke.pins) })),
      eyes: chain.eyes.map((eye) => ({ ...eye, x: -eye.x, d: -eye.d })),
    })),
  };
}

/** Świat z dwoma zawodnikami ze skryptu; order — którym ziarnem gra który z nich. */
function scripted(first, second, seeds) {
  const world = createFightWorld([first, second]);
  const players = seeds.map((seed, who) => createScriptPlayer(world, who, { random: seeded(seed) }));
  const events = [];
  world.subscribe((event) => events.push(event));
  return {
    world,
    events,
    step() {
      for (const player of players) player.step();
      world.update(STEP_MS);
    },
  };
}

for (const [name, first, second] of when('walka', pairs)) {
  const steps = Math.round((1000 * LIMITS.mirrorS) / STEP_MS);
  const [one, again] = [scripted(first, second, [5, 50]), scripted(first, second, [5, 50])];
  const swapped = scripted(mirrored(second), mirrored(first), [50, 5]);
  for (let i = 0; i < steps; i += 1) for (const duel of [one, again, swapped]) duel.step();
  const state = ({ world }) => world.fighters.map(({ body }) => [...body.positions]);
  const same = JSON.stringify([state(one), one.events]) === JSON.stringify([state(again), again.events]);
  const [here, there] = [state(one), state(swapped)];
  let gap = 0;
  here.forEach((positions, who) => positions.forEach((value, i) => (gap = Math.max(gap, Math.abs(value - (i % 2 === 0 ? -1 : 1) * there[1 - who][i])))));
  gap /= first.size;
  const outline = (events, turned) => events.map(({ type, victim, time, damage = 0 }) => `${type} ${turned ? 1 - victim : victim} ${time.toFixed(3)} ${damage.toFixed(4)}`).sort().join('; ');
  const equal = outline(one.events, false) === outline(swapped.events, true);
  check('powtarzalność i zamiana stron', name, same && equal && gap < LIMITS.mirrorGap && one.events.length > 0, `druga walka ${same ? 'identyczna' : 'INNA'}, lustrzana różni się o ${gap.toExponential(0)} wielkości, zdarzenia ${equal ? 'te same' : 'INNE'} (${one.events.length} w ${LIMITS.mirrorS} s)`);
}

/** Zawodnik wykonuje działanie w stronę stojącego przeciwnika, od którego dzieli go gap wielkości; oddaje zdarzenia i świat. */
function strike(first, second, act, defend = () => {}, seconds = 1, gap = 0.15) {
  const world = createFightWorld([first, second]);
  const [a, b] = world.fighters;
  const reach = (fighter, side) => Math.max(...fighter.chains.flatMap(({ nodes, radii }) => radii.map((radius, i) => side * nodes[2 * i] + radius)));
  const distance = reach(first, 1) + reach(second, -1) + gap * first.size;
  a.body.place(-distance / 2, 0);
  b.body.place(distance / 2, 0);
  const events = [];
  world.subscribe((event) => events.push(event));
  for (let i = 0; i < 60; i += 1) world.update(STEP_MS);
  act(world, a.body);
  const until = world.time() + seconds;
  while (world.time() < until) {
    defend(world);
    world.update(STEP_MS);
  }
  return { world, events, a, b };
}
const dashWith = (pull) => (world, body) => world.act(0, { type: 'dash', x: body.centerX() - pull * body.size, y: body.centerY() });
const tapWith = (power) => (world, body) => world.act(0, { type: 'tap', x: body.centerX() - 0.3 * body.size, y: body.centerY() + 0.1 * body.size, power });

for (const [name, fighter] of when('walka', bodies)) {
  // Czysty cios: górny kwartyl ze wszystkich przeciwników i pięciu odstępów na starcie, bez mnożnika za głowę. Pojedynczy
  // cios zależy od tego, która część trafi, a u postaci o krótkich rękach nawet połowa to otarcia: 4% zamiast 18%. Mediana
  // z jednego odstępu trafiała na nie przypadkiem i nie rosła w 14 z 180 prób, a kwartyl z pięciu rośnie w każdej, co
  // najmniej o 1,1 punktu (pomiar w E20 na trzech wersjach gotowych zawodników).
  // Cechy przeciętne, bo mierzy się tu samą prędkość, a nie to, kto jest silny i kogo głowa boli bardziej (E18-01).
  const typical = (act) => {
    const damages = [0.05, 0.1, 0.15, 0.2, 0.25].flatMap((gap) =>
      bodies.map(([, rival]) => {
        const hit = strike(average(fighter), average(rival), act, undefined, 1, gap).events.find(({ type }) => type === 'hit');
        if (hit === undefined) return 0;
        const { headFactor, strikingHeadFactor } = FIGHT_CONFIG.hits;
        return hit.damage / (!hit.head ? 1 : rival.chains[hit.part].strikes ? strikingHeadFactor : headFactor);
      }),
    );
    return damages.sort((a, b) => a - b)[Math.floor(0.75 * damages.length)];
  };
  const { minPull, maxPull } = FIGHT_CONFIG.controls.dash;
  const taps = [0, 1].map((power) => typical(tapWith(power)));
  const dashes = [1.01 * minPull, (minPull + maxPull) / 2, maxPull].map((pull) => typical(dashWith(pull)));
  const grows = taps[0] < taps[1] && dashes[0] < dashes[1] && dashes[1] < dashes[2] && dashes[2] > taps[1];
  check('obrażenia rosną z prędkością', name, grows, `stuknięcie ${taps.map((value) => percent(value)).join(' i ')}, szarża ${dashes.map((value) => percent(value)).join(', ')} życia`);
}

for (const [name, first, second] of when('walka', pairs)) {
  const parryS = parryOf(second);
  const act = dashWith(FIGHT_CONFIG.controls.dash.maxPull);
  const [hit] = strike(first, second, act).events;
  /** Obrona naciśnięta o tyle od chwili ciosu (ujemne — przed nim), dostarczona delay sekund później. */
  const guarded = (press, delay) => {
    let sent = false;
    const { events, b } = strike(first, second, act, (world) => {
      if (sent || world.time() < hit.time + press + delay) return;
      sent = true;
      world.act(1, { type: 'guard', down: true, seenAt: hit.time + press });
    });
    const [last] = events.filter(({ type }) => type !== 'ringout').slice(-1);
    return last.type === 'parry' ? (b.life() === 1 ? `parowanie${last.late ? ' wstecz' : ''}` : 'BŁĄD') : last.blocked ? 'blok' : 'cios';
  };
  // Dostawa po ciosie nawet dla obrony naciśniętej przed oknem, które u bystrego sięga dalej.
  const late = 1.1 * parryS + 0.03;
  const cases = [
    // Tuż przy granicach okna: dziesiąta jego część to co najmniej jeden krok symulacji.
    [-1.1 * parryS, 0, 'blok'],
    [-0.9 * parryS, 0, 'parowanie'],
    [-0.1 * parryS, 0, 'parowanie'],
    [0.1 * parryS, 0, 'cios'],
    [-1.1 * parryS, late, 'cios'],
    [-0.9 * parryS, late, 'parowanie wstecz'],
    [-0.1 * parryS, late, 'parowanie wstecz'],
    [0.1 * parryS, late, 'cios'],
    [-0.2 * parryS, 1.5 * FIGHT_CONFIG.controls.guard.rewindS, 'cios'],
  ];
  const wrong = cases.filter(([press, delay, wanted]) => guarded(press, delay) !== wanted).map(([press, delay, wanted]) => `${(1000 * press).toFixed(0)} ms, dostawa +${(1000 * delay).toFixed(0)} ms: ${guarded(press, delay)} zamiast ${wanted}`);
  check('okno parowania i korekta wstecz', name, wrong.length === 0, wrong.length === 0 ? `${cases.length} chwil naciśnięcia wokół ciosu — wynik zgodny z oknem` : wrong.join('; '));
}

if (when('walka', [true]).length > 0) {
  const wins = [0, 0];
  const { roundS } = FIGHT_CONFIG.match;
  let [draws, endless, overtimes, knockOuts, seconds] = [0, 0, 0, 0, 0];
  const rounds = 84;
  for (let round = 0; round < rounds; round += 1) {
    const [, fighter] = bodies[round % (bodies.length - 1)]; // bez postaci z 25 częściami: liczy się kilka razy dłużej
    const { world, events, step } = scripted(fighter, fighter, [1 + 100 * round, 2 + 100 * round]);
    const lost = () => events.filter(({ type }) => type === 'ko' || type === 'ringout');
    while (lost().length === 0 && world.time() < roundS) step();
    // Jak w meczu: po limicie rundy życie ubywa samo (D-26).
    if (lost().length === 0) {
      overtimes += 1;
      world.drainFrom(world.time());
    }
    while (lost().length === 0 && world.time() < roundS + 30) step();
    seconds += world.time();
    const [loss, second] = lost();
    if (loss === undefined) endless += 1;
    else if (second?.since === loss.since) draws += 1;
    else wins[1 - loss.victim] += 1;
    if (loss?.type === 'ko') knockOuts += 1;
  }
  const share = wins[0] / (wins[0] + wins[1]);
  const [low, high] = LIMITS.sideShare;
  check('strona areny', `${rounds} rund równych`, share > low && share < high && endless === 0, `lewa wygrała ${wins[0]}, prawa ${wins[1]}, remis ${draws}, w dogrywce ${overtimes}, bez końca ${endless}; nokautem ${percent(knockOuts / rounds, 0)}, średnio ${(seconds / rounds).toFixed(1)} s`);
}

// Dziesięć minut bijatyki razem: po równo na każdą parę, runda za rundą.
for (const one of when('walka', pairs)) {
  const [name, first, second] = one;
  const { world, a, b, worst, clash, energy, run } = pair(first, second);
  const random = seeded(300 + pairs.indexOf(one));
  const players = [0, 1].map((who) => createScriptPlayer(world, who, { random, pace: 0.5 }));
  const counts = { hit: 0, parry: 0, ko: 0, ringout: 0 };
  world.subscribe(({ type }) => (counts[type] += 1));
  let [top, pause, broken] = [0, 0, false];
  run(600 / pairs.length, () => {
    for (const player of players) player.step();
    top = Math.max(top, energy());
    if (![a, b].every(({ positions }) => Number.isFinite(positions[0])) || !world.fighters.every(({ life }) => life() >= 0 && life() <= 1)) broken = true;
    // Nowa runda sekundę po rozstrzygnięciu: znokautowany zdąży upaść.
    if (world.fighters.some(({ life, isOut }) => life() === 0 || isOut())) pause += 1;
    if (pause < 125) return;
    pause = 0;
    world.reset();
  });
  check('bijatyka (razem 10 minut)', name, !broken && clash.crossed < LIMITS.brawlTangledS && clash.deepest < LIMITS.contactDepth && top < LIMITS.brawlEnergy && counts.hit > 20, `ciosów ${counts.hit}, parowań ${counts.parry}, nokautów ${counts.ko}, wypadnięć ${counts.ringout}; energia do ${top.toFixed(1)}, osie skrzyżowane ${clash.crossed.toFixed(2)} s, najgłębiej ${percent(clash.deepest, 2)}`);
  checkSafety('całość w bijatyce', name, worst);
}

// --- Opóźnienie przez sieć (E17-04): cały mecz host–gość na udawanych łączach (tests/unit/network-model.js). ---
// Łącza to założenia, a nie pomiar prawdziwych sieci: porównują ustawienia, a telefon sprawdza użytkownik. Progi, w ms:
// obraz gościa za walką hosta — środkowy i 95. centyl — i czas od stuknięcia gościa do ruchu, który widzi; dalej część
// klatek, w których obraz stoi. Pomiar E17-04, środkowy obraz (w nawiasie z ustawieniami Zabawy): Wi-Fi 69 (159), telefon 84
// (175), komórkowa 98 (189), słabe 359 (518), zatkane ok. 1000 (ponad 10 000). Ceną jest płynność na słabym łączu: obraz
// stoi tam przez 31% klatek zamiast 6%.
// Parowanie, w częściach prób: honest — najmniej dla gościa, który nacisnął na czas, faked — najwięcej dla gościa, który
// naciska 200 ms po zobaczeniu ciosu i podaje chwilę sprzed niego. Pomiar: 98–100% i 0–3%, a bez granicy chwili
// (seen-limit.js) zmyślona paruje prawie zawsze. Na słabym łączu uczciwy paruje ok. 58%, z granicą i bez niej, bo jego
// obrona dochodzi często po oknie korekty; na zatkanym obraz jest o sekundę za stary na obronę.
// Szanse: edge — największa część ciosów, które zadaje bot hosta w walce z takim samym botem patrzącym przez lustro. Pomiar
// E17-04 z opóźnieniem zamiarów hosta (intent-delay.js): 51–53%, na słabym 58%; bez niego na komórkowym 56, na słabym 60.
// Liczą się ciosy, a nie rundy, bo jest ich kilkanaście razy więcej: 5 punktów ciosów to ok. 15 punktów wygranych rund.
const LINKS = [
  ['dobre Wi-Fi', { delayMs: 8, jitterMs: 2, loss: 0.001 }, { age: 80, late: 110, effect: 130, still: 0.02, honest: 0.9, faked: 0.2, edge: 0.57 }],
  ['telefon na Wi-Fi', { delayMs: 20, jitterMs: 10, loss: 0.005, stallMs: 150, stallEveryMs: 8000 }, { age: 105, late: 220, effect: 180, still: 0.06, honest: 0.9, faked: 0.2, edge: 0.57 }],
  ['sieć komórkowa', { delayMs: 35, jitterMs: 8, loss: 0.005, stallMs: 300, stallEveryMs: 15000 }, { age: 125, late: 340, effect: 230, still: 0.07, honest: 0.85, faked: 0.2, edge: 0.57 }],
  ['słabe', { delayMs: 70, jitterMs: 20, loss: 0.03, stallMs: 600, stallEveryMs: 12000, bytesPerS: 60000 }, { age: 450, late: 1200, effect: 700, still: 0.45, honest: 0.35, faked: 0.2, edge: 0.65 }],
  ['zatkane', { delayMs: 40, jitterMs: 10, loss: 0.01, bytesPerS: 9000 }, { age: 1500, late: 2500, effect: 2000, still: 0.95, honest: null, faked: null, edge: null }],
];

/**
 * Walka do pierwszego ciosu hosta w gościa i chwilę po nim. Ten sam numer daje tę samą walkę, więc cios z próby bez obrony
 * (press: null) jest wzorem dla następnych: wiadomo, kiedy padnie i po którym ruchu hosta.
 */
function defended(link, seed, { hit = null, press = null } = {}) {
  let claimed = null;
  const { match, mirror, frame } = createNetworkMatch([rosterFighter('panda'), rosterFighter('dragon')], { link, random: seeded(100 + seed), claim: (seenAt) => claimed ?? seenAt });
  const bot = createBot(match, 0, { level: 'hard', random: seeded(5 + 3 * seed) });
  const result = { at: null, lastMove: 0, parried: false };
  let [now, shownFor] = [0, -1]; // shownFor — od ilu klatek gość widzi cios
  match.onMove(({ player }) => player === 0 && result.at === null && (result.lastMove = now));
  match.subscribe(({ type, victim, attacker, blocked, time }) => {
    if (type === 'hit' && victim === 1 && !blocked) result.at ??= time;
    if (type === 'parry' && attacker === 0) result.parried = true;
  });
  mirror.subscribe(({ type, victim }) => type === 'hit' && victim === 1 && shownFor < 0 && (shownFor = 0));
  [0, 1].forEach((index) => match.setReady(index, true));
  let left = press === null ? 0 : 5 * 60; // klatki po ciosie na to, żeby spóźniona obrona doszła
  let isPressed = false;
  for (; now < 40 * 60 && !result.parried && (result.at === null || left > 0); now += 1) {
    if (result.at !== null) left -= 1;
    frame({
      host: () => (hit === null || now <= hit.lastMove) && bot.step(),
      guest() {
        const seenAt = isPressed || press === null ? null : press({ time: mirror.time(), shownFor });
        if (seenAt !== null) {
          claimed = seenAt;
          mirror.act(1, { type: 'guard', down: true });
          claimed = null;
          isPressed = true;
        }
        if (shownFor >= 0) shownFor += 1;
      },
    });
  }
  return result;
}

for (const [name, link, { honest, faked }] of when('siec', LINKS)) {
  if (honest === null) continue;
  const hits = [];
  for (let seed = 1; hits.length < 20; seed += 1) {
    const hit = defended(link, seed);
    if (hit.at !== null) hits.push({ seed, ...hit });
  }
  const parryS = parryOf(rosterFighter('dragon'));
  const share = (pressFor) => hits.filter((hit, i) => defended(link, hit.seed, { hit, press: pressFor(hit, i) }).parried).length / hits.length;
  // Uczciwy naciska w różnych miejscach okna parowania, gdy widzi tę chwilę na swoim obrazie.
  const real = share(({ at }, i) => ({ time }) => (time >= at - parryS * (0.05 + (0.9 * i) / hits.length) ? time : null));
  const made = share(({ at }) => ({ shownFor }) => (shownFor >= 12 ? at - 0.01 : null));
  check('parowanie gościa', name, real >= honest && made <= faked, `naciśnięte na czas paruje ${percent(real, 0)}, ze zmyśloną chwilą po zobaczeniu ciosu ${percent(made, 0)} z ${hits.length} prób`);
}

for (const [name, link, { edge }] of when('siec', LINKS)) {
  if (edge === null) continue;
  const [hits, wins] = [[0, 0], [0, 0]];
  for (const [i, fighter] of ROSTER_NAMES.entries()) {
    const pair = [rosterFighter(fighter), rosterFighter(fighter)];
    const { match, mirror, frame } = createNetworkMatch(pair, { link, random: seeded(1000 + i) });
    const view = createBotView(mirror);
    const [host, guest] = [createBot(match, 0, { random: seeded(17 + 31 * i) }), createBot(view.world, 1, { random: seeded(90001 + 37 * i) })];
    let isOver = false;
    match.subscribe(({ type, attacker }) => type === 'hit' && (hits[attacker] += 1));
    match.onChange(({ outcome }) => {
      if (outcome !== null && !isOver && outcome.winner !== null) wins[outcome.winner] += 1;
      isOver = outcome !== null;
    });
    for (let now = 0; now < (600 / ROSTER_NAMES.length) * 60; now += 1) {
      if (match.state().phase === 'ready' || match.state().phase === 'over') [0, 1].forEach((index) => match.setReady(index, true));
      frame({
        host: host.step,
        guest() {
          view.look();
          guest.step();
        },
      });
    }
  }
  const share = hits[0] / (hits[0] + hits[1]);
  check('szanse hosta i gościa', name, share < edge && share > 0.43, `host zadaje ${percent(share, 0)} z ${hits[0] + hits[1]} ciosów i wygrywa ${wins[0]} z ${wins[0] + wins[1]} rund`);
}

for (const [name, link, limit] of when('siec', LINKS)) {
  const net = createNetworkMatch([rosterFighter('panda'), rosterFighter('dragon')], { link, random: seeded(11) });
  const { match, mirror } = net;
  const bot = createBot(match, 0, { random: seeded(5) });
  const [ages, effects, moved] = [[], [], []];
  let [tappedAt, still, count] = [0, 0, 0];
  // Zamiary dochodzą po kolei, więc ruch u hosta jest z ostatniego stuknięcia, a u gościa — z najstarszego niepokazanego.
  match.onMove(({ player }) => player === 1 && moved.push(tappedAt));
  mirror.onMove(({ player }) => player === 1 && moved.length > 0 && effects.push(net.now() - moved.shift()));
  function tap() {
    count += 1;
    if (count % 60 !== 0) return;
    const [foe, me] = mirror.fighters.map(({ body }) => body);
    const side = foe.centerX() >= me.centerX() ? 1 : -1;
    tappedAt = net.now();
    mirror.act(1, { type: 'tap', x: me.centerX() - 60 * side, y: me.centerY() + 20, power: 0.2 });
  }
  for (let frame = 0; frame < 60 * 60; frame += 1) {
    if (match.state().phase === 'ready' || match.state().phase === 'over') [0, 1].forEach((index) => match.setReady(index, true));
    if (!net.frame({ host: bot.step, guest: tap })) still += 1;
    const age = net.imageAge();
    if (age !== null) ages.push(age);
  }
  const at = (list, part) => [...list].sort((a, b) => a - b)[Math.floor(part * list.length)];
  const [age, late, effect] = [at(ages, 0.5), at(ages, 0.95), at(effects, 0.5)];
  const ok = age < limit.age && late < limit.late && effect < limit.effect && still / count < limit.still;
  check('obraz gościa', name, ok, `za hostem ${age.toFixed(0)} ms, najgorzej ${late.toFixed(0)} ms; skutek stuknięcia po ${effect.toFixed(0)} ms (${effects.length} ruchów); obraz stoi ${percent(still / count)}, póz na sekundę ${(net.sentPoses() / 60).toFixed(0)}`);
}

// --- Mecze botów (E16-02): każdy się kończy, w rozsądnym czasie, a poziomy naprawdę się różnią. ---
if (when('mecze', [true]).length > 0) {
  const names = bodies.map(([name]) => name).filter((name) => name in FIGHTER_DRAWINGS || name.startsWith(READY)); // bez postaci z 25 częściami: liczy się kilka razy dłużej
  const jobs = [];
  const plan = [[60, 'hard', 'normal'], [60, 'normal', 'easy'], [40, 'hard', 'hard'], [40, 'normal', 'normal']];
  for (const [count, first, second] of plan) {
    for (let i = 0; i < count; i += 1) {
      const pair = [names[(i >> 1) % names.length], names[((i >> 1) + Math.floor(i / 14)) % names.length]];
      // Każda para gra dwa razy, z poziomami po obu stronach areny.
      jobs.push({ fighters: pair, levels: i % 2 === 0 ? [first, second] : [second, first], seed: 5000 + 10 * jobs.length, strong: first === second ? null : i % 2 });
    }
  }
  const played = (await playMatches(jobs)).map((result, i) => ({ ...result, ...jobs[i] }));
  const sum = (list, get) => list.reduce((total, one) => total + get(one), 0);
  const seconds = played.map((one) => one.seconds).sort((a, b) => a - b);
  const [median, longest] = [seconds[seconds.length >> 1], seconds.at(-1)];
  const endless = played.filter(({ winner }) => winner === null).length;
  const [rounds, warnings] = [sum(played, (one) => one.rounds), sum(played, (one) => one.warnings)];
  const inTime = median > LIMITS.matchMedianS[0] && median < LIMITS.matchMedianS[1] && longest < LIMITS.matchLongestS;
  check('mecze botów', `${played.length} meczów`, endless === 0 && warnings === 0 && inTime, `bez końca ${endless}, ostrzeżeń ${warnings}; czas ${seconds[0].toFixed(0)}–${longest.toFixed(0)} s, środkowy ${median.toFixed(0)} s; rund ${rounds}, w dogrywce ${percent(sum(played, (one) => one.overtimes) / rounds)}, remisów ${sum(played, (one) => one.draws)}, nokautów ${sum(played, (one) => one.knockOuts)}, wypadnięć ${sum(played, (one) => one.ringOuts)}`);
  for (const [, first, second] of plan.filter(([, a, b]) => a !== b)) {
    const list = played.filter(({ strong, levels }) => strong !== null && levels.includes(first) && levels.includes(second));
    const share = list.filter(({ winner, strong }) => winner === strong).length / list.length;
    check('mecze botów', `${first} z ${second}`, share >= LIMITS.levelShare, `mocniejszy wygrywa ${percent(share, 0)} z ${list.length} meczów`);
  }
  const even = played.filter(({ strong }) => strong === null);
  const left = even.filter(({ winner }) => winner === 0).length / even.length;
  check('mecze botów', 'strona areny', left > LIMITS.matchSideShare[0] && left < LIMITS.matchSideShare[1], `lewa wygrywa ${percent(left, 0)} z ${even.length} meczów równych poziomów`);
}

// --- Balans (E18-02): każdy typ postaci ma szanse, prosta taktyka nie wygrywa stale, a życie i krawędź liczą się obie. ---
if (when('balans', [true]).length > 0) {
  const ROUNDS = 5; // w jednym spotkaniu
  const levels = [['normal', 'zwykły'], ['hard', 'trudny']];
  const ready = ROSTER_NAMES.map((name) => `${READY}${name}`);
  const big = Math.max(...ROSTER_NAMES.map((name) => rosterFighter(name).size));
  const types = ['stickman', 'roundBody', 'squat', 'longArms', 'noArms', 'dragon', 'fourArmsFourLegs', ...Object.keys(BALANCE_DRAWINGS), ...ready];
  const jobs = [];
  /** Spotkanie z obu stron areny; first — zawodnik, którego udział wygranych się liczy. */
  const meet = (kind, group, first, second, foes, sizes) => {
    for (const side of [0, 1]) {
      const placed = ([a, b]) => (side === 0 ? [a, b] : [b, a]);
      jobs.push({ kind, group, side, fighters: placed([first, second]), levels: placed(foes), ...(sizes && { sizes: placed(sizes) }), seed: 9000 + 10 * jobs.length, rounds: ROUNDS });
    }
  };
  for (const [level] of levels) {
    types.forEach((first, i) => types.slice(i + 1).forEach((second) => meet('typ', level, first, second, [level, level])));
    const crew = ['stickman', 'roundBody', 'longArms', 'noArms', 'heavy', ...ready];
    for (const tactic of Object.keys(TACTICS)) {
      crew.forEach((mine, i) => [1, 3].forEach((shift) => meet(tactic, level, mine, crew[(i + shift) % crew.length], [tactic, level])));
    }
    for (const name of types.slice(0, 7).concat('heavy')) meet('wielkość', level, name, name, [level, level], [big, FIGHT_CONFIG.arena.fighterSize]);
  }
  const played = (await playMatches(jobs)).map((result, i) => ({ ...result, ...jobs[i] }));
  const sum = (list, get) => list.reduce((total, one) => total + get(one), 0);
  /** Udział wygranych: remis nie jest niczyj. */
  const shareOf = (list, sideOf) => {
    const won = sum(list, (one) => one.wins[sideOf(one)]);
    return won / (won + sum(list, (one) => one.wins[1 - sideOf(one)]));
  };
  const inside = (value, [from, to]) => value >= from && value <= to;
  const report = (group, name, shares, ok) => check(group, name, shares.every(ok), shares.map((share, i) => `${levels[i][1]} ${percent(share, 0)}`).join(', '));
  const listOf = (kind, level) => played.filter((one) => one.kind === kind && one.group === level);

  for (const type of types) {
    const shares = levels.map(([level]) => shareOf(listOf('typ', level).filter(({ fighters: both }) => both.includes(type)), ({ fighters: both }) => both.indexOf(type)));
    report('balans typów postaci', type, shares, (share) => inside(share, LIMITS.typeShare));
  }
  const deedNames = { landed: 'trafień', blocked: 'bloków', parried: 'parowań' };
  for (const tactic of Object.keys(TACTICS)) {
    const [deed, least] = LIMITS.tacticDeeds[tactic];
    const results = levels.map(([level, name]) => {
      const list = listOf(tactic, level);
      return { name, share: shareOf(list, ({ side }) => side), deeds: sum(list, (one) => one[deed][one.side]) / sum(list, (one) => one.rounds) };
    });
    const ok = results.every(({ share, deeds }) => share <= LIMITS.tacticShare && deeds >= least);
    check('proste taktyki przeciw botowi', tactic, ok, results.map(({ name, share, deeds }) => `${name} ${percent(share, 0)}, ${deedNames[deed]} na rundę ${deeds.toFixed(1)}`).join('; '));
  }
  report('wielkość przeciw standardowej', String(big), levels.map(([level]) => shareOf(listOf('wielkość', level), ({ side }) => side)), (share) => inside(share, LIMITS.typeShare));
  for (const [level, name] of levels) {
    const list = listOf('typ', level);
    const [rounds, outs] = [sum(list, (one) => one.rounds), sum(list, (one) => one.ringOuts)];
    const seconds = sum(list, (one) => one.seconds) / rounds - 1.5; // bez odliczania i wyniku
    check('życie i krawędź', `${name} bot`, inside(outs / rounds, LIMITS.edgeShare), `wypadnięciem kończy się ${percent(outs / rounds, 0)} z ${rounds} rund, remisów ${sum(list, (one) => one.draws)}, runda średnio ${seconds.toFixed(1)} s`);
  }
  check('życie i krawędź', 'ostrzeżenia silnika', sum(played, (one) => one.warnings) === 0, `${sum(played, (one) => one.warnings)} w ${sum(played, (one) => one.rounds)} rundach`);
}

// --- Koszt klatki w starciu: dwaj jednakowi zawodnicy szarżują na siebie bez przerwy. ---
for (const [name, fighter] of when('koszt', bodies)) {
  const world = createFightWorld([fighter, fighter]);
  const [a, b] = world.fighters.map(({ body }) => body);
  let total = 0;
  const frames = 540;
  for (let i = -120; i < frames; i += 1) {
    if (i % 60 === 0) {
      world.reset();
      a.launch(dashSpeed * fighter.size, -300);
      b.launch(-dashSpeed * fighter.size, -300);
    }
    const start = performance.now();
    world.update(FRAME_MS);
    if (i >= 0) total += performance.now() - start; // wcześniej rozgrzewka: pomiar zoptymalizowanego kodu
  }
  check('koszt klatki w starciu', name, total / frames < LIMITS.clashMs, `fizyka ${(total / frames).toFixed(2)} ms`);
}

check('wartości nieskończone', 'wszystkie przebiegi', repairs === 0, `napraw w całym teście: ${repairs}`);

// Wyniki grupami, w kolejności pierwszego wystąpienia grupy.
const groups = new Map();
for (const result of results) {
  if (!groups.has(result.group)) groups.set(result.group, []);
  groups.get(result.group).push(result);
}
let failed = 0;
for (const [group, checks] of groups) {
  console.log(`\n${group}`);
  for (const { ok, name, detail } of checks) {
    if (!ok) failed += 1;
    console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${name.padEnd(18)} ${detail}`);
  }
}
console.log(`\nWYNIK: ${failed === 0 ? 'PASS' : 'FAIL'} — ${results.length - failed}/${results.length} sprawdzeń`);
process.exitCode = failed === 0 ? 0 : 1;
