// Protokół wiadomości host–gość — kontrakt K-2 (§3.4). Czysta logika bez DOM i bez sieci: zamienia
// wiadomość na ramki tekstowe kanału danych i z powrotem. Każda odebrana ramka jest sprawdzana, zanim
// pójdzie dalej, a dane z sieci nigdy nie kończą się wyjątkiem. Format nie zależy od PeerJS (D-11):
// transport przenosi tylko napisy.

import { APP_CONFIG } from '../config/app-config.js';
import { isInk } from '../drawing/ink.js';
import { isValidLineWidth, isValidRole, validateSnapshot } from '../drawing/strokes.js';
import { randomString } from '../utils/random.js';
import { cleanSpeech } from '../utils/speech.js';

/**
 * Wersja protokołu. Pola koperty — `protocol`, `type`, `guestId` — nie zmieniają znaczenia między
 * wersjami, więc każda strona sama rozpozna wiadomość z innej wersji aplikacji, zamiast ją zgadywać.
 */
export const PROTOCOL_VERSION = 1;

const { maxFrameBytes, maxMessageBytes } = APP_CONFIG.network;
const { shortSide, minAspect, maxAspect } = APP_CONFIG.sheet;
const { maxStrokes, maxPoints, maxStrokeId } = APP_CONFIG.drawing;
const { maxLength: maxSpeechLength } = APP_CONFIG.speech;

// Identyfikator gościa nic nie znaczy — ma tylko odróżniać gości. Same małe litery i cyfry: tekst
// protokołu zostaje w ASCII, więc rozmiar ramki w znakach to jej rozmiar w bajtach.
const GUEST_ID_ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789';
const GUEST_ID_LENGTH = 12;
const GUEST_ID_PATTERN = /^[a-z0-9]{8,32}$/;

// Punkt dalej niż najdłuższy możliwy bok kartki (K-1) to śmieci niezależnie od kartki odbiorcy;
// bliższy przytnie do kartki sam model rysunku.
const MAX_COORDINATE = shortSide * Math.max(maxAspect, 1 / minAspect);

// Stworek hosta dla lustra u gościa (E6-06, D-02): nazwa trybu jak w K-4 (jak rola w K-1), szkielet i poza
// (K-3 wersja 5). Granice to tylko sito na liczby bez sensu — szkielet i pozę dopasowuje do migawki silnik
// gościa. Stworek chodzi też po pasie sceny obok kartki, a kadr wąskiej sceny bywa wiele razy dłuższy od
// kartki, więc współrzędne stworka nie mają granic K-1.
const NAME_PATTERN = /^[a-z][a-z0-9-]*$/;
const MAX_NAME_LENGTH = 32;
const MAX_SPINE_NODES = 64;
const MAX_SCENE_COORDINATE = 1e6;
const MAX_GIRTH = 10;

const PART_TYPE = 'part';
// Zapas na kopertę części (typ, guestId, numery) — z nadmiarem; sprawdza to test.
const PART_ENVELOPE_RESERVE = 256;
// Wycinek tekstu wiadomości w jednej części. Zapisany jako napis JSON rośnie najwyżej dwukrotnie:
// tekst wiadomości to ASCII bez znaków sterujących, a ucieczki wymagają tylko „"” i „\”.
const PART_DATA_LENGTH = Math.floor((maxFrameBytes - PART_ENVELOPE_RESERVE) / 2);
const MAX_PARTS = Math.ceil(maxMessageBytes / PART_DATA_LENGTH);

const GUEST = 'guest';
const HOST = 'host';
const ANY = 'any';

const isPlainObject = (value) => typeof value === 'object' && value !== null && !Array.isArray(value);
const isCoordinate = (value) => typeof value === 'number' && value >= 0 && value <= MAX_COORDINATE;
// Liczba w [low, high] — bez NaN, nieskończoności i napisów, które porównanie zamieniłoby na liczby.
const isNumberIn = (value, low, high) => typeof value === 'number' && value >= low && value <= high;
const isSceneNumber = (value) => isNumberIn(value, -MAX_SCENE_COORDINATE, MAX_SCENE_COORDINATE);
const isStrokeIndex = (value) => Number.isInteger(value) && value >= 0 && value < maxStrokes;
/** Lista liczb w [low, high] o długości w [minLength, maxLength] — parzystej, gdy `pairs`. */
function isNumberList(value, { minLength, maxLength, low, high, pairs = false }) {
  if (!Array.isArray(value) || value.length < minLength || value.length > maxLength) return false;
  if (pairs && value.length % 2 !== 0) return false;
  // Pętla po indeksach, a nie every(): dziura w tablicy też jest błędem.
  for (let i = 0; i < value.length; i += 1) if (!isNumberIn(value[i], low, high)) return false;
  return true;
}
/** Lista numerów kresek tuszu (źrenice oka). */
function isStrokeIndexList(value) {
  if (!Array.isArray(value) || value.length > maxStrokes) return false;
  for (let i = 0; i < value.length; i += 1) if (!isStrokeIndex(value[i])) return false;
  return true;
}
const problemIf = (bad, problem) => (bad ? problem : null);
// Wiadomość gracza ma dowolne litery, a ramka zostaje w ASCII: inny znak idzie jako ucieczka, którą JSON.parse sam odczyta.
const toAscii = (json) => json.replace(/[\u0080-\uffff]/g, (char) => `\\u${char.charCodeAt(0).toString(16).padStart(4, '0')}`);
// Krótki opis wartości z sieci do komunikatu. Bez String(): obiekt z polem „toString” rzuciłby wyjątek.
const describe = (value) => (typeof value === 'string' ? value.slice(0, 40) : typeof value);

// Pole wiadomości: sprawdzenie (opis problemu albo null) i kopia, która trafia do ramki lub do odbiorcy.
const field = (check, copy = (value) => value) => ({ check, copy });
// Pole, którego może nie być (np. dodane w nowszej wersji aplikacji); brak nie trafia do kopii.
const optional = ({ check, copy }) => field((value) => (value === undefined ? null : check(value)), copy);

/** Obiekt o podanych polach. */
const objectField = (fields) =>
  field((value) => (isPlainObject(value) ? checkFields(value, fields) : 'oczekiwano obiektu'), (value) => copyFields(value, fields));
/** Lista od min do max wartości tego samego pola; dziura w tablicy to wartość, której nie ma, więc też jest błędem. */
const listField = (item, { min = 0, max }) =>
  field(
    (value) => {
      if (!Array.isArray(value) || value.length < min || value.length > max) return 'nieprawidłowa lista';
      for (let i = 0; i < value.length; i += 1) {
        const problem = item.check(value[i]);
        if (problem) return problem;
      }
      return null;
    },
    (value) => value.map((one) => item.copy(one)),
  );
const nullable = ({ check, copy }) => field((value) => (value === null ? null : check(value)), (value) => (value === null ? null : copy(value)));
/** Obiekt, którego pola zależą od jego pola `type`; tabela: rodzaj → pola. */
const variantField = (table) =>
  field(
    (value) => {
      if (!isPlainObject(value)) return 'oczekiwano obiektu';
      return typeof value.type === 'string' && Object.hasOwn(table, value.type) ? checkFields(value, table[value.type]) : 'nieznany rodzaj';
    },
    (value) => ({ type: value.type, ...copyFields(value, table[value.type]) }),
  );

const strokeIdField = field((value) =>
  problemIf(!(Number.isInteger(value) && value >= 1 && value <= maxStrokeId), 'nieprawidłowy identyfikator kreski'),
);
const coordinateField = field((value) => problemIf(!isCoordinate(value), 'nieprawidłowa współrzędna'));
// Punkt 0 przychodzi w `stroke-start`, więc dopisywanie zaczyna się najwcześniej od punktu 1.
const pointNumberField = field((value) =>
  problemIf(!(Number.isInteger(value) && value >= 1 && value < maxPoints), 'nieprawidłowy numer punktu'),
);
const pointsField = field((value) => {
  if (!Array.isArray(value) || value.length === 0 || value.length % 2 !== 0 || value.length > maxPoints * 2) {
    return 'nieprawidłowa lista punktów';
  }
  // Pętla po indeksach, a nie every(): dziura w tablicy też jest błędem.
  for (let i = 0; i < value.length; i += 1) if (!isCoordinate(value[i])) return 'nieprawidłowa współrzędna';
  return null;
});
const lineWidthField = field((value) => problemIf(!isValidLineWidth(value), 'nieprawidłowa grubość kreski'));
// Rola kreski (E11-01): sito sprawdza sam zapis, jak w migawce — nieznaną rolę pomija dopiero czytelnik rysunku (K-1).
const roleField = field((value) => problemIf(!isValidRole(value), 'nieprawidłowa rola kreski'));
const seqField = field((value) => problemIf(!(Number.isSafeInteger(value) && value >= 0), 'nieprawidłowy numer'));
const flagField = field((value) => problemIf(typeof value !== 'boolean', 'oczekiwano true albo false'));
const oneOfField = (...allowed) => field((value) => problemIf(!allowed.includes(value), 'nieznana wartość'));
// Migawka K-1 sprawdzana przez model rysunku; dalej idą tylko pola K-1, bez obcych dodatków.
const drawingField = field(validateSnapshot, ({ version, width, height, strokes }) => ({
  version,
  width,
  height,
  strokes: strokes.map(({ id, points, lineWidth, role }) => ({
    id,
    points,
    ...(lineWidth === undefined ? {} : { lineWidth }),
    ...(role === undefined ? {} : { role }),
  })),
}));

const creatureNumberField = field((value) =>
  problemIf(!(Number.isSafeInteger(value) && value >= 1), 'nieprawidłowy numer stworka'),
);
const isName = (value) => typeof value === 'string' && value.length <= MAX_NAME_LENGTH && NAME_PATTERN.test(value);
const behaviorField = field((value) => problemIf(!isName(value), 'nieprawidłowa nazwa zachowania'));
// Tryb pokoju (D-22, E10-03) — identyfikator jak nazwa zachowania. Sito nie zna listy trybów: tryb, którego
// gość nie zna (np. host w nowszej wersji aplikacji), rozpoznaje aplikacja gościa i mówi o nim czytelnie,
// zamiast gubić całe powitanie jako błędną ramkę.
const roomModeField = field((value) => problemIf(!isName(value), 'nieprawidłowy tryb pokoju'));
// Węzły kręgosłupa [x0, y0, …] od głowy — w szkielecie spoczynkowe, w pozie bieżące.
const SPINE = { minLength: 4, maxLength: 2 * MAX_SPINE_NODES, low: -MAX_SCENE_COORDINATE, high: MAX_SCENE_COORDINATE, pairs: true };
const spineField = field((value) => problemIf(!isNumberList(value, SPINE), 'nieprawidłowy kręgosłup'));
const girthField = field((value) =>
  problemIf(
    !isNumberList(value, { minLength: 2, maxLength: MAX_SPINE_NODES, low: Number.MIN_VALUE, high: MAX_GIRTH }),
    'nieprawidłowa grubość ciała',
  ),
);
const timeField = field((value) => problemIf(!isNumberIn(value, 0, Number.MAX_SAFE_INTEGER), 'nieprawidłowy czas'));
const opennessField = field((value) => problemIf(!isNumberIn(value, 0, 1), 'oczekiwano liczby 0…1'));
const lookField = field((value) =>
  problemIf(!isNumberList(value, { minLength: 2, maxLength: 2, low: -1, high: 1 }), 'nieprawidłowe spojrzenie'),
);
const frameField = field((value) =>
  problemIf(
    !isNumberList(value, { minLength: 4, maxLength: 4, low: -MAX_SCENE_COORDINATE, high: MAX_SCENE_COORDINATE }) ||
      !(value[2] > 0 && value[3] > 0),
    'nieprawidłowy kadr',
  ),
);
const isEye = (eye) =>
  isPlainObject(eye) &&
  (eye.strokeIndex === -1 || isStrokeIndex(eye.strokeIndex)) && // −1 — gotowe oko aplikacji (D-34)
  isNumberIn(eye.s, 0, 1) &&
  isSceneNumber(eye.d) &&
  isNumberIn(eye.radius, Number.MIN_VALUE, MAX_SCENE_COORDINATE) &&
  isStrokeIndexList(eye.pupils) &&
  isNumberIn(eye.inner, 0, MAX_SCENE_COORDINATE) &&
  isNumberIn(eye.pupilRadius, 0, MAX_SCENE_COORDINATE);
const copyEye = ({ strokeIndex, s, d, radius, pupils, inner, pupilRadius }) => ({ strokeIndex, s, d, radius, pupils, inner, pupilRadius });
// Szkielet stworka (K-3 wersja 11): oś i oczy z analizy rysunku u hosta; dalej idą tylko jego pola. Każde oko to
// osobny znak gracza na rysunku, więc jest ich najwyżej tyle, ile kresek.
const skeletonField = field(
  (value) => {
    if (!isPlainObject(value)) return 'oczekiwano obiektu';
    if (!isNumberList(value.spine, SPINE)) return 'nieprawidłowy kręgosłup';
    if (!Array.isArray(value.eyes) || value.eyes.length > maxStrokes) return 'nieprawidłowa lista oczu';
    for (let i = 0; i < value.eyes.length; i += 1) if (!isEye(value.eyes[i])) return 'nieprawidłowe oko';
    return null;
  },
  ({ spine, eyes }) => ({ spine, eyes: eyes.map(copyEye) }),
);

/**
 * Pełny stan stworka (E6-06): migawka i szkielet idą razem — lustro buduje z nich stworka — i tylko
 * z żywym stworkiem o numerze; stworek bez tuszu nie istnieje (K-3), a narysowane oko ze szkieletu wskazuje
 * kreskę tuszu z migawki, licząc bez znaków gotowych oczu. Bez migawki to zmiana trybu albo „brak stworka”.
 */
function checkCreature({ alive, number, drawing, skeleton }) {
  if ((drawing === undefined) !== (skeleton === undefined)) return 'migawka i szkielet idą razem';
  if (drawing === undefined) return null;
  if (alive !== true || number === undefined) return 'migawka tylko z żywym stworkiem i jego numerem';
  const count = drawing.strokes.filter(isInk).length;
  if (count === 0) return 'stworek z rysunku bez tuszu';
  for (const { strokeIndex, pupils } of skeleton.eyes) {
    if (strokeIndex >= count || pupils.some((index) => index >= count)) return 'oko spoza kresek migawki';
  }
  return null;
}

/** Poza: grubość w każdym węźle kręgosłupa. */
function checkPose({ spine, girth }) {
  return problemIf(girth.length * 2 !== spine.length, 'grubość nie pasuje do kręgosłupa');
}

// Stery gościa (E6-07, D-21): punkt i szturchnięcie w jednostkach rysunku, jak poza stworka — więc też bez
// granic K-1 (pas sceny obok kartki). Zasięg trafienia gość liczy w skali swojego lustra: ten sam zapas
// w pikselach ekranu to na małym telefonie więcej jednostek rysunku niż u hosta. Szturchnięcie niesie też
// czas hosta pozy, którą gość widział (jak `time` pozy): lustro jest opóźnione, a stworek mógł odejść.
const sceneCoordinateField = field((value) => problemIf(!isSceneNumber(value), 'nieprawidłowa współrzędna sceny'));
const reachField = field((value) => problemIf(!isNumberIn(value, 0, MAX_SCENE_COORDINATE), 'nieprawidłowy zasięg'));
// Tryby szturchnięcia z K-3 (D-20). Lista jest zamknięta — inaczej niż tryby zachowań z rejestru K-4 —
// więc sito ją zna; nowy tryb szturchnięcia zmienia K-3, tę linię, listę silnika (creature.js) i przyciski
// trybów (ui/mode-buttons.js).
const pokeModeField = oneOfField('spring', 'push');

// Tekst wiadomości (E20-09): odbiorca czyści go sam, zamiast wierzyć, że nadawca już to zrobił.
const speechField = field((value) => {
  const isBad = typeof value !== 'string' || value.length > maxSpeechLength || cleanSpeech(value) === '';
  return problemIf(isBad, 'nieprawidłowa wiadomość');
}, cleanSpeech);

/** Punkt palca gościa: oba pola albo żadne — palec zszedł z lustra. */
function checkPoint({ x, y }) {
  return problemIf((x === undefined) !== (y === undefined), 'x i y idą razem');
}

/** Gotowość z nazwą gotowego zawodnika; kto jeszcze wybiera albo cofa gotowość, nikim nie gra. */
function checkReady({ ready, fighter }) {
  return problemIf(!ready && fighter !== undefined, 'zawodnik bez gotowości');
}

// --- Walka (E17-01) ------------------------------------------------------------------------------------------------
// Host liczy walkę i pokazuje ją gościowi: stan meczu, obu zawodników, pozy i zdarzenia; gość odsyła zamiary. Jak przy
// stworku to tylko sito na kształt i liczby bez sensu: czy poza i opis pasują do zawodnika, sprawdza lustro
// (fight/fight-pose.js, fight/fighter-wire.js), bo sieć nie zna walki (§3.3). Zawodnicy mają numery z K-6: 0 — host,
// 1 — gość.
const MAX_FIGHTER_PARTS = 64;
const MAX_FIGHTER_STATES = 8;
// Węzły pozy to różnice w dziesiątych jednostki areny, więc sięgają dalej niż sama współrzędna.
const MAX_NODE_STEP = 10 * MAX_SCENE_COORDINATE;

const fightNumberField = field((value) =>
  problemIf(!(Number.isSafeInteger(value) && value >= 1), 'nieprawidłowy numer meczu'),
);
const playerField = oneOfField(0, 1);
const sideField = oneOfField(1, -1);
const partIndexField = field((value) =>
  problemIf(!(Number.isInteger(value) && value >= 0 && value < MAX_FIGHTER_PARTS), 'nieprawidłowy numer części'),
);
const numbersField = (limits) => field((value) => problemIf(!isNumberList(value, limits), 'nieprawidłowa lista liczb'));
const magnitudeField = field((value) => problemIf(!isNumberIn(value, 0, MAX_SCENE_COORDINATE), 'nieprawidłowa wielkość'));
const positive = { low: Number.MIN_VALUE, high: MAX_SCENE_COORDINATE };

// Stan meczu z K-6. Zwycięzca null to remis rundy albo mecz, który jeszcze trwa.
const matchStateField = objectField({
  phase: oneOfField('ready', 'countdown', 'round', 'result', 'over'),
  ready: listField(flagField, { min: 2, max: 2 }),
  round: seqField,
  count: seqField,
  overtime: flagField,
  wins: listField(seqField, { min: 2, max: 2 }),
  outcome: nullable(objectField({ winner: nullable(playerField), by: oneOfField('ko', 'ringout') })),
  winner: nullable(playerField),
});

/** Trwający mecz ma numer, stan i to, czy stoi; bez meczu nie ma o czym mówić. */
function checkFight({ active, number, state, paused }) {
  const given = [number, state, paused].filter((value) => value !== undefined).length;
  return problemIf(given !== (active ? 3 : 0), active ? 'mecz bez numeru, stanu albo pauzy' : 'stan meczu, którego nie ma');
}

// Zawodnik (K-5, zapis z fighter-wire.js): nazwa gotowego albo opis narysowanego.
const arenaNameField = field((value) => problemIf(!isName(value), 'nieprawidłowa nazwa areny'));
const fighterNameField = field((value) => problemIf(!isName(value), 'nieprawidłowa nazwa zawodnika'));
const namedFighterField = objectField({ name: fighterNameField });
const drawnFighterField = objectField({
  size: magnitudeField,
  facing: sideField,
  chains: listField(
    objectField({
      role: roleField,
      parent: nullable(partIndexField),
      joint: nullable(objectField({ s: opennessField, d: sceneCoordinateField })),
      nodes: numbersField(SPINE),
      masses: numbersField({ minLength: 2, maxLength: MAX_SPINE_NODES, ...positive }),
      radii: numbersField({ minLength: 2, maxLength: MAX_SPINE_NODES, ...positive }),
      // Kreska podzielona między części ma w każdej własne końce, więc punktów bywa trochę więcej niż w K-1.
      strokes: listField(
        numbersField({ minLength: 3, maxLength: 4 * maxPoints, low: -MAX_SCENE_COORDINATE, high: MAX_SCENE_COORDINATE }),
        { max: 2 * maxPoints },
      ),
      // Ozdoby (E20-06): trzy liczby na punkt. Brak znaczy host sprzed ozdób, a gość sprzed nich tego pola nie przepuszcza.
      details: optional(
        listField(
          numbersField({ minLength: 4, maxLength: 6 * maxPoints, low: -MAX_SCENE_COORDINATE, high: MAX_SCENE_COORDINATE }),
          { max: 2 * maxPoints },
        ),
      ),
      eyes: listField(field((value) => problemIf(!isEye(value), 'nieprawidłowe oko'), copyEye), { max: maxStrokes }),
    }),
    { min: 1, max: MAX_FIGHTER_PARTS },
  ),
});
const fighterKind = (value) => (isPlainObject(value) && value.name !== undefined ? namedFighterField : drawnFighterField);
const fighterField = field((value) => fighterKind(value).check(value), (value) => fighterKind(value).copy(value));

const fighterPosesField = listField(
  objectField({
    side: sideField,
    bars: listField(opennessField, { min: 4, max: 4 }),
    states: listField(field((value) => problemIf(!isName(value), 'nieprawidłowy stan zawodnika')), { max: MAX_FIGHTER_STATES }),
    nodes: numbersField({ minLength: 4, maxLength: 2 * MAX_FIGHTER_PARTS * MAX_SPINE_NODES, low: -MAX_NODE_STEP, high: MAX_NODE_STEP, pairs: true }),
  }),
  { min: 2, max: 2 },
);

// Zdarzenia walki: te same pola co w K-6. `move` to ruch z onMove meczu: gość słyszy nim oba stuknięcia i szarże.
const blowFields = {
  time: timeField,
  attacker: playerField,
  victim: playerField,
  limb: partIndexField,
  part: partIndexField,
  x: sceneCoordinateField,
  y: sceneCoordinateField,
  speed: magnitudeField,
  life: opennessField,
};
const fightEventField = variantField({
  hit: { ...blowFields, damage: opennessField, head: flagField, dash: flagField, blocked: flagField },
  parry: { ...blowFields, late: flagField },
  ko: { time: timeField, since: timeField, attacker: nullable(playerField), victim: playerField },
  ringout: { time: timeField, since: timeField, victim: playerField },
  move: { player: playerField, move: oneOfField('tap', 'dash') },
});

// Zamiary gracza z K-6. Chwila obrazu, na który gość patrzył, stoi w wiadomości, a nie w zamiarze: host potrzebuje jej
// przy każdym, bo lustro jest opóźnione, a zawodnik mógł już odejść spod palca.
const intentField = variantField({
  tap: { x: sceneCoordinateField, y: sceneCoordinateField, power: optional(opennessField) },
  dash: { x: sceneCoordinateField, y: sceneCoordinateField },
  guard: { down: flagField },
  walk: { x: field((value) => problemIf(!isNumberIn(value, -1, 1), 'nieprawidłowa strona marszu')) },
});

/**
 * Typy wiadomości K-2: kto może je nadać, jakie mają pola poza kopertą i — gdy pola zależą od siebie —
 * sprawdzenie całości (check: opis problemu albo null, po sprawdzeniu pól).
 */
const MESSAGE_TYPES = Object.freeze({
  // Inicjujące. `welcome` niesie tryb pokoju (E10-03) — pole opcjonalne, więc wersja zostaje 1: brak znaczy
  // host sprzed trybów, czyli Zabawę.
  hello: { from: GUEST, fields: {} },
  welcome: { from: HOST, fields: { mode: optional(roomModeField) } },
  reject: { from: HOST, fields: { reason: oneOfField('room-busy', 'protocol') } },
  bye: { from: ANY, fields: {} },
  // Dane rysowania.
  snapshot: { from: GUEST, fields: { drawing: drawingField } },
  'stroke-start': {
    from: GUEST,
    fields: {
      strokeId: strokeIdField,
      x: coordinateField,
      y: coordinateField,
      lineWidth: optional(lineWidthField),
      role: optional(roleField),
    },
  },
  'stroke-points': { from: GUEST, fields: { strokeId: strokeIdField, from: pointNumberField, points: pointsField } },
  'stroke-end': { from: GUEST, fields: { strokeId: strokeIdField } },
  'stroke-remove': { from: GUEST, fields: { strokeId: strokeIdField } },
  // Polecenia hosta.
  'snapshot-request': { from: HOST, fields: {} },
  // Statusy.
  ping: { from: ANY, fields: { seq: seqField } },
  pong: { from: ANY, fields: { seq: seqField } },
  // Stworek hosta (E6-06): `creature` — stan (pełny z migawką i szkieletem albo sama zmiana trybu),
  // `pose` — poza z ostatniej klatki dla lustra u gościa, kilkanaście razy na sekundę.
  creature: {
    from: HOST,
    fields: {
      alive: flagField,
      number: optional(creatureNumberField),
      behavior: optional(behaviorField),
      drawing: optional(drawingField),
      skeleton: optional(skeletonField),
    },
    check: checkCreature,
  },
  pose: {
    from: HOST,
    fields: {
      number: creatureNumberField,
      time: timeField,
      spine: spineField,
      girth: girthField,
      open: opennessField,
      look: lookField,
      frame: frameField,
    },
    check: checkPose,
  },
  // Stery gościa (E6-07, D-21): host je oddaje i odbiera (`control`), a gość, który je ma, wysyła polecenia
  // dla stworka hosta — wybór trybu, szturchnięcie i punkt palca (bez współrzędnych: palec zszedł z lustra).
  control: { from: HOST, fields: { granted: flagField } },
  'behavior-request': { from: GUEST, fields: { name: behaviorField } },
  poke: {
    from: GUEST,
    fields: { x: sceneCoordinateField, y: sceneCoordinateField, mode: pokeModeField, reach: reachField, seenAt: timeField },
  },
  point: {
    from: GUEST,
    fields: { x: optional(sceneCoordinateField), y: optional(sceneCoordinateField) },
    check: checkPoint,
  },
  // Wiadomość w dymku stworka (E20-09, D-47): pisze ten, kto ma stery, a każda linia to osobny dymek (utils/speech.js).
  say: { from: ANY, fields: { text: speechField } },
  // Poczekalnia Pojedynku (E15-05): gotowość nadawcy — gość podaje ją po każdym połączeniu, a host odpowiada swoją —
  // i odmowa hosta, gdy zawodnikiem gościa nie da się walczyć. `fighter` to nazwa gotowego (E17-05): bez niej gość gra
  // swoim rysunkiem. Host swojego nie podaje, bo przeciwnik ma go zobaczyć dopiero na arenie (D-37).
  ready: { from: ANY, fields: { ready: flagField, fighter: optional(fighterNameField) }, check: checkReady },
  'ready-refused': { from: HOST, fields: {} },
  // Walka (E17-01). Numer meczu rośnie z każdym meczem hosta: poza, zdarzenie i zamiar innego meczu się nie liczą.
  // `fight` bez meczu odsyła gościa do kartki; obaj zawodnicy idą osobno, bo dwa najgęstsze rysunki razem
  // przekroczyłyby limit wiadomości.
  fight: {
    from: HOST,
    fields: {
      active: flagField,
      number: optional(fightNumberField),
      arena: optional(arenaNameField),
      state: optional(matchStateField),
      paused: optional(flagField),
    },
    check: checkFight,
  },
  fighter: { from: HOST, fields: { number: fightNumberField, index: playerField, fighter: fighterField } },
  'fight-pose': {
    from: HOST,
    fields: { number: fightNumberField, time: timeField, world: timeField, round: seqField, left: timeField, fighters: fighterPosesField },
  },
  'fight-event': { from: HOST, fields: { number: fightNumberField, event: fightEventField } },
  intent: { from: GUEST, fields: { number: fightNumberField, intent: intentField, seenAt: timeField } },
  // Gość wychodzi z meczu. Osobno, bo `ready: false` wysyła też jego odświeżona strona, a ona meczu nie kończy.
  'fight-leave': { from: GUEST, fields: { number: fightNumberField } },
  // Karta gościa zakryta albo znowu widoczna (E18-04): kto nie widzi areny, nie ma zbierać ciosów.
  'fight-away': { from: GUEST, fields: { number: fightNumberField, away: flagField } },
});

const typeSpec = (type) => (typeof type === 'string' && Object.hasOwn(MESSAGE_TYPES, type) ? MESSAGE_TYPES[type] : null);

function checkFields(value, fields) {
  for (const [name, { check }] of Object.entries(fields)) {
    const problem = check(value[name]);
    if (problem) return `${name}: ${problem}`;
  }
  return null;
}

// Pola, a gdy wszystkie są dobre — całość wiadomości.
const checkMessage = (value, spec) => checkFields(value, spec.fields) ?? spec.check?.(value) ?? null;

// Tylko znane pola: obce nie przechodzą przez sieć ani nie trafiają do aplikacji.
function copyFields(value, fields) {
  const copy = {};
  for (const [name, { copy: copyValue }] of Object.entries(fields)) {
    if (value[name] !== undefined) copy[name] = copyValue(value[name]);
  }
  return copy;
}

/**
 * Nowy identyfikator gościa (D-01). Gość trzyma go przez całą sesję karty, żeby host rozpoznał go
 * po ponownym połączeniu.
 * @param {(size: number) => number} [pick] źródło losowości (randomString); domyślnie `crypto`
 */
export function createGuestId(pick) {
  return randomString(GUEST_ID_ALPHABET, GUEST_ID_LENGTH, pick);
}

/** @param {unknown} value */
export function isValidGuestId(value) {
  return typeof value === 'string' && GUEST_ID_PATTERN.test(value);
}

/**
 * Czy to poprawny zapis trybu pokoju dla `welcome` (identyfikator `[a-z][a-z0-9-]*`). Nie mówi, czy aplikacja
 * zna ten tryb — to wie tylko ona.
 * @param {unknown} value
 */
export function isValidRoomMode(value) {
  return isName(value);
}

/**
 * Zamienia wiadomość na ramki do wysłania, w kolejności. Zwykle to jedna ramka; wiadomość dłuższa niż
 * `maxFrameBytes` (duża migawka) idzie w częściach `part`, które trzeba wysłać kolejno, bez przeplatania
 * z innymi ramkami. Nieprawidłowa wiadomość to błąd programu, więc kończy się TypeError.
 * @param {{ type: string, guestId: string, [field: string]: unknown }} message
 * @returns {string[]}
 */
export function encodeMessage(message) {
  const spec = typeSpec(message?.type);
  if (!spec) throw new TypeError(`Nieznany typ wiadomości: ${describe(message?.type)}.`);
  if (!isValidGuestId(message.guestId)) throw new TypeError('Nieprawidłowy identyfikator gościa.');
  const problem = checkMessage(message, spec);
  if (problem) throw new TypeError(`Nieprawidłowa wiadomość ${message.type} — ${problem}.`);

  const { type, guestId } = message;
  const text = toAscii(JSON.stringify({ protocol: PROTOCOL_VERSION, type, guestId, ...copyFields(message, spec.fields) }));
  if (text.length <= maxFrameBytes) return [text];
  if (text.length > maxMessageBytes) throw new TypeError(`Wiadomość ${type} jest za duża: ${text.length} B.`);

  const count = Math.ceil(text.length / PART_DATA_LENGTH);
  const frames = [];
  for (let index = 0; index < count; index += 1) {
    const data = text.slice(index * PART_DATA_LENGTH, (index + 1) * PART_DATA_LENGTH);
    const frame = JSON.stringify({ protocol: PROTOCOL_VERSION, type: PART_TYPE, guestId, index, count, data });
    // Nie zdarzy się przy tekście ASCII; gdyby jednak, lepszy błąd tutaj niż ramka odrzucona przez kanał.
    if (frame.length > maxFrameBytes) throw new TypeError(`Część wiadomości ${type} przekracza ramkę.`);
    frames.push(frame);
  }
  return frames;
}

/**
 * @typedef {{ status: 'message', message: { type: string, guestId: string, [field: string]: unknown } }
 *   | { status: 'pending' }
 *   | { status: 'error', error: DecodeError, detail?: string, version?: number | null, guestId?: string }} DecodeResult
 *   `pending` — część dłuższej wiadomości, czekam na następne. `version` i `guestId` (przy `protocol-version`) —
 *   wersja protokołu nadawcy i jego identyfikator gościa, gdy da się je odczytać.
 * @typedef {'not-text' | 'too-large' | 'not-json' | 'not-object' | 'protocol-version' | 'unknown-type'
 *   | 'bad-guest-id' | 'wrong-direction' | 'bad-payload' | 'bad-part'} DecodeError
 */

/**
 * Czytnik ramek jednego połączenia. Składa części dłuższych wiadomości, więc każde połączenie ma własny.
 * Nigdy nie rzuca: zwraca wiadomość z samymi znanymi polami, „czekam na dalsze części” albo kod błędu.
 * Po błędzie czyta dalej, ale zaczęta wiadomość z części przepada.
 * @param {{ sender: 'guest' | 'host' }} options kto nadaje czytane ramki: u hosta 'guest', u gościa 'host'
 */
export function createMessageDecoder({ sender }) {
  if (sender !== GUEST && sender !== HOST) throw new TypeError(`Nieznany nadawca: ${sender}.`);
  /** @type {{ guestId: string, count: number, chunks: string[], length: number } | null} */
  let assembly = null;

  const fail = (error, details) => {
    assembly = null;
    return { status: 'error', error, ...details };
  };

  // Koperta: rozmiar, JSON, wersja, typ, nadawca. Pola treści sprawdza dopiero readMessage.
  function readEnvelope(text, limit) {
    if (typeof text !== 'string') return fail('not-text');
    if (text.length > limit) return fail('too-large', { detail: `${text.length} znaków` });
    let value;
    try {
      value = JSON.parse(text);
    } catch {
      return fail('not-json');
    }
    if (!isPlainObject(value)) return fail('not-object');
    if (value.protocol !== PROTOCOL_VERSION) {
      // Koperta nie zmienia się między wersjami, więc `guestId` wolno odczytać — host odpowie nim odmową.
      return fail('protocol-version', {
        version: Number.isSafeInteger(value.protocol) ? value.protocol : null,
        ...(isValidGuestId(value.guestId) ? { guestId: value.guestId } : {}),
      });
    }
    const from = value.type === PART_TYPE ? ANY : typeSpec(value.type)?.from;
    if (!from) return fail('unknown-type', { detail: describe(value.type) });
    if (!isValidGuestId(value.guestId)) return fail('bad-guest-id');
    if (from !== ANY && from !== sender) return fail('wrong-direction', { detail: value.type });
    return { status: 'envelope', value };
  }

  function readMessage(value) {
    const spec = MESSAGE_TYPES[value.type];
    const problem = checkMessage(value, spec);
    if (problem) return fail('bad-payload', { detail: `${value.type} — ${problem}` });
    return { status: 'message', message: { type: value.type, guestId: value.guestId, ...copyFields(value, spec.fields) } };
  }

  // Części przychodzą kolejno i bez przeplatania (kanał jest uporządkowany, a nadawca tak je wysyła),
  // więc każde odstępstwo to błąd nadawcy, a nie powód, żeby czekać czy zgadywać.
  function addPart({ guestId, index, count, data }) {
    if (!Number.isInteger(count) || count < 2 || count > MAX_PARTS) {
      return fail('bad-part', { detail: 'nieprawidłowa liczba części' });
    }
    if (typeof data !== 'string' || data.length === 0) return fail('bad-part', { detail: 'część bez danych' });
    const expected = assembly ? assembly.chunks.length : 0;
    if (index !== expected || (assembly && (count !== assembly.count || guestId !== assembly.guestId))) {
      return fail('bad-part', { detail: 'część nie po kolei' });
    }
    assembly ??= { guestId, count, chunks: [], length: 0 };
    assembly.chunks.push(data);
    assembly.length += data.length;
    if (assembly.length > maxMessageBytes) return fail('too-large', { detail: 'wiadomość z części' });
    if (assembly.chunks.length < count) return { status: 'pending' };

    const text = assembly.chunks.join('');
    assembly = null;
    const read = readEnvelope(text, maxMessageBytes);
    if (read.status === 'error') return read;
    if (read.value.type === PART_TYPE || read.value.guestId !== guestId) {
      return fail('bad-part', { detail: 'niespójna wiadomość z części' });
    }
    return readMessage(read.value);
  }

  return {
    /**
     * @param {unknown} frame ramka odebrana z kanału danych
     * @returns {DecodeResult}
     */
    decode(frame) {
      const read = readEnvelope(frame, maxFrameBytes);
      if (read.status === 'error') return read;
      if (read.value.type === PART_TYPE) return addPart(read.value);
      if (assembly) return fail('bad-part', { detail: 'wiadomość w środku części innej wiadomości' });
      return readMessage(read.value);
    },
  };
}
