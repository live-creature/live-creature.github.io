import { test } from 'node:test';
import assert from 'node:assert/strict';
import { APP_CONFIG } from '../../src/config/app-config.js';
import { FIGHT_CONFIG } from '../../src/fight/fight-config.js';
import { parseFighter } from '../../src/fight/fighter-parser.js';
import { previewFighter } from '../../src/fight/fighter-preview.js';
import { drawingOf, FIGHTER_DRAWINGS, line, oval } from '../../src/fight/fighter-drawings.js';

const HEAD = ['head', oval(500, 260, 85)];
const SPINE = ['spine', line(500, 345, 500, 760)];
const LEG = ['leg', line(500, 760, 400, 1120)];
const LOOSE_ARMS = [['arm', line(760, 430, 900, 600)], ['arm', line(240, 430, 100, 600)]];
const PAPER = '#f4efe6';
const adviceOf = (...strokes) => {
  const { advice, strokes: marked } = previewFighter(drawingOf(...strokes));
  return [advice && [advice.type, advice.part].filter(Boolean).join(' '), marked];
};

test('jedna wskazówka naraz, w kolejności rysowania: kręgosłup, poprawki, głowa, ręka albo noga — a komplet jej nie ma', () => {
  assert.deepEqual(adviceOf(HEAD), ['missing spine', []]);
  assert.deepEqual(adviceOf(HEAD, LEG, ...LOOSE_ARMS), ['missing spine', []], 'bez kręgosłupa nie ma do czego łączyć');
  assert.deepEqual(adviceOf(SPINE), ['missing head', []]);
  assert.deepEqual(adviceOf(SPINE, HEAD), ['missing limb', []]);
  assert.deepEqual(adviceOf(SPINE, HEAD, LEG), [null, []]);
  // Luźne kreski przed brakami: gracz właśnie je narysował.
  assert.deepEqual(adviceOf(SPINE, LOOSE_ARMS[0]), ['detached arm', [1]]);
  assert.deepEqual(adviceOf(SPINE, [undefined, line(100, 100, 200, 100)]), ['no-role', [1]]);
});

test('kreski do pokazania: obie luźne ręce przy jednym zdaniu, ale nie kreski z następnej wskazówki', () => {
  const eye = ['eye', [150, 200]];
  assert.deepEqual(adviceOf(SPINE, HEAD, LEG, ...LOOSE_ARMS, eye), ['detached arm', [3, 4]]);
  assert.deepEqual(adviceOf(SPINE, HEAD, LEG, eye), ['detached eye', [3]]);
});

test('cechy (E18-01): od kręgosłupa, z tego, co już jest narysowane; całej postaci — te same, z którymi walczy', () => {
  const traitsOf = (drawing) => previewFighter(drawing).traits;
  assert.equal(traitsOf(drawingOf(HEAD)), null, 'bez kręgosłupa nie ma z czego');
  assert.deepEqual({ ...traitsOf(drawingOf(SPINE)) }, { reach: 0, power: 0, weight: 1, jump: 0, sight: 0 });
  assert.ok(traitsOf(drawingOf(SPINE, HEAD)).sight > 0);
  assert.deepEqual(traitsOf(FIGHTER_DRAWINGS.squat), parseFighter(FIGHTER_DRAWINGS.squat).fighter.traits);
});

/** Atrapa kontekstu: koła i łamane we współrzędnych obszaru, po przesunięciach i skalach. */
function recordingContext() {
  let state = { x: 0, y: 0, k: 1, alpha: 1 };
  const saved = [];
  const drawn = [];
  let path = [];
  const place = (x, y) => [state.x + x * state.k, state.y + y * state.k];
  const record = (kind, color) => drawn.push({ kind, color, alpha: state.alpha, width: ctx.lineWidth * state.k, path });
  const ctx = {
    lineWidth: 1,
    drawn,
    depth: () => saved.length,
    save: () => saved.push({ ...state }),
    restore: () => (state = saved.pop()),
    translate: (x, y) => ([state.x, state.y] = place(x, y)),
    scale: (k) => (state.k *= k),
    beginPath: () => (path = []),
    moveTo: (x, y) => path.push(place(x, y)),
    lineTo: (x, y) => path.push(place(x, y)),
    arc: (x, y, radius) => path.push([...place(x, y), radius * state.k]),
    fill: () => record('fill', ctx.fillStyle),
    stroke: () => record('stroke', ctx.strokeStyle),
  };
  Object.defineProperty(ctx, 'globalAlpha', { get: () => state.alpha, set: (value) => (state.alpha = value) });
  return ctx;
}
/** Szkielet narysowany na kartce w skali 1:2: kości i stawy w pikselach obszaru. */
function skeletonOf(drawing) {
  const ctx = recordingContext();
  previewFighter(drawing).draw(ctx, { width: drawing.width / 2, height: drawing.height / 2 }, { paper: PAPER });
  assert.equal(ctx.depth(), 0, 'kontekst wraca do stanu sprzed rysowania');
  return {
    bones: ctx.drawn.filter(({ kind, path }) => kind === 'stroke' && path[0].length === 2),
    joints: ctx.drawn.filter(({ kind }) => kind === 'fill'),
  };
}

test('szkielet rośnie razem z rysunkiem i leży na kreskach: od samego kręgosłupa, bez części luźnych', () => {
  const colors = APP_CONFIG.fighterPartColors;
  const spine = skeletonOf(drawingOf(SPINE));
  assert.deepEqual(spine.bones.map(({ color }) => color), [colors.spine]);
  const [from, to] = [spine.bones[0].path[0], spine.bones[0].path.at(-1)];
  for (const [[x, y], wanted] of [[from, [250, 380]], [to, [250, 172.5]]]) {
    assert.ok(Math.hypot(x - wanted[0], y - wanted[1]) < 4, `koniec kręgosłupa ${x.toFixed(1)}, ${y.toFixed(1)}`);
  }

  const more = skeletonOf(drawingOf(SPINE, HEAD, LEG, ...LOOSE_ARMS));
  assert.deepEqual(more.bones.map(({ color }) => color), [colors.spine, colors.head, colors.leg], 'luźne ręce nie mają kości');
  assert.deepEqual(skeletonOf(drawingOf(HEAD, LEG)).bones, [], 'bez kręgosłupa nie ma szkieletu');
  assert.equal(skeletonOf(FIGHTER_DRAWINGS.dragon).bones.length, 8);
});

test('stawy w kolorze kartki mają jeden rozmiar przy pierwszej kresce i przy całej postaci, a koła zderzeń nie ma', () => {
  const { bone, joint, root } = FIGHT_CONFIG.preview;
  for (const drawing of [drawingOf(SPINE), FIGHTER_DRAWINGS.stickman, FIGHTER_DRAWINGS.roundBody]) {
    const { bones, joints } = skeletonOf(drawing);
    assert.ok(joints.every(({ color, alpha }) => color === PAPER && alpha === 1));
    const radii = new Set(joints.map(({ path }) => path[0][2].toFixed(3)));
    assert.deepEqual([...radii].sort(), [(joint / 2).toFixed(3), (root / 2).toFixed(3)].sort());
    for (const { width } of bones) assert.ok(Math.abs(width - bone / 2) < 1e-9);
  }
});
