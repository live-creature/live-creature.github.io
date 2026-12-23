// Mecz lokalny Pojedynku (E16-07): gracz przeciw botowi na jednym urządzeniu. Tu łączą się warstwy, które się nie znają
// (§3.3): świat i mecz (fight/), scena, ekran walki z padem albo myszą (ui/) i dźwięk. Własny zawodnik ma numer 0
// i stoi z lewej, bot — numer 1.
// Scena, sterowanie i bot dostają ten sam obiekt: mecz z trzema dodatkami. Przed krokiem świata rusza się bot, udane
// zamiary obu dają dźwięk, a gdy areny nie widać — pytanie o wyjście, telefon trzymany pionowo — walka czeka.
// Nic nie robi przy imporcie (§4.1).

import { playFight } from '../audio/sounds.js';
import { createBot } from '../fight/bot.js';
import { tapPower } from '../fight/controls.js';
import { FIGHT_CONFIG } from '../fight/fight-config.js';
import { createFightScene } from '../fight/fight-scene.js';
import { createFightWorld } from '../fight/fight-world.js';
import { createMatch } from '../fight/match.js';
import { attachFightInput } from '../ui/fight-input.js';
import { attachFightPad } from '../ui/fight-pad.js';
import { createFightView } from '../ui/fight-ui.js';

const [ME, BOT] = [0, 1];
// Zamiary, które słychać, gdy zadziałają; obrona ma własny dźwięk dopiero przy udanym parowaniu.
const HEARD = Object.freeze(['tap', 'dash']);
// Zdarzenia świata, które mają własny dźwięk; siłę ma tylko cios.
const LOUD = Object.freeze(['hit', 'parry', 'ko', 'ringout']);

/**
 * Otwiera ekran walki i od razu zaczyna mecz (odliczanie).
 * @param {HTMLElement} root
 * @param {{
 *   fighters: [import('../fight/fighter-parser.js').Fighter, import('../fight/fighter-parser.js').Fighter],
 *   level: 'easy' | 'normal' | 'hard',
 *   sound: { audio: object, canMute: boolean, setMuted: (muted: boolean) => void },
 *   onExit: () => void,
 * }} options fighters — opisy K-5: własny i bota; level — poziom bota; sound — dźwięk ekranu z app.js; onExit — gracz
 *   wychodzi z walki; ekran zamyka dopiero destroy
 * @returns {{ destroy: () => void }}
 */
export function openLocalMatch(root, { fighters, level, sound, onExit }) {
  const { audio } = sound;
  const touch = window.matchMedia('(pointer: coarse)').matches;
  const match = createMatch(createFightWorld(fighters));
  const view = createFightView(root, {
    player: ME,
    foe: 'bot',
    colors: FIGHT_CONFIG.scene.fighterInks,
    chargeS: FIGHT_CONFIG.controls.tap.chargeS,
    touch,
    canMute: sound.canMute,
    onMute(muted) {
      sound.setMuted(muted);
      view.setMuted(audio.muted());
    },
    onAgain: () => match.setReady(ME, true),
    onExit,
  });
  view.setMuted(audio.muted());

  const act = (index, intent) => {
    const isDone = match.act(index, intent);
    if (isDone && HEARD.includes(intent.type)) playFight(audio, intent.type, { from: index });
    return isDone;
  };
  const stage = {
    ...match,
    act,
    update(elapsedMs) {
      if (view.isCovered()) return 0;
      bot.step();
      return match.update(elapsedMs);
    },
  };
  const bot = createBot(stage, BOT, { level });
  // Gdy areny nie widać, walka stoi, więc nowe ruchy gracza przepadają, a przechodzi tylko to, co coś kończy: puszczona
  // obrona i marsz, bo drążek puszczony w tym czasie ma zatrzymać zawodnika.
  const send = (intent) => (view.isCovered() && (HEARD.includes(intent.type) || intent.down === true) ? false : act(ME, intent));

  const lives = [1, 1];
  const [mine, foe] = match.fighters;
  const scene = createFightScene(view.sceneMount, {
    onFrame() {
      pad?.update(performance.now());
      lives[ME] = mine.life();
      lives[BOT] = foe.life();
      view.showFrame(lives, mine.controls.energy(), mine.controls.dashWait(), mine.controls.guardWait(), match.timeLeft());
    },
  });
  const { stick, base, jumpButton, dashButton, guardButton } = view.controls;
  const onAim = (point) => scene.setAim(ME, point);
  const { minPull, maxPull } = FIGHT_CONFIG.controls.dash;
  const pad = touch
    ? attachFightPad(
        { stick, base, jumpButton, dashButton, guardButton },
        {
          self: () => ({
            x: mine.body.centerX(),
            y: mine.body.centerY(),
            size: mine.body.size,
            foeSide: foe.body.centerX() >= mine.body.centerX() ? 1 : -1,
          }),
          send,
          tapPower,
          pull: { min: minPull, max: maxPull },
          onAim,
        },
      )
    : null;
  const mouse = touch
    ? null
    : attachFightInput(view.sceneMount, {
        toArena: scene.pokeTarget,
        send,
        tapPower,
        onCharge: (point, since) => scene.setCharge(point, since),
        onAim,
        dashButton,
        guardButton,
      });

  match.subscribe((event) => {
    if (!LOUD.includes(event.type)) return;
    // Cios z pełną siłą brzmi już przy jednej czwartej życia: mocniejsze prawie się nie zdarzają.
    playFight(audio, event.type, { strength: event.type === 'hit' ? Math.min(1, event.damage * 4) : 1 });
  });
  let last = match.state();
  match.onChange((state) => {
    view.showMatch(state);
    if (state.phase === 'countdown' && state.count !== last.count) playFight(audio, 'count');
    if (state.phase === 'round' && last.phase !== 'round') playFight(audio, 'go');
    last = state;
    if (state.phase === 'over' && !state.ready[BOT]) match.setReady(BOT, true); // bot zawsze chce grać jeszcze raz
  });
  scene.watch(stage);
  view.focus();
  match.setReady(BOT, true);
  match.setReady(ME, true);

  return {
    destroy() {
      pad?.destroy();
      mouse?.destroy();
      scene.destroy();
      view.destroy();
    },
  };
}
