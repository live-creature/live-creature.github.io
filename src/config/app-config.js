// Ustawienia aplikacji w jednym miejscu (§4.1). Parametry stworka są osobno, w creature/creature-config.js.

export const APP_CONFIG = Object.freeze({
  sheet: Object.freeze({
    // Pusta kartka przyjmuje proporcje (szerokość / wysokość) wolnego miejsca na ekranie gościa,
    // ale tylko w tych granicach (D-14): skrajnie wydłużona kartka byłaby u hosta wąskim paskiem.
    minAspect: 1 / 2,
    maxAspect: 2,
    // Krótszy bok kartki w jednostkach logicznych (K-1); dłuższy wynika z proporcji. Stała skala
    // pozwala silnikowi stworka wyrażać rozmiary w jednostkach rysunku, bez zależności od ekranu.
    shortSide: 1000,
  }),
  drawing: Object.freeze({
    // Współrzędne zaokrąglane do 0,1 jednostki: to ułamek piksela nawet na dużym ekranie hosta,
    // a zapis w sieci jest krótszy i gość ma dokładnie te same liczby co host.
    coordinateDecimals: 1,
    // Limity całego rysunku: chronią pamięć i łącze, a u hosta odrzucają podejrzane dane z sieci.
    // Zwykły stworek to kilkadziesiąt kresek i kilka tysięcy punktów.
    maxStrokes: 1000,
    maxPoints: 20_000,
    // Największy identyfikator kreski (K-1): daleko poza zasięgiem jednej sesji, a licznik po wczytaniu
    // obcej migawki nie dojdzie do granicy dokładnych liczb całkowitych (tam identyfikatory by się powtarzały).
    maxStrokeId: 1_000_000_000,
    // Najdłuższa nazwa roli kreski (K-1).
    maxRoleLength: 32,
    // Najmniejszy odstęp kolejnych punktów kreski, w pikselach ekranu (CSS): gęstsze punkty niosą głównie
    // drgania palca i dane do przesłania. Dwa piksele to mniej niż grubość kreski, więc kształt zostaje.
    minPointSpacingPx: 2,
    // Grubość kreski w jednostkach rysunku (K-1), zapisana w każdej kresce: host rysuje ją tak jak gość,
    // niezależnie od swojego ekranu. Kreska bez grubości (rysunek sprzed E3-09) ma 12 — tyle miała wtedy każda.
    defaultLineWidth: 12,
    // Granice grubości. Dolna: pióro na bardzo dużej kartce gościa nie znika u hosta na mniejszej kartce
    // (3 jednostki to 1,5 px na kartce o krótszym boku 500 px). Górna: grube pióro na małej kartce telefonu
    // w poziomie nie zalewa rysunku.
    minLineWidth: 3,
    maxLineWidth: 40,
    // Pióro gościa (E3-09, decyzja użytkownika): trzy grubości w jednostkach rysunku, czyli ta sama
    // grubość względem kartki na każdym ekranie. 7 to „złoty środek” z testu na komputerze (najcieńsze),
    // 12 — z testu na telefonie (najgrubsze), 9,5 — pośrodku.
    penLineWidths: Object.freeze({ thin: 7, medium: 9.5, thick: 12 }),
    defaultPen: 'medium',
    // Promień gumki w jednostkach rysunku (E3-10), zależnie od wskaźnika. Palcem 40: na kartce telefonu
    // (krótszy bok ok. 340 px) koło o średnicy ok. 27 px — mniej więcej tyle, ile przykrywa opuszek palca.
    // Myszą i rysikiem dwa razy mniej (decyzja użytkownika po teście na komputerze): wskazują dokładnie,
    // a kartka na ekranie komputera jest większa. Nieznany rodzaj wskaźnika — jak palec.
    eraserRadius: Object.freeze({ touch: 40, mouse: 20, pen: 20 }),
    // Zapis rysunku gościa w pamięci karty (drawing-storage.js) najwyżej raz na tyle: starcie gumką to dziesiątki
    // zmian na sekundę, a każdy zapis to cały rysunek w JSON. Ukrycie i zamknięcie strony zapisują od razu.
    saveDelayMs: 500,
    // Podgląd zawodnika na kartce Pojedynku (ui/fighter-sheet-ui.js) liczy się tyle po podniesieniu palca, a nowa kreska
    // go odwołuje: rozpoznanie zwykłej postaci trwa 8 ms, gęstej 100 ms, a na telefonie kilka razy dłużej — liczone od
    // razu opóźniałoby kilka szybkich kresek z rzędu (oczy).
    previewDelayMs: 150,
    // Przypomnienie o oczach na kartce gościa w Zabawie (D-34) pojawia się dopiero po takiej przerwie w rysowaniu: rysunek
    // nie ma tam chwili, w której jest gotowy, a zdanie po każdej kresce tylko by przeszkadzało.
    eyesReminderMs: 4000,
  }),
  // Części ciała zawodnika w Pojedynku (D-24): rola kreski (K-1) → jej kolor na kartce, w kolejności palety.
  // Stoją tutaj, a nie w fight/, bo potrzebuje ich też kartka, a ui/ i drawing/ nie znają fight/ (§3.3). Kolory
  // mają na papierze kartki (--paper) kontrast co najmniej 3:1 i różnią się także przy zaburzeniach widzenia
  // czerwieni i zieleni. Zabawa ma role tylko dla oczu (creatureRoleColors niżej), a resztę rysuje atramentem.
  // Ozdoby (detail, E20-06) są szare, bo to jedyna pozycja, która w walce nic nie znaczy.
  fighterPartColors: Object.freeze({
    head: '#d55e00',
    spine: '#1b1d22',
    body: '#7a4210',
    arm: '#1f77d0',
    leg: '#00875f',
    eye: '#a3268f',
    detail: '#7d8590',
  }),
  // Tusz na całego zawodnika (D-27, E15-03), wspólny dla obu graczy: suma długości kresek w jednostkach rysunku
  // (drawing/ink.js). Mieszczą się w nim wszystkie rysunki testowe walki, także powiększone na całą kartkę telefonu
  // (najwięcej, 5900, bierze postać o czterech rękach i czterech nogach), a na zamalowanie dużej postaci nie starcza —
  // trzeba wybrać, co ma być duże.
  fighterInkLimit: 6000,
  // Rola kreski, która nie jest tuszem, tylko wskazuje miejsce gotowego oka (D-34): stuknięcie — miejsce, kółko —
  // także wielkość. Własne oko gracza to zwykła kreska z rolą `eye`.
  eyeSpotRole: 'eye-spot',
  // Gotowe oko, jedno dla kartki i obu silników: kartka pokazuje dokładnie to, co potem ożyje.
  readyEye: Object.freeze({
    // Najmniejszy promień w jednostkach rysunku: tyle ma oko postawione stuknięciem, a każde większe daje kółko. Nie
    // zależy od wielkości postaci, bo oko można postawić przed jej narysowaniem i nie może potem samo rosnąć. Z 30
    // (do E20-08) oczy małej postaci nachodziły na siebie, a mniejszych nie dało się zrobić. 15 to na postaci
    // wielkości kartki ok. 1/50 jej wysokości, jak u gotowych zawodników; na kartce telefonu koło o średnicy ok. 10 px.
    // Z 10 zostaje na arenie sama kropka, bez białka.
    radius: 15,
    // Wygląd jako ułamki promienia: grubość obwódki i promień źrenicy (E5-07).
    outlineFraction: 0.22,
    pupilFraction: 0.42,
  }),
  // Kolory ról na kartce Zabawy: atramentem jest wszystko oprócz własnych oczu, żeby było widać, co będzie mrugać. Ożywiony
  // stworek ma jeden kolor. Fiolet jest ten sam co w palecie zawodnika.
  creatureRoleColors: Object.freeze({ eye: '#a3268f' }),
  // Wiadomość w dymku stworka (D-47, E20-09): utils/speech.js dzieli tekst, a ui/speech-bubble.js go pokazuje.
  speech: Object.freeze({
    // Najdłuższa wiadomość w znakach, razem z nowymi liniami: kilka zdań. Dłuższa zajęłaby stworka na minuty.
    maxLength: 300,
    // Najdłuższy tekst jednego dymka: w największym dymku na telefonie w poziomie to cztery wiersze. Dłuższa linia przechodzi
    // do następnego dymka.
    bubbleLength: 90,
    // Ile dymków może czekać na swoją kolej — kto wyśle więcej naraz, traci nadmiar. To ok. 2 minuty krótkich.
    maxWaiting: 40,
    // Jak długo wisi dymek: chwila na zauważenie i czas na znak, z zapasem wobec zwykłego czytania (ok. 25 znaków na
    // sekundę), bo tekst rusza się ze stworkiem.
    hold: Object.freeze({ baseMs: 1600, perCharMs: 60, minMs: 3000, maxMs: 7000 }),
    fadeMs: 200, // tyle gaśnie dymek, zanim w jego miejscu pojawi się następny (styles/speech.css)
    // Miejsce dymka przy głowie, w pikselach CSS (ui/speech-geometry.js).
    place: Object.freeze({
      edge: 8, // odstęp od brzegu sceny
      gap: 5, // między głową a końcem ogonka
      tail: 18, // ogonek
      maxTail: 56, // najdłuższy ogonek: głowa bywa niżej niż podniesione ręce, a dymek stoi nad nimi
      lean: 0.2, // jaka część dymka zostaje po drugiej stronie głowy: 0,5 to dymek na środku
      returnS: 1, // po tylu sekundach z miejscem nad głową dymek wraca nad nią; krócej skakałby razem ze stworkiem
    }),
    // Jak dymek goni swoje miejsce (stałe czasowe w sekundach). W dół schodzi powoli: nad skaczącym stworkiem zostaje na
    // wysokości skoku, a rusza się sam ogonek — tekst da się czytać.
    follow: Object.freeze({ sideS: 0.15, riseS: 0.05, fallS: 0.8 }),
  }),
  // Klawisze Pojedynku na komputerze (ui/fight-input.js, E13-05, E20-07): trzymana szarża celuje myszą, a puszczona
  // strzela; naciśnięta krócej niż fightKeyHoldMs uzbraja procę do przeciągnięcia (zwykłe naciśnięcie klawisza trwa ok.
  // 0,1 s). Obrona działa, póki klawisz jest wciśnięty. To kody klawiszy (event.code), czyli miejsca na klawiaturze — te
  // same przy każdym układzie liter: dwa sąsiednie klawisze pod lewą ręką, gdy prawa trzyma mysz.
  fightKeys: Object.freeze({ dash: 'KeyS', guard: 'KeyD' }),
  fightKeyHoldMs: 200,
  room: Object.freeze({
    // Kod przepisuje człowiek z ekranu hosta, więc jest krótki. Ponad 200 tysięcy kombinacji wystarcza:
    // pokój żyje tylko w czasie sesji (D-05), a kod to wygoda, nie zabezpieczenie (§1.2).
    codeLength: 4,
    // Bez par mylących się znaków (0/O, 1/I, 2/Z, 5/S) oraz bez samogłosek i cyfr czytanych jak
    // samogłoski (3 = E, 4 = A): losowy kod nie złoży się w słowo, także wulgarne. Same wielkie litery,
    // bo kod jest ujednolicany do nich.
    codeAlphabet: '6789BCDFGHJKLMNPQRTVWX',
    // Jak długo przycisk „Kopiuj” pokazuje wynik („Skopiowano”): dość, żeby zauważyć, a potem przycisk
    // znowu mówi, co robi — kolejne kliknięcie to kolejne kopiowanie.
    copyFeedbackMs: 2000,
    // Poziom korekcji błędów QR: M odtworzy kod z ok. 15% uszkodzonych pól (odblask na ekranie, krzywe
    // zdjęcie), a link pokoju mieści się wciąż w małej wersji, więc pola są duże i kod skanuje się z daleka.
    qrErrorCorrection: 'M',
    // Jasny margines wokół QR w polach kodu: norma wymaga czterech — bez niego ciemne tło panelu
    // zlewa się z kodem i aparaty go nie znajdują.
    qrQuietZone: 4,
  }),
  network: Object.freeze({
    // Największa ramka kanału danych. Chrome przyjmuje do 256 KiB, ale kanał jest uporządkowany:
    // duża ramka zatrzymuje wszystkie następne, więc kreski na żywo czekałyby za migawką. 16 KiB
    // to też bezpieczna granica między przeglądarkami. Tekst protokołu to ASCII: znak = bajt.
    maxFrameBytes: 16 * 1024,
    // Największa wiadomość składana z części — chroni pamięć odbiorcy. Największy rysunek w limitach
    // z `drawing` ma w JSON ok. 339 KiB (test protokołu go buduje).
    maxMessageBytes: 512 * 1024,
    // Serwer sygnalizacji: darmowy publiczny serwer PeerJS (D-07, D-11). Pośredniczy tylko przy zestawianiu
    // połączenia; rysunek płynie potem bezpośrednio między urządzeniami albo — gdy droga bezpośrednia nie
    // wyjdzie — przez przekaźnik z iceServers.
    signaling: Object.freeze({ host: '0.peerjs.com', port: 443, secure: true, path: '/', key: 'peerjs' }),
    // STUN (Google) pozwala urządzeniu poznać swój publiczny adres, potrzebny do połączenia bezpośredniego
    // przez NAT. Przekaźnik TURN (D-29, E9-02) to darmowy plan ExpressTURN na koncie użytkownika: przeglądarka
    // zbiera kandydatów obu rodzajów, a ICE wybiera drogę bezpośrednią, gdy działa — przez przekaźnik idzie tylko
    // połączenie, którego inaczej nie da się zestawić (np. zapora komputera hosta odrzuca pakiety przychodzące).
    // Dane logowania są jawne z wyboru użytkownika (D-29): kto je skopiuje, zużyje najwyżej darmowy limit, a bez
    // karty nie ma kosztu. Darmowy plan działa tylko na porcie 3478; UDP i TCP — z drogi, której serwer nie
    // obsłuży, po prostu nie powstanie kandydat. Sieć, która blokuje także ten port, kończy się komunikatem
    // „Sieć blokuje połączenie” (§1.2).
    iceServers: Object.freeze([
      Object.freeze({ urls: 'stun:stun.l.google.com:19302' }),
      Object.freeze({
        urls: Object.freeze(['turn:free.expressturn.com:3478?transport=udp', 'turn:free.expressturn.com:3478?transport=tcp']),
        username: '000000002112652159',
        credential: 'p8kAobT1mPqyz6zABpvTJ9JxYMU=',
      }),
    ]),
    // Identyfikator hosta na wspólnym serwerze sygnalizacji to przedrostek i kod pokoju: kody innych
    // aplikacji korzystających z tego serwera nie trafią w nasze pokoje.
    peerIdPrefix: 'live-creature-',
    // Kroki łączenia (E9-03) — każdy ma własny limit i własny komunikat, więc gość nie zostaje z samym „Łączę…”.
    // Wczytanie biblioteki PeerJS (ok. 100 KiB, zwykle z pamięci przeglądarki): tyle trwa najwyżej zator sieci,
    // po nim — „Nie udało się wczytać połączenia”.
    libraryTimeoutMs: 20_000,
    // Rejestracja na serwerze sygnalizacji to zwykle ułamek sekundy; dłużej znaczy, że serwer jest nieosiągalny.
    signalingTimeoutMs: 10_000,
    // Odpowiedź hosta (u gościa): host odsyła opis połączenia przez serwer sygnalizacji w ułamku sekundy, a brak
    // pokoju serwer zgłasza od razu (w teście ok. 50 ms). Cisza znaczy, że pokój jest, ale strona hosta nie
    // odpowiada (np. uśpiony komputer, karta w tle na telefonie) — „Host nie odpowiada”, a nie wina sieci.
    answerTimeoutMs: 10_000,
    // Droga po odpowiedzi hosta: ICE sprawdza pary kandydatów, bezpośrednie i przez przekaźnik (w teście
    // z wymuszonym przekaźnikiem całe łączenie trwa ok. 1,4 s). Po tym czasie uznajemy, że sieć blokuje połączenie.
    // U hosta połączenie od gościa dostaje ten czas i czas odpowiedzi, licząc od zgłoszenia gościa — host, który
    // odpowie z opóźnieniem, nie skróci gościowi szukania drogi.
    connectTimeoutMs: 20_000,
    // Najwięcej losowań kodu, gdy wylosowany jest zajęty na serwerze. Przy ponad 200 tysiącach kodów
    // kilka kolizji z rzędu znaczy, że zawodzi coś innego — lepiej pokazać błąd, niż próbować bez końca.
    maxRoomCodeAttempts: 5,
    // Powitanie po otwarciu połączenia (hello → welcome albo reject) to jedna wymiana wiadomości.
    handshakeTimeoutMs: 5_000,
    // Gość przed połączeniem pyta inne karty tej przeglądarki, czy jego identyfikatora nie używa już żywa
    // karta (zduplikowana karta kopiuje pamięć karty — app.js). Odpowiedź przychodzi w kilka milisekund;
    // reszta to zapas na zajęty wątek strony, a łączenie i tak trwa dłużej.
    guestIdCheckMs: 200,
    // Puls przyjętego połączenia (network.js): co tyle każda strona wysyła `ping`, a druga od razu odpowiada
    // `pong`. Zerwanie, którego WebRTC nie zgłasza od razu albo wcale (telefon bez zasięgu, uśpiony laptop —
    // chwilowy stan ICE `disconnected` niczego nie zamyka), wykrywa dopiero cisza.
    heartbeatIntervalMs: 2_000,
    // Tyle ciszy (żadnej ramki) znaczy zerwanie. Pięć pulsów: krótki zator w sieci komórkowej nie przerywa
    // rysowania, a martwe połączenie widać po ok. 10 s.
    heartbeatTimeoutMs: 10_000,
    // Samoczynne ponowne łączenie gościa po zerwaniu (network.js): odstępy kolejnych prób, ostatni się
    // powtarza. Pierwsza szybko — zwykle to chwilowa utrata zasięgu — potem rzadziej, bez zasypywania serwera.
    reconnectDelaysMs: Object.freeze([1_000, 2_000, 4_000, 8_000, 15_000]),
    // Próba, która zaczęłaby się później niż tyle po zerwaniu, już się nie zaczyna: gość widzi „Połącz ponownie”.
    // Powrót sieci albo powrót na kartę zaczyna próby od nowa.
    reconnectWindowMs: 60_000,
    // Odstęp między wysłaniem pożegnania lub odmowy a zamknięciem połączenia: PeerJS zamyka całe połączenie
    // WebRTC od razu, więc wiadomość wysłana tuż przed zamknięciem mogłaby nie dojść.
    closeLingerMs: 500,
    // Paczki punktów (transport-queue.js): pierwsza zmiana po przerwie wychodzi od razu, a w trakcie
    // rysowania najwyżej jedna paczka na ten czas — 25 wiadomości na sekundę zamiast jednej na każdy ruch
    // palca (60–120 na sekundę). Średnio 20 ms czekania to mniej niż jedna klatka obrazu u hosta. Tak samo czekają
    // kawałki kresek po gumce.
    pointBatchMs: 40,
    // Kontrola przepływu: gdy w kanale czeka więcej niż tyle bajtów, nowe paczki czekają u gościa i łączą się
    // w większe. Kreska z kilku sekund to kilka KiB, więc taki zapas znaczy, że łącze nie nadąża — a dokładanie
    // do kanału tylko wydłużałoby opóźnienie rysunku u hosta.
    sendHighWaterBytes: 64 * 1024,
    // Przepełnienie: na zatkanym łączu tyle zaległych zmian (początek, paczka punktów, koniec, cofnięcie) zastępuje
    // jedna migawka rysunku — kolejka nie rośnie bez końca, a host i tak dostaje dokładnie to, co ma gość. Kilkaset
    // zmian to kilkadziesiąt kresek narysowanych, gdy łącze stało. Na wolnym łączu tyle naraz daje tylko gumka na gęstym
    // rysunku: zmiany wychodzą wtedy przed czasem paczki, bo migawka całości byłaby od nich większa.
    maxPendingChanges: 300,
    // Pozy stworka dla lustra u gościa (E6-06, D-02): host wysyła pozę z ostatniej klatki co tyle — kilkanaście
    // razy na sekundę (K-2), ok. 300 bajtów każda. Lustro interpoluje między pozami, więc płynność nie zależy od
    // tej częstości; szybkiego załomu ruchu (szturchnięcie) nie odda żadna rozsądna — pomiar w testach etapu
    // (tools/creature-stage-tests.mjs, „lustro u gościa”): co 33 ms odchyłka tylko o połowę mniejsza niż co 66 ms.
    // Szybkie mrugnięcie lustro zamyka płycej, bo powieki też są w pozie co 66 ms (tests/browser/mirror.json).
    // Ten sam odstęp ma punkt palca gościa ze sterami (E6-07, K-2 `point`) w drugą stronę.
    poseIntervalMs: 66,
    // Pozy walki dla lustra u gościa (E17-04), do 1160 B każda, częściej niż w Zabawie: kanał odzyskuje zgubiony pakiet dopiero
    // po trzech następnych, więc co 33 ms zacięcie trwa krócej niż co 66 ms. Co 25 ms pomiar nie dał już zysku
    // (tools/fight-stage-tests.mjs, część siec).
    fightPoseIntervalMs: 33,
    // Gdy gość tak długo nie potwierdza doręczenia, host przestaje dosyłać pozy (lag-meter.js). Mniej wstrzymywałoby je na
    // słabym łączu po każdym zgubionym pakiecie, a bez następnych pakietów wraca on później; więcej dawałoby starszy
    // obraz na łączu zatkanym (ten sam pomiar: 400 ms — ok. 1 s za hostem, 700 ms — 1,7 s, bez progu — ponad 10 s).
    fightPoseMaxLagMs: 400,
    // O ile obraz, na który patrzył gość naciskając obronę, może być starszy od najnowszego, który już dostał (seen-limit.js):
    // bufor lustra i nierówna droga. Pomiar (część siec): przy 100 ms uczciwemu przepada najwyżej 2% parowań, a zmyślona
    // chwila 200 ms po zobaczeniu ciosu paruje 0–3% ciosów; przy 150 ms — 20%, a bez granicy — prawie każdy.
    fightSeenSlackMs: 100,
    // Działania gościa w walce (intent-gate.js, E17-01), osobno stuknięcia, szarże i naciśnięcia obrony: ile przechodzi
    // na sekundę i ile naraz. Człowiek stuka najwyżej ok. 10 razy na sekundę. Naraz tyle, ile po zatorze sieci nie daje
    // więcej ruchu niż zwykłe szybkie stukanie: z boku 2 stuknięcia w jednej klatce to droga 1,5 wielkości postaci
    // (4 kolejne, 8 na sekundę — 1,9), a 3 naładowane wyrzucają za arenę 2 z 3 gotowych zawodników.
    intentsPerSecond: 12,
    intentBurst: 2,
    // Po takiej ciszy gościa host wstrzymuje mecz (match-link.js, E17-02): przeciwnik, którego nie słychać, nie powinien
    // zbierać ciosów. Bezczynny gość odzywa się samym pulsem, co najmniej raz na heartbeatIntervalMs, więc krótszy próg
    // wstrzymywałby mecz bez powodu; sekunda zapasu jest na nierówną sieć.
    guestSilenceMs: 3_000,
  }),
  dialog: Object.freeze({
    // Stuknięcie w tło zamyka okno potwierdzenia i panel wysuwany (ui/drawer.js, E8-03) dopiero po tym czasie
    // od otwarcia. Drugie stuknięcie podwójnego naciśnięcia „Wyczyść” albo uchwytu panelu trafia już w tło
    // i inaczej zamknęłoby okno, zanim użytkownik je zobaczy. Dłużej niż odstęp stuknięć w podwójnym
    // stuknięciu (Android: 300 ms).
    backdropCloseDelayMs: 500,
  }),
  audio: Object.freeze({
    // Głośność na start, 0…1 (E8-03 dało tylko wyciszenie, bez suwaka). Z krzywą niżej to ok. −4 dB: zostaje zapas
    // w górę, a pierwszy dźwięk po wejściu nie zaskakuje.
    defaultVolume: 0.8,
    // Głośność 0…1 przechodzi we wzmocnienie przez potęgę. Słuch odbiera głośność mniej więcej logarytmicznie, więc przy
    // liniowym wzmocnieniu prawie cała skala brzmi tak samo głośno, a cisza zaczyna się dopiero przy samym dole.
    // Kwadrat to prosty i powszechny kompromis.
    volumeExponent: 2,
    // Stała czasowa zmiany wzmocnienia przy zmianie głośności i wyciszeniu: skok w trakcie dźwięku słychać jako trzask.
    // 15 ms go wygładza, a zmiana jest prawie pełna (95%) po ok. 45 ms — wciąż od razu po kliknięciu.
    rampTimeConstantS: 0.015,
    // Najwięcej głosów naraz; nowy ponad limit wycisza najstarszy. Głos ma szczyt najwyżej 1 / maxVoices pełnej skali,
    // więc nawet wszystkie naraz nie przesterują wyjścia — bez ogranicznika, który zmieniałby brzmienie.
    maxVoices: 4,
    // Wyciszenie głosu, który ustępuje (ten sam dźwięk wyzwolony ponownie, limit głosów): urwany w pół dźwięk trzaska,
    // a 30 ms to wciąż „od razu”.
    stopFadeS: 0.03,
    // Ponowne wyzwolenie tego samego dźwięku (ten sam klucz) częściej niż co tyle przepada. Dźwięki zaczęte w jednej
    // chwili dodają się do siebie (ten sam przebieg w tej samej fazie), więc seria kliknięć dałaby jedno głośne
    // pyknięcie. 0,1 s to dłużej niż atak dźwięku i wyciszenie poprzedniego (stopFadeS), a krócej niż świadome
    // ponowne kliknięcie.
    retriggerS: 0.1,
    // Dźwięk ożywienia (E8-02): miękkie „bwiip” w górę — budzenie się — i trzy dzwoneczki akordu C-dur jeden po drugim,
    // razem ok. 0,6 s. Czasy w sekundach od początku dźwięku. `level` to część szczytu głosu (1 / maxVoices):
    // najgłośniej jest przy pierwszym dzwoneczku nad trzymanym ciałem — 0,6 + 0,35 = 0,95 granicy; test sumuje
    // obwiednie i pilnuje, żeby jej nie przekroczyły.
    animate: Object.freeze({
      // Ciało: fala trójkątna (miękka — słabe wyższe harmoniczne) wjeżdża glissandem z G3 nieco ponad G5 i osiada
      // na G5 — jak galareta, która się prostuje i chwilę sprężynuje. G5 należy do akordu dzwoneczków.
      body: Object.freeze({
        wave: 'triangle',
        fromHz: 196, // G3
        peakHz: 880, // A5
        sweepS: 0.2,
        settleHz: 784, // G5
        settleS: 0.32,
        attackS: 0.015,
        holdS: 0.15,
        endS: 0.42,
        level: 0.6,
      }),
      // Dzwoneczki: sinusy akordu C-dur (brzmi radośnie), od najniższego, z krótkim atakiem i wybrzmieniem.
      chimes: Object.freeze({
        wave: 'sine',
        notesHz: Object.freeze([1318.5, 1568, 2093]), // E6, G6, C7
        startS: 0.13,
        stepS: 0.07,
        attackS: 0.006,
        decayS: 0.3,
        level: 0.35,
      }),
    }),
    // Dźwięki walki (E16-04): każdy to lista tonów, a ton — glissando od fromHz do toHz przez cały swój czas, z krótkim
    // atakiem i wybrzmieniem do ciszy. Czasy w sekundach od początku dźwięku, `level` to część szczytu głosu; suma
    // tonów naraz nie przekracza 1 (test). Ruchy są ciche i krótkie, bo padają co chwilę, a ciosy głośniejsze i niższe.
    fight: Object.freeze({
      tap: Object.freeze([Object.freeze({ wave: 'sine', fromHz: 240, toHz: 480, startS: 0, attackS: 0.008, endS: 0.13, level: 0.4 })]),
      dash: Object.freeze([
        Object.freeze({ wave: 'triangle', fromHz: 150, toHz: 640, startS: 0, attackS: 0.03, endS: 0.3, level: 0.45 }),
        Object.freeze({ wave: 'sawtooth', fromHz: 75, toHz: 320, startS: 0, attackS: 0.05, endS: 0.24, level: 0.12 }),
      ]),
      // Cios: krótki stuk i spadający bas. Słabszy jest cichszy i wyższy (sounds.js).
      hit: Object.freeze([
        Object.freeze({ wave: 'triangle', fromHz: 260, toHz: 55, startS: 0, attackS: 0.004, endS: 0.24, level: 0.7 }),
        Object.freeze({ wave: 'square', fromHz: 520, toHz: 120, startS: 0, attackS: 0.003, endS: 0.06, level: 0.2 }),
      ]),
      // Parowanie: metaliczny dzwonek — niewspółmierne sinusy, inne niż każdy cios.
      parry: Object.freeze([
        Object.freeze({ wave: 'sine', fromHz: 1865, toHz: 1865, startS: 0, attackS: 0.003, endS: 0.45, level: 0.45 }),
        Object.freeze({ wave: 'sine', fromHz: 2793, toHz: 2793, startS: 0, attackS: 0.003, endS: 0.3, level: 0.25 }),
        Object.freeze({ wave: 'triangle', fromHz: 700, toHz: 500, startS: 0, attackS: 0.003, endS: 0.08, level: 0.2 }),
      ]),
      // Nokaut: długi zjazd w dół i głuche uderzenie na końcu.
      ko: Object.freeze([
        Object.freeze({ wave: 'triangle', fromHz: 587, toHz: 98, startS: 0, attackS: 0.01, endS: 0.7, level: 0.6 }),
        Object.freeze({ wave: 'triangle', fromHz: 130, toHz: 45, startS: 0.42, attackS: 0.005, endS: 0.85, level: 0.6 }),
      ]),
      // Wypadnięcie: gwizd spadania.
      ringout: Object.freeze([Object.freeze({ wave: 'sine', fromHz: 1400, toHz: 220, startS: 0, attackS: 0.02, endS: 0.75, level: 0.6 })]),
      count: Object.freeze([Object.freeze({ wave: 'triangle', fromHz: 523, toHz: 523, startS: 0, attackS: 0.005, endS: 0.16, level: 0.6 })]),
      go: Object.freeze([
        Object.freeze({ wave: 'triangle', fromHz: 1046.5, toHz: 1046.5, startS: 0, attackS: 0.005, endS: 0.4, level: 0.55 }),
        Object.freeze({ wave: 'sine', fromHz: 1568, toHz: 1568, startS: 0, attackS: 0.005, endS: 0.35, level: 0.3 }),
      ]),
    }),
  }),
  // Miernik z trybu diagnostycznego (utils/performance.js, E19-01).
  performance: Object.freeze({
    // Odstęp klatek powyżej tego to zgubiona klatka. Klatki przychodzą co wielokrotność odświeżania ekranu, więc próg stoi
    // w połowie między jedną (16,7 ms) a dwiema klatkami 60 Hz. Szybszy ekran może gubić co drugą i dalej mieć 60 na sekundę.
    lateFrameMs: 25,
    // Ile próbek pamięta: pięć minut klatek przy 120 Hz — runda z dogrywką z zapasem — i tyle samo wiadomości w walce, gdzie
    // w obie strony idzie ich ok. 100 na sekundę.
    keptFrames: 36_000,
    keptMessages: 30_000,
    // Pasek z odczytem (ui/performance-panel.js): co ile się odświeża i z ilu ostatnich milisekund liczy — z krótszego
    // czasu liczby skaczą, z dłuższego nie widać, że coś się zmieniło.
    panelRefreshMs: 1000,
    panelWindowMs: 5000,
    // Kopiowany raport ma dwie części: wszystko, co miernik pamięta, i ostatnie sekundy — to, co było na ekranie tuż przed
    // stuknięciem.
    reportWindowMs: 10_000,
  }),
  log: Object.freeze({
    // Ten sam komunikat wypisywany najwyżej raz na to okno; kolejny wpis podaje liczbę pominiętych.
    repeatWindowMs: 10_000,
    // Ile różnych komunikatów logger pamięta naraz — chroni pamięć, gdy błędy mają zmienną treść.
    maxTrackedKeys: 200,
  }),
});
