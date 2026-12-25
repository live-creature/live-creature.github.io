import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createCreatureRenderer } from '../../src/creature/render/creature-renderer.js';
import { parseFighter } from '../../src/fight/fighter-parser.js';
import { createFighterSkin } from '../../src/fight/fighter-skin.js';
import { drawingOf, FIGHTER_DRAWINGS, line, oval } from '../../src/fight/fighter-drawings.js';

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

test('ramka tuszu: obejmuje kreski z grubością, gotowe oczy i spojrzenie, idzie za pozą i jest ciasna', () => {
  const ready = drawingOf(['spine', line(500, 345, 500, 760)], ['head', oval(500, 260, 85)], ['leg', line(500, 760, 400, 1120)], ['eye-spot', oval(640, 250, 60)]);
  for (const [name, drawing] of Object.entries({ ...COMPLETE, ready })) {
    const skin = createFighterSkin(fighterOf(drawing));
    const box = { minX: 0, minY: 0, maxX: 0, maxY: 0 };
    const holds = (x, y, reach, what) =>
      assert.ok(x - reach >= box.minX && x + reach <= box.maxX && y - reach >= box.minY && y + reach <= box.maxY, `${name}: ${what} poza ramką`);
    // Wszystko, co rysuje renderer: kreska z połową grubości, kreska oka przesunięta spojrzeniem, koło gotowego oka.
    const check = () => {
      skin.inkBounds(box);
      skin.strokes.forEach(({ points, lineWidth, id }, index) => {
        const eye = skin.eyes.find((one) => one.strokeIndex === index || one.pupils.includes(index));
        for (let i = 0; i < points.length; i += 2) holds(points[i] + (eye?.lookX ?? 0), points[i + 1] + (eye?.lookY ?? 0), lineWidth / 2, `kreska ${id}`);
      });
      for (const eye of skin.eyes) if (eye.strokeIndex < 0) holds(eye.x, eye.y, eye.radius, 'gotowe oko');
    };
    check();
    // Ciasna: najwyżej grubość pióra i przesunięcie spojrzenia ponad skrajne punkty, a nie zapas „na oko”.
    const corners = skin.strokes.flatMap(({ points }) => [...points]);
    const xs = corners.filter((_, i) => i % 2 === 0);
    const slack = Math.max(...skin.strokes.map(({ lineWidth }) => lineWidth)) / 2 + Math.max(0, ...skin.eyes.map((eye) => (eye.strokeIndex < 0 ? eye.radius : eye.travel)));
    assert.ok(Math.min(...xs) - box.minX <= slack + 1e-9 && box.maxX - Math.max(...xs) <= 2 * slack + 1e-9, `${name}: ramka za szeroka`);

    for (const [lookX, lookY] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      skin.look(lookX, lookY);
      skin.pose(0.4);
      check();
    }
    // Postać przeniesiona i zgięta: ramka idzie za nią.
    const before = { ...box };
    for (const { nodes } of skin.chains) for (let i = 0; i < nodes.length; i += 2) [nodes[i], nodes[i + 1]] = [nodes[i] + 700 + 0.2 * nodes[i + 1], nodes[i + 1] - 300];
    skin.pose();
    check();
    assert.ok(box.minX > before.minX + 400 && box.maxY < before.maxY - 250, `${name}: ramka została w miejscu`);
  }
});

test('ramka tuszu postaci bez skończonych punktów jest odwrócona — scena nie ma wtedy czego rysować', () => {
  const skin = createFighterSkin(fighterOf(FIGHTER_DRAWINGS.stickman));
  for (const { nodes } of skin.chains) nodes.fill(NaN);
  skin.pose();
  const box = { minX: 0, minY: 0, maxX: 0, maxY: 0 };
  skin.inkBounds(box);
  assert.ok(box.minX > box.maxX && box.minY > box.maxY);
});

test('najcieńsza kreska: cieńsze dostają podaną grubość, grubsze zostają, a tusz zostaje na swoim miejscu', () => {
  const fighter = fighterOf(FIGHTER_DRAWINGS.dragon);
  const [plain, thick] = [createFighterSkin(fighter), createFighterSkin(fighter, { minLine: 6 })];
  plain.strokes.forEach((stroke, i) => {
    assert.equal(thick.strokes[i].lineWidth, Math.max(6, stroke.lineWidth));
    assert.deepEqual([...thick.strokes[i].points], [...stroke.points]);
  });
  assert.ok(plain.strokes.some(({ lineWidth }) => lineWidth < 6), 'smok ma na arenie kreski cieńsze od najmniejszej');
});

test('ozdoby (E20-06) rysują się po kreskach swojej części, a oczy i ramka tuszu zostają poprawne', () => {
  const body = [['spine', line(500, 345, 500, 760)], ['head', oval(500, 260, 85)], ['leg', line(500, 760, 400, 1120)]];
  const eyes = [['eye', oval(470, 250, 20)], ['eye', [470, 250]]];
  const fighter = fighterOf(drawingOf(...body, ['detail', line(420, 650, 580, 650)], ['detail', line(500, 178, 500, 60)], ...eyes));
  const skin = createFighterSkin(fighter);
  const ids = [...new Set(skin.strokes.map(({ id }) => id))];
  assert.deepEqual(ids, [1, 4, 2, 6, 7, 5, 3], 'kręgosłup z pasem, głowa z oczami i włosem, noga');
  const [eye] = skin.eyes;
  assert.deepEqual([skin.strokes[eye.strokeIndex].id, eye.pupils.map((index) => skin.strokes[index].id)], [6, [7]]);
  const box = { minX: 0, minY: 0, maxX: 0, maxY: 0 };
  skin.inkBounds(box);
  const top = (60 - fighter.origin.y) * fighter.scale;
  assert.ok(box.minY < top && box.minY > top - 10, `${box.minY} przy czubku włosa ${top}`);
});
