// Odkształcenie ciała po zadanym torze (E6-04, od E12-06 osobno), w którym drugi koniec stoi jak stopy:
//   - ściśnięcie wzdłuż osi: głowa schodzi ku stopom, a każdy odcinek ściska się tak samo. Używa go taniec (przysiad
//     w takt) i skok (przysiad przed wybiciem);
//   - wychylenie tułowia w bok od bioder: szeroko stojąca postać nie przechyli się cała bez oderwania nogi, więc w tańcu
//     tylko przysiadała (pomiar E12-06: czworonóg wychylał się o 0–19% zadanego).
// Tryb podaje położenie głowy razem z prędkością i przyspieszeniem, a siła znosi powrót do kształtu i tłumienie
// (sterowanie wyprzedzające), więc ciało idzie po torze bez spóźnienia przy każdym rozkładzie tuszu.
// Bez alokacji w kroku (§4.4), bez DOM (D-16); siły ciała z grup play i body (§4.5).

/**
 * @param {import('./behavior-manager.js').BehaviorBody} body kontekst ciała trybu (K-4): łańcuch i oś
 * @param {typeof import('../creature-config.js').CREATURE_CONFIG} config
 * @returns {(depth: number, rate: number, acceleration: number, dt: number) => void} krok ściśnięcia: o ile głowa ma być
 *   niżej (jednostki rysunku), z jaką prędkością i przyspieszeniem — już razy waga trybu
 */
export function createSqueeze(body, config) {
  const { count } = body.chain;
  // Udział węzła: pełny przy głowie, zero przy drugim końcu.
  return createDrive(body, config, body.axis.dirX, body.axis.dirY, (i) => 1 - i / (count - 1));
}

/** Wychylenie tułowia w stronę normalnej osi: parametry jak w createSqueeze, o ile głowa ma być z boku. */
export function createBow(body, config) {
  const { count } = body.chain;
  const { hips } = config.party;
  // Poniżej bioder zero, powyżej równo aż do głowy: tułów przechyla się jak całość.
  return createDrive(body, config, body.axis.normX, body.axis.normY, (i) => Math.max(0, 1 - i / ((count - 1) * hips)));
}

/** Siły, które prowadzą węzły po torze w stronę (x, y), każdy z udziałem shareOf(i). */
function createDrive(body, config, x, y, shareOf) {
  const { count, velocities } = body.chain;
  // Powrót do kształtu i tłumienie na jednostkę masy — siły, które tor musi znieść (physics/pose-match.js).
  const spring = (2 * Math.PI * config.play.stiffnessHz) ** 2;
  const drag = config.body.damping;
  const share = Float64Array.from({ length: count }, (_, i) => shareOf(i));

  return function drive(distance, rate, acceleration, dt) {
    const push = (acceleration + drag * rate + spring * distance) * dt;
    for (let i = 0; i < count; i += 1) {
      velocities[2 * i] += share[i] * push * x;
      velocities[2 * i + 1] += share[i] * push * y;
    }
  };
}
