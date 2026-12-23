// Okno przed meczem z botem (E16-06, E16-07): kim gram, z kim i na jakim poziomie. Skąd są zawodnicy i co się dzieje po
// wyborze, wie tryb (modes/bot-fight.js).

import { t } from '../i18n/i18n.js';
import { openChoiceDialog } from './choice-dialog.js';
import { ownFighterGroup } from './fighter-pick-ui.js';

// Poziom bota (grupa bot w fight-config.js) → napis; kolejność podaje tryb.
const LEVEL_LABELS = Object.freeze({ easy: 'bot.easy', normal: 'bot.normal', hard: 'bot.hard' });

/**
 * @typedef {import('./fighter-pick-ui.js').FighterCard} FighterCard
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
 * @returns {{ answer: Promise<BotSetup | null>, destroy: () => void }} jak openChoiceDialog
 */
export const openBotSetup = (container, { drawn, doodle, ready, levels, chosen }) =>
  openChoiceDialog(container, {
    name: 'bot-setup',
    title: t('bot.title'),
    confirm: t('bot.start'),
    groups: {
      own: ownFighterGroup({ drawn, ready: ready.own, chosen: chosen.own, missing: t('bot.drawnMissing') }),
      foe: {
        label: t('bot.foe'),
        choices: [...ready.foe, { value: doodle.value, label: t('bot.doodle'), draw: doodle.draw }],
        chosen: chosen.foe,
      },
      level: {
        label: t('bot.level'),
        choices: levels.map((value) => ({ value, label: t(LEVEL_LABELS[value]) })),
        chosen: chosen.level,
      },
    },
  });
