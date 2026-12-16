// Napisy aplikacji (D-33): t(klucz, wartości) → napis w bieżącym języku. Dziś jest jeden słownik — angielski
// (en.js); polski i wybór języka (§7.4) to później drugi słownik i przełącznik tutaj, bez zmian w modułach, które
// pytają t(). Moduł nie dotyka DOM i nie składa widoków (§3.3) — napis wstawia widok. Napisy słownika to czysty tekst
// bez znaków znaczników (<, >, &, " — pilnuje tego en.test.js), więc widok może wpisać je w szablon HTML; napis
// z wartością spoza słownika (np. kod pokoju z adresu) trafia na stronę tylko jako tekst albo atrybut.

import { logger } from '../utils/logger.js';
import { EN } from './en.js';

/**
 * Napis ze słownika z wstawionymi wartościami: `{nazwa}` w napisie zastępuje `values.nazwa`. Wstawka bez wartości
 * zostaje dosłownie — widać ją na ekranie zamiast pustego miejsca. Brak klucza to błąd programisty: wpis w dzienniku
 * (powtórki łączy logger, więc widok odświeżany często nie zaleje konsoli) i sam klucz zamiast napisu — pomyłka
 * jest widoczna, a strona działa dalej.
 * @param {string} key klucz ze słownika, np. 'room.copy'
 * @param {Record<string, string | number>} [values] wartości wstawek
 * @returns {string}
 */
export function t(key, values) {
  if (!Object.hasOwn(EN, key)) {
    logger.warn('i18n', `Brak napisu dla klucza „${key}”`);
    return String(key);
  }
  const text = EN[key];
  if (!values) return text;
  return text.replace(/\{([a-zA-Z]\w*)\}/g, (match, name) => (Object.hasOwn(values, name) ? String(values[name]) : match));
}
