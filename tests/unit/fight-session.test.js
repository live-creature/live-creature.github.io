import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDrawing } from '../../src/drawing/strokes.js';
import { createGuestFightSession, createHostFightSession } from '../../src/network/fight-session.js';
import { createFakeNetwork } from './session-network.js';

const state = (ready, opponent) => ({ ready, opponent });

function draw(drawing, x = 100) {
  const id = drawing.beginStroke(x, 100);
  drawing.addPoint(id, x + 50, 200);
  drawing.endStroke(id);
}

// Dwie poczekalnie na atrapie sieci. `fits` — czy rysunkiem gościa wolno walczyć (true, false albo wyjątek do rzucenia),
// a z gotowych zawodników host zna tylko pandę; `checked` — ile razy liczył rysunek.
// `host.shown` i `guest.shown` — kolejne stany podane widokowi; `refusals` — ile razy gość dowiedział się o odmowie.
// `openGuest` — nowa strona gościa: nowa sesja i nowe połączenie w miejsce poprzednich.
function setup(t, { attachGuest = true } = {}) {
  t.mock.method(console, 'warn', () => {});
  const net = createFakeNetwork();
  const lobby = { net, fits: true, refusals: 0, checked: 0, guestDrawing: createDrawing() };
  const hostShown = [];
  lobby.host = createHostFightSession({
    guestDrawing: lobby.guestDrawing,
    canEnter({ name, drawing }) {
      if (name !== undefined) return name === 'panda';
      lobby.checked += 1;
      assert.ok(Array.isArray(drawing.strokes), 'migawka, a nie model');
      if (lobby.fits instanceof Error) throw lobby.fits;
      return lobby.fits;
    },
    show: (next) => hostShown.push(next),
  });
  lobby.host.shown = hostShown;
  lobby.detachHost = lobby.host.attach(net.host);
  lobby.openGuest = () => {
    lobby.guest?.destroy();
    const guestShown = [];
    lobby.guest = createGuestFightSession({ show: (next) => guestShown.push(next), onRefused: () => (lobby.refusals += 1) });
    lobby.guest.shown = guestShown;
    if (attachGuest) lobby.detachGuest = lobby.guest.attach(net.guest);
  };
  lobby.openGuest();
  lobby.connect = () => {
    net.connect();
    net.deliver();
  };
  return lobby;
}

const last = (side) => side.shown.at(-1);
const types = (messages) => messages.map(({ type, ready }) => (ready === undefined ? type : `${type}:${ready}`));

test('na początku każdy jest sam i rysuje; połączenie pokazuje drugą stronę, a zerwanie ją zabiera', (t) => {
  const { net, host, guest, connect } = setup(t);
  assert.deepEqual(host.shown, [state(false, 'absent')]);
  assert.deepEqual(guest.shown, [state(false, 'absent')]);
  connect();
  assert.deepEqual(host.shown.slice(1), [state(false, 'drawing')]);
  assert.deepEqual(guest.shown.slice(1), [state(false, 'drawing')]);
  assert.deepEqual(types(net.guest.sent), ['ready:false', 'ready:false'], 'gość podaje swoją gotowość po połączeniu i na wieść, że meczu nie ma');
  assert.deepEqual(types(net.host.sent), ['fight', 'ready:false', 'ready:false'], 'a host mówi, że meczu nie ma (E17-02), i odpowiada swoją');
  net.cut();
  assert.deepEqual(host.shown.slice(2), [state(false, 'absent')]);
  assert.deepEqual(guest.shown.slice(2), [state(false, 'absent')]);
});

test('gotowość i jej cofnięcie widać po drugiej stronie — w obu kierunkach', (t) => {
  const { net, host, guest, connect } = setup(t);
  connect();
  guest.setReady(true);
  net.deliver();
  assert.deepEqual([last(host), last(guest)], [state(false, 'ready'), state(true, 'drawing')]);
  host.setReady(true);
  net.deliver();
  assert.deepEqual([last(host), last(guest)], [state(true, 'ready'), state(true, 'ready')]);
  guest.setReady(false);
  net.deliver();
  assert.deepEqual([last(host), last(guest)], [state(true, 'drawing'), state(false, 'ready')]);
  host.setReady(false);
  net.deliver();
  assert.deepEqual([last(host), last(guest)], [state(false, 'drawing'), state(false, 'drawing')]);
});

test('powtórzone „Gotowy” i odpowiedzi hosta niczego nie wysyłają ani nie pokazują drugi raz', (t) => {
  const { net, host, guest, connect } = setup(t);
  connect();
  guest.setReady(true);
  guest.setReady(true);
  net.deliver();
  const shown = [host.shown.length, guest.shown.length];
  const sent = net.guest.sent.length;
  host.setReady(false);
  guest.setReady(true);
  net.deliver();
  assert.equal(net.guest.sent.length, sent);
  assert.deepEqual([host.shown.length, guest.shown.length], shown);
  assert.deepEqual(types(net.guest.sent), ['ready:false', 'ready:false', 'ready:true']);
});

test('host potwierdza gotowość, zanim ktoś przyjdzie: gość dowiaduje się o niej po połączeniu', (t) => {
  const { net, host, guest, connect } = setup(t);
  host.setReady(true);
  assert.deepEqual(net.host.sent, []);
  connect();
  assert.deepEqual(last(guest), state(false, 'ready'));
  assert.deepEqual(last(host), state(true, 'drawing'));
});

test('zerwanie nie kasuje gotowości: po powrocie obie strony znowu są gotowe', (t) => {
  const { net, host, guest, connect } = setup(t);
  connect();
  guest.setReady(true);
  host.setReady(true);
  net.deliver();
  net.cut();
  assert.deepEqual([last(host), last(guest)], [state(true, 'absent'), state(true, 'absent')]);
  connect();
  assert.deepEqual([last(host), last(guest)], [state(true, 'ready'), state(true, 'ready')]);
});

test('gotowość potwierdzona i cofnięta w przerwie dochodzi po powrocie', (t) => {
  const { net, host, guest, connect } = setup(t);
  connect();
  host.setReady(true);
  net.deliver();
  net.cut();
  guest.setReady(true);
  host.setReady(false);
  connect();
  assert.deepEqual([last(host), last(guest)], [state(false, 'ready'), state(true, 'drawing')]);
});

test('odświeżenie gościa kasuje jego gotowość, także gdy host nie zauważył przerwy; gotowość hosta zostaje', (t) => {
  const lobby = setup(t);
  lobby.connect();
  lobby.guest.setReady(true);
  lobby.host.setReady(true);
  lobby.net.deliver();
  lobby.net.guest.state = 'connecting'; // nowa strona łączy się od nowa, a u hosta przychodzi tylko ponowne powitanie
  lobby.openGuest();
  lobby.net.connect();
  assert.deepEqual(last(lobby.host), state(true, 'drawing'), 'już powitanie znaczy gościa od zera');
  lobby.net.deliver();
  assert.deepEqual([last(lobby.host), last(lobby.guest)], [state(true, 'drawing'), state(false, 'ready')]);
});

test('ekran gościa powstał po połączeniu (wejście kodem): po podpięciu zna stan hosta, a host jego', (t) => {
  const { net, host, guest, connect } = setup(t, { attachGuest: false });
  host.setReady(true);
  connect();
  assert.deepEqual(net.host.sent, [], 'host nie wysyła gotowości gościowi, który nie ma jeszcze ekranu');
  assert.deepEqual(last(host), state(true, 'drawing'));
  guest.attach(net.guest);
  net.deliver();
  assert.deepEqual([last(host), last(guest)], [state(true, 'drawing'), state(false, 'ready')]);
});

test('odmowa: zawodnik gościa nie może walczyć — host go nie przyjmuje, a gość wraca do rysowania', (t) => {
  const lobby = setup(t);
  const { net, host, guest } = lobby;
  lobby.connect();
  lobby.fits = false;
  guest.setReady(true);
  net.deliver();
  assert.deepEqual([last(host), last(guest)], [state(false, 'drawing'), state(false, 'drawing')]);
  assert.equal(host.shown.some(({ opponent }) => opponent === 'ready'), false, 'ani przez chwilę gotowy');
  assert.equal(lobby.refusals, 1);
  assert.deepEqual(types(net.guest.sent), ['ready:false', 'ready:false', 'ready:true', 'ready:false']);
  // Ten sam rysunek zgłoszony drugi raz to dalej odmowa, ale bez liczenia zawodnika od nowa.
  guest.setReady(true);
  net.deliver();
  assert.deepEqual([lobby.refusals, lobby.checked], [2, 1]);
  // Poprawiony zawodnik przechodzi.
  lobby.fits = true;
  draw(lobby.guestDrawing);
  guest.setReady(true);
  net.deliver();
  assert.deepEqual([last(host), last(guest)], [state(false, 'ready'), state(true, 'drawing')]);
  assert.equal(lobby.refusals, 2);
});

test('odmowa, która przyszła po cofnięciu gotowości, nic już gościowi nie mówi', (t) => {
  const lobby = setup(t);
  lobby.connect();
  lobby.fits = false;
  lobby.guest.setReady(true);
  lobby.guest.setReady(false);
  lobby.net.deliver();
  assert.equal(lobby.refusals, 0);
  assert.deepEqual([last(lobby.host), last(lobby.guest)], [state(false, 'drawing'), state(false, 'drawing')]);
});

test('sprawdzenie, które rzuca, to odmowa i ślad w dzienniku, a poczekalnia działa dalej', (t) => {
  const errors = t.mock.method(console, 'error', () => {});
  const lobby = setup(t);
  lobby.connect();
  lobby.fits = new Error('parser się przewrócił');
  lobby.guest.setReady(true);
  lobby.net.deliver();
  assert.equal(lobby.refusals, 1);
  assert.equal(errors.mock.callCount(), 1);
  lobby.host.setReady(true);
  lobby.net.deliver();
  assert.deepEqual(last(lobby.guest), state(false, 'ready'));
});

test('rysunek gościa zmieniony po „Gotowy”: migawkę host sprawdza od nowa, a kreski od razu zabierają gotowość', (t) => {
  const lobby = setup(t);
  const { net, host, guest, guestDrawing } = lobby;
  lobby.connect();
  draw(guestDrawing);
  assert.equal(lobby.checked, 0, 'rysujący gość nie jest sprawdzany przy każdej kresce');
  guest.setReady(true);
  net.deliver();
  assert.equal(lobby.checked, 1);
  guestDrawing.load(guestDrawing.snapshot()); // migawka po rozjeździe
  net.deliver();
  assert.equal(lobby.checked, 2);
  assert.deepEqual([last(host), last(guest)], [state(false, 'ready'), state(true, 'drawing')]);
  lobby.fits = false;
  guestDrawing.load(guestDrawing.snapshot());
  assert.deepEqual(last(host), state(false, 'drawing'));
  net.deliver();
  assert.deepEqual(last(guest), state(false, 'drawing'));
  assert.deepEqual([lobby.refusals, lobby.checked], [1, 3]);
  // Kreska gotowego gościa to setki zdarzeń: żadne nie liczy zawodnika, a odmowa jest jedna.
  lobby.fits = true;
  draw(guestDrawing);
  guest.setReady(true);
  net.deliver();
  assert.deepEqual([last(host), lobby.checked], [state(false, 'ready'), 4]);
  draw(guestDrawing);
  assert.deepEqual(last(host), state(false, 'drawing'));
  net.deliver();
  assert.deepEqual([lobby.refusals, lobby.checked], [2, 4]);
});

test('gotowy zawodnik gościa (E17-05): nazwa idzie z gotowością, także po zerwaniu, a rysunku nikt wtedy nie sprawdza', (t) => {
  const lobby = setup(t);
  const { net, host, guest, guestDrawing, connect } = lobby;
  const fromGuest = () => net.guest.sent.filter(({ type }) => type === 'ready').at(-1);
  lobby.fits = false; // niedokończony rysunek nie przeszkadza
  connect();
  guest.setReady(true, 'panda');
  net.deliver();
  assert.deepEqual(fromGuest(), { type: 'ready', ready: true, fighter: 'panda' });
  assert.deepEqual([last(host), last(guest)], [state(false, 'ready'), state(true, 'drawing')]);
  draw(guestDrawing);
  guestDrawing.load(guestDrawing.snapshot());
  net.deliver();
  assert.deepEqual([last(host), lobby.refusals, lobby.checked], [state(false, 'ready'), 0, 0], 'zmiana rysunku nic nie znaczy');
  net.cut();
  connect();
  assert.deepEqual(fromGuest(), { type: 'ready', ready: true, fighter: 'panda' });
  assert.deepEqual(last(host), state(false, 'ready'));
  guest.setReady(false);
  net.deliver();
  assert.deepEqual(fromGuest(), { type: 'ready', ready: false });
  assert.deepEqual(last(host), state(false, 'drawing'));
  // Bez nazwy liczy się znowu rysunek.
  guest.setReady(true);
  net.deliver();
  assert.deepEqual([fromGuest(), lobby.refusals, lobby.checked], [{ type: 'ready', ready: false }, 1, 1]);
});

test('gotowy zawodnik, którego host nie zna, to odmowa jak przy złym rysunku; własnego wyboru host nie zdradza', (t) => {
  const lobby = setup(t);
  const { net, host, guest, connect } = lobby;
  connect();
  guest.setReady(true, 'unicorn');
  net.deliver();
  assert.deepEqual([last(host), last(guest), lobby.refusals], [state(false, 'drawing'), state(false, 'drawing'), 1]);
  guest.setReady(true, 'panda');
  host.setReady(true);
  net.deliver();
  assert.deepEqual([last(host), last(guest)], [state(true, 'ready'), state(true, 'ready')]);
  assert.ok(net.host.sent.filter(({ type }) => type === 'ready').every((message) => !('fighter' in message)));
});

test('odpięta sieć: przeciwnika nie ma i nic do niej nie wychodzi; następna zaczyna od nowa', (t) => {
  const { net, host, guest, connect, detachHost, detachGuest } = setup(t);
  connect();
  guest.setReady(true);
  net.deliver();
  detachHost();
  detachGuest();
  assert.deepEqual([last(host), last(guest)], [state(false, 'absent'), state(true, 'absent')]);
  const sent = net.host.sent.length + net.guest.sent.length;
  host.setReady(true);
  guest.setReady(false);
  assert.equal(net.host.sent.length + net.guest.sent.length, sent);
  const next = createFakeNetwork();
  host.attach(next.host);
  guest.attach(next.guest);
  next.connect();
  next.deliver();
  assert.deepEqual([last(host), last(guest)], [state(true, 'drawing'), state(false, 'ready')]);
});

test('po destroy: ani zdarzeń, ani wysyłki, ani widoku', (t) => {
  const lobby = setup(t);
  const { net, host, guest, guestDrawing } = lobby;
  lobby.connect();
  guest.setReady(true);
  net.deliver();
  const shown = [host.shown.length, guest.shown.length];
  const sent = [net.host.sent.length, net.guest.sent.length];
  host.destroy();
  guest.destroy();
  host.setReady(true);
  guest.setReady(false);
  host.attach(net.host);
  guest.attach(net.guest);
  net.cut();
  lobby.connect();
  guestDrawing.clear();
  draw(guestDrawing);
  assert.deepEqual([host.shown.length, guest.shown.length], shown);
  assert.deepEqual([net.host.sent.length, net.guest.sent.length], sent);
  assert.equal(lobby.checked, 1);
});
