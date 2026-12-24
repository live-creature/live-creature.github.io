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
// Stuknięcie i szarża gościa dochodzą spóźnione (§3.6): palec był tam, gdzie gość widział zawodnika, a nie tam, gdzie on
// teraz jest. Świat podaje wtedy ciało z tamtej chwili (pose-trail.js) i to z niego wynika, w co palec trafił i dokąd
// odpycha; ruch, energię i podłoże liczy się z bieżącej.
// Obrona (D-25, E13-04) to stan, który odczytują ciosy (hits.js). Naciśnięcie otwiera krótkie okno parowania — także gdy
// palec od razu puści — a kto trzyma dłużej, blokuje: blok zabiera energię i ruch, i pęka, gdy energia się skończy.
// Po obronie, w której nic nie sparowano, jest przerwa: parowanie ma kosztować ryzyko, a nie dać się powtarzać.
// Okno liczy się od naciśnięcia, a nie od chwili, w której zamiar dotarł: gość widzi walkę z opóźnieniem (§3.6), więc
// jego obrona mogła zacząć się, zanim host się o niej dowiedział — a cios z tego czasu cofa hits.js.
// Naciśnięcie odrzucone (przerwa, brak energii, ogłuszenie) przepada: trzymany dalej przycisk nie włączy obrony sam,
// bo okno parowania ma otwierać decyzja gracza, a nie koniec kary. Obrona i ogłuszenie gaszą też uderzanie —
// nie atakuje się zza gardy ani wiotkim ciałem.
// Marsz (E16-08, D-39) to stan, nie działanie: gracz wychyla drążek i zawodnik idzie, dopóki drążek jest wychylony. Nic nie
// kosztuje i nie jest uderzeniem. Obrona i ogłuszenie go wstrzymują, a prośba zostaje — po nich zawodnik idzie dalej,
// bez ponownego wychylania drążka. Marsz ma tylko telefon (na komputerze jest mysz), więc nie może dawać przewagi: idący
// staje na dotkniętym przeciwniku, zamiast go spychać — stojący tracił tak do 3 wielkości w 3 s — a prędkość marszu nie
// dodaje się do skoku, bo z marszu niósł on o dwie trzecie dalej i mocniej bił (pomiar E16-08).
// Każde działanie kosztuje energię (E13-02) — ten sam mechanizm co skok stworka Zabawy (createEnergy, K-3): wraca
// z czasem, w powietrzu prawie wcale, a gdy jej brakuje, ruch całego ciała jest o tyle słabszy. Dotknięta część ugina
// się zawsze, więc stuknięcie bez energii jest słabe, a nie martwe. Słabe działanie nie jest też uderzeniem: seria
// naładowanych stuknięć bez energii rozpędzała zawodnika tak jak jedno zwykłe i raniłaby za darmo (pomiar E14-03).
// Krokuje je świat walki razem z ciałem (§4.4). Bez DOM (D-16); parametry w fight-config.js (grupa controls).

import { createEnergy } from '../creature/creature.js';
import { logger } from '../utils/logger.js';
import { FIGHT_CONFIG } from './fight-config.js';
import { factorOf } from './fighter-traits.js';

// Naciąg krótszy od minPull najwyżej o tyle (część minPull) liczy się jak najkrótszy. Gość mierzy go od środka zawodnika
// na swoim obrazie, a host od tego samego środka ze śladu póz (pose-trail.js), i te miejsca różnią się o ułamek procenta:
// bez tego zapasu host odrzucał prawie połowę najkrótszych szarż bota grającego z lustra (pomiar E17-04).
const PULL_SLACK = 0.02;

/**
 * @typedef {({ type: 'tap', x: number, y: number, power?: number } | { type: 'dash', x: number, y: number }
 *   | { type: 'guard', down: boolean } | { type: 'walk', x: number }) & { seenAt?: number }} Intent
 *   zamiar gracza (K-6). tap — stuknięcie w punkcie areny z siłą 0…1 z czasu przytrzymania (tapPower); bez power —
 *   krótkie stuknięcie. dash — szarża: punkt areny, w którym gracz puścił procę; naciąg liczy się od środka masy.
 *   guard — obrona: przycisk wciśnięty (down: true) albo puszczony. walk — marsz: strona i część pełnej prędkości, od −1
 *   (w lewo) do 1 (w prawo), obowiązuje do następnego walk; 0 — stój. seenAt — czas świata z obrazu, na który gracz
 *   patrzył (jak w poke z K-3), bez niej — teraz; marszu nie dotyczy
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
 * @returns {boolean} false — wystrzału nie ma: naciąg krótszy niż minPull bez PULL_SLACK (rezygnacja), wartość
 *   nieskończona albo stojący zawodnik wycelowany prosto w platformę; out zostaje wtedy bez zmian
 */
export function dashVelocity(pullX, pullY, grounded, size, out, config = FIGHT_CONFIG) {
  const { minPull, maxPull, minSpeed, maxSpeed, lift, minCost, maxCost } = config.controls.dash;
  const length = Math.hypot(pullX, pullY);
  if (!(length >= (1 - PULL_SLACK) * minPull * size) || !Number.isFinite(length)) return false;
  const power = Math.min(1, Math.max(0, (length - minPull * size) / ((maxPull - minPull) * size)));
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
 *   act: (intent: Intent, late?: { hasParried?: boolean, seen?: import('./pose-trail.js').SeenBody | null }) => boolean,
 *   step: (foeSide?: number) => void,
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
 *   z błędnymi danymi (wpis do dziennika) nic nie zmieniają i nic nie kosztują; late — zamiar gościa,
 *   który dotarł po czasie: hasParried — to naciśnięcie obrony sparowało już cios (hits.rewind), więc nie zostawi przerwy,
 *   seen — ciało, które gość widział, gdy stukał albo celował (null — bieżące); step — upływ jednego kroku symulacji,
 *   przed krokiem ciała; foeSide — po której stronie jest przeciwnik dotknięty w poprzednim kroku (−1 albo 1), 0 — bez
 *   dotknięcia; striking — czy część o tym numerze (K-5) jest teraz uderzająca: przez chwilę po stuknięciu
 *   i szarży każda, która zadaje ciosy (strikes w K-5), chyba że zabrakło na nie energii (strikeShare); attack — numer ostatniego uderzenia od
 *   resetu (0 — jeszcze żadnego): jedno działanie zadaje najwyżej jeden cios; dashing — czy zawodnik jest w szarży; dashWait — ile przerwy po szarży zostało: 1 tuż po wystrzale,
 *   0 — szarża gotowa; guard — stan obrony: okno parowania, blok albo nic; guardReady — czy naciśnięcie zostałoby teraz przyjęte (po
 *   przerwie, z energią), nie licząc ogłuszenia; guardWait — ile przerwy po nietrafionej
 *   obronie zostało, 1…0; parried — zgłoszenie od ciosów (hits.js), że w otwartym oknie sparowano cios: ta obrona nie
 *   zostawi przerwy; false, gdy okno nie jest otwarte; energy — ile energii zostało, 0…1; reset — stan jak na
 *   starcie: pełna energia, szarża i obrona gotowe, żadna część nie uderza, zawodnik nie idzie
 */
export function createControls(fighter, body, config = FIGHT_CONFIG) {
  const { tap, dash, guard, walk, strikeShare } = config.controls;
  // Koszty działań są częściami pełnej energii, więc zwykłe pchnięcie mechanizmu to cała energia.
  const { groundRate, ...energyRules } = config.controls.energy;
  const energy = createEnergy({ ...energyRules, groundRate: groundRate * factorOf(fighter.traits, 'rest', config), pushCost: 1 });
  const stepS = body.stepMs / 1000;
  const reach = tap.reach * fighter.size;
  const spring = factorOf(fighter.traits, 'spring', config);
  const parryS = guard.parryS * factorOf(fighter.traits, 'parry', config);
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
  let walkShare = 0; // o jaki marsz prosi gracz, −1…1
  let pace = 0; // bieżąca prędkość marszu, w jednostkach areny na sekundę
  let blockedSide = 0; // z której strony marsz zatrzymał przeciwnik
  let blockedUntil = -Infinity;
  const center = { x: 0, y: 0 }; // prędkość całego ciała z ostatniego pomiaru (measure)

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
    parryUntil = Math.min(time, seenAt) + parryS; // naciśnięcie nie jest z przyszłości, choćby zegar gościa się mylił
    dropStrikes(); // obrona w locie kończy szarżę jako atak: lot zostaje, cios nie
    return true;
  }

  /** Prędkość całego ciała → center. */
  function measure() {
    const { masses, velocities } = body;
    let mass = 0;
    center.x = 0;
    center.y = 0;
    for (let i = 0; i < masses.length; i += 1) {
      mass += masses[i];
      center.x += masses[i] * velocities[2 * i];
      center.y += masses[i] * velocities[2 * i + 1];
    }
    center.x /= mass;
    center.y /= mass;
  }

  /** Zmienia prędkość całego ciała w poziomie, bez odkształcania go. */
  function shift(speedX) {
    for (let i = 0; i < body.velocities.length; i += 2) body.velocities[i] += speedX;
  }

  function tapAt(x, y, power, seen) {
    // Od palca przez środek masy; palec dokładnie w nim — w górę.
    const dx = (seen === null ? body.centerX() : seen.centerX) - x;
    const dy = (seen === null ? body.centerY() : seen.centerY) - y;
    const distance = Math.hypot(dx, dy);
    aim.x = distance > 1e-6 * fighter.size ? dx / distance : 0;
    aim.y = distance > 1e-6 * fighter.size ? dy / distance : -1;
    const strength = spring * (tap.minStrength + (tap.maxStrength - tap.minStrength) * power);
    const cost = tap.minCost + (tap.maxCost - tap.minCost) * power;
    // Chybione stuknięcie nic nie kosztuje, więc płaci się dopiero po trafieniu.
    const grounded = body.grounded();
    const share = energy.preview(grounded, cost);
    // Prędkość, którą stojący ma z samego marszu: skok ją zastępuje, a gdy jest od niej wolniejszy — zostaje marsz.
    let marching = 0;
    if (grounded && pace !== 0) {
      measure();
      marching = Math.sign(pace) * Math.min(Math.abs(pace), Math.max(0, center.x * Math.sign(pace)));
      shift(-marching);
    }
    const isHit = body.poke(x, y, { reach, strength, whole: share, aim, seen }) !== null;
    if (marching !== 0) {
      measure();
      const missing = isHit ? Math.abs(marching) - center.x * Math.sign(marching) : Math.abs(marching);
      const isForward = !isHit || center.x * Math.sign(marching) >= 0;
      if (isForward && missing > 0) shift(Math.sign(marching) * missing);
    }
    if (!isHit) return false;
    energy.spend(grounded, cost);
    if (strike(tap.strikeS, share)) dashUntil = -Infinity; // nowe uderzenie nie jest już ciosem z szarży
    return true;
  }

  /** Szarża (E13-03): całe ciało wystrzelone od palca, z prędkością z długości naciągu. */
  function dashFrom(x, y, seen) {
    if (time < dashReadyAt) return false;
    const grounded = body.grounded();
    const pullX = x - (seen === null ? body.centerX() : seen.centerX);
    const pullY = y - (seen === null ? body.centerY() : seen.centerY);
    if (!dashVelocity(pullX, pullY, grounded, fighter.size, shot, config)) return false;
    const share = energy.preview(grounded, shot.cost);
    if (!(share > 0)) return false; // w powietrzu bez energii nie ma czym wystrzelić
    energy.spend(grounded, shot.cost);
    // Wystrzał zastępuje dotychczasowy ruch, a nie dodaje się do niego — szarża ratuje też spadającego. Gdy energii
    // brakuje, ciało przechodzi tylko część drogi od prędkości, którą ma, do prędkości wystrzału: inaczej słaba
    // szarża zatrzymywałaby rozpędzonego zawodnika w miejscu.
    measure();
    body.launch(center.x + share * (shot.x - center.x), center.y + share * (shot.y - center.y));
    dashReadyAt = time + dash.cooldownS;
    if (strike(dash.strikeS, share)) dashUntil = time + dash.strikeS;
    return true;
  }

  /** Rozpędza albo hamuje marsz. W powietrzu nic nie daje: silnik prowadzi stopy tylko na podłożu. */
  function march(foeSide) {
    // Zatrzymanie trwa chwilę dłużej niż dotyk: bez tego zawodnik drżałby na granicy styku i po trochu jednak spychał.
    if (foeSide !== 0) {
      blockedSide = foeSide;
      blockedUntil = time + walk.blockS;
    }
    const isBlocked = time < blockedUntil && walkShare * blockedSide > 0;
    const goal = isBlocked || body.isStunned() || guardState() !== 'none' ? 0 : walkShare * walk.speed * fighter.size;
    const change = walk.accel * fighter.size * stepS;
    pace = Math.abs(goal - pace) <= change ? goal : pace + Math.sign(goal - pace) * change;
    body.walk(pace);
  }

  return {
    act(intent, { hasParried = false, seen = null } = {}) {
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
      if (type === 'walk') {
        if (!Number.isFinite(x)) {
          logger.warn('fight', 'zamiar „walk” bez strony marszu');
          return false;
        }
        walkShare = Math.min(1, Math.max(-1, x));
        return true;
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
      return type === 'tap' ? tapAt(x, y, Math.min(1, Math.max(0, power)), seen) : dashFrom(x, y, seen);
    },
    step(foeSide = 0) {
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
      march(foeSide);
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
      walkShare = 0;
      pace = 0;
      blockedUntil = -Infinity;
      body.walk(0);
      energy.refill();
    },
  };
}
