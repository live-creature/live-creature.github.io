// Testy szarży puszczonej trochę za wcześnie (E20-07): czeka na koniec przerwy z tym samym naciągiem i rusza raz, a nowy
// ruch, nowe celowanie i zatrzymany mecz ją odwołują. Na końcu to samo na prawdziwym świecie walki i w prawdziwym meczu.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createEarlyDash } from '../../src/fight/early-dash.js';
import { FIGHT_CONFIG } from '../../src/fight/fight-config.js';
import { createFightWorld } from '../../src/fight/fight-world.js';
import { FIGHTER_DRAWINGS } from '../../src/fight/fighter-drawings.js';
import { parseFighter } from '../../src/fight/fighter-parser.js';
import { createMatch } from '../../src/fight/match.js';

const { patienceS, cooldownS } = FIGHT_CONFIG.controls.dash;
const DASH = { type: 'dash', x: -200, y: 30 };

/** Zawodnik w miejscu (0, −100) z podaną przerwą (s); accepts — czy walka przyjmuje teraz szarżę, isLive — czy trwa. */
function setup(leftS) {
  const self = { x: 0, y: -100, wait: leftS / cooldownS };
  const sent = [];
  const aims = [];
  let accepts = false;
  let isLive = true;
  const early = createEarlyDash(
    { body: { centerX: () => self.x, centerY: () => self.y }, controls: { dashWait: () => self.wait } },
    {
      act(intent) {
        sent.push(intent);
        return accepts;
      },
      aim: (point) => aims.push(point === null ? null : { ...point }),
      isLive: () => isLive,
    },
  );
  return {
    early,
    sent,
    aims,
    accept: () => (accepts = true),
    live: (now) => (isLive = now),
    frame(left, x = self.x) {
      Object.assign(self, { wait: left / cooldownS, x });
      early.update();
    },
  };
}

test('puszczona tuż przed końcem przerwy czeka z łukiem przy zawodniku i rusza raz, gdy przerwa minie', () => {
  const { early, sent, aims, frame } = setup(patienceS - 0.05);
  assert.equal(early.act(DASH), false);
  assert.deepEqual(sent, [DASH], 'zamiar idzie też od razu');
  frame(0.1, 40);
  assert.deepEqual(aims, [{ x: -160, y: 30 }], 'naciąg zostaje taki sam względem zawodnika, który się ruszył');
  frame(0, 50);
  assert.deepEqual(sent, [DASH, { type: 'dash', x: -150, y: 30 }]);
  assert.equal(aims.at(-1), null, 'łuk znika');
  for (let i = 0; i < 5; i += 1) frame(0);
  assert.equal(sent.length, 2, 'rusza raz');
});

test('puszczona dużo za wcześnie przepada jak dotąd, a w porę — idzie zwyczajnie', () => {
  for (const left of [patienceS + 0.05, cooldownS, 0]) {
    const { early, sent, aims, frame } = setup(left);
    early.act(DASH);
    for (const next of [left / 2, 0, 0]) frame(next);
    assert.deepEqual([sent, aims], [[DASH], []], `${left} s przed końcem`);
  }
  // Przyjęta od razu nie czeka, choć na obrazie widać już przerwę po niej.
  const { early, sent, accept, frame } = setup(0.1);
  accept();
  assert.equal(early.act(DASH), true);
  frame(0);
  assert.equal(sent.length, 1);
});

test('zamiar przyjęty po drodze (gość, wyrównanie opóźnienia): nowa przerwa na obrazie kończy czekanie', () => {
  const { early, sent, aims, frame } = setup(0.2);
  early.act(DASH);
  frame(0.1);
  frame(cooldownS - 0.05);
  assert.equal(aims.at(-1), null);
  for (const left of [1, 0.1, 0]) frame(left);
  assert.deepEqual(sent, [DASH]);
});

test('nowy ruch, nowe celowanie i zatrzymana walka kasują czekającą; marsz i puszczona obrona nie', () => {
  const cancels = {
    stuknięcie: ({ early }) => early.act({ type: 'tap', x: 0, y: 0, power: 0 }),
    obrona: ({ early }) => early.act({ type: 'guard', down: true }),
    celowanie: ({ early }) => early.aim({ x: 5, y: 5 }),
    'walka staje albo znika z oczu': ({ live, frame }) => {
      live(false);
      frame(0.15);
      live(true);
    },
  };
  for (const [name, cancel] of Object.entries(cancels)) {
    const game = setup(0.2);
    game.early.act(DASH);
    cancel(game);
    game.frame(0.1);
    game.frame(0);
    assert.equal(game.sent.filter(({ type }) => type === 'dash').length, 1, name);
  }
  const game = setup(0.2);
  game.early.act(DASH);
  game.early.act({ type: 'walk', x: 1 });
  game.early.act({ type: 'guard', down: false });
  game.early.aim(null); // koniec poprzedniego celowania
  game.frame(0);
  assert.deepEqual(game.sent.map(({ type }) => type), ['dash', 'walk', 'guard', 'dash']);
  // Celowanie przechodzi dalej bez zmian.
  const point = { x: 1, y: 2 };
  game.early.aim(point);
  assert.deepEqual(game.aims.at(-1), point);
});

test('w prawdziwej walce: druga szarża puszczona 0,25 s za wcześnie rusza sama, puszczona 0,5 s za wcześnie — nie', () => {
  for (const [early, dashes] of [[0.25, 2], [0.5, 1]]) {
    const world = createFightWorld([parseFighter(FIGHTER_DRAWINGS.stickman).fighter]);
    const [self] = world.fighters;
    const { body, controls } = self;
    const input = createEarlyDash(self, { act: (intent) => world.act(0, intent), aim() {}, isLive: () => true });
    const pull = () => ({ type: 'dash', x: body.centerX(), y: body.centerY() + 0.6 * body.size }); // w górę: zostaje na miejscu
    let count = 0;
    let before = 0;
    let isReleased = false;
    assert.equal(input.act(pull()), true);
    for (let i = 0; i < 400; i += 1) {
      if (controls.dashWait() > before) count += 1;
      before = controls.dashWait();
      if (!isReleased && before > 0 && before * cooldownS <= early) {
        isReleased = true;
        assert.equal(input.act(pull()), false);
      }
      world.update(8);
      input.update();
    }
    assert.equal(count, dashes, `puszczona ${early} s przed końcem`);
  }
});

test('w prawdziwym meczu: puszczona w odliczaniu po przerwie przepada, zamiast ruszyć sama po „Fight!”', () => {
  const { fighter } = parseFighter(FIGHTER_DRAWINGS.stickman);
  const match = createMatch(createFightWorld([fighter, fighter]));
  const [self] = match.fighters;
  const { body, controls } = self;
  let dashes = 0;
  match.onMove(() => (dashes += 1));
  const early = createEarlyDash(self, {
    act: (intent) => match.act(0, intent),
    aim: (point) => assert.equal(point, null, 'bez łuku w odliczaniu'),
    isLive: () => match.state().phase === 'round' && match.state().count === 0,
  });
  const frame = () => {
    match.update(8);
    early.update();
  };
  const until = (isDone) => {
    for (let i = 0; i < 2000 && !isDone(); i += 1) frame();
    assert.ok(isDone());
  };
  const pull = () => ({ type: 'dash', x: body.centerX(), y: body.centerY() + 0.6 * body.size }); // w górę: zostaje na miejscu
  match.setReady(0, true);
  match.setReady(1, true);
  until(() => match.state().phase === 'round');
  assert.equal(early.act(pull()), true);
  until(() => controls.dashWait() > 0 && controls.dashWait() * cooldownS < patienceS - 0.05);
  match.setPaused(true);
  match.setPaused(false); // odliczanie: czas świata stoi, więc przerwa po szarży też
  assert.equal(early.act(pull()), false);
  until(() => match.state().count === 0 && controls.dashWait() === 0);
  for (let i = 0; i < 30; i += 1) frame();
  assert.equal(dashes, 1);
});
