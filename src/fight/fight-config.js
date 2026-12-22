// Wszystkie parametry Pojedynku w jednym miejscu (§3.6, §4.5) — logika w fight/ nie trzyma liczb w kodzie.
// Grupy rosną razem z etapami: rozpoznanie części rysunku (E11), ciało i arena (E12), sterowanie (E13), ciosy (E14).
// Parametry wspólnego silnika Zabawy są osobno, w creature/creature-config.js.

export const FIGHT_CONFIG = Object.freeze({
  // Rozpoznanie części ciała z kresek (fighter-parts.js, E11-02). Odległości są ułamkami wielkości postaci, więc mała
  // i duża postać rozpoznają się tak samo; między kreskami liczy się przerwa między brzegami tuszu, a nie osiami.
  parts: Object.freeze({
    // Wielkość postaci to przekątna ramki tuszu, ale najwyżej tyle przekątnych kręgosłupa: ręka narysowana daleko od
    // ciała powiększa ramkę, a nie ciało. Dolne granice chronią postać z malutkim kręgosłupem i postać niewiele
    // większą od grubości pióra.
    maxSpinesPerFigure: 4,
    minFigureShare: 0.35,
    minFigureWidths: 10,
    // Odstęp próbek wzdłuż kresek i limit ich liczby w całym rysunku — przy największym rysunku K-1 próbki są rzadsze,
    // więc koszt (kwadrat liczby próbek) ma górną granicę.
    sampleStep: 0.01,
    maxSamples: 4000,
    // Kreska bliżej niż tyle od kręgosłupa leży na ciele: tam część się zaczepia i tam kreska przechodząca przez
    // ciało dzieli się na dwie części (jedna kreska od dłoni do dłoni to dwie ręce).
    contactGap: 0.03,
    // Postać musi być połączona (D-24): część dotyka ciała albo innej części. Przerwa do tylu to jeszcze niedokładność
    // palca, a większa znaczy, że część jest oderwana — zawodnik nie powstaje, a gracz dowiaduje się, co połączyć.
    joinGap: 0.05,
    // Kreska, która tylko zbliża się do ciała (zwisająca ręka), nie przechodzi przez nie: dzieli ją dopiero miejsce
    // bliżej niż ten ułamek contactGap.
    crossingShare: 0.35,
    // Odcinek poza ciałem krótszy niż tyle najdłuższego w tej kresce to zawijas przy ciele, a nie osobna część.
    shortRun: 0.15,
    // Koniec kreski bliżej niż tyle od innej kreski tej samej roli łączy je: dłoń z ręką, palec z dłonią, kawałki
    // po gumce. Samo przecięcie (skrzyżowane nogi) nie łączy.
    linkGap: 0.03,
    // Kreska, której początek i koniec się stykają, jest pętlą (koło, owal rękawa), gdy ma co najmniej tyle przekątnych
    // swojej ramki: krótsza to zygzak, który przypadkiem wrócił w to samo miejsce.
    loopRatio: 2,
    // Kreski biegnące obok siebie (ten ułamek krótszej w zasięgu linkGap) to jedna część: kilka pociągnięć, zamazanie.
    // Dwie kreski z ciała muszą być blisko siebie także na końcach — inaczej to nogi w wąskim rozkroku.
    alongsideShare: 0.7,
    // Dwie kreski wychodzące z ciała, które spotykają się na drugim końcu, to obrys jednej kończyny albo dwie nogi ze
    // stykającymi się stopami. Obrys wychodzi z ciała w odstępie (co najmniej ten ułamek odstępu w połowie drogi)
    // i może być krępy: odstęp do tylu odległości od ciała do dłoni. Kreski z jednego miejsca są obrysem tylko
    // wtedy, gdy rozchodzą się mało i same stykają się końcami. Głowa nie ma tych granic: połówki koła rozchodzą
    // się szeroko.
    outlineMiddle: 1 / 3, // środkowa część drogi, w której mierzy się odstęp
    outlineRootShare: 0.5,
    outlineSpread: 0.8,
    narrowSpread: 0.27,
    // Kreska leżąca w tylu wewnątrz obrysu części (usta w głowie) jest z nią połączona, choć nie dotyka jej tuszu.
    insideShare: 0.7,
    // Ślad mniejszy niż tyle największej części tej roli jest jej szczegółem (ucho, guzik), a nie osobną częścią.
    // Zaczepiony na ciele może być mniejszy: mała ręka obok wielkiej to wybór gracza (D-24).
    detailSize: Object.freeze({ head: 0.45, arm: 0.25, leg: 0.25 }),
    rootedDetailSize: 0.12,
    // Najwięcej części poza kręgosłupem. To granica kosztu, a nie wyobraźni (D-24): nadmiarowe, najmniejsze części
    // zostają na rysunku i poruszają się z tą, z której wyrastają. Dwie postacie z tyloma częściami mieszczą się
    // w budżecie klatki telefonu (pomiar E12-04).
    maxParts: 24,
  }),
  // Szkielet z części (fighter-parser.js, ink-axis.js, E11-02). Długości są ułamkami wielkości postaci.
  skeleton: Object.freeze({
    // Siatka, na której liczy się oś tuszu, najdłuższe połączenie sąsiednich komórek (co najmniej trzy komórki)
    // i odstęp punktów osi przed wygładzeniem.
    cell: 0.01,
    link: 0.035,
    axisStep: 0.025,
    // Część dotykająca ciała dwoma końcami to obrys, gdy końce dzieli najwyżej tyle jej głębokości; szerzej
    // rozstawione to np. bark i dłoń oparta na biodrze.
    outlineRootWidth: 1,
    // Odcinek łańcucha ma mniej więcej tę długość, w granicach liczby węzłów: dłuższa część dostaje więcej zgięć.
    // Ręka i noga mają co najmniej łokieć i kolano. Koszt i ruch sprawdzone w E12-04.
    segment: 0.1,
    // Głowa ma węzeł w środku, bo to jego promień daje kształt koła (końce mają promień kreski).
    minNodes: Object.freeze({ spine: 3, head: 3, arm: 3, leg: 3 }),
    maxNodes: 7,
    // Oś części szerokiej w stosunku do długości prostuje się: od pierwszego stosunku (szerokość to zasięg tuszu
    // w poprzek osi) stopniowo, od drugiego zupełnie. Tusz daleko od zgiętej osi nie ma na niej jednego miejsca
    // i rwałby się w ruchu (głowa kota, której oś skręca do jednego ucha), a szeroka część i tak zgina się w całości.
    straightInkShare: 0.9, // zasięg, w którym mieści się tyle tuszu części — pojedynczy włos osi nie prostuje
    straightFrom: 0.15,
    straightFull: 0.35,
    // Najkrótszy łańcuch: część narysowana kropką też ma kierunek (węzły w jednym miejscu dałyby NaN w skórze).
    minLength: 0.03,
  }),
  // Masa i promień węzłów z tuszu (fighter-parser.js, E11-02); ruch z tymi wartościami sprawdzony w E12-04.
  body: Object.freeze({
    // Jednostka masy: tyle kreski (ułamek wielkości postaci), ile ma jeden odcinek łańcucha. Węzeł ręki narysowanej
    // jedną kreską waży więc około 1, a węzeł tułowia z obrysu kilka razy więcej.
    massUnit: 0.1,
    // Widełki masy węzła: węzeł prawie bez tuszu nie może mieć masy bliskiej zeru (psułaby krok fizyki),
    // a zamazana część nie może ważyć tyle, żeby nic jej nie ruszyło.
    minMass: 0.3,
    maxMass: 8,
    // Promień węzła obejmuje tyle tuszu wokół niego: pojedyncza odstająca kreska (palec, włos) go nie powiększa.
    radiusPercentile: 0.9,
  }),
  // Ciało zawodnika na wspólnym silniku (fighter-body.js, E12-01). Wartości wyjściowe — grawitacja, podłoże, tłumienie,
  // szturchnięcie — są wspólne z Zabawą (creature-config.js, grupa body); tu stoi tylko to, co zależy od części ciała.
  motion: Object.freeze({
    // Jak szybko część wraca do pozy z rysunku (Hz): kręgosłup sztywniej, reszta luźniej, więc dobija za ciałem.
    // Kończyny przy 2,5 bujały się po szturchnięciu za długo (pomiar E12-03).
    stiffnessHz: Object.freeze({ spine: 4, head: 3.5, arm: 3.5, leg: 3.5 }),
    // Po ogłuszeniu siła wraca do mięśni przez tyle sekund: skok od razu do pełnej podrywał postać z ziemi.
    wakeS: 0.3,
    // Parametry ciała inne niż wspólne (creature-config.js, grupa body). Tu stroi się zawodnika (E13), żeby nie zmienić
    // po cichu Zabawy. Stojący zawodnik pchnięty z boku odskakuje niskim łukiem: samo pchnięcie po podłożu zjadało
    // tarcie i wyglądało jak przesunięcie pionka (pokeLift — ile co najmniej unosi, pokeSide — ile siły idzie w bok).
    // Stuknięcie gracza celuje przez środek masy (controls.js), więc obrotu ma dawać mało: przy 0,2 zawodnik po skoku
    // z miejsca lądował przechylony o 13–35° i tracił czas na wstawanie (pomiar E13-01), przy 0,1 — o 7–18° przy
    // najmocniejszym stuknięciu.
    body: Object.freeze({ pokeLift: 0.3, pokeSide: 0.75, pokeSpin: 0.1 }),
  }),
  // Sterowanie (controls.js, E13): zamiary gracza zamienione na ruch jego zawodnika. Długości w wielkościach postaci,
  // czasy w sekundach. Wartości wstępne z pomiaru E13-01 na sześciu zawodnikach; odczucie stroi się w piaskownicy.
  controls: Object.freeze({
    // Energia (E13-02): mechanizm wspólny z Zabawą (createEnergy, K-3), liczby zawodnika. Każde działanie kosztuje
    // część pełnej energii (koszty stoją przy działaniach), a czego brakuje, o tyle działanie jest słabsze.
    energy: Object.freeze({
      // Ile wraca na sekundę: na platformie pełna w sekundę — ma jej brakować po serii, a nie przy zwykłym ruchu
      // susami — a w powietrzu prawie wcale, żeby stukaniem od dołu nie dało się latać.
      groundRate: 1,
      airRate: 0.1,
      // Najsłabsze działanie na podłożu (część pełnego): bez energii zawodnik drgnie, a nie zamiera. W powietrzu
      // tego nie ma — gęste stukanie składałoby się na lot bez końca.
      weakPush: 0.2,
    }),
    tap: Object.freeze({
      // Stuknięcie działa, gdy palec jest w zawodniku albo najwyżej tyle od jego sylwetki: na telefonie postać ma
      // ok. 120 pikseli, a palec zasłania jej trzecią część — trzeba móc stuknąć obok.
      reach: 0.5,
      // Siła jako mnożnik zwykłego szturchnięcia (pokeSpeed): krótkie stuknięcie i przytrzymane przez chargeS. Od dołu
      // to skok na 0,25–0,9 wielkości postaci, a z boku sus na 0,3–1,1 — pełne ładowanie nie przenosi przez całą
      // platformę (3 wielkości); przy 1,7 sus z boku kończył się za krawędzią.
      minStrength: 0.8,
      maxStrength: 1.5,
      chargeS: 0.6,
      // Koszt krótkiego i w pełni naładowanego stuknięcia (części pełnej energii). Prędkości stuknięć w krótkiej
      // serii się sumują, więc pełna energia ma dawać niewiele więcej ruchu niż jedno naładowane stuknięcie — kadr
      // mieści właśnie taki skok. Przy 0,5 i 0,8 seria krótkich od dołu (20 na sekundę) wynosi na 1,03 wielkości
      // postaci, a naładowane z krótkim zaraz po nim na 1,33; przy 0,4 i 0,6 było to 1,61 i 2,08, ponad kadr
      // (pomiar E13-02). Naładowane daje o szóstą część więcej ruchu za tę samą energię: przytrzymanie ma się opłacać.
      minCost: 0.5,
      maxCost: 0.8,
      // Tyle kończyna najbliższa stuknięciu jest „uderzająca” (ciosy: E14) — mniej więcej czas susa do przeciwnika.
      strikeS: 0.5,
    }),
    // Szarża (E13-03): proca zaczepiona na zawodniku. Naciąg to odległość palca od środka masy, a całe ciało dostaje
    // dokładnie prędkość wystrzału w przeciwną stronę — nie dodaje się ona do tej, którą miało.
    dash: Object.freeze({
      // Naciąg krótszy niż minPull to rezygnacja (palec puszczony przy zawodniku), a od maxPull siła jest pełna:
      // na telefonie to przeciągnięcie o ok. 120 pikseli.
      minPull: 0.3,
      maxPull: 1.2,
      // Prędkość wystrzału (wielkości/s) przy najkrótszym i pełnym naciągu. Po platformie to 1,1–1,8 wielkości postaci
      // — od zasięgu naładowanego stuknięcia do odległości z zapasem między miejscami startu (1,5) — a w górę najwyżej
      // 0,9, czyli w kadrze. Przy 3,8 szarża z miejsca startu kończyła się za drugą krawędzią (pomiar E13-03).
      minSpeed: 2.4,
      maxSpeed: 3,
      // Stojący zawodnik nie wbija się w platformę: leci co najmniej takim łukiem (jak przy stuknięciu, pokeLift),
      // a część wystrzału skierowana w dół przepada.
      lift: 0.3,
      // Duży koszt (części pełnej energii) i przerwa, zanim szarży da się użyć znowu.
      minCost: 0.6,
      maxCost: 0.9,
      cooldownS: 1.5,
      // Tyle po wystrzale ręce i nogi są „uderzające”, a zawodnik „w szarży” (mnożnik ciosu: E14) — czas lotu
      // na pełnym naciągu.
      strikeS: 0.6,
    }),
    // Obrona (E13-04): stan zawodnika — okno parowania, potem blok. Co obrona robi z ciosem, liczy E14.
    guard: Object.freeze({
      // Naciśnięcie otwiera okno parowania na tyle sekund, także gdy palec od razu puści; kto trzyma dłużej, blokuje.
      parryS: 0.2,
      // Koszt naciśnięcia (część pełnej energii): bez tylu obrony nie ma.
      parryCost: 0.15,
      // Blok zabiera tyle energii na sekundę i nie daje jej wracać — pełna starcza na ok. 2 s — a bez energii pęka.
      blockDrain: 0.4,
      // Przerwa po obronie, w której nic nie sparowano: przez tyle sekund nie da się jej włączyć znowu. Bez niej
      // parowanie dałoby się powtarzać bez ryzyka.
      recoverS: 0.5,
    }),
  }),
  scene: Object.freeze({
    // Atrament postaci, gdy kontener sceny nie ma zmiennej CSS --ink — jak w scenie stworka.
    fallbackInk: '#1b1d22',
    // Wolne miejsce wokół postaci w podglądzie pozy z rysunku, w wielkościach postaci.
    margin: 0.12,
    // Krycie tuszu pod rentgenem: rysunek zostaje widoczny, a szkielet jest na wierzchu.
    inkUnderXray: 0.3,
    // Platforma w kolorze atramentu: wypełnienie i linia góry (grubość w jednostkach areny).
    platformAlpha: 0.14,
    platformLine: 8,
    // Linia celowania szarży (E13-03) w kolorze atramentu, grubości w jednostkach areny: blada gumka procy od
    // zawodnika do palca i strzałka wystrzału. Strzałka pokazuje pierwsze flightS sekundy lotu, więc jej długość
    // rośnie z naciągiem; grot ma head wielkości postaci i ramiona odchylone o headAngle stopni. Strzałka blednie,
    // gdy szarża teraz tak nie wystrzeli: w przerwie, w obronie, przy ogłuszeniu albo gdy brakuje energii.
    aim: Object.freeze({ band: 5, bandAlpha: 0.3, line: 12, alpha: 0.85, waitAlpha: 0.25, flightS: 0.25, head: 0.09, headAngle: 28 }),
    // Pierścień ładowania stuknięcia przy palcu (E13-05): blady tor i łuk, który domyka się z siłą. Rozmiary
    // w pikselach ekranu (CSS), bo pierścień ma wystawać spod palca tak samo na telefonie i na komputerze.
    charge: Object.freeze({ radiusPx: 34, linePx: 5, trackAlpha: 0.2, alpha: 0.85 }),
    // Obręcz obrony wokół zawodnika (E13-05): promień w wielkościach postaci, grubości w jednostkach areny. W oknie
    // parowania jest gruba i mocna — trwa ułamek sekundy, więc ma być widać, że się otworzyło — a w bloku cieńsza.
    guard: Object.freeze({ radius: 0.6, parryLine: 14, parryAlpha: 0.9, blockLine: 8, blockAlpha: 0.55 }),
  }),
  // Rentgen (fighter-xray.js, E11-04): wymiary w wielkościach postaci, żeby szkielet był czytelny w każdej skali.
  xray: Object.freeze({
    bone: 0.012,
    joint: 0.016,
    root: 0.024,
    radiusAlpha: 0.14,
  }),
  arena: Object.freeze({
    // Wielkość każdej postaci w jednostkach areny: przekątna ramki całego tuszu.
    fighterSize: 400,
    // Platforma (E12-02): trzy wielkości postaci — dość miejsca na odskok, a krawędź zawsze jest blisko. Zawodnicy
    // stają po obu stronach środka, w równej odległości od siebie i od krawędzi. Wartości wstępne: wyważa je E18.
    platformHalfWidth: 600,
    startOffset: 300,
    // Kadr kamery: jedna wielkość postaci za każdą krawędzią, u góry postać z podskokiem, na dole tyle, żeby było widać
    // spadanie. Proporcje są bliskie ekranowi w poziomie.
    viewSide: 1000,
    viewAbove: 800,
    viewBelow: 350,
    // Granica wypadnięcia leży o tyle za kadrem (pół postaci): wypada dopiero ten, kogo nie widać już w kadrze.
    outMargin: 200,
  }),
  world: Object.freeze({
    // Największy uwzględniany skok czasu między klatkami (§4.4), jak w Zabawie.
    maxFrameMs: 100,
  }),
  eyes: Object.freeze({
    // Najmniejszy promień gotowego oka (D-34) w wielkościach postaci: tyle ma oko postawione stuknięciem.
    readyRadius: 0.03,
    // Kreska leżąca w oku jest jego źrenicą, gdy oko jest co najmniej tyle razy większe; oczy podobnej wielkości
    // narysowane tuż obok siebie to dwoje oczu (jak w creature-config.js).
    pupilSizeRatio: 1.5,
  }),
});
