// Impreza (K-4, E6-04): stworek tańczy w miejscu w stałym takcie — party.tempoBpm z zegara symulacji
// (w E8-04 takt da muzyka). Na każde uderzenie przysiad: głowa szybko schodzi ku ogonowi, który stoi
// jak stopy, i wolniej wraca, a ciało ściska się i odbija — grubość z tego liczy squash & stretch
// (E5-05). Między uderzeniami ciało przechyla się na drugą stronę: na uderzeniu jest w skrajnym
// wychyleniu, a oczy patrzą w stronę wychylenia. Co beatsPerBar uderzeń akcent: głębszy przysiad
// i mocniejszy puls grubości (własny mnożnik trybu, K-4). Falowanie i oddech przyciszone, żeby takt
// czytał się wyraźnie.
// Na wspólnym ciele (E12-05) taniec to dwie prośby do fizyki. Wychylenie: zadany przechył, do którego całe ciało
// prowadzi równowaga (place.lean), więc stworek przechyla się na nogach. Przysiad: ściśnięcie wzdłuż osi po zadanym
// torze (animation/squeeze.js), więc najniższy punkt wypada na uderzeniu przy każdym rozkładzie tuszu. Postać stojąca
// szeroko nie przechyli się cała bez oderwania nogi, więc do tego wychyla się sam tułów, od bioder w górę (E12-06).
// Taniec rozkręca się od zera przez startBeats uderzeń. W powietrzu stworek nie tańczy: rzucony szturchnięciem
// najpierw ląduje, a potem tańczy dalej w nowym miejscu, w tym samym takcie (odruchy wygrywają, K-4).
// Bez alokacji w kroku (§4.4), bez DOM (D-16); parametry w grupie party, siły ciała z grup play i body (§4.5).

import { createBow, createSqueeze } from '../squeeze.js';

/** @type {import('../behavior-manager.js').Behavior} */
export const PARTY = Object.freeze({
  name: 'party',
  create(body, config) {
    const { chain, axis, place } = body;
    const { count, positions } = chain;
    const { normX, normY } = axis;
    const settings = config.party;
    const squeeze = createSqueeze(body, config);
    const bow = createBow(body, config);
    const unit = axis.length;
    const beatS = 60 / settings.tempoBpm;
    // Wychylenie: pół okresu na uderzenie, więc strona zmienia się co uderzenie.
    const omega = Math.PI / beatS;
    const dipDepth = settings.dipAxes * unit;
    const leanAngle = settings.leanAxes; // wychylenie głowy w osiach ciała to kąt w radianach
    const leanDepth = settings.leanAxes * unit;
    const tail = 2 * (count - 1);
    const gazeReach = settings.gazeAxes * unit;
    // Przysiad: zejście w ostatniej części uderzenia (fall), powrót w pozostałej (rise).
    const fall = settings.dipFraction;
    const rise = 1 - fall;
    const startS = settings.startBeats * beatS;
    // Mięśnie osiągają zadany obrót z opóźnieniem (body.balanceResponse): chudy stworek spóźnia się o całe, szeroko
    // stojący prawie wcale. O przechył tryb prosi więc o połowę wcześniej — rozrzut między postaciami jest wtedy najmniejszy.
    const lead = (0.5 * config.body.balanceResponse) / beatS;
    const girth = new Float64Array(count).fill(1);

    let beat = 0; // numer uderzenia od wejścia w tryb
    let phase = 0; // faza w uderzeniu 0…1: 0 — uderzenie, najniższy punkt przysiadu
    let side = 1; // strona, ku której ciało przechyla się w tym uderzeniu: ±1 wzdłuż axis.norm
    let elapsed = 0; // czas od wejścia w tryb (s) — rozkręcanie
    // Ile zadanego wychylenia dokłada tułów: od ostatniego uderzenia do następnego przechodzi gładko między tymi wartościami.
    let bowFrom = 0;
    let bowTo = 0;
    let lastAside = NaN; // gdzie była głowa na poprzednim uderzeniu

    function accentOf(n) {
      return n % settings.beatsPerBar === 0 ? settings.accent : 1;
    }

    /**
     * Uderzenie: porównuje prawdziwe wychylenie (pół drogi głowy od poprzedniego uderzenia, względem stóp) z zadanym
     * i poprawia udział tułowia. Chudy stworek przechyla się cały i tułów mu nie pomaga, a czworonóg wychyla się prawie
     * samym tułowiem — żadna stała nie pasowała do obu (pomiar E12-06: od 0,3 do 2,5 zadanego).
     */
    function learnBow(e) {
      const aside = (positions[0] - positions[tail]) * normX + (positions[1] - positions[tail + 1]) * normY;
      const swing = (side * (lastAside - aside)) / (2 * leanDepth * e);
      lastAside = aside;
      bowFrom = bowTo;
      if (e > 0.5 && Number.isFinite(swing)) {
        bowTo = Math.min(settings.bowMost, Math.max(0, bowTo + settings.bowLearn * (1 - swing)));
      }
    }

    const self = {
      sway: settings.sway,
      breath: settings.breath,
      girth,
      enter() {
        beat = 0;
        phase = 0;
        side = 1;
        elapsed = 0;
        bowFrom = 0;
        bowTo = 0;
        lastAside = NaN;
        girth.fill(1);
      },
      update(dt, weight) {
        if (!(dt > 0)) return;
        elapsed += dt;
        phase += dt / beatS;
        let struck = false;
        if (phase >= 1) {
          const passed = Math.floor(phase);
          phase -= passed;
          beat += passed;
          if (passed % 2 === 1) side = -side;
          struck = true;
        }
        // Rozkręcanie e (smootherstep): na początku zero, z zerową prędkością i przyspieszeniem — tor
        // e·y zaczyna się w pozie spoczynkowej. Pochodne po czasie, bo wchodzą do toru.
        let e = 1;
        let e1 = 0;
        let e2 = 0;
        if (elapsed < startS) {
          const x = elapsed / startS;
          e = x * x * x * (10 - 15 * x + 6 * x * x);
          e1 = (30 * x * x * (1 - x) * (1 - x)) / startS;
          e2 = (60 * x * (1 - x) * (1 - 2 * x)) / (startS * startS);
        }
        // Przysiad g: 1 na uderzeniu, 0 na szczycie (faza rise) — dwa kawałki kosinusa, gładkie na
        // złączach. Zejście prowadzi do następnego uderzenia, więc ma jego akcent; na szczycie g = 0,
        // więc zmiana akcentu nie robi skoku.
        let g;
        let g1;
        let g2;
        let accent;
        if (phase < rise) {
          const u = Math.PI * (phase / rise);
          const rate = Math.PI / (rise * beatS);
          g = 0.5 + 0.5 * Math.cos(u);
          g1 = -0.5 * rate * Math.sin(u);
          g2 = -0.5 * rate * rate * Math.cos(u);
          accent = accentOf(beat);
        } else {
          const u = Math.PI * ((phase - rise) / fall);
          const rate = Math.PI / (fall * beatS);
          g = 0.5 - 0.5 * Math.cos(u);
          g1 = 0.5 * rate * Math.sin(u);
          g2 = 0.5 * rate * rate * Math.cos(u);
          accent = accentOf(beat + 1);
        }
        const dip = dipDepth * accent;
        const d0 = dip * g * e;
        const d1 = dip * (g1 * e + g * e1);
        const d2 = dip * (g2 * e + 2 * g1 * e1 + g * e2);
        // Wychylenie t: −side·cos(πφ) — skrajne na uderzeniach, przez środek w połowie uderzenia. Przechył w stronę
        // normalnej osi to obrót od głowy do ogona, stąd znak.
        const tilt = -side * Math.cos(Math.PI * phase);
        const l0 = -side * leanAngle * Math.cos(Math.PI * (phase + lead));
        const l1 = side * leanAngle * omega * Math.sin(Math.PI * (phase + lead));
        place.lean(-weight * l0 * e, -weight * (l1 * e + l0 * e1));
        if (!place.standing()) lastAside = NaN; // po skoku i rzucie porównanie zaczyna się od nowa
        else {
          squeeze(weight * d0, weight * d1, weight * d2, dt);
          if (struck) learnBow(e);
          // Tułów wychyla się w tę samą stronę i w tym samym rytmie co całe ciało, po torze t·e.
          const t1 = side * omega * Math.sin(Math.PI * phase);
          const swing = weight * leanDepth * (bowFrom + (bowTo - bowFrom) * phase);
          bow(swing * tilt * e, swing * (t1 * e + tilt * e1), swing * (-omega * omega * tilt * e + 2 * t1 * e1 + tilt * e2), dt);
        }
        girth.fill(1 + settings.puff * accent * g * e);
        // Wzrok w stronę wychylenia: punkt z boku głowy, tym dalej, im mocniej ciało jest przechylone.
        const look = gazeReach * tilt * e;
        body.lookAt(positions[0] + normX * look, positions[1] + normY * look);
      },
      exit() {},
    };

    return self;
  },
});
