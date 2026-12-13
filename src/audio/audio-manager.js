// Menedżer dźwięku (E8-01): AudioContext ekranu, głośność i wyciszenie oraz odtwarzanie syntezowanych głosów.
// Przeglądarka uruchamia dźwięk dopiero po geście użytkownika (zasady autoodtwarzania): kontekst utworzony bez gestu
// zostaje wstrzymany i zostawia w konsoli ostrzeżenie. Dlatego kontekst powstaje dopiero w unlock(), które strona woła
// w obsłudze gestu (UNLOCK_EVENTS), i tylko wtedy, gdy przeglądarka potwierdza aktywację użytkownika. Dźwięki powstają
// z wbudowanych węzłów Web Audio — bez plików, workletów i workerów, które omijają mapę importów z wersją wdrożenia
// (§3.1). Moduł nie zna roli strony ani sieci (§3.3, D-17), nie dotyka DOM i nic nie robi przy imporcie (§4.1):
// kontekst tworzy wstrzykiwana fabryka, w testach atrapa.

import { APP_CONFIG } from '../config/app-config.js';
import { logger } from '../utils/logger.js';

/**
 * Zdarzenia, które przeglądarka uznaje za aktywację użytkownika (HTML: activation triggering input events) — po jednym
 * na każdy rodzaj wejścia: wciśnięcie klawisza, wciśnięcie myszy i puszczenie palca albo pióra (dotyk aktywuje dopiero
 * przy puszczeniu; touchend — dla przeglądarek, w których nie robi tego pointerup). W obsłudze każdego z nich strona
 * woła unlock(); zdarzenie bez aktywacji (np. pointerdown palcem) unlock() pomija.
 */
export const UNLOCK_EVENTS = Object.freeze(['keydown', 'pointerdown', 'pointerup', 'touchend']);

/**
 * Głos: jeden dźwięk z wbudowanych węzłów Web Audio (oscylatory, filtry, obwiednie wzmocnienia). Łączy swoje węzły
 * tylko z `output`, uruchamia je od chwili `at` i sam planuje ich zatrzymanie.
 * @callback Voice
 * @param {BaseAudioContext} context
 * @param {AudioNode} output wejście głosu: menedżer prowadzi je przez głośność do głośników i nim wycisza głos
 * @param {number} at chwila startu w czasie kontekstu (s)
 * @returns {number} chwila końca dźwięku w czasie kontekstu (s) — po niej menedżer odłącza głos
 */

/**
 * Menedżer dźwięku jednego ekranu. Kontekst powstaje w pierwszym geście użytkownika i żyje do destroy().
 * @param {{
 *   createContext?: () => AudioContext | null,
 *   activation?: () => boolean | undefined,
 *   config?: typeof APP_CONFIG.audio,
 *   log?: Pick<typeof logger, 'error' | 'warn' | 'info'>,
 * }} [options]
 *   createContext — nowy kontekst albo null, gdy przeglądarka nie ma Web Audio API; activation — czy trwa aktywacja
 *   użytkownika (navigator.userActivation.isActive), undefined — przeglądarka tego nie podaje; config — grupa `audio`
 *   z APP_CONFIG
 */
export function createAudioManager({
  createContext = createBrowserContext,
  activation = browserActivation,
  config = APP_CONFIG.audio,
  log = logger,
} = {}) {
  /** @type {AudioContext | null} */
  let context = null;
  /** @type {GainNode | null} wzmocnienie całego wyjścia: głośność i wyciszenie */
  let master = null;
  /** @type {{ output: GainNode, key: string | null, at: number, end: number, stopping: boolean }[]} od najstarszego */
  const voices = [];
  let volumeLevel = config.defaultVolume;
  let isMuted = false;
  let unavailable = false;
  let destroyed = false;

  const targetGain = () => (isMuted ? 0 : volumeLevel ** config.volumeExponent);

  // resume() i close() zwracają obietnice; odmowa (np. kontekst już zamknięty) nie jest błędem strony — kolejny gest
  // spróbuje znowu, a zamykany kontekst i tak znika.
  const settle = (call) => {
    try {
      Promise.resolve(call()).catch((error) => log.info('audio', error));
    } catch (error) {
      log.info('audio', error);
    }
  };

  const forget = () => {
    voices.length = 0;
    context = null;
    master = null;
  };

  // Kontekst z wyjściem przez głośność. false — przeglądarka nie daje dźwięku (bez Web Audio API albo błąd urządzenia):
  // ekran działa dalej bez niego, a kolejne gesty już nie próbują.
  function build() {
    let created = null;
    try {
      created = createContext();
      if (created) {
        const output = created.createGain();
        output.gain.value = targetGain();
        output.connect(created.destination);
        context = created;
        master = output;
        return true;
      }
      log.info('audio', 'przeglądarka bez Web Audio API — ekran bez dźwięku');
    } catch (error) {
      log.warn('audio', error);
      if (created) settle(() => created.close());
    }
    unavailable = true;
    return false;
  }

  // Tworzy kontekst albo wznawia wstrzymany. Wołający sprawdza wcześniej aktywację użytkownika.
  function start() {
    if (destroyed || unavailable) return false;
    if (context?.state === 'closed') forget(); // zamknęła go przeglądarka, nie destroy() — powstanie nowy
    if (!context && !build()) return false;
    if (context.state !== 'running') settle(() => context.resume());
    return true;
  }

  // Czy dźwięk zabrzmi teraz. Wstrzymany kontekst wznawia się tylko w trakcie aktywacji użytkownika — poza nią dźwięk
  // zaplanowany teraz zabrzmiałby dopiero przy wznowieniu, nie w porę. W geście kontekst może jeszcze ruszać (Firefox
  // uruchamia go asynchronicznie): dźwięk zagra wtedy z kilkudziesięciomilisekundowym opóźnieniem.
  function ready() {
    if (context?.state === 'running') return true;
    return activation() === true && start();
  }

  // Wzmocnienie wyjścia płynnie do bieżącej głośności: skok w trakcie dźwięku słychać jako trzask. Przed pierwszym
  // gestem nie ma czego zmieniać — kontekst powstanie od razu z właściwą wartością.
  function applyGain() {
    if (!master) return;
    const now = context.currentTime;
    master.gain.cancelScheduledValues(now);
    master.gain.setTargetAtTime(targetGain(), now, config.rampTimeConstantS);
  }

  // Głos ustępuje w stopFadeS — urwany w pół dźwięk trzaska. Jego węzły grają do własnego końca, ale już w ciszy.
  function fadeOut(voice, now) {
    voice.stopping = true;
    voice.end = Math.min(voice.end, now + config.stopFadeS);
    const level = voice.output.gain;
    level.cancelScheduledValues(now);
    level.setValueAtTime(1, now);
    level.linearRampToValueAtTime(0, now + config.stopFadeS);
  }

  // Głosy po końcu dźwięku: odłączone wejście zwalnia ich węzły (przeglądarka sprząta węzły, do których nic nie
  // prowadzi). Sprzątanie przy kolejnym play() i w destroy(), bez zegara — głosów jest najwyżej kilka.
  function releaseEnded(now) {
    for (let i = voices.length - 1; i >= 0; i -= 1) {
      if (voices[i].end > now) continue;
      voices[i].output.disconnect();
      voices.splice(i, 1);
    }
  }

  // Czy brzmiący głos z tym kluczem zaczął się przed chwilą (retriggerS). Dźwięki zaczęte w jednej chwili dodają się
  // do siebie — ten sam przebieg w tej samej fazie — więc seria wyzwoleń dałaby jedno głośne pyknięcie.
  function startedRecently(key, now) {
    for (let i = voices.length - 1; i >= 0; i -= 1) {
      if (voices[i].key === key) return now - voices[i].at < config.retriggerS;
    }
    return false;
  }

  return {
    /**
     * Wołane w obsłudze gestu użytkownika (UNLOCK_EVENTS): tworzy kontekst albo wznawia wstrzymany, np. przez system.
     * Zdarzenie, które według przeglądarki nie daje aktywacji, niczego nie zmienia — kontekst utworzony bez niej
     * zostałby wstrzymany, a w konsoli zostałoby ostrzeżenie.
     * @returns {boolean} czy dźwięk gra albo właśnie rusza
     */
    unlock() {
      if (context?.state === 'running') return true;
      return activation() !== false && start();
    },

    /**
     * Gra głos od razu. Ten sam klucz wycisza poprzedni głos z tym kluczem — dźwięk wyzwolony ponownie zaczyna od
     * nowa, zamiast nakładać się na siebie — ale gdy poprzedni zaczął się przed chwilą (`retriggerS`), nowe
     * wyzwolenie przepada. Ponad limit `maxVoices` ustępuje najstarszy grający głos.
     * @param {Voice} voice
     * @param {{ key?: string | null }} [options]
     * @returns {boolean} false — wyciszone, przed pierwszym gestem, przeglądarka bez dźwięku, ten sam dźwięk zaczął się
     *   przed chwilą, po destroy() albo błąd głosu (wpis w dzienniku)
     */
    play(voice, { key = null } = {}) {
      if (destroyed || isMuted || volumeLevel === 0 || !ready()) return false;
      const now = context.currentTime;
      releaseEnded(now);
      if (key !== null && startedRecently(key, now)) return false;
      let playing = 0;
      for (const entry of voices) {
        if (entry.stopping) continue;
        if (key !== null && entry.key === key) fadeOut(entry, now);
        else playing += 1;
      }
      if (playing >= config.maxVoices) fadeOut(voices.find((entry) => !entry.stopping), now);

      const output = context.createGain();
      output.connect(master);
      let end;
      try {
        end = voice(context, output, now);
      } catch (error) {
        output.disconnect();
        log.error('audio', error);
        return false;
      }
      if (!(typeof end === 'number' && end >= now && Number.isFinite(end))) {
        output.disconnect();
        log.error('audio', `głos podał błędny koniec dźwięku: ${end}`);
        return false;
      }
      voices.push({ output, key, at: now, end, stopping: false });
      return true;
    },

    /** @returns {number} głośność 0…1 — wymóg E8-01; suwaka nie ma (E8-03), ale zostaje dla muzyki z §7.4 */
    volume: () => volumeLevel,

    /**
     * @param {number} value 0…1; spoza zakresu — przycięta
     * @returns {boolean} false — wartość nie jest skończoną liczbą (wpis w dzienniku, głośność bez zmian) albo po destroy()
     */
    setVolume(value) {
      if (destroyed) return false;
      if (typeof value !== 'number' || !Number.isFinite(value)) {
        log.warn('audio', `głośność musi być liczbą 0…1, a jest: ${value}`);
        return false;
      }
      volumeLevel = Math.min(1, Math.max(0, value));
      applyGain();
      return true;
    },

    /** @returns {boolean} */
    muted: () => isMuted,

    /** Wyciszenie zostawia głośność: po jego zdjęciu dźwięk wraca do niej. */
    setMuted(on) {
      if (destroyed) return;
      isMuted = Boolean(on);
      applyGain();
    },

    /**
     * @returns {'locked' | 'running' | 'unavailable' | 'closed'} locked — dźwięk czeka na gest użytkownika (przed
     *   pierwszym albo po wstrzymaniu przez system), running — gra, unavailable — przeglądarka nie daje dźwięku,
     *   closed — po destroy()
     */
    state() {
      if (destroyed) return 'closed';
      if (unavailable) return 'unavailable';
      return context?.state === 'running' ? 'running' : 'locked';
    },

    /** Zamyka kontekst i zwalnia urządzenie dźwięku; potem metody są pustymi operacjami. */
    destroy() {
      if (destroyed) return;
      destroyed = true;
      const closing = context;
      forget();
      if (closing) settle(() => closing.close());
    },
  };
}

/**
 * Czy przeglądarka ma Web Audio API. Sprawdza bez tworzenia kontekstu, więc działa też przed gestem użytkownika:
 * ekran wie od razu, czy pokazać przycisk wyciszenia (E8-03). Bez Web Audio menedżer po prostu nic nie gra.
 * @returns {boolean}
 */
export function audioSupported() {
  return typeof globalThis.AudioContext === 'function';
}

// Kontekst przeglądarki; null, gdy nie ma Web Audio API (stare przeglądarki).
function createBrowserContext() {
  return audioSupported() ? new globalThis.AudioContext() : null;
}

// Aktywacja użytkownika w tej chwili (HTML: transient activation); undefined, gdy przeglądarka jej nie podaje.
function browserActivation() {
  return globalThis.navigator?.userActivation?.isActive;
}
