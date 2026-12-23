import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createAudioManager } from '../../src/audio/audio-manager.js';
import { SILENCE, animateVoice, fightVoice, playAnimate, playFight } from '../../src/audio/sounds.js';
import { APP_CONFIG } from '../../src/config/app-config.js';
import { FakeContext, FakeGain } from './fake-web-audio.js';

const { maxVoices, retriggerS, animate, fight } = APP_CONFIG.audio;
const VOICE_PEAK = 1 / maxVoices;
// Krok próbkowania obwiedni: dużo krótszy niż najkrótszy atak tonu, więc szczyt nie umknie między próbkami.
const STEP_S = 0.0005;

// Głos zagrany na atrapie od chwili `at`: jego wyjście, koniec i tony (oscylator z obwiednią, w kolejności tworzenia).
function render(voice, at = 0) {
  const context = new FakeContext();
  context.currentTime = at;
  const output = new FakeGain();
  const end = voice(context, output, at);
  const tones = context.oscillators.map((oscillator) => {
    assert.equal(oscillator.outputs.length, 1, 'oscylator prowadzi tylko do swojej obwiedni');
    return { oscillator, envelope: oscillator.outputs[0] };
  });
  return { output, end, tones };
}

// Największa suma obwiedni brzmiących tonów: oscylator daje najwyżej ±1, więc to górna granica szczytu głosu.
function loudest(tones, from, to) {
  let peak = 0;
  for (let step = 0; from + step * STEP_S <= to; step += 1) {
    const time = from + step * STEP_S;
    let sum = 0;
    for (const { oscillator, envelope } of tones) {
      if (time >= oscillator.startAt && time < oscillator.stopAt) sum += Math.abs(envelope.gain.valueAt(time));
    }
    peak = Math.max(peak, sum);
  }
  return peak;
}

const closeTo = (actual, expected, what) => assert.ok(Math.abs(actual - expected) < 1e-9, `${what}: ${actual} ≠ ${expected}`);

test('ożywienie: krótki dźwięk w granicach głosu — szczyt najwyżej 1 / maxVoices, tony tylko do wyjścia głosu', () => {
  const { output, end, tones } = render(animateVoice);
  assert.ok(tones.length > 1);
  assert.ok(end > 0 && end <= 1, `krótki efekt, a trwa ${end} s`);
  assert.equal(end, Math.max(...tones.map(({ oscillator }) => oscillator.stopAt)), 'koniec głosu to ostatni stop tonu');
  for (const { oscillator, envelope } of tones) {
    assert.ok(oscillator.startAt >= 0 && oscillator.stopAt > oscillator.startAt);
    assert.deepEqual(envelope.outputs, [output], 'obwiednia prowadzi tylko do wyjścia głosu');
  }
  const peak = loudest(tones, 0, end);
  assert.ok(peak <= VOICE_PEAK, `szczyt ${peak.toFixed(4)} ponad ${VOICE_PEAK}`);
  assert.ok(peak >= 0.8 * VOICE_PEAK, `dźwięk ledwo słychać: szczyt ${peak.toFixed(4)}`);
});

test('ożywienie bez trzasków: każdy ton zaczyna się od ciszy i kończy w ciszy', () => {
  const { tones } = render(animateVoice);
  for (const { oscillator, envelope } of tones) {
    assert.equal(envelope.gain.valueAt(oscillator.startAt), 0);
    assert.ok(envelope.gain.valueAt(oscillator.stopAt) <= SILENCE * (1 + 1e-9), 'ton urwany ponad ciszą');
  }
});

test('ożywienie: ciało idzie w górę, a dzwoneczki brzmią jeden po drugim od najniższego, ponad ciałem', () => {
  const [body, ...chimes] = render(animateVoice).tones;
  const pitch = body.oscillator.frequency;
  assert.ok(pitch.valueAt(animate.body.sweepS) >= 2 * pitch.valueAt(0), 'glissando w górę o co najmniej oktawę');
  const starts = chimes.map(({ oscillator }) => oscillator.startAt);
  const notes = chimes.map(({ oscillator }) => oscillator.frequency.valueAt(oscillator.startAt));
  assert.equal(chimes.length, animate.chimes.notesHz.length);
  assert.deepEqual([...starts].sort((a, b) => a - b), starts);
  assert.ok(new Set(starts).size === starts.length, 'dzwoneczki jeden po drugim, nie naraz');
  assert.deepEqual([...notes].sort((a, b) => a - b), notes);
  assert.ok(notes[0] > pitch.valueAt(animate.body.settleS), 'dzwoneczki ponad ciałem');
});

test('ożywienie brzmi tak samo o każdej porze: cały plan dźwięku przesunięty o chwilę startu', () => {
  const early = render(animateVoice, 0);
  const late = render(animateVoice, 7.5);
  closeTo(late.end - 7.5, early.end, 'koniec');
  assert.equal(late.tones.length, early.tones.length);
  early.tones.forEach((tone, index) => {
    const other = late.tones[index];
    assert.equal(other.oscillator.type, tone.oscillator.type);
    closeTo(other.oscillator.startAt - 7.5, tone.oscillator.startAt, `start tonu ${index}`);
    closeTo(other.oscillator.stopAt - 7.5, tone.oscillator.stopAt, `stop tonu ${index}`);
    for (const param of ['frequency', 'gain']) {
      const mine = param === 'frequency' ? tone.oscillator.frequency : tone.envelope.gain;
      const theirs = param === 'frequency' ? other.oscillator.frequency : other.envelope.gain;
      assert.equal(theirs.events.length, mine.events.length);
      mine.events.forEach(([type, value, time], k) => {
        const [otherType, otherValue, otherTime] = theirs.events[k];
        assert.equal(otherType, type);
        assert.equal(otherValue, value);
        closeTo(otherTime - 7.5, time, `${param} tonu ${index}, zmiana ${k}`);
      });
    }
  });
});

test('dźwięki walki (E16-04): krótkie, w granicach głosu, od ciszy do ciszy, bez dwóch takich samych', () => {
  assert.deepEqual(Object.keys(fight), ['tap', 'dash', 'hit', 'parry', 'ko', 'ringout', 'count', 'go']);
  for (const name of Object.keys(fight)) {
    for (const strength of [0, 0.5, 1]) {
      const { output, end, tones } = render(fightVoice(name, strength), 2);
      assert.ok(end > 2 && end <= 3, `${name} trwa ${end - 2} s`);
      assert.equal(end, Math.max(...tones.map(({ oscillator }) => oscillator.stopAt)));
      for (const { oscillator, envelope } of tones) {
        assert.deepEqual(envelope.outputs, [output]);
        assert.equal(envelope.gain.valueAt(oscillator.startAt), 0, name);
        assert.ok(envelope.gain.valueAt(oscillator.stopAt) <= SILENCE * (1 + 1e-9), name);
      }
      const peak = loudest(tones, 2, end);
      assert.ok(peak <= VOICE_PEAK && peak >= 0.1 * VOICE_PEAK, `${name}: szczyt ${peak}`);
    }
  }
  assert.equal(new Set(Object.values(fight).map((tones) => JSON.stringify(tones))).size, Object.keys(fight).length);
  assert.throws(() => fightVoice('toString'), TypeError);
});

test('cios brzmi według siły: mocniejszy jest głośniejszy i niższy, a siła spoza zakresu jest przycinana', () => {
  const [weak, strong, beyond] = [0.1, 1, 7].map((strength) => render(fightVoice('hit', strength)));
  assert.ok(loudest(weak.tones, 0, weak.end) < 0.6 * loudest(strong.tones, 0, strong.end));
  assert.ok(weak.tones[0].oscillator.frequency.valueAt(0) > 1.2 * strong.tones[0].oscillator.frequency.valueAt(0));
  assert.equal(loudest(beyond.tones, 0, beyond.end), loudest(strong.tones, 0, strong.end));
});

test('playFight: ruchy obu zawodników brzmią naraz, a powtórka tego samego ruchu przepada', () => {
  const context = new FakeContext();
  const audio = createAudioManager({ createContext: () => context, activation: () => true, log: { error: assert.fail, warn: assert.fail, info() {} } });
  audio.unlock();
  assert.deepEqual([playFight(audio, 'tap', { from: 0 }), playFight(audio, 'tap', { from: 1 }), playFight(audio, 'tap', { from: 0 }), playFight(audio, 'hit', { strength: 0.5 })], [true, true, false, true]);
  audio.setMuted(true);
  assert.equal(playFight(audio, 'ko'), false);
});

test('playAnimate: seria OŻYW w jednej chwili to jeden dźwięk, a OŻYW po przerwie zaczyna go od nowa', () => {
  const context = new FakeContext();
  const logs = [];
  const audio = createAudioManager({
    createContext: () => context,
    activation: () => true,
    log: { error: (...a) => logs.push(a), warn: (...a) => logs.push(a), info: (...a) => logs.push(a) },
  });
  audio.unlock();
  assert.deepEqual([1, 2, 3, 4, 5].map(() => playAnimate(audio)), [true, false, false, false, false]);
  const perSound = context.oscillators.length;
  assert.equal(perSound, render(animateVoice).tones.length);
  const [, firstOutput] = context.gains; // [0] — wyjście menedżera (głośność), [1] — wejście pierwszego głosu

  context.currentTime = retriggerS;
  assert.equal(playAnimate(audio), true);
  assert.equal(context.oscillators.length, 2 * perSound);
  assert.equal(firstOutput.gain.events.at(-1)[1], 0, 'poprzedni dźwięk ustępuje nowemu');

  audio.setMuted(true);
  context.currentTime = 1;
  assert.equal(playAnimate(audio), false);
  assert.equal(context.oscillators.length, 2 * perSound);
  assert.deepEqual(logs, []);
});
