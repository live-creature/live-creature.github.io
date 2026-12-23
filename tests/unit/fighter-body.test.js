// Testy ciała zawodnika (E12-01): opis K-5 na wspólnym silniku — każdy rysunek testowy stoi w pozie z rysunku, skóra
// idzie za węzłami, części mają sztywność swojej roli, a szturchnięcie mówi, w co trafiło.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FIGHT_CONFIG } from '../../src/fight/fight-config.js';
import { createFighterBody } from '../../src/fight/fighter-body.js';
import { parseFighter } from '../../src/fight/fighter-parser.js';
import { createFighterSkin } from '../../src/fight/fighter-skin.js';
import { FIGHTER_DRAWINGS } from '../../src/fight/fighter-drawings.js';

const fighters = Object.entries(FIGHTER_DRAWINGS)
  .map(([name, drawing]) => [name, parseFighter(drawing).fighter])
  .filter(([, fighter]) => fighter !== null);
const inkOf = (skin) => skin.strokes.flatMap(({ points }) => [...points]);
const farthest = (points, others) => points.reduce((most, value, i) => Math.max(most, Math.abs(value - others[i])), 0);

test('każdy rysunek staje na podłożu tam, gdzie go narysowano: kreski nie zmieniają miejsca', () => {
  assert.equal(fighters.length, 7);
  for (const [name, fighter] of fighters) {
    const body = createFighterBody(fighter);
    const skin = createFighterSkin(fighter);
    const drawn = inkOf(skin);
    body.setGround({ y: 0 });
    // Krótko: smok z ciężarem na skraju podparcia bez równowagi (E12-03) zaraz zacznie się przechylać.
    for (let step = 0; step < 12; step += 1) assert.equal(body.step(), 0);
    body.show(skin);
    skin.pose();
    assert.ok(body.grounded(), name);
    assert.ok(farthest(inkOf(skin), drawn) < 0.03 * fighter.size, `${name}: tusz przesunął się o ${farthest(inkOf(skin), drawn)}`);
  }
});

test('skóra idzie za ciałem: po upadku każdy łańcuch skóry ma węzły ciała', () => {
  const [, fighter] = fighters[0];
  const body = createFighterBody(fighter);
  const skin = createFighterSkin(fighter);
  const drawn = inkOf(skin);
  for (let step = 0; step < 50; step += 1) body.step(); // bez podłoża — spada
  body.show(skin);
  skin.pose();
  skin.chains.forEach(({ nodes }, i) => assert.deepEqual([...nodes], [...body.chains[i].positions]));
  const fallen = inkOf(skin);
  const drop = fallen[1] - drawn[1];
  assert.ok(drop > 0.3 * fighter.size, `spadł o ${drop}`);
  fallen.forEach((value, i) => assert.ok(Math.abs(value - drawn[i] - (i % 2 === 0 ? 0 : drop)) < 0.05, 'cały rysunek spada razem'));
});

test('sztywność z roli: luźna ręka wraca do pozy wolniej niż sztywna', () => {
  const [, fighter] = fighters[0];
  const arm = fighter.chains.findIndex(({ role }) => role === 'arm');
  const after = [1, 6].map((hz) => {
    const { stiffnessHz } = FIGHT_CONFIG.motion;
    const body = createFighterBody(fighter, { ...FIGHT_CONFIG, motion: { ...FIGHT_CONFIG.motion, stiffnessHz: { ...stiffnessHz, arm: hz } } });
    const { positions } = body.chains[arm];
    const home = positions.at(-1);
    positions[positions.length - 1] = home - 60;
    for (let step = 0; step < 4; step += 1) body.step();
    return home - positions.at(-1);
  });
  assert.ok(after[0] > after[1] + 5, `odchylenie luźnej ${after[0]}, sztywnej ${after[1]}`);
});

test('parametry ciała z ustawień Pojedynku wygrywają ze wspólnymi: słabsza grawitacja to wolniejszy upadek (E12-06)', () => {
  const [, fighter] = fighters[0];
  const fall = (body) => {
    const figure = createFighterBody(fighter, { ...FIGHT_CONFIG, motion: { ...FIGHT_CONFIG.motion, body } });
    figure.setGround(null);
    const from = figure.centerY();
    for (let step = 0; step < 30; step += 1) figure.step();
    return figure.centerY() - from;
  };
  const usual = fall(FIGHT_CONFIG.motion.body);
  assert.ok(usual > 0);
  assert.ok(Math.abs(fall({ gravity: 2.5 }) / usual - 0.5) < 0.02, 'połowa grawitacji — połowa drogi');
});

const FINGER = 12; // zapas trafienia w jednostkach areny: palec jest grubszy od kreski

test('szturchnięcie mówi, w którą część trafiło i czy ona zadaje ciosy; obok postaci — null', () => {
  for (const [name, fighter] of fighters) {
    fighter.chains.forEach(({ role, strikes, nodes }, chain) => {
      // Koniec części: dłoń, stopa, czubek głowy, szyja — kilka części może się tam stykać, więc liczy się rola z wyniku.
      const result = createFighterBody(fighter).poke(nodes.at(-2), nodes.at(-1), { reach: FINGER });
      assert.ok(result !== null, `${name}: koniec części ${chain} (${role})`);
      assert.equal(result.role, fighter.chains[result.chain].role);
      assert.equal(result.strikes, fighter.chains[result.chain].strikes);
      if (role === 'arm' || role === 'leg') assert.equal(result.chain, chain, `${name}: ${role} ${chain} trafiona w dłoń albo stopę, a nie ${result.role}`);
      if (role === 'arm') assert.ok(strikes);
    });
    assert.equal(createFighterBody(fighter).poke(10 * fighter.size, 0, { reach: 50 }), null);
  }
});

test('pchnięty w ciało zawodnik rusza cały, a nie samą częścią', () => {
  for (const [name, fighter] of fighters) {
    const body = createFighterBody(fighter);
    const [x, y] = [body.chains[0].positions[2], body.chains[0].positions[3]];
    assert.ok(body.poke(x - 4, y, { reach: FINGER }) !== null, name);
    let [mass, speedX, speedY] = [0, 0, 0];
    body.masses.forEach((m, i) => {
      mass += m;
      speedX += m * body.velocities[2 * i];
      speedY += m * body.velocities[2 * i + 1];
    });
    const speed = Math.hypot(speedX, speedY) / mass;
    // Smok ma kręgosłup w poziomie, więc jego palec odpycha w pionie — kierunek sprawdza body-poke.test.js.
    assert.ok(speed > fighter.size, `${name}: ${speed} j./s`);
  }
});

test('ogłuszenie (E12-03): zawodnik wiotczeje na zadany czas, potem sam wstaje', () => {
  for (const [name, fighter] of fighters) {
    const body = createFighterBody(fighter);
    const stepS = body.stepMs / 1000;
    const run = (seconds) => {
      for (let i = 0; i < Math.round(seconds / stepS); i += 1) body.step();
    };
    body.setGround({ y: 0 });
    run(0.3);
    const height = -body.centerY();
    body.stun(1);
    body.poke(body.centerX() - 30, body.centerY(), { reach: 60, strength: 0.4 });
    run(0.9);
    assert.equal(body.isStunned(), true, name);
    assert.ok(-body.centerY() < 0.8 * height, `${name}: osunął się z ${height} na ${-body.centerY()}`);
    run(0.2);
    assert.equal(body.isStunned(), false, `${name}: ogłuszenie minęło`);
    run(3);
    assert.ok(Math.abs(body.angle()) < 0.18 && -body.centerY() > 0.9 * height, `${name}: stoi (${body.angle()}, ${-body.centerY()} z ${height})`);
  }
});

test('następne ogłuszenie nie skraca trwającego, błędny czas nic nie robi, a nowe miejsce przywraca siły', () => {
  const body = createFighterBody(fighters[0][1]);
  const stepS = body.stepMs / 1000;
  for (const wrong of [0, -1, NaN, Infinity]) body.stun(wrong);
  assert.equal(body.isStunned(), false);
  body.stun(1);
  body.stun(0.1);
  for (let i = 0; i < 0.5 / stepS; i += 1) body.step();
  assert.equal(body.isStunned(), true);
  body.place(0, 0);
  assert.equal(body.isStunned(), false);
  assert.equal('setTone' in body, false, 'napięciem mięśni rządzi tylko ogłuszenie');
});

test('fazy kroku (E14-02): prepare z fazami silnika to to samo co step — także zegar ogłuszenia i poza do wygładzania', () => {
  for (const [name, fighter] of fighters) {
    const [whole, phased] = [createFighterBody(fighter), createFighterBody(fighter)];
    const [wholeSkin, phasedSkin] = [createFighterSkin(fighter), createFighterSkin(fighter)];
    for (const body of [whole, phased]) {
      body.setGround({ y: 0 });
      body.place(0, -0.5 * fighter.size, 0.4);
    }
    for (let step = 0; step < 400; step += 1) {
      if (step === 60) [whole, phased].forEach((body) => body.stun(0.6));
      if (step === 250) [whole, phased].forEach((body) => body.poke(body.centerX() - 20, body.centerY(), { reach: 0.5 * fighter.size, strength: 2 }));
      assert.equal(phased.prepare(), whole.step(), name);
      for (let part = 0; part < phased.substeps; part += 1) {
        phased.begin();
        for (let pass = 0; pass < phased.passes; pass += 1) phased.settle();
        phased.finish();
      }
      assert.deepEqual(phased.positions, whole.positions, `${name}: krok ${step}`);
      assert.equal(phased.isStunned(), whole.isStunned(), `${name}: ogłuszenie w kroku ${step}`);
      // Poza w połowie kroku: ta sama, więc prepare zapamiętał tę samą pozę sprzed kroku.
      whole.show(wholeSkin, 0.5);
      phased.show(phasedSkin, 0.5);
      assert.deepEqual(phasedSkin.chains.map(({ nodes }) => [...nodes]), wholeSkin.chains.map(({ nodes }) => [...nodes]), `${name}: poza w kroku ${step}`);
    }
  }
});

test('nokaut nie mija sam: ciało leży wiotkie, aż wróci siła (wake) albo nowa runda (place)', () => {
  const [, fighter] = fighters.find(([name]) => name === 'stickman');
  const create = () => {
    const body = createFighterBody(fighter);
    body.setGround({ y: 0 });
    body.place(0, 0);
    return body;
  };
  const run = (body, seconds) => {
    for (let i = 0; i < Math.round((seconds * 1000) / body.stepMs); i += 1) body.step();
  };
  const body = create();
  const standing = -body.centerY();
  run(body, 0.5);
  body.knockOut();
  body.stun(0.2); // cios w leżącego nie skraca nokautu
  run(body, 6);
  assert.equal(body.isStunned(), true);
  assert.ok(-body.centerY() < 0.6 * standing, `leży: środek masy na ${-body.centerY()} z ${standing}`);
  body.wake();
  assert.equal(body.isStunned(), false);
  run(body, 4);
  assert.ok(-body.centerY() > 0.95 * standing && body.grounded(), 'wstał');

  body.knockOut();
  run(body, 1);
  body.place(0, 0);
  assert.equal(body.isStunned(), false);
  run(body, 1);
  assert.ok(-body.centerY() > 0.95 * standing, 'nowa runda zaczyna się na nogach');

  // Obudzony tuż po ogłuszeniu odzyskuje siły tak samo jak po zwykłym, bez skoku.
  const [woken, usual] = [create(), create()];
  for (const one of [woken, usual]) run(one, 0.5);
  woken.stun(5);
  usual.stun(woken.stepMs / 1000 / 2);
  run(woken, woken.stepMs / 1000);
  run(usual, usual.stepMs / 1000);
  woken.wake();
  run(woken, 0.3);
  run(usual, 0.3);
  woken.positions.forEach((value, i) => assert.ok(Math.abs(value - usual.positions[i]) < 0.02 * fighter.size));
});

