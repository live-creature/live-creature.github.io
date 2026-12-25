import { test } from 'node:test';
import assert from 'node:assert/strict';
import { APP_CONFIG } from '../../src/config/app-config.js';
import { strokeInk } from '../../src/drawing/ink.js';
import { canEnter, canFight } from '../../src/fight/fighter-entry.js';
import { drawingOf, FIGHTER_DRAWINGS, line, oval } from '../../src/fight/fighter-drawings.js';

const { fighterInkLimit } = APP_CONFIG;
const HEAD = ['head', oval(500, 260, 85)];
const SPINE = ['spine', line(500, 345, 500, 760)];
const LEG = ['leg', line(500, 760, 400, 1120)];
const inkOf = (snapshot) => snapshot.strokes.reduce((sum, stroke) => sum + strokeInk(stroke), 0);

test('walczyć można kompletnym zawodnikiem: bez części, z luźną ręką i z pustą kartką nie', () => {
  assert.equal(canFight(drawingOf(HEAD, SPINE, LEG)), true);
  assert.equal(canFight(drawingOf(SPINE, LEG)), false);
  assert.equal(canFight(drawingOf(HEAD, SPINE)), false);
  assert.equal(canFight(drawingOf(HEAD, SPINE, LEG, ['arm', line(760, 430, 900, 600)])), false);
  assert.equal(canFight(drawingOf()), false);
  assert.equal(canFight(FIGHTER_DRAWINGS.stickman), true);
});

test('kropki zapisane jako kreski bez długości też zużywają tusz: silnik daje im masę', () => {
  const dots = (count) => Array.from({ length: count }, () => ['leg', [500, 760, 500, 760]]);
  assert.equal(canFight(drawingOf(HEAD, SPINE, LEG, ...dots(3))), true);
  assert.equal(canFight(drawingOf(HEAD, SPINE, LEG, ...dots(900))), false);
});

test('limit tuszu: rysunek na granicy przechodzi, a ponad nią nie — choć jest kompletnym zawodnikiem', () => {
  const complete = drawingOf(HEAD, SPINE, LEG);
  // Druga noga jeździ tam i z powrotem od biodra, aż rysunek zużyje dokładnie `ink`.
  const spending = (ink) => {
    let rest = ink - inkOf(complete);
    const points = [500, 760];
    for (let down = true; rest > 0; down = !down) {
      const step = Math.min(rest, 300);
      points.push(500, points.at(-1) + (down ? step : -step));
      rest -= step;
    }
    const drawing = drawingOf(HEAD, SPINE, LEG, ['leg', points]);
    assert.ok(Math.abs(inkOf(drawing) - ink) < 0.01, `${inkOf(drawing)} zamiast ${ink}`);
    return drawing;
  };
  assert.equal(canFight(spending(fighterInkLimit)), true);
  assert.equal(canFight(spending(fighterInkLimit + 0.5)), true, 'ułamek z zaokrągleń po gumce');
  assert.equal(canFight(spending(fighterInkLimit + 5)), false);
});

test('wybór do walki (E17-05): rysunek jak wyżej, a gotowy zawodnik — tylko z listy', () => {
  assert.equal(canEnter({ drawing: FIGHTER_DRAWINGS.stickman }), true);
  assert.equal(canEnter({ drawing: drawingOf(HEAD) }), false);
  assert.equal(canEnter({ name: 'panda' }), true);
  for (const name of ['unicorn', 'toString', '']) assert.equal(canEnter({ name }), false, name);
});

test('ozdoby (E20-06): luźna nie przeszkadza w walce, ale tusz zużywa jak każda kreska', () => {
  assert.equal(canFight(drawingOf(HEAD, SPINE, LEG, ['detail', line(850, 200, 900, 300)])), true);
  assert.equal(canFight(drawingOf(HEAD, SPINE, LEG, ['body', line(500, 178, 500, 90)])), true, 'włosy z „Body”');
  const scribble = line(...Array.from({ length: 14 }, (_, i) => [i % 2 === 0 ? 100 : 900, 100 + i * 10]).flat());
  assert.equal(canFight(drawingOf(HEAD, SPINE, LEG, ['detail', scribble])), false);
});
