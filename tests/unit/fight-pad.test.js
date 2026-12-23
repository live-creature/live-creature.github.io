// Testy pada na telefonie (E16-08) na udawanych elementach: drążek daje marsz, a skok i szarża ruszają po puszczeniu
// przycisku w stronę drążka — tymi samymi zamiarami co mysz (K-6). Prawdziwe dwa palce sprawdza scenariusz piaskownicy.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { attachFightPad } from '../../src/ui/fight-pad.js';

class FakeElement extends EventTarget {
  style = Object.assign(Object.create({ setProperty(name, value) { this[name] = value; } }), {});
  classes = new Set();
  classList = { add: (name) => this.classes.add(name), remove: (name) => this.classes.delete(name) };
  attributes = new Map();
  box = { left: 0, top: 0, width: 100, height: 100 };
  getBoundingClientRect = () => this.box;
  setPointerCapture() {}
  releasePointerCapture() {}
  setAttribute(name, value) {
    this.attributes.set(name, value);
  }
  removeAttribute() {}
}

const near = (actual, wanted, message) => assert.ok(Math.abs(actual - wanted) < 1e-6, `${message}: ${actual} zamiast ${wanted}`);

// Zawodnik wielkości 200 stoi w (50, -100), przeciwnik z prawej; siła rośnie liniowo do pełnej po 0,5 s. Drążek ma
// środek w (50, 50) i promień 50.
function setup() {
  const elements = Object.fromEntries(['stick', 'base', 'jumpButton', 'dashButton', 'guardButton'].map((name) => [name, new FakeElement()]));
  const sent = [];
  const aims = [];
  let me = { x: 50, y: -100, size: 200, foeSide: 1 };
  const pad = attachFightPad(elements, {
    self: () => me,
    send: (intent) => sent.push(intent),
    tapPower: (heldS) => Math.min(1, heldS / 0.5),
    pull: { min: 0.3, max: 1.2 },
    onAim: (point) => aims.push(point),
  });
  const fire = (element, type, fields = {}, at = 0) => {
    const event = Object.assign(new Event(type, { cancelable: true }), { pointerId: 1, button: 0, clientX: 50, clientY: 50, ...fields });
    Object.defineProperty(event, 'timeStamp', { value: at });
    element.dispatchEvent(event);
  };
  /** Kciuk na drążku wychylonym o (x, y) promienia. */
  const tilt = (x, y, type = 'pointermove') => fire(elements.stick, type, { clientX: 50 + 50 * x, clientY: 50 + 50 * y });
  const hold = (button, seconds, pointerId = 2) => {
    fire(button, 'pointerdown', { pointerId }, 1000);
    fire(button, 'pointerup', { pointerId }, 1000 + 1000 * seconds);
  };
  return { ...elements, pad, sent, aims, fire, tilt, hold, setSelf: (next) => (me = next) };
}

test('drążek: marsz idzie, dopóki jest wychylony, w dwóch prędkościach, a zamiar wysyła tylko zmiana', () => {
  const { stick, sent, fire, tilt } = setup();
  tilt(0, 0, 'pointerdown');
  assert.deepEqual([sent, [...stick.classes]], [[], ['pad__stick--held']], 'leżący kciuk nie prowadzi');
  for (const x of [0.1, 0.2, 0.4, 0.5, 0.8, 3, 0.9]) tilt(x, 0);
  assert.deepEqual(sent, [{ type: 'walk', x: 0.5 }, { type: 'walk', x: 1 }]);
  tilt(-0.7, 0.2);
  fire(stick, 'pointermove', { pointerId: 9, clientX: 100 }); // inny palec nie rusza drążka
  fire(stick, 'pointerup', { pointerId: 9 });
  fire(stick, 'pointerup');
  assert.deepEqual(sent.slice(2), [{ type: 'walk', x: -1 }, { type: 'walk', x: 0 }]);
  assert.equal(stick.classes.size, 0);
  tilt(1, 0); // po puszczeniu ruch palca nic nie znaczy
  assert.equal(sent.length, 4);
  tilt(0, -1, 'pointerdown');
  assert.equal(sent.length, 4, 'wychylenie w górę nie prowadzi w bok');
  tilt(1, 0);
  fire(stick, 'pointercancel');
  assert.deepEqual(sent.at(-1), { type: 'walk', x: 0 }, 'przerwany gest zatrzymuje marsz');
});

test('skok: stuknięcie po przeciwnej stronie środka ciała niż kierunek, z siłą z czasu trzymania', () => {
  const { jumpButton, sent, fire, tilt, hold, setSelf } = setup();
  hold(jumpButton, 0.25);
  assert.equal(sent.length, 1);
  assert.deepEqual([sent[0].type, sent[0].power], ['tap', 0.5]);
  near(sent[0].x, 50, 'bez drążka w górę: punkt pod środkiem');
  near(sent[0].y, -50, 'ćwierć wielkości niżej');

  tilt(1, 0, 'pointerdown');
  hold(jumpButton, 1);
  const side = sent.at(-1);
  assert.equal(side.power, 1);
  assert.ok(side.x < 50 && side.y > -100, 'w prawo i łukiem w górę: palec z lewej, niżej');
  near(Math.hypot(side.x - 50, side.y + 100), 50, 'zawsze w tej samej odległości');
  tilt(0.6, 0.8);
  hold(jumpButton, 0.1);
  assert.ok(sent.at(-1).y > -100, 'drążek w dół nie wbija w platformę');
  tilt(0, 1);
  hold(jumpButton, 0.1);
  near(sent.at(-1).x, 50, 'prosto w dół to skok w miejscu');

  const before = sent.length;
  fire(jumpButton, 'pointerdown', { pointerId: 3 });
  fire(jumpButton, 'pointercancel', { pointerId: 3 });
  setSelf(null);
  hold(jumpButton, 0.2);
  assert.equal(sent.length, before, 'przerwany gest i brak areny nic nie wysyłają');
});

test('szarża: trzymanie wydłuża naciąg i pokazuje linię celowania, puszczenie strzela w stronę drążka albo przeciwnika', () => {
  const { pad, dashButton, sent, aims, fire, tilt, hold } = setup();
  fire(dashButton, 'pointerdown', { pointerId: 2 }, 1000);
  pad.update(1000);
  pad.update(1500);
  near(aims[0].x, 50 - 200 * 0.303, 'na początku najkrótszy naciąg, po stronie dalszej od przeciwnika');
  near(aims[1].x, 50 - 200 * 1.2, 'po pełnym ładowaniu — najdłuższy');
  fire(dashButton, 'pointerup', { pointerId: 2 }, 1500);
  assert.equal(aims.at(-1), null, 'linia celowania znika');
  assert.equal(sent.length, 1);
  assert.equal(sent[0].type, 'dash');
  near(sent[0].x, aims[1].x, 'strzela tam, gdzie pokazywała linia');
  pad.update(1600);
  assert.equal(aims.length, 3, 'bez trzymania nie ma celowania');

  tilt(0, -1, 'pointerdown');
  hold(dashButton, 0.5);
  near(sent.at(-1).x, 50, 'drążek w górę');
  near(sent.at(-1).y, -100 + 200 * 1.2, 'szarża w górę to naciąg w dół');
  fire(dashButton, 'pointerdown', { pointerId: 2 }, 0);
  fire(dashButton, 'pointercancel', { pointerId: 2 }, 100);
  assert.equal(sent.length, 2, 'przerwana szarża przepada');
});

test('obrona trzymana i koniec pada: puszcza marsz i obronę, a potem niczego nie wysyła', () => {
  const { pad, stick, guardButton, jumpButton, sent, fire, tilt, hold } = setup();
  tilt(1, 0, 'pointerdown');
  fire(guardButton, 'pointerdown', { pointerId: 5 });
  assert.equal(guardButton.attributes.get('aria-pressed'), 'true');
  fire(guardButton, 'pointerdown', { pointerId: 6 }); // drugi palec przejmuje przycisk bez nowego zamiaru
  fire(guardButton, 'pointerup', { pointerId: 5 });
  assert.deepEqual(sent, [{ type: 'walk', x: 1 }, { type: 'guard', down: true }]);
  pad.destroy();
  assert.deepEqual(sent.slice(2), [{ type: 'walk', x: 0 }, { type: 'guard', down: false }]);
  tilt(1, 0, 'pointerdown');
  hold(jumpButton, 1);
  hold(guardButton, 1);
  assert.equal(sent.length, 4);
  assert.equal(stick.classes.size, 0);
});
