// Jak dawną chwilę wolno podać gościowi jako `seenAt` (E17-04). Obronę gościa host ocenia według chwili, którą gość widział
// (hits.rewind), więc zmyślona, wcześniejsza od każdego ciosu, cofałaby każdy cios już po trafieniu. Host wie, który obraz
// gość na pewno ma (lag-meter.js), a uczciwy gość patrzy na ten albo na niewiele starszy: tyle, ile trzyma go bufor lustra
// i nierówna droga. Chwila sprzed tej granicy liczy się jak granica, a nie jak brak obrony, bo na słabym łączu uczciwy
// gość czasem ją przekracza. Nie zatrzyma to programu, który czyta wiadomości przed ich pokazaniem albo sam
// opóźnia odpowiedzi: dla hosta wygląda jak szybki gracz albo jak słabe łącze. Bez DOM i bez zegara; czas hosta podaje wołający, w ms.

const KEEP_MS = 3000; // dłuższe opóźnienie to już cisza, która wstrzymuje mecz (guestSilenceMs)

/**
 * @param {number} slackMs o ile obraz przed oczami uczciwego gościa bywa starszy od najnowszego, który już dostał
 * @returns {{
 *   record: (at: number, world: number) => void,
 *   apply: (seenAt: number, now: number, delayMs: number) => number,
 * }} record — chwila hosta i czas świata w tej chwili, kolejno: czas świata staje po ciosie, więc samo odjęcie opóźnienia
 *   pozwalałoby na więcej; apply — chwila podana przez gościa, najdawniej ta z granicy; delayMs — jak dawno wyszło
 *   najnowsze z tego, co gość na pewno dostał; bez pomiaru (Infinity) granicy nie ma
 */
export function createSeenLimit(slackMs) {
  const past = []; // { at, world } od najstarszej

  return {
    record(at, world) {
      if (at <= past.at(-1)?.at) return;
      past.push({ at, world });
      while (at - past[0].at > KEEP_MS) past.shift();
    },
    apply(seenAt, now, delayMs) {
      const limit = past.findLast(({ at }) => at <= now - delayMs - slackMs);
      return limit === undefined ? seenAt : Math.max(seenAt, limit.world);
    },
  };
}
