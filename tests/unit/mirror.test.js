// Testy lustra stworka u gościa (E6-06, D-02, K-3 wersja 5): ciało lustra ustawione pozą hosta — przez
// JSON, jak przez sieć (K-2) — rysuje to samo co host: te same kreski i oczy, z dokładnością zaokrąglenia
// pozy (pose.js). Host to prawdziwy silnik bez sceny: parser, rig z fizyką, oczy z mruganiem i wzrokiem,
// zachowania z rejestru i szturchnięcia. Scenę i pętlę lustra na prawdziwej stronie sprawdza scenariusz
// przeglądarkowy tests/browser/sandbox.json (browser-check).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { parseDrawing, skeletonOf } from '../../src/creature/creature-parser.js';
import { createRig } from '../../src/creature/rig.js';
import { createEyes } from '../../src/creature/animation/blinking.js';
import { createBehaviorManager } from '../../src/creature/animation/behavior-manager.js';
import { BEHAVIORS } from '../../src/creature/animation/behaviors/registry.js';
import { capturePose, isPose } from '../../src/creature/pose.js';
import { createMirror, createMirrorBody, frameToScene, sceneToFrame } from '../../src/creature/mirror.js';
import { createCreatureRenderer } from '../../src/creature/render/creature-renderer.js';
import { CREATURE_CONFIG } from '../../src/creature/creature-config.js';
import { sceneToSheet } from '../../src/drawing/canvas.js';
import { isInk } from '../../src/drawing/ink.js';

const FRAME_MS = 1000 / 60;

/** Deterministyczne źródło losowości (mulberry32). */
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

function segment(x0, y0, x1, y1, n) {
  const points = [];
  for (let i = 0; i < n; i += 1) {
    const f = i / (n - 1);
    points.push(x0 + (x1 - x0) * f, y0 + (y1 - y0) * f);
  }
  return points;
}

function ellipse(cx, cy, rx, ry, n) {
  const points = [];
  for (let i = 0; i <= n; i += 1) {
    const a = (2 * Math.PI * i) / n;
    points.push(cx + rx * Math.cos(a), cy + ry * Math.sin(a));
  }
  return points;
}

/** Migawka K-1 z podanych kresek. */
function snapshotOf(...strokes) {
  return {
    version: 1,
    width: 1000,
    height: 1000,
    strokes: strokes.map((stroke, i) => ({ id: i + 1, lineWidth: 12, ...stroke })),
  };
}

// Kleks i gotowe oczy na nim; znaki stoją przed tuszem, bo numery kresek nie mogą się przez nie przesunąć. Oczy mają
// promień 30 (24 i pół grubości kreski): z takimi powstał wzorzec ruchu niżej, a stuknięcie daje od E20-08 mniejsze.
const BLOB = [{ points: ellipse(500, 520, 300, 220, 80), lineWidth: 20 }, { points: segment(380, 600, 620, 640, 9) }];
const READY_EYES = [539.6, 460.4].map((x) => ({ points: [x - 24, 370.4, x + 24, 370.4], role: 'eye-spot' }));

/** Rysunki z każdym rodzajem oczu (D-34): narysowane ze źrenicami, gotowe, jedno oko z boku i bez oczu. */
const DRAWINGS = {
  'robak z oczami ze źrenicami': snapshotOf(
    { points: segment(500, 330, 500, 900, 25) },
    { points: ellipse(430, 250, 40, 40, 30), role: 'eye' },
    { points: ellipse(570, 250, 40, 40, 30), role: 'eye' },
    { points: [430, 250], lineWidth: 16, role: 'eye' },
    { points: [570, 250], lineWidth: 16, role: 'eye' },
  ),
  'kleks z gotowymi oczami': snapshotOf(...READY_EYES, ...BLOB),
  'kleks bez oczu': snapshotOf(...BLOB),
  'ptak z jednym okiem': snapshotOf(
    { points: segment(180, 520, 760, 500, 25) },
    { points: ellipse(800, 470, 45, 45, 30) },
    { points: [810, 460], role: 'eye' },
    { points: segment(300, 520, 280, 700, 7) },
    { points: segment(600, 510, 620, 700, 7) },
  ),
};

/** Stworek hosta bez sceny: parser, rig, oczy i zachowania jak w creature.js, losowość z ziarna. */
function hostCreature(snapshot, seed) {
  const description = parseDrawing(snapshot);
  const rig = createRig(description);
  rig.setBounds(-400, -400, 1400, 1400);
  const eyes = createEyes(description, rig, CREATURE_CONFIG, { random: seeded(seed), gazeRandom: seeded(seed + 1) });
  const manager = createBehaviorManager({
    rig,
    eyes,
    description,
    behaviors: BEHAVIORS,
    config: CREATURE_CONFIG,
    random: seeded(seed + 2),
  });
  return { description, rig, eyes, manager };
}

/** Poza z bieżącej klatki hosta — tak jak creature.pose() — przepuszczona przez JSON. */
function sendPose(host, time, frame) {
  const pose = capturePose({
    time,
    nodes: host.rig.nodes,
    widths: host.rig.widths,
    open: host.eyes.openness(),
    lookX: host.eyes.gazeX(),
    lookY: host.eyes.gazeY(),
    frame,
  });
  return JSON.parse(JSON.stringify(pose));
}

/** Próbka bufora z pozy wprost (bez opóźnienia) — to, co ciało lustra dostaje w klatce gościa. */
const sampleOf = (pose) => ({ nodes: pose.spine, widths: pose.girth, open: pose.open, lookX: pose.look[0], lookY: pose.look[1] });

test('lustro bez rysunku albo bez kontenera to błąd programisty, a szkielet niespójny z migawką — TypeError', () => {
  const snapshot = DRAWINGS['kleks bez oczu'];
  const skeleton = skeletonOf(parseDrawing(snapshot));
  assert.throws(() => createMirror(undefined, { container: {}, skeleton }), TypeError);
  assert.throws(() => createMirror({ ...snapshot, strokes: [] }, { container: {}, skeleton }), TypeError);
  assert.throws(() => createMirror(snapshotOf(...READY_EYES), { container: {}, skeleton }), /kreską tuszu/, 'same znaki gotowych oczu');
  assert.throws(() => createMirror(snapshot, { skeleton }), TypeError);
  assert.throws(() => createMirror(snapshot, { container: {}, skeleton: { spine: [1, 2], eyes: [] } }), TypeError);
  assert.throws(() => createMirror(snapshot, { container: {}, skeleton: { ...skeleton, eyes: [{ strokeIndex: 7 }] } }), TypeError);
});

test('ciało lustra: te same kreski i oczy co u hosta, w pozie spoczynkowej', () => {
  for (const [name, snapshot] of Object.entries(DRAWINGS)) {
    const host = hostCreature(snapshot, 1);
    host.rig.pose();
    const body = createMirrorBody(snapshot, JSON.parse(JSON.stringify(skeletonOf(host.description))));
    assert.equal(body.count, CREATURE_CONFIG.parser.spinePoints, `${name}: węzły pozy`);
    assert.equal(body.strokes.length, host.rig.strokes.length);
    const identity = ({ strokeIndex, s, d, radius, pupils, travel }) => ({ strokeIndex, s, d, radius, pupils, travel });
    assert.deepEqual(body.eyes.map(identity), host.eyes.eyes.map(identity), `${name}: oczy, źrenice i zasięg spojrzenia`);
    // Przed pierwszą pozą ciało stoi w kształcie rysunku, bez znaków gotowych oczu.
    const ink = snapshot.strokes.filter(isInk);
    body.strokes.forEach((stroke, i) => {
      for (let p = 0; p < stroke.points.length; p += 1) {
        assert.ok(Math.abs(stroke.points[p] - ink[i].points[p]) < 1e-9, `${name}: kreska ${i}`);
      }
    });
  }
});

// Najwięcej, ile lustro może odbiegać od hosta (jednostki rysunku na kartce 1000 × 1000): to tylko
// zaokrąglenie pozy (węzły do 0,1, grubość do 0,0001 — pose.js). Pomiar (E6-06, minuta zachowań):
// tusz 0,16 / 0,78 / 0,25 (kleks: tusz najdalej od osi, więc zaokrąglenie węzłów działa jak dźwignia),
// środki oczu ≤ 0,10, powieki ≤ 0,0005, kierunek powiek ≤ 0,0012, spojrzenie ≤ 0,012. Progi z zapasem
// ok. 2×: błąd w odwzorowaniu pozy dawałby dziesiątki jednostek.
const LIMITS = Object.freeze({ ink: 1.5, eye: 0.25, open: 0.001, lid: 0.003, look: 0.03 });

test('lustro rysuje to samo co host: minuta zachowań i szturchnięć, poza przez JSON co czwartą klatkę', () => {
  const frame = { x: -200, y: -100, width: 1400, height: 1200 };
  for (const [name, snapshot] of Object.entries(DRAWINGS)) {
    const host = hostCreature(snapshot, 7);
    const { rig, eyes, manager } = host;
    const body = createMirrorBody(snapshot, JSON.parse(JSON.stringify(skeletonOf(host.description))));
    const worst = { ink: 0, eye: 0, open: 0, lid: 0, look: 0 };
    let compared = 0;
    let blinks = 0;
    const modes = ['idle', 'explorer', 'follower', 'party'];
    for (let f = 0; f < 60 * 60; f += 1) {
      const second = f / 60;
      // Co 15 s inny tryb; podążanie za punktem krążącym wokół środka sceny.
      if (f % (15 * 60) === 0) manager.select(modes[(f / (15 * 60)) % modes.length]);
      manager.input('point', { x: 500 + 350 * Math.cos(second), y: 500 + 300 * Math.sin(1.3 * second) });
      // Szturchnięcia co 2,5 s na zmianę: sprężyste i przesuwające.
      if (f % 150 === 75) {
        const { positions } = rig.chain;
        rig.poke(positions[6] + 5, positions[7], 40, f % 300 === 75 ? 'spring' : 'push');
      }
      rig.update(FRAME_MS, manager.step);
      rig.pose();
      eyes.update(rig.time());
      if (eyes.openness() < 1) blinks += 1;
      if (f % 4 !== 0) continue;

      const pose = sendPose(host, f * FRAME_MS, frame);
      assert.ok(isPose(pose, body.count), `${name}: poza hosta przechodzi sprawdzenie gościa (klatka ${f})`);
      body.show(sampleOf(pose));
      compared += 1;
      body.strokes.forEach((stroke, i) => {
        const original = rig.strokes[i].points;
        for (let p = 0; p < stroke.points.length; p += 1) {
          worst.ink = Math.max(worst.ink, Math.abs(stroke.points[p] - original[p]));
        }
      });
      body.eyes.forEach((eye, i) => {
        const original = eyes.eyes[i];
        worst.eye = Math.max(worst.eye, Math.abs(eye.x - original.x), Math.abs(eye.y - original.y));
        worst.open = Math.max(worst.open, Math.abs(eye.openness - original.openness));
        worst.lid = Math.max(worst.lid, Math.abs(eye.lidX - original.lidX), Math.abs(eye.lidY - original.lidY));
        worst.look = Math.max(worst.look, Math.abs(eye.lookX - original.lookX), Math.abs(eye.lookY - original.lookY));
      });
    }
    assert.equal(compared, 900);
    assert.ok(blinks > 0, `${name}: w minucie stworek mrugał — powieki też przeszły przez pozę`);
    for (const [what, limit] of Object.entries(LIMITS)) {
      assert.ok(worst[what] <= limit, `${name}: ${what} odbiega o ${worst[what]} (próg ${limit})`);
    }
  }
});

const closeTo = (actual, expected, label, tolerance = 1e-9) =>
  assert.ok(Math.abs(actual - expected) < tolerance, `${label}: ${actual} zamiast ${expected}`);

/**
 * Skrót ruchu stworka hosta: wszystkie kreski i oczy w każdej klatce, zaokrąglone do milionowej części jednostki
 * rysunku — zmiana, której nie widać, też zmienia skrót, a ostatni bit liczb na innym systemie nie. Obok skrótu
 * końce kręgosłupa w ostatniej klatce: po nich widać, czy różnica jest drobna, czy stworek robi co innego.
 */
function motionDigest(snapshot, seconds, { mode = 'idle', pokes = [] } = {}) {
  const host = hostCreature(snapshot, 20);
  host.manager.select(mode);
  const hash = createHash('sha256');
  const frames = Math.round((seconds * 1000) / FRAME_MS);
  for (let frame = 0; frame < frames; frame += 1) {
    for (const { at, node, kind } of pokes) {
      if (at !== frame) continue;
      assert.equal(host.rig.poke(host.rig.nodes[2 * node] + 5, host.rig.nodes[2 * node + 1] - 5, 40, kind), true, 'szturchnięcie trafia');
    }
    host.rig.update(FRAME_MS, host.manager.step);
    host.rig.pose();
    host.eyes.update(host.rig.time());
    const values = host.rig.strokes.flatMap((stroke) => [...stroke.points]);
    for (const eye of host.eyes.eyes) values.push(eye.x, eye.y, eye.openness, eye.lidX, eye.lidY, eye.lookX, eye.lookY);
    hash.update(Float64Array.from(values, (value) => Math.round(value * 1e6) + 0)); // + 0: minus zero to zero
  }
  const { nodes } = host.rig;
  return `${hash.digest('hex').slice(0, 16)} ${[...nodes.slice(0, 2), ...nodes.slice(-2)].map((value) => value.toFixed(2)).join(' ')}`;
}

// Wzorzec ruchu Zabawy (E11-03): Zabawa i Pojedynek mają wspólne ciało, więc zmiana dla jednego trybu mogłaby po cichu
// ruszyć drugi (§3.6, R-13). Skróty zmienia tylko świadoma zmiana ruchu Zabawy — razem z powodem w commicie, nigdy
// „żeby test przeszedł”. Obecne: grawitacja i podłoga w Zabawie (D-32, E12-05); oczy zaznaczane przez gracza (E15-06)
// ich nie zmieniły.
const MOTION = Object.freeze({
  'robak z oczami ze źrenicami': {
    spoczynek: '0b8223c45418920f 498.28 704.54 494.24 1394.00',
    odkrywca: '5bac2f4234d5c5a9 62.14 710.50 60.99 1394.00',
    szturchnięcia: '4522dfada8155792 -29.48 711.58 -32.40 1394.00',
  },
  'kleks z gotowymi oczami': {
    spoczynek: '83da32801e485dcb 499.73 950.03 500.15 1390.00',
    odkrywca: '3282fa7da9b1b3bc 412.71 949.98 420.45 1390.00',
    szturchnięcia: '01e9d0798e6c2632 489.65 953.20 489.79 1390.00',
  },
  'kleks bez oczu': {
    spoczynek: '0529f3de24c57c57 499.73 950.03 500.15 1390.00',
    odkrywca: '8a015860865e0e73 412.71 949.98 420.45 1390.00',
    szturchnięcia: '99573b6f6dfc7460 480.97 953.17 481.10 1390.00',
  },
  'ptak z jednym okiem': {
    spoczynek: 'f8bc0d00c28dbc5d 823.82 1181.55 164.21 1266.30',
    odkrywca: '3178af5126ad7614 927.48 1175.68 279.96 1264.49',
    szturchnięcia: '6d220f5e408fc4aa 986.30 1181.54 326.73 1266.48',
  },
});

test('wzorzec ruchu Zabawy: spoczynek, odkrywca i szturchnięcia dają te same pozy co we wzorcu', () => {
  const pokes = [
    { at: 30, node: 3, kind: 'spring' },
    { at: 120, node: 1, kind: 'push' },
    { at: 180, node: 5, kind: 'push' },
  ];
  const measured = {};
  for (const [name, snapshot] of Object.entries(DRAWINGS)) {
    measured[name] = {
      spoczynek: motionDigest(snapshot, 5),
      odkrywca: motionDigest(snapshot, 10, { mode: 'explorer' }),
      szturchnięcia: motionDigest(snapshot, 5, { pokes }),
    };
  }
  assert.deepEqual(measured, MOTION);
});

test('przeliczenie kadru lustra (E6-07): punkt rysunku tam, gdzie go rysuje renderer, w obie strony bez straty', () => {
  // Kadr wąskiej sceny hosta — szerszy niż kartka i zaczyna się przed nią — w scenie telefonu gościa.
  const frame = { x: -216.7, y: -40, width: 1433.3, height: 1873.3 };
  const size = { width: 360, height: 520 };
  const calls = [];
  const ctx = {};
  for (const name of ['save', 'restore', 'translate', 'scale', 'transform', 'beginPath', 'moveTo', 'lineTo', 'quadraticCurveTo', 'arc', 'ellipse', 'stroke', 'fill']) {
    ctx[name] = (...args) => calls.push([name, ...args]);
  }
  const strokes = [{ points: Float64Array.from([30, 40]), lineWidth: 10 }];
  createCreatureRenderer({ width: 1000, height: 1833.3, strokes, style: { color: '#000000' }, frame }).draw(ctx, size);
  const [, [, tx, ty], [, sx, sy], [, fx, fy]] = calls;
  for (const [x, y] of [[30, 40], [-216.7, -40], [1216.6, 1833.3], [500, 916.65], [-300, 2000]]) {
    const onScene = frameToScene(frame, size, x, y);
    closeTo(onScene.x, tx + sx * (x + fx), `x sceny dla ${x}, ${y}`);
    closeTo(onScene.y, ty + sy * (y + fy), `y sceny dla ${x}, ${y}`);
    const back = sceneToFrame(frame, size, onScene.x, onScene.y);
    closeTo(back.x, x, `x z powrotem dla ${x}, ${y}`);
    closeTo(back.y, y, `y z powrotem dla ${x}, ${y}`);
  }
  const empty = sceneToFrame(frame, { width: 0, height: 0 }, 10, 10);
  assert.ok(!Number.isFinite(empty.x) || !Number.isFinite(empty.y), 'scena bez rozmiaru — sprawdza wołający');
});

test('lustro pokazuje pole hosta w jednej skali: stuknięcie u gościa to ten sam punkt rysunku, co kliknięcie u hosta', () => {
  const sheet = { width: 1000, height: 1833.3 };
  for (const [host, guest] of [
    [{ width: 900, height: 640 }, { width: 360, height: 520 }], // szerokie pole hosta, telefon w pionie
    [{ width: 390, height: 700 }, { width: 640, height: 300 }], // host na telefonie, gość w poziomie
  ]) {
    // Kadr jak w creature.js (updateBounds): widoczna scena hosta w jednostkach rysunku.
    const topLeft = sceneToSheet(sheet, host, 0, 0);
    const bottomRight = sceneToSheet(sheet, host, host.width, host.height);
    const frame = { x: topLeft.x, y: topLeft.y, width: bottomRight.x - topLeft.x, height: bottomRight.y - topLeft.y };
    // Pole hosta wpisane w scenę gościa: wspólna skala i środek (jak mirrorMatch w sandbox.json).
    const k = Math.min(guest.width / host.width, guest.height / host.height);
    const offsetX = (guest.width - host.width * k) / 2;
    const offsetY = (guest.height - host.height * k) / 2;
    for (const [hx, hy] of [[0, 0], [host.width, host.height], [123.4, 567.8], [host.width / 2, 10]]) {
      const label = `host ${host.width}×${host.height}, punkt ${hx}, ${hy}`;
      const drawing = sceneToSheet(sheet, host, hx, hy);
      const onGuest = frameToScene(frame, guest, drawing.x, drawing.y);
      closeTo(onGuest.x, offsetX + hx * k, `${label}: x u gościa`, 1e-6);
      closeTo(onGuest.y, offsetY + hy * k, `${label}: y u gościa`, 1e-6);
      const tapped = sceneToFrame(frame, guest, onGuest.x, onGuest.y);
      closeTo(tapped.x, drawing.x, `${label}: x rysunku ze stuknięcia`, 1e-6);
      closeTo(tapped.y, drawing.y, `${label}: y rysunku ze stuknięcia`, 1e-6);
    }
  }
});
