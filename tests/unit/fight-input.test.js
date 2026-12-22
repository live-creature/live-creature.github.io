// Testy wejścia gracza w Pojedynku (E13-05) na udawanych elementach i zdarzeniach: gesty na arenie dają zamiary
// stuknięcia i szarży, przycisk i klawisz obrony — zamiary obrony, a przerwane gesty nie wysyłają niczego.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { APP_CONFIG } from '../../src/config/app-config.js';
import { attachFightInput } from '../../src/ui/fight-input.js';

class FakeElement extends EventTarget {
  captured = new Set();
  style = { touchAction: '', userSelect: 'text' };
  attributes = new Map();
  setPointerCapture(id) {
    this.captured.add(id);
  }
  releasePointerCapture(id) {
    this.captured.delete(id);
  }
  setAttribute(name, value) {
    this.attributes.set(name, value);
  }
  pressed() {
    return this.attributes.get('aria-pressed');
  }
}

/** Zdarzenie z polami wskaźnika albo klawisza; at — chwila na zegarze zdarzeń (ms). */
function event(type, fields = {}, at = 0) {
  const made = Object.assign(new Event(type, { cancelable: true }), { pointerId: 1, button: 0, isPrimary: true, pointerType: 'touch', ...fields });
  Object.defineProperty(made, 'timeStamp', { value: at });
  return made;
}

// Arena: punkt ekranu (x, y) to punkt areny (10x, 10y); siła stuknięcia rośnie liniowo do pełnej po 0,5 s.
function setup(options = {}) {
  const surface = new FakeElement();
  const dashButton = new FakeElement();
  const guardButton = new FakeElement();
  const keyTarget = new EventTarget();
  const sent = [];
  const shown = [];
  let arena = true;
  const input = attachFightInput(surface, {
    toArena: (clientX, clientY) => (arena ? { x: 10 * clientX, y: 10 * clientY } : null),
    send: (intent) => sent.push(intent),
    tapPower: (heldS) => Math.min(1, heldS / 0.5),
    onCharge: (point, since) => shown.push(point === null ? 'charge:end' : `charge:${point.x},${point.y}@${since}`),
    onAim: (point) => shown.push(point === null ? 'aim:end' : `aim:${point.x},${point.y}`),
    dashButton,
    guardButton,
    keyTarget,
    ...options,
  });
  const at = (target) => (type, x, y, fields, time) => target.dispatchEvent(event(type, { clientX: x, clientY: y, ...fields }, time));
  const key = (type, code, fields) => keyTarget.dispatchEvent(event(type, { code, ...fields }));
  return { surface, dashButton, guardButton, keyTarget, sent, shown, input, arena: at(surface), guard: at(guardButton), key, hideArena: () => (arena = false) };
}

const { dash: DASH_KEY, guard: GUARD_KEY } = APP_CONFIG.fightKeys;

test('przytrzymanie i puszczenie na arenie to stuknięcie: siła z czasu, miejsce z puszczenia', () => {
  const { surface, sent, shown, arena } = setup();
  arena('pointerdown', 10, 20, {}, 1000);
  assert.deepEqual([...surface.captured], [1], 'wskaźnik przechwycony');
  arena('pointermove', 12, 21, {}, 1100);
  arena('pointerup', 14, 22, {}, 1250);
  assert.deepEqual(sent, [{ type: 'tap', x: 140, y: 220, power: 0.5 }]);
  assert.deepEqual(shown, ['charge:100,200@1000', 'charge:120,210@1000', 'charge:end']);
  // Szybkie stuknięcie myszą: siła bliska zera; prawy przycisk nie stuka.
  arena('pointerdown', 5, 5, { pointerType: 'mouse' }, 2000);
  arena('pointerup', 5, 5, { pointerType: 'mouse' }, 2005);
  arena('pointerdown', 5, 5, { pointerType: 'mouse', button: 2 }, 2100);
  arena('pointerup', 5, 5, { pointerType: 'mouse', button: 2 }, 2400);
  assert.deepEqual(sent.slice(1), [{ type: 'tap', x: 50, y: 50, power: 0.01 }]);
});

test('uzbrojona szarża: przeciągnięcie to proca, puszczenie wysyła szarżę i rozbraja', () => {
  const { dashButton, sent, shown, input, arena } = setup();
  assert.deepEqual([input.dashArmed(), dashButton.pressed()], [false, 'false']);
  dashButton.dispatchEvent(new Event('click'));
  assert.deepEqual([input.dashArmed(), dashButton.pressed()], [true, 'true']);
  arena('pointerdown', 30, 30, {}, 0);
  arena('pointermove', 20, 32, {}, 300);
  arena('pointerup', 10, 34, {}, 900);
  assert.deepEqual(sent, [{ type: 'dash', x: 100, y: 340 }]);
  assert.deepEqual(shown, ['aim:300,300', 'aim:200,320', 'aim:end']);
  assert.deepEqual([input.dashArmed(), dashButton.pressed()], [false, 'false'], 'jedno uzbrojenie — jeden strzał');
  // Następne przeciągnięcie jest znowu stuknięciem; drugie kliknięcie przycisku rozbraja bez strzału.
  arena('pointerdown', 1, 1, {}, 1000);
  arena('pointerup', 1, 1, {}, 1000);
  assert.equal(sent[1].type, 'tap');
  dashButton.dispatchEvent(new Event('click'));
  dashButton.dispatchEvent(new Event('click'));
  assert.equal(input.dashArmed(), false);
  input.armDash(true);
  input.armDash(true);
  assert.equal(dashButton.pressed(), 'true');
  input.armDash();
  assert.equal(input.dashArmed(), false);
});

test('uzbrojenie w trakcie ładowania nie zmienia stuknięcia, a rozbrojenie w trakcie naciągania kończy celowanie', () => {
  const { sent, shown, input, arena, key } = setup();
  arena('pointerdown', 1, 1, {}, 0);
  key('keydown', DASH_KEY);
  arena('pointerup', 2, 2, {}, 100);
  assert.deepEqual(sent, [{ type: 'tap', x: 20, y: 20, power: 0.2 }]);
  assert.equal(input.dashArmed(), true, 'uzbrojenie czeka na następne przeciągnięcie');
  arena('pointerdown', 5, 5, {}, 200);
  key('keydown', DASH_KEY);
  assert.deepEqual(shown.slice(-2), ['aim:50,50', 'aim:end']);
  arena('pointermove', 9, 9, {}, 300);
  arena('pointerup', 9, 9, {}, 400);
  assert.equal(sent.length, 1, 'palec dokańcza ruch bez skutku');
});

test('obrona: przycisk i klawisz trzymane dają jeden zamiar przy naciśnięciu i jeden przy puszczeniu', () => {
  const { guardButton, sent, guard, key, keyTarget } = setup();
  assert.equal(guardButton.pressed(), 'false');
  guard('pointerdown', 0, 0, { pointerId: 7 });
  assert.deepEqual([...guardButton.captured], [7]);
  assert.deepEqual([sent, guardButton.pressed()], [[{ type: 'guard', down: true }], 'true']);
  guard('pointerdown', 0, 0, { pointerId: 8 }); // drugi palec na przycisku przejmuje go bez nowego zamiaru
  key('keydown', GUARD_KEY);
  key('keydown', GUARD_KEY, { repeat: true });
  guard('pointerup', 0, 0, { pointerId: 8 });
  guard('pointerup', 0, 0, { pointerId: 7 });
  assert.equal(sent.length, 1, 'klawisz nadal trzyma obronę');
  key('keyup', GUARD_KEY);
  assert.deepEqual([sent, guardButton.pressed()], [[{ type: 'guard', down: true }, { type: 'guard', down: false }], 'false']);
  // Przerwany dotyk przycisku i okno bez klawiatury też puszczają obronę.
  guard('pointerdown', 0, 0, { pointerId: 9 });
  guard('pointercancel', 0, 0, { pointerId: 9 });
  key('keydown', GUARD_KEY);
  keyTarget.dispatchEvent(new Event('blur'));
  assert.deepEqual(sent.slice(2).map(({ down }) => down), [true, false, true, false]);
  guard('pointerdown', 0, 0, { pointerId: 10, button: 2 });
  assert.equal(sent.length, 6, 'prawy przycisk myszy nie broni');
});

test('obrona: zgubione puszczenie przycisku naprawia następne naciśnięcie', () => {
  const { guardButton, sent, guard } = setup();
  guard('pointerdown', 0, 0, { pointerId: 1 });
  // Puszczenie nie dochodzi (bez przechwycenia palec zjechał z przycisku); gracz naciska jeszcze raz.
  guard('pointerdown', 0, 0, { pointerId: 2 });
  assert.deepEqual([sent.length, guardButton.pressed()], [1, 'true'], 'obrona nadal wciśnięta, bez drugiego zamiaru');
  guard('pointerup', 0, 0, { pointerId: 2 });
  assert.deepEqual([sent.map(({ down }) => down), guardButton.pressed()], [[true, false], 'false']);
  guard('pointerdown', 0, 0, { pointerId: 3 });
  guard('pointerup', 0, 0, { pointerId: 3 });
  assert.equal(sent.length, 4, 'przycisk działa dalej');
});

test('klawisze: szarża przełącza uzbrojenie; powtórzenia, skróty przeglądarki i pisanie w polu nie są poleceniami', () => {
  const { sent, input, key, keyTarget } = setup();
  key('keydown', DASH_KEY);
  assert.equal(input.dashArmed(), true);
  key('keydown', DASH_KEY, { repeat: true });
  key('keydown', DASH_KEY, { ctrlKey: true });
  key('keydown', DASH_KEY, { metaKey: true });
  key('keydown', DASH_KEY, { altKey: true });
  assert.equal(input.dashArmed(), true);
  key('keyup', DASH_KEY);
  key('keydown', DASH_KEY);
  assert.equal(input.dashArmed(), false);
  // Litera wpisana w pole dochodzi do okna bąbelkowaniem, z polem jako celem zdarzenia.
  for (const target of [{ tagName: 'INPUT' }, { tagName: 'TEXTAREA' }, { tagName: 'SELECT' }, { tagName: 'DIV', isContentEditable: true }]) {
    for (const code of [DASH_KEY, GUARD_KEY]) {
      const typed = event('keydown', { code });
      Object.defineProperty(typed, 'target', { value: target });
      keyTarget.dispatchEvent(typed);
      assert.deepEqual([sent, input.dashArmed()], [[], false], `${code} w polu ${target.tagName}`);
    }
  }
  key('keydown', 'KeyX');
  assert.deepEqual([sent, input.dashArmed()], [[], false]);

  // Bez klawiszy (keys: null) klawiatura nic nie robi.
  const silent = setup({ keys: null });
  silent.key('keydown', DASH_KEY);
  silent.key('keydown', GUARD_KEY);
  assert.deepEqual([silent.sent, silent.input.dashArmed()], [[], false]);
});

test('na arenie liczy się jeden palec; zgubione puszczenie nie blokuje następnego gestu', () => {
  const { sent, shown, arena } = setup();
  arena('pointerdown', 1, 1, { pointerId: 1 }, 0);
  arena('pointerdown', 50, 50, { pointerId: 2, isPrimary: false }, 100);
  arena('pointermove', 60, 60, { pointerId: 2, isPrimary: false }, 150);
  arena('pointerup', 60, 60, { pointerId: 2, isPrimary: false }, 200);
  assert.deepEqual([sent, shown], [[], ['charge:10,10@0']], 'drugi palec nic nie robi');
  // Nowy główny palec, choć stary nie zgłosił puszczenia: stary gest przepada bez zamiaru.
  arena('pointerdown', 3, 3, { pointerId: 5 }, 1000);
  arena('pointerup', 3, 3, { pointerId: 5 }, 1500);
  assert.deepEqual(sent, [{ type: 'tap', x: 30, y: 30, power: 1 }]);
  assert.deepEqual(shown, ['charge:10,10@0', 'charge:end', 'charge:30,30@1000', 'charge:end']);
});

test('przerwany gest niczego nie wysyła; uzbrojona szarża zostaje uzbrojona', () => {
  const { sent, shown, input, arena } = setup();
  arena('pointerdown', 1, 1, {}, 0);
  arena('pointercancel', 0, 0, {}, 50);
  arena('pointerup', 1, 1, {}, 60);
  input.armDash(true);
  arena('pointerdown', 2, 2, {}, 100);
  arena('lostpointercapture', 0, 0, {}, 150);
  arena('pointerup', 2, 2, {}, 160);
  assert.deepEqual(sent, []);
  assert.deepEqual(shown, ['charge:10,10@0', 'charge:end', 'aim:20,20', 'aim:end']);
  assert.equal(input.dashArmed(), true);
  // Po zwykłym puszczeniu przeglądarka zgłasza jeszcze utratę przechwycenia — to już nic nie znaczy.
  arena('pointerdown', 3, 3, {}, 200);
  arena('pointerup', 4, 4, {}, 300);
  arena('lostpointercapture', 0, 0, {}, 301);
  assert.deepEqual(sent, [{ type: 'dash', x: 40, y: 40 }]);
});

test('bez areny gest się nie zaczyna, a gdy zniknie w trakcie — zamiar idzie z ostatniego znanego miejsca', () => {
  const { sent, shown, arena, hideArena } = setup();
  arena('pointerdown', 1, 1, {}, 0);
  arena('pointermove', 2, 2, {}, 10);
  hideArena();
  arena('pointermove', 3, 3, {}, 20);
  arena('pointerup', 4, 4, {}, 500);
  assert.deepEqual(sent, [{ type: 'tap', x: 20, y: 20, power: 1 }]);
  arena('pointerdown', 5, 5, {}, 600);
  arena('pointerup', 5, 5, {}, 700);
  assert.equal(sent.length, 1);
  assert.deepEqual(shown, ['charge:10,10@0', 'charge:20,20@0', 'charge:end']);
});

test('długie przytrzymanie bez menu i gestów przeglądarki: style, menu kontekstowe, dotyk', () => {
  const { surface, guardButton, dashButton } = setup();
  for (const element of [surface, guardButton]) {
    assert.deepEqual([element.style.touchAction, element.style.userSelect], ['none', 'none']);
    const menu = event('contextmenu');
    element.dispatchEvent(menu);
    assert.equal(menu.defaultPrevented, true);
  }
  const touch = event('touchstart');
  surface.dispatchEvent(touch);
  assert.equal(touch.defaultPrevented, true);
  // Przycisk szarży to zwykły przycisk: kliknięcie ma działać także z klawiatury.
  assert.deepEqual([dashButton.style.touchAction, dashButton.style.userSelect], ['', 'text']);
});

test('destroy: odpina wszystko, kończy gest bez zamiaru, puszcza obronę i przywraca style', () => {
  const { surface, guardButton, dashButton, sent, shown, input, arena, guard, key } = setup();
  input.armDash(true);
  arena('pointerdown', 1, 1, {}, 0);
  guard('pointerdown', 0, 0, { pointerId: 7 });
  input.destroy();
  assert.deepEqual(sent, [{ type: 'guard', down: true }, { type: 'guard', down: false }]);
  assert.deepEqual(shown, ['aim:10,10', 'aim:end']);
  assert.deepEqual([input.dashArmed(), dashButton.pressed(), guardButton.pressed()], [false, 'false', 'false']);
  assert.deepEqual([[...surface.captured], [...guardButton.captured]], [[], []]);
  assert.deepEqual([surface.style.touchAction, surface.style.userSelect, guardButton.style.userSelect], ['', 'text', 'text']);
  arena('pointerup', 9, 9, {}, 100);
  arena('pointerdown', 1, 1, {}, 200);
  arena('pointerup', 1, 1, {}, 300);
  guard('pointerdown', 0, 0, { pointerId: 8 });
  key('keydown', DASH_KEY);
  key('keydown', GUARD_KEY);
  dashButton.dispatchEvent(new Event('click'));
  assert.equal(sent.length, 2);
  assert.equal(input.dashArmed(), false);
});

test('przyciski są opcjonalne: sama arena i klawisze też sterują', () => {
  const { sent, input, arena, key } = setup({ dashButton: null, guardButton: null });
  key('keydown', DASH_KEY);
  arena('pointerdown', 1, 1, {}, 0);
  arena('pointerup', 2, 2, {}, 10);
  key('keydown', GUARD_KEY);
  key('keyup', GUARD_KEY);
  assert.deepEqual(sent, [{ type: 'dash', x: 20, y: 20 }, { type: 'guard', down: true }, { type: 'guard', down: false }]);
  input.destroy();
});
