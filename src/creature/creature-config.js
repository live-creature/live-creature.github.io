// Wszystkie parametry stworka w jednym miejscu (§4.5) — fizyka i animacja nie trzymają liczb w kodzie.
// Grupy rosną razem z silnikiem (E4-02…E4-06: sprężyny, falowanie, mruganie, oczy…), a wartości
// początkowe pochodzą z prób w dev/sandbox.html — przykładowe liczby nie są prawami fizyki.
// Ustawienia aplikacji (limity rysunku, sieć) są osobno, w config/app-config.js.

export const CREATURE_CONFIG = Object.freeze({
  scene: Object.freeze({
    // Atrament stworka, gdy kontener sceny nie ma zmiennej CSS --ink (w aplikacji definiuje ją base.css):
    // stworek nie może zniknąć przez brak stylu, np. na stronie osadzonej bez arkuszy aplikacji.
    fallbackInk: '#1b1d22',
  }),
  camera: Object.freeze({
    // Wielkość stworka (E8-05, K-3 wersja 7, camera.js) — kamera sceny, nie fizyka: 1 to kartka wpisana
    // w scenę jak przed E8-05. Zakres to decyzja użytkownika (2026-12-12): od 20% do 150% wielkości
    // z rysunku, a powyżej 100% najwyżej tyle, ile mieści się w scenie (maxCameraScale).
    minScale: 0.2,
    maxScale: 1.5,
    // Przy powiększeniu kamera trzyma w scenie ramkę tuszu najgrubszego ciała z zapasem od brzegu
    // (stride.edgeMarginAxes) i dodatkowo z takim miejscem na ruch w każdą stronę (ułamek osi): bez niego stworek
    // powiększony do granicy nie miałby dokąd pójść ani się przechylić. Razem 0,35 osi, jak od E8-05: ta suma
    // wyznacza największą wielkość stworka, którą użytkownik zna.
    roomAxes: 0.25,
    // Podłoże (E12-05, D-32): część wysokości sceny pod podłogą. Palec musi się tam zmieścić — stuknięcie od dołu to
    // skok — więc na telefonie w poziomie (scena ok. 300 px) zostaje 30 px. Pod rysunkiem na całą kartkę pas znika;
    // headroom to miejsce nad jego głową (ułamek wysokości tuszu), żeby oddech nie obijał jej o sufit.
    groundShare: 0.1,
    headroom: 0.05,
    // Stała czasowa dojścia do nowej wielkości (s): suwak przesuwany palcem zmienia stworka płynnie,
    // a większość drogi przy skoku wielkości mija w 0,3 s.
    easeS: 0.1,
    // Różnica wielkości, poniżej której przejście kończy się dokładnie na celu: po powrocie do 100%
    // kamera wraca co do bitu do kartki wpisanej w scenę.
    snap: 0.001,
  }),
  physics: Object.freeze({
    // Stały krok fizyki (§4.4): 8 ms = 125 kroków na sekundę, niezależnie od częstotliwości klatek.
    // Krótki krok to mało drogi między sprawdzeniami kontaktu i równy ruch przy każdej częstotliwości ekranu.
    stepMs: 8,
    // Największy uwzględniany skok czasu między klatkami: po powrocie z nieaktywnej karty
    // symulacja nie nadrabia minut jednym razem i nie eksploduje (§4.4).
    maxFrameDeltaMs: 100,
    // Obwód to ten percentyl odległości tuszu od osi: maksimum dałoby władzę pojedynczej plamce
    // daleko od ciała.
    girthPercentile: 0.9,
  }),
  body: Object.freeze({
    // Wspólne ciało z grawitacją i podłożem (E12-01, body.js i physics/) — wartości wyjściowe obu trybów; Pojedynek
    // zmienia swoje w fight-config.js. Długości i prędkości są w wielkościach postaci (przekątna rysunku), więc mała
    // i duża postać rusza się tak samo. Wartości z pomiaru E12-01 na sześciu zawodnikach i dziesięciu stworkach.
    // Podkroki stałego kroku (physics.stepMs) i przebiegi poprawek w każdym z nich. Podział tej samej pracy między
    // podkroki i przebiegi nie zmienia wyniku na podłożu; dwa podkroki skracają drogę węzła między sprawdzeniami kontaktu.
    // Przy 4 przebiegach postać z kilkunastoma nogami na jednym węźle miednicy drgała w staniu (18 z 95 sprawdzonych
    // układów), przy 5 już żadna (pomiar E12-04) — 6 to zapas.
    substeps: 2,
    passes: 6,
    // Grawitacja (wielkości/s²): upadek z własnej wysokości trwa ok. 0,6 s — szybko, jak w grze, a nie na Księżycu.
    gravity: 5,
    // Limit prędkości węzła (wielkości/s) — bezpiecznik dla serii mocnych pchnięć.
    maxSpeed: 10,
    // Tłumienie drgań względem ruchu całego ciała (1/s): lotu nie hamuje.
    damping: 8,
    // Swobodne wydłużenie i skrócenie odcinka: trochę sprężystości, reszta to już połączenie.
    stretch: 0.05,
    // Ile ciężarów ciała niosą nogi, zanim ciało zacznie się uginać: 1 ledwo utrzymałoby postać w miejscu, a im więcej,
    // tym twardsze lądowanie.
    carryWeights: 2,
    // Jak szybko nogi unoszą ciało, które siedzi za nisko (1/s): część brakującej wysokości na sekundę.
    liftRate: 10,
    // Tarcie o podłoże (ułamek docisku) i odbicie: część prędkości, z jaką stopa odskakuje po uderzeniu szybszym niż
    // bounceSpeed (wielkości/s).
    friction: 0.8,
    restitution: 0.2,
    // Część tarcia, która zostaje stopom, gdy ciało opiera się o ścianę (E12-05): inaczej nie mogłoby się wyprostować.
    leaningGrip: 0.1,
    bounceSpeed: 0.375,
    // Odległość od podłoża, przy której stopa staje, i większa, przy której się odrywa — bez migotania styku.
    touchGap: 0.0025,
    releaseGap: 0.0075,
    // Największy obrót ciała (radiany) w jednej poprawce, która wyprowadza z podłoża punkt obrysu.
    maxTurn: 0.1,
    // Przebiegi niesienia po punktach styku, w których nogi dzielą się ciężarem. Przy 6 ciało stało lekko ugięte
    // i przesuwało się w stronę nogi liczonej pierwszej; przy 16 drgania i pełzanie są zerowe, a krok kosztuje tyle samo.
    contactIterations: 16,
    // Równowaga i wstawanie (E12-03, balance.js): stojące ciało wraca do pozy z rysunku z prędkością obrotu równą
    // przechyłowi razy balanceRate (1/s), najwyżej balanceSpin (rad/s); mięśnie osiągają ją w ok. balanceResponse (s).
    balanceRate: 6,
    balanceSpin: 5,
    balanceResponse: 0.08,
    // Tyle pozy trzyma ciało zupełnie wiotkie (ułamek pełnej siły): bez tego kończyny zwijałyby się w punkt.
    limpTone: 0.03,
    // Szturchnięcie ciała, które może lecieć: oprócz ugięcia dotkniętej części (grupa poke) całe ciało dostaje prędkość
    // od palca (wielkości/s; z dołu to podskok na v²/2g = 0,4 wielkości) i część obrotu, jaki wynika z ramienia
    // uderzenia: przy 0,4 stuknięcie w dłoń robiło w locie pół salta i postać lądowała na ręce (pomiar E12-03).
    // pokeLocal to część ugięcia z grupy poke: na samym kręgosłupie, do którego przypięto całą Zabawę, musiało ono
    // ruszyć cały rysunek, a tutaj głowa i ręce są osobne i reagowały za mocno (uwaga użytkownika, D-32).
    pokeSpeed: 2,
    pokeSpin: 0.2,
    pokeLocal: 0.5,
    // Stojące ciało może lecieć od palca łukiem: ile co najmniej unosi je pchnięcie z boku (część jego siły; 0 — leci
    // dokładnie od palca, jak zawodnik) i jaka część siły idzie wtedy w bok.
    pokeLift: 0,
    pokeSide: 1,
    // Stuknięcie, które tylko kołysze (tryb „spring” w Zabawie, physics/rocking.js): z taką prędkością (rad/s) ciało
    // przechyla się nad stopami, gdziekolwiek palec trafi, a potem waha się z tą częstością (Hz) i tłumieniem (1 — bez wahnięcia w drugą stronę).
    rockSpin: 0.7,
    rockHz: 1.2,
    rockDamping: 0.35,
    // Punkty podparcia na obrysie stworka, który ma tylko kręgosłup: w ilu kierunkach i w ilu pasmach wzdłuż osi
    // szukać najdalszego tuszu (physics/supports.js).
    supports: Object.freeze({ directions: 16, bands: 12 }),
  }),
  energy: Object.freeze({
    // Energia pchnięć (E12-05, physics/energy.js), wspólna z zawodnikiem (E13-02). Pełna starcza na dwa zwykłe
    // pchnięcia. Przy tych liczbach gracz stukający od dołu 20 razy na sekundę utrzymuje ciało w powietrzu najwyżej
    // 1,7 s i podnosi je na 1,6 wielkości postaci (pomiar E12-05 na sześciu zawodnikach i dziesięciu stworkach).
    pushCost: 0.5,
    // Ile energii wraca na sekundę: na podłożu pełna w ok. 1,5 s, w powietrzu prawie wcale.
    groundRate: 0.7,
    airRate: 0.1,
    // Najsłabsze pchnięcie na podłożu (ułamek zwykłego): stuknięcie bez energii ma być słabe, a nie martwe.
    weakPush: 0.2,
  }),
  spine: Object.freeze({
    // Widełki mas węzłów (E5-03). Masy liczy parser z rozkładu tuszu wzdłuż osi (spineMasses,
    // średnia ≈ 1), a impuls dzieli się przez masę: gęsto narysowany tułów porusza się dostojnie,
    // cienki ogon śmiga. Widełki chronią krok fizyki przed węzłem bez tuszu w pobliżu
    // (masa ~0 dawałaby ogromne przyspieszenia) i przed zbyt ospałym węzłem.
    massMin: 0.35,
    massMax: 3,
  }),
  squashStretch: Object.freeze({
    // Wykładnik odpowiedzi grubości ciała na wydłużenie odcinka kręgosłupa (E5-05): 1 to dokładne
    // zachowanie pola (odcinek dłuższy o 10% jest o ~9% cieńszy), więcej — przerysowanie jak
    // w kreskówce. Przy paśmie długości ±12% (play.stretch) daje grubość od ~87% do ~117% rysunku.
    gain: 1.25,
    // Grubość goni cel jak sprężyna z tłumieniem (1/s² i 1/s): spóźnia się o ułamek sekundy
    // i lekko przestrzeliwuje, więc po szarpnięciu ciało chwilę faluje grubością jak galareta.
    // Częstość własna ~2,8 Hz, tłumienie ~0,35 krytycznego: dwa–trzy widoczne odbicia.
    stiffness: 300,
    damping: 12,
    // Widełki skali grubości — limit stabilności: nawet skrajny stan nie spłaszczy stworka
    // do kreski ani nie nadmucha go w balon. Wspólne (E6-04): trzymają squash & stretch, mnożnik
    // grubości trybu (K-4) i całą grubość ciała razem z oddechem — iloczyn czynników sięgał 2,2.
    minScale: 0.7,
    maxScale: 1.45,
  }),
  breathing: Object.freeze({
    // Oddechy na sekundę w spoczynku (E5-06) dla stworka o osi odniesienia (idle.referenceAxisLength);
    // mnożone przez to samo tempo co falowanie: mały stworek oddycha szybciej, duży wolniej.
    rateHz: 0.3,
    // Głębokość oddechu: o taki ułamek tułów grubieje na szczycie wdechu. Rysunek to stan po
    // wydechu — oddech tylko dodaje, więc pierwsza klatka po OŻYW jest dokładnie rysunkiem.
    depth: 0.035,
    // Wdech zajmuje tę część cyklu, reszta to dłuższy, rozluźniony wydech — jak u żywych stworzeń.
    inhaleFraction: 0.4,
    // Nieregularność: tempo i głębokość płyną powoli o taki ułamek wokół wartości bazowych…
    rateVariation: 0.12,
    depthVariation: 0.2,
    // …w rytmach niewspółmiernych z oddechem (ułamek częstotliwości oddechu): kolejne oddechy
    // nie są identyczne jak metronom, a ruch zostaje deterministyczny.
    rateDriftRatio: 0.23,
    depthDriftRatio: 0.37,
  }),
  parser: Object.freeze({
    // Węzły osi ciała (kręgosłupa D-13): tyle punktów dostanie łańcuch fizyki w rig.js. Dość, żeby
    // ciało falowało w kilku miejscach; mało, żeby fizyka była tania i stabilna.
    spinePoints: 7,
    // Rysunek mniej wydłużony niż tyle (stosunek rozrzutu tuszu wzdłuż/w poprzek głównego kierunku)
    // jest „okrągły”: kierunek główny bywa wtedy przypadkowy, więc oś staje pionowo — stworki stoją.
    minElongation: 1.25,
    // Najkrótsza oś ciała w jednostkach rysunku (krótszy bok kartki = 1000): kropka albo malutki
    // bazgrołek też dostają kręgosłup, na którym fizyka się nie degeneruje.
    minSpineLength: 80,
  }),
  eyes: Object.freeze({
    // Kandydat na oko jest mały względem całego rysunku: przekątna ramki kreski ≤ ułamek przekątnej
    // ramki tuszu. Względnie, nie w jednostkach: mały i duży stworek mają oczy w swojej skali.
    maxSizeFraction: 0.18,
    // …i niesie najwyżej tyle długości tuszu: kreska będąca większością rysunku nie jest okiem,
    // nawet gdy cały rysunek jest malutki (kropki mają długość zero, więc zawsze przechodzą).
    maxInkFraction: 0.5,
    // Zalew drobiazgów (E5-07): gdy małe kreseczki (ślady bez kształtu oka) niosą razem więcej niż
    // taki ułamek tuszu, rysunek składa się z kawałków (bazgroł, resztki po gumce) i oczu z niego
    // nie zgadujemy. Kropki i kółka się tu nie liczą — duże oczy na chudym stworku to nie zalew.
    maxCandidateInkShare: 0.3,
    // …i gdy kandydatów jest więcej niż tyle sztuk: cętki, piegi czy deszcz to kropki bez długości
    // tuszu, więc udział tuszu ich nie widzi, a wśród dziesiątek par zawsze któraś udaje oczy.
    // Twarz z oczami, źrenicami, nosem, ustami i brwiami mieści się w limicie.
    maxCandidates: 12,
    // Kształt oka: kropka albo ślad z tuszem co najmniej tyle razy dłuższym od przekątnej swojej
    // ramki (kółko ma ~2,2, zamazana plamka więcej; prosta kreseczka po gumce — 1).
    minLoopRatio: 1.8,
    // U stworka pionowego nieoznaczonych oczu szukamy tylko w tej części osi od góry: twarz jest
    // w górnej części ciała, a ślady niżej to raczej guziki, stopy albo resztki po gumce.
    region: 0.6,
    // Para prawdziwych oczu: najwyżej taka różnica położenia wzdłuż osi (ułamek długości) i najwyżej
    // taki stosunek promieni — oczy są mniej więcej na tej samej wysokości i podobne.
    maxPairSkew: 0.18,
    maxPairSizeRatio: 2.5,
    // Para leży po przeciwnych stronach osi ciała albo oba ślady tuż przy niej (ułamek długości).
    // Para dalej od osi po jednej stronie musi mieć kształt oczu i leżeć nad poziomą osią (widok
    // z boku) albo wewnątrz narysowanego kształtu — inaczej to dwie plamki pyłu po gumce.
    maxSameSideOffset: 0.08,
    // Otoczenie tuszem (E5-07): osiem promieni od śladu po siatce o tylu komórkach na dłuższy bok
    // rysunku; ślad „siedzi wewnątrz kształtu”, gdy tusz zatrzymuje co najmniej taki ich ułamek.
    enclosureCells: 48,
    enclosureRays: 8,
    enclosedFraction: 0.75,
    // Wybór najlepszej pary: im mniejszy wynik, tym lepsza. Składniki (wszystkie w ułamkach długości
    // osi): różnica położenia wzdłuż osi × skew, niesymetria względem osi × 1, odstęp między śladami
    // × spacing, minus suma otoczenia tuszem obu śladów × enclosure.
    pairScore: Object.freeze({ skew: 2, spacing: 0.5, enclosure: 0.25 }),
    // Części oka: mniejszy ślad leżący w ramce oka to jego źrenica (mruga razem z nim, a przy
    // patrzeniu rusza się tylko ona) — jeśli oko jest od niego co najmniej tyle razy większe.
    partSizeRatio: 1.5,
    // Obrys dużego oka: zamknięty kształt o przekątnej ramki najwyżej tego ułamka przekątnej
    // rysunku (większy to już tułów albo głowa), którego początek i koniec dzieli najwyżej taki
    // ułamek jego przekątnej (dziecięce kółko rzadko domyka się co do punktu).
    maxOutlineFraction: 0.4,
    outlineClosure: 0.4,
    // Dorysowane oczy (gdy rysunek ich nie ma): położenie wzdłuż osi od głowy, rozstaw i promień
    // jako ułamki długości osi — stworek mały i duży dostaje oczy w swojej skali.
    placement: 0.16,
    spacingFraction: 0.18,
    radiusFraction: 0.05,
    // Najmniejsze otwarcie oka przy mrugnięciu: zamknięte oko to wciąż wąska szparka, nie zniknięcie.
    minOpen: 0.08,
    // Wygląd dorysowanego oka (E5-07) jako ułamki jego promienia: grubość obwódki i promień źrenicy.
    // Wnętrze oka to otwór w tuszu, przez który widać tło sceny — oko jest widoczne także na tuszu
    // ciała i przy każdym zestawie kolorów (jasny tusz na ciemnej scenie hosta i odwrotnie).
    outlineFraction: 0.22,
    pupilFraction: 0.42,
  }),
  blinking: Object.freeze({
    // Odstęp między mrugnięciami losowany z tego przedziału (sekundy): regularne mruganie
    // wygląda mechanicznie. Czas samego mrugnięcia — jak u ludzi, ułamek sekundy.
    minGapS: 2.2,
    maxGapS: 5.5,
    durationS: 0.18,
    // Powieka opada szybciej, niż się podnosi (E5-07): zamknięcie zajmuje tę część mrugnięcia.
    closeFraction: 0.35,
    // Czasem zaraz po mrugnięciu przychodzi drugie — z takim prawdopodobieństwem i po takiej przerwie.
    doubleBlinkChance: 0.15,
    doubleBlinkGapS: 0.12,
    // Odruch: gdy prędkość głowy zmienia się gwałtowniej niż o tyle długości osi na sekundę kwadrat, oczy mrugają od
    // razu — najwyżej raz na podany czas. Liczy się zmiana prędkości, nie sama prędkość: stworek idący szybko i równo
    // nie może mrugać bez przerwy. Pomiar E12-06 na rysunkach testów etapu: spoczynek do 4, taniec do 20, marsz do 42,
    // rzut i lądowanie z wysoka ponad 100. Po szturchnięciu oczy mrugają zawsze, bez progu: słabe stuknięcie daleko od
    // głowy szarpie nią słabiej niż marsz.
    startleAccelAxes: 60,
    startleRefractoryS: 0.6,
  }),
  gaze: Object.freeze({
    // Czas reakcji wzroku (s, E5-07): spojrzenie dogania cel w ułamku sekundy — szybko jak u żywych
    // oczu, ale bez skoku z klatki na klatkę.
    responseS: 0.07,
    // Rozglądanie się w spoczynku: co losowy czas z tego przedziału (s) stworek zerka w losową stronę…
    glanceMinGapS: 1.5,
    glanceMaxGapS: 5,
    // …co najmniej na taki ułamek pełnego wychylenia i trzyma spojrzenie przez losowy czas (s).
    glanceMinReach: 0.45,
    glanceMinHoldS: 0.4,
    glanceMaxHoldS: 1.4,
    // Patrzenie za ruchem: gdy głowa rusza szybciej niż dolny próg (długości osi na sekundę), oczy
    // zwracają się w stronę ruchu, a przy górnym patrzą tam całkiem. Zwykłe falowanie jest poniżej progu.
    followMinSpeedAxes: 0.2,
    followFullSpeedAxes: 1.2,
    // Patrzenie na wskazany punkt (zachowania z E6, np. kursor hosta): pełne wychylenie, gdy punkt
    // jest dalej od oczu niż ten ułamek długości osi; bliższy daje wychylenie proporcjonalne.
    targetReachAxes: 0.5,
    // Narysowane oko bez źrenicy przesuwa się w stronę spojrzenia najwyżej o ten ułamek grubości
    // swojej kreski — subtelnie i niezależnie od wielkości oka, żeby nie wyjechało z twarzy.
    drawnEyeShift: 0.5,
    // Narysowane oko ze źrenicą: rusza się tylko źrenica i dochodzi na taki ułamek drogi do
    // wewnętrznej krawędzi oka. Dorysowane oko ma własną źrenicę (eyes.pupilFraction).
    pupilReach: 0.9,
  }),
  idle: Object.freeze({
    // Ruch spoczynkowy: fala boczna wędrująca wzdłuż ciała. Częstotliwość podstawowa (Hz)
    // i druga, niewspółmierna składowa — suma nie powtarza się jak metronom, więc wygląda żywo.
    frequencyHz: 0.4,
    secondFrequencyRatio: 1.73,
    secondAmplitude: 0.45,
    // Docelowe wychylenie jako ułamek długości osi: lekki ruch, nie taniec (zachowania dojdą w E6).
    swayFraction: 0.02,
    // Przesunięcie fazy między sąsiednimi węzłami (radiany): fala płynie od głowy do ogona,
    // zamiast kołysać całym ciałem naraz.
    wavePhase: 0.8,
    // Głowa faluje słabiej niż ogon (0 — wcale, 1 — tak samo): stworek „stoi”, a ogon żyje.
    headCalm: 0.35,
    // Dopasowanie dynamiki spoczynku do rysunku (E5-03) — bez tego każdy stworek falowałby
    // identycznie. Częstotliwość mnoży się przez √(referenceAxisLength / długość osi):
    // mały stworek trzepocze szybciej, duży kołysze się wolniej; mnożnik w widełkach niżej.
    referenceAxisLength: 700,
    frequencyScaleMin: 0.6,
    frequencyScaleMax: 1.6,
    // Przesunięcie fazy między węzłami mnoży się przez wydłużoność/referenceElongation:
    // wąż faluje wyraźną falą wędrującą, okrągły kleks kołysze się w całości.
    referenceElongation: 2.5,
    waveScaleMin: 0.5,
    waveScaleMax: 1.6,
  }),
  poke: Object.freeze({
    // Szturchnięcie (E6-00, physics/poke.js). Prędkość, którą dostaje dotknięte miejsce ciała,
    // w długościach osi na sekundę przy masie węzła 1: lekki ogon dostaje więcej, ciężki tułów
    // mniej (E5-03). Przy 1,5 stworek odskakuje o ~12–25% osi i wraca w 0,5–1,5 s (pomiar E6-00);
    // limit prędkości i połączenia (body.js, links.js) trzymają też serię szybkich stuknięć.
    speedAxes: 1.5,
    // Udział ściśnięcia wzdłuż ciała w stronę miejsca dotknięcia, względem odepchnięcia od palca:
    // palec wciska się w ciało, które grubieje, odbija i wraca (squash & stretch). Samo
    // odepchnięcie zgina ciało prawie bez zmiany długości, więc grubość drgnęłaby o ±4%; ze
    // ściśnięciem zmienia się o ~10–25% (pomiar E6-00).
    squashShare: 1,
    // Przy samym palcu ściśnięcie słabnie: węzeł bliżej miejsca dotknięcia niż tyle segmentu rusza
    // ku niemu proporcjonalnie do odległości, dalej — pełną siłą. Węzeł pod palcem tylko odskakuje,
    // a kierunek ściśnięcia nie przeskakuje, gdy palec trafia tuż obok węzła.
    squashFadeSegments: 0.5,
    // Zasięg impulsu wzdłuż ciała (odchylenie krzywej Gaussa) w długościach osi — co najmniej tyle;
    // grubszy stworek dostaje szerszy zasięg (swój obwód), więc odskakuje w całości, zamiast się
    // łamać (jak limit zgięcia z E5-04).
    spreadAxes: 0.15,
    // Zapas trafienia wokół sylwetki w pikselach ekranu (CSS): stworek reaguje też na stuknięcie
    // tuż obok cienkiej kreski — palec jest grubszy od kursora. Stuknięcie w lustro gościa (E6-07)
    // ma ten sam zapas w pikselach jego ekranu (mirror.js: pokeTarget).
    hitSlopPx: 16,
    // Ślad ciała dla stuknięć z lustra gościa (E6-07, body-trail.js): tyle ostatnich klatek — 4 s przy
    // 60 Hz, 1,7 s przy 144 Hz — z zapasem ponad opóźnienie lustra (bufor 150 ms, przy rwanej sieci
    // do ok. 0,7 s; tests/browser/mirror.json).
    trailFrames: 240,
    // Rozdzielczość sylwetki do trafienia: tyle pasm wzdłuż osi, w każdym zasięg tuszu w poprzek ciała.
    profileBins: 24,
  }),
  behaviors: Object.freeze({
    // Przełączanie trybów (K-4, E6-01): nowy tryb wchodzi, a poprzedni wygasa przez tyle sekund —
    // waga rośnie 0→1 gładko, z zerową prędkością na końcach, więc falowanie, oddech i grubość ciała
    // przechodzą płynnie, a siły nowego trybu narastają bez szarpnięcia. Krócej niż pół okresu
    // falowania (1,5–2,9 s, pomiar E6-01): odpowiedź na przycisk hosta widać od razu.
    blendS: 0.6,
  }),
  play: Object.freeze({
    // Stworek Zabawy na wspólnym ciele (E12-05): czym różni się od wartości wyjściowych z grupy body. Ma jeden
    // łańcuch na cały rysunek i ma być galaretowaty, więc wraca do kształtu wolniej niż zawodnik (Hz)…
    stiffnessHz: 2.5,
    // …a odcinki kręgosłupa mogą się bardziej wydłużyć i skrócić: z tego bierze się squash & stretch.
    stretch: 0.12,
    // Gruby stworek zgina się mniej: najwyżej tak, żeby tusz na brzegu ciała (physics.girthPercentile) rozciągał się przy
    // zgięciu ok. tyle razy — okrągły kleks kołysze się w całości, zamiast łamać się jak wąż (E5-04, E12-06). Chudego
    // ogranicza dopiero kąt w stopniach: ciało nie złoży się w harmonijkę.
    maxInkFanning: 3,
    maxBendDegrees: 80,
    // Szturchnięcie (D-32): tryb „push” rzuca łukiem — z boku o ok. pół wysokości postaci, a od dołu to skok na jedną
    // trzecią; pełną siłą w bok leciał na całą swoją wysokość (pomiar E12-05).
    pokeLift: 0.3,
    pokeSide: 0.75,
    // Ugięcie: jeden łańcuch to cały rysunek, więc pod palcem ugina się pełną siłą, a nie połową jak część zawodnika.
    pokeLocal: 1,
    // Tryb „spring” tylko ugina i kołysze, więc działa tyle razy mocniej: inaczej stuknięcia z góry nie było widać.
    springStrength: 1.5,
    // Pełne ugięcie wraca po tylu sekundach od poprzedniego stuknięcia „spring”: szybsza seria (dwie osoby naraz)
    // odbijała stworka od podłogi i przenosiła go, choć ten tryb nie rzuca.
    springRestS: 0.15,
    // Najsłabsze ugięcie w takiej serii (część pełnego): stuknięcie zawsze trochę widać.
    springWeakest: 0.2,
    // Kierunek odepchnięcia (physics/aim.js). nearWeight — ile waży strona najbliższego tuszu względem miejsca palca
    // w ramce stworka: najwięcej w połowie zasięgu palca, a na samym tuszu i poza zasięgiem nic, bo wewnątrz obrysu
    // najbliższa kreska leży za palcem i ciągnęłaby stworka w złą stronę. thinnest — najmniejsza szerokość i wysokość
    // ramki jako część jej dłuższego boku: kreska nie ma „lewej połowy”.
    aim: Object.freeze({ nearWeight: 2.4, thinnest: 0.25 }),
  }),
  stride: Object.freeze({
    // Miejsce stworka na podłodze (E12-05, physics/stride.js), w osiach ciała. Największe przyspieszenie marszu
    // (osi/s²) — łagodniejsze niż tarcie stóp, więc stworek rusza i staje bez poślizgu — i limit jego prędkości (osi/s).
    accelAxes: 3,
    maxSpeedAxes: 2.4,
    // Poniżej tej prędkości (osi/s) stworek stoi…
    stopSpeedAxes: 0.02,
    // …przez tyle sekund po zatrzymaniu ustala swoje miejsce (przy 1 pełzanie po lądowaniu spada z 10% do 5% osi)…
    settleS: 1,
    // …i wraca na nie drobnym krokiem: część odchylenia na sekundę. Falowanie i oddech przesuwały go inaczej
    // o kilka procent osi na minutę (pomiar E12-05).
    holdRate: 2,
    // Dalej niż o tyle osi od swojego miejsca wraca szybciej: falowanie i taniec kołyszą środkiem ciała bliżej, a seria
    // stuknięć sprężystych potrafiła go przesunąć o kilka razy tyle (pomiar E12-05).
    strayedAxes: 0.05,
    // Odsunięty dalej niż o tyle (ściana przysunięta przy zmianie okna) zostaje tam, gdzie stanął (E12-06).
    lostAxes: 0.3,
    // Zapas tuszu od ściany (ułamek osi): tryb nie doprowadza stworka do samego brzegu sceny.
    edgeMarginAxes: 0.1,
  }),
  walk: Object.freeze({
    // Chód stworka (E6-03, animation/walk.js) — wspólny dla trybów, które prowadzą go po scenie
    // (odkrywca, podążanie): jeden stworek chodzi zawsze tak samo, tryb wybiera tylko cel i prędkość.
    // Długości w osiach ciała, czasy w sekundach. Cel trzyma taki odstęp od granic zakresu (stride.edgeMarginAxes):
    // dojście z hamowaniem nie dotyka ściany.
    edgeInsetAxes: 0.1,
    // Bez granic sceny (stworek bez sceny, testy) zakres celów to tyle osi wokół rysunku.
    freeRangeAxes: 1.5,
    // Rytm kroków: prędkość pulsuje o taki ułamek w okresie strideS (dla stworka o osi odniesienia;
    // mnożony przez tempo życia, animation/tempo.js).
    strideS: 0.55,
    strideDepth: 0.5,
    // Kaczy chód (E12-05): przechył ciała z nogi na nogę w rytmie kroków i stałe pochylenie w stronę marszu (radiany).
    waddle: 0.05,
    forward: 0.04,
    // Hamowanie przed celem (osi/s²); stworek doszedł, gdy do celu zostało mniej niż arriveAxes.
    brakeAxes: 1.5,
    arriveAxes: 0.05,
    // Falowanie w marszu (0…1, w spoczynku pełne): rytm kroków czyta się wyraźniej.
    walkSway: 0.4,
    // Bezpiecznik: rzucony stworek, który długo nie staje (np. szturchany bez przerwy), czeka z marszem najwyżej tyle
    // sekund. Wspólny dla trybów, które chodzą.
    driftMaxS: 5,
  }),
  hop: Object.freeze({
    // Skok (E12-06, animation/hop.js), wspólny dla trybów, które skaczą. Przysiad przed wybiciem trwa tyle sekund, ściska
    // ciało o ułamek osi i pochyla je w stronę skoku (radiany): zapowiada ruch, zanim stopy się oderwą.
    crouchS: 0.2,
    crouchAxes: 0.08,
    lean: 0.06,
    // Po tylu sekundach od wybicia dotknięcie podłogi to już lądowanie, a po tylu od lądowania — następny ruch.
    takeoffS: 0.08,
    landS: 0.18,
    // Bezpiecznik: lot dłuższy niż tyle sekund kończy skok bez czekania na podłogę.
    flightMaxS: 3,
  }),
  explorer: Object.freeze({
    // Odkrywca (E6-02, animation/behaviors/explorer.js): stworek sam zwiedza scenę — odpoczywa,
    // rozgląda się, idzie do wybranego miejsca i znów odpoczywa; idzie chodem z grupy walk.
    // Długości w osiach ciała, czasy w sekundach. Odpoczynek między wyprawami losowany
    // z przedziału; pierwszy po włączeniu trybu jest krótki — odpowiedź na przycisk hosta widać od razu.
    restMinS: 1.2,
    restMaxS: 3,
    firstRestS: 0.3,
    // Rozglądanie się przed wyprawą: od jednego do tylu spojrzeń na miejsca, do których mógłby
    // pójść, każde trzymane losowy czas z przedziału; ostatnie wskazuje cel.
    scoutMaxLooks: 2,
    scoutMinHoldS: 0.35,
    scoutMaxHoldS: 0.8,
    // Długość wyprawy: krótsza nie wygląda na zwiedzanie, dłuższa — na ucieczkę przez scenę.
    // W ciasnej scenie stworek idzie najdalej, jak może, ale nie krócej niż tightTripAxes —
    // inaczej tylko się rozgląda.
    minTripAxes: 0.6,
    maxTripAxes: 2.5,
    tightTripAxes: 0.15,
    // Średnia prędkość marszu (osi/s): spacer.
    speedAxes: 0.5,
    // Próby losowania celu na jedną decyzję: w zwykłej scenie prawie zawsze któraś trafia w przedział
    // długości wyprawy, a w ciasnej zostaje najdalsza.
    targetTries: 8,
    // Bezpiecznik marszu: najwyżej tyle razy dłużej niż przejście drogi ze średnią prędkością, plus zapas
    // w sekundach — cel, do którego coś nie pozwala dojść, nie zatrzyma stworka na zawsze.
    tripTimeFactor: 3,
    tripTimeExtraS: 2,
    // Skoki (D-32): taka część wypraw to podskoki zamiast marszu — każdy najwyżej tyle osi w bok i tyle w górę…
    hopShare: 0.35,
    hopAxes: 0.45,
    hopHeightAxes: 0.16,
    // …a po dojściu z taką szansą jeden wyższy skok w miejscu.
    leapShare: 0.25,
    leapHeightAxes: 0.35,
    // Skok zajmuje najwyżej tyle wolnego miejsca nad głową, a niższego niż minHopAxes nie warto zaczynać: w ciasnej
    // scenie odkrywca tylko chodzi.
    headroomShare: 0.7,
    minHopAxes: 0.08,
  }),
  follower: Object.freeze({
    // Podążanie (E6-03, animation/behaviors/follower.js): stworek idzie za punktem wskazanym
    // kursorem albo palcem (wejście 'point', K-3) chodem z grupy walk i staje obok niego, patrząc
    // na punkt. Długości w osiach ciała.
    // Średnia prędkość marszu (osi/s): żwawiej niż odkrywca — ktoś go woła.
    speedAxes: 0.8,
    // Stworek staje, gdy punkt jest tyle osi od środka jego osi (kursor przy końcu ciała, a nie
    // w środku stworka), a rusza znowu, gdy punkt odejdzie dalej o startAxes — drobne ruchy ręki
    // nie każą mu dreptać w miejscu.
    reachAxes: 0.5,
    startAxes: 0.2,
  }),
  party: Object.freeze({
    // Impreza (E6-04, animation/behaviors/party.js): taniec w miejscu w stałym takcie — przysiad na
    // każde uderzenie, wychylenie na przemian w boki, wzrok w stronę wychylenia. Długości w osiach
    // ciała, mierzone przy głowie (ogon stoi). Takt w uderzeniach na minutę, z zegara symulacji
    // (w E8-04 da go muzyka); co beatsPerBar uderzeń akcent — przysiad i puls grubości accent razy
    // mocniejsze.
    tempoBpm: 120,
    beatsPerBar: 4,
    accent: 1.5,
    // Przysiad: głowa schodzi ku ogonowi o dipAxes, ciało ściska się i odbija (squash & stretch
    // z fizyki). Zejście zajmuje dipFraction uderzenia — szybko, w takt — a powrót resztę. Pomiar
    // E6-04 (7 rysunków): szarpnięcie głowy do 11,5 osi/s² przy progu odruchu mrugania 30, ściśnięcie
    // ciała do 7%, szerokość z pulsem grubości 0,92–1,30 rysunku.
    dipAxes: 0.04,
    dipFraction: 0.35,
    // Wychylenie: głowa na przemian o tyle w obie strony, skrajnie na uderzeniach. Po wyjściu z tańca
    // lekkie węzły wracają szybciej niż ciężkie, więc ciało na chwilę się zgina: przy 6% czworonóg
    // dochodził do limitu zgięcia (pomiar E6-04), przy 4,5% — do 15° przy limicie 18°.
    leanAxes: 0.045,
    // Postać stojąca szeroko nie przechyli się cała, więc brakującą część dokłada sam tułów, od bioder, czyli powyżej
    // takiej części ciała licząc od głowy. Na każdym uderzeniu poprawia swój udział o tyle niedoboru, najwyżej do tylu
    // zadanych wychyleń: przy 1,5 leżący wąż podskakiwał od machania głową. Bez tego czworonóg tylko przysiadał
    // (pomiar E12-06).
    hips: 0.5,
    bowLearn: 0.25,
    bowMost: 1.2,
    // Puls grubości w takt przysiadu (mnożnik trybu, K-4): tyle na uderzeniu, accent razy więcej na akcencie.
    puff: 0.12,
    // Wzrok: punkt tyle osi w bok od głowy przy skrajnym wychyleniu; dalszy niż gaze.targetReachAxes,
    // więc oczy dochodzą do pełnego wychylenia, zanim ciało dojdzie do skrajnego.
    gazeAxes: 1,
    // Taniec rozkręca się od zera przez tyle uderzeń. Bez tego tor zaczynał się w skrajnym wychyleniu,
    // lekka głowa dobiegała do niego szybciej niż ciężka szyja i czworonóg zginał się do limitu
    // (pomiar E6-04: 17,5°; przy 4 uderzeniach 2,5° — tyle co w samym tańcu).
    startBeats: 4,
    // Falowanie i oddech przyciszone (w spoczynku pełne): takt czyta się wyraźnie, a puls grubości
    // zastępuje oddech.
    sway: 0.2,
    breath: 0,
  }),
  mirror: Object.freeze({
    // Lustro stworka u gościa (E6-06, D-02; render/pose-buffer.js): pozy z silnika hosta przychodzą
    // kilkanaście razy na sekundę (APP_CONFIG.network.poseIntervalMs) z nierównym opóźnieniem sieci,
    // więc gość odtwarza je z bufora z tym opóźnieniem za najszybszą dostawą, interpolując między
    // sąsiednimi pozami. Mieści odstęp póz (ok. 67 ms) i rozrzut dostaw do ok. 80 ms; D-02 dopuszcza
    // 0,1–0,2 s. Spóźniona ponad to poza zatrzymuje lustro na chwilę na najnowszej.
    delayMs: 150,
    // Przesunięcie zegara hosta względem gościa to najmniejsza różnica „przyjście − czas pozy” z tylu
    // ostatnich milisekund: opóźnienie sieci tylko dokłada, więc minimum to najszybsza droga.
    clockWindowMs: 2000,
    // Zmiana tego przesunięcia (np. wolniejsza trasa) dochodzi płynnie — odtwarzanie przyspiesza albo
    // zwalnia najwyżej o ten ułamek, czego oko nie widzi — a większa niż resyncMs przeskakuje od razu
    // (zatkane łącze, które puściło: lustro nie nadrabia sekund w zwolnionym tempie).
    clockSlew: 0.05,
    resyncMs: 1000,
    // Tyle póz mieści bufor — przy 15 na sekundę ok. 2 s, z zapasem na opóźnienie i chwilowe zatory.
    capacity: 32,
  }),
});
