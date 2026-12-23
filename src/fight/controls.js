// Sterowanie zawodnikiem (E13, kontrakt K-6): zamiary gracza zamienione na ruch jego ciała. Zamiar to zwykły obiekt
// do JSON — tak samo powstaje z myszy i dotyku (ui/fight-input.js), w bocie i w wiadomości od gościa — a sterowanie
// jednego zawodnika rusza tylko jego ciałem, więc stuknięcie nigdy nie popycha przeciwnika.
// Stuknięcie (D-25) odpycha zawodnika od palca: kierunek idzie od miejsca stuknięcia przez środek masy. Kierunek do osi
// najbliższej części (jak w samym szturchnięciu) zawodził obok ciała: palec między stopami odpychał w bok od bliższej
// nogi, zamiast podrzucać (pomiar E13-01: patyczak leciał o 1,1 wielkości w bok z obrotem 35°). Impuls rozkłada silnik
// wokół części najbliższej palcu (body-poke.js), więc ona rusza pierwsza. Przez chwilę po stuknięciu wszystkie ręce
// i nogi są „uderzające” — tylko takie zadają ciosy (D-31, hits.js). Do E14 była to jedna, najbliższa palcowi, ale palec
// jest zawsze po stronie dalszej od przeciwnika: dotykała go w 0–4% stuknięć, a wszystkie — w 94–97% (pomiar E14-03).
// Szarża (D-25, E13-03) to proca zaczepiona na zawodniku: gracz odciąga palec od niego i puszcza, a całe ciało leci
// w przeciwną stronę z prędkością z długości naciągu. Zamiar niesie punkt, w którym palec puścił — jak stuknięcie —
// więc gość i bot nie muszą znać środka masy. Wystrzał zastępuje dotychczasowy ruch, kosztuje dużo i ma przerwę,
// a cios zadany w szarży jest mocniejszy.
// Obrona (D-25, E13-04) to stan, który odczytują ciosy (hits.js). Naciśnięcie otwiera krótkie okno parowania — także gdy
// palec od razu puści — a kto trzyma dłużej, blokuje: blok zabiera energię i ruch, i pęka, gdy energia się skończy.
// Po obronie, w której nic nie sparowano, jest przerwa: parowanie ma kosztować ryzyko, a nie dać się powtarzać.
// Okno liczy się od naciśnięcia, a nie od chwili, w której zamiar dotarł: gość widzi walkę z opóźnieniem (§3.6), więc
// jego obrona mogła zacząć się, zanim host się o niej dowiedział — a cios z tego czasu cofa hits.js.
// Naciśnięcie odrzucone (przerwa, brak energii, ogłuszenie) przepada: trzymany dalej przycisk nie włączy obrony sam,
// bo okno parowania ma otwierać decyzja gracza, a nie koniec kary. Obrona i ogłuszenie gaszą też uderzanie —
// nie atakuje się zza gardy ani wiotkim ciałem.
// Każde działanie kosztuje energię (E13-02) — ten sam mechanizm co skok stworka Zabawy (createEnergy, K-3): wraca
// z czasem, w powietrzu prawie wcale, a gdy jej brakuje, ruch całego ciała jest o tyle słabszy. Dotknięta część ugina
// się zawsze, więc stuknięcie bez energii jest słabe, a nie martwe. Słabe działanie nie jest też uderzeniem: seria
// naładowanych stuknięć bez energii rozpędzała zawodnika tak jak jedno zwykłe i raniłaby za darmo (pomiar E14-03).
// Krokuje je świat walki razem z ciałem (§4.4). Bez DOM (D-16); parametry w fight-config.js (grupa controls).

import { createEnergy } from '../creature/creature.js';
import { logger } from '../utils/logger.js';
import { FIGHT_CONFIG } from './fight-config.js';

/**
 * @typedef {{ type: 'tap', x: number, y: number, power?: number } | { type: 'dash', x: number, y: number }
 *   | { type: 'guard', down: boolean, seenAt?: number }} Intent
 *   zamiar gracza (K-6). tap — stuknięcie w punkcie areny z siłą 0…1 z czasu przytrzymania (tapPower); bez power —
 *   krótkie stuknięcie. dash — szarża: punkt areny, w którym gracz puścił procę; naciąg liczy się od środka masy.
 *   guard — obrona: przycisk wciśnięty (down: true) albo puszczony; seenAt — czas świata z obrazu, na który gracz
 *   patrzył, naciskając (jak w poke z K-3), bez niej — teraz
 */

/**
 * Prędkość wystrzału szarży dla naciągu procy (E13-03). Ta sama funkcja liczy wystrzał i linię celowania, więc gracz
 * widzi to, co się stanie.
 * @param {number} pullX naciąg: położenie palca względem środka masy zawodnika, w jednostkach areny
 * @param {number} pullY
 * @param {boolean} grounded czy zawodnik stoi na platformie: wtedy leci co najmniej niskim łukiem, a część wystrzału
 *   skierowana w platformę przepada
 * @param {number} size wielkość postaci
 * @param {{ x: number, y: number, power: number, cost: number }} out prędkość wystrzału (jednostki areny na sekundę,
 *   przeciwnie do naciągu), siła 0…1 z długości naciągu i koszt wystrzału (część pełnej energii)
 * @param {typeof FIGHT_CONFIG} [config]
 * @returns {boolean} false — wystrzału nie ma: naciąg krótszy niż minPull (rezygnacja), wartość nieskończona albo
 *   stojący zawodnik wycelowany prosto w platformę; out zostaje wtedy bez zmian
 */
export function dashVelocity(pullX, pullY, grounded, size, out, config = FIGHT_CONFIG) {
  const { minPull, maxPull, minSpeed, maxSpeed, lift, minCost, maxCost } = config.controls.dash;
  const length = Math.hypot(pullX, pullY);
  if (!(length >= minPull * size) || !Number.isFinite(length)) return false;
  const power = Math.min(1, (length - minPull * size) / ((maxPull - minPull) * size));
  const speed = (minSpeed + (maxSpeed - minSpeed) * power) * size;
  const x = -pullX / length;
  const y = grounded ? Math.min(-pullY / length, -lift * Math.abs(x)) : -pullY / length;
  if (x === 0 && y === 0) return false;
  out.x = x * speed;
  out.y = y * speed;
  out.power = power;
  out.cost = minCost + (maxCost - minCost) * power;
  return true;
}

/**
 * Siła stuknięcia z czasu przytrzymania palca: od 0 (krótkie stuknięcie) do 1 (pełne ładowanie).
 * @param {number} heldS czas od naciśnięcia do puszczenia w sekundach
 * @param {typeof FIGHT_CONFIG} [config]
 * @returns {number} 0…1; czas ujemny albo nie-liczba to 0
 */
export function tapPower(heldS, config = FIGHT_CONFIG) {
  return typeof heldS === 'number' && heldS > 0 ? Math.min(1, heldS / config.controls.tap.chargeS) : 0;
}

/**
 * @param {import('./fighter-parser.js').Fighter} fighter opis zawodnika (K-5)
 * @param {ReturnType<typeof import('./fighter-body.js').createFighterBody>} body jego ciało
 * @param {typeof FIGHT_CONFIG} [config]
 * @returns {{
 *   act: (intent: Intent, hasParried?: boolean) => boolean,
 *   step: () => void,
 *   striking: (chain: number) => boolean,
 *   attack: () => number,
 *   dashing: () => boolean,
 *   dashWait: () => number,
 *   guard: () => 'none' | 'parry' | 'block',
 *   guardReady: () => boolean,
 *   guardWait: () => number,
 *   parried: () => boolean,
 *   energy: () => number,
 *   reset: () => void,
 * }} act — wykonuje zamiar: true, gdy zadziałał; stuknięcie poza zasięgiem, szarża w przerwie po poprzedniej,
 *   bez wystrzału (dashVelocity) albo w powietrzu bez energii, ruch w czasie obrony, obrona w przerwie albo bez energii, zamiar ogłuszonego i zamiar
 *   z błędnymi danymi (wpis do dziennika) nic nie zmieniają i nic nie kosztują; hasParried — to spóźnione naciśnięcie
 *   obrony sparowało już cios (hits.rewind), więc nie zostawi przerwy; step — upływ jednego kroku symulacji,
 *   przed krokiem ciała; striking — czy część o tym numerze (K-5) jest teraz uderzająca: przez chwilę po stuknięciu
 *   i szarży każda ręka i noga, chyba że zabrakło na nie energii (strikeShare); attack — numer ostatniego uderzenia od
 *   resetu (0 — jeszcze żadnego): jedno działanie zadaje najwyżej jeden cios; dashing — czy zawodnik jest w szarży; dashWait — ile przerwy po szarży zostało: 1 tuż po wystrzale,
 *   0 — szarża gotowa; guard — stan obrony: okno parowania, blok albo nic; guardReady — czy naciśnięcie zostałoby teraz przyjęte (po
 *   przerwie, z energią), nie licząc ogłuszenia; guardWait — ile przerwy po nietrafionej
 *   obronie zostało, 1…0; parried — zgłoszenie od ciosów (hits.js), że w otwartym oknie sparowano cios: ta obrona nie
 *   zostawi przerwy; false, gdy okno nie jest otwarte; energy — ile energii zostało, 0…1; reset — stan jak na
 *   starcie: pełna energia, szarża i obrona gotowe, żadna część nie uderza
 */
export function createControls(fighter, body, config = FIGHT_CONFIG) {
  const { tap, dash, guard, strikeShare } = config.controls;
  // Koszty działań są częściami pełnej energii, więc zwykłe pchnięcie mechanizmu to cała energia.
  const energy = createEnergy({ ...config.controls.energy, pushCost: 1 });
  const stepS = body.stepMs / 1000;
  const reach = tap.reach * fighter.size;
  const aim = { x: 0, y: -1 };
  const shot = { x: 0, y: 0, power: 0, cost: 0 };
  let time = 0;
  let strikeUntil = -Infinity; // do kiedy ręce i nogi są uderzające
  let attack = 0;
  let dashUntil = -Infinity; // do kiedy trwa szarża
  let dashReadyAt = -Infinity; // od kiedy wolno wystrzelić znowu
  let guardHeld = false; // przycisk obrony wciśnięty (po przyjętym naciśnięciu)
  let parryUntil = -Infinity; // do kiedy otwarte jest okno parowania
  let guardReadyAt = -Infinity; // koniec przerwy po nietrafionej obronie
  let parriedNow = false; // czy w tej obronie sparowano cios

  const guardState = () => (time < parryUntil ? 'parry' : guardHeld ? 'block' : 'none');

  /**
   * Nowe uderzenie: ręce i nogi są uderzające przez podany czas; trwającego dłużej nie skraca.
   * @param {number} share jaka część potrzebnej energii była na to działanie; false — za mała na uderzenie
   */
  function strike(seconds, share) {
    if (share < strikeShare) return false;
    attack += 1;
    strikeUntil = Math.max(strikeUntil, time + seconds);
    return true;
  }

  /** Koniec uderzania przed czasem: kończyny przestają być uderzające, a zawodnik nie jest już w szarży. */
  function dropStrikes() {
    strikeUntil = -Infinity;
    dashUntil = -Infinity;
  }

  /** Koniec trzymania obrony: puszczony przycisk albo blok, który pękł. Bez sparowanego ciosu zostaje przerwa. */
  function endGuard() {
    guardHeld = false;
    // Okno parowania po krótkim naciśnięciu trwa do swojego końca, więc przerwa liczy się dopiero od niego.
    if (!parriedNow) guardReadyAt = Math.max(time, parryUntil) + guard.recoverS;
  }

  const guardReady = () => !guardHeld && time >= guardReadyAt && energy.level() >= guard.parryCost;

  function setGuard(down, seenAt, hasParried) {
    if (!down) {
      if (!guardHeld) return false;
      endGuard();
      return true;
    }
    if (!guardReady()) return false;
    energy.spend(true, guard.parryCost);
    guardHeld = true;
    parriedNow = hasParried;
    parryUntil = Math.min(time, seenAt) + guard.parryS; // naciśnięcie nie jest z przyszłości, choćby zegar gościa się mylił
    dropStrikes(); // obrona w locie kończy szarżę jako atak: lot zostaje, cios nie
    return true;
  }

  function tapAt(x, y, power) {
    // Od palca przez środek masy; palec dokładnie w nim — w górę.
    const dx = body.centerX() - x;
    const dy = body.centerY() - y;
    const distance = Math.hypot(dx, dy);
    aim.x = distance > 1e-6 * fighter.size ? dx / distance : 0;
    aim.y = distance > 1e-6 * fighter.size ? dy / distance : -1;
    const strength = tap.minStrength + (tap.maxStrength - tap.minStrength) * power;
    const cost = tap.minCost + (tap.maxCost - tap.minCost) * power;
    // Chybione stuknięcie nic nie kosztuje, więc płaci się dopiero po trafieniu.
    const grounded = body.grounded();
    const share = energy.preview(grounded, cost);
    if (body.poke(x, y, { reach, strength, whole: share, aim }) === null) return false;
    energy.spend(grounded, cost);
    if (strike(tap.strikeS, share)) dashUntil = -Infinity; // nowe uderzenie nie jest już ciosem z szarży
    return true;
  }

  /** Szarża (E13-03): całe ciało wystrzelone od palca, z prędkością z długości naciągu. */
  function dashFrom(x, y) {
    if (time < dashReadyAt) return false;
    const grounded = body.grounded();
    if (!dashVelocity(x - body.centerX(), y - body.centerY(), grounded, fighter.size, shot, config)) return false;
    const share = energy.preview(grounded, shot.cost);
    if (!(share > 0)) return false; // w powietrzu bez energii nie ma czym wystrzelić
    energy.spend(grounded, shot.cost);
    // Wystrzał zastępuje dotychczasowy ruch, a nie dodaje się do niego — szarża ratuje też spadającego. Gdy energii
    // brakuje, ciało przechodzi tylko część drogi od prędkości, którą ma, do prędkości wystrzału: inaczej słaba
    // szarża zatrzymywałaby rozpędzonego zawodnika w miejscu.
    let [mass, speedX, speedY] = [0, 0, 0];
    for (let i = 0; i < body.masses.length; i += 1) {
      mass += body.masses[i];
      speedX += body.masses[i] * body.velocities[2 * i];
      speedY += body.masses[i] * body.velocities[2 * i + 1];
    }
    speedX /= mass;
    speedY /= mass;
    body.launch(speedX + share * (shot.x - speedX), speedY + share * (shot.y - speedY));
    dashReadyAt = time + dash.cooldownS;
    if (strike(dash.strikeS, share)) dashUntil = time + dash.strikeS;
    return true;
  }

  return {
    act(intent, hasParried = false) {
      if (intent === null || typeof intent !== 'object') {
        logger.warn('fight', 'zamiar gracza nie jest obiektem');
        return false;
      }
      const { type, x, y } = intent;
      if (type === 'guard') {
        const { down, seenAt = time } = intent;
        if (typeof down !== 'boolean' || !Number.isFinite(seenAt)) {
          logger.warn('fight', 'zamiar „guard” bez stanu przycisku albo z błędną chwilą');
          return false;
        }
        // Naciśnięcie ogłuszonego przepada, jak każde odrzucone; puszczenie przyjmujemy zawsze — ogłuszenie mogło
        // przyjść w tym samym kroku, zanim sterowanie zdjęło obronę.
        return down && body.isStunned() ? false : setGuard(down, seenAt, hasParried);
      }
      if (type !== 'tap' && type !== 'dash') {
        // Bez treści typu: zamiar przyjdzie też z sieci (E17), dziennik rozróżnia wpisy po treści, a wartość,
        // której nie da się zamienić na napis, rzuciłaby tu wyjątek.
        logger.warn('fight', `nieznany typ zamiaru gracza (${typeof type})`);
        return false;
      }
      const power = type === 'tap' ? (intent.power ?? 0) : 0;
      if (!Number.isFinite(x) || !Number.isFinite(y) || typeof power !== 'number' || Number.isNaN(power)) {
        logger.warn('fight', `zamiar „${type}” z błędnym punktem albo siłą`);
        return false;
      }
      // Obrona zabiera ruch: w oknie parowania i w bloku zawodnik nie stuka i nie szarżuje.
      if (body.isStunned() || guardState() !== 'none') return false;
      return type === 'tap' ? tapAt(x, y, Math.min(1, Math.max(0, power))) : dashFrom(x, y);
    },
    step() {
      time += stepS;
      if (body.isStunned()) {
        // Ogłuszony traci obronę od razu; przerwy to nie zostawia — ogłuszenie jest karą samo w sobie. Wiotkie
        // kończyny nie zadają też ciosów.
        guardHeld = false;
        parryUntil = -Infinity;
        dropStrikes();
      }
      const state = guardState();
      if (state === 'block') {
        // Blok zjada energię zamiast dawać jej wracać, a bez niej pęka.
        energy.spend(true, guard.blockDrain * stepS);
        if (energy.level() <= 0) endGuard();
      } else if (state === 'none') energy.step(stepS, body.grounded());
    },
    striking: (chain) => strikeUntil > time && fighter.chains[chain].strikes,
    attack: () => attack,
    dashing: () => dashUntil > time,
    dashWait: () => Math.min(1, Math.max(0, (dashReadyAt - time) / dash.cooldownS)),
    guard: guardState,
    guardReady,
    guardWait: () => Math.min(1, Math.max(0, (guardReadyAt - time) / guard.recoverS)),
    parried() {
      if (!(time < parryUntil)) return false;
      parriedNow = true;
      guardReadyAt = -Infinity; // krótkie naciśnięcie mogło już zapisać przerwę przy puszczeniu
      return true;
    },
    energy: energy.level,
    reset() {
      strikeUntil = -Infinity;
      attack = 0;
      dashUntil = -Infinity;
      dashReadyAt = -Infinity;
      guardHeld = false;
      parryUntil = -Infinity;
      guardReadyAt = -Infinity;
      parriedNow = false;
      energy.refill();
    },
  };
}
