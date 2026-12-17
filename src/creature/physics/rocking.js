// Kołysanie stojącego ciała nad stopami po stuknięciu (E12-05, tryb „spring” w Zabawie): ciało przechyla się od palca,
// waha się i staje tam, gdzie stało. Prostego kręgosłupa palec prawie nie ugina, tylko go obraca, a obrót z ugięcia jest
// odjęty (body-poke.js), więc bez kołysania stuknięcie przy głowie ruszało nią o 0,5–1,3% osi.
// Pchnięcie daje od razu obrót i prędkość, a dalej ten sam ruch, gasnące wahadło, jest zadanym przechyłem dla równowagi
// (balance.js). Równowaga bez tego hamowała go gwałtownie, stopy się ślizgały i stworek stukany 4 razy na sekundę odchodził
// z miejsca (pomiar E12-05). Logika bez DOM (D-16) i bez alokacji (§4.4); parametry w grupie body.

/**
 * @param {ReturnType<typeof import('./rigid-motion.js').createRigidMotion>} motion ruch całego ciała
 * @param {Pick<ReturnType<typeof import('./ground.js').createGround>, 'standing' | 'footX' | 'footY'>} feet na czym ciało stoi
 * @param {{ spin: number, hz: number, damping: number, dt: number }} options spin — obrót po zwykłym stuknięciu (rad/s);
 *   hz i damping — częstość wahadła i jego tłumienie (1 — wraca bez wahnięcia); dt — długość podkroku
 * @returns {{
 *   push: (pushX: number, pushY: number, share: number) => void,
 *   step: () => void,
 *   stop: () => void,
 *   angle: () => number,
 *   turning: () => number,
 * }} push — stuknięcie w kierunku (pushX, pushY) długości 1, share — mnożnik; działa tylko na stojące ciało: w poprzek
 *   linii od stóp do środka masy pełne, na ukos trochę słabsze, wzdłuż niej żadne; step — jeden podkrok wahadła; stop — koniec kołysania; angle, turning — zadany przechył i prędkość jego zmiany
 */
export function createRocking(motion, feet, { spin: fullSpin, hz, damping, dt }) {
  const omega = 2 * Math.PI * hz;
  let angle = 0;
  let turning = 0;

  /** Ile brakuje prędkości do zadanej, liczonej w jej stronę: szybszego ruchu nie hamuje. */
  function missing(wanted, current) {
    if (wanted === 0) return 0;
    return wanted > 0 ? Math.max(0, wanted - current) : Math.min(0, wanted - current);
  }

  return {
    push(pushX, pushY, share) {
      if (!feet.standing()) return;
      const armX = motion.x - feet.footX();
      const armY = motion.y - feet.footY();
      const arm = Math.hypot(armX, armY);
      if (!(arm > 0)) return;
      // Liczy się kierunek, a nie wysokość stuknięcia: z prawdziwą dźwignią palec przy stopach prawie nic nie robił
      // (pomiar E12-05: 3–4 px), a od szturchnięcia oczekuje się odpowiedzi w każdym miejscu ciała.
      const lever = (armX * pushY - armY * pushX) / arm;
      // Kierunek na ukos, np. palec przy nogach, też wyraźnie kołysze (0,5 daje 0,75), a prawie pionowy prawie wcale.
      const spin = fullSpin * share * lever * (2 - Math.abs(lever));
      // Uzupełnia, zamiast dodawać: przy dodawaniu gęste stukanie rozpędzało stworka w bok bez końca.
      motion.measure();
      const alongX = -armY / arm;
      const alongY = armX / arm;
      const speed = missing(spin * arm, motion.velocityX * alongX + motion.velocityY * alongY);
      motion.add(speed * alongX, speed * alongY, missing(spin, motion.spin));
      turning += missing(spin, turning);
    },
    step() {
      if (!feet.standing()) {
        angle = 0;
        turning = 0;
        return;
      }
      turning = (turning - omega * omega * angle * dt) / (1 + 2 * damping * omega * dt);
      angle += turning * dt;
    },
    stop() {
      angle = 0;
      turning = 0;
    },
    angle: () => angle,
    turning: () => turning,
  };
}
