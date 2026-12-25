// Testy tekstu wiadomości (E20-09, D-47): każda linia to osobny dymek, długa linia przechodzi w następny w przerwie między
// słowami, a do drugiej osoby nie trafiają śmieci.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { APP_CONFIG } from '../../src/config/app-config.js';
import { cleanSpeech, speechBubbles, speechMs } from '../../src/utils/speech.js';

const { maxLength, bubbleLength, hold } = APP_CONFIG.speech;

test('każda linia to osobny dymek, po kolei — bez pustych linii i zbędnych spacji', () => {
  assert.deepEqual(speechBubbles('Hi!\nHow are you?'), ['Hi!', 'How are you?']);
  assert.deepEqual(speechBubbles('  Hi!  \r\n\r\n\t\n How   are\tyou? \r Bye'), ['Hi!', 'How are you?', 'Bye']);
  assert.deepEqual(speechBubbles('jedna\u2028druga\u2029trzecia'), ['jedna', 'druga', 'trzecia']);
  for (const empty of ['', '   ', '\n\r\n \t\n', '\u200e\u0007']) assert.deepEqual(speechBubbles(empty), [], JSON.stringify(empty));
});

test('znaki, których nie widać, znikają: sterujące i odwracające kierunek pisma; litery, emoji i ich łączniki zostają', () => {
  assert.equal(cleanSpeech('a\u0000b\u001bc\u009dd'), 'abcd');
  assert.equal(cleanSpeech('\u202eodwrócone\u202c \u2067obok\u2069'), 'odwrócone obok');
  const kept = 'Zażółć gęślą jaźń — مرحبا 👩‍🚀 ❤️ <b>&amp;</b>';
  assert.equal(cleanSpeech(kept), kept);
});

test('linia dłuższa niż dymek: podobne kawałki, najchętniej po całym zdaniu, nigdy w środku słowa', () => {
  const sentence = 'This is a rather long line that has to fit in one bubble, please. Is it still readable? I hope it is!';
  const bubbles = speechBubbles(sentence);
  assert.deepEqual(bubbles.join(' '), sentence, 'nic nie ginie');
  assert.equal(bubbles.length, 2);
  assert.match(bubbles[0], /[.?]$/, 'przerwa po zdaniu');

  const words = Array.from({ length: 45 }, (_, i) => `sło${'w'.repeat(i % 7)}o`).join(' ').slice(0, maxLength).trim();
  const parts = speechBubbles(words);
  assert.equal(parts.join(' '), words);
  for (const part of parts) assert.ok(part.length <= bubbleLength, `${part.length} znaków`);
  const shortest = Math.min(...parts.map((part) => part.length));
  assert.ok(shortest > bubbleLength / 3, `najkrótszy kawałek ma ${shortest} znaków — ostatni dymek nie może być resztką`);
});

test('słowo dłuższe niż dymek i ciąg emoji dają się podzielić, a emoji nigdy nie pęka', () => {
  const word = 'a'.repeat(2 * bubbleLength + 5);
  assert.deepEqual(speechBubbles(word).map((part) => part.length), [bubbleLength, bubbleLength, 5]);
  for (const text of ['🎉'.repeat(80), `x${'🎉'.repeat(80)}`, `x${'🎉'.repeat(400)}`]) {
    const parts = speechBubbles(text);
    assert.ok(parts.length > 1);
    for (const part of parts) assert.ok(part.isWellFormed(), JSON.stringify(part.slice(-3)));
  }
});

test('tekst dłuższy niż największa wiadomość jest ucinany, a czyszczenie drugi raz niczego nie zmienia', () => {
  const long = `${'słowo '.repeat(100)}\n${'🎉'.repeat(300)}`;
  const once = cleanSpeech(long);
  assert.ok(once.length <= maxLength && once.length > maxLength - 10, `${once.length}`);
  assert.equal(cleanSpeech(once), once);
  assert.ok(cleanSpeech(`x${'🎉'.repeat(300)}`).isWellFormed());
});

test('dymek wisi tym dłużej, im dłuższy tekst: od najkrótszego czasu do najdłuższego', () => {
  assert.equal(speechMs('Hi!'), hold.minMs);
  assert.equal(speechMs('a'.repeat(bubbleLength)), hold.maxMs);
  let last = 0;
  for (let length = 1; length <= bubbleLength; length += 1) {
    const ms = speechMs('a'.repeat(length));
    assert.ok(ms >= last && ms >= hold.minMs && ms <= hold.maxMs);
    last = ms;
  }
  // Zwykłe czytanie to ok. 25 znaków na sekundę: każdy dymek da się przeczytać dwa razy.
  assert.ok(hold.maxMs >= (2 * 1000 * bubbleLength) / 26);
});
