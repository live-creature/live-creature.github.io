import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createArena } from '../../src/fight/arena.js';
import { arenaLook } from '../../src/fight/arena-picture.js';
import { FIGHT_CONFIG } from '../../src/fight/fight-config.js';

test('parametry pojedynku są zamrożone w głąb — strojenie tylko w pliku, a nie w trakcie gry', () => {
  const check = (value, path) => {
    if (typeof value !== 'object' || value === null) return;
    assert.ok(Object.isFrozen(value), path);
    for (const [key, inner] of Object.entries(value)) check(inner, `${path}.${key}`);
  };
  check(FIGHT_CONFIG, 'FIGHT_CONFIG');
});

test('progi rozpoznania części: odległości to ułamki postaci, a kolejne granice nie zachodzą na siebie', () => {
  const { parts } = FIGHT_CONFIG;
  // Koniec kreski łączy najwyżej tyle, ile wynosi dopuszczalna przerwa w połączonej postaci.
  assert.ok(0 < parts.sampleStep && parts.sampleStep < parts.linkGap && parts.linkGap <= parts.joinGap && parts.joinGap < 0.1);
  assert.ok(parts.narrowSpread < parts.outlineSpread);
  for (const size of Object.values(parts.detailSize)) assert.ok(parts.rootedDetailSize < size && size < 1);
  assert.ok(Number.isInteger(parts.maxParts) && parts.maxParts >= 12, 'smok i pająk mieszczą się w limicie');
});

test('kolory graczy: czytelne na papierze każdej areny i kartki, różne także bez czerwieni i zieleni, a w oknach wyboru jak na pierwszej arenie', () => {
  const { fighterInks, layerPadPx } = FIGHT_CONFIG.scene;
  const channels = (hex) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16));
  // Kontrast WCAG: jasność względna z kanałów sRGB.
  const luminance = (hex) => {
    const [r, g, b] = channels(hex).map((value) => (value / 255 <= 0.04045 ? value / 255 / 12.92 : ((value / 255 + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const contrast = (a, b) => (Math.max(luminance(a), luminance(b)) + 0.05) / (Math.min(luminance(a), luminance(b)) + 0.05);
  const css = readFileSync(new URL('../../styles/base.css', import.meta.url), 'utf8');
  const sheet = /--paper:\s*(#[0-9a-f]{6});/.exec(css)[1];
  const inksOf = (name) => arenaLook(name).score.players.map(({ color }) => color);
  const [{ name: first }] = FIGHT_CONFIG.arena.list;
  assert.deepEqual(fighterInks, inksOf(first));
  for (const { name } of FIGHT_CONFIG.arena.list) {
    const inks = inksOf(name);
    assert.equal(inks.length, createArena(name).starts.length);
    // Podpisy i paski to tekst i znaki interfejsu, więc próg jest jak dla tekstu.
    for (const ink of inks) assert.ok(contrast(ink, arenaLook(name).paper) >= 4.5, `${name}: ${ink} na papierze areny`);
    // Przy zaburzeniach widzenia czerwieni i zieleni zostaje oś żółty–niebieski: kolory muszą się różnić na niej.
    const [left, right] = inks.map(channels);
    assert.ok(Math.abs(left[2] - right[2]) >= 100, `${name}: składowa niebieska`);
  }
  for (const ink of fighterInks) assert.ok(contrast(ink, sheet) >= 4.5, `${ink} na kartce`);
  assert.ok(Number.isInteger(layerPadPx) && layerPadPx >= 1 && layerPadPx <= 8);
});

test('ciosy: próg powyżej słabego stuknięcia, a poniżej zwykłego; runda to kilka ciosów, nie jeden i nie dwadzieścia', () => {
  const { hits, controls } = FIGHT_CONFIG;
  assert.ok(hits.minSpeed > 0.3 && hits.minSpeed < 0.8);
  assert.ok(hits.headFactor >= hits.strikingHeadFactor && hits.strikingHeadFactor >= 1 && hits.dashFactor >= 1);
  assert.ok(hits.maxDamage > 0 && hits.maxDamage <= 0.5, 'żaden cios nie zabiera więcej niż pół życia');
  const dash = hits.damagePerSpeed * controls.dash.maxSpeed * hits.dashFactor;
  assert.ok(dash > 0.1 && dash < 0.35, `pełna szarża zabiera ${dash}`);
  assert.ok(dash * hits.headFactor <= hits.maxDamage, 'zwykła szarża w głowę nie dochodzi do granicy');
  assert.ok(controls.strikeShare > controls.energy.weakPush && controls.strikeShare <= 1, 'stuknięcie bez energii nie jest uderzeniem');
});

test('cechy: pasek ma zakres, a żadna z nich nie robi z zawodnika innej postaci niż przeciętna', () => {
  const { full, reach, power, spread } = FIGHT_CONFIG.traits;
  assert.deepEqual(Object.keys(full).sort(), ['jump', 'sight', 'weight']);
  assert.ok(Object.values(full).every((share) => share > 0 && share < 1) && reach[0] < reach[1]);
  assert.ok(Math.abs(power.short + power.tall + power.thick - 1) < 1e-9, 'trzy źródła siły składają się na cały pasek');
  assert.ok(power.height[0] < power.height[1] && power.thickness > 0);
  for (const effect of ['damage', 'mass', 'hurt', 'spring', 'rest', 'parry']) assert.ok(Math.abs(spread[effect]) <= 0.5, effect);
  // Najdłuższe okno parowania ma dalej być krótsze niż jego przerwa. Mocniejszych ciosów niż maxDamage nie ma przy żadnych cechach.
  const { parryS, recoverS } = FIGHT_CONFIG.controls.guard;
  assert.ok(parryS * (1 + spread.parry) < recoverS);
  assert.ok(parryS * (1 - spread.parry) >= 0.1, 'najkrótsze okno da się jeszcze trafić');
});

test('mecz: runda dłuższa niż kilka szarż, a odliczanie i wynik dłuższe niż klatka i okno korekty', () => {
  const { match, controls, world } = FIGHT_CONFIG;
  assert.ok(Number.isInteger(match.winsNeeded) && match.winsNeeded >= 1);
  assert.ok(match.roundS > 10 * controls.dash.cooldownS);
  assert.ok(match.overtimeDrain * 60 > 1 && match.overtimeDrain * 5 < 1, 'dogrywka trwa od kilku sekund do minuty');
  assert.ok(match.countdownS >= 1, 'odlicza pełne sekundy');
  assert.ok(match.resultS > controls.guard.rewindS && 1000 * match.resultS > world.maxFrameMs);
});

test('skutki ciosów: blok osłabia, parowanie karze mocniej niż zwykły cios, a zatrzymanie jest krótkie', () => {
  const { push, stun, pause, block, parry } = FIGHT_CONFIG.hits;
  assert.ok(push.perSpeed > 0 && push.perSpeed < 1);
  assert.ok(block.damage > 0 && block.damage < 1 && block.push > 0 && block.push < 1);
  assert.ok(parry.stunS > stun.maxS, 'sparowany jest ogłuszony dłużej niż trafiony');
  assert.ok(stun.minDamage > FIGHT_CONFIG.hits.damagePerSpeed, 'krótkie stuknięcie (ok. 1 wielkości/s) nie ogłusza');
  assert.ok(Math.max(pause.maxS, parry.pauseS) <= 0.15, 'dłuższe zatrzymanie wyglądałoby na zacięcie');
});
