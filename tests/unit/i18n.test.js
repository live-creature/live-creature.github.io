import { test } from 'node:test';
import assert from 'node:assert/strict';
import { t } from '../../src/i18n/i18n.js';

// Wpisy dziennika z czasu wywołania: logger pisze do console.warn, więc test podmienia ją na chwilę.
function captureWarnings(run) {
  const original = console.warn;
  const warnings = [];
  console.warn = (...args) => warnings.push(args.join(' '));
  try {
    return { result: run(), warnings };
  } finally {
    console.warn = original;
  }
}

test('t() oddaje napis ze słownika', () => {
  assert.equal(t('room.copy'), 'Copy');
  assert.equal(t('status.guest.connected'), 'Connected');
});

test('wstawki {nazwa} wypełniają podane wartości, a wstawka bez wartości zostaje widoczna', () => {
  const label = t('room.qrLabel', { code: 'K7QM' });
  assert.ok(label.includes('K7QM') && !label.includes('{code}'), label);
  assert.ok(t('room.qrLabel').includes('{code}'), 'bez wartości — wstawka dosłownie');
  assert.ok(t('room.qrLabel', { other: 'x' }).includes('{code}'));
  // Wartość nie jest rozwijana drugi raz: tekst wartości trafia na ekran tak, jak przyszedł.
  assert.ok(t('room.qrLabel', { code: '{code}' }).includes('{code}'));
  assert.equal(t('host.hostSteers', { animate: 'GO' }).startsWith('Click the creature'), true);
  assert.ok(t('host.hostSteers', { animate: 'GO' }).includes('GO swaps'));
});

test('brakujący klucz: sam klucz na ekranie i wpis w dzienniku — także dla nazw z prototypu obiektu', () => {
  const { result, warnings } = captureWarnings(() => t('no.such.key'));
  assert.equal(result, 'no.such.key');
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /no\.such\.key/);
  for (const key of ['toString', 'constructor', '__proto__']) {
    const { result: shown } = captureWarnings(() => t(key));
    assert.equal(shown, key);
  }
});
