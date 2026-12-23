// Ciosy i życie (E14-03, D-26, D-31): które dotknięcie dwóch zawodników jest ciosem i ile zabiera. Rani tylko ręka albo
// noga uderzająca — pchnięta stuknięciem albo niesiona szarżą (controls.js) — i tylko rozpędzona: obrażenia rosną
// z prędkością, z jaką części się zbliżały, a poniżej progu dotyk nie rani. Głowa i kręgosłup jedynie odpychają.
// Jedno działanie gracza zadaje najwyżej jeden cios, pierwszym dotknięciem ponad progiem: zawodnicy po zderzeniu jeszcze
// przez chwilę się o siebie opierają i każdy krok liczyłby się osobno, a pierwsze dotknięcie i tak jest prawie zawsze
// najszybsze (pomiar E14-03: mediana 98–100% najszybszego).
// Cios jest liczony dopiero wtedy, gdy znane są wszystkie dotknięcia kroku: obaj mogą trafić się naraz, a wynik nie
// zależy od tego, którego policzono pierwszego (§3.6): skutek jednego ciosu nie zmienia drugiego, bo kto się broni, ten
// nie uderza (controls.js). Dotknięcia podaje contacts.js, a kolejność kroku trzyma świat.
// Skutki (D-25): trafiony odlatuje od atakującego — zderzenie samo go popycha, a odrzut dokłada tyle, żeby cios było
// widać — po mocniejszym ciosie na chwilę wiotczeje, a cała walka na ułamek sekundy staje, żeby oko zdążyło go
// zobaczyć. Blok osłabia cios i nie pozwala ogłuszyć. Parowanie odwraca role: broniący się nie traci nic, a atakujący
// odskakuje ogłuszony.
// Koniec (D-26): komu skończy się życie, ten pada wiotki — nokaut — a kto wypadnie z areny, przegrywa od razu. Każdy
// przegrywa najwyżej raz, a obaj mogą przegrać naraz; kto wygrał rundę, rozstrzyga mecz (E16).
// Korekta wstecz (§3.6): gość widzi walkę z opóźnieniem, więc jego obrona potrafi dotrzeć po ciosie, choć nacisnął
// przycisk przed nim. Taki cios zostaje cofnięty — życie wraca, a ogłuszony jest atakujący — ale przebytej drogi się nie
// cofa, bo skok obrazu byłby gorszy niż odrzut. Dlatego nokaut jest ogłaszany dopiero, gdy nie da się już go cofnąć:
// ciało pada od razu, a mecz nie musi umieć odwołać końca rundy. Gdy w tym czasie wypadnie zwycięzca, nokaut jest
// ogłaszany natychmiast, przed jego wypadnięciem: rundę przegrywa ten, komu życie skończyło się wcześniej.
// Bez DOM (D-16); parametry w fight-config.js (grupa hits).

import { FIGHT_CONFIG } from './fight-config.js';

/**
 * @typedef {Readonly<{ type: 'hit', time: number, attacker: number, victim: number, limb: number, part: number,
 *   x: number, y: number, speed: number, damage: number, life: number, head: boolean, dash: boolean,
 *   blocked: boolean }>} HitEvent
 *   cios: time — czas świata w sekundach; attacker, victim — numery zawodników; limb — uderzająca część atakującego,
 *   part — trafiona część (numery łańcuchów K-5); x, y — miejsce w jednostkach areny; speed — prędkość zbliżania
 *   w wielkościach postaci na sekundę; damage — ile życia zabrał (część pełnego), life — ile trafionemu zostało, 0…1;
 *   head — trafiona głowa; dash — cios z szarży; blocked — osłabiony blokiem
 * @typedef {Readonly<{ type: 'parry', time: number, attacker: number, victim: number, limb: number, part: number,
 *   x: number, y: number, speed: number, life: number, late: boolean }>} ParryEvent
 *   sparowany cios: pola jak w ciosie, victim — ten, kto sparował; życia nikt nie stracił, a ogłuszony jest attacker;
 *   life — życie victim po parowaniu; late — korekta wstecz: ten cios był już zdarzeniem „hit”, a zabrane życie wróciło
 * @typedef {Readonly<{ type: 'ko', time: number, since: number, attacker: number, victim: number }>} KnockOutEvent
 *   nokaut: victim stracił życie; ogłaszany, gdy minie czas na korektę ostatniego ciosu; since — chwila tego ciosu:
 *   gdy przegrali obaj, rozstrzyga ona, a nie time
 * @typedef {Readonly<{ type: 'ringout', time: number, since: number, victim: number }>} RingOutEvent victim wypadł
 *   z areny; since równe time
 * @typedef {HitEvent | ParryEvent | KnockOutEvent | RingOutEvent} FightEvent
 */

/**
 * Obrażenia ciosu jako część pełnego życia.
 * @param {number} speed prędkość zbliżania, w wielkościach postaci na sekundę
 * @param {boolean} head trafiona głowa
 * @param {boolean} dash cios z szarży
 * @param {typeof FIGHT_CONFIG} [config]
 * @returns {number} 0 — za wolno na cios
 */
export function hitDamage(speed, head, dash, config = FIGHT_CONFIG) {
  const { minSpeed, damagePerSpeed, maxDamage, headFactor, dashFactor } = config.hits;
  if (!(speed >= minSpeed)) return 0;
  return Math.min(maxDamage, damagePerSpeed * speed * (head ? headFactor : 1) * (dash ? dashFactor : 1));
}

/**
 * @param {ReadonlyArray<{ fighter: import('./fighter-parser.js').Fighter,
 *   body: Pick<ReturnType<typeof import('./fighter-body.js').createFighterBody>,
 *     'velocities' | 'centerX' | 'centerY' | 'grounded' | 'launch' | 'stun' | 'isStunned' | 'knockOut' | 'wake'>,
 *   controls: Pick<ReturnType<typeof import('./controls.js').createControls>,
 *     'striking' | 'dashing' | 'attack' | 'guard' | 'guardReady' | 'parried'> }>} entries zawodnicy w kolejności numerów
 * @param {(event: FightEvent) => void} emit odbiorca zdarzeń
 * @param {typeof FIGHT_CONFIG} [config]
 * @returns {{
 *   touch: (chainA: number, chainB: number, speed: number, x: number, y: number) => void,
 *   step: (time: number) => number,
 *   fall: (index: number, time: number) => void,
 *   rewind: (index: number, seenAt: number, time: number) => boolean,
 *   life: (index: number) => number,
 *   reset: () => void,
 * }} touch — dotknięcie części dwóch zawodników w tym kroku, prosto z contacts.collect; step — koniec kroku: zamienia
 *   zebrane dotknięcia na ciosy i ich skutki; zwraca, na ile sekund walka ma stanąć (0 — wcale); fall —
 *   zawodnik wypadł z areny; rewind — obrona naciśnięta w chwili seenAt dotarła teraz: cofa cios, który by sparowała; false —
 *   nie było takiego; life — życie zawodnika, 1 — pełne, 0 — nic; reset — pełne życie, bez ciosów w toku
 */
export function createHits(entries, emit, config = FIGHT_CONFIG) {
  const { push, stun, pause, block, parry } = config.hits;
  const { parryS, rewindS } = config.controls.guard;
  const lives = entries.map(() => 1);
  const landed = entries.map(() => 0); // numer działania, które już zadało cios
  const beaten = entries.map(() => false); // przegrana już ogłoszona
  const fatalAt = entries.map(() => 0); // chwila ciosu, który odebrał resztę życia
  const last = []; // ciosy, które można jeszcze cofnąć: { event, open — czy trafiony mógł się wtedy bronić }
  // Najmocniejsze dotknięcie kroku dla każdego atakującego; damage równe zeru — nie było ciosu.
  const best = entries.map(() => ({ damage: 0, limb: -1, part: -1, speed: 0, x: 0, y: 0, head: false, dash: false }));

  /** Czy część limb zawodnika attacker, dotykając części part drugiego, zadaje cios — i czy mocniejszy niż dotąd. */
  function consider(attacker, limb, part, speed, x, y) {
    const { controls } = entries[attacker];
    if (!controls.striking(limb) || landed[attacker] === controls.attack() || beaten[attacker] || beaten[1 - attacker]) return;
    const head = entries[1 - attacker].fighter.chains[part].role === 'head';
    const dash = controls.dashing();
    const damage = hitDamage(speed, head, dash, config);
    const blow = best[attacker];
    if (damage <= blow.damage) return;
    Object.assign(blow, { damage, limb, part, speed, x, y, head, dash });
  }

  const away = { x: 0, y: -1 };

  /**
   * Kierunek od zawodnika from do zawodnika index, środkami mas — a nie kierunek samego styku, bo ten bywa przypadkowy:
   * ręka zaczepiona od góry wbijałaby trafionego w platformę. Stojący leci co najmniej niskim łukiem, jak w szarży:
   * samo pchnięcie po podłożu zjada tarcie.
   */
  function aimAway(index, from) {
    const { body } = entries[index];
    const dx = body.centerX() - entries[from].body.centerX();
    const dy = body.centerY() - entries[from].body.centerY();
    const distance = Math.hypot(dx, dy);
    away.x = distance > 0 ? dx / distance : 0;
    away.y = distance > 0 ? dy / distance : -1;
    if (body.grounded()) away.y = Math.min(away.y, -push.lift * Math.abs(away.x));
  }

  /** Odrzut: całe ciało dostaje dodatkową prędkość (wielkości/s) od przeciwnika. */
  function shove(index, from, speed) {
    aimAway(index, from);
    const { velocities } = entries[index].body;
    const { size } = entries[index].fighter;
    for (let i = 0; i < velocities.length; i += 2) {
      velocities[i] += away.x * speed * size;
      velocities[i + 1] += away.y * speed * size;
    }
  }

  /** Cios, którego nie sparowano. Zwraca, na ile walka ma stanąć. */
  function land(attacker, time, blocked) {
    const { limb, part, speed, x, y, head, dash, damage: full } = best[attacker];
    const victim = 1 - attacker;
    const before = lives[victim];
    if (before === 0) return 0; // nie ma już czego zabrać
    const damage = Math.min(before, full * (blocked ? block.damage : 1));
    const { body, controls } = entries[victim];
    const open = controls.guardReady() && !body.isStunned();
    lives[victim] = before - damage;
    shove(victim, attacker, push.perSpeed * speed * (blocked ? block.push : 1));
    if (lives[victim] === 0) {
      fatalAt[victim] = time;
      body.knockOut();
    } else if (!blocked && full >= stun.minDamage) body.stun(Math.min(stun.maxS, stun.perDamage * full));
    const event = Object.freeze({ type: 'hit', time, attacker, victim, limb, part, x, y, speed, damage, life: lives[victim], head, dash, blocked });
    last.push({ event, open });
    emit(event);
    return Math.min(pause.maxS, pause.perDamage * damage);
  }

  /** Sparowany cios: atakujący odskakuje ogłuszony. */
  function reflect(attacker, time, { limb, part, speed, x, y }, late) {
    const victim = 1 - attacker;
    const { body, fighter } = entries[attacker];
    aimAway(attacker, victim);
    // Prędkość zamiast dodatku: rozpędzony szarżą ma zawrócić, a nie tylko zwolnić.
    body.launch(away.x * parry.push * fighter.size, away.y * parry.push * fighter.size);
    body.stun(parry.stunS);
    emit(Object.freeze({ type: 'parry', time, attacker, victim, limb, part, x, y, speed, life: lives[victim], late }));
  }

  /** Ogłasza przegraną zawodnika, jeśli jeszcze nie przegrał. */
  function lose(index, event) {
    if (beaten[index]) return;
    beaten[index] = true;
    emit(Object.freeze(event));
  }

  const knockOut = (index, time) => lose(index, { type: 'ko', time, since: fatalAt[index], attacker: 1 - index, victim: index });

  return {
    touch(chainA, chainB, speed, x, y) {
      const pace = speed / config.arena.fighterSize; // jedna miara dla obu, także gdy są różnej wielkości (D-40)
      consider(0, chainA, chainB, pace, x, y);
      consider(1, chainB, chainA, pace, x, y);
    },
    step(time) {
      let stop = 0;
      for (let attacker = 0; attacker < entries.length; attacker += 1) {
        if (best[attacker].damage === 0) continue;
        landed[attacker] = entries[attacker].controls.attack();
        const { controls } = entries[1 - attacker];
        const guard = controls.guard();
        if (guard === 'parry') {
          controls.parried();
          reflect(attacker, time, best[attacker], false);
          stop = Math.max(stop, parry.pauseS);
        } else stop = Math.max(stop, land(attacker, time, guard === 'block'));
        best[attacker].damage = 0;
      }
      // Ciosu starszego niż okno korekty nic już nie cofnie, więc jeśli był ostatni, nokaut jest pewny.
      while (last.length > 0 && time - last[0].event.time > rewindS) {
        const { victim } = last.shift().event;
        if (lives[victim] === 0 && !last.some(({ event }) => event.victim === victim)) knockOut(victim, time);
      }
      return stop;
    },
    fall(index, time) {
      // Kto wypada już znokautowany, przegrał przez nokaut, a gdy wypada zwycięzca, najpierw przegrywa znokautowany.
      for (let i = 0; i < entries.length; i += 1) if (lives[i] === 0) knockOut(i, time);
      lose(index, { type: 'ringout', time, since: time, victim: index });
    },
    rewind(index, seenAt, time) {
      const { body, controls } = entries[index];
      if (!Number.isFinite(seenAt) || beaten[index] || !controls.guardReady()) return false;
      // To samo okno, które otworzyłoby sterowanie, gdyby naciśnięcie dotarło od razu. Ciosów zbyt dawnych nie ma już
      // na liście, więc wymyślona przez gościa chwila niczego starszego nie cofnie; czy świeża jest prawdziwa, sprawdza
      // sieć (E17-04).
      const from = Math.min(time, seenAt);
      const first = last.findIndex(({ event, open }) => open && event.victim === index && event.time > from && event.time < from + parryS);
      if (first < 0) return false;
      const { event } = last[first];
      // Sparowany atakujący byłby ogłuszony, więc jego następnych ciosów też by nie było.
      for (let i = last.length - 1; i >= first; i -= 1) {
        if (last[i].event.victim !== index) continue;
        lives[index] = Math.min(1, lives[index] + last[i].event.damage);
        last.splice(i, 1);
      }
      body.wake();
      reflect(event.attacker, time, event, true);
      return true;
    },
    life: (index) => lives[index],
    reset() {
      lives.fill(1);
      landed.fill(0);
      beaten.fill(false);
      last.length = 0;
      for (const blow of best) blow.damage = 0;
    },
  };
}
