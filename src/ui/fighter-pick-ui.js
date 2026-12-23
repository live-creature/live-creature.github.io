// Wybór „kim gram” (D-35): własny rysunek albo gotowy zawodnik. Sam jest oknem po „Ready” w poczekalni (E17-05), a jego
// grupa kart — pierwszą częścią okna przed meczem z botem (bot-setup-ui.js). Skąd są zawodnicy, wie tryb (modes/).

import { t } from '../i18n/i18n.js';
import { openChoiceDialog } from './choice-dialog.js';

/**
 * @typedef {(ctx: CanvasRenderingContext2D, size: { width: number, height: number }) => void} Draw obrazek zawodnika
 * @typedef {{ value: string, label: string, draw: Draw }} FighterCard
 * @typedef {{
 *   drawn: { value: string, draw: Draw | null },
 *   ready: ReadonlyArray<FighterCard>,
 *   chosen: string,
 *   missing: string,
 * }} OwnFighter drawn — własny rysunek; draw null — jeszcze nie da się nim walczyć, więc karta jest nieczynna, a pod
 *   kartami stoi missing; ready — gotowi zawodnicy; chosen — value karty wybranej na początku
 */

/**
 * @param {OwnFighter} options
 * @returns {Parameters<typeof import('./choice-cards.js').createChoiceCards>[0]} grupa kart „kim gram”
 */
export function ownFighterGroup({ drawn, ready, chosen, missing }) {
  const canUse = drawn.draw !== null;
  return {
    label: t('bot.own'),
    choices: [{ value: drawn.value, label: t('bot.drawn'), draw: drawn.draw ?? (() => {}), disabled: !canUse }, ...ready],
    chosen,
    note: canUse ? '' : missing,
  };
}

/**
 * Otwiera okno wyboru zawodnika do walki z drugim graczem: potwierdzenie znaczy „gotowy”.
 * @param {HTMLElement} container
 * @param {OwnFighter} options
 * @returns {{ answer: Promise<{ own: string } | null>, destroy: () => void }} jak openChoiceDialog
 */
export const openFighterPick = (container, options) =>
  openChoiceDialog(container, {
    name: 'fighter-pick',
    title: t('duel.pick.title'),
    confirm: t('duel.ready'),
    groups: { own: ownFighterGroup(options) },
  });
