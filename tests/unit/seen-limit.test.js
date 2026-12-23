// Granica chwili podanej przez gościa (E17-04): ile wolno się cofnąć przy znanym opóźnieniu i gdy świat stał.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSeenLimit } from '../../src/network/seen-limit.js';

// Świat idzie razem z zegarem hosta, a stoi w podanym odcinku [od, do] ms; chwila co 10 ms.
function recorded({ until = 2000, still = [Infinity, Infinity] } = {}) {
  const limit = createSeenLimit(100);
  for (let at = 0; at <= until; at += 10) limit.record(at, (at - Math.max(0, Math.min(at, still[1]) - still[0])) / 1000);
  return limit;
}

test('chwila w granicy opóźnienia i tolerancji przechodzi bez zmian, a dawniejsza liczy się jak granica', () => {
  const limit = recorded();
  assert.equal(limit.apply(1.95, 2000, 50), 1.95);
  assert.equal(limit.apply(1.85, 2000, 50), 1.85, 'dokładnie na granicy');
  assert.equal(limit.apply(1.8, 2000, 50), 1.85);
  assert.equal(limit.apply(0, 2000, 50), 1.85);
  assert.equal(limit.apply(1.8, 2000, 300), 1.8, 'wolniejsze łącze pozwala na dawniejszą');
  assert.equal(limit.apply(5, 2000, 50), 5, 'chwilę z przyszłości ogranicza walka');
});

test('granica liczy się czasem hosta: postój świata po ciosie nie pozwala cofnąć się dalej', () => {
  const limit = recorded({ still: [1700, 1900] });
  // 150 ms wstecz świat stał na 1,7 s, a samo odjęcie od czasu świata (1,8 s) dałoby 1,65.
  assert.equal(limit.apply(1.6, 2000, 50), 1.7);
});

test('bez pomiaru i bez zapisanych chwil granicy nie ma, a zapomniana jest dawniejsza niż najstarsza zapisana', () => {
  assert.equal(recorded().apply(0.2, 2000, Infinity), 0.2);
  assert.equal(createSeenLimit(100).apply(0.2, 2000, 0), 0.2);
  assert.equal(recorded({ until: 10000 }).apply(0.2, 10000, 5000), 0.2);
});

test('ta sama i cofnięta chwila hosta nie dopisuje się drugi raz', () => {
  const limit = createSeenLimit(100);
  limit.record(1000, 1);
  limit.record(1000, 9);
  limit.record(900, 9);
  assert.equal(limit.apply(0, 2000, 0), 1);
});
