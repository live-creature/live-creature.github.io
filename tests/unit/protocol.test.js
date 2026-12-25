import { test } from 'node:test';
import assert from 'node:assert/strict';
import { APP_CONFIG } from '../../src/config/app-config.js';
import { createDrawing, validateSnapshot } from '../../src/drawing/strokes.js';
import { createBot } from '../../src/fight/bot.js';
import { createFightPoseCapture, isFightPose, packFightEvent } from '../../src/fight/fight-pose.js';
import { createFightWorld } from '../../src/fight/fight-world.js';
import { FIGHTER_DRAWINGS } from '../../src/fight/fighter-drawings.js';
import { parseFighter } from '../../src/fight/fighter-parser.js';
import { packFighter, unpackFighter } from '../../src/fight/fighter-wire.js';
import { createMatch } from '../../src/fight/match.js';
import { rosterFighter } from '../../src/fight/roster.js';
import {
  PROTOCOL_VERSION,
  createGuestId,
  createMessageDecoder,
  encodeMessage,
  isValidGuestId,
  isValidRoomMode,
} from '../../src/network/protocol.js';

const { maxFrameBytes, maxMessageBytes } = APP_CONFIG.network;
const { maxStrokes, maxPoints, maxStrokeId, maxRoleLength, minLineWidth, maxLineWidth } = APP_CONFIG.drawing;
const { shortSide, maxAspect } = APP_CONFIG.sheet;

const GUEST_ID = 'k3x9q2m7a1b4';
const hostSide = () => createMessageDecoder({ sender: 'guest' });
const guestSide = () => createMessageDecoder({ sender: 'host' });
const frame = (fields) => JSON.stringify({ protocol: PROTOCOL_VERSION, guestId: GUEST_ID, ...fields });
const part = (index, count, data, guestId = GUEST_ID) => frame({ type: 'part', guestId, index, count, data });

// Ramki jednej wiadomości po kolei przez dekoder; zwraca wynik ostatniej, a wcześniejsze muszą czekać.
function decodeAll(decoder, frames) {
  for (const item of frames.slice(0, -1)) assert.deepEqual(decoder.decode(item), { status: 'pending' });
  return decoder.decode(frames.at(-1));
}

const SMALL_DRAWING = {
  version: 1,
  width: 1000,
  height: 1833.3,
  strokes: [
    { id: 1, points: [120, 300, 135.5, 310], lineWidth: 6.5 },
    { id: 2, points: [400, 200], role: 'eye' },
  ],
};

// Stworek hosta dla lustra u gościa (E6-06, K-3 wersja 5): szkielet do SMALL_DRAWING (oko — kreska 1) i poza.
const SKELETON = {
  spine: [500, 200, 500, 450, 500, 700, 500, 950],
  eyes: [{ strokeIndex: 1, s: 0.05, d: -100, radius: 6, pupils: [], inner: 0, pupilRadius: 0 }],
};
const POSE = {
  number: 3,
  time: 123456.7,
  spine: [512.3, 210.1, 505, 455.5, 498.2, 702, 490.1, 951.4],
  girth: [1, 1.0523, 0.9871, 1],
  open: 0.35,
  look: [0.6, -0.8],
  frame: [-216.7, 0, 1433.3, 1833.3],
};

// Walka (E17-01): stan meczu, narysowany zawodnik z okiem, poza i zdarzenia.
const MATCH_STATE = {
  phase: 'result',
  ready: [false, false],
  round: 2,
  count: 0,
  overtime: false,
  wins: [1, 0],
  outcome: { winner: 0, by: 'ko' },
  winner: null,
};
const FIGHTER = {
  size: 230,
  facing: 1,
  chains: [
    { role: 'spine', parent: null, joint: null, nodes: [0, -90, 0, -120.5, 0, -150], masses: [1, 2.5, 1], radii: [3, 8.25, 3], strokes: [[2.19, 0, 0, 1, 0]], eyes: [] },
    {
      role: 'head',
      parent: 0,
      joint: { s: 1, d: 0 },
      nodes: [0, -150, 0, -180, 0, -210],
      masses: [1, 1, 1],
      radii: [3, 20, 3],
      strokes: [[2.19, 0, 0, 0.5, 20.4, 1, 0], [2.19, 0.5, 5]],
      details: [[2.19, 1, 0, 14.5, 1, -3.2, 28]], // kręgosłup wyżej bez tego pola: host sprzed ozdób (E20-06)
      eyes: [
        { strokeIndex: 1, s: 0.5, d: 5, radius: 1.1, pupils: [], inner: 0, pupilRadius: 0 },
        { strokeIndex: -1, s: 0.5, d: -5, radius: 6, pupils: [], inner: 0, pupilRadius: 0 },
      ],
    },
  ],
};
const FIGHT_POSE = {
  number: 2,
  time: 3600123.4,
  world: 74.128,
  round: 2,
  left: 41.27,
  fighters: [
    { side: 1, bars: [0.8, 0.45, 0, 0.3], states: ['grounded', 'block'], nodes: [-2100, -900, 3, -301] },
    { side: -1, bars: [1, 1, 0, 0], states: [], nodes: [2100, -900, 0, -300] },
  ],
};
const BLOW = { time: 74.12, attacker: 0, victim: 1, limb: 2, part: 1, x: 103.5, y: -170.2, speed: 4.31 };
const EVENTS = [
  { type: 'hit', ...BLOW, damage: 0.182, life: 0.4, head: true, dash: false, blocked: false },
  { type: 'parry', ...BLOW, life: 1, late: true },
  { type: 'ko', time: 74.5, since: 74.12, attacker: 0, victim: 1 },
  { type: 'ko', time: 74.5, since: 74.12, attacker: null, victim: 0 }, // życie ubyło samo w dogrywce
  { type: 'ringout', time: 80, since: 80, victim: 1 },
  { type: 'move', player: 1, move: 'dash' },
];

// Po jednym przykładzie każdego typu, z nadawcą, który może go wysłać.
const SAMPLES = [
  ['guest', { type: 'hello', guestId: GUEST_ID }],
  ['host', { type: 'welcome', guestId: GUEST_ID }], // bez trybu (host sprzed E10-03)
  ['host', { type: 'welcome', guestId: GUEST_ID, mode: 'play' }],
  ['host', { type: 'welcome', guestId: GUEST_ID, mode: 'duel' }],
  ['host', { type: 'reject', guestId: GUEST_ID, reason: 'room-busy' }],
  ['host', { type: 'reject', guestId: GUEST_ID, reason: 'protocol' }],
  ['guest', { type: 'bye', guestId: GUEST_ID }],
  ['host', { type: 'bye', guestId: GUEST_ID }],
  ['guest', { type: 'snapshot', guestId: GUEST_ID, drawing: SMALL_DRAWING }],
  ['guest', { type: 'stroke-start', guestId: GUEST_ID, strokeId: 3, x: 0, y: 1833.3, lineWidth: 6.5 }],
  ['guest', { type: 'stroke-start', guestId: GUEST_ID, strokeId: 4, x: 5, y: 5 }], // bez grubości (starszy gość)
  ['guest', { type: 'stroke-start', guestId: GUEST_ID, strokeId: 5, x: 5, y: 5, lineWidth: 7, role: 'arm' }], // Pojedynek (E11-01)
  ['guest', { type: 'stroke-points', guestId: GUEST_ID, strokeId: 3, from: 1, points: [410.5, 220, 412, 224.5] }],
  ['guest', { type: 'stroke-end', guestId: GUEST_ID, strokeId: 3 }],
  ['guest', { type: 'stroke-remove', guestId: GUEST_ID, strokeId: maxStrokeId }],
  ['host', { type: 'snapshot-request', guestId: GUEST_ID }],
  ['guest', { type: 'ping', guestId: GUEST_ID, seq: 0 }],
  ['host', { type: 'pong', guestId: GUEST_ID, seq: 41 }],
  ['host', { type: 'creature', guestId: GUEST_ID, alive: true }], // bez numeru (host sprzed E6-06)
  ['host', { type: 'creature', guestId: GUEST_ID, alive: false }],
  ['host', { type: 'creature', guestId: GUEST_ID, alive: true, number: 3, behavior: 'party' }], // zmiana trybu
  ['host', { type: 'creature', guestId: GUEST_ID, alive: true, number: 3, behavior: 'idle', drawing: SMALL_DRAWING, skeleton: SKELETON }],
  ['host', { type: 'pose', guestId: GUEST_ID, ...POSE }],
  // Stery gościa (E6-07): oddanie i odebranie sterów, polecenia gościa w jednostkach rysunku.
  ['host', { type: 'control', guestId: GUEST_ID, granted: true }],
  ['host', { type: 'control', guestId: GUEST_ID, granted: false }],
  ['guest', { type: 'behavior-request', guestId: GUEST_ID, name: 'follow' }],
  ['guest', { type: 'poke', guestId: GUEST_ID, x: -216.5, y: 1900.2, mode: 'push', reach: 53.3, seenAt: 123456.7 }],
  ['guest', { type: 'poke', guestId: GUEST_ID, x: 500, y: 400, mode: 'spring', reach: 0, seenAt: 0 }],
  ['guest', { type: 'point', guestId: GUEST_ID, x: 512.3, y: -40 }],
  ['guest', { type: 'point', guestId: GUEST_ID }], // palec zszedł z lustra
  // Wiadomość w dymku (E20-09): w obie strony, w każdym piśmie.
  ['host', { type: 'say', guestId: GUEST_ID, text: 'Hi!\nHow are you?' }],
  ['guest', { type: 'say', guestId: GUEST_ID, text: 'Zażółć gęślą jaźń \\u0041 "—" مرحبا 🎉' }],
  // Poczekalnia Pojedynku (E15-05): gotowość w obie strony i odmowa hosta.
  ['guest', { type: 'ready', guestId: GUEST_ID, ready: true }],
  ['guest', { type: 'ready', guestId: GUEST_ID, ready: true, fighter: 'panda' }],
  ['host', { type: 'ready', guestId: GUEST_ID, ready: false }],
  ['host', { type: 'ready-refused', guestId: GUEST_ID }],
  // Walka (E17-01).
  ['host', { type: 'fight', guestId: GUEST_ID, active: true, number: 2, state: MATCH_STATE, paused: false }],
  ['host', { type: 'fight', guestId: GUEST_ID, active: false }],
  ['host', { type: 'fighter', guestId: GUEST_ID, number: 2, index: 0, fighter: FIGHTER }],
  ['host', { type: 'fighter', guestId: GUEST_ID, number: 2, index: 1, fighter: { name: 'hydra' } }],
  ['host', { type: 'fight-pose', guestId: GUEST_ID, ...FIGHT_POSE }],
  ...EVENTS.map((event) => ['host', { type: 'fight-event', guestId: GUEST_ID, number: 2, event }]),
  ...[
    { type: 'tap', x: -310.2, y: 12.4, power: 0.35 },
    { type: 'tap', x: -310.2, y: 12.4 }, // bez siły — krótkie stuknięcie (K-6)
    { type: 'dash', x: 40, y: -300 },
    { type: 'guard', down: true },
    { type: 'guard', down: false },
    { type: 'walk', x: -0.5 },
  ].map((intent) => ['guest', { type: 'intent', guestId: GUEST_ID, number: 2, intent, seenAt: 74.1 }]),
  ['guest', { type: 'fight-leave', guestId: GUEST_ID, number: 2 }],
  ['guest', { type: 'fight-away', guestId: GUEST_ID, number: 2, away: true }],
];

test('identyfikator gościa: losowy, poprawny i niepowtarzalny', () => {
  const ids = new Set();
  for (let i = 0; i < 1000; i += 1) {
    const id = createGuestId();
    assert.ok(isValidGuestId(id), id);
    assert.equal(id.length, 12);
    ids.add(id);
  }
  assert.equal(ids.size, 1000);
  assert.equal(createGuestId(() => 0), 'aaaaaaaaaaaa');
  for (const bad of ['', 'abc', 'ABCDEFGHIJKL', 'abcdefgh-ijk', 'a'.repeat(33), null, 12345678]) {
    assert.equal(isValidGuestId(bad), false, String(bad));
  }
});

test('tryb pokoju w powitaniu (E10-03): identyfikator sprawdzony co do zapisu, a nie co do listy trybów', () => {
  for (const mode of ['play', 'duel', 'team-2']) assert.ok(isValidRoomMode(mode), mode);
  for (const bad of ['Duel', '', ' play', '2v2', 'tańczy', 'a'.repeat(33), null, undefined, 1]) {
    assert.equal(isValidRoomMode(bad), false, String(bad));
  }
  // Tryb, którego ta wersja nie zna, przechodzi dalej: o nieznanym trybie mówi aplikacja, a nie zgubione powitanie.
  assert.deepEqual(guestSide().decode(frame({ type: 'welcome', mode: 'team-2' })), {
    status: 'message',
    message: { type: 'welcome', guestId: GUEST_ID, mode: 'team-2' },
  });
  const bad = guestSide().decode(frame({ type: 'welcome', mode: 'Pojedynek' }));
  assert.equal(bad.error, 'bad-payload');
  assert.equal(bad.detail, 'welcome — mode: nieprawidłowy tryb pokoju');
});

test('każdy typ wiadomości przechodzi przez ramkę bez zmian, z wersją protokołu w kopercie', () => {
  for (const [sender, message] of SAMPLES) {
    const frames = encodeMessage(message);
    assert.equal(frames.length, 1, message.type);
    const raw = JSON.parse(frames[0]);
    assert.equal(raw.protocol, PROTOCOL_VERSION);
    assert.equal(raw.type, message.type);
    assert.equal(raw.guestId, GUEST_ID);
    const decoder = createMessageDecoder({ sender });
    assert.deepEqual(decoder.decode(frames[0]), { status: 'message', message }, message.type);
  }
});

test('nadawca wiadomości dobrze zbudowanej, ale nie swojej, nie jest przyjmowany', () => {
  for (const [sender, message] of SAMPLES) {
    if (['bye', 'ping', 'pong', 'ready', 'say'].includes(message.type)) continue;
    const other = sender === 'guest' ? 'host' : 'guest';
    const result = createMessageDecoder({ sender: other }).decode(encodeMessage(message)[0]);
    assert.equal(result.error, 'wrong-direction', message.type);
  }
  // Statusy, pożegnanie, gotowość i wiadomość wolno wysłać obu stronom.
  for (const sender of ['guest', 'host']) {
    const result = createMessageDecoder({ sender }).decode(encodeMessage({ type: 'ping', guestId: GUEST_ID, seq: 7 })[0]);
    assert.equal(result.status, 'message');
  }
  assert.throws(() => createMessageDecoder({ sender: 'peer' }), TypeError);
});

test('błędna wiadomość własna to błąd programu: wysyłanie rzuca TypeError', () => {
  const bad = [
    null,
    { type: 'nope', guestId: GUEST_ID },
    { type: 'part', guestId: GUEST_ID, index: 0, count: 2, data: 'x' },
    { type: 'toString', guestId: GUEST_ID },
    { type: 'hello', guestId: 'ZŁY' },
    { type: 'reject', guestId: GUEST_ID, reason: 'nie' },
    { type: 'stroke-start', guestId: GUEST_ID, strokeId: 0, x: 1, y: 1 },
    { type: 'stroke-start', guestId: GUEST_ID, strokeId: 1, x: Number.NaN, y: 1 },
    { type: 'stroke-start', guestId: GUEST_ID, strokeId: 1, x: 1, y: 1, lineWidth: minLineWidth - 0.1 },
    { type: 'stroke-start', guestId: GUEST_ID, strokeId: 1, x: 1, y: 1, lineWidth: '8' },
    { type: 'stroke-start', guestId: GUEST_ID, strokeId: 1, x: 1, y: 1, role: 'Arm' },
    { type: 'stroke-start', guestId: GUEST_ID, strokeId: 1, x: 1, y: 1, role: null },
    { type: 'stroke-start', guestId: GUEST_ID, strokeId: 1, x: 1, y: 1, role: 'a'.repeat(maxRoleLength + 1) },
    { type: 'stroke-points', guestId: GUEST_ID, strokeId: 1, from: 0, points: [1, 1] },
    { type: 'stroke-points', guestId: GUEST_ID, strokeId: 1, from: 1, points: [1, 1, 1] },
    { type: 'stroke-points', guestId: GUEST_ID, strokeId: 1, from: 1, points: [1, , 2, 2] }, // dziura w tablicy
    { type: 'snapshot', guestId: GUEST_ID, drawing: { ...SMALL_DRAWING, version: 2 } },
    { type: 'creature', guestId: GUEST_ID, alive: 1 },
    { type: 'ping', guestId: GUEST_ID, seq: -1 },
    // Stworek (E6-06): pola i całość pełnego stanu.
    { type: 'creature', guestId: GUEST_ID, alive: true, number: 0 },
    { type: 'creature', guestId: GUEST_ID, alive: true, number: 1.5 },
    { type: 'creature', guestId: GUEST_ID, alive: true, number: 1, behavior: 'Party' },
    { type: 'creature', guestId: GUEST_ID, alive: true, number: 1, behavior: 'a'.repeat(33) },
    { type: 'creature', guestId: GUEST_ID, alive: true, number: 1, drawing: SMALL_DRAWING },
    { type: 'creature', guestId: GUEST_ID, alive: true, number: 1, skeleton: SKELETON },
    { type: 'creature', guestId: GUEST_ID, alive: false, number: 1, drawing: SMALL_DRAWING, skeleton: SKELETON },
    { type: 'creature', guestId: GUEST_ID, alive: true, drawing: SMALL_DRAWING, skeleton: SKELETON },
    { type: 'creature', guestId: GUEST_ID, alive: true, number: 1, drawing: { ...SMALL_DRAWING, strokes: [] }, skeleton: { ...SKELETON, eyes: [] } },
    { type: 'creature', guestId: GUEST_ID, alive: true, number: 1, drawing: SMALL_DRAWING, skeleton: { ...SKELETON, eyes: [{ ...SKELETON.eyes[0], strokeIndex: 2 }] } },
    { type: 'creature', guestId: GUEST_ID, alive: true, number: 1, drawing: SMALL_DRAWING, skeleton: { ...SKELETON, eyes: [{ ...SKELETON.eyes[0], pupils: [0, 2] }] } },
    { type: 'creature', guestId: GUEST_ID, alive: true, number: 1, drawing: SMALL_DRAWING, skeleton: { ...SKELETON, spine: [500, 200, 500] } },
    { type: 'pose', guestId: GUEST_ID, ...POSE, girth: [1, 1, 1] },
    { type: 'pose', guestId: GUEST_ID, ...POSE, number: undefined },
    { type: 'pose', guestId: GUEST_ID, ...POSE, open: 1.5 },
    { type: 'pose', guestId: GUEST_ID, ...POSE, frame: [0, 0, 0, 100] },
    // Stery gościa (E6-07).
    { type: 'control', guestId: GUEST_ID },
    { type: 'control', guestId: GUEST_ID, granted: 'true' },
    { type: 'behavior-request', guestId: GUEST_ID },
    { type: 'behavior-request', guestId: GUEST_ID, name: 'Follow' },
    { type: 'poke', guestId: GUEST_ID, x: 1, y: 1, mode: 'kick', reach: 10, seenAt: 5 },
    { type: 'poke', guestId: GUEST_ID, x: 1, y: 1, mode: 'push', seenAt: 5 },
    { type: 'poke', guestId: GUEST_ID, x: 1, y: 1, mode: 'push', reach: -1, seenAt: 5 },
    { type: 'poke', guestId: GUEST_ID, x: Number.POSITIVE_INFINITY, y: 1, mode: 'push', reach: 10, seenAt: 5 },
    { type: 'poke', guestId: GUEST_ID, x: 1, y: 1, mode: 'push', reach: 10 },
    { type: 'poke', guestId: GUEST_ID, x: 1, y: 1, mode: 'push', reach: 10, seenAt: -1 },
    { type: 'point', guestId: GUEST_ID, x: 5 },
    { type: 'point', guestId: GUEST_ID, x: 5, y: Number.NaN },
    // Gotowość (E15-05).
    { type: 'ready', guestId: GUEST_ID },
    { type: 'ready', guestId: GUEST_ID, ready: 1 },
    { type: 'ready', guestId: GUEST_ID, ready: false, fighter: 'panda' },
    { type: 'ready', guestId: GUEST_ID, ready: true, fighter: 'Panda!' },
    { type: 'ready', guestId: GUEST_ID, ready: true, fighter: 3 },
    // Tryb pokoju (E10-03).
    { type: 'welcome', guestId: GUEST_ID, mode: 'Duel' },
    { type: 'welcome', guestId: GUEST_ID, mode: '' },
    { type: 'welcome', guestId: GUEST_ID, mode: null },
    { type: 'welcome', guestId: GUEST_ID, mode: 'a'.repeat(33) },
  ];
  for (const message of bad) assert.throws(() => encodeMessage(message), TypeError, JSON.stringify(message));
});

test('śmieci z sieci: kod błędu zamiast wyjątku, a dekoder czyta dalej', () => {
  const decoder = hostSide();
  const cases = [
    [42, 'not-text'],
    [null, 'not-text'],
    [{ type: 'hello' }, 'not-text'],
    ['x'.repeat(maxFrameBytes + 1), 'too-large'],
    ['{', 'not-json'],
    ['', 'not-json'],
    ['[]', 'not-object'],
    ['null', 'not-object'],
    ['"hello"', 'not-object'],
    [JSON.stringify({ type: 'hello', guestId: GUEST_ID }), 'protocol-version'],
    [frame({ type: 'nope' }), 'unknown-type'],
    [frame({ type: '__proto__' }), 'unknown-type'],
    [frame({ type: 'constructor' }), 'unknown-type'],
    [frame({ type: { toString: 1 } }), 'unknown-type'],
    [frame({}), 'unknown-type'],
    [frame({ type: 'hello', guestId: 'ABCDEFGHIJKL' }), 'bad-guest-id'],
    [frame({ type: 'hello', guestId: null }), 'bad-guest-id'],
    [frame({ type: 'welcome' }), 'wrong-direction'],
    [frame({ type: 'stroke-start', strokeId: 1, x: -0.1, y: 5 }), 'bad-payload'],
    [frame({ type: 'stroke-start', strokeId: 1, x: '5', y: 5 }), 'bad-payload'],
    [frame({ type: 'stroke-start', strokeId: 1, x: 5, y: 1e9 }), 'bad-payload'],
    [frame({ type: 'stroke-start', strokeId: 1.5, x: 5, y: 5 }), 'bad-payload'],
    [frame({ type: 'stroke-start', strokeId: maxStrokeId + 1, x: 5, y: 5 }), 'bad-payload'],
    [frame({ type: 'stroke-start', strokeId: 1, x: 5, y: 5, lineWidth: maxLineWidth + 1 }), 'bad-payload'],
    [frame({ type: 'stroke-start', strokeId: 1, x: 5, y: 5, lineWidth: null }), 'bad-payload'],
    [frame({ type: 'snapshot', drawing: { ...SMALL_DRAWING, strokes: [{ id: 1, points: [5, 5], lineWidth: 0 }] } }), 'bad-payload'],
    [frame({ type: 'stroke-points', strokeId: 1, from: 1, points: [] }), 'bad-payload'],
    [frame({ type: 'stroke-points', strokeId: 1, from: 1, points: [1, null] }), 'bad-payload'],
    [frame({ type: 'stroke-points', strokeId: 1, from: 1, points: '1,2' }), 'bad-payload'],
    [frame({ type: 'stroke-points', strokeId: 1, points: [1, 2] }), 'bad-payload'],
    [frame({ type: 'stroke-end' }), 'bad-payload'],
    [frame({ type: 'snapshot' }), 'bad-payload'],
    [frame({ type: 'snapshot', drawing: { ...SMALL_DRAWING, strokes: [{ id: 1, points: [1001, 5] }] } }), 'bad-payload'],
    [frame({ type: 'ping', seq: 1.5 }), 'bad-payload'],
  ];
  for (const [input, error] of cases) {
    const result = decoder.decode(input);
    assert.equal(result.status, 'error', `${error}: ${String(input).slice(0, 60)}`);
    assert.equal(result.error, error, String(input).slice(0, 60));
    // Po każdym błędzie następna poprawna ramka jest czytana normalnie.
    assert.equal(decoder.decode(frame({ type: 'hello' })).status, 'message');
  }
  const snapshotProblem = decoder.decode(frame({ type: 'snapshot', drawing: { ...SMALL_DRAWING, version: 9 } }));
  assert.match(snapshotProblem.detail, /drawing: nieobsługiwana wersja formatu/);
});

test('inna wersja protokołu: błąd z wersją nadawcy, żeby aplikacja mogła powiedzieć „odśwież”', () => {
  const decoder = guestSide();
  assert.deepEqual(decoder.decode(JSON.stringify({ protocol: 2, type: 'welcome', guestId: GUEST_ID })), {
    status: 'error',
    error: 'protocol-version',
    version: 2,
    guestId: GUEST_ID,
  });
  assert.equal(decoder.decode(JSON.stringify({ protocol: 2, type: 'hello', guestId: 'ZŁY' })).guestId, undefined);
  // Nowsza wersja może mieć typy, których ta nie zna — liczy się wersja, nie nieznany typ.
  assert.equal(decoder.decode(JSON.stringify({ protocol: 2, type: 'nowy-typ' })).error, 'protocol-version');
  assert.equal(decoder.decode(JSON.stringify({ protocol: '1', type: 'welcome', guestId: GUEST_ID })).version, null);
});

test('odebrana wiadomość ma tylko znane pola, a JSON nie podmienia prototypów', () => {
  const decoder = hostSide();
  const text = '{"protocol":1,"type":"stroke-end","guestId":"k3x9q2m7a1b4","strokeId":4,"evil":1,"__proto__":{"polluted":true}}';
  const result = decoder.decode(text);
  assert.deepEqual(result, { status: 'message', message: { type: 'stroke-end', guestId: GUEST_ID, strokeId: 4 } });
  assert.equal(Object.getPrototypeOf(result.message), Object.prototype);
  assert.equal({}.polluted, undefined);

  const drawing = { ...SMALL_DRAWING, extra: 'x', strokes: [{ id: 1, points: [1, 2], lineWidth: 8, note: 'y' }, { id: 2, points: [3, 4] }] };
  const snapshot = decoder.decode(frame({ type: 'snapshot', drawing }));
  assert.deepEqual(snapshot.message.drawing, {
    ...SMALL_DRAWING,
    strokes: [{ id: 1, points: [1, 2], lineWidth: 8 }, { id: 2, points: [3, 4] }],
  });
  // Wysyłanie też przepuszcza tylko pola K-1.
  assert.deepEqual(JSON.parse(encodeMessage({ type: 'snapshot', guestId: GUEST_ID, drawing })[0]).drawing, snapshot.message.drawing);
});

test('stworek z sieci (E6-06): pola szkieletu i pozy sprawdzone co do liczby, a pełny stan — w całości', () => {
  const decoder = guestSide();
  const creature = (fields) => frame({ type: 'creature', alive: true, number: 2, drawing: SMALL_DRAWING, skeleton: SKELETON, ...fields });
  const eye = (fields) => ({ ...SKELETON, eyes: [{ ...SKELETON.eyes[0], ...fields }] });
  const pose = (fields) => frame({ type: 'pose', ...POSE, ...fields });
  const cases = [
    [creature({ skeleton: undefined }), 'migawka i szkielet idą razem'],
    [creature({ alive: false }), 'migawka tylko z żywym stworkiem'],
    [creature({ drawing: { ...SMALL_DRAWING, strokes: [] }, skeleton: { ...SKELETON, eyes: [] } }), 'stworek z rysunku bez tuszu'],
    [creature({ drawing: { ...SMALL_DRAWING, strokes: [{ id: 1, points: [120, 300], role: 'eye-spot' }] }, skeleton: { ...SKELETON, eyes: [] } }), 'stworek z rysunku bez tuszu'],
    [creature({ skeleton: eye({ strokeIndex: 5 }) }), 'oko spoza kresek migawki'],
    [creature({ skeleton: eye({ strokeIndex: -2 }) }), 'nieprawidłowe oko'],
    [creature({ drawing: { ...SMALL_DRAWING, strokes: [{ id: 3, points: [1, 1], role: 'eye-spot' }, SMALL_DRAWING.strokes[1]] } }), 'oko spoza kresek migawki'],
    [creature({ skeleton: eye({ s: 1.2 }) }), 'nieprawidłowe oko'],
    [creature({ skeleton: eye({ radius: 0 }) }), 'nieprawidłowe oko'],
    [creature({ skeleton: eye({ d: '5' }) }), 'nieprawidłowe oko'],
    [creature({ skeleton: eye({ pupils: [1, , 0] }) }), 'nieprawidłowe oko'], // eslint-disable-line no-sparse-arrays
    [creature({ skeleton: eye({ inner: -1 }) }), 'nieprawidłowe oko'],
    [creature({ skeleton: { ...SKELETON, eyes: {} } }), 'nieprawidłowa lista oczu'],
    [creature({ skeleton: { ...SKELETON, spine: [...SKELETON.spine.slice(0, 7), null] } }), 'nieprawidłowy kręgosłup'],
    [creature({ skeleton: { ...SKELETON, spine: Array(130).fill(1) } }), 'nieprawidłowy kręgosłup'],
    [creature({ skeleton: [] }), 'oczekiwano obiektu'],
    [creature({ behavior: 'tańczy' }), 'nieprawidłowa nazwa zachowania'],
    [pose({ number: undefined }), 'nieprawidłowy numer stworka'],
    [pose({ time: -1 }), 'nieprawidłowy czas'],
    [pose({ time: '5' }), 'nieprawidłowy czas'],
    [pose({ spine: [...POSE.spine.slice(0, 7), 1e7] }), 'nieprawidłowy kręgosłup'],
    [pose({ spine: POSE.spine.slice(0, 7) }), 'nieprawidłowy kręgosłup'],
    [pose({ girth: [1, 0, 1, 1] }), 'nieprawidłowa grubość ciała'],
    [pose({ girth: [1, 1, 1] }), 'grubość nie pasuje do kręgosłupa'],
    [pose({ open: -0.1 }), 'oczekiwano liczby 0…1'],
    [pose({ look: [0.5, 1.1] }), 'nieprawidłowe spojrzenie'],
    [pose({ look: [0.5] }), 'nieprawidłowe spojrzenie'],
    [pose({ frame: [0, 0, 100, -1] }), 'nieprawidłowy kadr'],
    [pose({ frame: [0, 0, 100] }), 'nieprawidłowy kadr'],
  ];
  for (const [input, problem] of cases) {
    const result = decoder.decode(input);
    assert.equal(result.error, 'bad-payload', input.slice(0, 120));
    assert.ok(result.detail.includes(problem), `${result.detail} — oczekiwano: ${problem}`);
  }
  // Tylko pola szkieletu i oka idą dalej; obce dodatki przepadają.
  const extra = { ...SKELETON, note: 'x', eyes: [{ ...SKELETON.eyes[0], color: 'red' }] };
  const decoded = decoder.decode(creature({ skeleton: extra }));
  assert.deepEqual(decoded.message.skeleton, SKELETON);
  // Oko to osobna kreska rysunku, więc oczu nie może być więcej niż kresek (K-1).
  const crowd = { ...SKELETON, eyes: Array(APP_CONFIG.drawing.maxStrokes + 1).fill(SKELETON.eyes[0]) };
  const crowded = { type: 'creature', guestId: GUEST_ID, alive: true, number: 2, drawing: SMALL_DRAWING, skeleton: crowd };
  assert.throws(() => encodeMessage(crowded), /nieprawidłowa lista oczu/);
  // Gotowe oko (D-34) nie wskazuje kreski, a jego znak zostaje w rysunku — lustro liczy kreski bez znaków.
  const ready = { strokeIndex: -1, s: 0.1, d: 40, radius: 30, pupils: [], inner: 0, pupilRadius: 0 };
  const drawing = { ...SMALL_DRAWING, strokes: [{ id: 3, points: [400, 260], role: 'eye-spot' }, ...SMALL_DRAWING.strokes] };
  const { message } = decoder.decode(creature({ drawing, skeleton: { ...SKELETON, eyes: [...SKELETON.eyes, ready] } }));
  assert.deepEqual(message.skeleton.eyes, [...SKELETON.eyes, ready]);
  assert.equal(message.drawing.strokes[0].role, 'eye-spot');
  // Poza hosta mieści się w jednej małej ramce: kilkanaście na sekundę nie zatka łącza.
  const spine = Array.from({ length: 14 }, (_, i) => -1234.5 - i * 101.3);
  const girth = Array.from({ length: 7 }, (_, i) => 0.8765 + i * 0.0123);
  const big = { ...POSE, number: 99_999, time: 98_765_432.1, spine, girth, open: 0.123, look: [-0.765, 0.643], frame: [-1234.5, -987.6, 3456.7, 2345.6] };
  const [text] = encodeMessage({ type: 'pose', guestId: GUEST_ID, ...big });
  assert.ok(text.length < 450, `poza: ${text.length} B`);
  assert.deepEqual(decoder.decode(text), { status: 'message', message: { type: 'pose', guestId: GUEST_ID, ...big } });
});

test('stery gościa z sieci (E6-07): polecenia sprawdzone co do pola, a punkt palca — w całości', () => {
  const decoder = hostSide();
  const poke = (fields) => frame({ type: 'poke', x: 500, y: 400, mode: 'push', reach: 40, seenAt: 9876.5, ...fields });
  const point = (fields) => frame({ type: 'point', ...fields });
  const cases = [
    [poke({ x: 1e7 }), 'x: nieprawidłowa współrzędna sceny'],
    [poke({ y: '400' }), 'y: nieprawidłowa współrzędna sceny'],
    [poke({ mode: 'kick' }), 'mode: nieznana wartość'],
    [poke({ mode: undefined }), 'mode: nieznana wartość'],
    [poke({ reach: -0.5 }), 'reach: nieprawidłowy zasięg'],
    [poke({ reach: null }), 'reach: nieprawidłowy zasięg'],
    [poke({ seenAt: undefined }), 'seenAt: nieprawidłowy czas'],
    [poke({ seenAt: '9876' }), 'seenAt: nieprawidłowy czas'],
    [point({ x: 5 }), 'x i y idą razem'],
    [point({ y: 5 }), 'x i y idą razem'],
    [point({ x: 5, y: null }), 'y: nieprawidłowa współrzędna sceny'],
    [frame({ type: 'behavior-request', name: 'tańczy' }), 'name: nieprawidłowa nazwa zachowania'],
    [frame({ type: 'behavior-request' }), 'name: nieprawidłowa nazwa zachowania'],
  ];
  for (const [input, problem] of cases) {
    const result = decoder.decode(input);
    assert.equal(result.error, 'bad-payload', input);
    assert.ok(result.detail.includes(problem), `${result.detail} — oczekiwano: ${problem}`);
  }
  assert.equal(guestSide().decode(frame({ type: 'control', granted: 'yes' })).detail, 'control — granted: oczekiwano true albo false');
  // Punkt palca to mała ramka: raz na klatkę nie zatka łącza.
  const [text] = encodeMessage({ type: 'point', guestId: 'z'.repeat(32), x: -123456.7, y: 98765.4 });
  assert.ok(text.length < 120, `punkt: ${text.length} B`);
});

test('wiadomość z sieci (E20-09): dekoder sam ją czyści, a pustą i za długą odrzuca; ramka zostaje w ASCII i w limicie', () => {
  const { maxLength } = APP_CONFIG.speech;
  const say = (text) => guestSide().decode(frame({ type: 'say', text }));
  assert.equal(say('  a\u0000b \r\n\n \u202ec ').message.text, 'ab\nc');
  assert.equal(say('<img src=x onerror=alert(1)>').message.text, '<img src=x onerror=alert(1)>', 'tekst zostaje tekstem');
  for (const bad of ['', ' \n ', 'a'.repeat(maxLength + 1), null, 5, ['Hi'], undefined]) {
    assert.equal(say(bad).detail, 'say — text: nieprawidłowa wiadomość', JSON.stringify(bad));
    assert.throws(() => encodeMessage({ type: 'say', guestId: GUEST_ID, text: bad }), TypeError);
  }
  // Rozmiar ramki liczy się w znakach, więc musi to być też liczba bajtów (§3.4, K-2).
  const frames = encodeMessage({ type: 'say', guestId: 'z'.repeat(32), text: '🎉'.repeat(maxLength / 2) });
  assert.equal(frames.length, 1);
  assert.match(frames[0], /^[\x20-\x7e]+$/);
  assert.ok(frames[0].length < maxFrameBytes);
});

test('walka z sieci (E17-01): zagnieżdżone pola sprawdzone co do wartości, bez wyjątku', () => {
  const decoder = { host: guestSide(), guest: hostSide() };
  const fighter = (change) => {
    const copy = structuredClone(FIGHTER);
    change(copy);
    return { type: 'fighter', number: 2, index: 0, fighter: copy };
  };
  const pose = (change) => {
    const copy = structuredClone(FIGHT_POSE);
    change(copy);
    return { type: 'fight-pose', ...copy };
  };
  const state = (change) => ({ type: 'fight', active: true, number: 2, paused: false, state: { ...MATCH_STATE, ...change } });
  const event = (change, base = EVENTS[0]) => ({ type: 'fight-event', number: 2, event: { ...base, ...change } });
  const intent = (value, rest = {}) => ({ type: 'intent', number: 2, seenAt: 1, intent: value, ...rest });
  const fromHost = {
    'mecz bez stanu': { type: 'fight', active: true, number: 2, paused: false },
    'arena z sieci': { ...state({}), arena: '<img src=x>' },
    'arena bez nazwy': { ...state({}), arena: '' },
    'arena null': { ...state({}), arena: null },
    'stan bez meczu': { type: 'fight', active: false, number: 2 },
    'mecz zerowy': { ...state({}), number: 0 },
    'nieznana faza': state({ phase: 'pause' }),
    'wynik trzeciego': state({ winner: 2 }),
    'trzech gotowych': state({ ready: [true, true, true] }),
    'wygrane jednego': state({ wins: [1] }),
    'runda wygrana nie wiadomo jak': state({ outcome: { winner: 1, by: 'magic' } }),
    'wynik rundy napisem': state({ outcome: 'ko' }),
    'zawodnik trzeci': { ...fighter(() => {}), index: 2 },
    'zawodnik null': { type: 'fighter', number: 2, index: 0, fighter: null },
    'nazwa z sieci': { type: 'fighter', number: 2, index: 0, fighter: { name: '<img src=x>' } },
    'nazwa null': { type: 'fighter', number: 2, index: 0, fighter: { name: null } },
    'bez części': fighter((value) => (value.chains = [])),
    'część nie jest obiektem': fighter((value) => (value.chains[1] = [])),
    'staw poza częścią': fighter((value) => (value.chains[1].joint.s = 2)),
    'węzeł null': fighter((value) => (value.chains[0].nodes[1] = null)),
    'masa zero': fighter((value) => (value.chains[0].masses[0] = 0)),
    'kreska z samej grubości': fighter((value) => (value.chains[0].strokes = [[2]])),
    'ozdoba bez przesunięcia': fighter((value) => (value.chains[1].details = [[2, 0.5, 1]])),
    'ozdoby null': fighter((value) => (value.chains[1].details = null)),
    'oko bez promienia': fighter((value) => delete value.chains[1].eyes[0].radius),
    'poza jednego': pose((value) => value.fighters.pop()),
    'strona zero': pose((value) => (value.fighters[0].side = 0)),
    'życie ponad pełne': pose((value) => (value.fighters[0].bars[0] = 1.5)),
    'węzły bez pary': pose((value) => value.fighters[0].nodes.push(1)),
    'stan jako obiekt': pose((value) => (value.fighters[0].states = [{}])),
    'czas świata null': pose((value) => (value.world = null)),
    'nieznane zdarzenie': event({ type: 'constructor' }),
    'zdarzenie bez rodzaju': event({ type: undefined }),
    'cios bez obrażeń': event({ damage: undefined }),
    'cios trzeciego': event({ attacker: 2 }),
    'cios bez atakującego': event({ attacker: null }),
    'nokaut bez chwili': event({ since: undefined }, EVENTS[2]),
    'zdarzenie nie jest obiektem': { type: 'fight-event', number: 2, event: 'ko' },
  };
  const fromGuest = {
    'nieznany zamiar': intent({ type: 'fly' }),
    'zamiar null': intent(null),
    'stuknięcie bez miejsca': intent({ type: 'tap', x: 1 }),
    'stuknięcie bez końca': intent({ type: 'tap', x: 1e300, y: 0 }),
    'siła ponad pełną': intent({ type: 'tap', x: 1, y: 1, power: 3 }),
    'obrona bez stanu': intent({ type: 'guard' }),
    'marsz za szybki': intent({ type: 'walk', x: 1.5 }),
    'bez chwili obrazu': intent({ type: 'guard', down: true }, { seenAt: undefined }),
    'chwila ujemna': intent({ type: 'guard', down: true }, { seenAt: -1 }),
    'bez numeru meczu': intent({ type: 'guard', down: true }, { number: undefined }),
    'wyjście bez numeru meczu': { type: 'fight-leave' },
    'zakryta karta bez stanu': { type: 'fight-away', number: 2 },
  };
  for (const [sender, cases] of Object.entries({ host: fromHost, guest: fromGuest })) {
    for (const [name, message] of Object.entries(cases)) {
      const result = decoder[sender].decode(frame(message));
      assert.equal(result.error, 'bad-payload', `${name}: ${JSON.stringify(result).slice(0, 120)}`);
      assert.throws(() => encodeMessage({ guestId: GUEST_ID, ...message }), TypeError, name);
    }
  }
  assert.equal(decoder.guest.decode(frame(fromGuest['marsz za szybki'])).detail, 'intent — intent: x: nieprawidłowa strona marszu');
});

test('walka z sieci (E17-01): z zagnieżdżonych obiektów dalej idą tylko znane pola', () => {
  const extra = { obcy: 1, constructor: 'x' };
  const clean = (sender, message) => {
    const { message: read } = (sender === 'host' ? guestSide() : hostSide()).decode(frame(message));
    return JSON.stringify(read);
  };
  const dirtyFighter = { ...FIGHTER, ...extra, chains: FIGHTER.chains.map((chain) => ({ ...chain, ...extra, eyes: chain.eyes.map((eye) => ({ ...eye, ...extra })) })) };
  const outputs = [
    clean('host', { type: 'fight', active: true, number: 1, paused: true, state: { ...MATCH_STATE, ...extra, outcome: { ...MATCH_STATE.outcome, ...extra } } }),
    clean('host', { type: 'fighter', number: 1, index: 0, fighter: dirtyFighter }),
    clean('host', { type: 'fighter', number: 1, index: 0, fighter: { name: 'panda', ...FIGHTER } }), // nazwa wystarcza
    clean('host', { type: 'fight-pose', ...FIGHT_POSE, fighters: FIGHT_POSE.fighters.map((one) => ({ ...one, ...extra })) }),
    clean('host', { type: 'fight-event', number: 1, event: { ...EVENTS[4], ...extra, damage: 5 } }),
    clean('guest', { type: 'intent', number: 1, seenAt: 0, intent: { type: 'walk', x: 1, seenAt: 99, ...extra } }),
  ];
  for (const text of outputs) assert.ok(text.startsWith('{') && !/obcy|constructor/.test(text), text.slice(0, 200));
  assert.ok(outputs[2].endsWith('"fighter":{"name":"panda"}}'));
  assert.ok(!outputs[4].includes('damage'), 'pole innego zdarzenia');
  assert.ok(!outputs[5].includes('99'));
});

test('prawdziwy mecz przechodzi przez protokół bez strat: zawodnicy, stany, pozy i zdarzenia (E17-01)', () => {
  const pair = [parseFighter(FIGHTER_DRAWINGS.dragon).fighter, rosterFighter('panda')];
  const counts = pair.map(({ chains }) => chains.reduce((sum, { nodes }) => sum + nodes.length / 2, 0));
  const guest = guestSide();
  // To, co gość odbiera, jest tym, co host wysłał.
  const send = (message) => {
    const result = decodeAll(guest, encodeMessage({ guestId: GUEST_ID, ...message }));
    assert.deepEqual(result, { status: 'message', message: JSON.parse(JSON.stringify({ guestId: GUEST_ID, ...message })) });
    return result.message;
  };
  pair.forEach((fighter, index) => {
    const { fighter: wire } = send({ type: 'fighter', number: 1, index, fighter: packFighter(fighter) });
    assert.equal(unpackFighter(wire).chains.length, fighter.chains.length);
  });

  const match = createMatch(createFightWorld(pair));
  const capture = createFightPoseCapture(match);
  let seed = 3;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const bots = [0, 1].map((index) => createBot(match, index, { level: 'hard', random }));
  const seen = new Set();
  const pending = [];
  match.onChange((state) => seen.add(send({ type: 'fight', active: true, number: 1, state, paused: false }).state.phase));
  match.subscribe((event) => pending.push(send({ type: 'fight-event', number: 1, event: packFightEvent(event) }).event));
  match.setReady(0, true);
  match.setReady(1, true);
  for (let step = 1; match.state().phase !== 'over' && step < 40_000; step += 1) {
    for (const bot of bots) bot.step();
    match.update(1000 / 60);
    if (step % 4 !== 0 && pending.length === 0) continue;
    const pose = send({ type: 'fight-pose', number: 1, ...capture(step * 16.7) });
    assert.ok(isFightPose(pose, counts));
    // Zdarzenie nigdy nie jest późniejsze od pozy z tej samej klatki, więc lustro pokaże je razem z nią.
    for (const event of pending.splice(0)) {
      seen.add(event.type);
      assert.ok(event.time <= pose.world, `${event.type}: ${event.time} po ${pose.world}`);
    }
  }
  assert.equal(match.state().phase, 'over');
  for (const name of ['countdown', 'round', 'result', 'over', 'hit']) assert.ok(seen.has(name), `w meczu był: ${name}`);
});

// Największy rysunek w limitach K-1: najwięcej kresek i punktów, najdłuższe liczby, identyfikatory, grubości i role.
function largestDrawing() {
  const width = shortSide * maxAspect;
  const strokes = [];
  const pointsPerStroke = maxPoints / maxStrokes;
  for (let i = 0; i < maxStrokes; i += 1) {
    const points = [];
    for (let p = 0; p < pointsPerStroke; p += 1) points.push(width - 0.1, shortSide - 0.1);
    strokes.push({ id: maxStrokeId - i, points, lineWidth: maxLineWidth - 0.1, role: 'r'.padEnd(maxRoleLength, 'x') });
  }
  return { version: 1, width, height: shortSide, strokes };
}

test('migawka maksymalnego rozmiaru idzie w częściach mieszczących się w ramce i wraca bez zmian', (t) => {
  const drawing = largestDrawing();
  assert.equal(validateSnapshot(drawing), null);
  const message = { type: 'snapshot', guestId: 'z'.repeat(32), drawing };
  const size = JSON.stringify({ protocol: PROTOCOL_VERSION, ...message }).length;
  t.diagnostic(`największa migawka: ${(size / 1024).toFixed(1)} KiB`);
  // Bez podziału nie zmieściłaby się nawet w limicie Chrome (256 KiB), a mieści się w limicie wiadomości.
  assert.ok(size > 256 * 1024 && size < maxMessageBytes, `${size}`);

  const frames = encodeMessage(message);
  assert.ok(frames.length > 1);
  for (const item of frames) assert.ok(item.length <= maxFrameBytes, `ramka ${item.length}`);
  t.diagnostic(`${frames.length} ramek, największa ${Math.max(...frames.map((item) => item.length))} znaków`);
  assert.deepEqual(decodeAll(hostSide(), frames), { status: 'message', message });
});

test('pełny stan stworka z największym rysunkiem: w częściach, w limicie wiadomości, bez zmian (E6-06)', (t) => {
  const drawing = largestDrawing();
  const skeleton = {
    spine: Array.from({ length: 2 * 64 }, (_, i) => -123456.789 - i),
    // Oko to osobna kreska, więc najgorszy rysunek to same własne oczy.
    eyes: Array.from({ length: drawing.strokes.length }, (_, i) => ({
      strokeIndex: i,
      s: 0.123456789,
      d: -98765.4321,
      radius: 1234.5678,
      pupils: [],
      inner: 1234.5678,
      pupilRadius: 123.456,
    })),
  };
  const message = { type: 'creature', guestId: 'z'.repeat(32), alive: true, number: Number.MAX_SAFE_INTEGER, behavior: 'b'.repeat(32), drawing, skeleton };
  const size = JSON.stringify({ protocol: PROTOCOL_VERSION, ...message }).length;
  t.diagnostic(`największy pełny stan stworka: ${(size / 1024).toFixed(1)} KiB`);
  assert.ok(size <= maxMessageBytes, `${size}`);
  const frames = encodeMessage(message);
  for (const item of frames) assert.ok(item.length <= maxFrameBytes);
  assert.deepEqual(decodeAll(guestSide(), frames), { status: 'message', message });
});

test('zawodnik z najgęstszego rysunku idzie w częściach, w limicie wiadomości, i wraca bez zmian (E17-01)', () => {
  const pins = Array.from({ length: 2 * maxPoints }, (_, i) => (i % 2 === 0 ? 0.12345 : -123.45));
  const fighter = structuredClone(FIGHTER);
  fighter.chains[0].strokes = [[2.19, ...pins]];
  const message = { type: 'fighter', guestId: 'z'.repeat(32), number: Number.MAX_SAFE_INTEGER, index: 1, fighter };
  const frames = encodeMessage(message);
  assert.ok(frames.length > 1 && frames.every((item) => item.length <= maxFrameBytes));
  assert.deepEqual(decodeAll(guestSide(), frames), { status: 'message', message });
});

test('migawka z prawdziwego modelu: host wczytuje dokładnie rysunek gościa', () => {
  const guest = createDrawing();
  guest.setSheet({ width: 1000, height: 1500 });
  const first = guest.beginStroke(100.04, 200);
  guest.addPoint(first, 150, 260.26);
  guest.addPoint(first, 2000, -5); // przyklejony do krawędzi
  const second = guest.beginStroke(500, 500);
  guest.removeStroke(second);
  guest.beginStroke(10, 10, { lineWidth: 4.3, role: 'eye' });

  const result = hostSide().decode(encodeMessage({ type: 'snapshot', guestId: GUEST_ID, drawing: guest.snapshot() })[0]);
  const host = createDrawing();
  host.load(result.message.drawing);
  assert.deepEqual(host.snapshot(), guest.snapshot());
});

test('części: tylko kolejno, bez przeplatania i w granicach rozmiaru', () => {
  const text = frame({ type: 'stroke-end', strokeId: 9 });
  const [a, b] = [text.slice(0, 20), text.slice(20)];
  const decoder = hostSide();
  const ok = { status: 'message', message: { type: 'stroke-end', guestId: GUEST_ID, strokeId: 9 } };
  assert.deepEqual(decodeAll(decoder, [part(0, 2, a), part(1, 2, b)]), ok);

  const broken = [
    [[part(1, 2, b)], 'bad-part'],
    [[part(0, 2, a), part(0, 2, a)], 'bad-part'],
    [[part(0, 2, a), part(1, 3, b)], 'bad-part'],
    [[part(0, 2, a), part(1, 2, b, 'innygosc123')], 'bad-part'],
    [[part(0, 2, a), frame({ type: 'hello' })], 'bad-part'],
    [[part(0, 1, text)], 'bad-part'],
    [[part(0, 2, '')], 'bad-part'],
    [[part(0, 1e6, a)], 'bad-part'],
    [[part(0, 2, a), part(1, 2, 'zepsuty')], 'not-json'],
    [[part(0, 2, part(0, 2, 'x').slice(0, 30)), part(1, 2, part(0, 2, 'x').slice(30))], 'bad-part'],
    [[part(0, 2, a), part(1, 2, b.replace('k3x9q2m7a1b4', 'inny0gosc000'))], 'bad-part'],
    [[part(0, 2, a), JSON.stringify({ protocol: 2, type: 'part' })], 'protocol-version'],
  ];
  for (const [frames, error] of broken) {
    const result = decodeAll(decoder, frames);
    assert.equal(result.error, error, frames.join(' | ').slice(0, 120));
    // Po błędzie zaczęta wiadomość przepada, a następna dochodzi normalnie.
    assert.deepEqual(decodeAll(decoder, [part(0, 2, a), part(1, 2, b)]), ok);
  }
});

test('części: suma ponad limit wiadomości jest odrzucana, zanim zajmie pamięć', () => {
  const decoder = hostSide();
  const chunk = 'x'.repeat(15_000);
  const count = Math.ceil(maxMessageBytes / chunk.length) + 1;
  let result;
  for (let index = 0; index < count; index += 1) {
    result = decoder.decode(part(index, count, chunk));
    if (result.status !== 'pending') break;
  }
  assert.equal(result.error, 'too-large');
});
