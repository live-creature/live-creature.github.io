// Atrapa Web Audio dla testów dźwięku (bez przeglądarki, D-16): tylko to, czego używają menedżer dźwięku i głosy.
// Węzły pamiętają połączenia, parametry — zaplanowane zmiany, a valueAt() liczy z nich wartość w danej chwili tak jak
// przeglądarka (zmiana skokowa, rampa liniowa i wykładnicza). Atrapa odrzuca to, czego przeglądarka nie przyjmie
// albo co zagrałaby inaczej, niż wygląda w kodzie: rampę wykładniczą do zera i od zera, drugi start oscylatora.

export class FakeParam {
  constructor(value) {
    this.value = value;
    this.events = [];
  }
  cancelScheduledValues(time) {
    this.events.push(['cancel', time]);
  }
  setValueAtTime(value, time) {
    this.events.push(['set', value, time]);
  }
  linearRampToValueAtTime(value, time) {
    this.events.push(['linear', value, time]);
  }
  exponentialRampToValueAtTime(value, time) {
    if (value === 0 || !Number.isFinite(value)) throw new RangeError(`rampa wykładnicza do ${value}`);
    this.events.push(['exponential', value, time]);
  }
  setTargetAtTime(value, time, constant) {
    this.events.push(['target', value, time, constant]);
  }

  /** Wartość w chwili `time` z zaplanowanych zmian; obsługuje zmiany skokowe i rampy — tego używają głosy. */
  valueAt(time) {
    // Przeglądarka układa zdarzenia według czasu, a równoczesne — w kolejności planowania.
    const events = this.events.map((event, order) => ({ event, order }));
    events.sort((a, b) => a.event[2] - b.event[2] || a.order - b.order);
    let value = this.value;
    let previous = null;
    for (const { event } of events) {
      const [type, target, at] = event;
      if (type !== 'set' && type !== 'linear' && type !== 'exponential') {
        throw new Error(`valueAt: nieobsługiwane zdarzenie ${type}`);
      }
      if (at > time) {
        if (!previous || type === 'set') return value;
        const progress = (time - previous.at) / (at - previous.at);
        if (type === 'linear') return previous.value + (target - previous.value) * progress;
        // Od zera rampa wykładnicza w przeglądarce stoi w miejscu (cisza do końca rampy).
        if (previous.value === 0) throw new Error(`rampa wykładnicza od zera w chwili ${previous.at}`);
        return previous.value * (target / previous.value) ** progress;
      }
      value = target;
      previous = { at, value: target };
    }
    return value;
  }
}

export class FakeNode {
  constructor() {
    this.outputs = [];
    this.disconnected = false;
  }
  connect(node) {
    this.outputs.push(node);
    return node;
  }
  disconnect() {
    this.outputs = [];
    this.disconnected = true;
  }
}

export class FakeGain extends FakeNode {
  constructor() {
    super();
    this.gain = new FakeParam(1);
  }
}

export class FakeOscillator extends FakeNode {
  constructor() {
    super();
    this.type = 'sine';
    this.frequency = new FakeParam(440);
    this.startAt = null;
    this.stopAt = null;
  }
  start(time = 0) {
    if (this.startAt !== null) throw new Error('oscylator uruchomiony drugi raz');
    this.startAt = time;
  }
  stop(time = 0) {
    if (this.startAt === null) throw new Error('stop oscylatora przed startem');
    this.stopAt = time;
  }
}

/**
 * Kontekst. state — stan po utworzeniu: Chrome tworzy kontekst w geście od razu działający, Firefox wstrzymany
 * i uruchamia go po chwili; resumeWorks: false — resume() czeka (kontekst ruszy później albo wcale).
 */
export class FakeContext {
  constructor({ state = 'running', resumeWorks = true } = {}) {
    this.state = state;
    this.resumeWorks = resumeWorks;
    this.currentTime = 0;
    this.destination = new FakeNode();
    this.gains = [];
    this.oscillators = [];
    this.resumeCalls = 0;
    this.closeCalls = 0;
  }
  createGain() {
    const node = new FakeGain();
    this.gains.push(node);
    return node;
  }
  createOscillator() {
    const node = new FakeOscillator();
    this.oscillators.push(node);
    return node;
  }
  resume() {
    this.resumeCalls += 1;
    if (this.resumeWorks) this.state = 'running';
    return Promise.resolve();
  }
  close() {
    this.closeCalls += 1;
    this.state = 'closed';
    return Promise.resolve();
  }
}
