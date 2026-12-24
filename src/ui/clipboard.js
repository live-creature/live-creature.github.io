// Kopiowanie tekstu do schowka. Clipboard API działa tylko na stronie bezpiecznej (HTTPS, localhost); na adresie
// http://192.168… z serwera deweloperskiego zostaje stare kopiowanie zaznaczenia, tu z pola, które powstaje na chwilę.
// Panel pokoju (room-ui.js) ma własną drogę: zaznacza swoje pole z linkiem, żeby po porażce dało się go skopiować
// ręcznie.

/**
 * Wołaj w odpowiedzi na gest — bez niego przeglądarka odmówi.
 * @param {string} text
 * @returns {Promise<boolean>} czy tekst trafił do schowka
 */
export async function copyText(text) {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* brak zgody przeglądarki — niżej zapasowa droga */
  }
  const focused = document.activeElement;
  const field = document.createElement('textarea');
  field.className = 'visually-hidden';
  field.readOnly = true; // bez tego telefon wysunąłby klawiaturę
  field.value = text;
  document.body.append(field);
  field.focus({ preventScroll: true });
  field.select();
  let copied = false;
  try {
    copied = document.execCommand('copy');
  } catch {
    copied = false;
  }
  field.remove();
  focused?.focus?.({ preventScroll: true });
  return copied;
}
