// Okno przed meczem z botem (E16-06, E16-07): kim gram, z kim i na jakim poziomie. Natywny <dialog>, jak okno
// potwierdzenia (confirm-dialog.js): fokus zostaje w środku, a Esc i „Wstecz” zamykają bez walki. Skąd są zawodnicy
// i co się dzieje po wyborze, wie tryb (modes/bot-fight.js).

import { t } from '../i18n/i18n.js';
import { createChoiceCards } from './choice-cards.js';

// Poziom bota (grupa bot w fight-config.js) → napis; kolejność podaje tryb.
const LEVEL_LABELS = Object.freeze({ easy: 'bot.easy', normal: 'bot.normal', hard: 'bot.hard' });

/**
 * @typedef {{ value: string, label: string, draw: (ctx: CanvasRenderingContext2D, size: { width: number, height: number }) => void }} FighterCard
 * @typedef {{ own: string, foe: string, level: string }} BotSetup value wybranych kart
 */

/**
 * Otwiera okno i czeka na wybór.
 * @param {HTMLElement} container
 * @param {{
 *   drawn: { value: string, draw: FighterCard['draw'] | null },
 *   doodle: { value: string, draw: FighterCard['draw'] },
 *   ready: { own: ReadonlyArray<FighterCard>, foe: ReadonlyArray<FighterCard> },
 *   levels: ReadonlyArray<string>,
 *   chosen: BotSetup,
 * }} options drawn — własny rysunek; draw null — jeszcze nie da się nim walczyć, więc karta jest nieczynna; doodle —
 *   rysunek, którym zagra bot; ready — gotowi zawodnicy, osobno do każdej grupy, bo różni ich kolor; levels — poziomy
 *   od najłatwiejszego; chosen — wybór na początku
 * @returns {{ answer: Promise<BotSetup | null>, destroy: () => void }} answer — wybór po „Fight” albo null po rezygnacji;
 *   okno znika samo, a destroy zamyka je bez wyboru
 */
export function openBotSetup(container, { drawn, doodle, ready, levels, chosen }) {
  const dialog = document.createElement('dialog');
  dialog.className = 'confirm bot-setup';
  dialog.setAttribute('aria-label', t('bot.title'));
  // Napisy ze słownika (D-33) to czysty tekst bez znaczników, więc wolno je wpisać w szablon.
  dialog.innerHTML = `
    <form method="dialog" class="bot-setup__body">
      <h2 class="confirm__title">${t('bot.title')}</h2>
      <div class="bot-setup__groups"></div>
      <div class="confirm__actions">
        <button type="button" value="back" class="button">${t('bot.back')}</button>
        <button type="submit" value="fight" class="button button--primary" autofocus>${t('bot.start')}</button>
      </div>
    </form>`;
  const nothing = () => {};
  const own = createChoiceCards({
    label: t('bot.own'),
    choices: [{ value: drawn.value, label: t('bot.drawn'), draw: drawn.draw ?? nothing, disabled: drawn.draw === null }, ...ready.own],
    chosen: chosen.own,
    note: drawn.draw === null ? t('bot.drawnMissing') : '',
  });
  const foe = createChoiceCards({
    label: t('bot.foe'),
    choices: [...ready.foe, { value: doodle.value, label: t('bot.doodle'), draw: doodle.draw }],
    chosen: chosen.foe,
  });
  const level = createChoiceCards({
    label: t('bot.level'),
    choices: levels.map((value) => ({ value, label: t(LEVEL_LABELS[value]) })),
    chosen: chosen.level,
  });
  dialog.querySelector('.bot-setup__groups').append(own.element, foe.element, level.element);
  container.append(dialog);

  let settle;
  const answer = new Promise((resolve) => {
    settle = resolve;
  });
  let isGone = false;
  function close(result) {
    if (isGone) return;
    isGone = true;
    for (const group of [own, foe, level]) group.destroy();
    dialog.remove();
    settle(result);
  }
  // Enter na karcie wysyła formularz pierwszym przyciskiem submit, więc jest nim tylko „Fight”.
  dialog.querySelector('[value=back]').addEventListener('click', () => dialog.close());
  // „Fight” zamyka okno ze swoją wartością; „Back”, Esc i „Wstecz” — z pustą.
  dialog.addEventListener('close', () => {
    const isFight = dialog.returnValue === 'fight';
    close(isFight ? { own: own.chosen(), foe: foe.chosen(), level: level.chosen() } : null);
  });
  dialog.showModal();
  return { answer, destroy: () => close(null) };
}
