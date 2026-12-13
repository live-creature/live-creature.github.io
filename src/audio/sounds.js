// Dźwięki aplikacji (E8-02): głosy dla menedżera dźwięku (audio-manager.js), syntezowane na wbudowanych węzłach
// Web Audio — bez plików do pobrania i bez workletów, które omijają mapę importów (§3.1). Przepis każdego dźwięku
// stoi w APP_CONFIG.audio. Głos ma szczyt najwyżej 1 / maxVoices pełnej skali, więc menedżer nie przesteruje wyjścia,
// a każdy ton zaczyna się i kończy w ciszy, więc start i stop oscylatorów nie trzaskają. Bez losowości: dźwięk brzmi
// zawsze tak samo i łatwo go rozpoznać. Bez DOM i bez efektów ubocznych przy imporcie (§4.1).

import { APP_CONFIG } from '../config/app-config.js';

const { maxVoices, animate } = APP_CONFIG.audio;

// Szczyt głosu: tyle głosów naraz menedżer dźwięku gra bez przesterowania (APP_CONFIG.audio.maxVoices).
const VOICE_PEAK = 1 / maxVoices;

/**
 * Poziom końca obwiedni: rampa wykładnicza nie dochodzi do zera, a 0,0001 (−80 dB) jest już niesłyszalne —
 * oscylator zatrzymany na tym poziomie nie trzaska.
 */
export const SILENCE = 0.0001;

// Jeden ton: oscylator przez własną obwiednię do wyjścia głosu, od `start` do `stop` (czas kontekstu, s). `pitch`
// planuje częstotliwość, `level` — głośność od zera w chwili `start`. Zwraca chwilę zatrzymania.
function tone(context, output, { wave, start, stop, pitch, level }) {
  const oscillator = context.createOscillator();
  oscillator.type = wave;
  pitch(oscillator.frequency);
  const envelope = context.createGain();
  envelope.gain.setValueAtTime(0, start);
  level(envelope.gain);
  oscillator.connect(envelope);
  envelope.connect(output);
  oscillator.start(start);
  oscillator.stop(stop);
  return stop;
}

/**
 * Ożywienie (głos menedżera dźwięku): miękkie „bwiip” w górę — budzenie się — i trzy dzwoneczki akordu durowego
 * jeden po drugim (przepis: APP_CONFIG.audio.animate).
 * @type {import('./audio-manager.js').Voice}
 */
export function animateVoice(context, output, at) {
  const { body, chimes } = animate;
  const bodyPeak = body.level * VOICE_PEAK;
  let end = tone(context, output, {
    wave: body.wave,
    start: at,
    stop: at + body.endS,
    pitch: (frequency) => {
      frequency.setValueAtTime(body.fromHz, at);
      frequency.exponentialRampToValueAtTime(body.peakHz, at + body.sweepS);
      frequency.exponentialRampToValueAtTime(body.settleHz, at + body.settleS);
    },
    level: (gain) => {
      gain.linearRampToValueAtTime(bodyPeak, at + body.attackS);
      gain.setValueAtTime(bodyPeak, at + body.holdS);
      gain.exponentialRampToValueAtTime(SILENCE, at + body.endS);
    },
  });
  const chimePeak = chimes.level * VOICE_PEAK;
  chimes.notesHz.forEach((hz, index) => {
    const start = at + chimes.startS + index * chimes.stepS;
    const stop = start + chimes.attackS + chimes.decayS;
    const chimeEnd = tone(context, output, {
      wave: chimes.wave,
      start,
      stop,
      pitch: (frequency) => frequency.setValueAtTime(hz, start),
      level: (gain) => {
        gain.linearRampToValueAtTime(chimePeak, start + chimes.attackS);
        gain.exponentialRampToValueAtTime(SILENCE, stop);
      },
    });
    end = Math.max(end, chimeEnd);
  });
  return end;
}

/**
 * Dźwięk ożywienia: OŻYW u hosta, nowy stworek w lustrze u gościa (D-17). Wspólny klucz sprawia, że kolejne
 * ożywienie zaczyna dźwięk od nowa, zamiast nakładać go na poprzedni, a seria w jednej chwili daje jeden dźwięk.
 * @param {ReturnType<typeof import('./audio-manager.js').createAudioManager>} audio
 * @returns {boolean} czy zabrzmiał
 */
export function playAnimate(audio) {
  return audio.play(animateVoice, { key: 'animate' });
}
