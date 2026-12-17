// Testy podłoża na ekranie (E12-05): zmienna CSS kontenera, bez zapisu przy niewidocznej zmianie, sprzątanie.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSceneGround } from '../../src/creature/render/scene-ground.js';

function fakeContainer() {
  const writes = [];
  return {
    writes,
    style: {
      setProperty: (name, value) => writes.push([name, value]),
      removeProperty: (name) => writes.push([name, null]),
    },
  };
}

test('podłoże trafia do zmiennej CSS w pikselach, a zmiana poniżej pół piksela niczego nie pisze', () => {
  const container = fakeContainer();
  const ground = createSceneGround(container);
  ground.show(540);
  ground.show(540.3);
  ground.show(539.7);
  ground.show(560.26);
  assert.deepEqual(container.writes, [['--ground-top', '540.0px'], ['--ground-top', '560.3px']]);
});

test('wartość nieskończona niczego nie zmienia, a po clear scena nie ma podłoża i można je pokazać od nowa', () => {
  const container = fakeContainer();
  const ground = createSceneGround(container);
  ground.show(NaN);
  ground.show(Infinity);
  assert.deepEqual(container.writes, []);
  ground.show(300);
  ground.clear();
  ground.show(300);
  assert.deepEqual(container.writes, [['--ground-top', '300.0px'], ['--ground-top', null], ['--ground-top', '300.0px']]);
});
