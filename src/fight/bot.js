// Bot (E16-02, D-28): przeciwnik sterowany przez program. Gra tymi samymi zamiarami co człowiek (K-6), więc testy balansu
// (E18) sprawdzają prawdziwą grę, a nie jej skrót.
// Bot nie oszukuje: widzi to, co gracz na ekranie — położenie, ruch, obronę i życie obu — ładuje stuknięcie tyle czasu,
// ile trzymałby je palec, celuje szarżą przez chwilę, a na cudzy atak odpowiada dopiero po czasie reakcji. Poziomy trudności
// różnią się właśnie tym: tempem, reakcją, trafnością oceny odległości i obroną, a nie siłą ciosów.
// Cios dobiera do odległości: wie, jak daleko niesie stuknięcie i szarża (pomiar w ustawieniach), i bierze taką siłę,
// żeby dolecieć do przeciwnika, a po chybieniu wylądować jeszcze na platformie. Bez tego pełna szarża ze środka areny
// kończyła się za krawędzią.
// Decyzje zapadają w chwilach na zegarze świata, a nie w klatkach, więc bot gra tak samo na każdym ekranie i razem
// z walką staje po ciosie. Losowość dostaje z zewnątrz: to samo ziarno daje tę samą walkę.
// Bez DOM (D-16); parametry w fight-config.js (grupa bot).

import { FIGHT_CONFIG } from './fight-config.js';
import { gravityOf } from './fighter-body.js';
import { factorOf } from './fighter-traits.js';

/** Połowa szerokości postaci w pozie z rysunku, bez skrzydeł, bo się nie zderzają; ta sama, gdy się odwróci. */
function halfWidth(fighter) {
  let [min, max] = [Infinity, -Infinity];
  for (const { role, nodes } of fighter.chains) {
    if (role === 'wing') continue;
    for (let i = 0; i < nodes.length; i += 2) {
      min = Math.min(min, nodes[i]);
      max = Math.max(max, nodes[i]);
    }
  }
  return (max - min) / 2;
}

/**
 * Jak daleko niosą zawodnika stuknięcie i szarża, od najsłabszych do pełnych, w jego wielkościach. Pomiar w ustawieniach jest
 * z przeciętnego: skrzydlaty opada wolniej, więc ten sam ruch niesie go dalej w tym stosunku, a skoczny odbija się mocniej,
 * i to z kwadratem prędkości.
 * @param {import('./fighter-parser.js').Fighter} fighter
 * @param {typeof FIGHT_CONFIG} [config]
 * @returns {{ tap: number[], dash: number[] }}
 */
export function travelOf(fighter, config = FIGHT_CONFIG) {
  const glide = config.motion.body.gravity / gravityOf(fighter, config);
  const spring = factorOf(fighter.traits, 'spring', config) ** 2;
  return { tap: config.bot.tapTravel.map((value) => value * glide * spring), dash: config.bot.dashTravel.map((value) => value * glide) };
}

/**
 * Kierunek szarży, która wraca nad platformę z najdalszego miejsca za krawędzią: ile w górę na jednostkę w bok. To rzut
 * ukośny do celu na innej wysokości, więc im niżej jest zawodnik, tym stromiej leci, a z głębi, z której szarża już nie
 * doniesie — prawie pionowo.
 * @param {number} depth o ile niżej niż góra platformy jest środek jego ciała, w jego wielkościach (ujemne — jest wyżej)
 * @param {import('./fighter-parser.js').Fighter} fighter
 * @param {typeof FIGHT_CONFIG} [config]
 */
export function returnRise(depth, fighter, config = FIGHT_CONFIG) {
  const { maxSpeed } = config.controls.dash;
  const left = maxSpeed ** 2 - 2 * gravityOf(fighter, config) * depth; // kwadrat prędkości na wysokości platformy
  return maxSpeed / Math.sqrt(Math.max(left, 0.01));
}

/** Prędkość całego ciała wzdłuż osi (0 — poziomo, 1 — pionowo, w dół dodatnia), w jednostkach areny na sekundę. */
function speedOf({ masses, velocities }, axis) {
  let [mass, sum] = [0, 0];
  for (let i = 0; i < masses.length; i += 1) {
    mass += masses[i];
    sum += masses[i] * velocities[2 * i + axis];
  }
  return sum / mass;
}

/**
 * @param {Pick<ReturnType<typeof import('./fight-world.js').createFightWorld>, 'arena' | 'fighters' | 'act' | 'time'>} world
 *   mecz albo świat z dwoma zawodnikami (K-6); w meczu bot między rundami sam nic nie zdziała, bo zamiary odrzuca mecz
 * @param {number} who numer zawodnika, którym gra
 * @param {{ level?: 'easy' | 'normal' | 'hard', random?: () => number, config?: typeof FIGHT_CONFIG }} [options]
 *   level — poziom trudności, random — liczby z [0, 1)
 * @returns {{ step: () => void }} step — wołane przed każdym update świata, raz na klatkę albo raz na krok
 */
export function createBot(world, who, { level = 'normal', random = Math.random, config = FIGHT_CONFIG } = {}) {
  if (!Object.hasOwn(config.bot.levels, level)) throw new TypeError(`Bot nie zna poziomu „${level}”.`);
  const { thinkS, reactionS, guardShare, readShare, dashShare, error } = config.bot.levels[level];
  const { fighter } = world.fighters[who];
  const { tap: tapTravel, dash: dashTravel } = travelOf(fighter, config);
  const parryS = config.controls.guard.parryS * factorOf(fighter.traits, 'parry', config);
  const { hitDepth, patience, edge, dashAimS, guardHoldS, airS, rescueS, fallSpeed, lift, runUp } = config.bot;
  const { tap, dash } = config.controls;
  const me = world.fighters[who];
  const foe = world.fighters[1 - who];
  const { size } = me.fighter;
  const { y: top, minX, maxX } = world.arena.platform;
  const widths = halfWidth(me.fighter) + halfWidth(foe.fighter);
  const between = ([from, to], share = random()) => from + (to - from) * share;
  /** Ocena gracza: prawdziwa wartość z błędem zależnym od poziomu. */
  const guess = (value) => value * (1 + error * (2 * random() - 1));

  let thinkAt = world.time() + between(thinkS);
  let plan = null; // { type, share, rise, isAway, at } — ruch wybrany, ładowany albo celowany do chwili at; isAway — odskok
  let seenAttack = foe.controls.attack(); // ostatni zauważony atak przeciwnika
  let guardAt = Infinity; // kiedy nacisnąć obronę
  let guardUntil = -Infinity; // do kiedy ją trzymać; -Infinity — nie trzyma
  let groundedAt = world.time(); // kiedy ostatnio stał
  let lostAt = Infinity; // od kiedy jest za krawędzią
  let foeStunned = false;
  let rescueAt = -Infinity; // od kiedy wolno ratować się znowu
  let misses = 0; // ile ruchów z rzędu nie zabrało przeciwnikowi życia
  let foeLife = foe.life();

  const x = () => me.body.centerX();
  const towardFoe = () => (foe.body.centerX() >= x() ? 1 : -1);
  /** Przerwa między ciałami w wielkościach bota; ujemna — nachodzą na siebie w poziomie. */
  const gap = () => (Math.abs(foe.body.centerX() - x()) - widths) / size;
  /** Ile miejsca zostało do krawędzi w tę stronę, z zapasem, w wielkościach bota. */
  const room = (direction) => (direction > 0 ? maxX - x() : x() - minX) / size - edge;

  /** Zamiar, który niesie bota w stronę direction; rise — ile w górę na jednostkę w bok, pull — odległość palca. */
  function push(type, direction, rise, pull, power) {
    const side = (pull * size) / Math.hypot(1, rise);
    const intent = { type, x: x() - direction * side, y: me.body.centerY() + rise * side };
    return world.act(who, type === 'tap' ? { ...intent, power } : intent);
  }

  function perform({ type, share, rise }, direction) {
    if (type === 'dash') return push('dash', direction, rise, between([dash.minPull, dash.maxPull], share));
    return push('tap', direction, rise, 0.5 * tap.reach, share);
  }

  /** Wybór ruchu; null — lepiej chwilę poczekać. */
  function choose() {
    if (foe.controls.guard() !== 'none' && random() < readShare) return null; // atak w obronę to prezent
    // Napieranie z bliska nic nie daje, gdy stykają się części, które nie ranią (D-31): dwa smoki na czterech nogach stały
    // tak głową w głowę do końca każdej rundy, zanim wystająca głowa zaczęła bić (pomiar E16-07, zmiana E18-02).
    if (misses >= config.bot.misses) {
      misses = 0;
      return retreat();
    }
    const direction = towardFoe();
    const space = room(direction);
    const need = guess(Math.max(0, gap()) + hitDepth);
    const canDash = me.controls.dashWait() === 0 && need <= dashTravel[1] && space >= dashTravel[0];
    const type = canDash && random() < dashShare ? 'dash' : 'tap';
    const [shortest, longest] = type === 'dash' ? dashTravel : tapTravel;
    // Przeciwnik jest od strony krawędzi: krok dalej to upadek — chyba że już o niego się opiera, bo wtedy jego ciało
    // zatrzyma ruch. Bez tego wyjątku bot stałby bez końca przy kimś, kto stoi na samej krawędzi (pomiar E16-08).
    if (space < Math.min(shortest, gap() + hitDepth)) return foe.body.grounded() ? retreat() : null;
    const share = Math.max(0, (Math.min(need, space, longest) - shortest) / (longest - shortest));
    const cost = type === 'dash' ? between([dash.minCost, dash.maxCost], share) : between([tap.minCost, tap.maxCost], share);
    if (me.controls.energy() < patience * cost) return null;
    return { type, share, rise: between(lift), isAway: false, at: world.time() + (type === 'dash' ? dashAimS : share * tap.chargeS) };
  }

  /**
   * Odskok w głąb platformy, żeby mieć skąd uderzyć: przy kimś, kto stoi na krawędzi, brakuje już miejsca na sam ruch,
   * i bez tego bot czekał przy nim z pełną energią aż do dogrywki (pomiar E16-07).
   */
  function retreat() {
    const [shortest, longest] = tapTravel;
    const share = Math.min(1, Math.max(0, (runUp - shortest) / (longest - shortest)));
    if (me.controls.energy() < patience * between([tap.minCost, tap.maxCost], share)) return null;
    return { type: 'tap', share, rise: between(lift), isAway: true, at: world.time() + share * tap.chargeS };
  }

  /** Za krawędzią liczy się tylko powrót: szarża do góry i do środka, a w przerwie po niej — stuknięcie od dołu. */
  function rescue(time) {
    plan = null;
    if (lostAt === Infinity) lostAt = time;
    if (time < lostAt + reactionS || time < rescueAt) return;
    // Kto leży na przeciwniku, nie spada i ma czas zebrać siły: kolejne próby bez energii zjadałyby ją na bieżąco i bot
    // wisiałby tak do końca rundy (pomiar E16-08).
    const isFalling = speedOf(me.body, 1) > fallSpeed * size;
    if (!isFalling && me.controls.energy() < patience * dash.minCost) return;
    rescueAt = time + rescueS;
    const inward = x() > maxX ? -1 : 1;
    const rise = returnRise((me.body.centerY() - top) / size, me.fighter, config);
    if (!push('dash', inward, rise, dash.maxPull)) push('tap', inward, 1, 0.5 * tap.reach, 0);
  }

  /** Zauważa nowy atak przeciwnika i czasem postanawia się obronić: tuż przed ciosem, a nie wcześniej niż po reakcji. */
  function watch(time) {
    const attack = foe.controls.attack();
    if (attack === seenAttack) return;
    seenAttack = attack;
    if (attack === 0) return; // nowa runda
    const closing = (speedOf(foe.body, 0) - speedOf(me.body, 0)) * -towardFoe();
    if (closing <= 0 || random() >= guardShare) return;
    const impactS = guess((Math.max(0, gap()) * size) / closing);
    // Cios, który dojdzie szybciej niż reakcja, i tak trafi: spóźniona obrona kosztowałaby energię i przerwę.
    if (impactS > reactionS) guardAt = time + Math.max(reactionS, impactS - 0.5 * parryS);
  }

  /** Obrona ma pierwszeństwo przed własnym ruchem. Zwraca, czy bot jest nią teraz zajęty. */
  function defend(time) {
    if (guardUntil > -Infinity) {
      if (time < guardUntil && me.controls.guard() !== 'none') return true;
      world.act(who, { type: 'guard', down: false });
      guardUntil = -Infinity;
      return false;
    }
    if (time < guardAt) return false;
    guardAt = Infinity;
    if (!world.act(who, { type: 'guard', down: true })) return false;
    guardUntil = time + guardHoldS;
    plan = null;
    return true;
  }

  return {
    step() {
      const time = world.time();
      watch(time);
      // Przed pierwszym atakiem w rundzie nie ma czego liczyć: w odliczaniu mecz odrzuca ruchy bota, a bez tego warunku
      // liczyłyby się jako chybione i runda zaczynałaby się od odskoku.
      if (foe.life() < foeLife || me.controls.attack() === 0) misses = 0;
      foeLife = foe.life();
      if (me.body.isStunned() || me.isOut()) {
        plan = null;
        guardAt = Infinity;
        guardUntil = -Infinity; // ogłuszony i tak ją stracił
        return;
      }
      if (me.body.grounded()) groundedAt = time;
      if (x() < minX || x() > maxX) {
        rescue(time);
        return;
      }
      lostAt = Infinity;
      if (foe.body.isStunned() !== foeStunned) {
        foeStunned = !foeStunned;
        if (foeStunned) thinkAt = Math.min(thinkAt, time + reactionS); // ogłuszonego atakuje się bez namysłu
      }
      if (defend(time)) return;
      if (plan !== null) {
        if (time < plan.at) return;
        const ready = plan;
        plan = null;
        thinkAt = time + between(thinkS);
        // Przeciwnik mógł w tym czasie przeskoczyć na drugą stronę, tam gdzie jest już krawędź.
        const direction = ready.isAway ? -towardFoe() : towardFoe();
        const travel = between(ready.type === 'dash' ? dashTravel : tapTravel, ready.share);
        // Połowa zapasu do krawędzi na to, że w czasie ładowania ciało się chwieje: droga dobrana co do ułamka do wolnego
        // miejsca odpadałaby tu raz za razem i bot stałby gotowy do ciosu (pomiar E16-07).
        const space = room(direction) + edge / 2;
        if (space < (ready.isAway ? travel : Math.min(travel, gap() + hitDepth))) return;
        perform(ready, direction);
        if (!ready.isAway) misses += 1;
        return;
      }
      if (time < thinkAt) return;
      if (time - groundedAt > airS) {
        // Tak długo bez podłoża jest tylko ten, kto leży na przeciwniku: sam nie zejdzie i prawie nie odzyska energii
        // (§3.6). Zbiera więc siły na jeden prawdziwy skok: próby bez energii zjadałyby ją na bieżąco i zostałby tam do
        // końca rundy (pomiar E16-07).
        if (me.controls.energy() < patience * tap.minCost) return;
        push('tap', room(1) > room(-1) ? 1 : -1, 0.5, 0.5 * tap.reach, 0);
        thinkAt = time + between(thinkS);
      } else if (me.body.grounded()) {
        plan = choose();
        if (plan === null) thinkAt = time + 0.5 * between(thinkS);
      }
    },
  };
}
