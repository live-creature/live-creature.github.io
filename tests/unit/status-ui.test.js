import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  NOTICE_ACTIONS,
  STATUS_STATES,
  connectionNotice,
  connectionStatusLabel,
  routeLabel,
  statusLabel,
  stepLabel,
} from '../../src/ui/status-ui.js';
import { t } from '../../src/i18n/i18n.js';

test('droga połączenia słowami (E9-03): bezpośrednio albo przez przekaźnik, z protokołem, gdy jest znany', () => {
  assert.equal(routeLabel({ kind: 'direct', protocol: 'udp' }), 'Direct · UDP');
  assert.equal(routeLabel({ kind: 'relay', protocol: 'tcp' }), 'Relay · TCP');
  assert.equal(routeLabel({ kind: 'relay', protocol: null }), 'Relay');
  assert.equal(routeLabel({ kind: 'direct' }), 'Direct');
});

test('kroki łączenia gościa (E9-03): każdy ma własny napis, inny niż ogólne „Łączę z pokojem…”; nieznany — pusty', () => {
  const labels = ['server', 'answer', 'path', 'greeting'].map(stepLabel);
  assert.equal(new Set(labels).size, 4);
  for (const label of labels) {
    assert.ok(label.length > 0 && label !== statusLabel('guest', 'connecting'), label);
    assert.ok(label.length <= 22, `${label} — dłuższy napis ucina się w pasku gościa przy 360 px`);
  }
  assert.equal(stepLabel('nieznany'), '');
});

test('napis zamiast opisu stanu: krok tylko przy łączeniu, droga tylko po połączeniu i w trybie diagnostycznym', () => {
  const route = { kind: 'relay', protocol: 'udp' };
  assert.equal(connectionStatusLabel({ state: 'connecting', step: 'answer' }), stepLabel('answer'));
  assert.equal(connectionStatusLabel({ state: 'connecting' }), '', 'bez kroku — opis stanu');
  assert.equal(connectionStatusLabel({ state: 'reconnecting', step: 'path' }), '', 'w serii prób zostaje „Łączę ponownie…”');
  assert.equal(connectionStatusLabel({ state: 'connected', route, debug: true }), routeLabel(route));
  assert.equal(connectionStatusLabel({ state: 'connected', route }), '', 'bez trybu diagnostycznego drogi nie widać');
  assert.equal(connectionStatusLabel({ state: 'connected', debug: true }), '', 'droga jeszcze nieznana');
  assert.equal(connectionStatusLabel({ state: 'error', step: 'path', route, debug: true }), '');
});

test('host, który milczy, to inny komunikat niż sieć bez drogi — i oba dają spróbować ponownie', () => {
  const silent = connectionNotice('guest', 'no-answer', ALL_HANDLERS);
  const blocked = connectionNotice('guest', 'p2p-failed', ALL_HANDLERS);
  assert.notEqual(silent.title, blocked.title);
  assert.match(silent.text, /host/i);
  for (const notice of [silent, blocked]) assert.equal(notice.actions[0].label, t(NOTICE_ACTIONS.retry));
});

test('każdy stan ma opis dla hosta i dla gościa', () => {
  assert.deepEqual(STATUS_STATES, ['idle', 'waiting', 'connecting', 'connected', 'reconnecting', 'disconnected', 'error']);
  for (const role of ['host', 'guest']) {
    for (const state of STATUS_STATES) assert.ok(statusLabel(role, state).length > 0);
  }
  assert.equal(statusLabel('guest', 'connected'), 'Connected');
});

test('nieznany stan lub rola to błąd, a nie pusty napis', () => {
  assert.throws(() => statusLabel('host', 'paused'));
  assert.throws(() => statusLabel('host', 'constructor'));
  assert.throws(() => statusLabel('admin', 'idle'));
});

// Kody błędów, które może zgłosić sieć (peer-manager.js i network.js), oraz stan `disconnected`.
const HOST_CODES = ['library', 'unsupported', 'signaling', 'room-code-taken', 'internal'];
const GUEST_CODES = [
  'library',
  'unsupported',
  'signaling',
  'room-not-found',
  'no-answer',
  'p2p-failed',
  'internal',
  'invalid-code',
  'room-busy',
  'protocol',
  'handshake',
  'room-closed',
  'room-gone',
  'disconnected',
];

const ALL_HANDLERS = Object.fromEntries(Object.keys(NOTICE_ACTIONS).map((key) => [key, () => key]));

test('każdy kod błędu ma własny komunikat: co się stało i co zrobić', () => {
  const generic = connectionNotice('guest', 'internal');
  for (const [role, codes] of [['host', HOST_CODES], ['guest', GUEST_CODES]]) {
    for (const code of codes) {
      const notice = connectionNotice(role, code, ALL_HANDLERS);
      assert.ok(notice.title.length > 0 && notice.text.length > 0, `${role}/${code}`);
      if (code !== 'internal') assert.notEqual(notice.text, generic.text, `${role}/${code} ma tylko ogólny komunikat`);
      for (const action of notice.actions) assert.ok(Object.values(NOTICE_ACTIONS).map((key) => t(key)).includes(action.label));
      // Tylko przeglądarka bez WebRTC nie ma wyjścia w tej aplikacji — reszta proponuje co najmniej jedno działanie.
      if (code !== 'unsupported') assert.ok(notice.actions.length > 0, `${role}/${code} bez działania`);
    }
  }
  // Host mówi o pokoju, który nie powstał — gość o połączeniu z pokojem.
  assert.notEqual(connectionNotice('host', 'signaling').title, connectionNotice('guest', 'signaling').title);
});

test('przyciski: tylko działania z obsługą, pierwsze z nich jest główne', () => {
  const calls = [];
  const notice = connectionNotice('guest', 'room-not-found', {
    'change-code': () => calls.push('change-code'),
    reload: () => calls.push('reload'),
  });
  assert.deepEqual(
    notice.actions.map(({ label, primary }) => [label, primary]),
    [['Enter another code', true]],
  );
  notice.actions[0].onSelect();
  assert.deepEqual(calls, ['change-code']);
  assert.deepEqual(connectionNotice('guest', 'room-not-found').actions, []);
  assert.deepEqual(
    connectionNotice('guest', 'room-busy', ALL_HANDLERS).actions.map(({ label, primary }) => [label, primary]),
    [['Try again', true], ['Enter another code', false]],
  );
});

test('nieznany kod dostaje ogólny komunikat zamiast pustego miejsca', () => {
  assert.deepEqual(connectionNotice('guest', 'coś-nowego'), connectionNotice('guest', 'internal'));
  assert.deepEqual(connectionNotice('host', 'toString'), connectionNotice('host', 'internal'));
  assert.throws(() => connectionNotice('admin', 'signaling'));
});
