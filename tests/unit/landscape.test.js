// Pełny ekran z blokadą poziomu (E18-04) na atrapie przeglądarki: kiedy o niego prosić, co oddać na końcu i co, gdy
// przeglądarka odmówi albo odpowie za późno. Prawdziwe przełączenie sprawdza telefon — Edge bez okna go odmawia.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createLandscape } from '../../src/ui/landscape.js';

// Przeglądarka, która zapisuje prośby; odpowiada od razu albo — z `hold` — dopiero po answer().
function browser({ enabled = true, lock = true, refuses = false, hold = false, active = true } = {}) {
  const calls = [];
  const waiting = [];
  const listeners = new Set();
  const show = (element) => {
    page.fullscreenElement = element;
    for (const listener of [...listeners]) listener();
  };
  const reply = (done) => (hold ? new Promise((resolve) => waiting.push(() => resolve(done()))) : Promise.resolve().then(done));
  const page = {
    fullscreenEnabled: enabled,
    fullscreenElement: null,
    documentElement: {
      requestFullscreen(options) {
        calls.push(`wejście ${options.navigationUI}`);
        if (refuses) return Promise.reject(new TypeError('odmowa (test)'));
        return reply(() => show(page.documentElement));
      },
    },
    exitFullscreen() {
      calls.push('wyjście');
      show(null);
      return Promise.resolve();
    },
    addEventListener: (type, listener) => listeners.add(listener),
    removeEventListener: (type, listener) => listeners.delete(listener),
  };
  const orientation = { unlock: () => calls.push('bez blokady') };
  if (lock) {
    orientation.lock = (side) => {
      calls.push(`blokada ${side}`);
      return Promise.resolve();
    };
  }
  return { page, orientation, activation: { isActive: active }, calls, listeners, show, answer: () => waiting.shift()() };
}
const settle = () => new Promise((done) => setTimeout(done));

test('wejście: pełny ekran bez paska nawigacji, potem blokada; koniec zdejmuje oba', async () => {
  const env = browser();
  const landscape = createLandscape(env);
  assert.equal(landscape.canTurn, true);
  await landscape.enter();
  assert.deepEqual(env.calls, ['wejście hide', 'blokada landscape']);
  // Odpowiedź mówi widokowi, że pełny ekran już się kończy — drugie wyjście przeglądarka by odrzuciła.
  assert.equal(landscape.release(), true);
  assert.equal(landscape.release(), false);
  assert.deepEqual(env.calls.slice(2), ['bez blokady', 'wyjście']);
});

test('pełny ekran, który gracz włączył sam, zostaje po końcu — znika tylko blokada', async () => {
  const env = browser();
  env.page.fullscreenElement = env.page.documentElement;
  const landscape = createLandscape(env);
  await landscape.enter();
  assert.equal(landscape.release(), false);
  assert.deepEqual(env.calls, ['blokada landscape', 'bez blokady']);
});

test('gracz skończył pełny ekran i włączył go potem sam: po końcu zostaje, bo nie jest już z prośby', async () => {
  const env = browser();
  const landscape = createLandscape(env);
  await landscape.enter();
  env.show(null);
  env.show(env.page.documentElement);
  assert.equal(landscape.release(), false);
  assert.deepEqual(env.calls.slice(2), ['bez blokady']);
  assert.equal(env.listeners.size, 0, 'nasłuch znika z końcem');
});

test('bez świeżego gestu nie prosi wcale, a przy następnej okazji już tak', async () => {
  const env = browser({ active: false });
  const landscape = createLandscape(env);
  await landscape.enter();
  assert.deepEqual(env.calls, []);
  env.activation.isActive = true;
  await landscape.enter();
  assert.deepEqual(env.calls, ['wejście hide', 'blokada landscape']);
});

test('przeglądarka skończyła pełny ekran sama („Wstecz”): kolejne wejście włącza go od nowa', async () => {
  const env = browser();
  const landscape = createLandscape(env);
  await landscape.enter();
  env.show(null);
  await landscape.enter();
  assert.deepEqual(env.calls.slice(2), ['wejście hide', 'blokada landscape']);
  assert.equal(landscape.release(), true, 'drugi też jest z prośby');
});

test('koniec przed odpowiedzią przeglądarki: spóźniony pełny ekran od razu znika, bez blokady', async () => {
  const env = browser({ hold: true });
  const landscape = createLandscape(env);
  const entering = landscape.enter();
  landscape.enter(); // drugie dotknięcie w trakcie prośby jej nie powtarza
  landscape.release();
  env.answer();
  await entering;
  assert.deepEqual(env.calls, ['wejście hide', 'wyjście']);
  assert.equal(env.page.fullscreenElement, null);
});

test('odmowa i brak wsparcia zostawiają zwykły widok, bez wyjątku i bez wpisu w konsoli', async (t) => {
  const logs = ['warn', 'error'].map((level) => t.mock.method(console, level, () => {}));
  const refusing = browser({ refuses: true });
  const landscape = createLandscape(refusing);
  await landscape.enter();
  landscape.release();
  await settle();
  assert.deepEqual(refusing.calls, ['wejście hide']);

  const phone = browser({ enabled: false }); // Safari na iPhonie
  const plain = createLandscape(phone);
  assert.equal(plain.canTurn, false);
  await plain.enter();
  plain.release();
  assert.deepEqual(phone.calls, []);

  const tablet = browser({ lock: false }); // pełny ekran bez blokady obrotu
  const wide = createLandscape(tablet);
  assert.equal(wide.canTurn, false);
  await wide.enter();
  wide.release();
  assert.deepEqual(tablet.calls, ['wejście hide', 'wyjście']);
  assert.deepEqual(logs.map((log) => log.mock.callCount()), [0, 0]);
});
