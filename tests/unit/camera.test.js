// Testy kamery sceny stworka (E8-05, K-3 wersja 7, camera.js): wielkość stworka bez zmiany fizyki. Przy 100%
// kamera to kartka co do bitu; podłoga (E12-05) ma to samo miejsce w rysunku i na ekranie przy każdej wielkości,
// a lustro gościa wylicza ją z samego kadru; największa wielkość zależy od ramki tuszu i proporcji sceny (1…górna
// granica), a przy powiększeniu kamera przesuwa się płynnie i nie gubi stworka. Silnik w prawdziwej scenie sprawdza scenariusz
// przeglądarkowy tests/browser/sandbox.json.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cameraHold, inkHeight, maxCameraScale, placeCamera, sceneGround, visibleScene } from '../../src/creature/camera.js';
import { CREATURE_CONFIG } from '../../src/creature/creature-config.js';
import { sceneToSheet } from '../../src/drawing/canvas.js';

const CAP = CREATURE_CONFIG.camera.maxScale;

/** Deterministyczne źródło losowości (mulberry32). */
function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Losowy przypadek: kartka K-1 (krótszy bok 1000, proporcje 1:2–2:1), ramka tuszu w kartce albo trochę
 * za nią (grubość kresek, ciało pogrubione przez tryb), zapas i scena w pikselach CSS.
 */
function randomCase(random) {
  const long = 1000 + random() * 1000;
  const sheet = random() < 0.5 ? { width: 1000, height: long } : { width: long, height: 1000 };
  const pick = (side) => {
    const a = (random() * 1.1 - 0.05) * side;
    const b = (random() * 1.1 - 0.05) * side;
    return [Math.min(a, b), Math.max(a, b) + 1];
  };
  const [minX, maxX] = pick(sheet.width);
  const [minY, maxY] = pick(sheet.height);
  const size = { width: 160 + random() * 1800, height: 160 + random() * 1100 };
  // Ramka najgrubszego ciała jest trochę większa od samego tuszu.
  const ink = (maxY - minY) / (1 + random() * 0.4);
  return { sheet, frame: { minX, minY, maxX, maxY }, margin: random() * 300, size, ink, ground: sceneGround(sheet, ink, size, CREATURE_CONFIG.camera) };
}

const place = (c, scale, maxScale) => {
  const view = { x: NaN, y: NaN, width: NaN, height: NaN };
  placeCamera(view, { ...c, scale, maxScale });
  return view;
};

test('ustawienia kamery: zamrożone, zakres 20–150% z decyzji użytkownika, przejście z końcem co do bitu', () => {
  const { camera } = CREATURE_CONFIG;
  assert.ok(Object.isFrozen(camera));
  assert.equal(camera.minScale, 0.2);
  assert.equal(camera.maxScale, 1.5);
  assert.ok(camera.easeS > 0 && camera.roomAxes >= 0);
  assert.ok(camera.snap > 0 && camera.snap < 0.01, 'koniec przejścia niewidoczny gołym okiem');
});

test('przy 100% kamera to kartka co do bitu: obraz, granice i kadr lustra jak przed E8-05', () => {
  const random = seeded(7);
  for (let i = 0; i < 2000; i += 1) {
    const c = randomCase(random);
    const maxScale = maxCameraScale(c.sheet, c.frame, c.margin, c.size, CAP);
    const view = place(c, 1, maxScale);
    assert.ok(Object.is(view.x, 0) && Object.is(view.y, 0), `róg kamery ${view.x}, ${view.y}`);
    assert.ok(view.width === c.sheet.width && view.height === c.sheet.height);
    // Widoczna scena — granice ślizgu i kadr — tak jak liczył je silnik w wersji 6.
    const before = [sceneToSheet(c.sheet, c.size, 0, 0), sceneToSheet(c.sheet, c.size, c.size.width, c.size.height)];
    const visible = visibleScene(view, c.size);
    assert.deepEqual([visible.minX, visible.minY, visible.maxX, visible.maxY], [before[0].x, before[0].y, before[1].x, before[1].y]);
    // Pętla animacji podaje własny obiekt (§4.4): ten sam wynik, zapisany w nim.
    const out = { minX: NaN, minY: NaN, maxX: NaN, maxY: NaN };
    assert.equal(visibleScene(view, c.size, out), out);
    assert.deepEqual(out, visible);
  }
});

test('co kamera trzyma w scenie (cameraHold): ramka najgrubszego ciała z zapasem od ściany i miejscem na ruch — jedno źródło dla silnika i testów etapu', () => {
  const girths = [];
  const rig = {
    frameFor: (girth) => {
      girths.push(girth);
      return { minX: 1, minY: 2, maxX: 3, maxY: 4 };
    },
  };
  const { frame, margin } = cameraHold(rig, 400, CREATURE_CONFIG);
  assert.deepEqual(girths, [CREATURE_CONFIG.squashStretch.maxScale], 'grubość z granicy squash & stretch');
  assert.deepEqual(frame, { minX: 1, minY: 2, maxX: 3, maxY: 4 });
  assert.equal(margin, (CREATURE_CONFIG.stride.edgeMarginAxes + CREATURE_CONFIG.camera.roomAxes) * 400);
});

test('mniejszy stworek: scena pokazuje proporcjonalnie więcej rysunku, w poziomie wokół środka kartki', () => {
  const random = seeded(11);
  for (let i = 0; i < 500; i += 1) {
    const c = randomCase(random);
    const scale = CREATURE_CONFIG.camera.minScale + random() * (1 - CREATURE_CONFIG.camera.minScale);
    const view = place(c, scale, maxCameraScale(c.sheet, c.frame, c.margin, c.size, CAP));
    assert.ok(Math.abs(view.x + view.width / 2 - c.sheet.width / 2) < 1e-9);
    const at1 = visibleScene(place(c, 1, 1), c.size);
    const now = visibleScene(view, c.size);
    const ratio = (now.maxX - now.minX) / (at1.maxX - at1.minX);
    assert.ok(Math.abs(ratio - 1 / scale) < 1e-9, `scena ×${ratio}, oczekiwane ×${1 / scale}`);
  }
});

test('wysokość tuszu: z grubością kresek, po wszystkich kreskach', () => {
  const strokes = [
    { points: [10, 100, 20, 300], lineWidth: 10 },
    { points: [5, 250, 5, 320], lineWidth: 4 },
  ];
  assert.equal(inkHeight(strokes), 322 - 95);
});

test('podłoże: pas na dole sceny z ustawień, a pod rysunkiem na całą kartkę węższy, aż do zera — głowa mieści się w scenie (D-32)', () => {
  const { camera } = CREATURE_CONFIG;
  const sheet = { width: 1000, height: 2000 };
  const landscape = { width: 1600, height: 900 }; // widoczna wysokość: 2000 jednostek
  const usual = sceneGround(sheet, 800, landscape, camera);
  assert.ok(Math.abs(usual.strip - camera.groundShare * 2000) < 1e-9);
  assert.ok(Math.abs(usual.y - (2000 - usual.strip)) < 1e-9);
  assert.deepEqual(sceneGround(sheet, 2000, landscape, camera), { y: 2000, strip: 0 });
  // Scena telefonu w pionie widzi też pas pod kartką: podłoga jest na dole sceny, a nie kartki.
  const portrait = { width: 390, height: 1000 };
  const tall = sceneGround(sheet, 800, portrait, camera);
  assert.ok(tall.y > 2000, `podłoga na ${tall.y}`);
  const random = seeded(5);
  let narrowed = 0;
  for (let i = 0; i < 6000; i += 1) {
    const c = randomCase(random);
    const visible = visibleScene(place(c, 1, 1), c.size);
    assert.ok(c.ground.strip >= 0 && c.ground.strip <= camera.groundShare * (visible.maxY - visible.minY) + 1e-9);
    assert.ok(Math.abs(c.ground.y + c.ground.strip - visible.maxY) < 1e-9 * c.sheet.height, 'pas sięga dołu sceny');
    if (c.ground.strip === 0 || (1 + camera.headroom) * c.ink > visible.maxY - visible.minY) continue;
    assert.ok(c.ground.y - (1 + camera.headroom) * c.ink >= visible.minY - 1e-6, 'stojący stworek mieści się pod górą sceny');
    if (c.ground.strip < 0.99 * camera.groundShare * (visible.maxY - visible.minY)) narrowed += 1;
  }
  assert.ok(narrowed > 20, `przypadków z węższym pasem: ${narrowed}`);
});

test('podłoga stoi w tym samym miejscu ekranu przy każdej wielkości, a lustro wylicza ją z samego kadru', () => {
  const random = seeded(41);
  for (let i = 0; i < 1000; i += 1) {
    const c = randomCase(random);
    const maxScale = maxCameraScale(c.sheet, c.frame, c.margin, c.size, CAP);
    const scale = CREATURE_CONFIG.camera.minScale + random() * (maxScale - CREATURE_CONFIG.camera.minScale);
    const onScreen = (visible) => ((c.ground.y - visible.minY) / (visible.maxY - visible.minY)) * c.size.height;
    const at1 = visibleScene(place(c, 1, maxScale), c.size);
    const now = visibleScene(place(c, scale, maxScale), c.size);
    assert.ok(Math.abs(onScreen(now) - onScreen(at1)) < 1e-6, `podłoga ${onScreen(now)} px zamiast ${onScreen(at1)} przy ${scale}`);
    // Kadr idzie do gościa zaokrąglony do 0,1 jednostki (pose.js).
    const round = (value) => Math.round(value * 10) / 10;
    const frame = { width: round(now.maxX - now.minX), height: round(now.maxY - now.minY) };
    const mirrored = sceneGround(c.sheet, c.ink, frame, CREATURE_CONFIG.camera);
    const unit = c.size.height / (at1.maxY - at1.minY);
    assert.ok(Math.abs(mirrored.y - c.ground.y) * unit < 1, `podłoga w lustrze o ${(mirrored.y - c.ground.y) * unit} px`);
  }
});

test('największa wielkość: ramka z zapasem mieści się w scenie, najwyżej górna granica, nigdy mniej niż 100%', () => {
  // Kartka z telefonu w pionie na scenie hosta w poziomie: wiąże wysokość (k = 0,45, scena 2000 jednostek).
  const sheet = { width: 1000, height: 2000 };
  const landscape = { width: 1600, height: 900 };
  const frame = (minY, maxY) => ({ minX: 400, minY, maxX: 600, maxY });
  assert.ok(Math.abs(maxCameraScale(sheet, frame(400, 1600), 100, landscape, CAP) - 900 / (0.45 * 1400)) < 1e-12);
  assert.equal(maxCameraScale(sheet, frame(800, 1200), 100, landscape, CAP), CAP, 'mały rysunek — górna granica');
  assert.equal(maxCameraScale(sheet, frame(0, 2000), 100, landscape, CAP), 1, 'rysunek na całą kartkę zostaje przy 100%');
  // Ta sama ramka na scenie telefonu w pionie: proporcje sceny zmieniają granicę.
  const portrait = { width: 390, height: 844 };
  const fit = Math.min(390 / 1000, 844 / 2000);
  const expected = Math.min(390 / (fit * 400), 844 / (fit * 1400));
  assert.ok(Math.abs(maxCameraScale(sheet, frame(400, 1600), 100, portrait, CAP) - Math.min(CAP, expected)) < 1e-12);
  // Granica nie zależy od samej wielkości sceny w pikselach, tylko od jej proporcji.
  const big = { width: 3200, height: 1800 };
  assert.ok(Math.abs(maxCameraScale(sheet, frame(400, 1600), 100, big, CAP) - maxCameraScale(sheet, frame(400, 1600), 100, landscape, CAP)) < 1e-12);
});

test('powiększenie: stojący stworek z zapasem cały w scenie przy największej wielkości, a w poziomie miejsce z rysunku widać przy każdej', () => {
  const random = seeded(23);
  let checked = 0;
  for (let i = 0; i < 1500; i += 1) {
    const c = randomCase(random);
    // Zapas z ustawień to 0,35 osi, a oś nie jest krótsza od wysokości tuszu, więc pas zawsze się w nim mieści.
    c.margin = Math.max(c.margin, 0.35 * c.ink);
    const maxScale = maxCameraScale(c.sheet, c.frame, c.margin, c.size, CAP);
    if (maxScale <= 1) continue;
    checked += 1;
    const tolerance = 1e-9 * Math.max(c.sheet.width, c.sheet.height);
    const top = visibleScene(place(c, maxScale, maxScale), c.size);
    assert.ok(top.minX <= c.frame.minX - c.margin + tolerance && top.maxX >= c.frame.maxX + c.margin - tolerance, 'ramka z zapasem w poziomie');
    // W pionie stworek stoi na podłodze; pas pod nią mieści się w dolnym zapasie ramki.
    const height = c.frame.maxY - c.frame.minY;
    assert.ok(top.maxY - top.minY >= height + 2 * c.margin - tolerance, 'wysokość ramki z zapasem');
    assert.ok(top.minY <= c.ground.y - c.ink + tolerance, 'głowa stojącego stworka');
    // Część ramki leżąca na kartce: tam stworek wisi po ożywieniu, więc widać ją przy każdej wielkości.
    const inSheet = { minX: Math.max(0, c.frame.minX), maxX: Math.min(c.sheet.width, c.frame.maxX) };
    for (let k = 0; k <= 20; k += 1) {
      const scale = 1 + ((maxScale - 1) * k) / 20;
      const visible = visibleScene(place(c, scale, maxScale), c.size);
      assert.ok(
        visible.minX <= inSheet.minX + tolerance && visible.maxX >= inSheet.maxX - tolerance,
        `rysunek poza sceną przy ${scale.toFixed(3)} z ${maxScale.toFixed(3)}`,
      );
    }
  }
  assert.ok(checked > 300, `przypadków z powiększeniem: ${checked}`);
});

test('kamera przesuwa się płynnie: bez skoku przy wyjściu ze 100% i w całym zakresie', () => {
  const random = seeded(31);
  const center = (view) => [view.x + view.width / 2, view.y + view.height / 2];
  let checked = 0;
  for (let i = 0; i < 1500 && checked < 300; i += 1) {
    const c = randomCase(random);
    const maxScale = maxCameraScale(c.sheet, c.frame, c.margin, c.size, CAP);
    // Zakres węższy niż kilka kroków suwaka (1%) nie ma pośrednich położeń do pokazania.
    if (maxScale < 1.05) continue;
    checked += 1;
    const side = Math.max(c.sheet.width, c.sheet.height);
    const at1 = center(place(c, 1, maxScale));
    const near1 = center(place(c, 1 + 1e-9, maxScale));
    assert.ok(Math.hypot(near1[0] - at1[0], near1[1] - at1[1]) < 1e-6 * side, 'skok kamery tuż za 100%');
    let previous = at1;
    const step = 1e-4;
    for (let scale = 1 + step; scale <= maxScale; scale += step) {
      const now = center(place(c, scale, maxScale));
      // Przesunięcie środka na krok 0,0001 wielkości: drobny ułamek kartki, a nie skok.
      const jump = Math.hypot(now[0] - previous[0], now[1] - previous[1]);
      assert.ok(jump < 0.005 * side, `skok kamery ${jump.toFixed(2)} przy ${scale.toFixed(4)} z ${maxScale.toFixed(3)}`);
      previous = now;
    }
  }
  assert.ok(checked >= 300, `przypadków z zakresem powiększenia: ${checked}`);
});
