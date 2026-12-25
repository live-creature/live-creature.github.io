// Kartka zawodnika (E15-02): wspólna kartka z narzędziami (sheet-ui.js), paleta części, manekin na pustej kartce,
// limit tuszu z miernikiem (E15-03), podgląd — szkielet, który silnik widzi w rysunku, paski cech z jego proporcji
// (E18-01) oraz jedno zdanie, co dorysować albo połączyć — i „Gotowy” (E15-05), który pyta, kim gram — rysunkiem czy
// gotowym zawodnikiem (E17-05) — i kartkę blokuje. Podgląd i okno wyboru dają funkcje z zewnątrz, bo ui/ nie zna fight/
// (§3.3); tu jest tylko to, kiedy je wołać i jak pokazać wynik.

import { APP_CONFIG } from '../config/app-config.js';
import { applySheetTransform, drawStroke } from '../drawing/canvas.js';
import { hasEyes, readyEyeOf } from '../drawing/eye-marks.js';
import { createInkPen, isInk } from '../drawing/ink.js';
import { t } from '../i18n/i18n.js';
import { drawFighterGuide } from './fighter-guide.js';
import { createInkMeter } from './ink-meter.js';
import { createPartPalette } from './part-palette.js';
import { createSheet } from './sheet-ui.js';
import { createTraitBars } from './trait-bars.js';

const { eyeSpotRole, fighterPartColors } = APP_CONFIG;
// Część (rola kreski K-1) → nazwa w palecie, w kolejności przycisków.
const PART_LABELS = Object.freeze({
  head: 'duel.part.head',
  spine: 'duel.part.spine',
  body: 'duel.part.body',
  arm: 'duel.part.arm',
  leg: 'duel.part.leg',
  eye: 'duel.part.eye',
  [eyeSpotRole]: 'duel.part.readyEyes',
  detail: 'duel.part.detail',
});

// Pozycje palety, które działają inaczej niż reszta, mówią o tym zaraz po wyborze: gotowe oko stawia się stuknięciem,
// a ozdoby (E20-06) nic nie znaczą w walce.
const CHOICE_NEWS = Object.freeze({ [eyeSpotRole]: 'sheet.readyEyes', detail: 'duel.detailsHint' });

// Wskazówka podglądu (rodzaj i część) → zdanie na kartce.
const ADVICE = Object.freeze({
  'missing spine': 'duel.advice.addSpine',
  'missing head': 'duel.advice.addHead',
  'missing limb': 'duel.advice.addLimb',
  'detached spine': 'duel.advice.joinSpine',
  'detached body': 'duel.advice.joinBody',
  'detached head': 'duel.advice.joinHead',
  'detached arm': 'duel.advice.joinArm',
  'detached leg': 'duel.advice.joinLeg',
  'detached eye': 'duel.advice.joinEyes',
  'no-role': 'duel.advice.noPart',
});

// Własna gotowość i stan przeciwnika (LobbyState z network/fight-session.js) → zdanie na zablokowanej kartce.
const WAITING = Object.freeze({
  absent: 'duel.wait.absent',
  drawing: 'duel.wait.drawing',
  ready: 'duel.wait.ready',
});

// Czerwona poświata pod kreskami, których dotyczy wskazówka: szersza od tuszu, więc widać ją przy każdym kolorze
// części, a sama kreska zostaje w swoim kolorze.
const HALO = Object.freeze({ color: 'rgba(214, 40, 28, 0.35)', extra: 34 });
// Zdanie stoi u góry kartki, więc obrazek gotowego zawodnika zaczyna się pod nim — w częściach jej wysokości.
const PICTURE_TOP = 0.16;
/** Kreska poświaty; pod gotowym okiem to koło wokół całego oka, a nie wokół niewidocznego znaku. */
function haloOf(stroke) {
  if (isInk(stroke)) return { points: stroke.points, lineWidth: stroke.lineWidth + HALO.extra };
  const { x, y, radius } = readyEyeOf(stroke);
  return { points: [x, y], lineWidth: 2 * radius + HALO.extra };
}

const drawBelowMessage = (draw) => (ctx, { width, height }) => {
  const top = height * PICTURE_TOP;
  ctx.save();
  ctx.translate(0, top);
  draw(ctx, { width, height: height - top });
  ctx.restore();
};

/**
 * Wybór gracza: name, draw i traits — gotowy zawodnik, jego obrazek na kartkę i cechy; null — własny rysunek.
 * @typedef {{ name: string | null, draw: ((ctx: CanvasRenderingContext2D, size: { width: number, height: number }) => void) | null,
 *   traits: Readonly<Record<string, number>> | null }} Picked
 */

/**
 * Wstawia kartkę z paletą, miernikiem tuszu i paskami cech do widoku, który jest już na stronie. Bez wybranej części kartka nie rysuje:
 * mówi, że trzeba ją wybrać, i zwraca uwagę na paletę; bez tuszu mówi, jak go odzyskać. Wybór części w trakcie ścierania
 * wraca do pióra — kto wybiera część, chce ją rysować. „Gotowy” działa zawsze, bo gotowym zawodnikiem da się grać bez
 * rysunku, a wyróżnia się dopiero wtedy, gdy z rysunku powstaje zawodnik.
 * @param {{
 *   view: HTMLElement,
 *   stage: HTMLElement,
 *   tools: HTMLElement,
 *   drawing: ReturnType<typeof import('../drawing/strokes.js').createDrawing>,
 *   preview: (snapshot: object) => {
 *     advice: { type: string, part: string | null } | null,
 *     strokes: number[],
 *     traits: Readonly<Record<string, number>> | null,
 *     draw: (ctx: CanvasRenderingContext2D, size: { width: number, height: number }, style: { paper: string }) => void,
 *   },
 *   loadPick: () => Promise<((missing: string) => Promise<Picked | null>) | null>,
 *   onReady: (ready: boolean, name: string | null) => void,
 * }} options stage, tools — scena i pasek narzędzi widoku (createSheet); miernik, cechy i paleta stają w widoku zaraz za
 *   sceną, a „Gotowy” na końcu paska; preview — co silnik rozumie z migawki rysunku (K-1): wskazówka albo null, numery
 *   kresek, których dotyczy, cechy (null — nie ma kręgosłupa) i rysowanie szkieletu; loadPick — wczytuje okno wyboru zawodnika (null — nie da się go otworzyć):
 *   missing to zdanie, czego brakuje rysunkowi, gdyby nie dało się nim walczyć, a null w odpowiedzi — rezygnacja;
 *   onReady — gracz potwierdził gotowość (name — gotowy zawodnik, null — rysunek) albo ją cofnął: kartka zmieni się
 *   dopiero po showLobby
 * @returns {{
 *   whenFree: ReturnType<typeof createSheet>['whenFree'],
 *   showLobby: (state: { ready: boolean, opponent: 'absent' | 'drawing' | 'ready' }) => void,
 *   showRefused: () => void,
 *   showLeft: () => void,
 *   destroy: () => void,
 * }} showLobby — własna gotowość (kartka zablokowana) i stan przeciwnika; showRefused — host odrzucił zawodnika;
 *   showLeft — przeciwnik wyszedł z walki, dlatego gracz znowu widzi kartkę
 */
export function createFighterSheet({ view, stage, tools, drawing, preview, loadPick, onReady }) {
  const paper = getComputedStyle(view).getPropertyValue('--paper').trim();
  let shown = null; // podgląd bieżącego rysunku; null — pusta kartka albo jeszcze nie policzony
  const adviceText = (advice = shown?.advice) => {
    if (!advice) return '';
    const { type, part } = advice;
    return t(ADVICE[part === null ? type : `${type} ${part}`]);
  };
  let lobby = { ready: false, opponent: 'absent' };
  let picked = { name: null, draw: null, traits: null }; // ostatni potwierdzony wybór

  // Tusz przerwał kreskę albo nie pozwolił jej zacząć. Mówi o tym zdanie zamiast wskazówki, dopóki gracz czegoś nie
  // zetrze ani nie cofnie: bez tego żadnej wskazówki i tak nie da się wykonać.
  let inkOut = false;
  let choiceNews = null; // zdanie o wybranej pozycji (CHOICE_NEWS), dopóki gracz niczego nią nie narysował
  // Zawodnik może walczyć, ale nie ma oczu (D-34): samo przypomnienie, bo „Gotowy” i tak działa.
  const eyesReminder = () =>
    shown !== null && shown.advice === null && !hasEyes(drawing.strokes) ? t('sheet.noEyes') : '';
  const showMessage = () => {
    if (lobby.ready) sheet.say(t(WAITING[lobby.opponent]));
    else if (choiceNews !== null) sheet.say(t(choiceNews));
    else sheet.say(inkOut ? t('duel.inkOut') : adviceText() || eyesReminder());
  };

  const meter = createInkMeter();
  const bars = createTraitBars({ colors: fighterPartColors });
  const pen = createInkPen(drawing, {
    limit: APP_CONFIG.fighterInkLimit,
    onLevel: meter.show,
    onEmpty: () => {
      inkOut = true;
      choiceNews = null; // zdanie o ozdobach nie może zasłonić powodu, dla którego kreski nie ma
      showMessage();
    },
  });
  // Na początku nic nie jest wybrane (decyzja użytkownika 2026-12-23): kartka nie rysuje, tylko prosi o wybór, więc nie
  // powstaje kreska przypadkowej części.
  const palette = createPartPalette({
    label: t('duel.parts'),
    parts: Object.entries(PART_LABELS).map(([name, label]) => ({ name, label: t(label), color: fighterPartColors[name] })),
    onChoose: (part) => {
      sheet.usePen();
      choiceNews = CHOICE_NEWS[part] ?? null;
      showMessage(); // zamiast prośby o wybór części
      sheet.requestRedraw(); // manekin wyróżnia wybraną część
    },
  });
  // Za sceną, a przed piórami — w takiej kolejności gracz z niej korzysta i czyta ją czytnik ekranu. Przed kartką,
  // bo miernik, cechy i paleta zmniejszają scenę, a kartka mierzy ją od razu.
  const supplies = document.createElement('div');
  supplies.className = 'supplies';
  supplies.append(meter.element, bars.element, palette.element);
  stage.after(supplies);
  // Kto nie chce rysować, nie domyśli się, że gotowi zawodnicy są pod „Ready”, więc pusta kartka mówi o nich sama.
  const pickButton = document.createElement('button');
  pickButton.type = 'button';
  pickButton.className = 'button fighter__pick';
  pickButton.textContent = t('duel.pick.open');
  const sheet = createSheet({
    name: 'fighter',
    stage,
    tools,
    dialogParent: view,
    drawing,
    label: t('duel.sheetLabel'),
    hint: t('duel.sheetHint'),
    pen,
    roles: {
      colors: fighterPartColors,
      next: () => palette.chosen(),
      allowed: () => {
        if (palette.chosen() !== null) return true;
        sheet.say(t('duel.pickPart'));
        palette.ask();
        return false;
      },
    },
    // Oczy manekina pokazują miejsce i własnych, i gotowych.
    drawEmpty: (ctx, size) =>
      drawFighterGuide(ctx, size, {
        colors: fighterPartColors,
        chosen: palette.chosen() === eyeSpotRole ? 'eye' : palette.chosen(),
      }),
    drawUnder: (ctx, size) => {
      if (!shown || shown.strokes.length === 0) return;
      ctx.save();
      applySheetTransform(ctx, drawing, size);
      ctx.strokeStyle = HALO.color;
      ctx.fillStyle = HALO.color;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      for (const index of shown.strokes) {
        drawStroke(ctx, haloOf(drawing.strokes[index]));
      }
      ctx.restore();
    },
    drawOver: (ctx, size) => shown?.draw(ctx, size, { paper }),
    emptyAction: pickButton,
  });

  const readyButton = document.createElement('button');
  readyButton.type = 'button';
  readyButton.className = 'button fighter__ready';
  readyButton.textContent = t('duel.ready');
  tools.append(readyButton);

  // Pokazuje podgląd, który już jest policzony: rozpoznanie gęstej postaci trwa na telefonie ułamek sekundy, więc sama
  // zmiana gotowości go nie powtarza.
  const showPreview = () => {
    readyButton.classList.toggle('button--primary', !lobby.ready && shown !== null && shown.advice === null);
    bars.show((lobby.ready ? picked.traits : null) ?? shown?.traits ?? null);
    showMessage();
    sheet.requestRedraw();
  };
  let timer = 0;
  const update = () => {
    clearTimeout(timer);
    shown = drawing.isEmpty ? null : preview(drawing.snapshot());
    showPreview();
  };

  // Okno wyboru wczytuje się dopiero przy pierwszym otwarciu, a w tym czasie gracz może zacząć następną kreskę, więc
  // samo otwarcie też czeka na jej koniec.
  let isGone = false;
  let isPicking = false;
  const pickFighter = async () => {
    if (isPicking) return;
    isPicking = true;
    readyButton.disabled = true;
    pickButton.disabled = true;
    const open = await loadPick();
    if (isGone) return;
    readyButton.disabled = false;
    pickButton.disabled = false;
    if (open === null) {
      isPicking = false;
      return;
    }
    sheet.whenFree('pick', async () => {
      // Odświeżony gość mógł w tym czasie wrócić do meczu, który zakrył kartkę.
      if (view.inert) {
        isPicking = false;
        return;
      }
      update(); // podgląd ostatniej kreski mógł jeszcze czekać
      const missing = shown === null ? t('bot.drawnMissing') : t('duel.pick.missing', { advice: adviceText() || t('duel.refused') });
      const choice = await open(missing);
      isPicking = false;
      if (isGone) return;
      readyButton.focus(); // przycisk z pustej kartki mógł zniknąć razem z fokusem
      if (choice === null) return;
      picked = choice;
      onReady(true, picked.name);
    });
  };
  pickButton.addEventListener('click', pickFighter);
  readyButton.addEventListener('click', () => {
    // Drugi palec może właśnie rysować: gotowość dotyczy skończonej kreski.
    sheet.whenFree('ready', () => {
      if (lobby.ready) {
        onReady(false, null);
        if (picked.name === null) return; // „Keep drawing”; „Change fighter” od razu pyta o następnego
      }
      pickFighter();
    });
  });
  const unsubscribe = drawing.subscribe(({ type }) => {
    if (type === 'stroke-points' || type === 'sheet') return;
    clearTimeout(timer);
    choiceNews = null;
    if (type === 'stroke-start') return; // podgląd poczeka na koniec tej kreski
    // Nowa kreska niczego nie psuje w poprzednim podglądzie — szkielet nie mruga — ale po usunięciu kresek ich numery
    // i kości są nieaktualne. Cofnięcie usuwa kreski naraz, więc nowy podgląd liczy się zaraz po nim.
    // Usunięcie oddaje też tusz.
    if (type !== 'stroke-end') {
      shown = null;
      inkOut = false;
    }
    const delay = type === 'stroke-end' ? APP_CONFIG.drawing.previewDelayMs : 0;
    timer = setTimeout(() => sheet.whenFree('preview', update), delay);
  });
  // Rysunek z pamięci karty wrócił, zanim powstała kartka: szkielet i powód, dla którego nie ma jeszcze zawodnika, widać
  // od razu, a nie dopiero po następnej kresce.
  if (!drawing.isEmpty) update();

  return {
    whenFree: sheet.whenFree,
    showLobby(next) {
      const wasReady = lobby.ready;
      lobby = next;
      if (lobby.ready !== wasReady) {
        const { name, draw } = picked;
        sheet.setLocked(lobby.ready);
        sheet.showPicture(lobby.ready && draw ? drawBelowMessage(draw) : null);
        supplies.inert = lobby.ready;
        const inReady = name === null ? 'duel.keepDrawing' : 'duel.changeFighter';
        readyButton.textContent = t(lobby.ready ? inReady : 'duel.ready');
        showPreview();
      } else if (lobby.ready) {
        showMessage();
      }
    },
    // Odmowa bez wskazówki — gotowy zawodnik albo rysunek, który u hosta nie przechodzi — ma ogólne zdanie.
    showRefused() {
      inkOut = false;
      const advice = picked.name === null ? adviceText() : '';
      sheet.say(advice || t('duel.refused'), { insist: true });
    },
    // O przeciwniku, z którym nie ma połączenia, mówi komunikat połączenia: nie wiadomo, czy wyszedł.
    showLeft() {
      if (lobby.opponent !== 'absent') sheet.say(t('duel.left'), { insist: true });
    },
    destroy() {
      isGone = true;
      clearTimeout(timer);
      unsubscribe();
      readyButton.remove();
      pickButton.remove();
      sheet.destroy();
      pen.destroy();
      palette.destroy();
      supplies.remove();
    },
  };
}
