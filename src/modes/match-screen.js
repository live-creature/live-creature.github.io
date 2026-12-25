// Ekran meczu Pojedynku (E17-02): arena, paski, sterowanie i dźwięk jednego gracza. Wspólny dla meczu z botem
// (local-match.js) i z gościem; tu łączą się warstwy, które się nie znają (§3.3): mecz (fight/), scena, widok walki
// z padem albo myszą (ui/) i dźwięk. Kto jest przeciwnikiem, co porusza mecz i kiedy on stoi, wie ten, kto ekran otwiera.
// Nic nie robi przy imporcie (§4.1).

import { playFight } from '../audio/sounds.js';
import { arenaLook } from '../fight/arena-picture.js';
import { tapPower } from '../fight/controls.js';
import { createEarlyDash } from '../fight/early-dash.js';
import { FIGHT_CONFIG } from '../fight/fight-config.js';
import { createFightScene } from '../fight/fight-scene.js';
import { isAction } from '../network/intent-gate.js';
import { attachFightInput } from '../ui/fight-input.js';
import { attachFightPad } from '../ui/fight-pad.js';
import { createFightView } from '../ui/fight-ui.js';

// Zdarzenia świata, które mają własny dźwięk; siłę ma tylko cios. Obrona brzmi dopiero przy udanym parowaniu.
const LOUD = Object.freeze(['hit', 'parry', 'ko', 'ringout']);

/**
 * Składa ekran. onDestroy przyjmuje sprzątanie każdej części, gdy tylko ta powstanie.
 * @param {HTMLElement} root
 * @param {Parameters<typeof openMatchScreen>[1]} options
 * @param {(cleanup: () => void) => void} onDestroy
 */
function buildScreen(root, { match, player, foe, sound, update = match.update, onAgain, onExit }, onDestroy) {
  const { audio } = sound;
  const touch = window.matchMedia('(pointer: coarse)').matches;
  const view = createFightView(root, {
    player,
    foe,
    arena: arenaLook(match.arena.name),
    winsNeeded: FIGHT_CONFIG.match.winsNeeded,
    chargeS: FIGHT_CONFIG.controls.tap.chargeS,
    touch,
    canMute: sound.canMute,
    onMute(muted) {
      sound.setMuted(muted);
      view.setMuted(audio.muted());
    },
    onAgain,
    onExit,
  });
  onDestroy(view.destroy);
  view.setMuted(audio.muted());

  const lives = [1, 1];
  const mine = match.fighters[player];
  const other = match.fighters[1 - player];
  const scene = createFightScene(view.sceneMount, {
    onFrame() {
      pad?.update(performance.now());
      early.update();
      for (let i = 0; i < 2; i += 1) lives[i] = match.fighters[i].life();
      view.showFrame(lives, mine.controls.energy(), mine.controls.dashWait(), mine.controls.guardWait(), match.timeLeft());
    },
  });
  onDestroy(scene.destroy);
  const { stick, base, jumpButton, dashButton, guardButton } = view.controls;
  // Gdy areny nie widać, gracz nie wie, w co trafia, więc jego nowe ruchy przepadają, a przechodzi tylko to, co coś
  // kończy: puszczona obrona i marsz, bo drążek puszczony w tym czasie ma zatrzymać zawodnika.
  let isPaused = false;
  const early = createEarlyDash(mine, {
    act: (intent) => (view.isCovered() && isAction(intent) ? false : match.act(player, intent)),
    aim: (point) => scene.setAim(player, point),
    // Po powrocie na arenę, po przerwie w meczu i po odliczaniu zawodnik nie może ruszyć sam.
    isLive: () => !isPaused && !view.isCovered() && match.state().phase === 'round' && match.state().count === 0,
  });
  const { minPull, maxPull } = FIGHT_CONFIG.controls.dash;
  const pad = touch
    ? attachFightPad(
        { stick, base, jumpButton, dashButton, guardButton },
        {
          self: () => ({
            x: mine.body.centerX(),
            y: mine.body.centerY(),
            size: mine.body.size,
            foeSide: other.body.centerX() >= mine.body.centerX() ? 1 : -1,
          }),
          send: early.act,
          tapPower,
          pull: { min: minPull, max: maxPull },
          onAim: early.aim,
        },
      )
    : null;
  const mouse = touch
    ? null
    : attachFightInput(view.sceneMount, {
        toArena: scene.pokeTarget,
        send: early.act,
        tapPower,
        onCharge: (point, since) => scene.setCharge(point, since),
        onAim: early.aim,
        dashButton,
        guardButton,
      });
  onDestroy(() => (pad ?? mouse).destroy());

  onDestroy(match.onMove(({ player: from, move }) => playFight(audio, move, { from })));
  onDestroy(
    match.subscribe((event) => {
      if (!LOUD.includes(event.type)) return;
      // Cios z pełną siłą brzmi już przy jednej czwartej życia: mocniejsze prawie się nie zdarzają.
      playFight(audio, event.type, { strength: event.type === 'hit' ? Math.min(1, event.damage * 4) : 1 });
    }),
  );
  let last = match.state();
  onDestroy(
    match.onChange((state) => {
      view.showMatch(state);
      if (state.count > 0 && state.count !== last.count) playFight(audio, 'count');
      if (state.phase === 'round' && state.count === 0 && (last.phase !== 'round' || last.count > 0)) playFight(audio, 'go');
      last = state;
    }),
  );
  scene.watch({ ...match, update });
  view.focus();

  return {
    isCovered: view.isCovered,
    setPaused(paused) {
      isPaused = paused;
      view.setPaused(paused);
    },
  };
}

/**
 * Otwiera ekran na cały widok i od razu pokazuje mecz; zaczyna go dopiero gotowość obu, którą zgłasza wołający.
 * @param {HTMLElement} root
 * @param {{
 *   match: ReturnType<typeof import('../fight/match.js').createMatch>,
 *   player: 0 | 1,
 *   foe: 'bot' | 'player',
 *   sound: { audio: object, canMute: boolean, setMuted: (muted: boolean) => void },
 *   update?: (elapsedMs: number) => number,
 *   onAgain: () => void,
 *   onExit: () => void,
 * }} options match — mecz K-6; player — numer zawodnika, którym steruje ta strona; foe — kim jest przeciwnik; sound —
 *   dźwięk ekranu z app.js; update — co robi klatka ekranu zamiast samego match.update, z tym samym wynikiem; onAgain —
 *   „Jeszcze raz” po meczu; onExit — gracz wychodzi z walki, ekran zamyka dopiero destroy
 * @returns {{
 *   isCovered: () => boolean,
 *   setPaused: (paused: boolean) => void,
 *   destroy: () => void,
 * }} isCovered — areny teraz nie widać (pytanie o wyjście albo telefon trzymany pionowo); setPaused — napis, że mecz stoi i na kogo czeka
 */
export function openMatchScreen(root, options) {
  const cleanups = [];
  const destroy = () => {
    while (cleanups.length > 0) cleanups.pop()(); // od końca: słuchacze przed sceną, a scena przed widokiem
  };
  try {
    return { ...buildScreen(root, options, (cleanup) => cleanups.push(cleanup)), destroy };
  } catch (error) {
    destroy(); // inaczej nad poczekalnią zostałby pusty ekran walki, z którego nie da się wyjść
    throw error;
  }
}
