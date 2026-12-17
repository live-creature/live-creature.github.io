// Testy połączeń ciała (E12-01): pasmo długości odcinka, staw na osi i odsunięty od niej, podział poprawki według mas,
// poprawka bez zmiany pędu i obrotu, odcinek zgnieciony do punktu.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createLinks } from '../../src/creature/physics/links.js';

// Tułów 0–1–2 (ciężki) i ręka 3–4 zaczepiona w połowie odcinka 1–2, 30 j. w bok od osi.
const REST = [0, 0, 0, -50, 0, -100, 30, -75, 90, -75];
const MASSES = [4, 4, 4, 0.5, 0.5];
const SHAPE = { segments: [[0, 1], [1, 2], [3, 4]], joints: [{ node: 3, from: 1, to: 2 }], stretch: 0.05 };

function make() {
  const nodes = { positions: Float64Array.from(REST), masses: Float64Array.from(MASSES) };
  return { positions: nodes.positions, links: createLinks(nodes, SHAPE) };
}
const length = (p, a, b) => Math.hypot(p[2 * b] - p[2 * a], p[2 * b + 1] - p[2 * a + 1]);

/** Odległość węzła 3 od jego miejsca na odcinku 1–2. */
function jointGap(p) {
  const [dx, dy] = [p[4] - p[2], p[5] - p[3]];
  const l = Math.hypot(dx, dy);
  // W pozie wyjściowej odcinek biegnie w górę, a staw leży po jego prawej: odsunięcie (−dy, dx)/l · 30.
  return Math.hypot(p[2] + dx / 2 - (dy / l) * 30 - p[6], p[3] + dy / 2 + (dx / l) * 30 - p[7]);
}

test('poza z rysunku i rozciągnięcie w paśmie: połączenia niczego nie ruszają', () => {
  const { positions, links } = make();
  links.settle();
  assert.deepEqual([...positions], REST);
  positions[8] += 2; // ręka dłuższa o 3%
  links.settle();
  assert.equal(positions[8], 92);
});

test('odcinek za długi i za krótki wraca na brzeg pasma, a lżejszy koniec rusza się dalej', () => {
  for (const [shift, expected] of [[40, 52.5], [-30, 47.5]]) {
    const nodes = { positions: Float64Array.of(0, 0, 50, 0), masses: Float64Array.of(4, 1) };
    const links = createLinks(nodes, { segments: [[0, 1]], joints: [], stretch: 0.05 });
    nodes.positions[2] += shift;
    links.settle();
    assert.ok(Math.abs(length(nodes.positions, 0, 1) - expected) < 1e-9, `długość ${length(nodes.positions, 0, 1)}`);
    assert.ok(Math.abs(nodes.positions[0] * 4 + (nodes.positions[2] - 50 - shift)) < 1e-9, 'środek masy stoi');
  }
});

test('odsunięty staw: kilka przebiegów zszywa rękę z tułowiem, także z obróconym', () => {
  const { positions, links } = make();
  positions[4] += 35; // górny węzeł tułowia w bok: odcinek z barkiem obraca się
  positions[6] -= 50;
  positions[7] += 20;
  assert.ok(jointGap(positions) > 40, 'zaburzenie rozrywa staw');
  for (let pass = 0; pass < 12; pass += 1) links.settle();
  assert.ok(jointGap(positions) < 0.5, `staw rozchodzi się o ${jointGap(positions)}`);
});

test('poprawka nie zmienia pędu ani obrotu ciała: ręka na odsuniętym stawie nie nakręca postaci', () => {
  const { positions, links } = make();
  // Małe zaburzenie: równość jest pierwszego rzędu, a połączenia działają na małych poprawkach jednego kroku.
  positions[6] += 0.02;
  positions[7] += 0.03;
  const before = Float64Array.from(positions);
  links.settle();
  let [x, y, turn, size] = [0, 0, 0, 0];
  MASSES.forEach((mass, i) => {
    const [dx, dy] = [positions[2 * i] - before[2 * i], positions[2 * i + 1] - before[2 * i + 1]];
    x += mass * dx;
    y += mass * dy;
    turn += mass * (before[2 * i] * dy - before[2 * i + 1] * dx);
    size += mass * Math.hypot(dx, dy) * 100;
  });
  assert.ok(Math.abs(x) < 1e-12 && Math.abs(y) < 1e-12, `pęd ${x} ${y}`);
  assert.ok(size > 0.1, 'poprawka naprawdę coś ruszyła');
  assert.ok(Math.abs(turn) < 1e-3 * size, `obrót ${turn} przy ruchu ${size}`);
});

test('węzły w jednym punkcie: wartości zostają skończone', () => {
  const { positions, links } = make();
  positions.fill(7);
  links.settle();
  assert.ok(positions.every(Number.isFinite));
});

test('limit zgięcia: ostry kąt wraca do limitu, mniejszy zostaje, pęd i obrót ciała się nie zmieniają, a grubsze ciało zgina się mniej (E12-06)', () => {
  const most = 0.5;
  const straight = [0, 0, 100, 0, 200, 0];
  const masses = Float64Array.from([1, 3, 0.5]);
  const bendOf = ([ax, ay, bx, by, cx, cy]) => Math.abs(Math.atan2((bx - ax) * (cy - by) - (by - ay) * (cx - bx), (bx - ax) * (cx - bx) + (by - ay) * (cy - by)));
  const settle = (points, { width = 1, folded = false } = {}) => {
    const positions = Float64Array.from(straight);
    const links = createLinks({ positions, masses, widths: new Float64Array(3).fill(width) }, { segments: [[0, 1], [1, 2]], joints: [], bends: [{ node: 1, most }], stretch: 0.05 });
    positions.set(points);
    for (let pass = 0; pass < 60; pass += 1) {
      const before = Float64Array.from(positions);
      links.settle();
      // Jeden przebieg to przesunięcia węzłów: ich suma i suma momentów wokół środka, razy masy, to zmiana pędu i obrotu.
      let [pushX, pushY, turn, size] = [0, 0, 0, 0];
      masses.forEach((m, i) => {
        const [dx, dy] = [positions[2 * i] - before[2 * i], positions[2 * i + 1] - before[2 * i + 1]];
        pushX += m * dx;
        pushY += m * dy;
        turn += m * (before[2 * i] * dy - before[2 * i + 1] * dx);
        size += m * Math.hypot(dx, dy) * 100;
      });
      assert.ok(Math.hypot(pushX, pushY) < 1e-9, `pęd ${pushX}, ${pushY}`);
      // Trójka złożona na pół nie ma kierunku, więc tylko ona może się przy tym obrócić.
      if (!folded) assert.ok(Math.abs(turn) <= 0.03 * size + 1e-9, `obrót ${turn} przy przesunięciach ${size}`);
    }
    return positions;
  };
  const sharp = [0, 0, 100, 0, 100 + 100 * Math.cos(1.4), 100 * Math.sin(1.4)];
  const bent = bendOf(settle(sharp));
  assert.ok(bent < 1.06 * most && bent > 0.8 * most, `zgięcie ${bent.toFixed(3)} rad przy limicie ${most}`);
  const gentle = [0, 0, 100, 0, 100 + 100 * Math.cos(0.3), 100 * Math.sin(0.3)];
  assert.deepEqual(Array.from(settle(gentle)), gentle);
  assert.ok(bendOf(settle(sharp, { width: 1.4 })) < 0.8 * bent, 'grubsze');
  // Złożony na pół: trójka się rozkłada, zamiast zastygnąć.
  assert.ok(bendOf(settle([0, 0, 100, 0, 0, 1], { folded: true })) < 1.2 * most);
});
