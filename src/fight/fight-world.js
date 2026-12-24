// Świat walki (E12-02, kontrakt K-6): arena i zawodnicy liczeni razem stałym krokiem (§4.4), niezależnie od liczby
// klatek. Krok prowadzi wszystkie ciała fazami silnika (E14-02, K-3 wersja 10): każdy podkrok zaczynają razem,
// razem przechodzą przebiegi poprawek i razem go kończą — żaden zawodnik nie jest policzony „do końca” przed drugim.
// Dzięki temu zderzenie (contacts.js) jest zwykłą poprawką w tej samej pętli co połączenia i podłoże.
// Nie zna DOM, sieci ani wejścia: scena (fight-scene.js) pyta go o pozy, zamiary graczy przyjmuje jako dane
// (act, E13-01), a o ciosach (hits.js, E14-03) mówi zdarzeniami, z których skorzystają ekran, dźwięk i sieć. Dzięki temu
// ten sam świat działa w grze u hosta, w testach etapu i w pojedynku botów.

import { logger } from '../utils/logger.js';
import { createArena, isOut } from './arena.js';
import { createContacts } from './contacts.js';
import { createControls } from './controls.js';
import { createFacing, staysAbove } from './facing.js';
import { FIGHT_CONFIG } from './fight-config.js';
import { createFighterBody } from './fighter-body.js';
import { createHits } from './hits.js';
import { createPoseTrail } from './pose-trail.js';
import { createSlowMotion } from './slow-motion.js';
import { createVictoryDance } from './victory-dance.js';

/**
 * @param {ReadonlyArray<import('./fighter-parser.js').Fighter>} fighters zawodnicy (K-5) w kolejności miejsc startu
 * @param {typeof FIGHT_CONFIG} [config]
 * @returns {{
 *   arena: import('./arena.js').Arena,
 *   fighters: ReadonlyArray<{ fighter: import('./fighter-parser.js').Fighter,
 *     body: ReturnType<typeof createFighterBody>, isOut: () => boolean, life: () => number, controls: Pick<ReturnType<typeof createControls>,
 *     'striking' | 'attack' | 'dashing' | 'dashWait' | 'guard' | 'guardReady' | 'guardWait' | 'parried' | 'energy'> }>,
 *   act: (index: number, intent: import('./controls.js').Intent) => boolean,
 *   update: (elapsedMs: number) => number,
 *   show: (index: number, skin: ReturnType<typeof import('./fighter-skin.js').createFighterSkin>) => void,
 *   drainFrom: (time: number) => void,
 *   celebrate: (index: number) => void,
 *   reset: () => void,
 *   time: () => number,
 *   shownTime: () => number,
 *   subscribe: (listener: (event: import('./hits.js').FightEvent) => void) => () => void,
 * }} fighters — controls: stan sterowania zawodnika do odczytu i zgłoszenie sparowanego ciosu (controls.js) — zamiary
 *   przyjmuje tylko act, a krok i reset sterowania prowadzi świat; isOut: zawodnik wypadł z areny; spada dalej, bo na
 *   wysokim ekranie widać jeszcze miejsce pod kadrem, ale do gry już nie wraca; life — życie 0…1; act — zamiar gracza
 *   (K-6) dla jego zawodnika o tym numerze: true, gdy zadziałał; kto wypadł, już nie steruje, a zamiar z seenAt działa na
 *   ciało z tamtej chwili (stuknięcie, szarża) albo cofa cios (obrona); update — przesuwa świat o miniony czas i zwraca
 *   liczbę wykonanych kroków; po ciosie walka na chwilę staje: czas gry wtedy nie płynie, a zamiary są przyjmowane; po
 *   ostatnim ciosie płynie przez chwilę wolniej (slow-motion.js); show — wpisuje do skóry pozę zawodnika na tę chwilę
 *   (między krokami ruch jest równy także na ekranie 144 Hz); shownTime — chwila świata, którą pokazuje show: to, co
 *   scena porusza sama (krople tuszu), według time skakałoby o cały krok; drainFrom — dogrywka od tej chwili świata, do
 *   resetu: życie obu ubywa samo, bez zdarzeń, aż do nokautu (hits.js); celebrate — ten zawodnik tańczy aż do resetu
 *   (victory-dance.js); reset — wszyscy na miejscach startu, w pozie z rysunku; time — czas świata w sekundach; subscribe
 *   — zdarzenia walki (zamrożone), zwraca wypisanie się. Słuchacze dostają je w kolejności, na końcu update, a nie w
 *   środku kroku: wolno im wtedy wołać act i reset (reset kasuje zdarzenia, które jeszcze czekają)
 */
export function createFightWorld(fighters, config = FIGHT_CONFIG) {
  const arena = createArena(config.arena);
  if (fighters.length === 0 || fighters.length > arena.starts.length) {
    throw new TypeError(`Świat walki ma od 1 do ${arena.starts.length} zawodników, a nie ${fighters.length}.`);
  }
  const out = fighters.map(() => false);
  // Pełne sterowanie zostaje w świecie; na zewnątrz idą same odczyty i zgłoszenie parowania. Zamiar podany wprost
  // ominąłby regułę „kto wypadł, nie steruje”, a dodatkowy krok przyspieszyłby zegar przerw.
  const steering = [];
  const trails = [];
  const entries = fighters.map((fighter, index) => {
    const body = createFighterBody(fighter, config);
    body.setGround(arena.platform);
    const controls = createControls(fighter, body, config);
    steering.push(controls);
    trails.push(createPoseTrail(body, config.controls.seenS));
    const { striking, attack, dashing, dashWait, guard, guardReady, guardWait, parried, energy } = controls;
    const state = Object.freeze({ striking, attack, dashing, dashWait, guard, guardReady, guardWait, parried, energy });
    return Object.freeze({ fighter, body, controls: state, isOut: () => out[index], life: () => hits.life(index) });
  });
  const listeners = new Set();
  const events = []; // zdarzenia, które czekają na koniec update
  const slowMotion = createSlowMotion(config.finale.slow);
  const hits = createHits(entries, (event) => {
    events.push(event);
    // Spóźnione parowanie cofa ostatni cios, więc cofa też zwolnienie — chyba że ciosy padły naraz i życia nie ma
    // także atakujący.
    if (event.type === 'hit' && event.life === 0) slowMotion.start();
    else if (event.type === 'parry' && event.late && entries.every(({ life }) => life() > 0)) slowMotion.stop();
  }, config);
  const { minX, maxX } = arena.platform;
  const dances = entries.map((entry) => createVictoryDance(entry, (minX + maxX) / 2, config));
  // Wszystkie ciała powstają z tych samych ustawień, więc mają ten sam krok i tyle samo podkroków i przebiegów.
  const { stepMs, substeps, passes } = entries[0].body;
  const count = entries.length;
  const contacts =
    count === 2
      ? createContacts(entries[0], entries[1], { ...config.contacts, size: config.arena.fighterSize, dt: stepMs / 1000 / substeps })
      : null; // sam na arenie nie ma z kim się zderzyć
  // Odbite ciało musi się zmieścić obok przeciwnika i nad platformą.
  const turnDepth = config.contacts.turnDepth * config.arena.fighterSize;
  const canTurn = (index) => staysAbove(entries[index], arena.platform, turnDepth) && contacts.canTurn(index);
  const facing = createFacing(entries, canTurn, config);
  let accumulator = 0;
  let time = 0;
  let frozen = 0; // ile kroków walka jeszcze stoi po ciosie
  let isTouching = false; // czy w ostatnim kroku zawodnicy się dotykali
  const touch = (chainA, chainB, speed, x, y) => {
    isTouching = true;
    hits.touch(chainA, chainB, speed, x, y);
  };
  /** Po której stronie zawodnika jest dotknięty przeciwnik; 0 — nie dotyka. */
  const foeSide = (index) => (!isTouching ? 0 : entries[1 - index].body.centerX() >= entries[index].body.centerX() ? 1 : -1);
  let isStill = false; // od zatrzymania nie było kroku: poza jest gotowa, bez wygładzania między krokami

  function reset() {
    entries.forEach(({ body }, index) => {
      body.place(arena.starts[index].x, arena.starts[index].y);
      steering[index].reset();
      dances[index].stop();
      trails[index].clear();
      trails[index].record(time);
      out[index] = false;
    });
    facing.reset();
    slowMotion.stop();
    hits.reset();
    contacts?.reset();
    events.length = 0; // zdarzenia, których słuchacze jeszcze nie dostali, są z poprzedniej rundy
    accumulator = 0;
    frozen = 0;
    isTouching = false;
    isStill = false;
  }
  reset();

  function step() {
    isStill = false;
    facing.step();
    for (let i = 0; i < count; i += 1) {
      steering[i].step(foeSide(i));
      dances[i].step();
      const repaired = entries[i].body.prepare();
      // Zdrowe ciało nie wymaga napraw: to błąd kodu, który je ruszał, więc ma zostawić ślad (§4.1).
      if (repaired > 0) logger.warn('fight', `wartości nieskończone w ciele zawodnika ${i} — naprawione węzły: ${repaired}`);
    }
    for (let part = 0; part < substeps; part += 1) {
      for (let i = 0; i < count; i += 1) entries[i].body.begin();
      contacts?.begin();
      for (let pass = 0; pass < passes; pass += 1) {
        for (let i = 0; i < count; i += 1) entries[i].body.settle();
        contacts?.settle();
      }
      contacts?.finish();
      for (let i = 0; i < count; i += 1) entries[i].body.finish();
    }
    time += stepMs / 1000;
    for (const trail of trails) trail.record(time);
    isTouching = false;
    contacts?.collect(touch);
    // Zatrzymanie liczy się w krokach, a nie w klatkach, więc podział czasu na klatki nie zmienia walki.
    frozen = Math.round((1000 * hits.step(time)) / stepMs);
    isStill = frozen > 0;
    for (let i = 0; i < count; i += 1) {
      const { body } = entries[i];
      if (out[i] || !isOut(arena, body.centerX(), body.centerY())) continue;
      out[i] = true;
      hits.fall(i, time);
    }
  }

  /** Oddaje słuchaczom zebrane zdarzenia; błąd jednego nie zatrzymuje walki ani pozostałych. */
  function announce() {
    while (events.length > 0) {
      const event = events.shift();
      for (const listener of [...listeners]) {
        try {
          listener(event);
        } catch (error) {
          logger.error(`fight:${event.type}`, error);
        }
      }
    }
  }

  return {
    arena,
    fighters: Object.freeze(entries),
    act(index, intent) {
      if (!Number.isInteger(index) || index < 0 || index >= entries.length) {
        logger.warn('fight', `zamiar dla zawodnika, którego nie ma: ${typeof index === 'number' ? index : typeof index}`);
        return false;
      }
      if (out[index]) return false;
      // Spóźniona obrona (§3.6) najpierw cofa cios, który miała sparować: trafiony odzyskuje siły, więc sterowanie
      // przyjmie naciśnięcie jak każde inne, a obrona liczy się jako udana.
      const hasParried = intent?.type === 'guard' && intent.down === true && hits.rewind(index, intent.seenAt, time);
      const isAimed = intent?.type === 'tap' || intent?.type === 'dash';
      return steering[index].act(intent, { hasParried, seen: isAimed ? trails[index].at(intent.seenAt) : null });
    },
    update(elapsedMs) {
      // Powrót z nieaktywnej karty nie nadrabia minut jednym razem (§4.4), a błędny czas klatki to zero.
      accumulator += slowMotion.scale(elapsedMs > 0 ? Math.min(elapsedMs, config.world.maxFrameMs) : 0);
      let steps = 0;
      while (accumulator >= stepMs) {
        accumulator -= stepMs;
        if (frozen > 0) {
          frozen -= 1;
          continue;
        }
        step();
        steps += 1;
      }
      if (events.length > 0) announce();
      return steps;
    },
    show(index, skin) {
      entries[index].body.show(skin, isStill ? 1 : accumulator / stepMs);
    },
    drainFrom: hits.drainFrom,
    celebrate(index) {
      if (!out[index]) dances[index].start(); // kto wypadł, ten tylko spada
    },
    reset,
    time: () => time,
    shownTime: () => time - (isStill ? 0 : stepMs - accumulator) / 1000,
    subscribe(listener) {
      if (typeof listener !== 'function') throw new TypeError('Słuchacz walki musi być funkcją (K-6).');
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
