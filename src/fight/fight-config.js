// Wszystkie parametry Pojedynku w jednym miejscu (§3.6, §4.5) — logika w fight/ nie trzyma liczb w kodzie.
// Grupy rosną razem z etapami: rozpoznanie części rysunku (E11), ciało i arena (E12), sterowanie (E13), ciosy (E14),
// mecz i bot (E16).
// Parametry wspólnego silnika Zabawy są osobno, w creature/creature-config.js.

export const FIGHT_CONFIG = Object.freeze({
  // Rozpoznanie części ciała z kresek (fighter-parts.js, E11-02). Odległości są ułamkami wielkości postaci, więc mała
  // i duża postać rozpoznają się tak samo; między kreskami liczy się przerwa między brzegami tuszu, a nie osiami.
  parts: Object.freeze({
    // Wielkość postaci to przekątna ramki tuszu, ale najwyżej tyle przekątnych ciała (kręgosłupa z tułowiem): ręka
    // narysowana daleko od ciała powiększa ramkę, a nie ciało. Dolne granice chronią postać z malutkim kręgosłupem
    // i postać niewiele większą od grubości pióra.
    maxSpinesPerFigure: 4,
    minFigureShare: 0.35,
    minFigureWidths: 10,
    // Odstęp próbek wzdłuż kresek i limit ich liczby w całym rysunku — przy największym rysunku K-1 próbki są rzadsze,
    // więc koszt (kwadrat liczby próbek) ma górną granicę.
    sampleStep: 0.01,
    maxSamples: 4000,
    // Kreska bliżej niż tyle od kręgosłupa albo tułowia leży na ciele: tam część się zaczepia i tam kreska
    // przechodząca przez ciało dzieli się na dwie części (jedna kreska od dłoni do dłoni to dwie ręce).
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
  // Ozdoby: włosy, kolce, kapelusz (rola `detail`, E20-06). Poruszają się z częścią, której dotykają, a postać jest taka
  // sama jak bez nich — wielkość, cechy i ciosy.
  details: Object.freeze({
    // Ozdoba może wystawać poza postać najwyżej o tyle jej wielkości. Większa maleje na arenie, żeby nie zasłaniała walki.
    // Maleje ona, a nie cała postać: mniejsza postać o tej samej sile i szybkości wygrywała 64–80% rund, bo trudniej ją
    // trafić (pomiar E20-06).
    maxReach: 0.4,
    // Ozdoba zgina się razem z częścią. Gdy sąsiednie punkty kreski trafiają na łańcuch dalej od siebie niż tyle razy na
    // rysunku (tarcza na zgiętej ręce) — i jeszcze o tyle wielkości postaci — w ruchu by się rozerwała, więc w całości
    // trzyma się jednego miejsca.
    maxStretch: 3,
    stretchSlack: 0.02,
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
    // Długość komórki profilu tuszu wzdłuż osi (ink-profile.js, E14-02), z którego wynika koło mieszczące się
    // w narysowanym kształcie: z taką dokładnością koło trafia w środek głowy.
    profileStep: 0.0125,
    // Węzeł opuszcza równy rozstaw (staje w środku głowy na długiej szyi, przy tępym końcu dłoni), gdy tusz wystaje
    // wtedy z kształtu kolizji o placeGain mniej albo gdy pole tuszu poza kształtem — długość kresek razy to, jak
    // daleko wystają, w wielkościach postaci — maleje o placeArea. 1% wielkości to na telefonie około piksela.
    // Samo drżenie ręki, nawet mocne (±1% wielkości), daje na zwykłej kresce najwyżej 0,7% i pole 0,0022 (pomiar
    // E14-02 na 200 częściach); dłonie i stopy z obrysu dają 1,2–1,7%, głowy na szyjach 4,1–4,7%, a głowa
    // z czułkami, które wystają w każdym układzie, tylko 0,5% — ale pole 0,006.
    placeGain: 0.01,
    placeArea: 0.004,
    // Najdłuższy odcinek łańcucha przy przesuniętym węźle to najwyżej tyle najkrótszego. Krzywa skóry liczy styczną
    // z sąsiednich węzłów, więc bardzo krótki odcinek obok długiego wygina ją (przy stosunku 5 — w pętlę), a tusz
    // rwie się w zgięciu: przy 4,5 rozejście sąsiednich punktów kreski było dwa razy większe niż przy równych
    // odcinkach (pomiar E14-02).
    maxSpanRatio: 2.5,
  }),
  // Masa i promień węzłów z tuszu (fighter-parser.js, E11-02); ruch z tymi wartościami sprawdzony w E12-04.
  body: Object.freeze({
    // Jednostka masy: tyle kreski (ułamek wielkości postaci), ile ma jeden odcinek łańcucha. Węzeł ręki narysowanej
    // jedną kreską dostaje więc około 1, a węzeł tułowia z obrysu kilka razy więcej. Na koniec wszystkie masy są
    // przeliczane tak, żeby cały zawodnik ważył tyle, ile wynika z cech (figureMass), więc liczą się ich proporcje.
    massUnit: 0.1,
    // Widełki masy węzła: węzeł prawie bez tuszu nie może mieć masy bliskiej zeru (psułaby krok fizyki),
    // a zamazana część nie może ważyć tyle, żeby nic jej nie ruszyło.
    minMass: 0.3,
    maxMass: 8,
    // Promień węzła obejmuje tyle tuszu wokół niego: pojedyncza odstająca kreska (palec, włos) go nie powiększa.
    radiusPercentile: 0.9,
    // Masa całego przeciętnego zawodnika, w tych samych jednostkach (fighter-traits.js). Ruch jednego ciała od niej nie
    // zależy — liczy się tylko stosunek mas dwóch ciał, które się zderzają.
    figureMass: 30,
  }),
  // Cechy z proporcji rysunku (fighter-traits.js, E18-01, D-27).
  traits: Object.freeze({
    // Udział tuszu, przy którym pasek cechy jest pełny: dwa razy tyle, ile ma typowa postać. Tusz ponad to nic nie daje.
    full: Object.freeze({ weight: 0.68, jump: 0.48, sight: 0.46 }),
    // Zasięg pustego i pełnego paska: o ile części, które ranią, wyprzedzają głowę i tułów, w wielkościach postaci.
    reach: Object.freeze([0, 0.3]),
    // Siła ciosu ma trzy źródła, z podanym udziałem w pasku: krótki zasięg, środek masy wysoko nad stopami (height — od,
    // do, w wielkościach postaci) i grube kończyny (thickness — ich udział tuszu na jedną wielkość postaci długości, przy
    // którym to źródło jest pełne). Pierwsze dwa wyrównują to, co postać ma albo traci sama z siebie: kto sięga dalej,
    // trafia pierwszy, a kto nosi ciężar wysoko, częściej się przewraca — leży albo wstaje przez 40% rundy, a niski przez
    // 15% (pomiar E18-02). Udziały są z dopasowania siły 240 losowych postaci w 6400 rundach botów.
    power: Object.freeze({ short: 0.5, tall: 0.3, thick: 0.2, height: Object.freeze([0.3, 0.6]), thickness: 0.84 }),
    // O ile pusty pasek osłabia, a pełny wzmacnia (ujemne: odwrotnie): zadawane obrażenia, masę, przyjmowane obrażenia,
    // siłę stuknięcia, powrót energii na platformie, okno parowania i to, o ile trafienie w głowę boli mocniej.
    spread: Object.freeze({ damage: 0.34, mass: 0.25, hurt: -0.12, spring: 0.06, rest: 0.2, parry: 0.5, headache: -1.5 }),
  }),
  // Ciało zawodnika na wspólnym silniku (fighter-body.js, E12-01). Wartości wyjściowe — grawitacja, podłoże, tłumienie,
  // szturchnięcie — są wspólne z Zabawą (creature-config.js, grupa body); tu stoi tylko to, co zależy od części ciała.
  motion: Object.freeze({
    // Jak szybko część wraca do pozy z rysunku (Hz): kręgosłup sztywniej, reszta luźniej, więc dobija za ciałem.
    // Kończyny przy 2,5 bujały się po szturchnięciu za długo (pomiar E12-03).
    // Ogon i skrzydło mają tylko gotowi zawodnicy (D-35).
    stiffnessHz: Object.freeze({ spine: 4, head: 3.5, arm: 3.5, leg: 3.5, tail: 3, wing: 3 }),
    // Po ogłuszeniu siła wraca do mięśni przez tyle sekund: skok od razu do pełnej podrywał postać z ziemi.
    wakeS: 0.3,
    // Parametry ciała inne niż wspólne (creature-config.js, grupa body). Tu stroi się zawodnika (E13), żeby nie zmienić
    // po cichu Zabawy. Stojący zawodnik pchnięty z boku odskakuje niskim łukiem: samo pchnięcie po podłożu zjadało
    // tarcie i wyglądało jak przesunięcie pionka (pokeLift — ile co najmniej unosi, pokeSide — ile siły idzie w bok).
    // Stuknięcie gracza celuje przez środek masy (controls.js), więc obrotu ma dawać mało: przy 0,2 zawodnik po skoku
    // z miejsca lądował przechylony o 13–35° i tracił czas na wstawanie (pomiar E13-01), przy 0,1 — o 7–18° przy
    // najmocniejszym stuknięciu.
    body: Object.freeze({ pokeLift: 0.3, pokeSide: 0.75, pokeSpin: 0.1, gravity: 5 }),
    // Zawodnik ze skrzydłami (D-35). Mniejsza grawitacja: opada wolniej, więc każdy ruch niesie go dalej i dłużej — bot
    // liczy to w tym samym stosunku. Prostuje się wolniej: rozpięte skrzydła to długie ramiona, a przy zwykłej prędkości
    // hydra leżąca na plecach toczyła się po nich dalej i spadała z platformy (2 z 36 obrotów, pomiar E16-05).
    wings: Object.freeze({ gravity: 4, balanceSpin: 3 }),
  }),
  // Zwrot do przeciwnika (facing.js, E16-06). Długości w wielkościach postaci.
  turn: Object.freeze({
    // Przeciwnik musi być o tyle po drugiej stronie środka ciała: gdy stoją w jednym miejscu, nikt się nie obraca.
    gap: 0.15,
    // Przerwa między zwrotami i czas obrotu na ekranie (s): fizyka odwraca ciało od razu, a widać krótki obrót.
    waitS: 0.35,
    showS: 0.18,
    // Kto nie ma miejsca na zwrot, próbuje znowu po tylu sekundach: sprawdzenie porównuje wszystkie części dwóch ciał.
    retryS: 0.05,
    // Mocniej przechylony (rad) najpierw wstaje: odbicie leżącego przerzuciłoby go na drugi bok.
    maxTilt: 0.5,
    // Od jakiego przesunięcia wskazówka mówi, w którą stronę patrzy narysowana postać: oczu od środka głowy (w szerokościach
    // głowy), a gdy patrzą na wprost — środka głowy i środka kończyn od środka tułowia (w wielkościach postaci). Krzywo
    // narysowany patyczak ma głowę przesuniętą o najwyżej kilka setnych, a zwierzę na czterech nogach o jedną trzecią.
    eyeShift: 0.08,
    headShift: 0.15,
    limbShift: 0.1,
  }),
  // Zderzenia zawodników (contacts.js, E14-02). Długości i prędkości w wielkościach postaci.
  contacts: Object.freeze({
    // Przebiegi po stykach w każdym przebiegu poprawek ciała. Przy jednym zderzenie szarż zostawiało sploty, które
    // trzeba było łączyć w strefy (145 z 26 tys. kroków), i rozciągało kończyny o 22%; przy 4 splotów prawie nie ma,
    // a kończyny rozciągają się o 13% (pomiar E14-02). Kosztuje tylko wtedy, gdy ciała są blisko siebie.
    iterations: 4,
    // Zastane nałożenie części (resztka po ciasnym starciu) znika z tą prędkością, bez nadawania ruchu.
    releaseSpeed: 1,
    // Ciała skrzyżowane z zewnątrz — postawione jedno na drugim, długie ręce na miejscach startu — rozsuwają się całe
    // z tą prędkością, aż się rozplączą.
    partSpeed: 1,
    // Zapas przy szukaniu styków: tyle mogą jeszcze przesunąć części poprawki tego podkroku. Gdy przesuną dalej, koniec
    // podkroku szuka styków od nowa, więc mniejszy zapas nie przepuszcza niczego, a przy 0,04 dwie postacie
    // z 25 częściami kosztowały w starciu o jedną czwartą więcej (pomiar E14-02).
    reach: 0.02,
    // Styk bliższy niż tyle jest mierzony w każdym przebiegu po stykach, dalszy tylko w pierwszym.
    nearGap: 0.0025,
    // Zawodnik odwraca się (facing.js), gdy odbite ciało wejdzie w przeciwnika najwyżej tak głęboko jak w zwykłym
    // zderzeniu: bez tego wchodziło w niego do 10% (pomiar E16-06).
    turnDepth: 0.005,
  }),
  // Sterowanie (controls.js, E13): zamiary gracza zamienione na ruch jego zawodnika. Długości w wielkościach postaci,
  // czasy w sekundach. Wartości wstępne z pomiaru E13-01 na sześciu zawodnikach; odczucie stroi się w piaskownicy.
  controls: Object.freeze({
    // Tyle wstecz sięga ślad póz, z którego host odczytuje spóźnione stuknięcie i szarżę gościa (pose-trail.js): na zwykłym
    // łączu dochodzą po 100–200 ms, na słabym do ok. 1 s (E17-04). Starsze liczą się od najstarszej pozy śladu.
    seenS: 1,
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
    // Stuknięcie i szarża uderzają tylko wtedy, gdy była na nie co najmniej taka część potrzebnej energii: słabsze
    // porusza zawodnika, ale nie rani, choćby kilka takich złożyło się na zwykłą prędkość (hits.js).
    strikeShare: 0.5,
    tap: Object.freeze({
      // Stuknięcie działa, gdy palec jest w zawodniku albo najwyżej tyle od jego sylwetki: na telefonie postać ma
      // ok. 95 pikseli (D-42), a palec zasłania jej połowę — trzeba móc stuknąć obok.
      reach: 0.5,
      // Siła jako mnożnik zwykłego szturchnięcia (pokeSpeed): krótkie stuknięcie i przytrzymane przez chargeS. Od dołu
      // to skok na 0,25–0,9 wielkości postaci, a z boku sus na 0,3–1,1 — ze środka platformy (2,6 wielkości do krawędzi)
      // pełne ładowanie nie wynosi za nią nawet najskoczniejszego.
      minStrength: 0.8,
      maxStrength: 1.5,
      chargeS: 0.6,
      // Koszt krótkiego i w pełni naładowanego stuknięcia (części pełnej energii). Prędkości stuknięć w krótkiej
      // serii się sumują, więc pełna energia ma dawać niewiele więcej ruchu niż jedno naładowane stuknięcie — kadr
      // mieści właśnie taki skok. Seria krótkich od dołu (20 na sekundę) wynosi na 0,8–0,95 wielkości postaci,
      // a naładowane z krótkim zaraz po nim na 1,2–1,4; przy 0,4 i 0,6 było to 1,61 i 2,08 (pomiar E13-02, E18-02).
      // Naładowane daje o prawie trzecią część więcej ruchu za tę samą energię: przytrzymanie ma się opłacać. Przy
      // 0,5 samo krótkie stukanie wygrywało ze zwykłym botem 59% rund, a przy 0,55 — 52% (pomiar E18-02).
      minCost: 0.55,
      maxCost: 0.8,
      // Tyle po stuknięciu ręce i nogi są „uderzające” (hits.js) — mniej więcej czas susa do przeciwnika.
      strikeS: 0.5,
    }),
    // Marsz (E16-08, D-39): prędkość przy pełnym wychyleniu drążka i to, jak szybko do niej dochodzi (wielkości/s
    // i wielkości/s²); blockS — tyle po dotknięciu przeciwnika idący w jego stronę jeszcze stoi.
    walk: Object.freeze({ speed: 1.5, accel: 8, blockS: 0.15 }),
    // Szarża (E13-03): proca zaczepiona na zawodniku. Naciąg to odległość palca od środka masy, a całe ciało dostaje
    // dokładnie prędkość wystrzału w przeciwną stronę — nie dodaje się ona do tej, którą miało.
    dash: Object.freeze({
      // Naciąg krótszy niż minPull to rezygnacja (palec puszczony przy zawodniku), a od maxPull siła jest pełna:
      // na telefonie to przeciągnięcie o ok. 115 pikseli.
      minPull: 0.3,
      maxPull: 1.2,
      // Prędkość wystrzału (wielkości/s) przy najkrótszym i pełnym naciągu. Po platformie to 1,1–1,8 wielkości postaci
      // — od zasięgu naładowanego stuknięcia prawie do przeciwnika na miejscu startu (między ciałami ok. 1,9) — a w górę
      // najwyżej 0,9, czyli w kadrze.
      minSpeed: 2.4,
      maxSpeed: 3,
      // Stojący zawodnik nie wbija się w platformę: leci co najmniej takim łukiem (jak przy stuknięciu, pokeLift),
      // a część wystrzału skierowana w dół przepada.
      lift: 0.3,
      // Duży koszt (części pełnej energii) i przerwa, zanim szarży da się użyć znowu. Przy 1,5 s sama szarża wygrywała
      // ze zwykłym botem 68% rund, a z trudnym 63%; przy 2 s — ok. 55% i 43% (pomiar E18-02).
      minCost: 0.6,
      maxCost: 0.9,
      cooldownS: 2,
      // Szarża puszczona najwyżej tyle przed końcem przerwy nie przepada, tylko czeka na niego (early-dash.js, E20-07).
      patienceS: 0.3,
      // Tyle po wystrzale ręce i nogi są „uderzające”, a zawodnik „w szarży” (mocniejszy cios: dashFactor) — czas lotu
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
      // Korekta wstecz (hits.js, §3.6): obrona, którą gość nacisnął, zanim zobaczył cios, a która dotarła po nim, działa
      // jeszcze tyle sekund. Od obrazu u gościa do przyjścia obrony mija zwykle 75–145 ms, a na łączu komórkowym w 1%
      // przypadków 400 (pomiar E17-04); na słabym zwykle ponad 400, więc część obron tam przepada. O tyle później walka
      // ogłasza też nokaut, bo ostatni cios również może zostać sparowany — dlatego nie więcej.
      rewindS: 0.4,
    }),
  }),
  // Ciosy i życie (hits.js, E14-03). Życie i obrażenia są częściami pełnego życia, prędkości — w wielkościach postaci na
  // sekundę. Wyważone w E18-02 turniejami botów; po zmianie uruchom część „balans” testów etapu walki.
  hits: Object.freeze({
    // Prędkość zbliżania, od której dotknięcie jest ciosem. Stuknięcie bez energii dochodzi do 0,26, a zwykłe krótkie
    // ma w medianie 1,0, pełne 2,0, szarża 2,3–2,9 (pomiar E14-03 na siedmiu postaciach).
    minSpeed: 0.4,
    // Obrażenia na jednostkę prędkości: pełne stuknięcie zabiera ok. 12% życia, krótkie 6%, a pełna szarża 21%, więc
    // runda to ok. 5 pełnych szarż albo 8 pełnych stuknięć.
    damagePerSpeed: 0.06,
    // Głowa boli bardziej, a szarża jest droga i ma przerwę, więc jej cios jest mocniejszy, niż wynika z prędkości.
    // Głowa, która sama bije (D-31), wystaje najdalej i obrywa najczęściej, więc boli najwyżej tyle, co strikingHeadFactor:
    // z tą granicą równą 1,5 gotowy smok wygrywał ze zwykłymi botami 34% rund, przy 1,25 — 35%, a z trudnymi 57% i 66%;
    // bez premii za trafienie w nią byłoby to 59% i 69% (pomiar E18-02).
    headFactor: 1.5,
    strikingHeadFactor: 1.25,
    dashFactor: 1.2,
    // Granica jednego ciosu: rozpędzony spadaniem albo cudzym ciosem nie nokautuje od razu.
    maxDamage: 0.4,
    // Jaka część prędkości ciosu liczy się we własnych wielkościach atakującego, a reszta — w standardowych (D-40).
    // Większy porusza się szybciej, bo jego prędkości też są w wielkościach postaci, ale łatwiej w niego trafić: przy 0
    // hydra (330 jednostek) wygrywała 56–60% rund, przy 0,3 — 46–49%, a przy 1 — 23–28% (pomiar E18-02).
    ownSize: 0.3,
    // Odrzut trafionego: dodatkowa prędkość na jednostkę prędkości ciosu i najniższy łuk stojącego (jak w szarży).
    // Samo zderzenie pełnej szarży przesuwa trafionego o pół wielkości postaci, z odrzutem 0,5 — o całą. Życie i krawędź
    // mają się liczyć obie (D-26): na szerokiej platformie z D-42 wypadnięciem kończy się 20% rund zwykłych botów i 34%
    // trudnych, czyli tyle co na dawnej, węższej, z odrzutem 0,3 (22% i 35%); przy 0,5 było to 13% i 27% (pomiar
    // E19-07, po 1360 rund).
    push: Object.freeze({ perSpeed: 0.6, lift: 0.3 }),
    // Ogłuszenie: od takich obrażeń (bez bloku) i na tyle sekund na jednostkę obrażeń. Krótkie stuknięcie nie ogłusza,
    // pełne na 0,3 s, szarża na pół. W rundach ze skryptu ogłuszony jest ktoś przez 10–15% czasu, najdłużej 1,7 s.
    stun: Object.freeze({ minDamage: 0.1, perDamage: 2.5, maxS: 0.6 }),
    // Zatrzymanie walki w chwili ciosu: sekundy na jednostkę zabranego życia.
    pause: Object.freeze({ perDamage: 0.4, maxS: 0.1 }),
    // Blok: tyle zostaje z obrażeń i z odrzutu; ogłuszenia nie ma.
    block: Object.freeze({ damage: 0.25, push: 0.3 }),
    // Parowanie: atakujący odskakuje z tą prędkością, ogłuszony na tyle sekund, a walka staje na chwilę.
    parry: Object.freeze({ push: 1.5, stunS: 1, pauseS: 0.1 }),
  }),
  // Mecz (match.js, E16-01, D-26). Czasy w sekundach.
  match: Object.freeze({
    // Do ilu wygranych rund; remis nie daje punktu nikomu.
    winsNeeded: 3,
    // Odliczanie przed każdą rundą: zawodnicy już stoją na arenie, ale jeszcze nie sterują.
    countdownS: 3,
    // Limit rundy, a po nim dogrywka (wybór użytkownika 2026-12-23). Rundy zawodników ze skryptu trwają w medianie 7 s,
    // najdłuższa z 240 — 16 s (pomiar E16-01), a człowiek gra wolniej: zwykła walka ma się zmieścić z zapasem.
    roundS: 60,
    // Tyle życia (część pełnego) ubywa w dogrywce obu zawodnikom na sekundę: pełne starcza na 20 s, więc runda trwa
    // najwyżej ok. 80 s, a sekunda czekania kosztuje mniej więcej tyle, co lekki cios.
    overtimeDrain: 0.05,
    // Tyle widać wynik rundy, zanim zacznie się następna albo skończy mecz.
    resultS: 2.5,
  }),
  // Koniec rundy (E18-03). Czasy w sekundach, długości i prędkości w wielkościach postaci.
  finale: Object.freeze({
    // Zwolnienie po ostatnim ciosie (slow-motion.js): tempo walki, jak długo trwa na zegarze gracza i przez ile wraca do
    // zwykłego. Nokaut jest ogłaszany rewindS czasu walki po ciosie, czyli tu po ok. sekundzie: „K.O.” nie zasłania upadku.
    slow: Object.freeze({ pace: 0.3, holdS: 0.8, returnS: 0.4 }),
    // Taniec zwycięzcy (victory-dance.js).
    dance: Object.freeze({
      // Takt: tyle między podskokami; kołysanie (rad) i machanie rozkręcają się przez startS.
      beatS: 0.5,
      startS: 0.5,
      sway: 0.1,
      // Mocniej przechylony najpierw się prostuje: podskok zabrałby mu podłoże, od którego wstaje.
      maxTilt: 0.4,
      // Prędkość podskoku w górę i w bok, a co leapEvery uderzeń wysokiego skoku; home — najszybsze znoszenie do środka
      // platformy, żeby zwycięzca nie zszedł tańcząc z krawędzi.
      hop: 1,
      side: 0.35,
      leap: 1.7,
      leapEvery: 4,
      home: 0.3,
      // Jak daleko macha koniec części. Nogi nie machają, bo trzymają ciało, a tułów, bo niesie resztę. Część, której
      // koniec jest w bok dalej niż aside, macha na zewnątrz z całą siłą, a zwisająca pionowo — wcale.
      wave: Object.freeze({ arm: 0.16, wing: 0.16, tail: 0.14, head: 0.04 }),
      aside: 0.1,
    }),
  }),
  // Bot (bot.js, E16-02, D-28). Długości w wielkościach postaci, czasy w sekundach.
  bot: Object.freeze({
    // Jak daleko niesie stuknięcie od krótkiego do pełnego i szarża od najkrótszego do pełnego naciągu (pomiar E16-02 na
    // siedmiu postaciach: 0,26–0,27 i 1,05–1,11; szarża: E13-03). Po strojeniu sterowania zmierz na nowo — pilnuje tego
    // bot.test.js.
    tapTravel: Object.freeze([0.27, 1.09]),
    dashTravel: Object.freeze([1.1, 1.8]),
    // O tyle dalej, niż wynosi przerwa między ciałami, bot celuje: ciosy trafiają prawie zawsze, gdy droga jest dłuższa
    // od przerwy o 0,2–0,3.
    hitDepth: 0.25,
    // Na jaką część kosztu ruchu bot czeka, zanim go zrobi: słabsze działanie i tak nie jest ciosem.
    patience: 0.8,
    // Zapas do krawędzi przy wyborze miejsca lądowania.
    edge: 0.15,
    // Tyle bot odskakuje, od przeciwnika stojącego przy krawędzi albo po tylu ruchach z rzędu bez trafienia, żeby nabrać
    // rozpędu do następnego ciosu.
    misses: 3,
    runUp: 0.6,
    // Ile w górę na jednostkę w bok bot się odbija — losowo z tego przedziału, żeby nie skakał zawsze tak samo.
    lift: Object.freeze([0.1, 0.6]),
    // Tyle trwa naciągnięcie procy: gracz też nie strzela od razu.
    dashAimS: 0.25,
    // Tyle bot trzyma obronę: okno parowania, a po nim krótki blok.
    guardHoldS: 0.4,
    // Dłużej niż tyle bez podłoża nie trwa żaden skok: bot leży wtedy na przeciwniku i ma się ruszyć.
    airS: 1,
    // Odstęp kolejnych prób powrotu na platformę.
    rescueS: 0.3,
    // Od takiej prędkości w dół (wielkości/s) bot za krawędzią naprawdę spada, a nie leży na przeciwniku.
    fallSpeed: 0.5,
    // Poziomy trudności: thinkS — przerwa między ruchami; reactionS — po jakim czasie odpowiada na cudzy atak
    // i na wypadnięcie za krawędź; guardShare — na jaką część ataków próbuje się obronić; readShare — jak często wstrzymuje
    // cios w czyjąś obronę; dashShare — jak często wybiera szarżę, gdy ma ją gotową; error — błąd oceny odległości i chwili
    // ciosu (0,3 to ±30%).
    // O sile decyduje prawie samo tempo: wszystko inne naraz zmienia udział wygranych rund o kilka punktów. Odskakiwanie
    // poza zasięg po ciosie, ładowanie z bliska i celowanie w miejsce, w którym przeciwnik dopiero będzie, nie dawały
    // przewagi (pomiary E16-02, po 150–400 rund), więc ich tu nie ma.
    levels: Object.freeze({
      easy: Object.freeze({ thinkS: Object.freeze([1, 2]), reactionS: 0.45, guardShare: 0.1, readShare: 0, dashShare: 0.15, error: 0.5 }),
      normal: Object.freeze({ thinkS: Object.freeze([0.5, 1.2]), reactionS: 0.3, guardShare: 0.35, readShare: 0.5, dashShare: 0.35, error: 0.25 }),
      hard: Object.freeze({ thinkS: Object.freeze([0.1, 0.3]), reactionS: 0.2, guardShare: 0.7, readShare: 0.9, dashShare: 0.6, error: 0.08 }),
    }),
  }),
  scene: Object.freeze({
    // Atrament postaci, gdy kontener sceny nie ma zmiennej CSS --ink — jak w scenie stworka.
    fallbackInk: '#1b1d22',
    // Kolory graczy poza areną (E14-01): okna wyboru zawodnika, w kolejności miejsc startu. Na arenie kolor daje jej
    // nakładka z punktami (arena-data.js, D-42), a te są jak na pierwszej z listy. Niebieski i czerwony różnią się także
    // przy zaburzeniach widzenia czerwieni i zieleni, a na papierze areny i kartki mają kontrast co najmniej 4,5:1.
    // Podgląd pozy z rysunku zostaje w atramencie sceny.
    fighterInks: Object.freeze(['#1f3fa8', '#c92a2a']),
    // Zawodnik z gotowymi oczami rysuje się na własnej warstwie (fight-scene.js), a na płótno trafia jej wycinek:
    // ramka tuszu powiększona o tyle pikseli płótna — zapas na wygładzone krawędzie kresek.
    layerPadPx: 2,
    // Wolne miejsce wokół postaci w podglądzie pozy z rysunku, w wielkościach postaci.
    margin: 0.12,
    // Najcieńsza kreska zawodnika na arenie, w jednostkach areny (D-40: postać jest mała, a kreska maleje razem z nią).
    // Na telefonie w poziomie to około dwóch pikseli ekranu; w podglądzie pozy kreska ma grubość z rysunku. Gotowy zawodnik
    // ma grubości dobrane do swojej wielkości już w danych: pogrubiony gęsty rysunek zlałby się w plamę.
    minLine: 6,
    // Krycie tuszu pod rentgenem: rysunek zostaje widoczny, a szkielet jest na wierzchu.
    inkUnderXray: 0.3,
    // Tor szarży przy celowaniu (dash-path.js, E20-07), w kolorze atramentu. Kropka stoi co gap drogi, zaczynając za
    // ciałem (from), najwyżej capacity; promień maleje od dot do jego części thin. Pełne krycie (alpha) ma tyle kropek, ile
    // szarży jest gotowe, a reszta jest blada (waitAlpha): w przerwie i gdy brakuje energii, a w obronie i przy ogłuszeniu
    // cały łuk. Kółko w miejscu zatrzymania ma promienie spot i grubość spotLine. Droga i kółko w wielkościach postaci,
    // kropka i grubość w jednostkach areny.
    aim: Object.freeze({
      gap: 0.12,
      from: 0.4,
      capacity: 64,
      dot: 7,
      thin: 0.5,
      alpha: 0.85,
      waitAlpha: 0.22,
      spot: Object.freeze([0.18, 0.035]),
      spotLine: 5,
      // Poślizg po lądowaniu, z dopasowania do 612 szarż 16 postaci (pomiar E20-07): jaka część prędkości spadania ubywa
      // z prędkości w bok i ile grawitacji hamuje resztę. Po strojeniu tarcia zmierz na nowo: wykryje to
      // dash-path.test.js.
      bite: 0.45,
      grip: 0.95,
      // Tak blisko krawędzi kółka już nie ma: przepowiednia myli się tam o włos, a kółko ma być obietnicą. Bez tego
      // zapasu upadkiem kończyła się co setna szarża z kółkiem, a z nim 3 na 1068 (stojący zawodnik, pomiar E20-07).
      edge: 0.04,
    }),
    // Smuga za szarżującym (dash-trail.js, E20-07), celowo lekka: kreski (streaks) biegną po drodze środka ciała, odsunięte
    // od niej w bok o offset. Widać drogę sprzed fromS do lifeS sekund (long — część tego czasu dla jednej kreski),
    // a najszersza, na line jednostek areny, kreska jest w widestAt swojej długości. Droga zapisuje się co step. Długości
    // w wielkościach postaci.
    trail: Object.freeze({
      fromS: 0.1,
      lifeS: 0.32,
      widestAt: 0.25,
      step: 0.04,
      line: 7,
      alpha: 0.3,
      streaks: Object.freeze([
        Object.freeze({ offset: -0.2, long: 0.8 }),
        Object.freeze({ offset: 0.02, long: 1 }),
        Object.freeze({ offset: 0.23, long: 0.75 }),
      ]),
    }),
    // Pierścień ładowania stuknięcia przy palcu (E13-05): blady tor i łuk, który domyka się z siłą. Rozmiary
    // w pikselach ekranu (CSS), bo pierścień ma wystawać spod palca tak samo na telefonie i na komputerze.
    charge: Object.freeze({ radiusPx: 34, linePx: 5, trackAlpha: 0.2, alpha: 0.85 }),
    // Ślad ciosu (E14-03): promienie w kolorze atakującego, które przez lifeS sekund uciekają od miejsca trafienia i bledną,
    // a przy parowaniu obręcz w kolorze broniącego się. Zasięg w wielkościach postaci: najmniejszy i dodatek na całe
    // zabrane życie, więc mocny cios widać z daleka. Grubości w jednostkach areny.
    impact: Object.freeze({ lifeS: 0.3, rays: 8, reach: 0.18, perDamage: 0.8, line: 9, alpha: 0.95, parryReach: 0.4 }),
    // Plamy tuszu po ciosie (ink-splash.js, E18-03). Ile kropel: podstawa, dodatek na całe zabrane życie i mnożniki: ciosu
    // z szarży (E20-07) i ostatniego; więcej niż capacity naraz nie ma. Promień (jednostki areny) i prędkość (wielkości
    // postaci na sekundę) są losowe z przedziału; fan — rozwarcie wachlarza (rad), lift — ile w górę na jednostkę w bok.
    // W locie kropla wydłuża się o stretch na jednostkę prędkości, najwyżej maxStretch razy, a na platformie zostaje z niej
    // plama szeroka i wysoka na tyle jej promieni (stain), która żyje stainS sekund i przez ostatnie dryS schnie.
    splash: Object.freeze({
      capacity: 64,
      drops: 4,
      perDamage: 50,
      dashFactor: 1.3,
      lastFactor: 1.6,
      radius: Object.freeze([3, 9]),
      speed: Object.freeze([1, 3.4]),
      fan: 1.7,
      lift: 0.7,
      stretch: 0.3,
      maxStretch: 2,
      stain: Object.freeze([2, 0.6]),
      stainS: 6,
      dryS: 1.5,
      alpha: 0.9,
    }),
    // Wstrząs po ostatnim ciosie (E18-03): odchylenie całego obrazu w częściach jego szerokości i wysokości, liczba drgań
    // i czas (s). Rozmiar w częściach obrazu, bo na telefonie i na komputerze ma wyglądać tak samo.
    shake: Object.freeze({ x: 0.012, y: 0.014, swings: 8, lifeS: 0.45 }),
    // Obręcz obrony wokół zawodnika (E13-05): promień w wielkościach postaci, grubości w jednostkach areny. W oknie
    // parowania jest gruba i mocna — trwa ułamek sekundy, więc ma być widać, że się otworzyło — a w bloku cieńsza.
    guard: Object.freeze({ radius: 0.6, parryLine: 14, parryAlpha: 0.9, blockLine: 8, blockAlpha: 0.55 }),
  }),
  // Wzrok zawodników (fight-scene.js, E16-08): moduł wspólny z Zabawą (gaze.js) i te same liczby. Długości w wielkościach
  // postaci: przeciwnik dalej niż targetReachAxes to pełne wychylenie źrenic.
  gaze: Object.freeze({
    responseS: 0.07,
    glanceMinGapS: 1.5,
    glanceMaxGapS: 5,
    glanceMinReach: 0.45,
    glanceMinHoldS: 0.4,
    glanceMaxHoldS: 1.4,
    followMinSpeedAxes: 0.2,
    followFullSpeedAxes: 1.2,
    targetReachAxes: 0.5,
  }),
  // Rentgen (fighter-xray.js, E11-04): wymiary w wielkościach postaci, żeby szkielet był czytelny w każdej skali.
  xray: Object.freeze({
    bone: 0.012,
    joint: 0.016,
    root: 0.024,
    radiusAlpha: 0.14,
  }),
  // Podgląd szkieletu na kartce (fighter-preview.js, E15-02): wymiary w jednostkach kartki (krótszy bok to 1000), więc
  // stawy mają ten sam rozmiar przy pierwszej kresce i przy całej postaci. Staw jest większy od najgrubszego pióra (12),
  // żeby było go widać na tuszu, a kość lekka, bo biegnie też przez środek narysowanej głowy.
  preview: Object.freeze({
    bone: 4,
    joint: 9,
    root: 12,
    boneAlpha: 0.55,
  }),
  arena: Object.freeze({
    // Wielkość standardowej postaci: przekątna ramki całego tuszu, w jednostkach areny. To 26% wysokości kadru, trochę
    // mniej niż na szkicu użytkownika (28%, D-42), więc na telefonie w poziomie postać ma ok. 95 pikseli.
    fighterSize: 230,
    // Granice wypadnięcia za brzegiem rysunku: poza ekranem, żeby wypadał dopiero ten, kogo już nie widać. W bok daleko, bo
    // telefony i monitory do 2,4 : 1 pokazują obok kadru 16 : 9 jeszcze 280 jednostek, a w dół pół postaci.
    outSide: 400,
    outBelow: 116,
    // Areny do gry (D-42). Nowa arena to plik assets/arenas/<name>.svg, node tools/import-arena.mjs i wpis tutaj — bez zmian
    // w kodzie. Wymiary są w pikselach pliku, takich samych jak jednostki areny: wielkość rysunku (to też kadr kamery),
    // platforma, na której się stoi, i środki miejsc startu. Na arenie-1 zawodnicy stają 600 od siebie i 300 od krawędzi.
    // Siecią idzie sama nazwa, więc arena, która jest już na stronie, z innymi wymiarami dostaje nową: inaczej gość
    // z niedoświeżoną kartą widziałby zawodników obok platformy.
    list: Object.freeze([
      Object.freeze({
        name: 'arena-1',
        width: 1600,
        height: 900,
        platform: Object.freeze({ left: 200, right: 1400, top: 596 }),
        starts: Object.freeze([500, 1100]),
      }),
    ]),
  }),
  // Lustro walki u gościa (fight-pose-buffer.js): znaczenie pól jak w creature-config.js (grupa mirror). Wartości z pomiaru
  // na udawanej sieci (E17-04; tools/fight-stage-tests.mjs, część siec): obraz jest dwa razy świeższy niż z ustawieniami
  // Zabawy, a zacięcia, których przybywa z krótszym buforem, trwają krótko, bo pozy idą co 33 ms.
  mirror: Object.freeze({
    // Prawie dwa odstępy póz: zwykły rozrzut dostaw się mieści, a mniejszy bufor przyspieszał obraz tylko na dobrym Wi-Fi.
    delayMs: 60,
    clockWindowMs: 2000,
    // Po zacięciu obraz dogania hosta o tyle szybciej; różnicy tempa jeszcze nie widać.
    clockSlew: 0.1,
    // Większe zaległości obraz przeskakuje: w walce bardziej liczy się to, co dzieje się teraz.
    resyncMs: 300,
    capacity: 64, // całe okno zegara przy pozie co 33 ms
  }),
  // Wyrównanie szans hosta i gościa (intent-delay.js, E17-04).
  fairness: Object.freeze({
    // Najdłużej o tyle spóźniają się zamiary hosta, choćby droga do gościa trwała więcej: dłuższe czekanie psułoby
    // sterowanie bardziej, niż wyrównuje. Droga na zwykłych łączach to ok. 20–110 ms, więc granica dotyczy słabych.
    maxDelayMs: 150,
  }),
  world: Object.freeze({
    // Największy uwzględniany skok czasu między klatkami (§4.4), jak w Zabawie.
    maxFrameMs: 100,
  }),
  eyes: Object.freeze({
    // Kreska leżąca w oku jest jego źrenicą, gdy oko jest co najmniej tyle razy większe; oczy podobnej wielkości
    // narysowane tuż obok siebie to dwoje oczu (jak w creature-config.js).
    pupilSizeRatio: 1.5,
  }),
});
