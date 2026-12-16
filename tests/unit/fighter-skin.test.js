import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createCreatureRenderer } from '../../src/creature/render/creature-renderer.js';
import { parseFighter } from '../../src/fight/fighter-parser.js';
import { createFighterSkin } from '../../src/fight/fighter-skin.js';
import { drawingOf, FIGHTER_DRAWINGS, line, oval } from './fighter-drawings.js';

const { detachedArm, ...COMPLETE } = FIGHTER_DRAWINGS;
const fighterOf = (drawing) => {
  const { fighter, problems } = parseFighter(drawing);
  assert.deepEqual(problems, []);
  return fighter;
};
const copyOf = (skin) => skin.strokes.map((stroke) => [...stroke.points]);
const farthest = (points, others) => points.reduce((most, value, i) => Math.max(most, Math.abs(value - others[i])), 0);

/** Numery kresek skóry należących do łańcucha. */
function strokesOfChain(fighter, index) {
  const from = fighter.chains.slice(0, index).reduce((sum, chain) => sum + chain.strokes.length, 0);
  return fighter.chains[index].strokes.map((_, i) => from + i);
}

test('poza z rysunku: kreski całej postaci w jednej liście, każda na swoim miejscu, a oczy tam, gdzie je zaznaczono', () => {
  for (const [name, drawing] of Object.entries(COMPLETE)) {
    const fighter = fighterOf(drawing);
    const skin = createFighterSkin(fighter);
    const source = fighter.chains.flatMap((chain) => chain.strokes);
    assert.deepEqual(skin.strokes.map(({ id, lineWidth }) => [id, lineWidth]), source.map(({ id, lineWidth }) => [id, lineWidth]), name);
    skin.strokes.forEach((stroke, i) => assert.ok(farthest(stroke.points, source[i].points) < 0.02, `${name}: kreska ${stroke.id}`));
    const eyes = fighter.chains.flatMap((chain) => chain.eyes);
    assert.equal(skin.eyes.length, eyes.length, name);
    skin.eyes.forEach((eye, i) => assert.ok(Math.hypot(eye.x - eyes[i].x, eye.y - eyes[i].y) < 0.02, `${name}: oko ${i}`));
  }
});

test('numery oczu wskazują kreski całej postaci: obrys i źrenica, a gotowe oko nie wskazuje żadnej', () => {
  const squat = createFighterSkin(fighterOf(FIGHTER_DRAWINGS.squat));
  const idOf = (index) => squat.strokes[index].id;
  assert.deepEqual(squat.eyes.map((eye) => [idOf(eye.strokeIndex), eye.pupils.map(idOf)]), [[7, [8]], [9, [10]]]);
  // Smok: trzy głowy po kręgosłupie — numery każdej następnej przesunięte o kreski poprzednich.
  const dragon = createFighterSkin(fighterOf(FIGHTER_DRAWINGS.dragon));
  const eyeIds = FIGHTER_DRAWINGS.dragon.strokes.filter((stroke) => stroke.role === 'eye').map((stroke) => stroke.id);
  assert.deepEqual(dragon.eyes.map((eye) => dragon.strokes[eye.strokeIndex].id).sort((a, b) => a - b), eyeIds);

  const ready = drawingOf(['spine', line(500, 345, 500, 760)], ['head', oval(500, 260, 85)], ['leg', line(500, 760, 400, 1120)], ['eye-spot', [500, 250]]);
  assert.deepEqual(createFighterSkin(fighterOf(ready)).eyes.map((eye) => eye.strokeIndex), [-1]);
  assert.deepEqual(createFighterSkin(fighterOf(FIGHTER_DRAWINGS.noArms)).eyes, [], 'bez zaznaczenia silnik nie dorysowuje oczu (D-34)');
});

test('ruch jednego łańcucha porusza tylko jego tusz', () => {
  const fighter = fighterOf(FIGHTER_DRAWINGS.fourArmsFourLegs);
  fighter.chains.forEach(({ role }, index) => {
    const skin = createFighterSkin(fighter);
    const before = copyOf(skin);
    const { nodes } = skin.chains[index];
    for (let i = 0; i < nodes.length; i += 2) nodes[i] += 25;
    skin.pose();
    const own = new Set(strokesOfChain(fighter, index));
    copyOf(skin).forEach((points, i) => {
      const moved = farthest(points, before[i]);
      if (own.has(i)) assert.ok(Math.abs(moved - 25) < 1e-6, `${role}: własna kreska ${i}`);
      else assert.equal(moved, 0, `${role}: cudza kreska ${i}`);
    });
  });
});

test('obrót całej postaci obraca cały tusz, oczy i kierunek powiek — bez rozrywania na stawach', () => {
  const angle = 0.7;
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
  const turn = (x, y) => [x * cos - y * sin, x * sin + y * cos];
  for (const name of ['squat', 'dragon']) {
    const skin = createFighterSkin(fighterOf(FIGHTER_DRAWINGS[name]));
    const before = copyOf(skin);
    const eyes = skin.eyes.map(({ x, y, lidX, lidY }) => ({ at: turn(x, y), lid: turn(lidX, lidY) }));
    for (const { nodes } of skin.chains) {
      for (let i = 0; i < nodes.length; i += 2) [nodes[i], nodes[i + 1]] = turn(nodes[i], nodes[i + 1]);
    }
    skin.pose();
    copyOf(skin).forEach((points, s) => {
      for (let i = 0; i < points.length; i += 2) {
        const [x, y] = turn(before[s][i], before[s][i + 1]);
        assert.ok(Math.hypot(points[i] - x, points[i + 1] - y) < 1e-6, `${name}: kreska ${s}`);
      }
    });
    skin.eyes.forEach((eye, i) => {
      assert.ok(Math.hypot(eye.x - eyes[i].at[0], eye.y - eyes[i].at[1]) < 1e-6, `${name}: oko ${i}`);
      assert.ok(Math.hypot(eye.lidX - eyes[i].lid[0], eye.lidY - eyes[i].lid[1]) < 1e-6, `${name}: powieki ${i}`);
    });
  }
});

test('powieki w pozie z rysunku zamykają się w poprzek linii oczu, także na zgiętej szyi smoka', () => {
  const skin = createFighterSkin(fighterOf(FIGHTER_DRAWINGS.dragon));
  // Każda głowa smoka ma parę oczu obok siebie w poziomie, więc powieki zamykają się w pionie.
  for (const eye of skin.eyes) assert.ok(Math.abs(eye.lidY) > 0.97, `kierunek powiek ${eye.lidX.toFixed(2)}, ${eye.lidY.toFixed(2)}`);
});

test('grubość łańcucha poszerza tylko jego tusz w poprzek osi', () => {
  const fighter = fighterOf(FIGHTER_DRAWINGS.stickman);
  const skin = createFighterSkin(fighter);
  const before = copyOf(skin);
  const widthOf = (points) => Math.max(...points.filter((_, i) => i % 2 === 0)) - Math.min(...points.filter((_, i) => i % 2 === 0));
  skin.chains[1].widths.fill(1.4);
  skin.pose();
  const [headStroke] = strokesOfChain(fighter, 1);
  assert.ok(Math.abs(widthOf([...skin.strokes[headStroke].points]) / widthOf(before[headStroke]) - 1.4) < 0.02);
  assert.equal(farthest(skin.strokes[0].points, before[0]), 0, 'kręgosłup bez zmian');
});

test('renderer stworka rysuje zawodnika: mrugnięcie ściska tylko kreski oczu, a patrzą źrenice', () => {
  const skin = createFighterSkin(fighterOf(FIGHTER_DRAWINGS.squat));
  const calls = [];
  const ctx = {};
  for (const name of ['save', 'restore', 'translate', 'scale', 'transform', 'beginPath', 'moveTo', 'lineTo', 'quadraticCurveTo', 'arc', 'stroke', 'fill']) {
    ctx[name] = (...args) => calls.push([name, ...args]);
  }
  const frame = { x: -300, y: -450, width: 600, height: 500 };
  const renderer = createCreatureRenderer({ width: 600, height: 500, strokes: skin.strokes, style: { color: '#000' }, eyes: skin.eyes, frame });
  const count = (name) => calls.filter(([called]) => called === name).length;
  renderer.draw(ctx, { width: 600, height: 500 });
  assert.equal(count('stroke') + count('fill'), skin.strokes.length, 'każda kreska raz, bez dorysowanych oczu');
  assert.equal(count('transform'), 0);

  calls.length = 0;
  skin.look(1, 0);
  skin.pose(0.3);
  renderer.draw(ctx, { width: 600, height: 500 });
  assert.equal(count('transform'), 4, 'dwa obrysy oczu i dwie źrenice');
  assert.ok(skin.eyes.every((eye) => eye.lookX > 0 && eye.lookY === 0));
});

test('staw z miejsca na łańcuchu: po zgięciu ciała nasada ręki znajduje się na ciele, a nie w powietrzu', () => {
  const fighter = fighterOf(FIGHTER_DRAWINGS.squat);
  const skin = createFighterSkin(fighter);
  const spine = skin.chains[0];
  // Tułów przechylony jak przy ciosie: każdy węzeł dalej w bok niż poprzedni.
  for (let i = 0; i < spine.nodes.length; i += 2) spine.nodes[i] += 6 * i;
  skin.pose();
  const outline = [...skin.strokes[0].points];
  for (const { role, parent, joint } of fighter.chains.filter((chain) => chain.role === 'arm')) {
    const at = { x: 0, y: 0 };
    skin.chains[parent].locate(joint.s, joint.d, at);
    let nearest = Infinity;
    for (let i = 0; i < outline.length; i += 2) nearest = Math.min(nearest, Math.hypot(outline[i] - at.x, outline[i + 1] - at.y));
    assert.ok(nearest < 12, `${role}: ${nearest.toFixed(1)} od obrysu`);
  }
});
