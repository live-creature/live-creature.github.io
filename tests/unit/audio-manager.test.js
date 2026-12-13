import { test } from 'node:test';
import assert from 'node:assert/strict';
import { audioSupported, createAudioManager } from '../../src/audio/audio-manager.js';
import { APP_CONFIG } from '../../src/config/app-config.js';
import { FakeContext } from './fake-web-audio.js';

const CONFIG = APP_CONFIG.audio;
const DEFAULT_GAIN = CONFIG.defaultVolume ** CONFIG.volumeExponent;

/**
 * Menedżer z atrapą kontekstu i ręcznie sterowaną aktywacją użytkownika.
 * @param {{ active?: boolean | undefined, contextOptions?: object, createContext?: () => object, config?: object }} [options]
 *   active — aktywacja w tej chwili, domyślnie true; jawne undefined — przeglądarka jej nie podaje
 */
function setup(options = {}) {
  const { contextOptions, createContext, config = CONFIG } = options;
  const contexts = [];
  const logs = [];
  let activeNow = 'active' in options ? options.active : true;
  const record = (level) => (context, detail) => logs.push([level, context, detail]);
  const audio = createAudioManager({
    createContext:
      createContext ??
      (() => {
        const created = new FakeContext(contextOptions);
        contexts.push(created);
        return created;
      }),
    activation: () => activeNow,
    config,
    log: { error: record('error'), warn: record('warn'), info: record('info') },
  });
  return {
    audio,
    contexts,
    logs,
    setActive: (value) => {
      activeNow = value;
    },
  };
}

// Głos testowy: zapisuje, z czym go wywołano, i kończy się po `length` sekundach.
function testVoice(calls, length = 0.5) {
  return (context, output, at) => {
    calls.push({ context, output, at });
    return at + length;
  };
}

test('kontekst powstaje dopiero w geście użytkownika, z wyjściem przez głośność do głośników', () => {
  const { audio, contexts, setActive } = setup({ active: false });
  assert.equal(audio.state(), 'locked');
  // Zdarzenie bez aktywacji (np. pointerdown palcem) — kontekst utworzony teraz zostałby wstrzymany.
  assert.equal(audio.unlock(), false);
  assert.equal(contexts.length, 0);

  setActive(true);
  assert.equal(audio.unlock(), true);
  assert.equal(contexts.length, 1);
  assert.equal(audio.state(), 'running');
  const [master] = contexts[0].gains;
  assert.deepEqual(master.outputs, [contexts[0].destination]);
  assert.equal(master.gain.value, DEFAULT_GAIN);

  // Kolejne gesty nie tworzą nowego kontekstu.
  assert.equal(audio.unlock(), true);
  assert.equal(contexts.length, 1);
  assert.equal(contexts[0].resumeCalls, 0);
});

test('poza gestem play() nie tworzy kontekstu ani nie wznawia wstrzymanego — dźwięk zabrzmiałby nie w porę', () => {
  const { audio, contexts, setActive } = setup({ active: false });
  const calls = [];
  assert.equal(audio.play(testVoice(calls)), false);
  assert.equal(contexts.length, 0);

  setActive(true);
  audio.unlock();
  contexts[0].state = 'suspended'; // wstrzymał go system, np. przy połączeniu telefonicznym
  setActive(false);
  assert.equal(audio.state(), 'locked');
  assert.equal(audio.play(testVoice(calls)), false);
  assert.equal(contexts[0].resumeCalls, 0);
  assert.equal(calls.length, 0);

  // Następny gest wznawia kontekst.
  setActive(true);
  assert.equal(audio.unlock(), true);
  assert.equal(contexts[0].resumeCalls, 1);
  assert.equal(audio.state(), 'running');
});

test('w geście play() sam tworzy kontekst, a ruszający jeszcze kontekst gra od razu po starcie (Firefox)', () => {
  const { audio, contexts } = setup({ contextOptions: { state: 'suspended', resumeWorks: false } });
  const calls = [];
  assert.equal(audio.play(testVoice(calls)), true);
  assert.equal(contexts.length, 1);
  assert.equal(contexts[0].resumeCalls, 1);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].at, 0);
});

test('przeglądarka bez informacji o aktywacji: gest próbuje uruchomić dźwięk, ale play() poza nim nie wznawia kontekstu', () => {
  const { audio, contexts } = setup({ active: undefined, contextOptions: { state: 'suspended', resumeWorks: false } });
  assert.equal(audio.unlock(), true);
  assert.equal(contexts[0].resumeCalls, 1);
  assert.equal(audio.state(), 'locked');
  const calls = [];
  assert.equal(audio.play(testVoice(calls)), false);
  assert.equal(calls.length, 0);
  assert.equal(contexts[0].resumeCalls, 1);
});

test('głos gra przez własne wejście połączone z wyjściem i od chwili „teraz”, a po końcu jest odłączany', () => {
  const { audio, contexts } = setup();
  audio.unlock();
  const [context] = contexts;
  const [master] = context.gains;
  const calls = [];
  context.currentTime = 1;
  assert.equal(audio.play(testVoice(calls, 0.5)), true);
  const [{ output, at, context: given }] = calls;
  assert.equal(given, context);
  assert.equal(at, 1);
  assert.deepEqual(output.outputs, [master]);

  context.currentTime = 1.4;
  audio.play(testVoice(calls, 0.5));
  assert.equal(output.disconnected, false, 'głos jeszcze brzmi');
  context.currentTime = 1.5;
  audio.play(testVoice(calls, 0.5));
  assert.equal(output.disconnected, true, 'głos po końcu dźwięku');
  assert.equal(calls[1].output.disconnected, false);
});

test('ten sam klucz wycisza poprzedni głos z tym kluczem; głosy z innym kluczem i bez klucza grają dalej', () => {
  const { audio, contexts } = setup();
  audio.unlock();
  const [context] = contexts;
  const calls = [];
  audio.play(testVoice(calls, 1), { key: 'animate' });
  audio.play(testVoice(calls, 1), { key: 'other' });
  audio.play(testVoice(calls, 1));
  context.currentTime = 0.2;
  assert.equal(audio.play(testVoice(calls, 1), { key: 'animate' }), true);

  const fadeEnd = 0.2 + CONFIG.stopFadeS;
  assert.deepEqual(calls[0].output.gain.events, [['cancel', 0.2], ['set', 1, 0.2], ['linear', 0, fadeEnd]]);
  for (const kept of calls.slice(1)) assert.deepEqual(kept.output.gain.events, []);

  // Wyciszony głos znika z wyjścia po wyciszeniu, a nie dopiero po swoim końcu.
  context.currentTime = fadeEnd;
  audio.play(testVoice(calls, 1), { key: 'other' });
  assert.equal(calls[0].output.disconnected, true);
  assert.equal(calls[1].output.gain.events.at(-1)[1], 0, 'poprzedni „other” ustąpił nowemu');
  assert.equal(calls[3].output.disconnected, false);
});

test('ten sam klucz zaczęty przed chwilą: nowe wyzwolenie przepada, a pierwszy głos gra dalej; bez klucza — każde gra', () => {
  const { audio, contexts } = setup();
  audio.unlock();
  const [context] = contexts;
  const calls = [];
  // Pięć wyzwoleń w jednej chwili (szybkie klikanie) to jeden dźwięk, a nie pięć dodanych do siebie.
  const results = [1, 2, 3, 4, 5].map(() => audio.play(testVoice(calls, 1), { key: 'animate' }));
  assert.deepEqual(results, [true, false, false, false, false]);
  assert.equal(calls.length, 1);

  context.currentTime = CONFIG.retriggerS / 2;
  assert.equal(audio.play(testVoice(calls, 1), { key: 'animate' }), false);
  assert.deepEqual(calls[0].output.gain.events, [], 'pierwszy głos nie jest wyciszany');

  context.currentTime = CONFIG.retriggerS;
  assert.equal(audio.play(testVoice(calls, 1), { key: 'animate' }), true);
  assert.equal(calls[0].output.gain.events.at(-1)[1], 0, 'po przerwie dźwięk zaczyna się od nowa');

  // Inny klucz i głosy bez klucza nie czekają na siebie.
  assert.equal(audio.play(testVoice(calls, 1), { key: 'other' }), true);
  assert.equal(audio.play(testVoice(calls, 1)), true);
  assert.equal(audio.play(testVoice(calls, 1)), true);
});

test('krótki głos z kluczem, który już wybrzmiał, nie blokuje ponownego wyzwolenia', () => {
  const { audio, contexts } = setup();
  audio.unlock();
  const calls = [];
  audio.play(testVoice(calls, CONFIG.retriggerS / 4), { key: 'tick' });
  contexts[0].currentTime = CONFIG.retriggerS / 2;
  assert.equal(audio.play(testVoice(calls, CONFIG.retriggerS / 4), { key: 'tick' }), true);
  assert.equal(calls.length, 2);
});

test('ponad limit głosów ustępuje najstarszy grający głos, a wyciszany nie liczy się do limitu', () => {
  const { audio } = setup({ config: { ...CONFIG, maxVoices: 2 } });
  audio.unlock();
  const calls = [];
  audio.play(testVoice(calls, 5));
  audio.play(testVoice(calls, 5));
  assert.deepEqual(calls[0].output.gain.events, []);
  audio.play(testVoice(calls, 5));
  assert.equal(calls[0].output.gain.events.at(-1)[1], 0);
  assert.deepEqual(calls[1].output.gain.events, []);

  audio.play(testVoice(calls, 5));
  assert.equal(calls[1].output.gain.events.at(-1)[1], 0);
  assert.equal(calls[0].output.gain.events.length, 3, 'wyciszany głos nie jest wyciszany drugi raz');
  assert.deepEqual(calls[2].output.gain.events, []);
  assert.deepEqual(calls[3].output.gain.events, []);
});

test('głośność: przycięta do 0…1, przez krzywą potęgową i płynnie; błędna wartość niczego nie zmienia', () => {
  const { audio, contexts, logs } = setup();
  assert.equal(audio.volume(), CONFIG.defaultVolume);
  // Przed pierwszym gestem głośność czeka na kontekst.
  assert.equal(audio.setVolume(0.5), true);
  audio.unlock();
  const [context] = contexts;
  const [master] = context.gains;
  assert.equal(master.gain.value, 0.5 ** CONFIG.volumeExponent);
  assert.deepEqual(master.gain.events, []);

  context.currentTime = 2;
  assert.equal(audio.setVolume(3), true);
  assert.equal(audio.volume(), 1);
  assert.deepEqual(master.gain.events, [['cancel', 2], ['target', 1, 2, CONFIG.rampTimeConstantS]]);
  assert.equal(audio.setVolume(-1), true);
  assert.equal(audio.volume(), 0);

  for (const wrong of [Number.NaN, Infinity, '0.5', null, undefined]) assert.equal(audio.setVolume(wrong), false);
  assert.equal(audio.volume(), 0);
  assert.equal(master.gain.events.length, 4);
  assert.equal(logs.filter(([level]) => level === 'warn').length, 5);
});

test('wyciszenie: wyjście płynnie do zera i z powrotem do głośności; wyciszony play() niczego nie buduje', () => {
  const { audio, contexts } = setup();
  audio.setMuted(true);
  assert.equal(audio.muted(), true);
  audio.unlock();
  const [context] = contexts;
  const [master] = context.gains;
  assert.equal(master.gain.value, 0, 'wyciszenie sprzed pierwszego gestu');

  const calls = [];
  assert.equal(audio.play(testVoice(calls)), false);
  assert.equal(calls.length, 0);
  assert.equal(context.gains.length, 1, 'bez węzłów głosu');

  context.currentTime = 3;
  audio.setMuted(false);
  assert.deepEqual(master.gain.events.at(-1), ['target', DEFAULT_GAIN, 3, CONFIG.rampTimeConstantS]);
  assert.equal(audio.play(testVoice(calls)), true);
  audio.setMuted(true);
  assert.deepEqual(master.gain.events.at(-1), ['target', 0, 3, CONFIG.rampTimeConstantS]);
  assert.equal(audio.volume(), CONFIG.defaultVolume, 'wyciszenie zostawia głośność');

  // Zerowa głośność to też cisza: play() nie buduje głosu.
  audio.setMuted(false);
  audio.setVolume(0);
  assert.equal(audio.play(testVoice(calls)), false);
  assert.equal(calls.length, 1);
});

test('błąd głosu: wpis w dzienniku i odłączone wejście, a kolejne głosy grają', () => {
  const { audio, contexts, logs } = setup();
  audio.unlock();
  const [context] = contexts;
  context.currentTime = 1;
  const broken = [
    () => {
      throw new Error('zepsuty głos');
    },
    () => Number.NaN,
    () => 0.5, // koniec przed początkiem
    () => undefined,
  ];
  for (const voice of broken) assert.equal(audio.play(voice), false);
  assert.equal(logs.filter(([level]) => level === 'error').length, broken.length);
  const outputs = context.gains.slice(1);
  assert.equal(outputs.length, broken.length);
  assert.ok(outputs.every((output) => output.disconnected));

  const calls = [];
  assert.equal(audio.play(testVoice(calls)), true);
  assert.equal(calls[0].output.disconnected, false);
});

test('bez Web Audio API ekran działa bez dźwięku: bez kolejnych prób i bez błędów w dzienniku', () => {
  let attempts = 0;
  const { audio, logs } = setup({
    createContext: () => {
      attempts += 1;
      return null;
    },
  });
  assert.equal(audio.unlock(), false);
  assert.equal(audio.state(), 'unavailable');
  assert.equal(audio.unlock(), false);
  assert.equal(audio.play(testVoice([])), false);
  assert.equal(attempts, 1);
  assert.deepEqual(logs.map(([level]) => level), ['info']);
  // Ustawienia działają dalej — kontrolki nie muszą wiedzieć, czy dźwięk jest.
  assert.equal(audio.setVolume(0.3), true);
  audio.setMuted(true);
  assert.equal(audio.muted(), true);
});

test('audioSupported: czy jest Web Audio API, bez tworzenia kontekstu — ekran wie przed gestem, czy dać wyciszenie', (t) => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'AudioContext');
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'AudioContext', original);
    else delete globalThis.AudioContext;
  });
  delete globalThis.AudioContext;
  assert.equal(audioSupported(), false);

  let created = 0;
  globalThis.AudioContext = class {
    constructor() {
      created += 1;
    }
  };
  assert.equal(audioSupported(), true);
  assert.equal(created, 0);
});

test('kontekst, którego nie da się zbudować, to brak dźwięku z ostrzeżeniem — utworzony kontekst jest zamykany', () => {
  const thrown = setup({
    createContext: () => {
      throw new Error('brak urządzenia dźwięku');
    },
  });
  assert.equal(thrown.audio.unlock(), false);
  assert.equal(thrown.audio.state(), 'unavailable');
  assert.deepEqual(thrown.logs.map(([level]) => level), ['warn']);

  const half = new FakeContext();
  half.createGain = () => {
    throw new Error('węzeł odmówił');
  };
  const broken = setup({ createContext: () => half });
  assert.equal(broken.audio.unlock(), false);
  assert.equal(broken.audio.state(), 'unavailable');
  assert.equal(half.closeCalls, 1);
});

test('kontekst zamknięty przez przeglądarkę powstaje od nowa przy następnym geście', () => {
  const { audio, contexts } = setup();
  audio.unlock();
  contexts[0].state = 'closed';
  assert.equal(audio.state(), 'locked');
  assert.equal(audio.unlock(), true);
  assert.equal(contexts.length, 2);
  assert.equal(audio.state(), 'running');
  const calls = [];
  assert.equal(audio.play(testVoice(calls)), true);
  assert.equal(calls[0].context, contexts[1]);
});

test('destroy() zamyka kontekst raz, a potem metody są pustymi operacjami', () => {
  const { audio, contexts } = setup();
  audio.unlock();
  audio.destroy();
  assert.equal(contexts[0].closeCalls, 1);
  assert.equal(audio.state(), 'closed');
  assert.equal(audio.unlock(), false);
  assert.equal(audio.play(testVoice([])), false);
  assert.equal(audio.setVolume(0.3), false);
  audio.setMuted(true);
  assert.equal(audio.muted(), false);
  audio.destroy();
  assert.equal(contexts.length, 1);
  assert.equal(contexts[0].closeCalls, 1);

  // Ekran zamknięty przed pierwszym gestem nie ma czego zamykać.
  const early = setup();
  early.audio.destroy();
  assert.equal(early.audio.state(), 'closed');
  assert.equal(early.contexts.length, 0);
});

test('odmowa resume() i close() trafia do dziennika, a nie do nieobsłużonych obietnic', async () => {
  class RefusingContext extends FakeContext {
    resume() {
      this.resumeCalls += 1;
      return Promise.reject(new Error('przeglądarka odmówiła'));
    }
    close() {
      this.closeCalls += 1;
      return Promise.reject(new Error('już zamknięty'));
    }
  }
  const refusing = new RefusingContext({ state: 'suspended' });
  const { audio, logs } = setup({ createContext: () => refusing });
  assert.equal(audio.unlock(), true);
  audio.destroy();
  await new Promise((done) => setImmediate(done));
  assert.deepEqual(
    logs.map(([level, , detail]) => [level, detail.message]),
    [
      ['info', 'przeglądarka odmówiła'],
      ['info', 'już zamknięty'],
    ],
  );
});
