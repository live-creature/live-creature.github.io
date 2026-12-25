import { test } from 'node:test';
import assert from 'node:assert/strict';
import { APP_CONFIG } from '../../src/config/app-config.js';
import { validateSnapshot } from '../../src/drawing/strokes.js';
import { FIGHT_CONFIG } from '../../src/fight/fight-config.js';
import { parseFighter } from '../../src/fight/fighter-parser.js';
import { drawFighterGuide, FIGHTER_GUIDE } from '../../src/ui/fighter-guide.js';

const COLORS = APP_CONFIG.fighterPartColors;
const { width, height } = FIGHTER_GUIDE;
const snapshot = {
  version: 1,
  width,
  height,
  strokes: FIGHTER_GUIDE.strokes.map(({ role, lineWidth, points }, i) => ({ id: i + 1, role, lineWidth, points: [...points] })),
};

test('obrysowany manekin to poprawny rysunek i zawodnik bez braków: głowa, dwie ręce, dwie nogi i oczy', () => {
  assert.equal(validateSnapshot(snapshot), null);
  const { fighter, problems } = parseFighter(snapshot, FIGHT_CONFIG);
  assert.deepEqual(problems, []);
  assert.deepEqual(fighter.chains.map(({ role }) => role).sort(), ['arm', 'arm', 'head', 'leg', 'leg', 'spine']);
  assert.equal(fighter.chains.find(({ role }) => role === 'head').eyes.length, 2);
});

test('manekin obrysowany bez tułowia też jest zawodnikiem: tułów jest nieobowiązkowy (D-24)', () => {
  const { problems } = parseFighter({ ...snapshot, strokes: snapshot.strokes.filter(({ role }) => role !== 'body') }, FIGHT_CONFIG);
  assert.deepEqual(problems, []);
});

test('manekin pokazuje każdą część z palety i zostawia miejsce na podpowiedź u dołu i zdanie u góry', () => {
  assert.deepEqual(new Set(FIGHTER_GUIDE.strokes.map(({ role }) => role)), new Set(Object.keys(COLORS)));
  const ys = FIGHTER_GUIDE.strokes.flatMap(({ points }) => points.filter((_, i) => i % 2 === 1));
  assert.ok(Math.min(...ys) >= 0.15 * height && Math.max(...ys) <= 0.85 * height, `od ${Math.min(...ys)} do ${Math.max(...ys)}`);
});

// Atrapa kontekstu: przy każdej kresce zapisuje jej kolor, krycie i przerywanie; save i restore jak na płótnie.
function fakeContext() {
  const drawn = [];
  const saved = [];
  let state = { globalAlpha: 1, strokeStyle: '#000000', dash: [] };
  const ctx = {
    drawn,
    save: () => saved.push({ ...state }),
    restore: () => (state = saved.pop()),
    setLineDash: (dash) => (state.dash = [...dash]),
    stroke: () => drawn.push({ color: state.strokeStyle, alpha: state.globalAlpha, dashed: state.dash.length > 0 }),
    state: () => state,
  };
  for (const name of ['beginPath', 'moveTo', 'lineTo', 'quadraticCurveTo', 'bezierCurveTo', 'translate', 'scale', 'transform', 'arc', 'fill']) ctx[name] = () => {};
  for (const name of ['globalAlpha', 'strokeStyle', 'fillStyle', 'lineWidth', 'lineCap', 'lineJoin']) {
    Object.defineProperty(ctx, name, { get: () => state[name], set: (value) => (state[name] = value) });
  }
  return ctx;
}

test('rysowanie: kolory części, blado i linią przerywaną (oczy i włosy ciągłą), wybrana część wyraźniej, a kontekst wraca do stanu sprzed', () => {
  const alphas = (chosen) => {
    const ctx = fakeContext();
    drawFighterGuide(ctx, { width: 300, height: 500 }, { colors: COLORS, chosen });
    assert.deepEqual(ctx.drawn.map(({ color }) => color), FIGHTER_GUIDE.strokes.map(({ role }) => COLORS[role]));
    assert.ok(ctx.drawn.every(({ alpha }) => alpha > 0 && alpha < 1), 'pełne krycie ma tylko kreska gracza');
    assert.deepEqual(ctx.drawn.map(({ dashed }) => dashed), FIGHTER_GUIDE.strokes.map(({ role }) => role !== 'eye' && role !== 'detail'));
    assert.equal(ctx.state().globalAlpha, 1);
    assert.deepEqual(ctx.state().dash, []);
    return ctx.drawn.map(({ alpha }) => alpha);
  };
  const faint = alphas(null);
  assert.equal(new Set(faint).size, 1, 'bez wyboru wszystkie części są jednakowo blade');
  alphas('arm').forEach((alpha, i) => {
    if (FIGHTER_GUIDE.strokes[i].role === 'arm') assert.ok(alpha > 2 * faint[i]);
    else assert.equal(alpha, faint[i]);
  });
});
