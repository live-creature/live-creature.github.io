// Testy głowy stworka na scenie (E20-09, K-3 wersja 15): czubek głowy to tusz nad oczami, a nie uniesiona ręka czy ogon,
// położenie zgadza się z obrazem, a host i lustro gościa mają tę samą głowę.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseDrawing, skeletonOf } from '../../src/creature/creature-parser.js';
import { createHeadFollow, headSpot } from '../../src/creature/head.js';
import { createMirrorBody, frameToScene } from '../../src/creature/mirror.js';
import { capturePose } from '../../src/creature/pose.js';
import { createRig } from '../../src/creature/rig.js';

const FRAME = { x: 0, y: 0, width: 1000, height: 1000 };
const SIZE = { width: 480, height: 320 };

const line = (...points) => {
  const out = [];
  for (let i = 0; i + 3 < points.length; i += 2) {
    for (let f = 0; f < 1; f += 0.1) out.push(points[i] + (points[i + 2] - points[i]) * f, points[i + 1] + (points[i + 3] - points[i + 1]) * f);
  }
  return [...out, ...points.slice(-2)];
};
const ring = (cx, cy, radius) =>
  Array.from({ length: 41 }, (_, i) => (i * Math.PI) / 20).flatMap((a) => [cx + radius * Math.cos(a), cy + radius * Math.sin(a)]);
const snapshotOf = (...strokes) => ({
  version: 1,
  width: 1000,
  height: 1000,
  strokes: strokes.map((stroke, i) => ({ id: i + 1, lineWidth: 12, ...stroke })),
});
const eye = (x, y) => ({ points: [x, y, x + 8, y], role: 'eye-spot' });

// Ludzik z ręką uniesioną ponad głowę; kucyk na głowie; leżący z głową po lewej i ogonem wyżej niż głowa.
const BODY = [{ points: ring(500, 300, 80) }, { points: line(500, 380, 500, 700) }, { points: line(500, 700, 440, 900) }, { points: line(500, 700, 560, 900) }];
const EYES = [eye(470, 290), eye(530, 290)];
const FIGURES = {
  zReka: snapshotOf(...EYES, ...BODY, { points: line(500, 450, 700, 120) }),
  zKucykiem: snapshotOf(...EYES, ...BODY, { points: line(500, 220, 520, 130) }),
  lezacy: snapshotOf(eye(190, 480), { points: ring(200, 500, 70) }, { points: line(270, 520, 800, 520) }, { points: line(800, 520, 900, 250) }, { points: line(350, 520, 350, 800) }, { points: line(720, 520, 720, 800) }),
  bezOczu: snapshotOf({ points: line(500, 200, 500, 800) }, { points: line(500, 600, 800, 450) }),
};

/** Głowa ze sceny o rozmiarze SIZE, bez przeglądarki: opis z parsera hosta i ciało lustra w pozie spoczynkowej. */
function follow(snapshot, { frame = FRAME, size = SIZE } = {}) {
  const description = parseDrawing(snapshot);
  const body = createMirrorBody(snapshot, skeletonOf(description));
  const head = createHeadFollow({ description: body.description, strokes: body.strokes, locate: body.locate, frame });
  const seen = [];
  const stop = head.follow((view) => seen.push({ ...view }));
  head.show(size);
  return { head, seen, stop, body };
}

test('czubek głowy to najwyższy tusz nad oczami: włosy tak, uniesiona ręka i ogon nie', () => {
  const at = (x, y) => frameToScene(FRAME, SIZE, x, y);
  const near = (view, x, y, what) => {
    const target = at(x, y);
    assert.ok(Math.hypot(view.x - target.x, view.y - target.y) < 8, `${what}: (${view.x}, ${view.y}), a powinno być ok. (${target.x}, ${target.y})`);
  };
  near(follow(FIGURES.zReka).seen[0], 500, 214, 'ludzik z ręką w górze');
  near(follow(FIGURES.zKucykiem).seen[0], 520, 124, 'kucyk');
  near(follow(FIGURES.lezacy).seen[0], 200, 424, 'leżący');
  near(follow(FIGURES.bezOczu).seen[0], 500, 194, 'bez oczu: początek ciała, a nie ręka');
});

test('twarz to środek oczu, a bez oczu początek ciała', () => {
  const { seen: [withEyes] } = follow(FIGURES.zReka);
  const eyes = frameToScene(FRAME, SIZE, 504, 290);
  assert.ok(Math.hypot(withEyes.faceX - eyes.x, withEyes.faceY - eyes.y) < 1);
  const { seen: [blind] } = follow(FIGURES.bezOczu);
  assert.ok(blind.faceY > blind.y && blind.faceY < SIZE.height / 2);
});

test('kropka i kreska bez głowy też mają czubek: liczy się cały tusz', () => {
  const description = parseDrawing(snapshotOf({ points: [500, 500], lineWidth: 40 }));
  const { top } = headSpot(description);
  assert.ok([top.s, top.d, top.rise].every(Number.isFinite));
  const { seen: [dot] } = follow(snapshotOf({ points: [500, 500], lineWidth: 40 }));
  assert.ok(Math.abs(dot.y - frameToScene(FRAME, SIZE, 500, 480).y) < 1);
});

test('położenie jest w pikselach sceny także przy kadrze hosta: tam, gdzie głowę rysuje renderer', () => {
  const frame = { x: -300, y: -100, width: 1600, height: 1100 };
  const { seen: [view] } = follow(FIGURES.zReka, { frame });
  const target = frameToScene(frame, SIZE, 500, 214);
  assert.ok(Math.hypot(view.x - target.x, view.y - target.y) < 3);
  assert.deepEqual([view.width, view.height], [SIZE.width, SIZE.height]);
});

test('gdzie jest tusz: najwyższy w pasie szerokości i najdalszy w bok w pasie wysokości; poza rysunkiem — NaN', () => {
  const { head } = follow(FIGURES.zReka);
  let view;
  head.follow((next) => {
    view = next;
  });
  const at = (x, y) => frameToScene(FRAME, SIZE, x, y);
  assert.ok(Math.abs(view.inkTop(at(680, 0).x, at(720, 0).x) - at(0, 114).y) < 4, 'dłoń nad głową');
  assert.ok(view.inkTop(at(480, 0).x, at(520, 0).x) > at(0, 200).y, 'nad samą głową ręki nie ma');
  assert.ok(Math.abs(view.inkSide(at(0, 280).y, at(0, 320).y, -1) - at(414, 0).x) < 3, 'lewy brzeg głowy');
  assert.ok(view.inkSide(at(0, 100).y, at(0, 320).y, 1) > at(690, 0).x, 'z prawej sięga ręka');
  assert.ok(Number.isNaN(view.inkTop(at(950, 0).x, at(990, 0).x)));
  assert.ok(Number.isNaN(view.inkSide(at(0, 10).y, at(0, 50).y, 1)));
});

test('słuchacz dostaje głowę od razu, gdy scena jest już narysowana, i w każdej klatce do wypisania się; bez słuchaczy nic się nie liczy', () => {
  const { head, seen, stop, body } = follow(FIGURES.zReka);
  assert.equal(seen.length, 1);
  const views = [];
  const stopSecond = head.follow((view) => views.push(view));
  assert.equal(views.length, 1, 'od razu, bez czekania na klatkę');
  head.show(SIZE);
  assert.equal(seen.length, 2);
  assert.equal(views[0], views[1], 'ten sam obiekt: klatka niczego nie tworzy');
  stop();
  stopSecond();
  let reads = 0;
  const idle = createHeadFollow({
    description: body.description,
    strokes: body.strokes,
    locate: (...args) => {
      reads += 1;
      body.locate(...args);
    },
    frame: FRAME,
  });
  idle.show(SIZE);
  assert.equal(reads, 0);
  head.show(SIZE);
  assert.equal(seen.length, 2);
  head.clear();
  head.follow(() => assert.fail('po clear nie ma narysowanej sceny'));
});

test('błąd słuchacza trafia do dziennika, a pozostali dalej dostają głowę', (t) => {
  const errors = t.mock.method(console, 'error', () => {});
  const { head } = follow(FIGURES.zReka);
  head.follow(() => {
    throw new Error('dymek');
  });
  let calls = 0;
  head.follow(() => {
    calls += 1;
  });
  head.show(SIZE);
  assert.equal(calls, 2);
  assert.ok(errors.mock.callCount() >= 1);
});

test('host i lustro mają tę samą głowę: poza przez JSON, dokładność poniżej pół piksela', () => {
  const snapshot = FIGURES.zKucykiem;
  const description = parseDrawing(snapshot);
  const rig = createRig(description);
  const host = createHeadFollow({ description, strokes: rig.strokes, locate: rig.locate, frame: FRAME });
  const body = createMirrorBody(snapshot, JSON.parse(JSON.stringify(skeletonOf(description))));
  const mirror = createHeadFollow({ description: body.description, strokes: body.strokes, locate: body.locate, frame: FRAME });
  const seen = { host: null, mirror: null };
  host.follow((view) => (seen.host = view));
  mirror.follow((view) => (seen.mirror = view));
  for (let i = 0; i < 40; i += 1) {
    rig.update(1000 / 60);
    rig.pose();
    const pose = JSON.parse(JSON.stringify(capturePose({ time: i, nodes: rig.nodes, widths: rig.widths, open: 1, lookX: 0, lookY: 0, frame: FRAME })));
    body.show({ nodes: pose.spine, widths: pose.girth, open: pose.open, lookX: 0, lookY: 0 });
    host.show(SIZE);
    mirror.show(SIZE);
    for (const key of ['x', 'y', 'faceX', 'faceY']) {
      assert.ok(Math.abs(seen.host[key] - seen.mirror[key]) < 0.5, `${key}: ${seen.host[key]} i ${seen.mirror[key]}`);
    }
  }
});
