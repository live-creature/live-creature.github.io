// Testy etapu walki (E12-04) na całych rysunkach zawodników: fizyka ciała w świecie walki, od pozy z rysunku po minutę
// spoczynku i dziesięć minut pchnięć. Etapy 13–18 dokładają tu sterowanie, starcie i balans.
// Po co osobne narzędzie obok testów jednostkowych: testy modułów sprawdzają pojedyncze reguły w ułamku sekundy
// symulacji, a pełzanie, narastanie energii i wstawanie z rzadkiej pozycji widać dopiero na długich przebiegach wielu
// różnych postaci. Uruchamiaj po zmianach we wspólnym silniku (creature/body.js, creature/physics/), w fight/ i w ich
// parametrach oraz na koniec etapu.
//
// Użycie (z folderu projektu):
//   node tools/fight-stage-tests.mjs      wynik PASS albo FAIL (kod wyjścia 1), ok. 1 min
//
// Losowość ma stałe ziarno, więc wyniki są powtarzalne. Długości i prędkości są w wielkościach postaci. Progi stoją
// w LIMITS z uzasadnieniem — zmiana progu wymaga tego samego co zmiana kodu: powodu i pomiaru.

import { CREATURE_CONFIG } from '../src/creature/creature-config.js';
import { FIGHT_CONFIG } from '../src/fight/fight-config.js';
import { createFightWorld } from '../src/fight/fight-world.js';
import { parseFighter } from '../src/fight/fighter-parser.js';
import { createFighterSkin } from '../src/fight/fighter-skin.js';
import { logger } from '../src/utils/logger.js';
import { measureBody, seeded } from '../tests/unit/body-measure.js';
import { drawingOf, FIGHTER_DRAWINGS, line, oval } from '../tests/unit/fighter-drawings.js';

const LIMITS = Object.freeze({
  // Szkielet w platformie: poniżej grubości kreski, więc niewidoczny.
  depth: 0.002,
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
  // stuknięcie to wyraźny ruch, a pełne nie wynosi nad kadr (2 wielkości nad platformą) ani za krawędź ze środka
  // platformy (1,5 wielkości). Pomiar E13-01 na siedmiu postaciach: skok 25% i 89%, sus 28% i 108–116%, znos do 13%,
  // zawodnik stoi najdalej po 1,9 s.
  tapJump: [[0.15, 0.4], [0.6, 1.2]],
  tapHop: [[0.15, 0.5], [0.8, 1.4]],
  tapDrift: 0.2,
  tapS: 2.5,
  // Energia (E13-02): seria stuknięć od dołu — krótkich w trzech tempach oraz naładowanego z krótkim zaraz po nim —
  // nie trzyma zawodnika w powietrzu i nie wynosi jego środka masy nad kadr: kadr sięga 2 wielkości nad platformę,
  // a środek masy stojącego jest na ok. 0,5. Pomiar E13-02 na siedmiu postaciach: najdłużej 1,47 s w powietrzu
  // i najwyżej 1,33 wielkości nad miejscem startu; energia ma przy tym spaść do zera — inaczej seria niczego nie
  // sprawdza.
  seriesFlightS: 2,
  seriesRise: 1.45,
  // Szarża (E13-03) z miejsca startu w stronę środka platformy, przy najkrótszym i pełnym naciągu: zasięg po
  // platformie (wielkości postaci) — pełna sięga dalej niż naładowane stuknięcie o co najmniej dashOverTap i nie
  // wynosi za drugą krawędź (2,25 od miejsca startu) — oraz wysokość pełnej szarży w górę: w kadrze. Pomiar E13-03
  // na siedmiu postaciach: po platformie 1,13–1,17 i 1,80–1,83 (naładowane stuknięcie 1,12–1,17), w górę 0,89.
  dashNear: [0.9, 1.4],
  dashFar: [1.5, 2.1],
  dashOverTap: 0.3,
  dashRise: [0.6, 1.1],
  // Koszt dwóch zawodników na klatkę 60 Hz na komputerze (ms). Telefon jest kilka razy wolniejszy, a w klatce 16,7 ms
  // musi się zmieścić jeszcze rysowanie i sieć: fizyka bierze więc najwyżej 1/8 klatki komputera, także przy największej
  // liczbie części. Przeliczenie kresek zależy od ilości tuszu, nie od fizyki; przy największym rysunku K-1 ma ten sam
  // budżet co stworek Zabawy (frameBudgetMs w creature-stage-tests.mjs), a limit tuszu zawodnika zmniejszy go w E15-03.
  physicsMs: 2,
  inkMs: 8,
});

const FRAME_MS = 1000 / 60;
const STEP_MS = CREATURE_CONFIG.physics.stepMs;
const TURN = Math.PI / 180;
const { gravity } = CREATURE_CONFIG.body;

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
const fighters = Object.entries({ ...FIGHTER_DRAWINGS, wieleKonczyn: manyLimbs, gesty: dense })
  .map(([name, drawing]) => [name, parseFighter(drawing)])
  .filter(([name, { fighter, problems }]) => {
    if (fighter === null && name !== 'detachedArm') throw new Error(`rysunek ${name} nie daje zawodnika: ${JSON.stringify(problems)}`);
    return fighter !== null;
  })
  .map(([name, { fighter }]) => [name, fighter]);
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

// --- Minuta spoczynku. ---
for (const [name, fighter] of bodies) {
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
for (const [name, fighter] of bodies) {
  const world = enter(fighter);
  const { body, measure, run, height } = world;
  let [growth, bounce, slowest] = [0, 0, 0];
  for (const drop of [1, 2, 3]) {
    for (const degrees of [0, 50, 110, 180, -140, -70]) {
      body.place(0, -drop * body.size, degrees * TURN);
      const start = measure.energy(gravity);
      let landed = false;
      let lowest = -Infinity;
      let up = Infinity;
      run(LIMITS.fallS, (step) => {
        growth = Math.max(growth, measure.energy(gravity) / start);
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
  check('energia w upadku', name, growth < LIMITS.energyGrowth && bounce < LIMITS.bounce, `najwięcej ${growth.toFixed(3)} energii z chwili puszczenia, odbicie na ${percent(Math.max(0, bounce))} ponad stanie`);
  checkSafety('całość w upadku', name, world.worst);
}

// --- Wstawanie z każdej pozycji, co 15 stopni. ---
for (const [name, fighter] of bodies) {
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
for (const [name, fighter] of bodies) {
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
    body.place(0, measure.center()[1] < -1 ? -body.size : 0, body.angle());
    run(5);
    before = Math.max(before, measure.fastest());
    if (!world.standing()) notUp += 1;
  }
  check('10 minut pchnięć', name, before < LIMITS.speedBeforePush && notUp === 0, `${pushes} pchnięć, ${falls} wypadnięć; po serii ruch najwyżej ${percent(before, 2)}/s, nie wstał ${notUp} razy`);
  checkSafety('całość w pchnięciach', name, world.worst);
}

// --- Stuknięcie gracza (E13-01): skok od dołu i sus z boku, krótkie i w pełni naładowane. ---
for (const [name, fighter] of bodies) {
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
  const within = ([low, high], value) => value >= low && value <= high;
  const ok = within(LIMITS.tapJump[0], taps.jump[0]) && within(LIMITS.tapJump[1], taps.jump[1]) && within(LIMITS.tapHop[0], taps.hop[0]) && within(LIMITS.tapHop[1], taps.hop[1]) && taps.far <= LIMITS.tapHop[1][1];
  check('stuknięcie: skok i sus', name, ok && drift < LIMITS.tapDrift && fell === 0, `skok ${percent(taps.jump[0], 0)} i ${percent(taps.jump[1], 0)}, sus ${percent(taps.hop[0], 0)} i ${percent(taps.hop[1], 0)} (najdalej ${percent(taps.far, 0)}), znos w skoku ${percent(drift, 0)}, wypadnięć ${fell}`);
  tapReach.set(name, taps.far);
  check('stuknięcie: znów stoi', name, slowest <= LIMITS.tapS, `najdłużej ${slowest.toFixed(2)} s od stuknięcia`);
  checkSafety('całość po stuknięciu', name, worst);
}

// --- Energia (E13-02): seriami stuknięć od dołu nie da się latać ani wyskoczyć z kadru. ---
for (const [name, fighter] of bodies) {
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
  const ok = longest <= LIMITS.seriesFlightS && highest <= LIMITS.seriesRise && least === 0;
  check('energia: seria stuknięć', name, ok, `najdłużej ${longest.toFixed(2)} s w powietrzu, najwyżej ${percent(highest, 0)} nad miejscem startu, energia do ${percent(least, 0)}, wypadnięć ${outs}`);
  checkSafety('całość w serii stuknięć', name, worst);
}

// --- Szarża (E13-03): zasięg po platformie, wysokość w górę, przerwa i koszt. ---
{
  const { dash } = FIGHT_CONFIG.controls;
  for (const [name, fighter] of bodies) {
    const worst = { depth: 0, joint: 0, stretch: 0, speed: 0 };
    let [slowest, fell, refused] = [0, 0, 0];
    /** Szarża z naciągiem (wielkości postaci) z miejsca startu; wynik: droga w bok i wzniesienie. */
    const shoot = (pullX, pullY) => {
      const world = enter(fighter);
      const { body, measure, run } = world;
      world.world.reset(); // miejsce startu: do środka platformy 0,75 wielkości, do dalszej krawędzi 2,25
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
    const within = ([low, top], value) => value >= low && value <= top;
    const ok = within(LIMITS.dashNear, near) && within(LIMITS.dashFar, far) && far >= tapReach.get(name) + LIMITS.dashOverTap && within(LIMITS.dashRise, high);
    check('szarża: zasięg', name, ok && fell === 0 && refused === 0, `po platformie ${percent(near, 0)} i ${percent(far, 0)} (naładowane stuknięcie ${percent(tapReach.get(name), 0)}), w górę ${percent(high, 0)}, wypadnięć ${fell}, szarż w przerwie ${refused}`);
    check('szarża: znów stoi', name, slowest <= LIMITS.tapS, `najdłużej ${slowest.toFixed(2)} s od wystrzału`);
    checkSafety('całość po szarży', name, worst);
  }
}

// --- Koszt klatki: dwóch jednakowych zawodników w ruchu, fizyka i pozy z kreskami. ---
for (const [name, fighter] of fighters) {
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
