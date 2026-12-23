// Okno z kartami wyboru (E16-06, E17-05): tytuł, grupy „wybierz jedno” (choice-cards.js), „Back” i przycisk, który wybór
// potwierdza. Natywny <dialog>, jak okno potwierdzenia (confirm-dialog.js): fokus zostaje w środku, a Esc i „Wstecz”
// zamykają bez wyboru. Co jest do wyboru, wiedzą okna, które z niego korzystają. Wygląd: styles/fight.css.

import { t } from '../i18n/i18n.js';
import { createChoiceCards } from './choice-cards.js';

/**
 * Otwiera okno i czeka na wybór.
 * @template {string} Key
 * @param {HTMLElement} container
 * @param {{
 *   name: string,
 *   title: string,
 *   confirm: string,
 *   groups: Readonly<Record<Key, Parameters<typeof createChoiceCards>[0]>>,
 * }} options name — klasa, po której odróżnia się okna; confirm — napis przycisku, który potwierdza; groups — grupy kart
 *   w kolejności
 * @returns {{ answer: Promise<Record<Key, string> | null>, destroy: () => void }} answer — wybrana karta każdej grupy albo
 *   null po rezygnacji; okno znika samo, a destroy zamyka je bez wyboru
 */
export function openChoiceDialog(container, { name, title, confirm, groups }) {
  const dialog = document.createElement('dialog');
  dialog.className = `confirm choice-dialog ${name}`;
  dialog.setAttribute('aria-label', title);
  dialog.innerHTML = `
    <form method="dialog" class="choice-dialog__body">
      <h2 class="confirm__title"></h2>
      <div class="choice-dialog__groups"></div>
      <div class="confirm__actions">
        <button type="button" value="back" class="button"></button>
        <button type="submit" value="confirm" class="button button--primary" autofocus></button>
      </div>
    </form>`;
  const [back, submit] = dialog.querySelectorAll('button');
  dialog.querySelector('.confirm__title').textContent = title;
  back.textContent = t('bot.back');
  submit.textContent = confirm;
  const cards = Object.entries(groups).map(([key, options]) => [key, createChoiceCards(options)]);
  dialog.querySelector('.choice-dialog__groups').append(...cards.map(([, group]) => group.element));
  container.append(dialog);

  let settle;
  const answer = new Promise((resolve) => {
    settle = resolve;
  });
  let isGone = false;
  function close(result) {
    if (isGone) return;
    isGone = true;
    for (const [, group] of cards) group.destroy();
    dialog.remove();
    settle(result);
  }
  // Enter na karcie wysyła formularz pierwszym przyciskiem submit, więc jest nim tylko ten, który potwierdza.
  back.addEventListener('click', () => dialog.close());
  // Potwierdzenie zamyka okno ze swoją wartością; „Back”, Esc i „Wstecz” — z pustą.
  dialog.addEventListener('close', () => {
    const isConfirmed = dialog.returnValue === submit.value;
    close(isConfirmed ? Object.fromEntries(cards.map(([key, group]) => [key, group.chosen()])) : null);
  });
  dialog.showModal();
  return { answer, destroy: () => close(null) };
}
