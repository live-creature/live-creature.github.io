// Równowaga i wstawanie (E12-03): ciało, które stoi na podłożu, obraca się do pozy z rysunku — drobne przechyły
// prostuje, a z leżenia wstaje. Mięśnie dają tylko obrót całego ciała: na czym się oprzeć, rozstrzyga kontakt
// z podłożem (ground.js). Nogi wciskane przez obrót w platformę podnoszą resztę postaci, więc wstawanie wygląda jak
// wstawanie, a nie jak obracanie figurki. Obrót narzucony wokół środka styku tego nie umiał: leżący na boku wciskał
// nogi w podłoże i nie wstawał (próba E12-01).
// Obrót ma prędkość zadaną, a nie siłę: im większy przechył, tym szybciej, ale z górną granicą. Dzięki temu czas
// wstawania jest podobny u patyczaka i u smoka, a wstający nie wystrzeliwuje w górę.
// Stojące ciało obraca się wokół stóp, a nie wokół swojego środka, więc potrzebny obrót rośnie z ich odległością: bez
// tego wysoka postać na jednej nodze zastygała w przechyle do 15°, w którym mięśnie akurat równoważyły ciężar (E12-05).
// Nacisk mięśni ma tę samą granicę co niesienie ciężaru (ground.js): mocniejszy obrót odbijałby ciało od podłogi i leżący
// stworek podskakiwał i ślizgał się w kółko, zamiast wstać (pomiar E12-05: 32 z 240 prób).
// W powietrzu równowaga nie działa: lot i salto zostają. Logika bez DOM (D-16) i bez alokacji w kroku (§4.4).

/**
 * @param {ReturnType<typeof import('./rigid-motion.js').createRigidMotion>} motion ruch całego ciała
 * @param {{ dt: number, turnRate: number, maxSpin: number, response: number, push: number }} options turnRate — jaka część
 *   przechyłu na sekundę (1/s); maxSpin — największa prędkość obrotu (rad/s); response — stała czasowa, z jaką
 *   mięśnie osiągają zadaną prędkość (s); push — największy impuls, jakim stopy mogą nacisnąć na podłoże w kroku
 * @returns {(angle: number, tone: number, footX: number, footY: number, reach: number, turning?: number) => void}
 *   krok dla ciała stojącego na podłożu: angle — odchylenie od zadanego przechyłu w radianach, tone — napięcie mięśni 0…1, footX, footY — środek oparcia stóp,
 *   reach — odległość najdalszej stopy od środka masy: ramię, którym ciało naciska,
 *   turning — prędkość, z jaką zmienia się sam zadany przechył (rad/s, domyślnie 0): bez niej ciało spóźniałoby się za
 *   tańcem
 */
export function createBalance(motion, { dt, turnRate, maxSpin, response, push }) {
  const blend = 1 - Math.exp(-dt / response);
  return function balance(angle, tone, footX, footY, reach, turning = 0) {
    const wanted = Math.min(maxSpin, Math.max(-maxSpin, turning - turnRate * angle));
    motion.measure();
    const distance = (footX - motion.x) ** 2 + (footY - motion.y) ** 2;
    const lever = 1 + (motion.mass * distance) / motion.inertia;
    const most = (push * reach) / motion.inertia;
    motion.add(0, 0, tone * Math.min(most, Math.max(-most, Math.min(1, blend * lever) * (wanted - motion.spin))));
  };
}
