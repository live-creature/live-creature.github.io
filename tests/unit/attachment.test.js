import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createAttachment, trySend } from '../../src/network/attachment.js';

// Sieć, która tylko rozsyła zdarzenia i liczy słuchaczy.
function createNetwork() {
  const listeners = new Set();
  return {
    listeners,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    emit: (event) => [...listeners].forEach((listener) => listener(event)),
  };
}

test('trySend: mówi, czy wiadomość poszła, a wyjątek kodera zostawia w dzienniku zamiast przerywać stronę', (t) => {
  const errors = t.mock.method(console, 'error', () => {});
  assert.equal(trySend(() => true), true);
  assert.equal(trySend(() => false), false);
  assert.equal(trySend(() => undefined), false, 'bez podpiętej sieci');
  assert.equal(errors.mock.callCount(), 0);
  assert.equal(trySend(() => {
    throw new TypeError('zła wiadomość testu podpięcia');
  }), false);
  assert.equal(errors.mock.callCount(), 1);
});

test('nowa sieć zastępuje poprzednią: zdarzenia idą tylko z niej, a stara nie ma już słuchacza', () => {
  const seen = [];
  const attachment = createAttachment((event) => seen.push(event));
  const [first, second] = [createNetwork(), createNetwork()];
  assert.equal(attachment.current, null);
  attachment.attach(first);
  first.emit('a');
  attachment.attach(second);
  assert.equal(attachment.current, second);
  assert.equal(first.listeners.size, 0);
  first.emit('b');
  second.emit('c');
  assert.deepEqual(seen, ['a', 'c']);
});

test('spóźnione odpięcie starej sieci niczego nie rusza — także gdy ta sama sieć jest podpięta drugi raz', () => {
  const seen = [];
  const attachment = createAttachment((event) => seen.push(event));
  const network = createNetwork();
  const detachFirst = attachment.attach(network);
  const detachSecond = attachment.attach(network);
  assert.equal(detachFirst(), false);
  network.emit('a');
  assert.deepEqual(seen, ['a']);
  assert.equal(detachSecond(), true);
  assert.equal(detachSecond(), false, 'drugie wywołanie');
  assert.equal(attachment.current, null);
  assert.equal(network.listeners.size, 0);
  attachment.attach(network);
  attachment.release();
  assert.equal(attachment.current, null);
  assert.equal(network.listeners.size, 0);
});
