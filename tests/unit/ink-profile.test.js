import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createInkProfile, inkReach } from '../../src/fight/ink-profile.js';
import { line, oval } from '../../src/fight/fighter-drawings.js';

const WIDTH = 9.5;
const HALF = WIDTH / 2;
const OPTIONS = { step: 14, share: 0.9 };
// Kreski testowe drżą o ±1,6 (fighter-drawings.js); z zapasem na próbkowanie brzegu.
const WOBBLE = 3;
const stroke = (points) => ({ points, lineWidth: WIDTH });
const profileOf = (axis, ...lines) => createInkProfile(axis, lines.map(stroke), OPTIONS);
const between = (value, low, high, message) => assert.ok(value >= low && value <= high, `${message}: ${value}`);

// Szyja długości 300 i głowa o promieniu 90: oś prosto w prawo, od początku szyi do czubka głowy.
const NECK = line(0, 0, 300, 0);
const HEAD = oval(390, 0, 90);
const AXIS = [0, 0, 480, 0];

test('zasięg to odległość, w której mieści się podana część tuszu według wagi', () => {
  const ink = [{ reach: 9, weight: 8 }, { reach: 1, weight: 1 }, { reach: 5, weight: 1 }];
  assert.equal(inkReach(ink, 0.1), 1);
  assert.equal(inkReach(ink, 0.2), 5);
  assert.equal(inkReach(ink, 0.9), 9);
  assert.equal(inkReach([], 0.9), 0);
  assert.deepEqual(ink.map(({ reach }) => reach), [9, 1, 5], 'lista wołającego zostaje w swojej kolejności');
});

test('szyja z głową: przy szyi mieści się koło grubości kreski, w środku głowy — całe jej koło', () => {
  const profile = profileOf(AXIS, NECK, HEAD);
  assert.equal(profile.length, 480);
  between(profile.before, 0, WOBBLE, 'tusz za początkiem osi');
  between(profile.after, 0, WOBBLE, 'tusz za końcem osi');
  assert.equal(profile.mouth, 0, 'kreska zaczyna się na osi');
  for (const at of [0, 100, 250]) between(profile.room(at), HALF, HALF + WOBBLE, `szyja w miejscu ${at}`);
  between(profile.room(390), 90 + HALF - WOBBLE, 90 + HALF + WOBBLE, 'środek głowy');
  // Między początkiem głowy a jej środkiem koło rośnie tak, jak oddala się od szyi — nie sięga na boki tak jak głowa.
  between(profile.room(330), 30 - 14, 30 + HALF + 14, '30 za początkiem głowy');
  between(profile.room(360), 60 - 14, 60 + HALF + 14, '60 za początkiem głowy');
  assert.ok(profile.room(450) < profile.room(390), 'za środkiem głowy koło znów maleje');
});

test('tusz w środku kształtu nie jest brzegiem: usta i szyja wchodząca w głowę nie zmniejszają koła', () => {
  const profile = profileOf(AXIS, NECK, HEAD, line(300, 0, 420, 0), line(370, -25, 410, -25));
  between(profile.room(390), 90 + HALF - WOBBLE, 90 + HALF + WOBBLE, 'środek głowy');
});

test('otwarcie: obrys zaczynający się po bokach osi ma je szerokie, kreska i zamknięte koło — żadne', () => {
  // Rękaw: dwie kreski po bokach osi, spięte na końcu.
  const sleeve = profileOf([0, 0, 200, 0], line(0, -40, 200, -40, 200, 40, 0, 40));
  between(sleeve.mouth, 40 - WOBBLE, 40 + WOBBLE, 'połowa szerokości rękawa');
  for (const at of [0, 100, 150]) between(sleeve.room(at), 40 + HALF - WOBBLE, 40 + HALF + WOBBLE, `rękaw w miejscu ${at}`);
  assert.equal(profileOf([0, 0, 170, 0], oval(85, 0, 85, 85, { from: Math.PI })).mouth, 0, 'koło zaczyna się na osi');
  assert.equal(profileOf([0, 0, 200, 0], line(0, 0, 200, 0)).mouth, 0, 'kreska');
  // Rękaw, którego jedna strona zaczyna się dalej: otwarciem jest koniec sięgający najdalej wstecz.
  between(profileOf([0, 0, 200, 0], line(0, -40, 200, -40, 200, 40, 60, 40)).mouth, 40 - WOBBLE, 40 + WOBBLE, 'nierówny rękaw');
});

test('tusz za końcami osi: wiadomo, o ile wystaje, a koło przy końcu nie robi się przez to większe', () => {
  const profile = profileOf([50, 0, 150, 0], line(0, 0, 200, 0));
  between(profile.before, 50 - WOBBLE, 50 + WOBBLE, 'za początkiem');
  between(profile.after, 50 - WOBBLE, 50 + WOBBLE, 'za końcem');
  for (const at of [0, 50, 100]) between(profile.room(at), HALF, HALF + WOBBLE, `miejsce ${at}`);
  // Oś z kilku odcinków, także zgięta: miejsce liczy się wzdłuż niej.
  const bent = profileOf([0, 0, 100, 0, 100, 100], line(0, 0, 100, 0, 100, 100), oval(100, 100, 40));
  assert.equal(bent.length, 200);
  between(bent.room(50), HALF, HALF + WOBBLE, 'przed zgięciem');
  assert.ok(bent.room(200) > 30, `koło na końcu zgiętej osi: ${bent.room(200)}`);
});

test('pokrycie: kształt z kołem w środku głowy obejmuje tusz, a z kołami samej szyi zostawia głowę poza sobą', () => {
  const profile = profileOf(AXIS, NECK, HEAD);
  const fitted = profile.spill([0, 300, 390, 480], [HALF + WOBBLE, HALF + WOBBLE, 90 + HALF + WOBBLE, HALF]);
  between(fitted.depth, 0, 1, 'nic nie wystaje');
  between(fitted.area, 0, 1, 'pole');
  const thin = profile.spill([0, 240, 480], [HALF, HALF, HALF]);
  between(thin.depth, 90 - WOBBLE, 90 + WOBBLE, 'głowa wystaje o swój promień');
  assert.ok(thin.area > 10_000, `pole: ${thin.area}`);
  // Koło przesunięte o 40 od środka głowy: wystaje ta jej strona, od której się odsunęło.
  const shifted = profile.spill([0, 350, 480], [HALF, 90 + HALF, HALF]);
  between(shifted.depth, 20, 40 + WOBBLE, 'przesunięte koło');

  // Pole waży ilością tuszu, wystawanie nie: głowa narysowana dwa razy wystaje tak samo, a waży dwa razy tyle.
  const twice = profileOf(AXIS, NECK, HEAD, HEAD).spill([0, 240, 480], [HALF, HALF, HALF]);
  between(twice.depth, thin.depth - 1e-9, thin.depth + 1e-9, 'wystawanie');
  const head = thin.area - profileOf(AXIS, NECK).spill([0, 240, 480], [HALF, HALF, HALF]).area;
  between(twice.area - thin.area, 0.9 * head, 1.1 * head, 'pole drugiej głowy');
});

test('kropka ma zasięg swojej grubości, a część bez tuszu nie mówi nic', () => {
  const dot = createInkProfile([0, 0, 100, 0], [{ points: [50, 0], lineWidth: WIDTH }], OPTIONS);
  for (const at of [0, 50, 100]) between(dot.room(at), HALF - 1e-9, HALF + 1e-9, `kropka, miejsce ${at}`);
  assert.equal(dot.mouth, 0);
  const empty = createInkProfile([0, 0, 100, 0], [], OPTIONS);
  assert.equal(empty.room(50), Infinity);
  assert.deepEqual(empty.spill([0, 100], [1, 1]), { area: 0, depth: 0 });
  assert.deepEqual([empty.before, empty.after, empty.mouth], [0, 0, 0]);
});
