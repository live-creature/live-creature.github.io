# Live Creature — plan projektu

> **Jedyne źródło prawdy o projekcie.** Wizja, decyzje, architektura, zadania, testy i bieżący stan są w tym pliku — nie w innych notatkach i nie w historii rozmów.
>
> **Jedno okno rozmowy = jeden etap.** Każde nowe okno dostaje automatycznie briefing zbudowany z tego pliku: sekcję 0, sekcję aktywnego etapu i mapę numerów wierszy (mechanizm opisuje §8). Resztę czyta się punktowo, tylko gdy wymaga tego etap.
>
> Czytasz ten plik bez briefingu? Wystarczą sekcja 0 i sekcja aktywnego etapu w §5.

## 0. Briefing sesji

<!-- BRIEFING:START — treść do znacznika END trafia do każdego nowego okna rozmowy; pilnuj zwięzłości (kontrola: --sprawdz) -->

**Live Creature** to aplikacja webowa z dwoma trybami (§1). **Zabawa:** host tworzy pokój (kod, link, QR), gość rysuje na telefonie stworka, a po **OŻYW** rysunek ożywa u obu jako organicznie poruszająca się postać. **Pojedynek** (etapy 10–18): host i gość rysują zawodników i walczą 1 na 1. Technika: czyste ES Modules bez bundlera, Canvas 2D, WebRTC przez PeerJS, hosting statyczny. Jeden gość, sesja tymczasowa, zero kosztów (decyzje: §2).

### 0.1 Stan bieżący

| Pole | Wartość |
|---|---|
| Aktywny etap | 18 |
| Czeka na użytkownika | E8: P11 (wyciszenie) · E9: P16 (host na cudzym komputerze) · nowe napisy (E16, E17) · oceny na telefonie — na koniec całości |

### 0.2 Zasady

1. **Zakres.** Pracuj wyłącznie w folderze `live_creature`. Nie czytaj, nie kopiuj i nie zmieniaj plików spoza niego. Niczego nie pobieraj ani nie instaluj bez wyraźnej zgody użytkownika.
2. **Jedno okno rozmowy — jeden etap.** Zadania rób po kolei: następne dopiero, gdy poprzednie przeszło testy. Nie łącz w jednym kroku sieci, interfejsu, wejścia dotykowego, fizyki i zachowań.
3. **Jedna metoda pracy.** Trzymaj się tego briefingu i standardów z §4. Żadnych dodatkowych dokumentów (planów, raportów, ADR) ani innych szablonów pracy — także gdy podsuwa je skill lub wtyczka.
4. **Plan bez śmieci.** W planie zmieniasz tylko: pole wyboru zadania, „Stan bieżący”, wiersz etapu w §7.1 oraz fakty, które naprawdę się zmieniły (decyzja, kontrakt, otwarty problem). Żadnych dzienników, opisów przebiegu prac ani archiwów — historia jest w commitach.
5. **Oszczędzaj kontekst.** Plan i kod czytaj punktowo, nie całymi plikami bez potrzeby.
6. **Najpierw czytaj.** Kod zmienianych plików, ich zależności i miejsca wywołań. Nie przebudowuj działającego modułu, nie zmieniaj publicznego API i nie usuwaj funkcji bez sprawdzenia użyć i bez uzasadnienia.
7. **Nic dużego „przy okazji”.** Refaktoring, zmiana architektury lub protokołu, przebudowa fizyki to osobne zadania: najpierw plan, ryzyka i sposób wycofania.
8. **Fizyka.** Parametry tylko w `creature-config.js` (Zabawa) i `fight-config.js` (Pojedynek). Zmiana algorytmu wymaga testów, porównania przed/po i opisu wpływu na stabilność.
9. **Testy uczciwie.** Po zmianie uruchom testy modułu i test podstawowy (§6.1; T1–T2: `node tools/browser-check.mjs`). Wynik to PASS, FAIL, BLOCKED albo NOT RUN — nie zgłaszaj testu, którego nie wykonano. Prawdziwy telefon i sieć ważą więcej niż emulacja czy dwie karty przeglądarki.
10. **Zależności i usługi** tylko z uzasadnieniem i zgodą użytkownika; żadnych płatnych (D-07).
11. **Kod.** Jeden plik — jedna odpowiedzialność (granice: §3.3). Komentarze po polsku, wyjaśniają „dlaczego”; identyfikatory i nazwy plików po angielsku.
12. **Decyduj w granicach planu.** Decyzje techniczne podejmuj sam i nazwij je jednym zdaniem. Pytaj tylko o zakres, koszty, konta, instalacje, zmianę decyzji z §2 i testy, których nie zrobisz sam (telefon, sieć). Faktów nie zgaduj — sprawdzaj; ZAŁOŻENIE z §2 potwierdź w zadaniu rewizji danymi albo pytaniem.
13. **System pracy pod kluczem.** Sekcji 0, §6.4, §8, `.claude/` i `CLAUDE.md` nie zmieniasz bez zgody użytkownika: propozycja, zgoda, potem odciski (§8.3).

### 0.3 Przebieg rozmowy

**Start** — użytkownik wkleja polecenie zaczynające się od „START ETAPU” (pełny tekst: §8.2); samo „kontynuuj” znaczy to samo.

1. To okno realizuje aktywny etap, od pierwszego nieodhaczonego zadania — chyba że po „START ETAPU” stoi inny numer.
2. Zacznij odpowiedź od wiersza stanu: **Etap N — nazwa · zadania x/y · zaczynam od E#-## · zalecane: model · moc · briefing: z hooka albo wczytany skryptem**. Jeśli model tej rozmowy jest inny niż zalecany, dopisz to i zapytaj, czy kontynuować.
3. Przeczytaj sekcje z wiersza „Czytaj” (mapa wierszy: koniec briefingu) i sprawdź stan faktyczny: pliki etapu, `git status`, `git log -5`. Jeśli lista zadań nie pasuje już do kodu lub decyzji, najpierw popraw ją w planie.
4. Zapowiedz kolejność prac i zacznij pierwsze zadanie. Commit jest jeden — na koniec etapu, za zgodą użytkownika.

**Każde zadanie:** duże (kilka nowych plików albo obszarów naraz) najpierw rozpisz na kroki i pokaż podział — to pierwszy przystanek. Po zadaniu lub kroku: testy → pole wyboru na `[x]` (tylko za całe zadanie) → **STOP**: wynik w 2–4 wierszach i czekaj na „dalej”.

**Koniec etapu — zanim powiesz „gotowe”**

1. Uruchom testy etapu i test podstawowy (§6.1).
2. Audyt (§6.4): agent `audytor-etapu`; ustalenia sprawdź, potwierdzone błędy popraw i powtórz testy.
3. Rewizja planu następnych etapów (§6.4).
4. W planie: wiersz etapu w §7.1 (status i podsumowanie do dwóch zdań: co działa, wynik testów), „Aktywny etap” na następny, „Czeka na użytkownika”.
5. Uruchom `node .claude/hooks/session-briefing.mjs --sprawdz` i popraw zgłoszone błędy.
6. Zapytaj o zgodę i zrób commit `E#: opis` ze wszystkimi zmianami etapu; po pushu sprawdź testy na GitHubie (§3.5).
7. Podsumuj użytkownikowi w najwyżej sześciu wierszach: co działa · wyniki testów · zmiany w planie · co ma sprawdzić ręcznie · następny etap i zalecany dla niego model. Na koniec podaj w bloku kodu polecenie startowe z §8.2.

Jeśli etap nie mieści się w jednej rozmowie, zakończ na odhaczonym zadaniu — następne okno podejmie od pierwszego nieodhaczonego.

<!-- BRIEFING:END -->

## 1. Produkt

### 1.1 Wizja

Live Creature to aplikacja webowa działająca w przeglądarce, bez instalacji:

- **Host** uruchamia pokój i dostaje krótki kod, link do skopiowania oraz kod QR.
- **Gość** otwiera link albo skanuje QR telefonem i od razu jest w pokoju.
- Gość rysuje stworka na kartce; rysunek pojawia się u hosta na żywo, kreska po kresce.
- Host klika **OŻYW**. Aplikacja analizuje rysunek i zamienia go w poruszającą się postać na ekranie hosta.
- Host przełącza zachowania stworka: autonomiczne odkrywanie, podążanie za kursorem, tryb impreza.
- Projekt rośnie modułowo: nowe animacje i zachowania nie wymagają przebudowy całości.
- Od etapu 10 aplikacja ma dwa tryby wybierane w oknie startowym (D-22): **Zabawa** — wszystko powyżej — i **Pojedynek**, czyli gra 1 na 1 (§1.5).

### 1.2 Role i przepływ pokoju

**Host** tworzy pokój, udostępnia link i QR, widzi stan połączenia i rysunek gościa na żywo, uruchamia ożywienie i wybiera zachowanie stworka — albo oddaje stery gościowi i może je odebrać (D-21). Typowo: komputer lub duży ekran.

**Gość** dołącza przez `?room=KOD` albo wpisując kod na ekranie startowym, widzi stan połączenia i rysuje palcem, myszą lub piórem. Strona nie może mu się przy tym przewijać ani odświeżać. Po OŻYW hosta stworek ożywa też u gościa: telefon pokazuje w miejscu kartki lustro stworka hosta — to samo miejsce i ruch (D-02, od E6-06) — a „Rysuj dalej” wraca do rysunku. Sterować stworkiem gość może dopiero wtedy, gdy host odda mu stery (D-21, E6-07).

Przepływ:

1. Host wybiera w oknie startowym kafel trybu — „Zabawa” (kafel Pojedynku do E19-06 tylko z przełącznikiem `APP_CONFIG.modes.showDuel` albo `?duel` w adresie, E10-04); aplikacja losuje kod i otwiera połączenie.
2. Host widzi kod, link, przycisk kopiowania i QR.
3. Gość otwiera link; jego przeglądarka sprawdza kod i łączy się z hostem.
4. Obie strony pokazują prawdziwy stan połączenia.
5. Gość rysuje; host odbiera kreski i rysuje je na żywo.
6. Host klika OŻYW; silnik analizuje aktualny rysunek i uruchamia postać.

Sytuacje brzegowe — zachowanie ustala wskazane zadanie i wpisuje je do tej tabeli:

| Sytuacja | Zachowanie | Ustala |
|---|---|---|
| Błędny lub nieistniejący kod | Zły format (w polu albo w linku `?room=`): ekran startowy z tym kodem w polu i podpowiedzią, a adres traci błędny `?room=`. Pokoju o tym kodzie nie ma: widok gościa z „Nie ma takiego pokoju”, „Spróbuj ponownie” i „Wpisz inny kod” (formularz z kodem; „Wstecz” wraca do pokoju). Kreski zostają przy każdej ponownej próbie. | E3-04 |
| Pokój zajęty (drugi gość) | Host odmawia i zostaje z pierwszym gościem (D-01); drugi widzi „Pokój jest zajęty”, „Spróbuj ponownie” i „Wpisz inny kod”. Ta sama karta gościa (ten sam `guestId`) to nie drugi gość — zastępuje swoje stare połączenie. Zduplikowana karta jest drugim gościem: przy wejściu pyta inne karty przeglądarki, czy jej `guestId` jest w użyciu, i wtedy bierze nowy. Po wyjściu gościa pokój przyjmuje następnego. | E3-04 |
| Długie łączenie, host bez odpowiedzi, sieć bez drogi | Każdy krok łączenia gościa ma limit i własny komunikat, a napis stanu mówi, na co gość czeka (E9-03): biblioteka (20 s) i serwer (10 s) — „Łączę z serwerem…”; odpowiedź hosta (10 s) — „Czekam na hosta…”, po limicie „Host nie odpowiada” (pokój jest, strona hosta milczy — np. uśpiony komputer); droga (20 s od odpowiedzi) — „Szukam drogi do hosta…”, po limicie albo porażce ICE „Sieć blokuje połączenie” z podpowiedzią (inna sieć, dane komórkowe zamiast Wi-Fi); powitanie (5 s) — „Witam się z hostem…”. Każdy komunikat ma „Spróbuj ponownie”, a seria prób po zerwaniu ponawia też host bez odpowiedzi i sieć bez drogi; host dalej czeka na gościa. Gdy droga bezpośrednia nie wychodzi, połączenie idzie przez przekaźnik TURN (D-29); bez drogi zostaje sieć, która blokuje też jego port 3478 (§7.2). | E3-04, E9-03 |
| Brak internetu lub serwera sygnalizacji | Host: „Pokój nie powstał” bez kodu, QR i linku, „Spróbuj ponownie” zakłada pokój z nowym kodem (po odświeżeniu strony — z dotychczasowym). Utrata serwera przy otwartym pokoju: host rejestruje pokój ponownie pod tym samym kodem — po 1, 2, 4, 8, a potem co 15 s bez limitu, po powrocie sieci lub na kartę od razu; bez gościa status „Łączę ponownie…”, a przyjęty gość rysuje dalej. Gość: „Brak połączenia z serwerem” i „Spróbuj ponownie”. Niewczytana biblioteka PeerJS (błąd albo 20 s bez wyniku): „Odśwież stronę”. | E3-04 |
| Rozłączenie i ponowne połączenie | Zerwanie wykrywa zamknięcie kanału albo puls — 10 s ciszy (K-2). Gość łączy się sam: próby po 1, 2, 4, 8, a potem co 15 s, póki mieszczą się w 60 s od zerwania; po powrocie sieci lub na kartę — od razu. Status „Łączę ponownie…”, rysowanie trwa, a każde połączenie zaczyna się od migawki, więc host dostaje też kreski z przerwy. Bez skutku: „Połączenie zerwane” i „Połącz ponownie” (powrót sieci lub karty też zaczyna próby od nowa); bez pokoju na serwerze — „Pokoju już nie ma” (wiersz o zamknięciu pokoju). Host czeka z ostatnim rysunkiem na ekranie i przyjmuje tego samego gościa po `guestId`. Lustro stworka u gościa zamiera na ostatniej klatce; po powitaniu host przysyła stan stworka od nowa — ten sam stworek tylko odbudowuje lustro, a nowy (OŻYW w przerwie) staje w miejscu kartki. Nie ponawia się pierwsze dołączenie (błąd widać od razu), zamknięty pokój ani odmowa. | E3-07, E6-06 |
| Odświeżenie strony gościa lub hosta | Widok zostaje: gość ma adres `?room=` z trybem pokoju (`&mode=`), host wpis w historii z trybem („Wstecz” wraca z niego do startu; wpis z trybem, którego aplikacja nie zna, otwiera start). Gość: rysunek pokoju czeka w pamięci karty (D-05), więc po odświeżeniu — także po wyrzuceniu karty z pamięci przez Androida — kartka wraca, ten sam `guestId` pozwala hostowi rozpoznać gościa, a migawka przywraca u niego rysunek; „Cofnij” zaczyna od nowa, inny kod pokoju — od pustej kartki. Host: kod pokoju czeka w pamięci karty, więc odświeżona strona rejestruje ten sam pokój, gość wraca do niego sam (ponowne łączenie), a jego migawka przywraca rysunek u hosta. Gdy serwer trzyma jeszcze rejestrację poprzedniej strony, host ponawia kod w odstępach i w oknie ponownego łączenia (60 s), a potem — np. w zduplikowanej karcie — dostaje nowy kod. „Wstecz” zamyka pokój i zapomina kod. Pojedynek (E15-04): zawodnik hosta też czeka w pamięci karty, ale nie należy do pokoju — wraca także z nowym kodem i w następnym pokoju tej karty. Stworek: odświeżony gość po powitaniu znowu widzi lustro stworka hosta; odświeżony host zaczyna bez stworka, więc gość wraca do kartki. | E3-07, E6-06, E10-03, E15-04 |
| Tryb pokoju u gościa | Tryb wybiera host i podaje go w powitaniu (K-2); link hosta niesie podpowiedź `&mode=`, więc gość z linku od razu widzi ekran trybu. Gość z wpisanym kodem, ze starym linkiem bez trybu albo z podpowiedzią, której aplikacja nie zna, czeka do powitania w widoku z kodem i stanem połączenia, a potem dostaje ekran trybu hosta i adres z `&mode=`; podpowiedź inna niż tryb hosta — po powitaniu ekran trybu hosta. Powitanie bez trybu (host sprzed E10) to Zabawa. Tryb z powitania, którego aplikacja nie zna (nowszy host): gość kończy połączenie, a komunikat o nieznanym trybie ma „Odśwież stronę”; host czeka na następnego gościa. Pokój Pojedynku (E10-05): ekran trybu powstaje po wczytaniu jego modułu — do tego czasu napis wczytywania (gość z kodem: widok dołączania), a gdy moduł się nie wczyta, komunikat z „Odśwież stronę”; zerwanie, odświeżenie i „Wstecz” jak w Zabawie. | E10-03, E10-05 |
| Przerwa w meczu Pojedynku | Mecz stoi, gdy połączenie jest zerwane, gość milczy dłużej niż 3 s (`guestSilenceMs`) albo karta hosta jest ukryta; pytanie o wyjście i telefon w pionie go nie wstrzymują. Po zerwaniu i po odświeżeniu strony gościa mecz idzie dalej z tym samym stanem, gdy gość ma już ekran; jego marsz i obrona są puszczone. Wznowioną rundę i przerwane odliczanie poprzedza „3, 2, 1” (użytkownik 2026-12-23). Odświeżenie strony hosta kończy mecz i obaj wracają do kartek. Wyjście jednego gracza („Leave”, a u hosta też „Wstecz”) kończy mecz obu — zrobione w przerwie połączenia druga strona poznaje po powrocie. Gdy samo ponowne łączenie się skończy, arena gościa znika, a po „Połącz ponownie” wraca, jeśli host nadal czeka. Inny gość w pokoju też kończy mecz poprzedniego. | E17-02 |
| Zamknięcie pokoju przez hosta | „Wstecz” u hosta zamyka pokój: gość dostaje pożegnanie, status „Rozłączono” i „Host zamknął pokój” z „Wpisz inny kod”; nikt nie ponawia. Zamknięcia karty lub przeglądarki hosta strona nie odróżni od odświeżenia, więc gość łączy się ponownie jak po zerwaniu; gdy po serii prób pokoju nadal nie ma na serwerze — „Pokoju już nie ma” z „Połącz ponownie” i „Wpisz inny kod” (pokój wraca, gdy host otworzy go znowu w tej samej karcie). Rysunek zostaje u gościa. | E3-07 |

Kod pokoju to wygoda, a nie zabezpieczenie: cztery znaki dają małą przestrzeń. Dodatkowych zabezpieczeń nie ma (ocena E3-04): pokój żyje tylko, póki host ma otwartą kartę, przyjmuje jednego gościa (D-01), a zgadnięty kod pozwala najwyżej rysować na cudzym ekranie — host zakłada wtedy nowy pokój. Limit prób i wygasanie pokoi wymagałyby własnego serwera (D-07), bo publiczny serwer PeerJS przyjmie połączenie z pominięciem aplikacji; losowy token w linku wykluczyłby wpisanie kodu z ekranu hosta; potwierdzanie gościa przez hosta to dodatkowy krok przy każdym dołączeniu — do ponownej oceny, jeśli zdarzy się nadużycie. W kodzie front-endu nie ma sekretów: dane serwera PeerJS i TURN z §3.1 są publiczne.

### 1.3 Docelowe wrażenie

Stworek ma wyglądać jak żywy organizm: bezwładność, sprężystość, falowanie, oddychanie, mruganie, reakcje na bodźce. Jakość ruchu ma być wyraźnie lepsza niż przesuwanie niezależnych punktów — dlatego rysunek jest przypinany do wspólnego szkieletu (D-13), a nie animowany kreska po kresce.

### 1.4 Zakres pierwszej wersji

Pierwsza wersja (MVP) jest gotowa, gdy:

- host tworzy pokój i udostępnia go linkiem oraz QR;
- gość dołącza z telefonu bez wpisywania jakichkolwiek ustawień;
- rysowanie jest płynne i nie przewija strony;
- host widzi rysunek na żywo;
- OŻYW zamienia rysunek w animowanego stworka;
- fizyka jest stabilna, a jej parametry stroi się w jednym miejscu;
- błędy połączenia są obsłużone i zakomunikowane;
- aplikacja działa przez HTTPS na darmowym hostingu;
- lista testów regresji i stan w tym pliku są aktualne.

Odpowiada to etapom 0–4 razem z wdrożeniem testowym z E3-07. Etapy 5–8 podnoszą jakość ruchu, dodają zachowania, hosting docelowy i dźwięk; etap 9 naprawia łączenie między sieciami (D-29); etapy 10–18 budują tryb Pojedynek (§1.5) na silniku wspólnym z Zabawą, który w etapie 12 daje też Zabawie grawitację (D-23, D-32), a etap 19 zamyka publikację obu trybów.

Kolejność priorytetów: najpierw niezawodny przepływ host–gość i poprawne dane rysunku, potem stabilne ożywienie, dopiero potem zachowania, efekty i muzyka.

Poza pierwszą wersją (świadomie odłożone, lista w §7.4): wielu gości, zapis stworków, suwaki fizyki na żywo, gwarancja działania na iOS, jakiekolwiek płatne usługi.

### 1.5 Pojedynek

Drugi tryb aplikacji (D-22…D-28): własna gra w gatunku fizycznych pojedynków. Bierzemy reguły gatunku — starcie 1 na 1, rundy, arena, z której można spaść — a wygląd, arenę i nazwy mamy własne. Do E19-06 tryb jest ukryty na publicznej stronie.

1. Host wybiera „Pojedynek” w oknie startowym i dostaje pokój jak w Zabawie; gość dołącza tym samym linkiem albo kodem, a tryb poznaje od hosta.
2. Każdy bierze gotowego zawodnika (D-35) albo rysuje własnego: wybiera część z palety (głowa, kręgosłup, tułów, ręka, noga, oczy), a kreska w kolorze części od razu nią jest; głów, rąk i nóg rysuje, ile chce (D-24). Limit tuszu jest wspólny, a proporcje dają cechy (D-27). Podgląd pokazuje, jak silnik zrozumiał rysunek; przeciwnika widać dopiero na arenie (D-37).
3. Gdy obaj potwierdzą gotowość, zawodnicy stają na arenie: jedna platforma z krawędziami, grawitacja, widok z boku (D-23); na telefonie zawsze w poziomie (D-36).
4. Walka toczy się w czasie rzeczywistym (D-25): stuknięcie odpycha własnego zawodnika od miejsca stuknięcia, a przytrzymanie ładuje siłę; „Szarża” to przycisk, a potem proca; „Obrona” to krótko parowanie, a przytrzymana — blok. Każde działanie kosztuje energię, która wraca z czasem.
5. Ranią rozpędzone ręce i nogi; głowa i kręgosłup tylko odpychają (D-31 — w późniejszej walce na broń rani tylko broń). Rundę przegrywa ten, komu skończy się życie albo kto wypadnie z areny, a po minucie rundy życie obu zaczyna samo ubywać; mecz trwa do 3 wygranych rund (D-26).
6. Bez drugiego gracza można walczyć z botem (D-28).

## 2. Decyzje

Statusy: **POTWIERDZONA** — wybór użytkownika. **ZAŁOŻENIE** — przyjęte przez asystenta 2026-12-09 na podstawie upoważnienia „sam zdecyduj, żeby było jak najlepiej”; obowiązuje, a w zadaniu z kolumny „Rewizja” trzeba je potwierdzić z użytkownikiem lub danymi. Użytkownik może zmienić każdą decyzję w dowolnej chwili — zmiana trafia do tej tabeli.

| ID | Decyzja | Status | Rewizja | Konsekwencje |
|---|---|---|---|---|
| D-01 | Jeden gość na pokój | POTWIERDZONA 2026-12-09 | — | Jedno połączenie; wiadomości niosą `guestId`, żeby późniejsze rozszerzenie nie wymagało zmiany protokołu; drugi gość dostaje czytelną odmowę. |
| D-02 | Stworek ożywa u hosta i u gościa, a gość widzi to samo co host: stworka liczy silnik hosta, a gość pokazuje jego lustro — pozę z hosta na tej samej migawce, w kadrze pola hosta (zmiany z 2026-12-10: pierwotnie renderował tylko host, potem każda strona miała liczyć własny ruch) | POTWIERDZONA 2026-12-10 | — | Silnik nie zna sieci (K-3): host oddaje pozę (węzły kręgosłupa, grubość, oczy), sesja stworka (`network/creature-session.js`) wysyła ją kilkanaście razy na sekundę (K-2), a egzemplarz silnika u gościa ją rysuje bez własnej fizyki — miejsce, szturchnięcia, marsz i mrugnięcia jak u hosta, z opóźnieniem ok. 0,1–0,2 s. Host wysyła też swój szkielet, więc obie strony budują tego samego stworka. Zerwanie: lustro zamiera do ponownego połączenia. Realizacja: E6-06. Dźwięk gra też u gościa (D-17). |
| D-03 | Gość rysuje dowolne kreski | POTWIERDZONA 2026-12-09 | — | Stworek powstaje z kresek bez ról (D-13); rolę mają w Zabawie tylko oczy (D-34). |
| D-04 | Start od zera | POTWIERDZONA 2026-12-09 | — | Nie ma wcześniejszego kodu do analizy ani do zachowania. |
| D-05 | Sesja tymczasowa | POTWIERDZONA 2026-12-09 | — | Bez backendu; zapis tylko w pamięci karty (sessionStorage), która znika razem z kartą — gość trzyma tam identyfikator i rysunek pokoju, host — kod pokoju i swojego zawodnika, więc odświeżenie niczego nie kasuje (uzupełnienie użytkownika z E3-07). |
| D-06 | Host steruje przyciskami trybów i kursorem | POTWIERDZONA 2026-12-09 | — | Panel hosta z przyciskami zachowań; suwaki fizyki poza pierwszą wersją. |
| D-07 | Zero kosztów | POTWIERDZONA 2026-12-09 | — | Żadnych płatnych usług (TURN, hosting, sygnalizacja). Gdy sieć blokuje P2P, aplikacja mówi to wprost zamiast korzystać z płatnego przekaźnika. Darmowy przekaźnik: D-29. |
| D-08 | Testy: telefon z Androidem jako gość, komputer z Windows jako host | POTWIERDZONA 2026-12-09 | — | iOS/Safari nie jest testowany: w wynikach NOT RUN, w instrukcji jako ograniczenie. |
| D-09 | Praca wyłącznie w folderze `live_creature`; nic nie jest pobierane ani instalowane bez zgody | POTWIERDZONA 2026-12-09 | — | Zasada 1 w §0.2. Biblioteki zewnętrzne dochodzą dopiero po uzgodnieniu ich źródła. |
| D-10 | Asystent: Claude Code w VS Code; jedno okno rozmowy na etap; ten plik jest jedynym źródłem prawdy, wczytywanym hookiem; plan przechowuje stan i krótkie podsumowania etapów, bez dzienników | POTWIERDZONA 2026-12-09 | — | Mechanizm w §8. Nie powstają osobne dokumenty o projekcie, dzienniki sesji ani archiwa; historia jest w commitach. |
| D-11 | PeerJS zostaje, ale za własnym API w `network/` | POTWIERDZONA 2026-12-09 | — | Technologię połączenia da się wymienić bez zmian w reszcie aplikacji. Rewizja E3-08: to, czy sieć przepuści połączenie, zależy od NAT i przekaźnika, a nie od biblioteki — inna biblioteka WebRTC tego nie zmieni; PeerJS i jego publiczny serwer sygnalizacji działają (testy na prawdziwym serwerze, także z GitHub Pages). |
| D-12 | Canvas 2D | ZAŁOŻENIE | — | WebGL tylko wtedy, gdy jakość deformacji naprawdę tego wymaga. Rewizja E5-01 (pomiary): przy limitach K-1 (1000 kresek, 20 000 punktów) parser 6 ms, fizyka+poza 1,1 ms/klatkę, typowy rysunek 0,02 ms — Canvas 2D wystarcza. |
| D-13 | Stworek to wspólny szkielet (kręgosłup z fizyką) z przypiętymi punktami rysunku, a nie niezależnie poruszające się kreski | ZAŁOŻENIE | — | Kształt nie rozjeżdża się w ruchu; parser i format K-1 nie zakładają jednej kreski. Rewizja E5-01 (pomiary): potwierdzona — energia nie rośnie (10 min zaburzeń), po impulsie powrót do rysunku w 1–2 s, bez NaN; granice jakości (skok ramki przy węzłach, przejściowy rozciąg, absolutny limit prędkości, identyczna dynamika każdego stworka) adresują E5-02…E5-04. FABRIK jako odwrotna kinematyka do celu jest w E5 zbędny (ewentualnie E6, gdyby zachowanie sięgało do celu), ale jego mechanika przebiegów przód–tył wchodzi w E5-04 jako projekcja ograniczająca rozciąg segmentów. |
| D-14 | Rysunek żyje w logicznym układzie współrzędnych. Pusta kartka przyjmuje proporcje ekranu gościa (w granicach 1:2–2:1), pierwsza kreska zamraża je do wyczyszczenia, a proporcje są zapisane w rysunku | POTWIERDZONA 2026-12-09 | — | Wygląda tak samo u gościa i hosta, niezależnie od ekranu; obrót w trakcie rysowania zmniejsza kartkę, a nie zmienia jej kształtu; host i silnik przyjmują każde proporcje z tego zakresu. |
| D-15 | Wdrożenie testowe na darmowym hostingu statycznym już w etapie 3 | POTWIERDZONA 2026-12-09 | — | Test z sieci komórkowej wymaga publicznego adresu HTTPS. Wybór użytkownika z E3-07: GitHub Pages z publicznego repozytorium; od E7-02 (decyzja użytkownika 2026-12-11) repozytorium należy do darmowej organizacji `live-creature`, więc adres strony nie zawiera nazwy konta (§3.1). Pages podaje pliki z `Cache-Control: max-age=600`, więc moduły i style mają w adresie wspólną wersję wdrożenia ze skrótu treści — po wdrożeniu przeglądarka pobiera je od nowa razem (E7-02, §3.1). |
| D-16 | Testy jednostkowe wbudowanym `node --test`, bez zależności | ZAŁOŻENIE | — | Logika jest oddzielona od DOM, żeby dało się ją uruchomić w Node. Sprawdzone w E0-02: działa bez `package.json`. |
| D-17 | Dźwięk gra u hosta i u gościa, każdy z własnym wyciszeniem (zmiana z 2026-12-12: pierwotnie tylko u hosta, bo stworka pokazywał tylko host) | POTWIERDZONA 2026-12-12 | — | Moduł `audio/` nie zna roli: każda strona ma własny menedżer dźwięku i kontrolki (E8-03). U gościa dźwięk wyzwala wiadomość z sieci (nowy stworek w lustrze), a przeglądarka uruchamia dźwięk dopiero po geście na stronie — zagra, jeśli gość wcześniej jej dotknął (rysował, stuknął). W jednym pokoju telefon gra z opóźnieniem lustra; to echo gość wycisza u siebie. |
| D-18 | Komentarze i dokumentacja po polsku; identyfikatory i nazwy plików po angielsku | ZAŁOŻENIE | na życzenie | Zasada 11 w §0.2. |
| D-19 | Liczy się efekt, nie oszczędność: opus do budowy, fable tylko do etapów wymagających kreatywnego podejścia; moc xhigh albo max — bez sonnet i bez niższych mocy (zmiana z 2026-12-13: odpadło też high — z obserwacji użytkownika model się na nim męczy) | POTWIERDZONA 2026-12-13 | — | Zalecenie stoi w wierszu „Model i moc” każdego etapu (przydział do etapów zaproponował asystent); hook pokazuje je na starcie okna i zgłasza inny model, a `--sprawdz` odrzuca wartości spoza tej decyzji w etapach do zrobienia. Nowe okno startuje domyślnie na xhigh (`effortLevel` w `.claude/settings.json`); max użytkownik wybiera sam poleceniem `/effort`. |
| D-20 | Szturchnięcie ma dwa tryby do przełączania: sprężysty — stworek odskakuje i wraca w miejsce z rysunku; przesuwający — stworek sunie po scenie i w nowym miejscu wraca do kształtu z rysunku (do pionu, bez obrotu). Docelowo przesuwający | POTWIERDZONA 2026-12-10 | — | K-3: `poke` dostaje tryb. Silnik dostaje ruchomą kotwicę (przesunięcie pozy spoczynkowej) i granice sceny w jednostkach rysunku już w E6-00, nie w E6-02 — Odkrywca i Podążanie użyją tej samej kotwicy. Przełącznik w piaskownicy i u hosta (w E6-05 trafia do panelu trybów). Gość widzi przesunięcia w lustrze stworka hosta (D-02). |
| D-21 | Host może oddać gościowi stery stworka: wtedy steruje tylko gość — tryby, szturchnięcie i palec — a host ogląda jak gość; host w każdej chwili odbiera stery i całe sterowanie znika u gościa. Zanim host odda stery, gość go nie widzi („niespodzianka”) | POTWIERDZONA 2026-12-10 | — | Polecenia gościa idą do hosta (K-2), który prowadzi jedyny silnik (D-02), a gość widzi skutek w lustrze. Stery wracają do hosta także po rozłączeniu gościa; nowy gość zaczyna bez sterów. OŻYW zostaje u hosta. Realizacja: E6-07. |
| D-22 | Aplikacja ma dwa tryby wybierane w oknie startowym: „Zabawa” (wszystko sprzed etapu 10; od etapu 12 z grawitacją — D-32) i „Pojedynek” (gra). Najpierw powstaje Pojedynek, a etap publikacji jest ostatni i obejmuje oba tryby | POTWIERDZONA 2026-12-13 | — | Tryb jest cechą pokoju: wybiera go host, a gość dostaje go od hosta (E10-03). Pojedynek w budowie jest ukryty na publicznej stronie do E19-06 — odsłonięcie następuje po testach przed publikacją. Złożenie każdego trybu ma własny moduł w `src/modes/`. |
| D-23 | Pojedynek: host i gość rysują własnych zawodników i walczą 1 na 1 w czasie rzeczywistym, w widoku z boku, na arenie z grawitacją. To własna gra w gatunku fizycznych pojedynków: bierzemy reguły gatunku, a wygląd, arenę i nazwy mamy własne. Silnik ciała jest wspólny z Zabawą (zmiana z 2026-12-14: pierwotnie osobny silnik walki) — jedna spójna gra, nie dwie różne na jednej stronie | POTWIERDZONA 2026-12-14 | — | `creature/` dostaje kilka łańcuchów, grawitację i podłoże, a `src/fight/` to warstwa gry: zawodnik z ról, arena, sterowanie, ciosy, mecz (§3.6); walkę liczy host, a gość widzi lustro (D-02); D-01 bez zmian. Pierwsza wersja: jedna prosta arena (platforma z krawędziami) i bez broni — reszta w §7.4. |
| D-24 | Zawodnik ma oznaczone części ciała: gracz wybiera część z palety — głowa, kręgosłup, tułów, ręka, noga, oczy, każda w swoim kolorze — a narysowana kreska od razu nią jest. Kręgosłup jest obowiązkowy i mówi, jak postać się zgina, a tułów („Body”) to nieobowiązkowa otoczka, która daje masę i rozmiar (użytkownik 2026-12-23). Na starcie żadna część nie jest wybrana: kartka nie rysuje, tylko prosi o wybór (użytkownik 2026-12-23). Głów, rąk i nóg może być dowolnie dużo (smok z trzema głowami, cztery ręce) — gra nie ogranicza wyobraźni | POTWIERDZONA 2026-12-16 | — | Role kresek (K-1) są w Pojedynku obowiązkowe; w Zabawie dalej zgaduje heurystyka (D-03). Oczy: D-34. Kręgosłup jest jeden: razem z tułowiem to ciało, do którego — także do brzegu tułowia — zaczepia się reszta; sam tułów bez kręgosłupa to odmowa. Postać musi być połączona: część oderwana od reszty to odmowa ze wskazaniem kresek — bez niewidocznych kości — a każda kreska ma rolę. Nietypowe postacie wyważa się po MVP (E18-02), a nie zakazem przy rysowaniu. |
| D-25 | Sterowanie szturchnięciem: stuknięcie odpycha własnego zawodnika od miejsca stuknięcia (jak tryb przesuwający, D-20), a przytrzymanie ładuje siłę. Atak specjalny „szarża”: przycisk z boku ekranu, potem proca — odciągnij od zawodnika i puść. Przycisk obrony: krótko — parowanie (odbija cios i ogłusza atakującego), przytrzymany — blok (mniej obrażeń i odrzutu, bez ruchu) | POTWIERDZONA 2026-12-13 | — | Każde działanie kosztuje energię, która wraca z czasem. Na komputerze steruje mysz i tak zostaje; na telefonie ten gest zastąpią drążek i przyciski (D-39). Zamiary gościa idą do hosta od początku meczu (stery z D-21 dotyczą tylko Zabawy). Realizacja: E13, skutki ciosów — E14. |
| D-26 | Rundę przegrywa ten, komu skończy się życie albo kto wypadnie z areny; mecz do 3 wygranych rund. Runda ma 60 s, a potem życie obu zawodników zaczyna samo ubywać, żeby zachęcić do agresywniejszej gry (użytkownik 2026-12-23) | POTWIERDZONA 2026-12-23 | — | Pasek życia: mocniejsze uderzenie zabiera więcej. Dogrywka (E16-01): ubywa obu po równo, 5% życia na sekundę, więc runda ma najwyżej ok. 80 s; równe życie do końca to remis bez punktu. Liczby stoją w `fight-config.js` (grupa `match`). |
| D-27 | Kształt rysunku wpływa na walkę: limit tuszu jest wspólny, a proporcje dają cechy (zasięg, masa, siła ciosu) | POTWIERDZONA 2026-12-13 | E18-02 | Tusz to suma długości kresek, najwyżej 6000 jednostek rysunku na zawodnika (`fighterInkLimit`, `drawing/ink.js`), z miernikiem na kartce (E15-03); cechy i ich wyważenie w E18, sprawdzane testami bot kontra bot. |
| D-28 | Przeciwnik-bot: trening bez drugiego gracza i automatyczne testy balansu | POTWIERDZONA 2026-12-13 | — | Bot steruje tymi samymi zamiarami co gracz (E16-02), więc testuje prawdziwą grę. |
| D-29 | Sieci, w których połączenie bezpośrednie nie wychodzi, obsługuje darmowy przekaźnik — zmiana decyzji z E7-01 po zgłoszeniu użytkownika z 2026-12-13 (§7.2) | POTWIERDZONA 2026-12-14 | — | D-07 zostaje: tylko darmowy plan, bez karty płatniczej. Wybór użytkownika 2026-12-14 (E9-02): ExpressTURN — 1 TB miesięcznie, port 3478, stałe dane logowania jawne w kodzie strony (publiczne repozytorium), bez funkcji serwerowej. Użytkownik przyjmuje ryzyko, że ktoś znajdzie je w repozytorium i zużyje limit: bez karty nie ma kosztu, a po wyczerpaniu zostaje połączenie bezpośrednie; danych nie da się nimi przejąć konta. Odpadły Cloudflare TURN (wymaga karty) i Metered (500 MB miesięcznie). Sieć blokująca port 3478 (firmowa, szkolna) dalej się nie połączy. Przyczynę ustaliła obserwacja użytkownika (E9-01, 2026-12-14): połączenie bezpośrednie blokuje komputer albo sieć hosta, a przekaźnik to omija — okna diagnozy nie ma. |
| D-30 | Testy bez przeglądarki biegną po każdym pushu w GitHub Actions | POTWIERDZONA 2026-12-13 | — | Bezpłatne dla publicznego repozytorium (D-07) i niezależne od asystenta (§3.5, §8.3). Publikacji strony nie wstrzymują — bramka wdrożenia to osobna decyzja. |
| D-31 | W walce bez broni ciosy zadają tylko ręce i nogi; w walce na broń (później, §7.4) rani tylko broń, a ciało nie | POTWIERDZONA 2026-12-14 | — | Głowa i kręgosłup przy zderzeniu tylko odpychają; trafienie w głowę może mnożyć obrażenia (E14-03). Wyjątek: ogon gotowego zawodnika (D-35). Parser zawodnika (E11-02) oznacza ręce i nogi jako części uderzające; walka na broń to osobne ustawienie meczu i nowe zadania po decyzji użytkownika. |
| D-32 | Zabawa dostaje ze wspólnego silnika grawitację i podłoże (widok z boku, jak arena Pojedynku): szturchnięcie podrzuca stworka, a on spada; szturchnięcie od dołu to skok, z limitem energii, żeby stworek nie wisiał w powietrzu; odkrywca chodzi i skacze, a podążanie i impreza działają na podłodze. Stworek ma to samo ciało co zawodnik i może ruszać się inaczej niż dotąd — liczy się spójność obu trybów (zmiana z 2026-12-16: wcześniej poza grawitacją miał ruszać się jak w etapie 6) | POTWIERDZONA 2026-12-16 | — | Więcej realizmu i spójność z Pojedynkiem (D-23). Zmienia działanie z etapu 6: przesuwające szturchnięcie (D-20) staje się rzutem po scenie z podłogą, a tryby E6-02…E6-04 przechodzą na podłogę — realizacja E12-05 i E12-06, po grawitacji i równowadze. Energia skoku to ten sam mechanizm co energia zawodnika (E13-02). Lustro gościa i stery (D-02, D-21) działają jak dotąd. Uwaga użytkownika: głowa i kończyny po szturchnięciu reagują i odkształcają się za mocno — strojenie w E12-03. |
| D-33 | Językiem aplikacji jest angielski: wszystko, co widać na ekranie i co czyta czytnik ekranu. Komentarze, dokumentacja i rozmowy zostają po polsku (D-18) | POTWIERDZONA 2026-12-15 | — | Napisy stoją w jednym słowniku `src/i18n/` (E10-02), więc polski i wybór języka (§7.4) to później drugi słownik i przełącznik, bez zmian w modułach. Dziennik konsoli i opisy błędów dla programisty są jak komentarze — po polsku. Plan zostaje przy polskich nazwach roboczych („Zabawa”, „Pojedynek”, „OŻYW”); angielskie napisy zatwierdza użytkownik w E10-02. Przełącznik Pojedynku w adresie to `?duel`. |
| D-34 | W obu trybach oczy są tylko tam, gdzie gracz je zaznaczył: rysuje własne albo stawia gotowe oczy aplikacji, które mrugają i patrzą. Program nie zgaduje ich miejsca (czułki, środek głowy) | POTWIERDZONA 2026-12-16 | — | Własne oko to kreska z rolą `eye`, gotowe — `eye-spot` (K-1): stuknięcie wskazuje miejsce, a narysowane kółko także wielkość. Po stuknięciu oko ma zawsze tę samą wielkość (`APP_CONFIG.readyEye`), kółko może ją tylko powiększyć, a kartka od razu rysuje to oko, które ożyje. Gotowe oko nie zużywa tuszu, a gumka ściera je w całości. Zasada jest jedna dla obu trybów (`drawing/eye-marks.js`), narzędzia na kartce też („Draw eyes” i „Googly eyes”, E15-06). O brakujących oczach aplikacja tylko przypomina, a OŻYW i „Gotowy” działają: w Pojedynku zdaniem na kartce, gdy zawodnik może już walczyć, w Zabawie zdaniem u gościa po 4 s przerwy w rysowaniu (`eyesReminderMs`) i podpowiedzią pod OŻYW u hosta. Postać bez zaznaczonych oczu ich nie ma. Leżący stworek ma głowę przy oczach, a stojący zawsze u góry, bo taniec i przysiad ruszają głową nad stopami. |
| D-35 | Pojedynek ma gotowych zawodników z obrazków użytkownika — ostateczni trzej (użytkownik 2026-12-23): trójgłowy smok (`hydra`), panda (`panda`) i smok na czterech nogach (`dragon`): walczą nimi boty, a gracz wybiera gotowego albo rysuje własnego. Ogon gotowego zawodnika zadaje ciosy, a skrzydła zmniejszają jego grawitację, więc dłużej zostaje w powietrzu. Każdy zawodnik zwraca się w stronę przeciwnika | POTWIERDZONA 2026-12-16 | E18-02 | Obrazki wolno publikować w repozytorium i na stronie (potwierdzenie użytkownika, dla tych trzech 2026-12-23) i leżą po jednym na zawodnika w `assets/fighters/<nazwa>/<nazwa>.png` — PNG w odcieniach szarości, bo Node odczyta go bez zależności. Obrazek: czarny kontur na białym tle bez cieni, cała postać zwrócona w jedną stronę (ci trzej w lewo — narzędzie ich odbija), stopy na jednej linii, ręce i nogi oddzielone od tułowia, mało kresek w środku (gęsty detal zawyża masę i koszt klatki); postać na dwóch nogach w trzech czwartych, smok i czworonóg z boku. Wystarcza jeden widok na postać — drugi to odbicie. Gotowy zawodnik to dane K-5 w `src/fight/`, zrobione wcześniej narzędziem z obrazka i mapy części; silnik go nie odróżnia od narysowanego. Skrzydła i ogon mają tylko gotowe postacie — paleta gracza (D-24) bez zmian. Przewagę skrzydeł równoważą energia (E13-02) i balans (E18-02). Próba na poprzednim, gęstszym obrazku trójgłowego smoka 2026-12-16: ok. 830 kresek i 6,5 tys. punktów mieści się w K-1, postać stoi, przyjmuje ciosy i wstaje. Zrobione w E16-05 i E16-06: kopię obrazka zamienia na dane `tools/import-fighter.mjs` według mapy części leżącej obok niego, więc nowy zawodnik nie wymaga zmian w kodzie; skrzydlaty ma grawitację 4 zamiast 5 (`motion.wings`). |
| D-36 | Na telefonie walka toczy się zawsze w poziomie | POTWIERDZONA 2026-12-22 | — | Ekran walki (E16-03) ma jeden układ — poziomy — a telefon trzymany pionowo pokazuje zamiast areny prośbę o obrót. Rysowanie zawodnika zostaje bez zmian. Piaskownicę zawodnika na telefonie („Sama arena”, E13-05) też ocenia się w poziomie. |
| D-37 | W Pojedynku gracze nie widzą nawzajem swoich rysunków: host i gość rysują osobno, a zawodnicy pojawiają się razem dopiero na wspólnej arenie | POTWIERDZONA 2026-12-22 | — | Inaczej niż w Zabawie, gdzie host ogląda rysowanie gościa na żywo. Host dostaje kreski gościa, bo to on liczy walkę (E15-05), ale ich nie pokazuje; poczekalnia mówi tylko „rysuje” albo „gotowy”. Gość dostaje zawodnika hosta dopiero ze stanem meczu (E17-01). |
| D-38 | Na telefonie także żywy stworek Zabawy jest pokazywany zawsze w poziomie; rysowanie zostaje w obu orientacjach | POTWIERDZONA 2026-12-22 | — | Jeden układ ekranu stworka na telefonie (scena hosta i lustro gościa), jak w walce (D-36): telefon trzymany pionowo pokazuje prośbę o obrót. Wielkość stworka w poziomej scenie trzeba dobrać na nowo — kartka z pionowego rysunku wpisana w niski ekran daje małą postać. Zadanie: E18-05. |
| D-39 | Na telefonie walką steruje się dwoma kciukami: lewy — drążek, zawodnik idzie w jego stronę, dopóki jest wychylony (wzór użytkownika: Brawl Stars); prawy — przyciski (skok, atak specjalny, obrona). Na komputerze zostaje mysz. W Pojedynku oczy zawodnika śledzą przeciwnika, a w Zabawie — palec (użytkownik, 2026-12-23) | POTWIERDZONA 2026-12-23 | — | Zrobione w E16-08: `ui/fight-pad.js`, marsz to zamiar `walk` w K-6. Skok i szarża idą w stronę drążka (puszczony: skok w górę, szarża na przeciwnika), z siłą z czasu przytrzymania. Marsz nie daje przewagi nad myszą: bot z marszem wygrywał 46–54% rund wobec 47% bez niego (po 210 rund, ±7), a idący nie przepycha stojącego przeciwnika i nie dodaje rozpędu do skoku. Wygodę ocenia użytkownik na telefonie, w „Sama arena” piaskownicy albo w meczu z botem. |
| D-40 | Standardowa postać w walce jest na ekranie ok. 1,5× większa niż postacie w Brawl Stars; niektórzy zawodnicy (smok, część botów) są więksi od standardu | POTWIERDZONA 2026-12-23 | — | Zrobione w E16-08: `arena.fighterSize` 230, czyli 20% wysokości ekranu w poziomie; platforma ma szerokość czterech postaci (920). Pomiar na 300 rundach botów: nokautem kończy się 79% rund (normalny) i 68% (trudny), reszta wypadnięciem, najdłuższa trwała 17,7 s. Kreska zawodnika ma na arenie co najmniej `scene.minLine`, bo pomniejszona razem z postacią byłaby na telefonie cieńsza od piksela. Wielkość jednego zawodnika to pole `size` opisu K-5 — świat przyjmuje różne: przeciw standardowi 230 postać 340 wygrywa 62% rund, a 460 — 72%, więc duży potrzebuje wady (E18-02). |
| D-41 | Napisy w grze mogą być małe, żeby na telefonie zmieściło się więcej informacji (wzór użytkownika: Brawl Stars) | POTWIERDZONA 2026-12-23 | — | Gdy brakuje miejsca, najpierw maleje napis, a dopiero potem coś znika albo się ucina; przyciski zostają wygodne dla palca (co najmniej 40 px). |

## 3. Architektura

### 3.1 Założenia technologiczne

- Aplikacja statyczna: HTML, CSS i czyste ES Modules (`<script type="module">`), bez bundlera i bez kroku budowania.
- Canvas 2D do rysowania i do renderowania stworka (D-12).
- Pointer Events jako jedyna ścieżka wejścia dla myszy, dotyku i pióra.
- PeerJS/WebRTC do połączenia P2P host–gość (D-11), sygnalizacja przez darmowy publiczny serwer PeerJS (`0.peerjs.com:443`). Biblioteka: PeerJS 1.5.5 (MIT) — `vendor/peerjs/peerjs.min.js`, kopia bez zmian z paczki npm (suma SHA-512 zgodna z rejestrem). Plik nie jest modułem ES: `import()` przy tworzeniu pokoju lub dołączaniu wykonuje go i zostawia `window.peerjs`. Połączenie danych: `serialization: 'raw'` (napisy K-2) i `reliable: true` — bez tego PeerJS tworzy kanał nieuporządkowany. ICE: STUN `stun.l.google.com:19302` i od E9-03 przekaźnik TURN (D-29, punkt niżej) — droga bezpośrednia ma pierwszeństwo, przekaźnik dostaje tylko połączenie, którego inaczej nie da się zestawić; szyfrowane od końca do końca także przez przekaźnik. Do etapu 9 przekaźnika nie było (decyzje użytkownika z E3-08 i E7-01): darmowy TURN projektu PeerJS wybrany w E3-03 przestał istnieć (`eu-0`/`us-0.turn.peerjs.com` bez rekordów DNS), publiczny Open Relay (Metered) jest wyłączony (nazwa wskazuje adres 192.0.2.1 przeznaczony tylko do dokumentacji), a darmowe plany innych dostawców wymagają konta (rozpoznanie E7-01). Identyfikator hosta: `live-creature-KOD`. Wszystko w `APP_CONFIG.network`; kod PeerJS zna tylko `network/peer-manager.js`.
- HTTPS nie gwarantuje połączenia P2P przez każdy NAT lub firewall. Przekaźnik (od E9-03, D-29) omija większość takich przeszkód, ale sieć blokująca też jego port 3478 nie połączy się — aplikacja mówi to wprost (§1.2).
- Przekaźnik (D-29, E9-02): ExpressTURN, darmowy plan na koncie użytkownika (bez karty) — `free.expressturn.com:3478`, użytkownik `000000002112652159`, hasło z panelu ExpressTURN użytkownika; dane jawne z wyboru użytkownika (D-29), w aplikacji od E9-03 (`APP_CONFIG.network.iceServers`). Nazwa użytkownika to według wszelkiego prawdopodobieństwa czas wygaśnięcia danych (2036-12-11) w formacie TURN REST; limit — 1 TB miesięcznie według strony dostawcy.
- Biblioteki zewnętrzne (PeerJS, generator QR) w przypiętych wersjach; źródło — CDN albo kopia w repozytorium — jest uzgadniane z użytkownikiem w chwili dodawania (D-09).
- Generator QR (wybór użytkownika z E3-05): qrcode-generator 2.0.4 (MIT, Kazuhiko Arase) — `vendor/qrcode-generator/qrcode.mjs`, moduł ES bez importów, kopia bez zmian z paczki npm (sumy SHA-1 i SHA-512 paczki zgodne z rejestrem; SHA-256 pliku `ea91d711…11b7c0`); paczka nie ma pliku licencji, więc `LICENSE` obok to tekst MIT z nagłówka pliku. Wczytywany przez `import()` dopiero przy pierwszym pokoju hosta — gość go nie pobiera. Znaki koduje jako pojedyncze bajty, więc przyjmuje tylko ASCII (link z `guestUrl` zawsze nim jest). Korekcja błędów M, margines 4 pola (`APP_CONFIG.room`); obraz to SVG budowane w `ui/qr-code.js`.
- Hosting: GitHub Pages (D-15) — https://live-creature.github.io/, strona organizacji z gałęzi `main` repozytorium `live-creature/live-creature.github.io` (katalog główny; `.nojekyll`, więc pliki idą bez przetwarzania). Poprzedni adres z nazwą konta nie działa od przeniesienia repozytorium (GitHub nie przekierowuje stron). Wdrożenie to push na `main`; GitHub przebudowuje stronę w ok. 30 s. Commity mają adres noreply z GitHuba (prywatny e-mail użytkownika nie trafia do historii).
- Polityka cache (E7-02): Pages podaje każdy plik z `Cache-Control: max-age=600`, nie pozwala tego zmienić i pomija zapytanie w adresie (pod każdym `?v=` oddaje bieżącą treść), więc wszystkie moduły i style mają w adresie jedną wersję wdrożenia — `?v=` i 8 znaków skrótu SHA-256 z treści wszystkich plików strony. Moduły dostają ją przez mapę importów w `index.html` (przekierowuje każdy import, także `import()` bibliotek z `vendor/`), style wprost w `<link>`. Każda zmiana daje nowe adresy wszystkim plikom, więc moduły jednej wizyty pobierają się i wygasają razem; osobne wersje plików mieszały stare moduły z nowymi przy dwóch wdrożeniach w ciągu 10 min (audyt E7). Ryzyko zostaje dla bibliotek z `vendor/` wczytywanych dopiero przy pokoju i plików usuniętych z pamięci przeglądarki — naprawia je odświeżenie strony; sam `index.html` może być stary do 10 min (cała aplikacja w starej wersji). Worklety, workery i `fetch()` omijają mapę importów — wersję dopisują z `new URL(import.meta.url).search`. Wersję wpisuje `node tools/stamp-assets.mjs` (§3.5); przeglądarka bez map importów (Safari przed 16.4) wczyta te same pliki bez wersji.
- Logika (model rysunku, protokół, parser, fizyka) nie dotyka DOM i nie ma efektów ubocznych przy imporcie — dzięki temu testuje się ją w Node, bez przeglądarki (D-16).

### 3.2 Struktura katalogów

Struktura docelowa. Pliki powstają dopiero wtedy, gdy pojawia się realna odpowiedzialność do wydzielenia — nie twórz pustych modułów na zapas. Co istnieje naprawdę, pokazuje repozytorium (`git ls-files`), a nie ten plik; jeśli realna struktura zaczyna odbiegać od poniższej, popraw ją tutaj.

```text
live_creature/
├── plan_pracy_live_creature.md   # jedyne źródło prawdy (ten plik)
├── CLAUDE.md                     # awaryjny wskaźnik do planu dla asystenta
├── .claude/                      # mechanizm sesji: hook, skrypt briefingu, agent audytu, ustawienia, odciski (§8)
├── .github/
│   └── workflows/
│       └── tests.yml             # testy bez przeglądarki po każdym pushu (§3.5)
├── index.html
├── README.md                     # instrukcja dla hosta i gościa (E19-05)
├── assets/
│   ├── fighters/                 # gotowi zawodnicy, folder na każdego: obrazek i mapa części — źródło dla tools/import-fighter.mjs (D-35)
│   ├── images/
│   └── audio/
├── styles/
│   ├── base.css
│   ├── layout.css
│   ├── guest.css
│   ├── sheet.css                 # wygląd kartki z narzędziami i palety: gość w Zabawie i obaj gracze w Pojedynku (E15-01)
│   ├── host.css
│   ├── fight.css                 # poczekalnia Pojedynku: miernik tuszu, układ palety, kartka hosta obok panelu pokoju (E15) i okno meczu z botem (E16)
│   └── arena.css                 # ekran walki i pad na telefonie, także w piaskownicy (E16)
├── src/
│   ├── app.js                    # inicjalizacja i łączenie modułów
│   ├── modes/                    # złożenie trybu z widoków, sesji i silnika (D-22)
│   │   ├── page-clock.js         # klatki i takty, które nie stają w zasłoniętym oknie hosta (E12-06)
│   │   ├── tab-drawing.js        # zapis rysunku przy ukryciu i odświeżeniu strony, wspólny dla trybów (E15-04)
│   │   ├── play-mode.js          # Zabawa: dotychczasowy przepływ, wydzielony z app.js (E10-01)
│   │   ├── fight-mode.js         # Pojedynek: kartka zawodnika, mecz, sieć; wczytywany przez import() (od E10-05 — poczekalnia)
│   │   ├── bot-fight.js          # mecz z botem z poczekalni hosta: wybór zawodników, potem arena; wczytywany przez import() (E16-07)
│   │   ├── fighter-pick.js       # okno „kim gram” po „Ready”: rysunek albo gotowy; wczytywane przez import() (E17-05)
│   │   ├── fighter-cards.js      # zawodnicy na kartach obu okien wyboru: rysunek z kartki i gotowi (E17-05)
│   │   ├── local-match.js        # mecz z botem na jednym urządzeniu: świat, bot i wspólny ekran meczu (E16-07)
│   │   ├── host-match.js         # mecz hosta z gościem: świat, ekran meczu i dane dla gościa; wczytywany przez import() (E17-02)
│   │   ├── guest-match.js        # mecz u gościa: lustro walki na wspólnym ekranie meczu; wczytywany przez import() (E17-03)
│   │   └── match-screen.js       # ekran meczu jednego gracza, wspólny dla bota i gościa: scena, widok walki, sterowanie i dźwięk (E17-02)
│   ├── config/
│   │   └── app-config.js         # ustawienia aplikacji, limity, flagi
│   ├── i18n/                     # napisy aplikacji (D-33, E10-02)
│   │   ├── i18n.js               # t(klucz, wartości): napis w bieżącym języku
│   │   └── en.js                 # słownik angielski — jedyne miejsce tekstów z ekranu
│   ├── ui/
│   │   ├── start-ui.js           # ekran startowy: utwórz pokój albo wpisz kod
│   │   ├── host-ui.js            # panel hosta i jego kontrolki
│   │   ├── guest-ui.js           # interfejs gościa
│   │   ├── join-ui.js            # gość przed powitaniem: kod i stan, zanim pozna tryb pokoju (E10-03)
│   │   ├── loading-ui.js         # wczytywanie modułu trybu i jego błąd (E10-05)
│   │   ├── fight-lobby-ui.js     # poczekalnia Pojedynku: pokój, stan i kartka własnego zawodnika i stan przeciwnika u hosta i gościa (E10-05, E15-05)
│   │   ├── mode-buttons.js       # przyciski trybów stworka: panel hosta i stery gościa
│   │   ├── mute-button.js        # przycisk wyciszenia: nagłówek panelu hosta i pasek gościa (E8-03)
│   │   ├── drawer.js             # panel wysuwany z lewej na telefonie: tryby hosta i stery gościa (E8-03)
│   │   ├── room-ui.js            # kod, link, QR
│   │   ├── qr-code.js            # kod QR z linku: biblioteka z vendor/ i obraz SVG
│   │   ├── status-ui.js          # komunikaty i stan połączenia
│   │   ├── sheet-ui.js           # kartka z narzędziami: gość w Zabawie i obaj gracze w Pojedynku (E15-01)
│   │   ├── fighter-sheet-ui.js   # kartka zawodnika: paleta, tusz, manekin, podgląd szkieletu, wskazówka i „Gotowy” (E15-02, E15-05)
│   │   ├── part-palette.js       # paleta: części zawodnika (E15-02), ciało i oczy stworka (E15-06)
│   │   ├── ink-meter.js          # miernik tuszu na kartce zawodnika (E15-03)
│   │   ├── fighter-guide.js      # manekin na pustej kartce: gdzie co narysować (E15-02)
│   │   ├── fight-input.js        # mysz → zamiary gracza: piaskownica, host i gość (E13-05)
│   │   ├── fight-pad.js          # dwa kciuki na telefonie → te same zamiary: drążek, skok, szarża, obrona (E16-08)
│   │   ├── hold-button.js        # przycisk trzymany, a nie klikany: obrona, skok i szarża (E16-08)
│   │   ├── fight-ui.js           # ekran walki: paski, wynik, przyciski szarży i obrony (E16-03)
│   │   ├── choice-cards.js       # karty „wybierz jedno”: zawodnik z obrazkiem albo sam napis (E16-06)
│   │   ├── choice-dialog.js      # okno z kartami wyboru: tytuł, grupy kart, „Back” i potwierdzenie (E17-05)
│   │   ├── fighter-pick-ui.js    # wybór „kim gram”: okno poczekalni i pierwsza grupa okna przed botem (E17-05)
│   │   ├── bot-setup-ui.js       # okno przed meczem z botem: kim gram, z kim i na jakim poziomie (E16-06)
│   │   └── confirm-dialog.js     # okno potwierdzenia nieodwracalnej akcji
│   ├── drawing/
│   │   ├── canvas.js             # płótno: rozdzielczość, skalowanie, rysowanie kresek i gotowych oczu
│   │   ├── input.js              # Pointer Events
│   │   ├── strokes.js            # model rysunku (kontrakt K-1)
│   │   ├── smoothing.js          # wygładzanie i próbkowanie punktów
│   │   ├── eraser.js             # gumka: cięcie kresek na kawałki, gotowe oko znika całe
│   │   ├── history.js            # historia czynności dla „Cofnij” (kreski i starcia)
│   │   ├── ink.js                # tusz: co nim jest, miara kreski i pióro z limitem (D-27, E15-03)
│   │   ├── eye-marks.js          # oczy ze znaków gracza: własne ze źrenicami i gotowe, wspólne dla obu trybów (D-34)
│   │   └── drawing-storage.js    # rysunek w pamięci karty: powrót po odświeżeniu (D-05)
│   ├── network/
│   │   ├── network.js            # publiczne API komunikacji
│   │   ├── peer-manager.js       # PeerJS: zestawianie i zamykanie połączeń
│   │   ├── room-code.js          # generowanie i walidacja kodu pokoju
│   │   ├── protocol.js           # format i wersja wiadomości (kontrakt K-2)
│   │   ├── drawing-receiver.js   # u hosta: zmiany rysunku gościa do modelu, mapa kresek, prośba o migawkę
│   │   ├── attachment.js         # podpięcie sesji trybu do sieci i wysyłka, która nie rzuca (creature-session, fight-session)
│   │   ├── creature-session.js   # stworek hosta i lustro gościa: OŻYW, tryby, pozy, stery, palec (bez DOM, zegar z play-mode.js)
│   │   ├── fight-session.js      # pojedynek host–gość: gotowość, zamiary gościa, pozy, zdarzenia, wstrzymanie (bez DOM, od E15-05)
│   │   ├── lag-meter.js          # jak długo gość nie potwierdza doręczenia i jak stare jest to, co już dostał, z par ping → pong (E17-04)
│   │   ├── seen-limit.js         # najdawniejsza chwila, na którą gość może się powołać przy obronie (E17-04)
│   │   ├── match-link.js         # jeden mecz host–gość: co dostaje gość i co z jego wiadomości trafia do walki (bez DOM, E17-02)
│   │   ├── intent-gate.js        # ile działań gościa naraz przechodzi do walki u hosta (E17-01)
│   │   └── transport-queue.js    # kolejka, grupowanie, kontrola przepływu
│   ├── creature/                 # wspólny silnik ciała Zabawy i Pojedynku (§3.6, D-23)
│   │   ├── creature.js           # publiczne API silnika (kontrakt K-3)
│   │   ├── creature-config.js    # wszystkie parametry fizyki i animacji
│   │   ├── creature-parser.js    # analiza wielokreskowego rysunku
│   │   ├── rig.js                # szkielet i przypięcie punktów rysunku
│   │   ├── body.js               # wspólne ciało z wielu łańcuchów: grawitacja, podłoże, pamięć kształtu (E12-01)
│   │   ├── skin.js               # skóra: rysunek przypięty do kręgosłupa i jego deformacja
│   │   ├── pose.js               # poza dla lustra gościa: zapis i sprawdzenie (K-3)
│   │   ├── mirror.js             # lustro stworka hosta u gościa (D-02) i przeliczenie jego kadru
│   │   ├── camera.js             # kamera sceny: wielkość stworka (E8-05) — prostokąt rysunku w scenie i granica powiększenia
│   │   ├── body-trail.js         # ślad ciała: stuknięcie z opóźnionego lustra trafia w stworka
│   │   ├── physics/
│   │   │   ├── stride.js         # miejsce stworka na podłodze: marsz, przechył, rzut, trzymanie miejsca (K-4)
│   │   │   ├── poke.js           # szturchnięcie: trafienie w sylwetkę i impuls
│   │   │   ├── aim.js            # kierunek szturchnięcia stworka Zabawy: od palca przez środek postaci (E12-05)
│   │   │   ├── body-poke.js      # szturchnięcie ciała z wielu części: wybór części, jej reakcja i ruch całości
│   │   │   ├── rocking.js        # kołysanie nad stopami po stuknięciu sprężystym (E12-05)
│   │   │   ├── balance.js        # równowaga na podłożu i wstawanie (E12-03)
│   │   │   ├── energy.js         # energia pchnięć: koszt, powrót na podłożu i w powietrzu (E12-05, D-32)
│   │   │   ├── rigid-motion.js   # ruch ciała jako całości: środek masy, prędkość, obrót
│   │   │   ├── pose-match.js     # powrót do pozy z rysunku, która lata i obraca się z ciałem
│   │   │   ├── links.js          # długości odcinków i stawy części
│   │   │   ├── ground.js         # podłoże: niesienie ciężaru, odbicie, tarcie, brak przenikania
│   │   │   ├── platform.js       # geometria platformy: góra, ściany, narożniki (E12-02)
│   │   │   └── supports.js       # punkty podparcia z obrysu tuszu (stworek z samym kręgosłupem)
│   │   ├── animation/
│   │   │   ├── sway.js               # falowanie spoczynkowe w poprzek bieżącego kierunku ciała
│   │   │   ├── breathing.js
│   │   │   ├── blinking.js           # oczy: układ, mruganie, powieki
│   │   │   ├── gaze.js               # wzrok: dokąd patrzą oczy
│   │   │   ├── squash-stretch.js
│   │   │   ├── tempo.js              # tempo życia z wielkości stworka (rig, chód)
│   │   │   ├── walk.js               # chód po scenie: marsz do celu (odkrywca, podążanie)
│   │   │   ├── hop.js                # skok: przysiad, wybicie, lot, lądowanie (odkrywca, E12-06)
│   │   │   ├── squeeze.js            # ciało po zadanym torze: przysiad (skok, impreza) i wychylenie tułowia
│   │   │   ├── behavior-manager.js   # menedżer zachowań (kontrakt K-4)
│   │   │   └── behaviors/
│   │   │       ├── registry.js       # rejestr trybów
│   │   │       ├── idle.js           # spoczynek
│   │   │       ├── explorer.js       # odkrywca: zwiedzanie sceny
│   │   │       ├── follower.js       # podążanie za punktem (kursor, palec)
│   │   │       └── party.js          # impreza: taniec w miejscu w stałym takcie
│   │   └── render/
│   │       ├── creature-renderer.js
│   │       ├── scene-ground.js   # podłoże pod stworkiem: wysokość pasa dla stylu strony (E12-05)
│   │       └── pose-buffer.js    # bufor póz lustra: opóźnienie i interpolacja; odtwarzanie wspólne z walką
│   ├── fight/                    # Pojedynek (§3.6): warstwa gry na wspólnym silniku creature/
│   │   ├── fight-config.js       # wszystkie parametry pojedynku
│   │   ├── fighter-parts.js      # kreski z rolami → części ciała: które kreski tworzą jedną głowę, rękę, nogę, oko (E11-02)
│   │   ├── ink-axis.js           # oś tuszu jednej części: łamana od zaczepienia do końca, także z obrysu i zamazania (E11-02)
│   │   ├── ink-pins.js           # przypięcie tuszu do łańcucha: odwrotność skóry (E11-02)
│   │   ├── ink-profile.js        # profil tuszu wzdłuż osi części: jakie koło mieści się w narysowanym kształcie (E14-02)
│   │   ├── fighter-parser.js     # części ciała → opis zawodnika: łańcuchy, oczy, cechy
│   │   ├── fighter-skin.js       # skóra zawodnika: wiele łańcuchów jako jeden rysunek z oczami (E11-03)
│   │   ├── fighter-xray.js       # rentgen: kości, stawy i promienie w kolorach części (E11-04), także podgląd na kartce (E15-02)
│   │   ├── fighter-preview.js    # podgląd na kartce: szkielet z niedokończonego rysunku i jedna wskazówka naraz (E15-02)
│   │   ├── fighter-entry.js      # wejście do walki: kompletny zawodnik w limicie tuszu albo znana nazwa gotowego (E15-05, E17-05)
│   │   ├── fighter-drawings.js   # rysunki zawodników: przeciwnicy-boty, piaskownica i testy (E11-02, E16-07)
│   │   ├── fighter-wire.js       # zawodnik przez sieć: opis K-5 bez punktów kresek albo nazwa gotowego (E17-01)
│   │   ├── intent-delay.js       # zamiary hosta czekają tyle, ile trwa droga do gościa: równe szanse (E17-04)
│   │   ├── pose-trail.js         # ciało zawodnika z minionej chwili: spóźnione stuknięcia i szarże gościa (E17-04)
│   │   ├── fight-pose.js         # poza obu zawodników dla lustra gościa: węzły, strona, paski, stany i dwa czasy (E17-01)
│   │   ├── fight-pose-buffer.js  # bufor póz walki u gościa: czego nie wygładzać między pozami (E17-03)
│   │   ├── roster-names.js       # nazwy gotowych zawodników, bez ich danych: dla poczekalni (E17-05)
│   │   ├── roster.js             # gotowi zawodnicy: zapisane dane → opis K-5 (E16-05)
│   │   ├── roster-data.js        # dane gotowych zawodników, plik robi tools/import-fighter.mjs (E16-05)
│   │   ├── fighter-portrait.js   # nieruchomy obrazek zawodnika do kart wyboru (E16-06)
│   │   ├── fighter-body.js       # zawodnik na wspólnym silniku: łańcuchy z opisu, wstawanie po ogłuszeniu
│   │   ├── arena.js              # platforma i granice wypadnięcia (geometria; kontakt z podłożem liczy silnik)
│   │   ├── controls.js           # zamiary gracza: stuknięcie z ładowaniem, szarża, obrona, energia
│   │   ├── contacts.js           # zderzenia zawodników: poprawki położeń, które nie pozwalają częściom w siebie wchodzić (E14-02)
│   │   ├── crossing.js           # geometria zderzeń: czy punkt w ruchu przeszedł przez odcinek (E14-02)
│   │   ├── hits.js               # ciosy i życie
│   │   ├── facing.js             # zwrot zawodnika do przeciwnika: kiedy się odwraca (E16-06)
│   │   ├── fight-world.js        # symulacja walki stałym krokiem: arena i zawodnicy (E12-02, drugi zawodnik E14-01)
│   │   ├── match.js              # stan meczu: odliczanie, rundy, wynik
│   │   ├── bot.js                # przeciwnik sterowany przez program (D-28)
│   │   ├── fight-scene.js        # scena walki u hosta: płótno i pętla (od E11-04)
│   │   └── fight-mirror.js       # lustro walki u gościa: mecz z wiadomości hosta, z odczytami jak w match.js (E17-03)
│   ├── audio/
│   │   ├── audio-manager.js      # Web Audio API
│   │   └── sounds.js             # dźwięki syntezowane, bez plików (E8-02)
│   └── utils/
│       ├── random.js             # losowanie kodu pokoju i identyfikatora gościa
│       ├── logger.js
│       └── performance.js
├── vendor/                       # biblioteki zewnętrzne w przypiętych wersjach, bez zmian, z licencjami
│   ├── peerjs/
│   └── qrcode-generator/
├── dev/
│   ├── sandbox.html              # próby silnika stworka bez sieci (E4-01)
│   └── fight-sandbox.html        # próby zawodnika i walki bez sieci (E11-04)
├── tools/
│   ├── dev-server.mjs            # lokalny serwer statyczny, dostępny z telefonu (§3.5)
│   ├── browser-check.mjs         # test stron w Edge bez okna: konsola, przepełnienia, zrzuty (§3.5)
│   ├── stamp-assets.mjs          # wersje modułów i stylów w adresach w index.html (§3.1, §3.5)
│   ├── check-all.mjs             # wszystkie sprawdzenia jednym poleceniem, z tabelą wyników (§3.5)
│   ├── system-lock.mjs           # odciski systemu pracy: co zmieniło się bez zatwierdzenia (§8.3)
│   ├── creature-stage-tests.mjs  # ruch i oczy stworka na realistycznych rysunkach, bez przeglądarki (§3.5)
│   ├── fight-stage-tests.mjs     # fizyka, sterowanie, starcie i balans pojedynku bez przeglądarki (§3.6)
│   ├── bot-matches.mjs           # mecze bot kontra bot w wątkach, dla testów etapu i turniejów balansu (E16-02)
│   └── import-fighter.mjs        # obrazek i mapa części → dane gotowego zawodnika w roster-data.js (E16-05)
└── tests/
    ├── unit/                     # testy `node --test`, plik `nazwa.test.js` na moduł; `fake-*.js` to wspólne atrapy (np. Web Audio); `structure`, `plan`, `session-briefing` i `system-lock` pilnują struktury i systemu pracy
    └── browser/                  # scenariusze `browser-check` (np. rysowanie prawdziwym wejściem)
```

### 3.3 Granice modułów

| Moduł | Odpowiada za | Czego nie robi |
|---|---|---|
| `app.js` | inicjalizację, łączenie modułów, cykl życia aplikacji | nie zawiera fizyki ani szczegółów protokołu |
| `network/` | pokoje, połączenia, protokół, kolejki, sesję stworka przy gościu (co i kiedy wysłać) | nie rysuje na płótnie |
| `drawing/` | pobieranie kresek, model rysunku, rysowanie kartki | nie zna PeerJS |
| `creature/` | analizę rysunku, szkielet, fizykę, animację, renderowanie stworka | nie zarządza pokojami ani interfejsem |
| `ui/` | wyświetlanie stanu i obsługę kontrolek | nie zawiera algorytmów fizyki |
| `audio/` | dźwięki i `AudioContext` | nie steruje siecią |
| `utils/` | małe wspólne narzędzia | nie jest schowkiem na dowolny kod |
| `i18n/` | napisy widoczne dla użytkownika i wybór języka (D-33) | nie dotyka DOM i nie składa widoków |
| `modes/` | złożenie jednego trybu: jego widoki, sesja i silnik (D-22) | nie zawiera fizyki, protokołu ani tras aplikacji |
| `fight/` | Pojedynek — warstwę gry na wspólnym silniku: zawodnika z ról, arenę, sterowanie, ciosy, mecz, bota, scenę i lustro walki (§3.6) | nie liczy ciała obok `creature/` i nie zna PeerJS |

### 3.4 Kontrakty danych

Kontrakt to ustalony kształt danych lub API na styku modułów. Zadanie, które go ustala, wpisuje tutaj obowiązującą wersję: pola, typy, krótki przykład. Późniejsza zmiana kontraktu jest osobnym zadaniem (zasada 7).

| ID | Kontrakt | Ustala | Stan |
|---|---|---|---|
| K-1 | Format rysunku | E2-01 | obowiązuje (wersja 1) |
| K-2 | Protokół wiadomości | E3-02, E6-06, E6-07, E10-03, E11-01, E15-05, E17-01, E17-02 | obowiązuje (wersja 1) |
| K-3 | API silnika stworka | E4-01, E6-00, E6-03, E6-05, E6-06, E6-07, E8-05, E12-01, E12-05, E14-02, E15-06, E16-06, E17-04 | obowiązuje (wersja 13) |
| K-4 | Interfejs zachowania | E6-01, E6-03, E12-05, E12-06 | obowiązuje (wersja 4) |
| K-5 | Opis zawodnika (Pojedynek) | E11-02, E14-02, E15-07, E16-05, E16-06, E17-01 | obowiązuje (wersja 3) |
| K-6 | API walki: świat, zamiary gracza, zdarzenia, mecz | E12-02, E13-01, E14-03, E16-01, E16-06, E16-08, E17-02, E17-03, E17-04 | świat, zamiary gracza (stuknięcie, szarża, obrona, marsz), życie, zdarzenia (`hit`, `parry`, `ko`, `ringout`), mecz z przerwą i ruchami oraz zwrot do przeciwnika obowiązują (wersja 9) |

Wymagania znane już teraz:

- **K-1 Format rysunku — wersja 1, `src/drawing/strokes.js`.** Migawka: `{ version: 1, width, height, strokes: [{ id, points, lineWidth?, role? }] }`. `width`, `height` — kartka w jednostkach logicznych: krótszy bok zawsze 1000, proporcje 1:2–2:1 (D-14). `strokes` w kolejności rysowania (kawałki po gumce trafiają na koniec); `id` — liczba całkowita od 1 do 1 000 000 000 (`maxStrokeId`), unikalna i niepowtarzana po wyczyszczeniu; `points` — płaska lista `[x0, y0, x1, y1, …]`, co najmniej jeden punkt (kropka to poprawna kreska), 0 ≤ x ≤ `width`, 0 ≤ y ≤ `height`, oś y w dół, zaokrąglenie do 0,1 (zapewnia piszący; czytelnik go nie sprawdza); punkty są punktami kontrolnymi gładkiej krzywej, a nie łamanej — host i stworek rysują je tą samą funkcją `traceSmoothPath` (`smoothing.js`); `lineWidth` — grubość kreski w jednostkach rysunku, 3–40 (`minLineWidth`, `maxLineWidth`), zaokrąglona do 0,1; model zapisuje ją zawsze, a brak (rysunek sprzed E3-09) znaczy 12 (`defaultLineWidth`); host i stworek rysują każdą kreskę jej grubością, więc rysunek wygląda jak u gościa, a gość wybiera ją piórem: 7, 9,5 albo 12 (`penLineWidths`, E3-09); `role` — opcjonalny identyfikator `[a-z][a-z0-9-]*` (D-03), nieznaną rolę czytelnik pomija; części ciała zawodnika (D-24) to `head`, `spine`, `body` (tułów, E15-07), `arm`, `leg` i `eye` (`APP_CONFIG.fighterPartColors`, E11-01), a `eye-spot` to miejsce gotowego oka (`APP_CONFIG.eyeSpotRole`, D-34); w Zabawie rolę mają tylko znaki oczu, a znak `eye-spot` nie jest tuszem (`isInk` w `ink.js`) i każde płótno pokazuje go jako oko (`drawReadyEye` w `canvas.js`). Limity w `APP_CONFIG.drawing`: 1000 kresek, 20 000 punktów. Przykład: `{"version":1,"width":1000,"height":1833.3,"strokes":[{"id":1,"points":[120,300,135.5,310],"lineWidth":6.5},{"id":2,"points":[400,200],"lineWidth":12,"role":"eye"}]}`. Model `createDrawing()`: `beginStroke(x, y, { lineWidth, role })`, `addPoint`, `endStroke`, `removeStroke` (cofnięcie), `replaceStrokes(removeIds, additions)` (gumka i cofnięcie starcia, E3-10: w całości albo wcale, z limitami; zwykłe zdarzenia usunięcia i rysowania, nowe identyfikatory), `clear`, `setSheet` (tylko pusta kartka), `snapshot()`, `load()` z walidacją (dane z sieci) i `subscribe()` ze zdarzeniami `stroke-start`, `stroke-points` (`from` — numer pierwszego nowego punktu), `stroke-end`, `stroke-remove`, `clear`, `sheet`, `load`, doręczanymi w kolejności zmian. Format nie zakłada jednej kreski i wystarcza do przypięcia całego rysunku do wspólnego szkieletu (D-13).
- **K-2 Protokół wiadomości — wersja 1, `src/network/protocol.js`.** Ramka kanału danych to tekst JSON w ASCII, najwyżej `APP_CONFIG.network.maxFrameBytes` (16 KiB); transport przenosi tylko napisy, więc format nie zależy od PeerJS (D-11). Wiadomość: `{ protocol: 1, type, guestId, …pola }`. Koperta (`protocol`, `type`, `guestId`) nie zmienia znaczenia między wersjami: inną wersję każda strona rozpoznaje sama (błąd `protocol-version` z wersją nadawcy). `guestId` — `[a-z0-9]{8,32}`; gość losuje 12 znaków (`createGuestId`) i trzyma je przez sesję karty, żeby host rozpoznał go po ponownym połączeniu; w wiadomości hosta wskazuje adresata (D-01). Typy (G — wysyła gość, H — host):
  - inicjujące: `hello` (G), `welcome` (H; opcjonalnie `mode` — tryb pokoju `[a-z][a-z0-9-]*`, D-22, E10-03: `play` albo `duel`; brak to host sprzed E10, czyli Zabawa; sito nie zamyka listy trybów — tryb, którego gość nie zna, rozpoznaje jego aplikacja; sesja gościa ogłasza go zdarzeniem `welcome` przy każdym powitaniu, tuż przed stanem `connected`, a ekran trybu, który powstaje dopiero wtedy, podaje swój rysunek przez `useDrawing`), `reject` (H; `reason`: `room-busy` | `protocol`), `bye` (G i H — świadome wyjście lub zamknięcie pokoju);
  - dane rysowania (G): `snapshot` (`drawing` — migawka K-1), `stroke-start` (`strokeId`, `x`, `y`, opcjonalnie `lineWidth` — brak znaczy grubość domyślną — i `role` (K-1, E11-01) — brak znaczy kreskę bez roli; strona, która pola nie zna, pomija je, więc wersja się nie zmienia), `stroke-points` (`strokeId`, `from` — numer pierwszego nowego punktu, `points` — płaska lista), `stroke-end` i `stroke-remove` (`strokeId`);
  - polecenia hosta (H): `snapshot-request`;
  - statusy: `ping` i `pong` (G i H; `seq`) — puls przyjętego połączenia: każda strona co `heartbeatIntervalMs` (2 s) wysyła `ping`, druga od razu odpowiada `pong` z tym samym `seq`, a cisza (żadnej ramki) przez `heartbeatTimeoutMs` (10 s) znaczy zerwanie;
  - statusy stworka hosta (E6-06, D-02; pola dodane w E6-06 są opcjonalne, wersja zostaje 1): `creature` (H) — `alive` (`false`: host nie ma stworka), przy żywym stworku `number` (rośnie z każdym OŻYW strony hosta: nowy numer gość pokazuje zamiast kartki, ten sam po powitaniu tylko odbudowuje lustro, a pozy innego numeru odrzuca) i `behavior` (tryb z silnika, K-3); pełny stan — po OŻYW i po każdym przyjęciu gościa, które sesja hosta zgłasza zdarzeniem `{ type: 'welcome', guestId }` (także ponowne przyjęcie tego samego gościa, choć stan zostaje `connected`) — dokłada razem `drawing` (migawka K-1, z której host zrobił stworka, co najmniej jedna kreska tuszu) i `skeleton` (K-3 wersja 11; oczy wskazują kreski tuszu tej migawki, a gotowe mają −1), a zmiana trybu idzie bez nich; `pose` (H; `number`, `time`, `spine`, `girth`, `open`, `look`, `frame` — poza K-3 wersja 5) kilkanaście razy na sekundę (`poseIntervalMs`) przez `sendLatest` sesji hosta: przy zatkanym łączu (w buforze ponad `sendHighWaterBytes`) poza przepada, zamiast czekać w kolejce;
  - stery gościa (E6-07, D-21; nowe typy, wersja zostaje 1): `control` (H; `granted` — `true`: host oddał gościowi stery, `false`: odebrał je); gość ze sterami wysyła polecenia dla stworka hosta w jednostkach rysunku (K-3): `behavior-request` (G; `name` — tryb K-4), `poke` (G; `x`, `y`, `mode` — `spring` | `push`, `reach` — zasięg trafienia: zapas `poke.hitSlopPx` przeliczony przez gościa w skali jego lustra, bo te same piksele to na małym ekranie więcej jednostek rysunku, `seenAt` — czas hosta pozy, którą gość widział przy stuknięciu; pola z `pokeTarget` lustra, K-3 wersja 6) i `point` (G; `x` i `y` razem albo bez nich — palec zszedł z lustra). Punkt idzie przez `sendLatest` najwyżej raz na `network.poseIntervalMs`, jak pozy w drugą stronę (sesja i połączenie gościa mają je jak sesja hosta), a zniknięcie palca i reszta poleceń — zwykłym `send`, bo nie mogą przepaść; w przerwie połączenia polecenie przepada. Stery żyją tyle, co połączenie: po każdym powitaniu gość zaczyna bez nich, a host wykonuje tylko polecenia gościa ze sterami.
  - poczekalnia Pojedynku (E15-05; nowe typy, wersja zostaje 1): `ready` (G i H; `ready` — `true`: nadawca jest gotowy, `false`: rysuje; `fighter` — tylko od gotowego gościa, nazwa gotowego zawodnika: wtedy rysunek się nie liczy, a bez niej gość gra rysunkiem; wyboru hosta wiadomość nie zdradza, E17-05) — każda strona wysyła swoją gotowość po zmianie, gość także po każdym połączeniu, po podpięciu ekranu i na wieść, że meczu nie ma, a host na każde `ready` gościa odpowiada swoim; sam przy powitaniu niczego nie wysyła, bo gość wchodzący kodem nie ma jeszcze ekranu. Każde powitanie kasuje u hosta gotowość gościa; `ready-refused` (H) — zawodnikiem gościa nie da się walczyć (`canEnter` z `fight/fighter-entry.js`: z rysunku nie powstaje zawodnik, przekracza on limit tuszu albo host nie zna nazwy): gość wraca do rysowania i odpowiada `ready: false`.
  - walka (E17-01; nowe typy, wersja zostaje 1; zawodnik 0 to host, 1 — gość; `number` to numer meczu, od 1, i rośnie z każdym otwarciem areny: wiadomości innego meczu się nie liczą, a „Jeszcze raz” zostaje pod tym samym numerem, bo zawodnicy są ci sami): `fight` (H; `active` — `false`: meczu nie ma i idzie bez reszty; `true`: razem `number`, `state` — cały `state()` z K-6 — i `paused`), `fighter` (H; `number`, `index`, `fighter` — zapis z K-5; każdy osobno, bo dwa najgęstsze rysunki razem przekroczyłyby limit wiadomości), `fight-pose` (H, `sendLatest` co `fightPoseIntervalMs`, za każdą `ping`: gdy gość nie potwierdza dłużej niż `fightPoseMaxLagMs`, poza przepada, bo `bufferedAmount` nie widzi tego, co jest już w drodze, E17-04; `number` i poza z `fight/fight-pose.js`: `time` — klatka hosta w ms dla bufora, `world` — czas świata w s, `round`, `left` — sekundy do dogrywki, `fighters` — dwa razy `{ side, bars, states, nodes }`: strona jak `body.facing()`, `[życie, energia, przerwa szarży, przerwa obrony]`, trwające stany `grounded` | `stunned` | `out` | `parry` | `block` i węzły jako różnice od poprzedniego w 0,1 jednostki areny, które czyta `readNodes`), `fight-event` (H; `number`, `event` — zdarzenie z K-6 po `packFightEvent` albo ruch z `onMove` jako `{ type: 'move', player, move }`; `event.time` nigdy nie jest późniejsze niż `world` pozy z tej samej klatki; kanał jest uporządkowany, więc lustro pokazuje zdarzenie i zmianę `fight` razem z pierwszą pozą, która przyszła po nich), `intent` (G; `number`, `intent` — zamiar z K-6 bez `seenAt`, `seenAt` — `world` pozy, którą gość widział; przy każdym zamiarze, a przy obronie host cofa się najdalej do obrazu, który gość na pewno już dostał, i `fightSeenSlackMs` (100) przed nim: `seen-limit.js`, E17-04). Zamiary przepuszcza u hosta `createIntentGate` (`intent-gate.js`): osobno stuknięcia, szarże i naciśnięcia obrony, najwyżej `intentsPerSecond` (12) na sekundę i `intentBurst` (2) naraz, a nadmiar przepada — po zatorze kanału stuknięcia dochodzą w jednej klatce i ich pchnięcia się sumują; marsz i puszczenie obrony przechodzą zawsze, bo obowiązują do następnej zmiany. `fight-leave` (G; `number`; E17-02) — gość wychodzi z meczu; wyjście jednego gracza kończy mecz obu, a host odsyła `fight` z `active: false`. Osobna wiadomość, bo `ready: false` przysyła też odświeżona strona gościa. Mecz zaczyna się, gdy gotowi są obaj, a host nie gra z botem; początek zużywa gotowość obu, w trakcie `ready` niczego nie zmienia, a po ostatniej rundzie `ready: true` gościa to „Jeszcze raz”. Pierwsze `ready` po każdym powitaniu to prośba o stan: trwający mecz host wysyła wtedy w całości (`fight`, oba `fighter` i poza), a bez meczu — `fight` z `active: false`; gotowości z tej prośby host wtedy nie liczy, bo mogła być „Jeszcze raz” meczu, którego już nie ma, i gość podaje ją od nowa. `paused` — mecz stoi (§1.2); działania gościa wtedy przepadają. Protokół sprawdza kształt i zakres pól, a zgodność z zawodnikiem — `unpackFighter` i `isFightPose` u gościa. Poza ma zwykle 650–860 B, a dwóch hydr ok. 1130 B, bo wiadomość ponad 1160 B zajmuje dwa pakiety (R-12).
  - kolejność: wiadomość aplikacji gościa wysłana zwykłym `send` przychodzi po wszystkich wcześniejszych zmianach jego rysunku, także tych, które czekały na wolne łącze (E15-05, `sendPending` w `transport-queue.js`); `sendLatest` tego nie gwarantuje.

  Gość wysyła `snapshot` po każdym `welcome`, na `snapshot-request` oraz zamiast czyszczenia, zmiany kartki i wczytania — kartka jest wtedy pusta, a migawka ma kilkadziesiąt bajtów. Host nie przejmuje identyfikatorów kresek gościa: odbiorca trzyma mapę `id` gościa → `id` hosta (po wczytaniu migawki — tożsamość), więc K-1 zostaje bez zmian; nieznany `strokeId` albo `from` niezgodny z liczbą punktów kreski u hosta to rozjazd, na który host odpowiada `snapshot-request`. Wiadomość dłuższa niż ramka idzie w częściach `part` (`index`, `count`, `data` — kolejny wycinek tekstu wiadomości), kolejno i bez przeplatania; całość najwyżej `maxMessageBytes` (512 KiB; największy rysunek K-1 to 339 KiB, 44 ramki). Dekoder `createMessageDecoder({ sender })`, jeden na połączenie, sprawdza rozmiar, JSON, wersję, typ, nadawcę, pola i migawkę (`validateSnapshot`), oddaje tylko znane pola i nigdy nie rzuca — błąd to kod do dziennika. Przykład: `{"protocol":1,"type":"stroke-points","guestId":"k3x9q2m7a1b4","strokeId":3,"from":5,"points":[410.5,220,412,224.5]}`.
- **K-3 API silnika stworka — wersja 13, `src/creature/creature.js`.** Jedyne wejście do silnika: modułów `creature/` nie importuje się spoza niego. `createCreature(snapshot, { container, config, clock })` → uchwyt stworka. `snapshot` — migawka K-1 z `drawing.snapshot()`: niezależna kopia, silnik przejmuje ją na własność (wołający już jej nie zmienia) i nie widzi późniejszych zmian rysunku; musi mieć co najmniej jedną kreskę tuszu (same znaki gotowych oczu nie wystarczą) — inaczej TypeError (OŻYW sprawdza to przed wywołaniem). `container` — element sceny: jego rozmiar wynika z CSS strony, a silnik tworzy w nim własne płótno (`createCanvas` z `drawing/canvas.js`: rozdzielczość, zmiany rozmiaru, odzyskany kontekst) i usuwa je w `destroy()`; stworek jest rysowany w całości, wyśrodkowany, z proporcjami kartki, atramentem ze zmiennej CSS `--ink` kontenera (tym samym co kartka; bez niej kolor z `config.scene`). `config` — parametry z `creature-config.js`, domyślnie `CREATURE_CONFIG`; wstrzykiwany w testach. Uchwyt: `start()` — uruchamia lub wznawia animację; `stop()` — zatrzymuje pętlę, ostatnia klatka zostaje na płótnie; `setBehavior(name)` — przełącza zachowanie (K-4), początkowo `'idle'`, nieznana nazwa to wpis do dziennika bez zmiany zachowania; `isRunning()` → boolean; `destroy()` — zatrzymuje i zwalnia pętlę oraz nasłuchiwacze. Wszystkie metody są idempotentne i odporne na szybkie klikanie (E4-06); po `destroy()` każda jest pustą operacją. Ponowne ożywienie (nowy rysunek) to `destroy()` + nowy `createCreature` — uchwyt nie przyjmuje nowej migawki. Silnik nie zna sieci ani interfejsu (D-02, §3.3), więc działa też w piaskownicy `dev/sandbox.html`; pętla i krok fizyki wg §4.4. Wersja 2 (E6-00) dodaje przeliczenie punktów i szturchnięcie: `clientToDrawing(clientX, clientY)` → `{ x, y }` — punkt w pikselach CSS okna (jak `clientX`/`clientY` zdarzeń wskaźnika) w jednostkach rysunku, czyli w układzie K-1 migawki (od wersji 9 stworek zaczyna w miejscu z rysunku i spada na podłogę; pas sceny obok wpisanej kartki daje wartości spoza 0…`width`/`height`); `drawingToClient(x, y)` — odwrotnie; obie zwracają `null`, gdy scena nie ma rozmiaru (ukryta, przed ułożeniem strony), dla wartości nieskończonych i po `destroy()`. `poke(x, y, mode = 'spring')` → boolean — szturchnięcie w punkcie w jednostkach rysunku: trafia, gdy punkt leży w sylwetce stworka w bieżącej, rysowanej pozie (zasięg tuszu w poprzek ciała, więc także wnętrze obrysu, oraz gotowe oczy) z zapasem `poke.hitSlopPx` pikseli ekranu; trafione ciało odskakuje od palca i ściska się wokół miejsca dotknięcia (w poprzek odepchnięcia — palec za końcem ciała wpycha je w głąb) w limitach geometrii (`physics/poke.js`, parametry w grupie `poke`). Kierunek idzie od palca przez środek widocznego stworka (`physics/aim.js`), a palec w podłożu pod stopami to stuknięcie od dołu. Tryb (D-20, D-32): `'spring'` — stworek ugina się i kołysze nad stopami, wraca na swoje miejsce i nie traci energii; `'push'` — leci łukiem od palca (stuknięty od dołu podskakuje), ląduje i staje w nowym miejscu, a każde pchnięcie kosztuje energię (`createEnergy`), więc stukany bez przerwy nie wisi w powietrzu; stworek zostaje w widocznej scenie — jej dół to podłoga, a boki i góra to ściany i sufit, przeliczane na jednostki rysunku przy każdej zmianie rozmiaru. Nieznany tryb to wpis do dziennika i `false`; zatrzymany i zniszczony stworek nie reaguje (`false`). Wersja 3 (E6-03) dodaje wejście trybów: `input(name, value)` → boolean — nowa wartość kanału o nazwie `[a-z][a-z0-9-]*`: zwykły obiekt z 1–8 polami liczbowymi (skończone liczby, nazwy pól jak identyfikatory) albo `null` — wejścia już nie ma. Kanał `'point'` to punkt wskazany kursorem lub palcem, `{ x, y }` w jednostkach rysunku (z `clientToDrawing`); idzie za nim podążanie (E6-03). Silnik tylko przechowuje wartość (także zatrzymany stworek), a czyta ją wybrany tryb (K-4); nowe wejście (np. takt muzyki E8-04) to nowa nazwa kanału, nie nowa metoda. Błędna nazwa lub wartość to wpis do dziennika i `false` (kanał bez zmian); po `destroy()` — `false`. Wersja 4 (E6-05) dodaje tryb do pokazania — panel hosta i stan u gościa (E6-06) pokazują tryb z silnika, a nie kliknięty: `behavior()` → nazwa wybranego zachowania (po wyborze trybu, który nie wszedł, i po błędzie trybu — `'idle'`; po `destroy()` — ostatnia); `subscribe(listener)` → wypisanie się; zdarzenie `{ type: 'behavior', name }` (zamrożone) przy każdej zmianie wybranego zachowania: po `setBehavior` od razu, przed powrotem z metody, a po powrocie do `idle` po błędzie trybu — po klatce, w której zaszedł, nie w środku kroku fizyki; nieudany wybór (nieznana nazwa, tryb, który nie wszedł) zmianą nie jest; błąd słuchacza to wpis w dzienniku, a po `destroy()` zdarzeń nie ma. `BEHAVIOR_NAMES` — eksport `creature.js`: zamrożona lista nazw z rejestru K-4 w jego kolejności (`idle` pierwszy), wspólna dla wszystkich stworków. Wersja 5 (E6-06, D-02) dodaje lustro u gościa. `skeleton()` → `{ spine, eyes }` — węzły spoczynkowe osi `[x0, y0, …]` od głowy i oczy zaznaczone przez gracza (`strokeIndex`, `s`, `d`, `radius`, `pupils`, `inner`, `pupilRadius`; pusta lista — bez oczu): zwykły obiekt do JSON, stały przez życie stworka. `pose()` → `{ time, spine, girth, open, look, frame }` — poza z ostatniej narysowanej klatki (`pose.js`): `time` — chwila tej klatki w ms (zegar strony hosta; zatrzymany stworek oddaje wciąż tę samą), `spine` — węzły kręgosłupa (do 0,1), `girth` — grubość ciała w każdym węźle (1 — jak w rysunku, do 0,0001), `open` — otwarcie powiek 0…1, `look` — spojrzenie `[x, y]` w kole jednostkowym, `frame` — kadr `[x, y, szerokość, wysokość]`: widoczna scena w jednostkach rysunku; ok. 300 B w JSON. Po `destroy()` obie dają `null`. `createCreatureMirror(snapshot, { container, skeleton, config })` — eksport `creature.js`: lustro na migawce, z której host zrobił stworka; oś i oczy bierze ze szkieletu, bez własnej analizy rysunku (szkielet niespójny z migawką — TypeError), a rysuje tą samą skórą, oczami i rendererem co host — bez fizyki, zachowań i losowości; w scenę wpisuje kadr hosta zamiast kartki, do pierwszej pozy scena jest pusta. Uchwyt lustra: `push(pose)` → boolean — poza z sieci: błędna (`isPose`) to wpis do dziennika i `false`, nie nowsza niż ostatnia — `false`; pozy odtwarza bufor (`render/pose-buffer.js`, grupa `mirror`) o `delayMs` za najszybszą dostawą, z interpolacją; przy niedoborze lustro staje na najnowszej pozie i po dostawie rusza z tego miejsca (zegar dogania krokiem `clockSlew`), luka ponad `resyncMs` kończy się przejściem do bieżącej chwili, a zegar hosta cofnięty (nowa strona hosta) — buforem od nowa; `start()`, `stop()` — pętla odtwarzania (zatrzymane lustro zamiera na ostatniej klatce, a pozy dalej trafiają do bufora); `isRunning()`; `destroy()` — po nim metody są puste. Wersja 6 (E6-07, D-21) dodaje stery gościa. `poke(x, y, mode, { reach, seenAt })` — opcje stuknięcia z lustra: `reach` — zasięg trafienia w jednostkach rysunku zamiast `hitSlopPx` w skali sceny hosta; `seenAt` — chwila pozy (czas z `pose()`), w której wskazano punkt: punkt przesuwa się o drogę środka ciała od tamtej chwili (ślad ostatnich `poke.trailFrames` klatek, `body-trail.js`; chwila sprzed śladu — od najstarszej klatki), więc trafia w miejsce ciała, które gość dotknął w opóźnionym lustrze (palec w pasie podłoża liczy się jak na podłodze, zanim punkt się przesunie — E12-06; pomiar E6-07: idący odkrywca, lustro 240–310 ms za hostem — bez wyrównania trafiło 60 z 66 stuknięć, z wyrównaniem 67 z 67); błędna opcja to wpis do dziennika i `false`. Lustro: `clientToDrawing`, `drawingToClient` — jak u stworka, przez pokazany kadr (do pierwszej pozy i po `destroy()` — `null`); `pokeTarget(clientX, clientY)` → `{ x, y, reach, seenAt }` albo `null` — stuknięcie gotowe dla `poke` hosta: `reach` to `hitSlopPx` w skali lustra, `seenAt` — czas hosta pokazanej pozy. Wersja 7 (E8-05) dodaje wielkość stworka: `setScale(value)` → boolean — wielkość względem rysunku (1 — kartka wpisana w scenę, jak w wersji 6), przycinana do zakresu od `camera.minScale` (0,2) do największej wielkości, w której ramka tuszu najgrubszego ciała z zapasem od brzegu i miejscem na ruch (`stride.edgeMarginAxes` + `camera.roomAxes` osi) mieści się w scenie — najwyżej `camera.maxScale` (1,5), nigdy poniżej 1 (`camera.js`); wybrana wartość zostaje, a po zmianie rozmiaru sceny wielkość przycina się do nowej granicy; żywy stworek dochodzi do niej płynnie (`camera.easeS`), zatrzymany i jeszcze nienarysowany — od razu; nie-liczba, wartość nieskończona albo niedodatnia — wpis do dziennika i `false`. `scale()` → `{ value, min, max }` (zamrożony) — wielkość docelowa i zakres dla bieżącej sceny (przed pierwszym rysowaniem `max` z ustawień); zdarzenie `{ type: 'scale', value, min, max }` (zamrożone) przy zmianie wartości albo granicy — po `setScale` od razu, przed powrotem z metody, i po zmianie rozmiaru sceny, także przy pierwszym rysowaniu; słuchacz sprawdza `type`. Wielkość zmienia kamera sceny, nie fizyka: w scenę wpisuje się prostokąt rysunku `width`/s × `height`/s (przy 1 — kartka; przy innej wielkości podłoga zostaje w tym samym miejscu ekranu, a w poziomie kamera odsuwa się od środka kartki tylko tyle, by ramka z zapasem została w scenie), a z niego idą przeliczanie punktów, zapas trafienia `poke`, podłoga ze ścianami i kadr `pose().frame` — lustro gościa pokazuje wielkość hosta bez zmiany protokołu. Nowy stworek zaczyna od 1; wielkość na kolejne OŻYW przenosi strona, jak tryb. Wersja 8 (E12-01, D-23) dodaje wspólne ciało bez DOM i bez własnej pętli: `createBody({ size, chains }, changes)` → uchwyt; krokuje je właściciel, więc scena walki liczy obu zawodników w jednej pętli. `size` — wielkość postaci w jej jednostkach; `chains` — części w kształcie łańcuchów K-5 z polem `stiffnessHz` (jak szybko część wraca do pozy z rysunku); podparcie to `radii` węzłów albo `supports` (`{ s, d, radius }` — punkty obrysu stworka z samym kręgosłupem), `guards` — punkty, które zatrzymują tylko ściany, a w locie także sufit, a `maxBend` — limit zgięcia w węźle (E12-06: szeroki stworek zgina się mniej, inaczej kreski się rozrywają); `changes` — parametry inne niż wyjściowe z grupy `body` w `creature-config.js` (w wielkościach postaci). Uchwyt: `step()` — stały krok `stepMs`, zwraca liczbę węzłów naprawionych po wartości nieskończonej; `setGround({ y, minX, maxX })` — platforma: góra (oś y w dół) i ściany bloku bez dna, bez ścian — podłoga bez końca, `null` — brak, jak na starcie (E12-02); `setRoom(minX, minY, maxX, maxY)` — pokój zamiast platformy: podłoga, sufit i ściany, wolno zmieniać w każdej klatce (E12-05); `place(x, y, angle)` — poza z rysunku przesunięta o (x, y) i obrócona wokół środka masy, bez prędkości; `setTone(0…1)` — napięcie mięśni (E12-03): przy 1 ciało na platformie trzyma równowagę i wstaje z leżenia, przy 0 jest wiotkie; `poke(x, y, { reach, strength, whole, sway, aim, seen })` → numer trafionej części albo −1 (`seen` — wcześniejsza poza `{ positions, widths }`, na której wskazano punkt: w niej szuka się trafienia, a impuls dostaje to samo miejsce ciała tam, gdzie jest teraz — wersja 13, E17-04; `whole` — mnożnik ruchu całego ciała, 0 — tylko ugięcie; `sway` — kołysanie stojącego ciała nad stopami, domyślnie 0; `aim` — kierunek zamiast tego od palca do osi części): część pod palcem odskakuje jak w Zabawie, a całe ciało leci od palca i obraca się z ramienia uderzenia; `walk(v)` — prędkość marszu po podłożu, zostaje do zmiany; `lean(angle, turning)` — przechył, który trzyma równowaga; `flex(fn)` — zmiana prędkości węzłów, która tylko odkształca (falowanie nie przesuwa ciała); `launch(vx, vy)` — wybicie: całe ciało dostaje dokładnie tę prędkość i przestaje się obracać (E12-06); `widths` — grubość ciała w węzłach, pisze ją właściciel (E12-05); `grounded()` — stoi na górze platformy (oparcie o ścianę się nie liczy); `angle()` — obrót względem rysunku w radianach; `centerX()`, `centerY()` — środek masy; `positions`, `velocities`, `masses` i te same dane w `chains` — wolno je zaburzać między krokami. `createEnergy()` (E12-05) — energia pchnięć wspólna obu trybom: `spend(grounded, cost)` → siła 0…1 dla `whole`, `preview(grounded, cost)` — ta sama siła bez płacenia, `step(dt, grounded)`, `level()`, `refill()`. Wersja 9 (E12-05, D-32) dodaje scenę z podłogą: pas podłoża na dole sceny (`camera.groundShare` jej wysokości, węższy aż do zera pod rysunkiem na całą kartkę — `sceneGround` w `camera.js`). Silnik pisze jego górę kontenerowi w zmiennej CSS `--ground-top`, a wygląd daje klasa `creature-scene` (`styles/base.css`), którą strona nadaje kontenerowi; lustro wylicza podłogę z kadru pozy, więc protokół się nie zmienia. Na płótnie jest sam tusz, nigdy pod podłogą. Opcja `clock` (`{ nextFrame(callback) → odwołanie }`, E12-06) podaje rytm pętli zamiast klatek ekranu: strona hosta daje zegar, który nie staje w zasłoniętym oknie (`modes/page-clock.js`), więc lustro gościa nie zamiera. Wersja 10 (E14-02) dodaje fazy kroku ciała dla właściciela, który prowadzi kilka ciał naraz (świat walki): `step()` to dokładnie `prepare()` — naprawa węzłów, zwraca ich liczbę — a potem `substeps` razy: `begin()` (siły, kontakt z podłożem, ruch, powrót do pozy), `passes` razy `settle()` (jeden przebieg poprawek połączeń i podłoża) i `finish()` (prędkość z przebytej drogi, tłumienie). Między `settle` właściciel może poprawiać położenia — tak wchodzi zderzenie zawodników — a prędkość wynika z nich sama; `previous` to położenia z początku podkroku (poprawka, która nie ma nadać prędkości, zmienia tak samo `positions` i `previous`), a `disturb()` zgłasza poprawkę spoza ciała: w locie `finish` nie przywraca wtedy obrotu sprzed ruchu. Ruch jednego ciała jest co do bitu taki sam jak w wersji 9. Wersja 11 (E15-06, D-34) bierze oczy tylko ze znaków gracza: kreska z rolą `eye` jest okiem, a mniejsza w jej środku jego źrenicą; `eye-spot` to miejsce gotowego oka — nie jest tuszem, więc nie wpływa na oś ani masy, a w szkielecie takie oko ma `strokeIndex` −1 (numery pozostałych kresek liczą się bez tych znaków). Stworek bez oczu działa tak samo, a jego poza dalej niesie `open` i `look`. Wersja 12 (E16-06) dodaje ciału z `createBody` zwrot w drugą stronę: `turn()` odbija je w lustrze wokół środka masy razem z pozą, stawami i ruchem — prędkość środka i energia zostają, a kreski skóry zmieniają stronę przez ujemne `widths` — `facing()` → 1 jak na rysunku albo −1 po odbiciu, a `place` strony nie zmienia; łańcuch może mieć naraz `radii` i `supports` (skrzydło). Zabawa z tego nie korzysta. Zdarzenia wskaźnika obsługuje strona, nie silnik. Przykład: `const creature = createCreature(drawing.snapshot(), { container }); creature.start(); const p = creature.clientToDrawing(event.clientX, event.clientY); if (p) creature.poke(p.x, p.y, 'push'); if (p) creature.input('point', p); … creature.destroy();`; u gościa: `const mirror = createCreatureMirror(drawing, { container, skeleton }); mirror.start(); mirror.push(pose); const t = mirror.pokeTarget(event.clientX, event.clientY);` — a u hosta z sieci `creature.poke(t.x, t.y, 'push', { reach: t.reach, seenAt: t.seenAt })`.
- **K-4 Interfejs zachowania — wersja 4, `src/creature/animation/behavior-manager.js`.** Zachowanie (tryb) to wymienny element: plik w `animation/behaviors/` i wpis w rejestrze `BEHAVIORS` (`behaviors/registry.js`) — silnik się nie zmienia. Definicja: `{ name, create(body, config) }`; `name` — identyfikator `[a-z][a-z0-9-]*` (jak rola w K-1), unikalny; tryb `'idle'` (spoczynek) jest wymagany — to tryb startowy i powrót po błędzie. `create` menedżer woła raz, przy tworzeniu stworka (błędna definicja to TypeError — błąd programisty; wyjątek w `create` trybu innego niż `idle` to wpis w dzienniku, a wybór tego trybu kończy się w `idle`), z kontekstem ciała i parametrami (`CREATURE_CONFIG`; tryb czyta własną grupę). Egzemplarz: `sway`, `breath` — siła falowania i oddechu spoczynkowego 0…1 (1 — pełna); `girth` — `Float64Array` długości `chain.count`, mnożnik grubości ciała w każdym węźle (1 — jak w rysunku; widełki squash & stretch), albo `null`; widełki 0,7–1,45 obowiązują całą grubość ciała — squash & stretch × oddech × mnożnik (wspólny limit, E6-04), a mnożnik ponad 1 poszerza ramkę tuszu, z której wynika zakres marszu; `enter()`; `update(dt, weight)` — krok przed każdym krokiem fizyki (`dt` w sekundach), tylko dla wybranego trybu; `weight` 0→1 to postęp przejścia, którym tryb skaluje swoje siły; `exit()`. Poziomy menedżer czyta po `enter` i po każdym `update` (NaN, `null` i brak — wartość domyślna 1, spoza widełek — przycięte). Kontekst `body` (zamrożony w głąb): `chain` — widok kręgosłupa: `count`, `positions` i `velocities`, bez pozy spoczynkowej i kroku fizyki; tryb dodaje do prędkości (`+= siła·dt/masa`) i nie przestawia położeń skokiem — przypisanie skasowałoby impuls szturchnięcia; `masses`, `axis` — kopie z opisu postaci (siły względne do masy i osi); `place` — miejsce na podłodze (wersja 3, E12-05: zastępuje ruchomą kotwicę, `physics/stride.js`): `walk(speed)` — marsz w tym kroku (w prawo dodatni), `lean(angle, turning)` — przechył w tym kroku (radiany, rad/s); tryb, który nie prosi, zostawia stworka stojącego prosto; `x()` — przesunięcie względem rysunku, `speed()`, `standing()` — stoi na podłodze, `still()` — stoi i się nie przesuwa, `thrown()` — rzucony i jeszcze nie stanął (wtedy marsz nie działa), `jump(distance, height)` — skok (wersja 4, E12-06): droga w poziomie ze znakiem strony i wysokość w jednostkach rysunku, `false`, gdy stworek nie stoi albo został rzucony; nie kosztuje energii szturchnięć; `limits` (`low`, `high` — zakres `x`, w którym tusz nie dotyka ścian, `up` — miejsce nad głową stojącego; tylko do odczytu); `time()` — zegar symulacji w sekundach; `random()` — źródło losowości (wstrzykiwane w testach); `lookAt(x, y)`, `lookAhead()` — wzrok; `input(name)` — ostatnia wartość kanału wejścia (zamrożona kopia) albo `null`, gdy wejścia nie ma (wersja 2, E6-03; wcześniej sam `pointer`). Kanały ustawia `creature.input` (K-3), menedżer nie zna ich znaczenia — kanał czyta tryb, który go rozumie, a nowy kanał nie zmienia K-4. Menedżer: `createBehaviorManager({ rig, eyes, description, behaviors, config, random, log })` → `{ step(dt), select(name), current(), takeChange(), input(name, value) }`; `step` — krok trybów, który `rig.update` woła przed każdym krokiem fizyki (`rig.update(ms, manager.step)`); `select` — `false` dla nieznanej nazwy (bez zmian), `true` dla znanej (ten sam tryb trwa dalej); przełączenie woła `exit` poprzedniego, zwalnia wzrok (`lookAhead`) i woła `enter` nowego; tryb, który nie wszedł, nie dostaje `exit`; `takeChange` (E6-05) — nazwa wybranego trybu, gdy różni się od oddanej poprzednio (także powrót do `idle` po błędzie), inaczej `null` — ogłasza ją `creature.js` (K-3 wersja 4). Przejście trwa `behaviors.blendS`: pokrętła rig-a (`rig.controls`: `sway`, `breath`, `girth` — pisze je tylko menedżer) płyną od migawki z chwili przełączenia do poziomów nowego trybu z wagą smoothstep, więc są ciągłe także przy szybkim przełączaniu (poziomy zmieniane w każdym kroku zamierają w migawce — puls grubości staje, ale poza nie skacze); w ustalonym spoczynku to dokładnie 1 i stworek porusza się co do bitu jak sam rig. Wyjątek w `enter`, `update` albo `exit` lub wartość nieskończona wpisana przez tryb do łańcucha to błąd trybu: łańcuch wraca do stanu sprzed wywołania, wpis trafia do dziennika (`behavior:<nazwa>`), a stworek wraca do `idle`. Priorytety to warstwy: odruchy ciała (szturchnięcie, równowaga, mrugnięcie odruchowe) > tryb > tło życia (falowanie, oddech, zerknięcia) — impuls szturchnięcia dochodzi ponad siły trybu, a tryb wycisza tło życia, jego `lookAt` zaś wygrywa z zerknięciami. Przykład: `{ name: 'nap', create: () => ({ sway: 0.2, breath: 1, girth: null, enter() {}, update(dt, weight) {}, exit() {} }) }` — drzemka z falowaniem wyciszonym do 20%; po wpisie w `BEHAVIORS` działa `creature.setBehavior('nap')`.
- **K-5 Opis zawodnika — wersja 3, `src/fight/fighter-parser.js` i `src/fight/roster.js`.** `parseFighter(snapshot, config)` → `{ fighter, problems }`: migawka K-1 z rolami daje zawodnika albo `null` i powody (nigdy wyjątek): `{ type: 'missing', part }` — brak `spine`, `head` albo `limb` (ręki lub nogi); `{ type: 'detached', part, strokes }` — część oderwana od reszty; `{ type: 'no-role', strokes }`; `strokes` to numery kresek migawki do pokazania na kartce. `parseSketch(snapshot, config)` daje to samo z niedokończonego rysunku — opis z części połączonych już z kręgosłupem, mimo powodów — tylko do podglądu na kartce (`fighter-preview.js`, E15-02), nie do walki. `fighter` to zwykły obiekt do JSON w jednostkach areny: `{ size, mass, scale, origin, chains }` — `size` to przekątna ramki tuszu, zawsze `arena.fighterSize`, niezależnie od wielkości rysunku; x = 0 pod środkiem masy, y = 0 na najniższym brzegu tuszu, oś y w dół; punkt kartki = `origin` + punkt / `scale`. `chains` — kręgosłup (numer 0, od miednicy do szyi), potem głowy, ręce i nogi w dowolnej liczbie (D-24; granica kosztu `parts.maxParts`; tułów nie ma własnego łańcucha: jego kreski są w `strokes` kręgosłupa i dają mu masę i promienie, a oś kręgosłupa prostuje się tym bardziej, im tułów szerszy), każda od zaczepienia do końca i zawsze po tej, z której wyrasta: `{ role, parent, joint, strikes, nodes, axis, strokes, masses, radii, eyes }` — `parent` to numer łańcucha, z którego część wyrasta (zwykle 0, ale ręka może wyrastać z głowy), a `joint` `{ s, d }` — miejsce jej pierwszego węzła na tamtym łańcuchu (kręgosłup ma `null`); `strikes` — zadaje ciosy (D-31); `nodes` `[x0, y0, …]` — co najmniej trzy węzły, sąsiednie w różnych miejscach; `axis`, `strokes` (`id`, `lineWidth`, `points`, `pins`) i `eyes` mają kształt ze skóry i oczu stworka, więc `createSkin({ spine: nodes, axis, strokes })` w pozie z rysunku odtwarza go co do punktu; numery w `eyes` wskazują kreski tego łańcucha, −1 to gotowe oko (D-34), a pusta lista znaczy brak oczu, a nie oczy do dorysowania; `masses` (1 — odcinek łańcucha narysowany jedną kreską) i `radii` — po jednej wartości na węzeł. Wersja 2 (E14-02): `nodes` i `radii` są zarazem kształtem kolizji części — koła węzłów i odcinki między nimi o promieniu zmieniającym się równo od węzła do węzła (tak liczą go sterowanie i zderzenia). Koło węzła mieści się w narysowanym kształcie (`ink-profile.js`): nie wystaje za koniec części, a za jej początek tylko wtedy, gdy część zaczyna się otwartym obrysem (za nim jest ciało). Węzły nie muszą już stać równo: jeden węzeł części innej niż kręgosłup staje tam, gdzie kształt zostawia najmniej tuszu poza sobą — w środku głowy na długiej szyi, o promień przed tępym końcem dłoni — gdy poprawa jest wyraźna (`skeleton.placeGain`, `placeArea`), a sąsiednie odcinki różnią się najwyżej `skeleton.maxSpanRatio` razy; kręgosłup i części z kresek mają węzły równo, a kręgosłup dostaje jeden więcej, gdy okrągły brzuch nie ma żadnego w środku (E15-07). Cienkie ozdoby (czułki, włosy) mogą wystawać poza kształt. Wersja 3 (E16-05, E16-06): `facing` — w którą stronę patrzy rysunek, 1 w prawo albo −1 w lewo; decydują oczy odsunięte od środka głowy, bez nich 1. Gotowy zawodnik to ten sam opis z `rosterFighter(name)` (nazwy: `ROSTER_NAMES`; nieznana daje `null`), wspólny dla wszystkich wywołań, więc nikt go nie zmienia. Ma dodatkowo `name` i własne `size` (D-40; liczone bez skrzydeł), role `tail` (zadaje ciosy) i `wing` (nie zadaje; `supports` — końce błony, którymi opiera się o podłoże), a masę z obrysu części, nie z ilości tuszu. W danych są tylko węzły, promienie, kreski i oczy; resztę liczy `roster.js`, więc przez sieć wystarczy nazwa. Zapis dla sieci (E17-01, `fighter-wire.js`): `packFighter(fighter)` → `{ name }` gotowego albo `{ size, facing, chains }` narysowanego, z częściami `{ role, parent, joint, nodes, masses, radii, strokes, eyes }`, gdzie kreska to `[grubość, s0, d0, …]` — same przypięcia, bo z nich rysuje skóra, a policzone u gościa z zaokrąglonych punktów trafiały czasem w inne miejsce łańcucha (tusz odstawał od hosta do 7 jednostek areny). `unpackFighter(zapis)` → opis K-5 albo `null` przy złych danych i nieznanej nazwie, nigdy wyjątek; `scale` i `origin` są wtedy obojętne (1 i zero).
- **K-6 API walki — wersja 9 (świat, zamiary gracza, ciosy, mecz, marsz, zwrot, przerwa, ruchy, spóźnione zamiary), `src/fight/fight-world.js` i `src/fight/match.js`.** `createFightWorld(fighters, config)` — jeden albo dwóch zawodników K-5, bez DOM: `arena` (`arena.js`: `platform`, `starts`, `bounds` — granice wypadnięcia środka masy, `view` — kadr kamery; jednostki areny, góra platformy to y = 0); `fighters` — `{ fighter, body, controls, isOut() }`, gdzie `body` to ciało K-3 z `fighter-body.js` (`poke` zwraca tu `{ chain, role, strikes }` albo `null`, a zamiast `setTone` jest `stun(sekundy)` i `isStunned()` — ogłuszony wiotczeje i po czasie sam wstaje), a wypadnięcie jest trwałe do `reset()`; `update(elapsedMs)` — stały krok z akumulatorem, zwraca liczbę kroków; dwaj zawodnicy zderzają się w nim ze sobą (§3.6, E14-02); `show(index, skin)` — poza zawodnika na tę chwilę do jego skóry; `reset()` — wszyscy na miejscach startu; `time()` w sekundach. Rysuje go `fight-scene.js` — `createFightScene(container, { onFrame })`, gdzie `onFrame` scena woła po każdej klatce areny, żeby paski strony odświeżała ta sama pętla (§4.4): `watch(world)` prowadzi pętlę klatek, a `show(fighter)` pokazuje samą pozę z rysunku; na arenie zawodnik ma kolor swojego gracza (`scene.fighterInks`, w kolejności miejsc startu; E14-01), a gotowe oko wycina tylko jego własny tusz; ślad ciosu (promienie w kolorze atakującego) i parowania (obręcz w kolorze broniącego się) scena rysuje sama ze zdarzeń świata, więc podstawiony jej świat musi mieć `subscribe` (E14-03); `pokeTarget(clientX, clientY)` → `{ x, y }` — punkt ekranu w jednostkach areny, gotowy dla zamiaru gracza. Wersja 2 (E13-01) dodaje zamiary gracza (`controls.js`): zamiar to zwykły obiekt do JSON, a `world.act(index, intent)` → boolean wykonuje go na zawodniku o tym numerze i tylko na nim — `true`, gdy zadziałał; ogłuszony i ten, kto wypadł, nie sterują, a błędne dane to wpis do dziennika i `false`. Stuknięcie: `{ type: 'tap', x, y, power }` — punkt w jednostkach areny i siła 0…1 z czasu przytrzymania (`tapPower(sekundy)`; bez `power` — krótkie stuknięcie). Zawodnik odskakuje od palca, w kierunku od punktu przez środek masy, gdy punkt leży w nim albo najwyżej `controls.tap.reach` wielkości postaci od sylwetki; impuls rozkłada się wokół najbliższej części, a wszystkie ręce i nogi są przez `controls.tap.strikeS` uderzające: `fighters[i].controls.striking(numer części)` (do wersji 2 była to jedna, najbliższa punktowi — po stronie dalszej od przeciwnika, więc prawie nigdy go nie dotykała); działanie, na które starczyło mniej niż `controls.strikeShare` potrzebnej energii, nie jest uderzeniem; `fighters[i].controls` to same odczyty stanu i `parried()` — zamiary przyjmuje tylko `world.act`. Każde działanie kosztuje energię (E13-02; `createEnergy` z K-3 z liczbami z `controls.energy`): stuknięcie od `tap.minCost` do `tap.maxCost` pełnej energii, zależnie od siły. Gdy jej brakuje, ruch całego ciała jest o tyle słabszy — na platformie co najmniej `weakPush` zwykłego, w powietrzu żaden — a dotknięta część ugina się zawsze; chybione stuknięcie nic nie kosztuje. Stojący stuknięty z góry nie ma dokąd odskoczyć: ugina się albo robi słaby sus w bok, a płaci jak za zwykłe stuknięcie. `fighters[i].controls.energy()` → 0…1, a `world.reset()` daje pełną. Szarża (E13-03): `{ type: 'dash', x, y }` — punkt areny, w którym gracz puścił procę. Naciąg to położenie punktu względem środka masy, a całe ciało dostaje dokładnie prędkość wystrzału w przeciwną stronę (`body.launch` — zamiast ruchu, który miało; przy braku energii tylko część drogi do niej), z siłą z długości naciągu. Liczy ją `dashVelocity(pullX, pullY, grounded, size, out)` → boolean (`out`: prędkość `x`, `y`, siła `power` i koszt `cost`) — ta sama funkcja dla wystrzału i dla linii celowania; `false` znaczy brak wystrzału: naciąg krótszy niż `dash.minPull` (rezygnacja) albo stojący zawodnik wycelowany prosto w platformę. Szarża kosztuje od `dash.minCost` do `dash.maxCost` energii i ma przerwę `dash.cooldownS`: `controls.dashWait()` → od 1 tuż po wystrzale do 0, gdy jest gotowa; przez `dash.strikeS` po wystrzale `controls.dashing()` jest prawdą, a uderzające są wszystkie ręce i nogi — obrona i ogłuszenie kończą jedno i drugie od razu. Linię celowania rysuje scena: `setAim(index, { x, y } | null)` — miejsce palca w jednostkach areny, a strzałka blednie, gdy szarża teraz tak nie wystrzeli (przerwa, obrona, ogłuszenie, za mało energii); tak samo pierścień ładowania stuknięcia: `setCharge({ x, y } | null, sinceMs)` z chwilą naciśnięcia na zegarze klatek, a obręcz obrony scena bierze ze stanu sterowania (E13-05). Obrona (E13-04): `{ type: 'guard', down }` — przycisk wciśnięty albo puszczony. Naciśnięcie kosztuje `guard.parryCost` energii i otwiera na `guard.parryS` okno parowania, także gdy palec od razu puści; przycisk trzymany dłużej to blok, który zabiera `guard.blockDrain` energii na sekundę i pęka, gdy jej zabraknie. W oknie i w bloku zawodnik nie stuka i nie szarżuje, a po obronie, w której nic nie sparowano, jest przerwa `guard.recoverS`; ogłuszony traci obronę. Naciśnięcie odrzucone (przerwa, brak energii, ogłuszenie) przepada: trzymany dalej przycisk nie włącza obrony sam. `controls.guard()` → `'none'` | `'parry'` | `'block'`, `controls.guardWait()` → od 1 do 0, a `controls.parried()` to zgłoszenie od ciosów (E14), że w otwartym oknie sparowano cios — ta obrona nie zostawia wtedy przerwy. Wersja 3 (E14-03) dodaje ciosy (`hits.js`): `fighters[i].life()` → 0…1 i zdarzenia: `subscribe(listener)` → wypisanie się; słuchacz dostaje je zamrożone, w kolejności, na końcu `update` — wolno mu wtedy wołać `act` i `reset` — a jego błąd to wpis do dziennika; `reset` kasuje zdarzenia, które jeszcze czekają. `controls.guardReady()` — czy obrona zostałaby teraz przyjęta, a `body.knockOut()` i `body.wake()` — nokaut do odwołania i powrót sił. `{ type: 'hit', time, attacker, victim, limb, part, x, y, speed, damage, life, head, dash, blocked }` — cios: numery zawodników, uderzająca część atakującego i trafiona część (numery łańcuchów K-5), miejsce, prędkość zbliżania w wielkościach postaci na sekundę, ile życia zabrał i ile zostało trafionemu, czy w głowę, czy z szarży i czy w blok. `{ type: 'parry', time, attacker, victim, limb, part, x, y, speed, life, late }` — cios sparowany przez zawodnika `victim`: życia nikt nie traci (`life` — ile go ma po parowaniu), a ogłuszony odskakuje `attacker`. `{ type: 'ko', time, since, attacker, victim }` — życie zawodnika `victim` się skończyło, `{ type: 'ringout', time, since, victim }` — wypadł z areny; każdy przegrywa w rundzie najwyżej raz, obaj mogą przegrać, a po pierwszej przegranej ciosów już nie ma. `since` to chwila, w której naprawdę przegrał: przy dwóch przegranych rozstrzyga ona, a równa znaczy remis. Znokautowany leży wiotki i nie steruje do `reset()`. Zamiar `guard` może nieść `seenAt` (czas świata z pozy, którą gracz widział, naciskając; bez niego — teraz): okno parowania liczy się od niej, a gdy cios z tego okna już padł, zostaje cofnięty najwyżej `controls.guard.rewindS` sekund wstecz — życie wraca, trafiony odzyskuje siły, atakujący jest ogłuszony, a świat zgłasza `parry` z `late: true`; drogi i odrzutu nie cofa, a spóźniony blok nie osłabia ciosu, który już padł. Dlatego `ko` przychodzi o `rewindS` po ostatnim ciosie: jest ostateczne. Po ciosie i parowaniu walka staje na ułamek sekundy: `update` zwraca 0, `time()` nie rośnie, a `act` działa. Jedno działanie zadaje najwyżej jeden cios (`controls.attack()` — numer ostatniego uderzenia): pierwsze dotknięcie uderzającą częścią szybsze niż `hits.minSpeed`. Wersja 4 (E16-01) dodaje mecz: `createMatch(world, config)` ma te same odczyty co świat (`arena`, `fighters`, `show`, `time`, `subscribe`, `act`, `update`; bez `reset`), więc scena, gesty i bot dostają mecz zamiast świata, a zamiary działają tylko w rundzie (puszczenie obrony — zawsze). `state()` → zamrożone dane do JSON `{ phase, ready, round, count, overtime, wins, outcome, winner }`: `phase` to `'ready'` → `'countdown'` → `'round'` → `'result'` → następne odliczanie albo `'over'`, `outcome` to `{ winner, by }` ostatniej rundy (`winner: null` — remis bez punktu, `by` — `'ko'` albo `'ringout'`), a `winner` to zwycięzca meczu; `onChange(listener)` — każda zmiana stanu, `timeLeft()` — sekundy do dogrywki, `setReady(index, ready)` — gotowość przed meczem i „Jeszcze raz” po nim: gdy gotowi są obaj, mecz zaczyna się od zera. Dogrywka to `world.drainFrom(czas świata)`: od tej chwili do `reset()` życie obu ubywa samo, bez zdarzeń — paski czytają `life()` — aż do nokautu; staje, gdy komuś życie się skończyło (ostatni cios da się jeszcze sparować) albo ktoś przegrał. Nokaut z ubytku ma w `ko` `attacker: null`. Przykład: `world.act(0, { type: 'tap', x: -310, y: 12, power: tapPower(0.3) })`. Wersja 5 (E16-08) dodaje marsz: `{ type: 'walk', x }` — strona i część pełnej prędkości, od −1 do 1, obowiązuje do następnego `walk` (0 — stój), nie kosztuje energii i nie zadaje ciosów. Zawodnik rozpędza się do `controls.walk.speed`, staje przy ogłuszeniu, w obronie i przy przeciwniku, w którego idzie, a `world.reset()` marsz kasuje. Mecz pamięta ostatni marsz także poza rundą i wznawia go na jej początku, więc drążek wychylony w odliczaniu działa od pierwszej chwili. Wersja 6 (E16-06) dodaje zwrot: przy starcie i `reset()` obaj patrzą na siebie, a w walce stojący sam się odwraca, gdy przeciwnik jest po drugiej stronie i jest na to miejsce (§3.6). `fighters[i].body` ma do tego `facing()` (K-3) i `turn(showS)` — ciało odbija się od razu, a na ekranie trwa to krótki obrót. Wersja 7 (E17-02) dodaje przerwę: po `match.setPaused(true)` czas meczu stoi, a działania przepadają (puszczenie obrony przechodzi, marsz czeka na wznowienie); `setPaused(false)` wznawia rundę i przerwane odliczanie od pełnego „3, 2, 1”. W fazie `round` `count > 0` znaczy odliczanie do wznowienia: świat, życie i zegar rundy wtedy stoją. Wersja 8 (E17-03) dodaje `match.onMove(listener)`: `{ player, move }` (`tap` albo `dash`) przy każdym stuknięciu i szarży, które zadziałały — z tego są dźwięki ruchów u obu. U gościa ten sam mecz oddaje `match` z `createFightMirror(zawodnicy, { send, onPaused })` (`fight-mirror.js`, E17-03): odczyty z chwili obrazu, a `act` tylko wysyła zamiar i zawsze oddaje `false`, bo skutek zna host. Wersja 9 (E17-04): `seenAt` może nieść każdy zamiar, a stuknięcie i szarża z nią działają na ciało z tej chwili (`pose-trail.js`, najwyżej `controls.seenS` wstecz): trafienie, kierunek i naciąg są z obrazu gracza, a ruch, podłoże i energia — bieżące. Bez `seenAt` albo z chwilą nie starszą niż bieżąca nic się nie zmienia.

### 3.5 Środowisko, uruchamianie i testy

- Komputer: Windows 10, VS Code z rozszerzeniem Claude Code. Powłoka: Windows PowerShell 5.1 (bez `&&` — polecenia łączy się średnikiem); dostępny jest też Git Bash.
- Zainstalowane: Node.js v24.18.0 i Git 2.55 (stan na 2026-12-09).
- Uruchamianie aplikacji lokalnie: `node tools/dev-server.mjs` (port 8080, inny: `--port N`) — własny serwer na wbudowanych modułach Node, bez Live Server. Wypisuje adres dla komputera i adres `http://192.168.x.x:8080/` dla telefonu w tej samej sieci; nie serwuje plików z kropką (`.git`, `.claude`) i wyłącza pamięć podręczną. Telefon dosięgnie serwera tylko wtedy, gdy Zapora Windows przepuszcza Node w profilu sieci komputera. Serwer lokalny służy tylko do pracy w domowej sieci; znajomi łączą się przez internet z hostingu HTTPS (D-15, E3-07).
- Testy jednostkowe: `node --test` w folderze projektu (D-16) — uruchamia wszystkie pliki `tests/unit/*.test.js`; bez `package.json` i bez zależności.
- Wersje plików w adresach (§3.1): po każdej zmianie pliku w `src/`, `vendor/` albo `styles/` uruchom `node tools/stamp-assets.mjs` — wpisuje aktualną wersję wdrożenia do `index.html`; `--check` tylko sprawdza (kod 1 przy nieaktualnej). `node --test` nie przejdzie z nieaktualną wersją ani z odnośnikiem, któremu narzędzie jej nie wpisze, a scenariusz `sharing.json` sprawdza, że host i gość pobierają każdy moduł i styl z tą samą wersją i tylko raz.
- Test w przeglądarce: `node tools/browser-check.mjs` — Edge wbudowany w Windows, bez okna i bez instalacji. Sam startuje serwer na 127.0.0.1, otwiera start (z samym kaflem Zabawy i z kaflem Pojedynku — `?duel`), hosta, gościa, widok dołączania (gość przed powitaniem), poczekalnię Pojedynku hosta i gościa, okno wyboru przed meczem z botem oraz arenę w rozmiarach telefonu (pion, poziom) i laptopa, zgłasza błędy konsoli, nieudane żądania, poziome przepełnienie i nachodzące na siebie elementy. Wynik: PASS, FAIL (kod 1) albo BLOCKED (kod 2); zrzuty w `.cache/browser-check/shots/`. `--url https://live-creature.github.io/` sprawdza wdrożenie, `--scenario plik.json` — własne kroki (format w nagłówku narzędzia), w tym przeciągnięcia prawdziwą myszą i dotykiem, sam ruch myszy (`"hover"`) oraz gest dwoma palcami (`"pinch"`; po nim Edge bez okna nie przekazuje dotyku stronom wczytanym później, więc takie kroki idą na koniec scenariusza); rysowanie: `--scenario tests/browser/drawing.json` (pełnego ekranu Edge bez okna zawsze odmawia, więc kroki E3-11 podstawiają przeglądarkę — prawdziwe przełączenie sprawdza telefon); dźwięk: `--scenario tests/browser/sound.json` (E8: kontekst dźwięku powstaje dopiero przy prawdziwym geście, jeden na ekran hosta i gościa, i zamyka się razem z ekranem; ostrzeżenie autoodtwarzania w konsoli to FAIL). Serwer sygnalizacji PeerJS jest w testach zablokowany, chyba że scenariusz ma `"signaling": true` — jak `tests/browser/joining.json` (host i goście w ramkach jednej karty, prawdziwy serwer; wynik zależy od internetu) , `tests/browser/relay.json` (E9-03: połączenie wymuszone przez przekaźnik — `iceTransportPolicy: 'relay'` w prelude — z adresami jak w aplikacji i z samym TCP; `?debug` pokazuje drogę u hosta i gościa zgodnie ze statystykami WebRTC i bez ucięcia przy 360 px), `tests/browser/connect-limits.json` (E9-03: cichy host — strona hosta nie odsyła odpowiedzi — kończy się po 10 s „Host nie odpowiada”, a sieć bez drogi — gość bez kandydatów ICE — po 20 s od odpowiedzi „Sieć blokuje połączenie”; po drodze napisy kroków bez ucięcia przy 360 px, a host czeka dalej; ok. 50 s), `tests/browser/modes.json` (E10-04: kafle trybów bez przełącznika i z `?duel`; E10-03: tryb pokoju — link z trybem, wpisany kod, odświeżenie gościa i hosta, nieznana podpowiedź, nieznany tryb w powitaniu — podmieniony w kanale danych hosta — i we wpisie historii hosta; E10-05: Zabawa nie pobiera modułu Pojedynku, a pokój Pojedynku — poczekalnia z kodem, QR i linkiem, gość z linku, z kodem i z linkiem Zabawy trafia do poczekalni, odświeżenie obu stron, zerwanie i „Wstecz”), `tests/browser/sharing.json` (link, kopiowanie, QR) i `tests/browser/live-drawing.json` (gość w ramce rysuje prawdziwą myszą — `"frame"` w kroku; host ma ten sam rysunek po kreskach, cofnięciu, wyczyszczeniu, starciu gumką, zerwaniu połączenia (gość wraca sam) i odświeżeniu strony gościa, opóźnienie mierzone od puszczenia myszy) i `tests/browser/host-recovery.json` (host i gość w osobnych ramkach: odświeżenie hosta z tym samym kodem, utrata serwera sygnalizacji, zamknięcie pokoju „Wstecz” i zamknięciem karty hosta — ten krok czeka na koniec serii prób, ok. 50 s) i `tests/browser/mirror.json` (lustro stworka u gościa, E6-06: host i gość w osobnych ramkach; ruch lustra porównany z hostem klatka po klatce — opóźnienie, odchylenie środka tuszu, skoki poza klatkami mrugnięcia — w spoczynku, marszu, tańcu, po szturchnięciu, zmianie kadru i wielkości stworka (E8-05); „Rysuj dalej”, OŻYW w trakcie kreski, szybkie przełączanie trybów i OŻYW, opóźnienia sieci z zatorami, zerwanie, odświeżenie gościa i hosta; ok. 1,5 min) i `tests/browser/eyes.json` (oczy w Zabawie, E15-06: własne i gotowe na kartce, w podglądzie hosta, u stworka i w lustrze, gumka, „Cofnij”, „Rysuj dalej”, przypomnienie o braku oczu) i `tests/browser/steering.json` (stery dla gościa, E6-07: przed oddaniem sterów gość nie ma przycisków; po oddaniu jego przyciski, stuknięcia oraz palec i kursor na lustrze — prawdziwym wejściem — sterują stworkiem hosta, a panel i kursor hosta nie; punkt palca najwyżej co 66 ms, stery oddane przy kartce wracają gościa do lustra; odebranie sterów, zerwanie, odświeżenie gościa i nowy gość oddają stery hostowi i kasują punkt gościa (próba kontrolna na żywym punkcie); szybkie przełączanie sterów przy opóźnieniach sieci, układ w pionie i poziomie — na telefonie stery w panelu wysuwanym z lewej (E8-03; panel trybów hosta sprawdza `tests/browser/animate.json`): otwarcie uchwytem, zamknięcie wyborem, Esc (krok `"key"` — prawdziwy klawisz, bo `CloseWatcher` pomija zdarzenia z kodu), stuknięciem w tło i odebraniem sterów; ok. 80 s). Piaskownica zawodnika: `tests/browser/fight-sandbox.json` (E11-04, bez sieci: rysowanie częściami ciała myszą i dotykiem, stawy na końcach kresek, tusz areny zgodny z kartką, rentgen, odmowa z podświetleniem, wszystkie rysunki z `src/fight/fighter-drawings.js`; sterowanie na arenie z E13 myszą, dotykiem i klawiszami — stuknięcie z ładowaniem, szarża z linią celowania, obrona, pasek energii — oraz przełącznik „jak gość” z udawaną siecią; dwóch zawodników w kolorach graczy i tusz jednego widoczny przez gotowe oko drugiego, E14-01; ciosy: paski życia, blok, parowanie, spóźnione parowanie „jak gość”, koniec rundy nokautem i wypadnięciem, E14-03; bot na wybranym poziomie, E16-02; telefon w pionie i w poziomie, D-36). Mecz hosta z botem: `tests/browser/fight-local.json` (T11, bez sieci: wybór zawodników, odliczanie, rundy i paski, pytanie o wyjście, „Jeszcze raz”, własny rysunek w walce, telefon z padem), a gościa, który przychodzi w trakcie, sprawdza `tests/browser/fight-lobby.json`. Emulacja nie zastępuje telefonu: dotyk, gesty i sieć sprawdza użytkownik (§6.3).
- Testy ruchu stworka: `node tools/creature-stage-tests.mjs` (ok. 4 min) — parser i ciało na realistycznych rysunkach, bez przeglądarki, na podłodze i w scenie hosta: wybór oczu i głowy, ruchy łagodne i gwałtowne, wstawanie z każdej pozycji, rozciąg tuszu, energia, gładkość pozy, wydajność przy limitach K-1, szturchnięcie (kołysanie, rzut z boku, skok od dołu z limitem energii, seria rzutów w ścianę), zachowania (przełączanie w ruchu i szybkie, bez błędów trybów; odkrywca ze skokami, podążanie, impreza — także rzucone w trakcie), grubość trybu ×1,45, lustro u gościa (poza hosta przez JSON i sieć z rozrzutem, zatorami i luką) i największa wielkość stworka na laptopie i telefonie. Wynik PASS albo FAIL (kod 1); progi z uzasadnieniem w nagłówku narzędzia. Uruchamiaj po zmianach w fizyce, deformacji, oczach, szturchnięciu, zachowaniach albo ich parametrach i na koniec etapu. Na GitHubie ich nie ma.
- Testy walki: `node tools/fight-stage-tests.mjs` (ok. 4 min, E12-04) — zawodnicy z rysunków testowych, gotowi zawodnicy, postać z 25 częściami i najgęstszy rysunek K-1 w świecie walki, bez przeglądarki: minuta spoczynku, upadki z trzech wysokości (energia, odbicie, wstanie), wstawanie co 15 stopni, dziesięć minut pchnięć i ogłuszeń, stuknięcie gracza (skok i sus w widełkach, E13-01), serie stuknięć z energią (bez lotu bez końca i bez wyskoku nad kadr, E13-02), szarża (sięga dalej niż stuknięcie, zostaje na platformie i w kadrze, E13-03), kształt kolizji względem tuszu i koło głowy w środku narysowanej głowy (także na długiej szyi, E14-02), zderzenia par (szarże, limit prędkości, upuszczenie na przeciwnika, przepychanka: nic się nie krzyżuje i nie wchodzi w siebie, energii nie przybywa, E14-02), walka ze skryptu (powtarzalna i taka sama po zamianie stron, obrażenia rosną z prędkością, okno parowania i korekta wstecz, rundy bez przewagi strony, 10 minut bijatyki, E14-04), 200 meczów botów (każdy się kończy, w widełkach czasu, a mocniejszy poziom wygrywa wyraźnie częściej, E16-02), obraz gościa na pięciu udawanych łączach (wiek obrazu, skutek stuknięcia, przestoje i parowanie: uczciwe i ze zmyśloną chwilą, szanse dwóch takich samych botów po obu stronach, E17-04), koszt klatki — także w starciu. Części `cialo`, `starcie`, `walka`, `siec`, `mecze` i `koszt` da się puścić osobno (argument), a pierwsze cztery naraz i w kawałkach (`cialo 2/6` — co szósta postać, para albo próba); `mecze` i `koszt` puszczaj same: `mecze` dzielą się na wątki, a `koszt` mierzy czas. Uruchamiaj po zmianach we wspólnym silniku, w `fight/` i w ich parametrach; pomiary wspólne z testami modułów: `tests/unit/body-measure.js` (ciało), `fighter-shape-measure.js` (kształt kolizji), `overlap-measure.js` (nałożenie dwóch ciał), `network-model.js` i `network-match.js` (udawane łącze i cały mecz host–gość na nim) i `script-player.js` (zawodnik ze skryptu — niezmienna miara do pomiarów, obok bota gry).
- Kontrola planu i briefingu: `node .claude/hooks/session-briefing.mjs --sprawdz`.
- Wszystkie sprawdzenia jednym poleceniem: `node tools/check-all.mjs` — zestaw szybki (ok. 20 s): wersje plików, testy jednostkowe (ze strukturą, planem i odciskami systemu pracy), kontrola planu i test podstawowy T1–T2. `--pelny` dokłada testy etapu (`tools/*-stage-tests.mjs`) i wszystkie scenariusze z `tests/browser/` — kilkanaście minut, po kolei, bo dzielą profil przeglądarki (dwie grupy naraz: drugie wywołanie ze zmienną `BROWSER_CHECK_LANE`); `--tylko nazwa,nazwa` wybiera pozycje. Na końcu tabela PASS, FAIL albo BLOCKED z czasem każdej pozycji, kod 1, gdy cokolwiek nie ma PASS, i zdanie o tym, czy od ostatniego commita zmienił się system pracy (§8.3); pełne wyjście pozycji leży w `.cache/check-all/`.
- Testy na GitHubie (D-30): po każdym pushu `.github/workflows/tests.yml` uruchamia na Linuksie z Node 24 `node tools/check-all.mjs --tylko wersje,jednostkowe,plan` — bez przeglądarki — i wypisuje, co push zmienił w systemie pracy (`node tools/system-lock.mjs --od`, §8.3). To jedyne sprawdzenie poza komputerem użytkownika; publikacji nie wstrzymuje, bo Pages wdraża `main` osobno. Wynik: `gh run list --limit 3` albo zakładka Actions; o nieudanym przebiegu GitHub domyślnie zawiadamia e-mailem.
- Struktura repozytorium ma testy w `node --test` (`tests/unit/structure.test.js`): kto kogo może importować (§3.3, wejście do silnika z K-3, lista z §3.6), brak cykli importów, globale przeglądarki tylko w modułach z prawem do DOM (§4.1), moduły bez DOM importowalne w Node, test na moduł, drzewo z §3.2 zgodne z plikami. Nowa zależność między obszarami albo nowy wyjątek to zmiana w tym teście — czyli zmiana systemu pracy (§8.3).

### 3.6 Pojedynek — konstrukcja

Ustalenia konstrukcyjne trybu Pojedynek (D-22…D-28) — punkt wyjścia dla etapów 10–18. Etap, który zmienia któreś z nich, poprawia je tutaj; kontrakty (opis zawodnika, API walki, wiadomości) trafiają do §3.4, gdy powstaną.

- **Wspólny silnik** (D-23, zmiana użytkownika 2026-12-14: jedna spójna gra). Ciało stworka i zawodnika liczy jeden silnik — `creature/`, rozszerzony w E11–E12 o kilka łańcuchów (kręgosłup, głowa, ręce i nogi zaczepione na kręgosłupie), grawitację, podłoże i kontakt. Zabawa i Pojedynek to jego ustawienia (`creature-config.js`, `fight-config.js`), a reakcja na szturchnięcie z Zabawy jest podstawą walki. `src/fight/` to warstwa gry: zawodnik z ról, arena, sterowanie, energia, ciosy, mecz, bot i sieć. Pojedynek korzysta z silnika przez K-3 rozszerzone w E11–E12 i z gotowych klocków — wyjątek od K-3 z listą: `skin.js`, `render/creature-renderer.js`, `render/pose-buffer.js`, `animation/blinking.js`, `animation/gaze.js` i `body-trail.js`; etap, który potrzebuje innego modułu, dopisuje go tutaj. Zabawa stoi na tym samym ciele od E12-05 (D-32): jeden łańcuch, podparcie z obrysu tuszu i grupa `play`; przypadkowej zmiany jej ruchu pilnuje wzorzec w `mirror.test.js`.
- **Świat.** Arena ma własne jednostki i widok z boku; kamera wpisuje całą arenę w ekran (jak `camera.js`), a zawodnik jest skalowany z kartki do wielkości areny. Dane areny — platforma, miejsca startu, granice wypadnięcia — stoją w ustawieniach.
- **Zawodnik.** Opis powstaje z ról K-1: kręgosłup od miednicy do szyi, do którego przypięty jest też tusz tułowia, głowy, ręce i nogi — dowolnie dużo (D-24) — jako osobne łańcuchy zaczepione na kręgosłupie albo na innej części (drzewo, K-5), oczy. Kreski tej samej roli leżące razem to jedna kończyna. Tusz każdej części jest przypięty do jej łańcucha, a jego ilość i kształt dają masy i promienie do kolizji: koło węzła mieści się w narysowanym kształcie, a największe koło części — głowa — ma własny węzeł (K-5 wersja 2).
- **Fizyka** (wariant pozycyjny — wybrany pomiarem w E12-01 na rysunkach z E11). Węzły wszystkich łańcuchów to jeden układ we wspólnym silniku, liczony stałym krokiem w podkrokach: grawitacja i impulsy, dopasowanie do pozy z rysunku (kręgosłup sztywniej, kończyny luźniej, więc dobijają za ciałem), jedna pętla poprawek położeń (łańcuchy, stawy, podłoże, drugi zawodnik), a prędkość wynika z przebytej drogi. Zasady z pomiaru: środek i obrót pozy waży się sztywnością, a nie masą — inaczej odkształcone ciało samo sunie; tłumienie działa względem ruchu całego ciała — opór z Zabawy rozciąga je w locie; nogi znoszą ciężar do ustalonej siły, a dopiero mocniejsze uderzenie ugina ciało, i unoszą je tym szybciej, im niżej siedzi; punkt obrysu daleko od osi (nogi stworka Zabawy) wypycha z podłoża całe ciało i nie nadaje mu prędkości. Postawę pionową ciało trzyma tylko przy kontakcie z podłożem; ogłuszony zawodnik wiotczeje i po chwili wstaje. Kolejność zawodników w obliczeniach nie może dawać przewagi. W zapasie są sprężyny w tym samym silniku (w pomiarze większe ugięcie w staniu: do 6 j. zamiast 0,2); gdyby wspólne ciało nie utrzymało zawodnika, warstwa walki dokłada własną korektę na tym samym ciele — drugiego silnika nie ma (zmiana tylko za zgodą użytkownika).
- **Zderzenia** (`contacts.js`, E14-02). Styk to koło węzła jednego zawodnika i odcinek drugiego, w obie strony; poprawka położeń w tej samej pętli co połączenia i podłoże, dzielona odwrotnie do mas, bez odbicia i bez tarcia. Wszystkie styki przebiegu są liczone z tego samego ułożenia, więc żaden zawodnik nie jest pierwszy, a pęd zostaje. Liczy się droga od początku podkroku, a nie samo ułożenie: cienka ręka nie przeskakuje przez cienką nogę; co mimo poprawek przeszło na drugą stronę, kończy podkrok we wspólnej strefie, przesuniętej jako całość. Zastane nałożenie znika powoli i bez nadawania prędkości, a części skrzyżowane z zewnątrz (długie ręce na miejscach startu) nie zderzają się, dopóki całe ciała się nie rozsuną. Skrzydła się nie zderzają: ich kości trzymałyby przeciwnika poza zasięgiem ciosu (E16-05). Kto leży na przeciwniku, nie stoi na platformie: nie wstaje i prawie nie odzyskuje energii (w bijatyce ze skryptu ponad 2 s trwa to rzadziej niż raz na 2 minuty) — do oceny w E18.
- **Zwrot** (`facing.js`, E16-06, D-35). Rysunek ma jeden widok, a drugi to lustrzane odbicie ciała razem z pozą i stawami. Odwraca się tylko ten, kto stoi prosto, gdy przeciwnik jest wyraźnie po drugiej stronie i odbite ciało zmieści się obok niego (`contacts.canTurn`) — inaczej ręce obu by się splotły; przerwa między zwrotami chroni przed migotaniem. Fizyka odbija od razu, ekran pokazuje krótki obrót.
- **Sterowanie.** Gracz wydaje zamiary — stuknięcie z siłą, szarża z miejscem, w którym puścił procę (naciąg liczy się od środka masy zawodnika), obrona wciśnięta albo puszczona. Zamiar to dane bez DOM: tak samo powstaje z myszy, dotyku, bota i wiadomości od gościa; mysz zamienia na zamiary `ui/fight-input.js`, a dwa kciuki na telefonie `ui/fight-pad.js` (D-39) — te same w piaskownicy, u hosta i u gościa. Stuknięcie odpycha zawodnika od palca: kierunek idzie od punktu przez środek masy, więc palec pod stopami podrzuca, a z boku daje sus (E13-01). Impuls rozkłada się wokół najbliższej części ciała (jak w `poke.js`), więc ta część rusza pierwsza, a wszystkie ręce i nogi są przez chwilę „uderzające” (E14-03).
- **Ciosy.** Ranią tylko uderzające ręce i nogi (D-31) — pchnięte stuknięciem albo niesione szarżą — proporcjonalnie do prędkości, z jaką części się zbliżały, najwyżej jeden cios na działanie; głowa i kręgosłup tylko odpychają, a sam dotyk i działanie bez energii nie ranią. Cios daje odrzut od atakującego, ogłuszenie (od siły pełnego stuknięcia) i krótkie zatrzymanie symulacji; blok osłabia obrażenia i odrzut i nie pozwala ogłuszyć, a parowanie odrzuca i ogłusza atakującego (E14-03). Cios da się skorygować wstecz w oknie z ustawień: spóźnione parowanie gościa cofa obrażenia i ogłusza atakującego, a nokaut jest ogłaszany dopiero po tym oknie, więc mecz nie musi go odwoływać (E14-03). Walka ogłasza zdarzenia (`hit`, `parry`, `ko`, `ringout`), z których korzystają dźwięk, ekran i sieć.
- **Bot** (`bot.js`, E16-02). `createBot(mecz, numer, { level, random })` → `{ step() }`, wołane przed każdym `update`; poziomy `easy`, `normal`, `hard` stoją w ustawieniach. Gra tylko zamiarami z K-6 i widzi to, co gracz: ładuje i celuje tyle, ile trwałby gest, a broni się po czasie reakcji. Siłę ruchu bierze z odległości, z zapasem do krawędzi, według drogi stuknięcia i szarży z pomiaru — strojenie sterowania wymaga nowego pomiaru (`bot.test.js` to wykryje). O sile bota decyduje prawie samo tempo; odskakiwanie po każdym ciosie, ładowanie z bliska i celowanie z wyprzedzeniem nie dawały przewagi (pomiar E16-02). Cofa się tylko po rozpęd: gdy przeciwnik stoi przy krawędzi albo gdy kilka ruchów z rzędu nic nie dało — bez tego stał przy bezczynnym graczu do dogrywki (E16-07).
- **Sieć.** Walkę liczy tylko host (D-02). Gość dostaje stan meczu, pozy obu zawodników i zdarzenia, a wysyła zamiary z chwilą pozy, którą widział (`seenAt`). Lustro Zabawy jest 240–310 ms za hostem (pomiar E6-07), więc lustro walki ma własną częstość póz i bufor (na udawanych łączach 70–100 ms za hostem, E17-04; część `siec` testów walki), stuknięcie i szarża działają na ciało z chwili, którą gość widział (`pose-trail.js`: ta sama część ciała i ten sam kierunek co na jego ekranie), a parowanie host ocenia według chwili, którą gość widział — z korektą ciosu wstecz. Tę chwilę ogranicza zmierzonym opóźnieniem (`seen-limit.js`): bez tego zmyślona parowała 95–100% ciosów już po ich zobaczeniu, teraz 0–5%, a naciśnięta na czas nadal 98–100% (na słabym łączu ok. 60%, także bez ograniczenia). Zmienionego programu gościa, który czyta wiadomości, zanim je pokaże, to nie zatrzyma: dla hosta to szybki gracz. Żeby host nie grał szybciej od gościa, jego zamiary czekają tyle, ile trwa droga do gościa i z powrotem, najwyżej 150 ms (`intent-delay.js`, `fairness.maxDelayMs`); bufora lustra to nie wyrównuje, bo dłuższe czekanie byłoby czuć w każdym ruchu. Zerwanie, cisza gościa ponad próg z ustawień i ukryta karta hosta wstrzymują mecz.
- **Tryb pokoju.** Tryb jest cechą pokoju (D-22): wybiera go host, a gość dostaje go w `welcome` (K-2 — źródło prawdy). Sesja gościa ogłasza `welcome` zdarzeniem, a ekran trybu, który powstaje dopiero po nim, podaje rysunek przez `useDrawing` (K-2) — dlatego gość bez znanej podpowiedzi w linku czeka na `welcome` w widoku dołączania `ui/join-ui.js` (E10-03). Kod Pojedynku wczytuje się przez `import()` dopiero przy wejściu w tryb, więc Zabawa nie pobiera ukrytej gry (E10-05): ekran hosta i gościa z podpowiedzią czeka na moduł (`ui/loading-ui.js`), a gość z kodem dostaje ekran po wczytaniu, zwykle już po `connected` — tryb, który coś przy połączeniu robi, czyta jego stan z `connection.state`.
- **Granice.** Dostęp do DOM mają tylko `fight/fight-scene.js`, `modes/` i `ui/`; parametry stoją w `fight/fight-config.js`. Logika ma testy `node --test`, a ruch i walka — testy etapu `tools/fight-stage-tests.mjs` i piaskownicę `dev/fight-sandbox.html`.

## 4. Standardy techniczne

### 4.1 Kod i moduły

- Jeden moduł — jedna odpowiedzialność, w granicach z §3.3. Publiczne API modułu jest małe i jawne.
- Bez efektów ubocznych przy imporcie: moduł nic nie robi, dopóki ktoś nie wywoła jego funkcji. Dostęp do DOM mają tylko `ui/`, `drawing/canvas.js`, `drawing/input.js`, `creature/creature.js` (wejście silnika: scena w kontenerze i atrament `--ink` — K-3), `creature/mirror.js` (lustro u gościa: to samo plus własna pętla klatek), renderer stworka, `modes/` (ekran trybu: pętla klatek, zapis przy ukryciu strony) oraz `app.js` jako punkt wejścia (adres strony, kontener aplikacji, globalne błędy). W Pojedynku — lista w §3.6.
- Logika bez DOM (model rysunku, protokół, parser, fizyka) ma testy jednostkowe w `tests/unit/`.
- Konfiguracja w jednym miejscu: aplikacja w `config/app-config.js`, stworek w `creature/creature-config.js`, pojedynek w `fight/fight-config.js`. Żadnych liczb „z powietrza” rozsianych po kodzie.
- Komentarze po polsku wyjaśniają powód decyzji i nieoczywiste algorytmy; nie powtarzają kodu. Identyfikatory i nazwy plików po angielsku.
- Teksty z ekranu i etykiety dostępności tylko ze słownika przez `t()` (D-33), po angielsku — od E10-02 żadnych napisów wpisanych w kod widoku.
- Błędy trafiają do `utils/logger.js` i nie zalewają konsoli.

### 4.2 Rysowanie i urządzenia mobilne

- Pointer Events zamiast osobnych, rozjeżdżających się ścieżek dla myszy i dotyku.
- `touch-action: none` na obszarze rysowania. Poza tym widok gościa ma `touch-action: pan-x pan-y` na całej stronie, czyli bez powiększania palcami (decyzja użytkownika po teście na telefonie, E3-09). Pozostałe strony zachowują zwykłe gesty.
- Położenie wskaźnika przeliczaj z pikseli CSS na układ logiczny rysunku (K-1); rozdzielczość płótna skaluj przez `devicePixelRatio`.
- `setPointerCapture`, żeby kreska nie urywała się po wyjechaniu poza kartkę.
- Odświeżanie przeciągnięciem w dół i zaznaczanie tekstu blokuj tam, gdzie przeglądarka na to pozwala — i sprawdź to na telefonie, bo sam CSS nie działa wszędzie tak samo.
- Płynność i opóźnienie oceniaj na prawdziwym telefonie (D-08), nie w emulatorze.

### 4.3 Komunikacja

- Format wiadomości (K-2) jest niezależny od PeerJS; reszta aplikacji używa tylko `network/network.js`, a tryby (`modes/`) także sesji i małych pomocników z `network/`.
- Każda wiadomość ma typ i wersję protokołu. Osobne grupy: inicjujące, dane rysowania, polecenia hosta, statusy.
- Punkty wysyłaj paczkami zamiast pojedynczo, ale nie kosztem widocznego opóźnienia rysunku u hosta.
- Obsłuż przepełnienie bufora i przeciążenie (kontrola przepływu w `transport-queue.js`).
- Po połączeniu i ponownym połączeniu gość wysyła pełną migawkę rysunku — host nigdy nie zgaduje brakujących kresek.
- Stan połączenia pokazywany użytkownikowi musi być prawdziwy: wykrywaj zerwanie, nie zakładaj, że połączenie trwa.
- Błąd połączenia rejestruj raz i czytelnie; komunikat mówi użytkownikowi, co może zrobić. Szczegóły (przyczyny z PeerJS, cisza pulsu, utrata serwera) idą do `logger.info` — konsola pokazuje je w trybie diagnostycznym: `debug` w adresie (np. `?room=K7QM&debug`), zapamiętany w karcie.
- Przekaźnik TURN (D-29, od E9-03): darmowy plan ExpressTURN z §3.1 w `APP_CONFIG.network.iceServers`; droga bezpośrednia ma pierwszeństwo. Każdy krok łączenia gościa ma limit i własny komunikat (§1.2), a `?debug` pokazuje w miejscu opisu stanu drogę połączenia („Przekaźnik · UDP”, „Bezpośrednio · UDP”) — odczyt co kilka pulsów, bo ICE potrafi zmienić drogę w trakcie.

### 4.4 Pętla animacji i fizyka

- Jedna pętla `requestAnimationFrame` na scenę; żadnych konkurujących pętli dla tego samego stworka.
- Fizyka liczona stałym krokiem, niezależnie od częstotliwości klatek; renderowanie raz na klatkę.
- Ogranicz skok czasu po powrocie z nieaktywnej karty, żeby symulacja nie eksplodowała.
- Animację da się zatrzymać, wznowić i zniszczyć bez pozostawionych nasłuchiwaczy i pętli.
- W pętli nie twórz nowych obiektów i tablic w każdej klatce.
- Zmiana algorytmu fizyki ma test stabilności (energia nie rośnie, brak drgań w spoczynku) i porównanie przed/po opisane w commicie.

### 4.5 Konfiguracja fizyki

Wszystkie parametry są w `creature-config.js`, pogrupowane: bezwładność i tłumienie · sztywność sprężyn · prędkość i częstotliwość falowania · amplituda ruchu · oddychanie · mruganie (częstotliwość, czas) · oczy (rozmiar, odstęp, zachowanie) · squash & stretch · limity stabilności. Wartości początkowe wynikają z testów; przykładowe liczby nie są prawami fizyki.

## 5. Etapy i zadania

Jeden etap to jedno okno rozmowy. Etapy idą po kolei; następny zaczyna się, gdy poprzedni spełnia warunek „Gotowe, gdy”. Zadania etapu wykonuje się po kolei w tym samym oknie.

Oznaczenia: `[ ]` do zrobienia, `[x]` zrobione i sprawdzone. Gdy kod jest gotowy, a brakuje tylko testu ręcznego użytkownika, zostaw `[ ]` z dopiskiem *(czeka na test)* i wpisz to do „Czeka na użytkownika”.

Każdy etap ma dwa wiersze sterujące. **Model i moc** to zalecenie w postaci `model · moc` (D-19): opus buduje, fable wchodzi tam, gdzie trzeba wymyślić podejście; moc `xhigh` jest podstawą, a `max` tylko na wyraźne życzenie użytkownika. Gdy wynik zadania na `xhigh` jest niewystarczający, powtórz je na `max`, zamiast zaczynać od najwyższej. Model ustawia się poleceniem `/model`, moc poleceniem `/effort`. **Czytaj** wskazuje sekcje do przeczytania przed pracą.

### Etap 0 — Fundament projektu

**Cel:** repozytorium pod kontrolą wersji oraz sprawdzony sposób uruchamiania i testowania, zanim powstanie kod aplikacji. Rozpoznanie jest zakończone: wcześniejszego kodu nie ma (D-04).

**Model i moc:** opus · high — rutynowa konfiguracja; wyższa moc niczego tu nie poprawi.

**Czytaj:** §3.5, §8.

**Zadania**

- [x] **E0-01 Repozytorium** — `git init`, `.gitignore`, pierwszy commit z planem, `CLAUDE.md` i `.claude/` (za zgodą użytkownika). Na początku potwierdź użytkownikowi, że w rozmowie jest briefing z hooka — to test mechanizmu sesji. *Gotowe, gdy:* `git status` jest czyste, a w historii jest jeden commit.
- [x] **E0-02 Uruchamianie i testy** — ustal z użytkownikiem serwer lokalny: Live Server, jeśli już go ma; w przeciwnym razie własny mini-serwer na wbudowanych modułach Node w `tools/dev-server.mjs`. Serwer ma być dostępny także z telefonu w tej samej sieci Wi-Fi. Potwierdź D-16. *Gotowe, gdy:* polecenia są sprawdzone i zapisane w §3.5.

**Gotowe, gdy:** oba zadania są odhaczone.

### Etap 1 — Szkielet aplikacji i interfejs

**Cel:** aplikacja startuje, ma widok hosta i gościa, poprawne płótno i widoczne stany — jeszcze bez rysowania i bez sieci.

**Model i moc:** opus · high — budowa interfejsu według znanych wzorców.

**Czytaj:** §1.2, §3.2, §3.3, §4.1.

**Zadania**

- [x] **E1-01 Punkt wejścia** — `index.html`, `src/app.js`, `styles/base.css`. Strona jako moduł ES, tryb ciemny, układ mobile-first. *Gotowe, gdy:* startuje z serwera lokalnego bez błędów w konsoli.
- [x] **E1-02 Wybór roli** — `src/app.js`, `src/ui/`. Adres z `?room=KOD` otwiera widok gościa; bez parametru jest ekran startowy: „Utwórz pokój” albo wpisanie kodu. *Gotowe, gdy:* oba wejścia prowadzą do właściwego, na razie pustego widoku.
- [x] **E1-03 Widok hosta** — `src/ui/host-ui.js`, `styles/host.css`. Scena na całe okno, panel pokoju (miejsce na kod, link i QR), nieaktywny przycisk OŻYW.
- [x] **E1-04 Widok gościa** — `src/ui/guest-ui.js`, `styles/guest.css`. Kartka do rysowania i pasek statusu; nic nie wychodzi poza ekran telefonu.
- [x] **E1-05 Płótno** — `src/drawing/canvas.js`. Skalowanie do `devicePixelRatio`; zmiana rozmiaru okna i orientacji nie niszczy treści.
- [x] **E1-06 Stany** — `src/ui/status-ui.js`. Widoczne stany: start, oczekiwanie, łączenie, połączono, błąd — na razie przełączane atrapą.

**Testy etapu:** start z serwera lokalnego; brak błędów w konsoli; interfejs mieści się na telefonie i na desktopie; płótno poprawnie reaguje na zmianę rozmiaru okna.

**Gotowe, gdy:** testy etapu mają wynik PASS na komputerze i na telefonie z Androidem.

### Etap 2 — Rysowanie lokalne

**Cel:** płynne rysowanie palcem, myszą i piórem; rysunek jest poprawnym modelem danych, gotowym do wysłania i ożywienia.

**Model i moc:** opus · xhigh — wejście dotykowe ma pułapki, a kontrakt K-1 zostaje na cały projekt.

**Czytaj:** §4.1, §4.2, §3.4 (K-1), D-03, D-14.

**Zadania**

- [x] **E2-01 Model rysunku** — `src/drawing/strokes.js`, `tests/unit/strokes.test.js`. Kreski w logicznym układzie współrzędnych (D-14), opcjonalne pole `role` (D-03), bez zależności od DOM. Ustal proporcje kartki (`APP_CONFIG.sheet`: dopasowane do ekranu gościa, D-14). Model tworzy `app.js` i przekazuje widokowi gościa — w E3 czyta go też sieć. *Gotowe, gdy:* kontrakt K-1 jest zapisany w §3.4, a testy mają wynik PASS.
- [x] **E2-02 Wejście wskaźnika** — `src/drawing/input.js`. Pointer Events: początek, ruch, koniec i anulowanie kreski; `setPointerCapture`; wiele kolejnych kresek.
- [x] **E2-03 Blokada gestów** — style i `input.js`. `touch-action: none` tylko na kartce; brak zaznaczania tekstu, przewijania i odświeżania przeciągnięciem w dół — sprawdzone na telefonie, bez zakładania, że sam CSS wystarczy.
- [x] **E2-04 Wygładzanie** — `src/drawing/smoothing.js` i test jednostkowy. Interpolacja i próbkowanie punktów bez odczuwalnego opóźnienia.
- [x] **E2-05 Cofnij i wyczyść** — przyciski gościa (decyzja użytkownika 2026-12-09): „Cofnij” usuwa ostatnią kreskę (kolejne naciśnięcia — kolejne kreski), „Wyczyść” czyści kartkę i model dopiero po potwierdzeniu w oknie dialogowym (`src/ui/confirm-dialog.js`).

**Testy etapu:** palec i mysz; ruchy szybkie i wolne; wiele kresek; zmiana orientacji; brak przewijania podczas rysowania; końcówka kreski nie ginie po wyjechaniu poza kartkę.

**Gotowe, gdy:** testy etapu mają wynik PASS na telefonie z Androidem i na komputerze.

### Etap 3 — Połączenie host–gość

**Cel:** host stabilnie widzi rysowanie gościa na żywo, a stan połączenia po obu stronach jest prawdziwy i czytelny.

**Model i moc:** opus · xhigh — protokół, ponowne połączenia i przypadki brzegowe sieci; błąd wychodzi tu dopiero na prawdziwych urządzeniach.

**Czytaj:** §1.2, §4.3, §3.4 (K-1, K-2), D-01, D-07, D-11, D-15.

**Zadania**

- [x] **E3-01 Kod pokoju** — `src/network/room-code.js`. Czteroznakowy kod bez mylących znaków; działa też wklejony cały link.
- [x] **E3-02 Protokół** — `src/network/protocol.js`, kontrakt K-2 (§3.4): typ, wersja, `guestId`, pełna migawka rysunku przy każdym połączeniu.
- [x] **E3-03 PeerJS** — `src/network/peer-manager.js`, `src/network/network.js`; źródło biblioteki i sygnalizacja w §3.1. Reszta aplikacji zna tylko API `network.js`; biblioteka ładowana przez `import()` przy tworzeniu pokoju lub dołączaniu (błąd → stan `error`).
- [x] **E3-04 Dołączanie** — `?room=KOD`, walidacja i statusy; błędny kod, zajęty pokój i sieć bez P2P opisane w tabeli §1.2.
- [x] **E3-05 Udostępnianie pokoju** — `src/ui/room-ui.js`. Link, kopiowanie i QR; biblioteka QR przypięta, źródło jak w E3-03.
- [x] **E3-06 Rysunek na żywo** — `src/network/transport-queue.js`. Paczki punktów, kontrola częstotliwości, reakcja na przepełnienie bufora; host rysuje kreski gościa bez widocznego opóźnienia.
- [x] **E3-09 Grubość pióra** — `src/drawing/input.js`, `src/ui/guest-ui.js`, K-1, K-2 (decyzja użytkownika po teście E3-06). Trzy pióra (K-1): grubość względem kartki, zapisana w kresce, więc host widzi ją jak gość. Gość bez powiększania palcami (§4.2). *Gotowe, gdy:* PASS i potwierdzenie użytkownika na telefonie i komputerze.
- [x] **E3-10 Gumka** — `src/drawing/`, `src/ui/guest-ui.js`, K-1 (decyzja użytkownika po teście E3-09). Ściera fragmenty kresek pod palcem (myszą i rysikiem dwa razy mniejsza); „Cofnij” cofa też starcie. Protokół bez zmian. *Gotowe, gdy:* PASS i potwierdzenie użytkownika na telefonie i komputerze.
- [x] **E3-11 Pełny ekran** — `src/ui/guest-ui.js` (decyzja użytkownika po teście E3-10). Przycisk obok kodu pokoju włącza i wyłącza pełny ekran (bez paska adresu); bez wsparcia przeglądarki (iPhone) jest ukryty. *Gotowe, gdy:* PASS i potwierdzenie użytkownika na telefonie.
- [x] **E3-07 Odporność i wdrożenie testowe** — timeouty, rozłączenie, ponowne połączenie, odświeżenie strony, zamknięcie pokoju (uzupełnij tabelę w §1.2). Wdrożenie testowe na darmowy hosting z HTTPS: usługę wybiera użytkownik i sam je wykonuje albo wyraźnie zleca (D-15).
- [x] **E3-08 Testy sieciowe** — policz, w ilu sieciach P2P zawodzi, i zrewiduj D-11 przy warunku D-07; wynik trafia do podsumowania etapu.

**Testy etapu:** dwie karty na jednym komputerze; telefon i komputer w jednej sieci; telefon przez sieć komórkową; błędny kod; zamknięcie karty; utrata sieci; ponowne wejście.

**Gotowe, gdy:** testy etapu mają wynik PASS albo ograniczenie sieci jest opisane w §7.2. Etap 4 zaczyna się dopiero, gdy użytkownik potwierdzi, że ten przepływ jest stabilny.

### Etap 4 — Pierwsze ożywienie stworka

**Cel:** po kliknięciu OŻYW rysunek staje się stabilnie animowaną postacią na ekranie hosta.

**Model i moc:** fable · high — kreatywne podejście: jak z dowolnych kresek zrobić żywą postać i jaką architekturę dać silnikowi.

**Czytaj:** §1.3, §4.4, §4.5, §3.4 (K-1, K-3), D-02, D-03, D-13.

**Zadania**

- [x] **E4-01 API silnika i piaskownica** — `src/creature/creature.js`, `src/creature/creature-config.js`, `dev/sandbox.html`. Publiczne API silnika oraz strona do prób bez sieci: rysujesz myszą, klikasz OŻYW. Silnik dostaje migawkę K-1 (`drawing.snapshot()`), nie żywy model: u hosta gość dalej rysuje i ściera, a tablice modelu zmieniają się w miejscu. *Gotowe, gdy:* kontrakt K-3 jest zapisany w §3.4.
- [x] **E4-02 Parser rysunku** — `src/creature/creature-parser.js`, `tests/unit/creature-parser.test.js`. Wiele niezależnych kresek zamienia na opis postaci: oś ciała, przypisanie kresek, kandydaci na oczy. Bez założenia, że stworek to jedna kreska, ani że kolejność lub liczba kresek coś znaczą: gumka tnie kreski na kawałki (także kropki), a cofnięcie starcia zmienia kolejność.
- [x] **E4-03 Pętla i pierwszy szkielet** — `src/creature/rig.js`, `src/creature/physics/springs.js`. Jedna pętla `requestAnimationFrame`, stały krok fizyki, limit skoku czasu; kręgosłup jako elastyczny łańcuch z przypiętymi punktami rysunku (D-13).
- [x] **E4-04 Renderer** — `src/creature/render/creature-renderer.js`. Rysowanie zdeformowanych kresek na scenie hosta.
- [x] **E4-05 Oczy i ruch spoczynkowy** — `src/creature/animation/blinking.js`. Oczy dodawane, gdy rysunek ich nie zawiera; mruganie; lekki ruch w spoczynku.
- [x] **E4-06 OŻYW u hosta** — podłączenie silnika do widoku hosta: start, zatrzymanie, ponowne ożywienie, odporność na szybkie klikanie. Rozstrzygnij, gdzie stworek stoi: scena hosta leży dziś pod nieprzezroczystą kartką gościa — w ramce kartki albo z kartką chowaną po OŻYW.

**Testy etapu:** rysunek krótki i długi; wiele oddzielnych kresek; bardzo mały i bardzo duży; bez oczu; szybkie klikanie OŻYW; ponowne ożywienie; zatrzymanie i wznowienie; 10 minut animacji bez rozjechania się kształtu.

**Gotowe, gdy:** testy etapu mają wynik PASS, a parametry fizyki są wyłącznie w `creature-config.js`.

### Etap 5 — Jakość fizyki i deformacji

**Cel:** ruch sprawia wrażenie żywego organizmu — bezwładność, sprężystość, oddychanie — bez drgań i bez eksplozji energii.

**Model i moc:** fable · high — kreatywne podejście: algorytmy deformacji, stabilność fizyki i wrażenie żywego ruchu.

**Czytaj:** §1.3, §4.4, §4.5, §3.4 (K-3), D-12, D-13.

**Zadania**

- [x] **E5-01 Analiza pierwszej wersji** — bez kodu produkcyjnego. Oceń ograniczenia oraz spline, fizykę łańcucha i FABRIK na prawdziwych rysunkach; zrewiduj D-12 i D-13 i popraw listę zadań tego etapu.
- [x] **E5-02 Gładka deformacja** — `rig.js`. Ciągła ramka wzdłuż wygładzonego kręgosłupa (interpolacja kierunków segmentów) zamiast skoku pozy na granicach segmentów: dziś punkt odsunięty o d skacze przy węźle o 2·|d|·sin(Δθ/2) — zmierzone w E5-01 do 10% długości osi przy zgięciu 120°, z fałdowaniem tuszu po wewnętrznej stronie łuku. Porównanie przed/po (zasada 8).
- [x] **E5-03 Sprężyny i bezwładność** — `physics/springs.js`. Masa węzła z lokalnej gęstości tuszu (ciężki tułów, lekki ogon) i dynamika spoczynku zależna od proporcji rysunku — dziś każdy stworek faluje identycznie, bo parametry nie zależą od kształtu; tłumienie i naturalne opóźnienie ruchu zostają.
- [x] **E5-04 Stabilizacja** — `physics/constraints.js` i testy jednostkowe. Twardy limit rozciągu segmentów po całkowaniu projekcją w stylu FABRIK — przebiegi przód–tył po łańcuchu z pasmem tolerancji (np. ±15%), żeby zostawić naturalny squash (w E5-01 rozciąg przejściowo 32–127%, na malutkim rysunku 622%); limit prędkości względem długości osi zamiast absolutnego `maxSpeed` (ten sam impuls niszczy geometrię małego stworka); ochrona przed oscylacją.
- [x] **E5-05 Squash & stretch** — `animation/squash-stretch.js`. Reakcja na gwałtowne ruchy.
- [x] **E5-06 Oddychanie** — `animation/breathing.js`. Organiczny ruch w spoczynku.
- [x] **E5-07 Oczy** — lepsze mruganie i podążanie wzrokiem. Z audytu E4: głowę osi wskazuje średnia kandydatów na oczy (plamka przy ogonie może ją przeciągnąć), powieka ściska oko zawsze w pionie świata (przy ukośnej osi mruga pod złym kątem), a dorysowane oczy są w kolorze kresek (na tuszu ciała zlewają się z nim) — popraw tutaj. Z analizy E5-01: u stworka z osią poziomą (widok z boku) oba narysowane oczy leżą po tej samej stronie osi, więc reguła przeciwnych stron je odrzuca i stworek dostaje sztuczne zamiast swoich; na gęstych bazgrołach kandydatów są dziesiątki (38 na 60 kresek) i losowa para zaczyna mrugać.

**Testy etapu:** ruchy gwałtowne i łagodne; długie kończyny; rysunki rzadkie i gęste; dużo niezależnych kresek; brak eksplozji energii; brak drgań w spoczynku; kształt zachowany przy skręcaniu.

**Gotowe, gdy:** testy etapu mają wynik PASS.

### Etap 6 — Zachowania sterowane przez hosta

**Cel:** host przełącza zachowania stworka przyciskami, a nowy tryb dodaje się bez przepisywania silnika.

**Model i moc:** opus · high — budowa na gotowym silniku według kontraktu K-4.

**Czytaj:** §3.4 (K-2, K-3, K-4), §4.3, D-02, D-06.

**Zadania**

- [x] **E6-00 Szturchnięcie** — impuls w punkcie sceny w trybie sprężystym i przesuwającym (D-20; ruchoma kotwica to jedyny moduł piszący `chain.restPose`).
- [x] **E6-01 System zachowań** — `src/creature/animation/behavior-manager.js`: wspólny interfejs, przełączanie, priorytety; falowanie, oddech, grubość ciała i wzrok to pokrętła trybów.
- [x] **E6-02 Odkrywca** — autonomiczne zwiedzanie sceny ruchomą kotwicą z E6-00 (D-20) w jej granicach; przy brzegu ciało nie potrzebuje ściany.
- [x] **E6-03 Podążanie** — stworek idzie za punktem z wejścia `creature.input('point', …)` (K-3 wersja 3) chodem wspólnym z odkrywcą (`walk.js`), wzrokiem na punkcie; kursor i palec w piaskownicy.
- [x] **E6-04 Impreza** — taniec w miejscu w stałym takcie (`behaviors/party.js`): przysiad z akcentem na raz, wychylenie na przemian ze wzrokiem, puls grubości; kotwicy nie rusza. Wspólny limit grubości (K-4), mnożnik 1,45 zmierzony w testach etapu.
- [x] **E6-05 Panel hosta** — przyciski trybów w `host-ui.js` (D-06) z listy silnika; wciśnięty jest tryb ze zdarzenia silnika (K-3 wersja 4), a `app.js` przenosi go na każdego stworka z OŻYW. Panel stoi pod panelem pokoju, poza paskiem OŻYW — także na telefonie w poziomie. Kursor i palec hosta nad polem stworka → `creature.input('point', …)`.
- [x] **E6-06 Stan i lustro stworka u gościa** — D-02: silnik hosta oddaje pozę (K-3), a egzemplarz u gościa rysuje ją na szkielecie i w kadrze hosta. K-2: `creature` (H) — ożywiony, numer, tryb, migawka, szkielet — po OŻYW, zmianie trybu i każdym powitaniu (sesja hosta zgłasza też ponowne przyjęcie tego samego gościa); `pose` (H) z kadrem kilkanaście razy na sekundę, u gościa przez bufor. Gość: stworek w miejscu kartki (migawka niepusta), „Rysuj dalej” wraca do rysunku, kolejne OŻYW po skończonej kresce; zerwanie — lustro zamiera, po powitaniu stan od nowa, bez stworka u hosta — kartka.
- [x] **E6-07 Stery dla gościa** — D-21: przełącznik u hosta, domyślnie steruje host. Po oddaniu sterów gość widzi przyciski trybów i szturchnięcia, a jego stuknięcia i palec idą do hosta (K-2, jednostki rysunku); panel i kursor hosta wtedy nie sterują. Odebranie sterów, rozłączenie, nowy gość: sterowanie znika u gościa, jego punkt przepada.

**Testy etapu:** przełączanie trybów w trakcie ruchu; szybkie wielokrotne przełączanie; opóźnienia sieci; utrata połączenia; zgodność stanu pokazywanego gościowi ze stanem hosta; ręcznie: host i gość na dwóch telefonach w jednym Wi-Fi (P12).

**Gotowe, gdy:** testy etapu mają wynik PASS.

### Etap 7 — Hosting i testy w sieciach

**Cel:** aplikacja działa z docelowego darmowego hostingu przez HTTPS, a połączenie bezpośrednie host–gość jest sprawdzone w prawdziwych sieciach; sieć, która go nie przepuści, kończy się czytelnym komunikatem (bez przekaźnika — E7-01).

**Model i moc:** opus · high — sieć i wdrożenie: rozpoznanie darmowych usług, wybór z użytkownikiem, testy na prawdziwych urządzeniach.

**Czytaj:** §3.1, §6.2, §6.3, §7.2, D-07, D-11, D-15.

**Zadania**

- [x] **E7-00 Logika stworka w sesji bez DOM** — z audytu E6, decyzja użytkownika 2026-12-11: reguły sesji stworka z `app.js` (co i kiedy wysyłać: `creature`, `pose`, `control`; polecenia gościa ze sterami; pompa punktu gościa; stery przy zerwaniu i powitaniu) do modułu bez DOM z wstrzykniętym zegarem i testami `node --test` na atrapie sieci; `app.js` tylko łączy widok i pętlę klatek. Przed E7-01, bo przekaźnik zmieni drogę tych wiadomości. Zachowanie bez zmian — siatką `mirror.json` i `steering.json`; wycofanie: jeden commit.
- [x] **E7-01 Przekaźnik — rozpoznanie i decyzja** — rozpoznanie 2026-12-11 (ruch stworka przez przekaźnik ok. 26–38 MB/h, zmierzony koderem K-2): każda darmowa droga wymaga konta — Cloudflare TURN (1000 GB/mies., hasła krótkotrwałe z własnej funkcji serwerowej, logowanie kontem GitHub), ExpressTURN (1000 GB/mies., tylko port 3478, hasło jawne w kodzie strony), Metered Open Relay (20 GB/mies., klucz jawny), przekaźnik WebSocket na Cloudflare Durable Objects (ok. 17–28 h/dobę, serwer widzi rysunek); własny coturn na Oracle Always Free wymaga karty. Decyzja użytkownika 2026-12-11: bez przekaźnika — HTTPS z GitHub Pages i połączenie bezpośrednie (D-07); przy powrocie do przekaźnika pierwszy kandydat to Cloudflare TURN.
- [x] **E7-02 Hosting docelowy** — darmowy hosting z HTTPS (D-07, D-15): GitHub Pages zostaje (E7-01: bez przekaźnika, więc bez funkcji serwerowych). Polityka cache: moduły i style z jedną wersją wdrożenia w adresie (§3.1, `tools/stamp-assets.mjs`). Adres bez nazwy konta: repozytorium w organizacji `live-creature` (decyzja użytkownika 2026-12-11). Gotowe, gdy wdrożona strona przechodzi `browser-check --url` i pobiera pliki z wersją.
- [x] **E7-03 Testy w sieciach** — P3–P5, P12 i P13 z §6.2 na prawdziwych urządzeniach (wykonuje użytkownik, §6.3). Na telefonach sprawdź też płynność lustra i trafianie stuknięć gościa (audyt E6). Wynik użytkownika 2026-12-11: P4 i P5 PASS — komputer i telefon na danych komórkowych w dwóch różnych sieciach, host raz na komputerze, raz na telefonie; lustro płynne, stuknięcia trafiają. P3 tylko z E4–E5 (to samo Wi-Fi, serwer lokalny). P12 i P13 NOT RUN — decyzja użytkownika: do E19-04.

**Testy etapu:** testy jednostkowe i scenariusze sieciowe w przeglądarce bez regresji; P3–P5, P12 i P13 na prawdziwych urządzeniach.

**Gotowe, gdy:** aplikacja działa z docelowego hostingu przez HTTPS, a P3–P5, P12 i P13 mają wynik z prawdziwych urządzeń (sieć, która nie przepuści połączenia bezpośredniego, to znane ograniczenie z §7.2, nie błąd).

### Etap 8 — Dźwięk i wielkość stworka

**Cel:** dźwięk ożywienia i wyciszenie oraz wielkość stworka zmieniana po OŻYW. Muzyka i taniec odłożone (decyzja użytkownika 2026-12-12, §7.4).

**Model i moc:** opus · high — Web Audio to znany wzorzec, a wielkość stworka zmienia kamera sceny w silniku (K-3), nie fizyka.

**Czytaj:** §3.3, §3.4 (K-3), D-17.

**Zadania**

- [x] **E8-01 Menedżer dźwięku** — `src/audio/audio-manager.js`. Web Audio API; `AudioContext` uruchamiany dopiero po interakcji użytkownika; głośność i wyciszenie. Na starcie potwierdź D-17. Worklety, workery i pliki dźwięku omijają mapę importów (§3.1): wersję wdrożenia dopisz im z `new URL(import.meta.url).search` albo syntezuj na wbudowanych węzłach (audyt E7).
- [x] **E8-02 Dźwięk ożywienia** — krótki efekt, najlepiej syntezowany, bez plików do pobrania; odporny na wielokrotne wyzwolenie. U gościa (D-17) gra przy nowym stworku w lustrze — nowy `number` w wiadomości `creature` — a nie przy stanie z powitania (odbudowa lustra, także z nowym stworkiem ożywionym w czasie zerwania).
- [x] **E8-03 Kontrolki** — decyzja użytkownika (2026-12-12): dźwięk ma tylko przycisk wyciszenia, bez suwaka głośności — u gościa obok przycisku pełnego ekranu, u hosta (bez pełnego ekranu) w nagłówku panelu obok stanu; wyciszenie pamięta karta. Na telefonie brakuje miejsca (E6-07), więc tryby i stery hosta i gościa przechodzą do panelu wysuwanego z lewej: wybór opcji od razu ją wykonuje i zamyka panel. Układ sprawdzony scenariuszami `animate.json` (host) i `steering.json` (gość).
- [x] **E8-05 Wielkość stworka** — decyzja użytkownika (2026-12-12): suwak „Wielkość” w panelu trybów, tylko u hosta (działa też przy sterach u gościa); na telefonie w panelu wysuwanym, który przy przesuwaniu suwaka zostaje otwarty. Zakres (też decyzja użytkownika): od 20% do 150% wielkości z rysunku, a powyżej 100% najwyżej tyle, ile stworek z tego rysunku mieści się w scenie (zależy też od ekranu); 100% to kartka wpisana w scenę, jak dotąd. Wielkość zmienia kamera sceny w silniku (K-3 wersja 7: kadr, granice ślizgu, przeliczanie punktów), a nie fizyka; lustro gościa wpisuje kadr hosta, więc protokół się nie zmienia. Wybrana wielkość przechodzi na kolejne stworki z OŻYW, jak tryb. Kroki: 1) silnik z testami, 2) sesja, panel i scenariusze.

**Testy etapu:** pierwszy dźwięk po interakcji; wyciszenie; brak dźwięku; wielokrotne wyzwolenie efektu; dźwięk u gościa po OŻYW hosta; różnice między urządzeniami; wielkość stworka — suwak, granica dla rysunku i ekranu, lustro gościa, kolejne OŻYW.

**Gotowe, gdy:** testy etapu mają wynik PASS.

### Etap 9 — Połączenie między sieciami

**Cel:** gość dołącza także do hosta otwartego w obcej sieci: gdy połączenie bezpośrednie nie wychodzi, idzie przez darmowy przekaźnik (D-29), a nieudana próba kończy się komunikatem z przyczyną, nie samym „Łączę…”.

**Model i moc:** opus · xhigh — sieć i usługa zewnętrzna: wybór z użytkownikiem, testy w prawdziwych sieciach.

**Czytaj:** §1.2, §3.1, §4.3, §6.2, §6.3, §7.2, D-07, D-11, D-29, R-1.

**Zadania**

- [x] **E9-01 Przyczyna** — z obserwacji użytkownika, bez okna diagnozy (decyzja 2026-12-14): komputer użytkownika jako host łączy się z każdym gościem, dwa telefony na danych komórkowych też, a komputer innej osoby w jej Wi-Fi — z nikim. Hipoteza: §7.2.
- [x] **E9-02 Przekaźnik — usługa i dane logowania** — wybór użytkownika 2026-12-14 (D-29): ExpressTURN, darmowy plan bez karty, port 3478. Konto zakłada użytkownik i podaje adres serwera oraz stałe dane logowania (jawne w kodzie strony, §1.2); funkcji serwerowej nie ma.
- [x] **E9-03 Połączenie przez przekaźnik** — `iceServers` ze STUN i przekaźnikiem ExpressTURN (UDP i TCP na porcie 3478); droga bezpośrednia ma pierwszeństwo. Każdy krok łączenia ma limit czasu i własny komunikat — host, który nie odpowiada, to co innego niż sieć bez drogi — a długie łączenie mówi, na co czeka. `?debug` pokazuje drogę: bezpośrednia albo przekaźnik.
- **Poza kolejką: testy w sieciach** (decyzja użytkownika 2026-12-14 — zrobi je, gdy będzie mógł, a projekt idzie dalej; najpóźniej w E19-04) — P16 (potwierdza E9-01; gdy zawiedzie mimo przekaźnika — wraca diagnoza) na prawdziwych urządzeniach z `?debug` (napis drogi; wykonuje użytkownik, §6.3) i zużycie przekaźnika z jednej sesji w panelu ExpressTURN. Wynik trafia do §7.2, R-1 i wiersza etapu 9 w §7.1. Dwa telefony i inne połączenia: PASS (użytkownik, 2026-12-23).

**Testy etapu:** testy jednostkowe i scenariusze sieciowe bez regresji; scenariusz limitów i komunikatów łączenia; próba z połączeniem wymuszonym przez przekaźnik (`iceTransportPolicy: 'relay'`); P16, P5, P12 i P13 na prawdziwych urządzeniach.

**Gotowe, gdy:** P16 łączy się albo ma nazwaną przyczynę, której przekaźnik nie usuwa, a żadna próba nie kończy się na samym „Łączę…”. P16 — poza kolejką (decyzja użytkownika 2026-12-14).

### Etap 10 — Okno startowe i dwa tryby

**Cel:** okno startowe daje wybór trybu: „Zabawa” (dotychczasowa aplikacja, bez zmian w działaniu) i „Pojedynek” z własnym pokojem i poczekalnią, ukryty publicznie do E19-06; aplikacja mówi po angielsku (D-33).

**Model i moc:** opus · xhigh — przebudowa powłoki aplikacji na znanych wzorcach, z gotową siatką scenariuszy.

**Czytaj:** §1.2, §1.5, §3.3, §3.4 (K-2), §3.5, §3.6, §4.1, D-22, D-33.

**Zadania**

- [x] **E10-01 Zabawa jako moduł** — widoki, rysunek, sesja stworka i dźwięk ożywienia przechodzą z `app.js` do `src/modes/play-mode.js`; w `app.js` zostają trasy, pokój, pamięć karty i dźwięk ekranu, a napis stanu oba tryby biorą z `connectionStatusLabel` (E9-03). Sam refaktoring: działanie bez zmian, siatką są wszystkie scenariusze; wycofanie — osobny commit zadania za zgodą użytkownika.
- [x] **E10-02 Aplikacja po angielsku** — według D-33: napisy z ekranu i etykiety dostępności przechodzą do słownika `src/i18n/en.js`, strona dostaje `lang="en"`. Najpierw lista angielskich napisów do akceptacji użytkownika, potem kod, testy i scenariusze; napisy mieszczą się na telefonie 360 px.
- [x] **E10-03 Tryb pokoju** — według §3.6: host wybiera tryb przy tworzeniu, gość dostaje go w `welcome`, a link niesie podpowiedź, żeby gość od razu widział właściwy ekran. Tryb przetrwa odświeżenie po obu stronach (wpis historii, pamięć karty hosta); nieznany tryb to czytelny komunikat.
- [x] **E10-04 Okno startowe** — kafle Zabawy i Pojedynku, każdy z jednym zdaniem opisu, pod nimi dołączanie kodem; telefon w pionie i w poziomie. Kafel Pojedynku tylko z przełącznikiem (`APP_CONFIG` albo `?duel` w adresie) — bez niego okno działa jak dziś. Przycisk Zabawy zachowuje klasę `.start__create`.
- [x] **E10-05 Poczekalnia Pojedynku** — `src/modes/fight-mode.js`, wczytywany przez `import()` przy wejściu w tryb: widoki hosta i gościa z pokojem (kod, link, QR), stanem połączenia i miejscem na kartkę i arenę; powrót, zerwanie i odświeżenie jak w Zabawie; widoki dopisane do stron testu podstawowego.

**Testy etapu:** scenariusze i testy jednostkowe bez regresji; nowy `tests/browser/modes.json` — kafle, pokój każdego trybu, gość z linku i z kodu trafia do trybu hosta, odświeżenie obu stron, tryb ukryty bez przełącznika.

**Gotowe, gdy:** testy etapu mają wynik PASS, Zabawa działa jak przed etapem, a użytkownik zatwierdził angielskie napisy.

### Etap 11 — Zawodnik: szkielet z części ciała

**Cel:** rysunek z rolami kresek staje się zawodnikiem o szkielecie z osobnych łańcuchów — kręgosłup, głowa, ręce, nogi — i stoi w piaskownicy w pozie z rysunku; jeszcze bez grawitacji.

**Model i moc:** fable · xhigh — zamiana dowolnego rysunku w sensowny szkielet wymaga pomysłu, nie wzorca.

**Czytaj:** §3.4 (K-1, K-2), §3.5, §3.6, D-03, D-24, R-11.

**Zadania**

- [x] **E11-01 Role kresek** — role Pojedynku (`head`, `spine`, `arm`, `leg`, `eye`) i kolory w `config/app-config.js` (`ui/` i `drawing/` nie znają `fight/`); kartka nadaje rolę nowej kresce, a `stroke-start` niesie `role` (K-2). Zabawa bez zmian (D-03).
- [x] **E11-02 Opis zawodnika** — `src/fight/fighter-parts.js` (kreski → części) i `fighter-parser.js` (części → opis), bez DOM, według D-24 i §3.6: kręgosłup od miednicy do szyi, głowy i kończyny w dowolnej liczbie, zaznaczone oczy, masy i promienie z tuszu, skala do areny. Brak części albo część oderwana to czytelny powód odmowy, nie wyjątek; łańcuch ma co najmniej dwa węzły w niezerowej odległości (jeden daje NaN w `skin.js`), z testem. Rysunki testowe: `src/fight/fighter-drawings.js`.
- [x] **E11-03 Skóra wielu łańcuchów** — `src/fight/fighter-skin.js`: tusz każdej części przypięty do jej łańcucha (§3.6): osobna skóra (`createSkin`) na łańcuch, bez zmian w `skin.js`. Zabawa co do bitu jak dotąd — pilnuje tego wzorzec ruchu (skróty póz: spoczynek, odkrywca, szturchnięcia) w `mirror.test.js`.
- [x] **E11-04 Piaskownica zawodnika** — `dev/fight-sandbox.html` i pierwsza wersja `fight-scene.js` (płótno i jeden zawodnik): paleta ról z kreskami w kolorach części, rysunek → zawodnik w pozie z rysunku i „rentgen” (`fighter-xray.js`: stawy i kości w kolorach części); stan dostępny scenariuszom.

**Testy etapu:** jednostkowe parsera i skóry; `tests/browser/fight-sandbox.json` — patyczak dostaje oczekiwane stawy, a tusz zostaje na rysunku; Zabawa bez regresji.

**Gotowe, gdy:** testy etapu mają wynik PASS, a każdy rysunek testowy daje zawodnika albo czytelny powód odmowy.

### Etap 12 — Wspólny silnik: grawitacja, podłoże, równowaga

**Cel:** wspólny silnik z grawitacją i podłożem: zawodnik w piaskownicy stoi, przewraca się i wstaje bez wybuchów, a stworek Zabawy chodzi, skacze i spada (D-32).

**Model i moc:** fable · xhigh — nowy model fizyki; od niego zależy, czy gra będzie dobra.

**Czytaj:** §3.4 (K-3, K-5), §3.5, §3.6, §4.4, D-23, D-32, R-4, R-9, R-13.

**Zadania**

- [x] **E12-01 Ciało we wspólnym silniku** — rozszerzenie `creature/`, `fighter-body.js`, `fight-config.js`: fizyka z §3.6 i szturchnięcie z Zabawy, od początku także dla stworka z jednym łańcuchem (D-32). K-3 dostaje wejście bez DOM krokowane z zewnątrz: scena walki liczy obu zawodników w jednej pętli (§4.4).
- [x] **E12-02 Arena i świat** — `src/fight/arena.js`: platforma i granice wypadnięcia w jednostkach areny; `fight-world.js`: symulacja stałym krokiem (ciało i arena), bez DOM, rysowana przez `fight-scene.js`; arena to geometria, kontakt liczy silnik; nic nie przenika przez platformę przy największej prędkości.
- [x] **E12-03 Równowaga i wstawanie** — postawa pionowa przy kontakcie z podłożem, wiotkie ciało po ogłuszeniu, wstawanie z każdej pozycji w ustalonym czasie (w próbie `noArms` nie wstawał z boku); spoczynek bez drgań i bez pełzania. Strojenie szturchnięcia: głowa i kończyny reagują za mocno (D-32).
- [x] **E12-04 Testy etapu fizyki** — `tools/fight-stage-tests.mjs` na rysunkach z E11: energia nie rośnie, minuta spoczynku bez drgań, upadki z wysokości, wstawanie, brak NaN, koszt kroku dwóch zawodników (także wielorękich) w budżecie klatki telefonu; w piaskownicy zrzut i popchnięcie myszą.
- [x] **E12-05 Zabawa z grawitacją** — stworek na ciele z E12-01 (dawne sprężyny i kotwica zniknęły, nowy wzorzec w `mirror.test.js`); scena z podłogą; szturchnięcia według D-32: rzut łukiem od palca, skok od dołu z limitem energii (mechanizm dla E13-02), „spring” tylko kołysze; lustro, stery i wielkość jak dotąd.
- [x] **E12-06 Zachowania na podłodze** — spoczynek, odkrywca (chód i skoki), podążanie i impreza według D-32; testy etapu ruchu stworka, scenariusze `animate`, `mirror`, `steering`; z oceny użytkownika 2026-12-17: stery gościa z lewej i stworek, który nie zamiera w zasłoniętym oknie hosta (`modes/page-clock.js`).

**Testy etapu:** testy etapu walki i ruchu stworka oraz jednostkowe PASS; piaskownica — zawodnik stoi, spada i wstaje; Zabawa — zmiany tylko z D-32.

**Gotowe, gdy:** testy etapu mają wynik PASS, a użytkownik ocenił zawodnika w piaskownicy i Zabawę z grawitacją.

### Etap 13 — Sterowanie: stuknięcie, szarża, obrona

**Cel:** gracz porusza zawodnikiem w piaskownicy tak jak w grze: stuknięciem z ładowaniem, szarżą z procy i przyciskiem obrony, w granicach energii.

**Model i moc:** fable · xhigh — odczucie sterowania stroi się na żywo; liczy się wyczucie, nie wzorzec.

**Czytaj:** §3.4 (K-3: `poke`, `launch`, `createEnergy`; K-5, K-6), §3.6, §4.2, D-20, D-25, R-10.

**Zadania**

- [x] **E13-01 Stuknięcie z ładowaniem** — `src/fight/controls.js`, bez DOM: zamiar „stuknięcie” (punkt, siła z czasu przytrzymania) daje impuls od miejsca stuknięcia, rozłożony wokół najbliższej części ciała; działa też obok zawodnika, w zasięgu (dziś stuknięcie między stopami odpycha w bok od bliższej nogi, a ma podrzucać); najbliższa kończyna przez chwilę jest „uderzająca”. Tylko własny zawodnik. Odskok zawodnika stroi się w `fight-config.js` (`motion.body`), a nie w grupie wspólnej z Zabawą.
- [x] **E13-02 Energia** — mechanizm skoku Zabawy z E12-05 dla zawodnika: każde działanie kosztuje, a energia wraca z czasem — wolniej w powietrzu, żeby stukaniem nie dało się latać bez końca; bez energii stuknięcie jest słabe, a nie martwe.
- [x] **E13-03 Szarża** — przycisk uzbraja, odciągnięcie od zawodnika i puszczenie wystrzeliwuje całe ciało w przeciwną stronę, z siłą z długości naciągu; duży koszt i przerwa między użyciami; linia celowania.
- [x] **E13-04 Obrona** — krótkie naciśnięcie otwiera okno parowania, przytrzymanie to blok: stan zawodnika (skutki ciosów — E14); blok zabiera energię i ruch, a nietrafione parowanie zostawia przerwę.
- [x] **E13-05 Wejście gracza** — `src/ui/fight-input.js`: mysz i dotyk zamienione na zamiary, jeden moduł dla piaskownicy, hosta i gościa; długie przytrzymanie bez menu przeglądarki (§4.2). W piaskownicy: przyciski „Szarża” i „Obrona” (na komputerze także klawisze), pierścień ładowania, obręcz obrony na zawodniku, pasek energii i przełącznik „jak gość” z udawanym opóźnieniem sieci (wzór: `dev/sandbox.html`), żeby stroić odczucie także z opóźnieniem.

**Testy etapu:** testy jednostkowe sterowania i energii; testy etapu — zasięg skoku w widełkach, brak lotu bez końca, szarża sięga dalej niż stuknięcie; scenariusz piaskownicy myszą i dotykiem.

**Gotowe, gdy:** testy etapu mają wynik PASS, a użytkownik ocenił sterowanie w piaskownicy — także na telefonie.

### Etap 14 — Starcie: dwóch zawodników, ciosy i życie

**Cel:** dwóch zawodników na jednej arenie zderza się i bije: ciosy zabierają życie, obrona działa, a nokaut albo wypadnięcie kończy rundę — lokalnie, na jednym urządzeniu.

**Model i moc:** fable · xhigh — zderzenia dwóch miękkich ciał i uczciwe liczenie ciosów to najtrudniejsza fizyka projektu.

**Czytaj:** §3.4 (K-3: `createBody`, K-5, K-6), §3.5, §3.6, §4.4, D-25, D-26, R-9, R-10.

**Zadania**

- [x] **E14-01 Dwóch zawodników** — świat, jedno płótno i kadr całej areny dla dwóch działają od E12-02; zostaje kolor każdego gracza, oczy, które nie wycinają tuszu drugiego zawodnika, i drugi zawodnik w piaskownicy.
- [x] **E14-02 Kolizje zawodników** — części ciała jako odcinki z promieniem z tuszu; rozdzielanie według mas, bez przenikania i bez wybuchów przy największych prędkościach. Świat prowadzi podkrok obu ciał fazami (K-3 wersja 10), a koła kolizji są dopasowane do tuszu, także na długiej szyi (K-5 wersja 2).
- [x] **E14-03 Ciosy i życie** — `src/fight/hits.js`: obrażenia od uderzającej ręki albo nogi (D-31) z prędkości względnej, mnożniki (trafienie w głowę, szarża), odrzut, ogłuszenie i krótkie zatrzymanie w chwili ciosu; blok osłabia, parowanie odbija i ogłusza atakującego; nokaut (wiotkie ciało) i wypadnięcie; zdarzenia `hit`, `parry`, `ko`, `ringout`. Dotyk bez rozpędu nie rani — także po stuknięciu bez energii. Cios da się skorygować wstecz w oknie z ustawień — dla spóźnionego parowania gościa (§3.6): zamiar `guard` niesie chwilę naciśnięcia (K-6 wersja 3).
- [x] **E14-04 Testy starcia** — testy etapu: pojedynki ze skryptu powtarzalne co do wyniku, obrażenia rosną z prędkością, zamiana stron nie daje przewagi (wynik lustrzany w tolerancji), okno parowania i korekta wstecz działają, 10 minut bijatyki bez wybuchu energii i NaN, koszt w budżecie klatki. W piaskownicy przeciwnik ze skryptu, który sam walczy.

**Testy etapu:** `node tools/fight-stage-tests.mjs` i testy jednostkowe PASS; scenariusz piaskownicy — cios zabiera życie, blok go osłabia, wypadnięcie kończy rundę; Zabawa bez regresji.

**Gotowe, gdy:** testy etapu mają wynik PASS, a użytkownik stoczył próbną walkę w piaskownicy.

### Etap 15 — Kartka zawodnika u hosta i gościa

**Cel:** obaj gracze rysują zawodników w aplikacji paletą części, widzą, jak silnik zrozumiał rysunek, i potwierdzają gotowość.

**Model i moc:** opus · xhigh — interfejs kartki i wymiana rysunków na sprawdzonych modułach.

**Czytaj:** §1.2, §1.5, §3.4 (K-1, K-2), §3.5, §3.6, D-24, D-27, D-34, D-37.

**Zadania**

- [x] **E15-01 Wspólna kartka** — kartka z narzędziami wydzielona z `guest-ui.js` do `src/ui/sheet-ui.js`; Zabawa działa bez zmian.
- [x] **E15-02 Paleta części** — `src/ui/fighter-sheet-ui.js`: paleta z częściami z D-24, blady manekin na pustej kartce, a po podniesieniu palca szkielet i jedna wskazówka naraz („dorysuj głowę”, luźna kreska na czerwono) z `src/fight/fighter-preview.js`; łączy je `fight-mode.js`, bo `ui/` nie zna `fight/`.
- [x] **E15-03 Limit tuszu** — wspólny limit z ustawień i miernik na kartce; przy limicie kartka mówi, dlaczego nie rysuje (w Zabawie limit K-1 działa po cichu — §7.2).
- [x] **E15-04 Rysunek hosta** — host rysuje własnego zawodnika (osobny model i klucz pamięci karty); przeciwnika widać dopiero na arenie (D-37); rysunek, z którego nie powstaje zawodnik, zostaje na kartce z powodem; odświeżenie zachowuje rysunek.
- [x] **E15-05 Gotowość** — K-2 `ready` i stan poczekalni w `src/network/fight-session.js`, bez DOM, z testami na atrapie sieci: „Gotowy” po obu stronach z możliwością cofnięcia, stan przeciwnika („rysuje”, „gotowy”), także po `welcome` i odświeżeniu; rysunek gościa host dostaje dotychczasowym kanałem kresek, ale go nie pokazuje (D-37), a przy „Gotowy” sprawdza jego limit tuszu (`strokeInk`). Gość, którego ekran powstał po `connected` (wejście kodem, §3.6), po podpięciu prosi hosta o stan poczekalni (jak `snapshot-request`) — wiadomości sprzed podpięcia przepadają.
- [x] **E15-06 Oczy w obu trybach** — D-34: narzędzie „oczy” na wspólnej kartce (własne kreską, gotowe stuknięciem, z podglądem) i przypomnienie, gdy rysunek ich nie ma; w Zabawie parser przestaje zgadywać i dorysowywać oczy, a miejsce gotowych dostaje też lustro gościa (K-2, K-3). Testy etapu ruchu stworka, `animate`, `mirror`.
- [x] **E15-07 Tułów** — nieobowiązkowa część „Body” obok kręgosłupa (D-24, K-5), zrobiona przed końcem E15-02.

**Testy etapu:** `tests/browser/fight-drawing.json` (kartka: role i kolory w modelu, limit tuszu, braki części) i `tests/browser/fight-lobby.json` (host i gość w ramkach: dwie kartki, odświeżenie, gotowość); scenariusze Zabawy bez regresji; testy jednostkowe limitu, walidacji i sesji poczekalni.

**Gotowe, gdy:** testy etapu mają wynik PASS.

### Etap 16 — Mecz: rundy, ekran walki, bot i dźwięk

**Cel:** pełny mecz na jednym urządzeniu — odliczanie, rundy do trzech wygranych, paski, dźwięki — rozgrywany z botem.

**Model i moc:** opus · xhigh — znane wzorce, bot to proste reguły.

**Czytaj:** §1.5, §3.6, D-17, D-26, D-28, D-39, D-41.

**Zadania**

- [x] **E16-01 Stan meczu** — `src/fight/match.js`, bez DOM: od gotowości przez rundy do „Jeszcze raz”; po limicie czasu życie obu ubywa samo (K-6, D-26).
- [x] **E16-02 Bot** — `src/fight/bot.js`: te same zamiary co gracz, trzy poziomy, losowość z ziarna; służy też testom (§3.6).
- [x] **E16-08 Sterowanie na telefonie i wzrok** — D-39, D-40: `src/ui/fight-pad.js` daje te same zamiary co mysz, do tego marsz; wielkość postaci i platformy; ocena wygody na telefonie czeka na użytkownika.
- [x] **E16-03 Ekran walki** — `src/ui/fight-ui.js`: arena na cały ekran, paski życia i energii, wynik i napisy rund, odliczanie, przyciski „Szarża” i „Obrona”; telefon trzymany pionowo pokazuje tylko prośbę o obrót (D-36); wyciszenie; wyjście z potwierdzeniem; widok w teście podstawowym.
- [x] **E16-04 Dźwięki walki** — syntezowane (`audio/sounds.js`): stuknięcie, szarża, cios według siły, parowanie, nokaut, odliczanie; limit głosów i wyciszenie jak dotąd.
- [x] **E16-05 Gotowi zawodnicy** — `tools/import-fighter.mjs` zamienia obrazek i mapę części na dane w `src/fight/roster-data.js`, a `roster.js` na opis K-5: `hydra`, `panda` i `dragon`, każdy z własną wielkością (D-35, D-40); części `tail` i `wing`; gotowi są w testach etapu.
- [x] **E16-06 Zwrot i wybór** — zawodnik odwraca się do przeciwnika (§3.6); wybór „gotowy albo własny” dla gracza i bota (`choice-cards.js`, `bot-setup-ui.js`); gotowy omija `canFight`.
- [x] **E16-07 Mecz lokalny** — `bot-fight.js` i `local-match.js`: poczekalnia hosta → „Fight a bot” → wybór → arena (kartka schowana, przychodzący gość czeka do końca meczu) → wynik → „Jeszcze raz”; bot walczy gotowym zawodnikiem albo rysunkiem z `fighter-drawings.js`.

**Testy etapu:** testy jednostkowe meczu i bota; 200 meczów bot kontra bot bez zawieszeń i z czasem w widełkach; `tests/browser/fight-local.json` — pełny mecz hosta z botem (T11).

**Gotowe, gdy:** testy etapu mają wynik PASS, a użytkownik rozegrał mecz z botem.

### Etap 17 — Pojedynek przez sieć

**Cel:** host i gość walczą na dwóch urządzeniach, a opóźnienie, zerwanie i odświeżenie nie psują meczu.

**Model i moc:** opus · xhigh — protokół, opóźnienie i przypadki brzegowe połączenia.

**Czytaj:** §1.2, §3.4 (K-2), §3.5, §3.6, D-02, R-10, R-12.

**Zadania**

- [x] **E17-01 Protokół walki** — K-2, dla gościa: stan meczu i obaj zawodnicy — opis K-5 z samymi przypięciami kresek (`fighter-wire.js`; pełny przekracza limit wiadomości) albo nazwa gotowego, sprawdzana z listą; pozy obu (`sendLatest`) ze stroną (`body.facing()`), chwilą klatki hosta dla bufora i osobno czasem świata dla `seenAt` i zdarzeń, bo czas świata po ciosie staje; zdarzenia walki, zamiary gościa z `seenAt`; walidacja oraz limity rozmiaru i częstości u hosta.
- [x] **E17-02 Sesja pojedynku** — rozszerza poczekalnię z E15-05 (`fight-session.js`, bez DOM; wzór: `creature-session.js`); ekran meczu hosta to wspólna część `local-match.js`, najpierw wydzielona od bota. Mecz nie rusza, dopóki host gra z botem; w trakcie `ready` i rysunek gościa po odświeżeniu nie ruszają zawodnika ani stanu, a gotowość kasuje początek meczu; zamiary gościa sterują tylko jego zawodnikiem; mecz wstrzymują zerwanie, cisza gościa ponad próg z ustawień i ukryta karta hosta (nie: pytanie o wyjście i telefon w pionie), a powitanie wznawia go z pełnym stanem; odświeżenie hosta kończy mecz i wraca obu do kartek.
- [x] **E17-03 Lustro walki** — `fight-mirror.js`: obaj zawodnicy z bufora póz (zmiany strony się nie interpoluje: obrót lustro rysuje samo), arena, paski i efekty ze zdarzeń; gesty i przyciski gościa od razu pokazują ładowanie i celowanie, a skutek przychodzi z hosta.
- [x] **E17-04 Opóźnienie i uczciwość** — pomiar drogi zamiaru gościa; stuknięcia przeliczane śladem ciała (sam środek nie wystarczał, E12-06), a parowanie według chwili, którą gość widział, z korektą ciosu wstecz (E14-03; `seenAt` host porównuje ze zmierzonym opóźnieniem, bo zmyślona chwila sparowałaby każdy cios); częstość póz i bufor lustra dobrane pomiarem, razem z zatorami kanału (R-12); jeśli host zachowuje przewagę — opóźnienie jego zamiarów.
- [x] **E17-05 Wybór zawodnika** — u obu graczy „gotowy albo własny” (D-35): okno z kartami po „Ready” (`fighter-pick.js`) i po przycisku na pustej kartce; wybrany gotowy staje na niej zamiast rysunku, a `ready` niesie jego nazwę.

**Testy etapu:** testy jednostkowe sesji na atrapie sieci; `tests/browser/fight.json` (host i gość w ramkach, z opóźnieniami i zatorami): pełny mecz, zerwanie, odświeżenie, lustro zgodne z hostem; P3 na prawdziwych urządzeniach (użytkownik).

**Gotowe, gdy:** testy etapu mają wynik PASS.

### Etap 18 — Balans, cechy z rysunku i dopracowanie

**Cel:** rysunek ma znaczenie i nie psuje równowagi, walka daje satysfakcję, a tryb jest gotowy do pokazania wszystkim.

**Model i moc:** fable · xhigh — balans i odczucie gry to strojenie z wyczuciem, na danych z botów.

**Czytaj:** §1.5, §3.6, §7.4, D-27, D-28, D-36, D-38.

**Zadania**

- [ ] **E18-01 Cechy z rysunku** — proporcje dają cechy przy wspólnym limicie tuszu: zasięg, masa, siła ciosu, skoczność, a każda rola ma swój bonus (pomysł użytkownika: większa głowa — lepsze widzenie); kartka pokazuje je paskami już w trakcie rysowania. Silnik skaluje każdą postać do wspólnej wielkości, więc mały rysunek ma z tego samego limitu względnie więcej tuszu — cechy mają to wyrównać. Nowe pola K-5 dodaj też w `fighter-wire.js`, `protocol.js` i lustrze, bo inaczej gość ich nie zobaczy.
- [ ] **E18-02 Testy balansu** — turnieje bot kontra bot między typami rysunków (długie ręce, ciężki, mały, bez rąk, wiele głów i kończyn — D-24): udział wygranych w widełkach, a żadna prosta taktyka (ciągły blok, samo stukanie, lot) nie wygrywa stale; strojenie tylko w `fight-config.js`. Życie i krawędź mają się liczyć obie (D-26); wielkość postaci: D-40.
- [ ] **E18-03 Odczucie gry** — plamy tuszu przy trafieniu, wstrząs i zwolnienie przy nokaucie, taniec zwycięzcy; w budżecie klatki telefonu.
- [ ] **E18-04 Urządzenia i sieci** — telefon i komputer, rysowanie w obu orientacjach i walka w poziomie (D-36), telefon jako host; mecz z dwóch różnych sieci na wdrożonej stronie (z `?duel`); na telefonie walka na pełnym ekranie z blokadą poziomu, a gest „Wstecz” od krawędzi pod lewym kciukiem nie kończy pokoju bez pytania (dziś kończy, audyt E16); ukryta karta gościa nie wstrzymuje meczu — czy ma, decyduje użytkownik; lista kroków dla użytkownika i poprawki z jego testów.
- [ ] **E18-05 Zabawa w poziomie** — D-38: na telefonie ekran żywego stworka (scena hosta i lustro gościa) zawsze w poziomie, z prośbą o obrót wydzieloną z ekranu walki (`fight-ui.js`); kartka w obu orientacjach; wielkość stworka w poziomej scenie dobrana na nowo (kamera i suwak „Wielkość”, K-3 wersja 7); scenariusze `animate`, `mirror` i `steering` w nowym układzie.

**Testy etapu:** testy balansu i pozostałe testy etapu PASS; wszystkie scenariusze bez regresji; mecz na prawdziwych urządzeniach (użytkownik).

**Gotowe, gdy:** testy etapu mają wynik PASS, a użytkownik akceptuje grę do publikacji.

### Etap 19 — Optymalizacja i publikacja

**Cel:** aplikacja z oboma trybami publicznie dostępna przez HTTPS, sprawdzona na realnych urządzeniach, z opisanymi ograniczeniami.

**Model i moc:** opus · xhigh — pomiary wskazują, co poprawić; sama publikacja jest prosta.

**Czytaj:** §6.2, §6.3, §7.2, D-07, D-08, D-15.

**Zadania**

- [ ] **E19-01 Pomiary** — `src/utils/performance.js`. Czas klatki oraz liczba i rozmiar wiadomości, w obu trybach. Zmierz też gumkę: każdy jej ruch, który tnie kreskę, wysyła `stroke-remove` i wszystkie punkty kawałków (szacunek: 100–200 KB/s przy długiej kresce). Zmierz też start strony po wygaśnięciu pamięci (10 min, §3.1) na danych komórkowych — moduły sprawdzane piętro po piętrze mogą go wydłużyć; wtedy `stamp-assets` dopisze `<link rel="modulepreload">` z wersją (audyt E7). Zmierz też na telefonie koszt kontekstu dźwięku, który działa od pierwszego gestu do końca ekranu — z nim i bez niego; `suspend()` u gościa wymagałby nowego gestu, bo dźwięk wyzwala tam wiadomość z sieci (D-17, audyt E8).
- [ ] **E19-02 Pętla animacji** — usuń zbędne alokacje wskazane przez pomiary.
- [ ] **E19-03 Urządzenia** — słabszy telefon, obie orientacje, różne rozmiary ekranu.
- [ ] **E19-04 Testy przed publikacją** — pełna lista z §6.2, z różnych lokalizacji i sieci; w tym P12 i P13 (dwa telefony działały u użytkownika 2026-12-23) i P3 przez HTTPS; Pojedynek przez `?duel`.
- [ ] **E19-05 Instrukcja** — `README.md`: krótko dla hosta i gościa, dla obu trybów, ze znanymi ograniczeniami.
- [ ] **E19-06 Odsłonięcie Pojedynku** — po E19-04: kafel „Pojedynek” widoczny dla wszystkich, a przełącznik z E10-04 znika.

**Gotowe, gdy:** aplikacja działa przez HTTPS, a podstawowy scenariusz każdego trybu przechodzi na realnych urządzeniach w różnych sieciach, z udokumentowanymi ograniczeniami.

## 6. Testy

Plan nie prowadzi dziennika testów. Wynik testów etapu trafia jednym zdaniem do podsumowania etapu w §7.1, a nierozwiązany błąd — do §7.2.

### 6.1 Test podstawowy po każdej zmianie

Uruchamiaj punkty dostępne na danym etapie. Testy jednostkowe (`node --test`) uruchamiaj w całości po każdej zmianie logiki. T1–T2 na komputerze i w emulacji telefonu sprawdza `node tools/browser-check.mjs` (§3.5) — to nie zastępuje prawdziwego telefonu. Komplet jednym poleceniem: `node tools/check-all.mjs` po zmianie, a `node tools/check-all.mjs --pelny` na koniec etapu. Po pushu sprawdzenia bez przeglądarki powtarza GitHub (§3.5) — czerwony wynik naprawia się przed dalszą pracą.

| Nr | Sprawdzenie | Od etapu |
|---|---|---|
| T1 | Aplikacja startuje bez błędów składni i importów | 1 |
| T2 | W konsoli nie ma nowych błędów | 1 |
| T3 | Gość rysuje palcem lub myszą | 2 |
| T4 | Strona nie przewija się podczas rysowania | 2 |
| T5 | Host tworzy pokój | 3 |
| T6 | Gość dołącza poprawnym linkiem | 3 |
| T7 | Host widzi prawdziwy stan połączenia | 3 |
| T8 | Host widzi rysunek na żywo | 3 |
| T9 | OŻYW uruchamia animację | 4 |
| T10 | Dotychczasowe zachowania stworka nadal działają | 6 |
| T11 | Pojedynek: mecz z botem dochodzi do końca | 16 |

### 6.2 Testy przed publikacją

| Nr | Test |
|---|---|
| P1 | Telefon z Androidem (Chrome) jako gość |
| P2 | Komputer jako host |
| P3 | Obie strony w jednej sieci Wi-Fi |
| P4 | Gość przez sieć komórkową |
| P5 | Host i gość w dwóch różnych sieciach |
| P6 | Odświeżenie strony gościa i hosta |
| P7 | Rozłączenie i ponowne połączenie |
| P8 | Błędny kod pokoju |
| P9 | Długie rysowanie, wiele kresek |
| P10 | Długa sesja animacji |
| P11 | Brak dźwięku i wyciszenie (od etapu 8) |
| P12 | Dwa telefony: host i gość w jednej sieci Wi-Fi |
| P13 | Dwa telefony na danych komórkowych (gdy droga bezpośrednia nie wyjdzie — przez przekaźnik, E9-03) |
| P14 | Pojedynek: komputer jako host i telefon jako gość w dwóch różnych sieciach, pełny mecz |
| P15 | Pojedynek: dwa telefony |
| P16 | Host otwarty przez inną osobę na jej komputerze w jej sieci; gość z tego samego Wi-Fi i z danych komórkowych (zgłoszenie z 2026-12-13, §7.2) |

iOS/Safari: NOT RUN — brak urządzenia (D-08).

### 6.3 Urządzenia i sieci testowe

- Host: komputer z Windows 10, Chrome lub Edge; w P12–P13 drugi telefon z Androidem.
- Gość: telefon z Androidem, Chrome.
- Sieci: domowe Wi-Fi oraz transmisja danych w telefonie (wymaga wdrożenia z E3-07).
- Testy na telefonie i w sieci komórkowej wykonuje użytkownik. Asystent przygotowuje listę kroków i nie wpisuje PASS za test, którego nie widział.

### 6.4 Audyt etapu

Na koniec każdego etapu, po testach i przed commitem — żeby błędy i ryzyka wyszły, zanim na kodzie powstaną następne etapy. Wynik trafia do rozmowy, nie do osobnego dokumentu.

1. Audyt robi niezależny recenzent: agent `audytor-etapu` (`.claude/agents/`), który ma tylko narzędzia do czytania. Gdy nie ma go na liście agentów, użyj agenta ogólnego z poleceniem „przeczytaj §6.4 planu i zrób audyt, niczego nie zmieniając”.
2. Polecenie dla recenzenta podaje zakres — pliki zmienione w etapie (`git status`, `git diff --stat`) i numery dwóch następnych etapów — ale nie wnioski autora kodu.
3. Kryteria: granice modułów (§3.3), standardy (§4), kontrakty (§3.4); czy kod uniesie zadania następnych etapów i czy ich opis w planie nadal zgadza się z kodem; dane z adresu i z sieci (XSS, walidacja); cykl życia (sprzątanie nasłuchiwaczy, obserwatorów, pętli); telefon (wysokość ekranu, dotyk, przepełnienia); testy logiki bez DOM; martwy kod i komentarze niezgodne z kodem.
4. Odpowiedź: najwyżej 15 ustaleń od najpoważniejszego — waga (BŁĄD: błąd lub naruszenie zasad teraz · RYZYKO: kłopot w następnych etapach · DROBIAZG), plik:linia, konkretny scenariusz porażki, mała poprawka; niepewne oznaczone wprost; na końcu kilka wierszy „sprawdzone i poprawne”.
5. Asystent sprawdza każde ustalenie w kodzie (błąd odtwarza, jeśli się da), poprawia BŁĘDY i tanie RYZYKA, powtarza testy etapu, a ryzyko należące do przyszłego zadania dopisuje jednym zdaniem do tego zadania. Większa przebudowa nie wchodzi „przy okazji” (zasada 7) — trafia do użytkownika jako propozycja.
6. Rewizja planu — po audycie, przed commitem: asystent sprawdza, czy zadania, założenia i kolejność następnych etapów nadal pasują do kodu, wyników testów i audytu oraz uwag użytkownika z tego etapu — także tych spoza zadań, jak zgłoszony błąd. Drobny rozjazd (nazwa pliku, API, zależność zadań) poprawia od razu; zmianę zakresu, kolejności etapów albo decyzji z §2 pokazuje użytkownikowi jako propozycję i wprowadza po zgodzie. Wynik — „plan bez zmian” albo lista zmian — trafia do podsumowania etapu.

## 7. Stan projektu

### 7.1 Status etapów

Jedyna pamięć o zakończonych etapach: status i podsumowanie do dwóch zdań (najwyżej 400 znaków) — co działa i jaki był wynik testów. Wpis powstaje raz, na końcu etapu.

| Etap | Status | Podsumowanie |
|---|---|---|
| 0. Fundament projektu | DONE | Repozytorium (LF, `.gitignore`); `tools/dev-server.mjs` działa przez localhost i adres LAN, `node --test` 4/4 PASS. Dostęp z telefonu działa (Zapora: Node dozwolony w sieci prywatnej). |
| 1. Szkielet aplikacji i interfejs | DONE | Start, widoki hosta i gościa, ostre płótno i stany (atrapa `?demo`) działają; `node --test` 15/15, Edge na komputerze i w emulacji telefonu PASS. Telefon z Androidem: PASS po poprawkach z tego testu („Wstecz” u hosta, układ w poziomie, pas atrapy `?demo`). |
| 2. Rysowanie lokalne | DONE | Rysowanie palcem, myszą i piórem do modelu K-1: kartka dopasowana do ekranu, wygładzanie, blokada gestów, „Cofnij” i „Wyczyść” z potwierdzeniem. `node --test` 70/70, scenariusz `drawing.json` i test podstawowy PASS; telefon z Androidem PASS (poprawki z audytu — w emulacji). |
| 3. Połączenie host–gość | DONE | Pokój z kodem, linkiem i QR; rysunek gościa na żywo (pióra, gumka), puls, samo ponowne łączenie, odświeżenie po obu stronach, zamknięcie pokoju; wdrożenie na GitHub Pages, bez TURN (§7.2). `node --test` 222/222, test podstawowy i 5 scenariuszy PASS; telefon i komputer PASS w testach użytkownika. |
| 4. Pierwsze ożywienie stworka | DONE | OŻYW zamienia rysunek w falującego, mrugającego stworka (oczy z rysunku albo dorysowane): parser → kręgosłup sprężyn → renderer (K-3); u hosta kartka ustępuje stworkowi. `node --test` 263/263, test podstawowy i scenariusze (też E2E) PASS; telefon PASS w lokalnym Wi-Fi. |
| 5. Jakość fizyki i deformacji | DONE | Ruch jak u żywego stworka: gładka deformacja, masy z tuszu, twarde limity geometrii (zgięcie wg obwodu), squash & stretch, oddech, oczy ze źrenicami, powiekami i wzrokiem. `node --test` 353/353, testy etapu 64/64, test podstawowy i 7 scenariuszy PASS; telefon PASS w lokalnym Wi-Fi. |
| 6. Zachowania sterowane przez hosta | DONE | Host przełącza tryby (spoczynek, odkrywca, podążanie, impreza) i szturcha stworka; gość widzi go w lustrze, a z oddanymi sterami sam nim kieruje. `node --test` 497/497, testy etapu 213/213, test podstawowy i 9 scenariuszy PASS; dwa telefony PASS (użytkownik, 2026-12-23). |
| 7. Hosting i testy w sieciach | DONE | Aplikacja działa z https://live-creature.github.io/ z jedną wersją wdrożenia w adresach plików; połączenie bezpośrednie komputer–telefon w dwóch sieciach działa bez przekaźnika. `node --test` 533/533, test podstawowy i 9 scenariuszy PASS; P4–P5 i dwa telefony PASS (użytkownik). |
| 8. Dźwięk i wielkość stworka | DONE | Syntezowany dźwięk ożywienia u hosta i gościa z wyciszeniem, tryby w panelu wysuwanym na telefonie i suwak „Wielkość” (20–150%: kamera sceny, lustro gościa, kolejne OŻYW). `node --test` 569/569, testy etapu 234/234, test podstawowy i 10 scenariuszy PASS; P11 NOT RUN, telefon PASS (użytkownik, 2026-12-23). |
| 9. Połączenie między sieciami | DONE | Połączenie idzie przez darmowy przekaźnik ExpressTURN (UDP, TCP), gdy bezpośrednie nie wychodzi; każdy krok łączenia ma limit i komunikat, `?debug` pokazuje drogę. `node --test` 632/632, testy etapu 234/234, test podstawowy i 12 scenariuszy PASS; dwa telefony i inne połączenia PASS (użytkownik, 2026-12-23), P16 NOT RUN. |
| 10. Okno startowe i dwa tryby | DONE | Okno startowe z kaflami trybów (Pojedynek ukryty, `?duel`), aplikacja po angielsku, tryb pokoju w powitaniu i linku, poczekalnia Pojedynku przez `import()`. `node --test` 646/646, testy etapu 234/234, test podstawowy i 13 scenariuszy PASS (`mirror` po powtórce, §7.2); telefon PASS (użytkownik, 2026-12-23). |
| 11. Zawodnik: szkielet z części ciała | DONE | Rysunek z części ciała daje zawodnika ze szkieletem (K-5) albo powód odmowy; piaskownica z rentgenem. `node --test` 716/716, testy etapu 234/234, test podstawowy i 14 scenariuszy PASS; telefon NOT RUN. |
| 12. Wspólny silnik: grawitacja, podłoże, równowaga | DONE | Wspólny silnik z grawitacją i podłożem: zawodnik stoi, spada i wstaje na arenie w piaskownicy, a stworek Zabawy chodzi, skacze i leci od szturchnięć, także przy zasłoniętym oknie hosta. `node --test` 835/835, testy etapu 274/274 i 58/58, test podstawowy i 14 scenariuszy PASS; telefon PASS (użytkownik, 2026-12-23), ocena zawodnika w piaskownicy czeka. |
| 13. Sterowanie: stuknięcie, szarża, obrona | DONE | Zawodnik w piaskownicy słucha gracza: stuknięcie z ładowaniem, szarża z procy i obrona w granicach energii. `node --test` 872/872, testy etapu 274/274 i 114/114, test podstawowy i 14 scenariuszy PASS; telefon NOT RUN, ocena sterowania czeka. |
| 14. Starcie: dwóch zawodników, ciosy i życie | DONE | Dwóch zawodników zderza się i walczy w piaskownicy: ciosy, blok, parowanie (także spóźnione), nokaut i wypadnięcie; przeciwnik ze skryptu. `node --test` 943/943, testy etapu 274/274 i 245/245, test podstawowy i 14 scenariuszy PASS; próbna walka użytkownika: „dobra droga”; telefon NOT RUN. |
| 15. Kartka zawodnika u hosta i gościa | DONE | Obaj gracze rysują zawodników z części i zgłaszają gotowość; oczy są tylko tam, gdzie je zaznaczą. `node --test` 1000/1000, ruch 274/274, walka 258/258, test podstawowy i 17 scenariuszy PASS; telefon PASS (użytkownik, 2026-12-23). |
| 16. Mecz: rundy, ekran walki, bot i dźwięk | DONE | Host gra pełny mecz z botem, także gotowym zawodnikiem. `node --test` 1069/1069, ruch 274/274, walka 380/381 (FAIL: czworonogi, §7.2), test podstawowy i 18 scenariuszy PASS; telefon PASS (użytkownik, 2026-12-23). |
| 17. Pojedynek przez sieć | DONE | Host i gość grają mecz na dwóch urządzeniach, rysunkiem albo gotowym zawodnikiem; zerwanie i odświeżenie gościa go wstrzymują, a opóźnienie jest wyrównane. `node --test` 1181/1181, ruch 274/274, walka 394/395 (FAIL: czworonogi, §7.2), test podstawowy i 19 scenariuszy PASS; dwa telefony PASS w trakcie E17-04 (użytkownik, 2026-12-23), wersja końcowa NOT RUN. |
| 18. Balans, cechy z rysunku i dopracowanie | TODO | |
| 19. Optymalizacja i publikacja | TODO | |

Statusy: `TODO`, `IN PROGRESS`, `BLOCKED`, `DONE`.

### 7.2 Znane problemy

Tylko problemy otwarte. Rozwiązany problem usuwa się z tabeli.

| Problem | Priorytet | Jak odtworzyć |
|---|---|---|
| Połączenie z hostem na cudzym komputerze. Zgłoszenie użytkownika 2026-12-13, uściślone 2026-12-14 (E9-01): gdy hosta otwiera inna osoba na swoim komputerze w swoim Wi-Fi, gość nie dołącza ani z tego samego Wi-Fi, ani z danych komórkowych i widzi długie „Łączę…” (do E9-03 „Sieć blokuje połączenie” przychodziło dopiero po 20 s limitu otwarcia); z komputerem użytkownika (sieć prywatna, Node dozwolony w Zaporze — E0) łączy się każdy gość, dwa telefony na danych komórkowych też. Hipoteza: zapora Windows w profilu sieci publicznej albo router hosta odrzuca przychodzące pakiety połączenia bezpośredniego, a przekaźnik to omija (potwierdzenie: P16). Od E9-03 takie połączenie idzie przez przekaźnik (D-29; w teście z wymuszonym przekaźnikiem — UDP i TCP — łączy się w ok. 1,4 s), a gość widzi, na co czeka; P16 na prawdziwych urządzeniach czeka poza kolejką (decyzja użytkownika 2026-12-14, etap 9). Znane ograniczenie: sieć, która blokuje też port przekaźnika 3478 (część sieci firmowych i szkolnych), nie połączy się — gość widzi „Sieć blokuje połączenie”. Działa: jedno Wi-Fi oraz telefon na danych komórkowych z komputerem w domowym Wi-Fi użytkownika (E7-03) | wysoka | P16: host na komputerze innej osoby w jej Wi-Fi, gość z tego samego Wi-Fi albo z danych komórkowych; ograniczenie: gość albo host w sieci blokującej port przekaźnika 3478 (np. firmowej) |
| Zawodnik na czterech nogach z głową przed nogami prawie nie rani od przodu: głowa tylko odpycha (D-31), a nogi nie sięgają. Dwa narysowane smoki na siebie to seria remisów: cztery z ośmiu takich meczów trwały 10–13 minut (do 10 rund, 5 remisów); wszystkie inne pary kończą najpóźniej po 95 s. Bot takim rysunkiem nie pokonuje też bezczynnego gracza przed dogrywką, więc w grze nim nie walczy. Gotowy `dragon` radzi sobie. Do decyzji użytkownika (E18-02): głowa takiej postaci zadaje ciosy (zmiana D-31) albo reguła na powtarzające się remisy (zmiana D-26) | średnia | `node tools/fight-stage-tests.mjs mecze` — „200 meczów” ma FAIL przez te mecze (limit 400 s) |
| Trudność bota jest nastrojona tylko meczami bot kontra bot: mocniejszy poziom wygrywa 72–85% meczów. Czy „Easy”, „Normal” i „Hard” pasują do ludzi, nie wiadomo; ocena na większej próbie graczy (decyzja użytkownika 2026-12-23), E18-02 | średnia | mecz z botem na trzech poziomach |
| Klatka zderzenia dwóch zawodników po 25 części (limit `parts.maxParts`) kosztuje na komputerze 2,0–2,4 ms, bo na mniejszej arenie (D-40) stykają się w ok. 200 miejscach naraz; limit testu to teraz 2,5 ms zamiast 2. Zwykłe postacie mieszczą się w dawnym. Koszt na słabym telefonie nieznany — E19 | niska | `node tools/fight-stage-tests.mjs koszt`, postać `wieleKonczyn` |
| Rysunek niewydłużony zawsze dostaje oś pionową z głową u góry — także zwierzę z boku o bardzo długich nogach: faluje wtedy jak stworek stojący (oczy zostają poprawne), a w marszu (odkrywca) długi ogon daleko od osi chwieje się do ok. 20% osi | niska | czworonóg z boku z nogami dłuższymi niż ok. 240 j. (wydłużoność tuszu poniżej 1,25); rysunek `czworonog` w `tools/creature-stage-tests.mjs` |
| Po osiągnięciu limitu rysunku (1000 kresek albo 20 000 punktów) kartka po cichu przestaje przyjmować kreski, bez komunikatu | niska | zamalowywać dużą powierzchnię: limit punktów to ok. 40 000 px kreski przy odstępie punktów 2 px |
| Stworek stuknięty w trybie „wraca” tuż przy tym brzegu cienkiej kreski, który jest bliżej środka stworka, czasem prawie nie drgnie: dwie wskazówki kierunku (`aim.js`) się znoszą (pomiar E15-06: pas ok. 4 px, odskok 3–10 px zamiast 25–45) | niska | stworek z jednej pochyłej kreski, stuknięcie w dolną część przy jej lewym brzegu |

### 7.3 Ryzyka

| ID | Ryzyko | Waga | Jak ograniczamy |
|---|---|---|---|
| R-1 | Część sieci i komputerów (restrykcyjny NAT, firewall, zapora Windows hosta) blokuje P2P, a płatny TURN jest wykluczony (D-07) | wysoka | czytelny komunikat dla każdego kroku łączenia (E3-04, E9-03); darmowy przekaźnik ExpressTURN na koncie użytkownika od E9-03 (D-29; rozpoznanie E7-01, przyczyna E9-01 — potwierdzenie P16 poza kolejką, §7.2) |
| R-2 | Dowolnych kresek nie da się pewnie zamienić w sensowny szkielet | wysoka | wspólny szkielet niewymagający rozpoznania części (D-13); piaskownica do szybkich prób (E4-01) |
| R-3 | Publiczny serwer sygnalizacji PeerJS bywa wolny lub niedostępny | średnia | timeouty, prawdziwe statusy i ponowna rejestracja pokoju (E3-07); własne API sieci pozwala wymienić technologię (D-11) |
| R-4 | Niestabilna fizyka: eksplozja energii, drgania w spoczynku | średnia | stały krok, limity, testy stabilności (E4-03, E5-04) |
| R-5 | Biblioteki zewnętrzne (PeerJS, QR) zmieniają wersję albo znikają | niska | obie to przypięte kopie w repozytorium, bez CDN (E3-03, E3-05, §3.1); nowa wersja tylko świadomą decyzją |
| R-6 | iOS/Safari nie jest testowany (D-08) | średnia | opisać jako ograniczenie; nie obiecywać działania |
| R-7 | Czteroznakowy kod to nie zabezpieczenie; możliwe kolizje identyfikatorów na publicznym serwerze | niska | jeden gość na pokój, ponowne losowanie zajętego kodu (E3-01, E3-03); dodatkowych środków nie ma — uzasadnienie w §1.2 (E3-04) |
| R-8 | Plan rozjeżdża się z kodem albo puchnie od dopisków | średnia | postęp wynika z pól wyboru, nie z opisów; kontrola `--sprawdz` pilnuje spójności i zwięzłości; briefing ostrzega o plikach nowszych niż plan; testy w `node --test` pilnują planu, struktury repozytorium i odcisków systemu pracy (§3.5, §8.3) |
| R-9 | Fizyka zawodnika z grawitacją — stanie, upadki, zderzenia dwóch ciał — okaże się niestabilna albo „drewniana” | wysoka | najpierw piaskownica i testy etapu (E12–E14), dopiero potem interfejs i sieć; wspólny silnik zaczyna od sprawdzonej reakcji na szturchnięcie z Zabawy; wariant pozycyjny w zapasie (§3.6) |
| R-10 | Opóźnienie sieci daje hostowi przewagę: lustro Zabawy jest 240–310 ms za hostem (pomiar E6-07) | wysoka | własna częstość póz i bufor lustra walki, stuknięcia przeliczane śladem ciała (`seenAt`), parowanie oceniane wstecz z chwilą sprawdzaną pomiarem opóźnienia, strojenie sterowania z udawanym opóźnieniem już w E13, pomiar i w razie potrzeby opóźnienie zamiarów hosta (E17-04) |
| R-11 | Z oznaczonego rysunku nie powstaje sensowny zawodnik (brak części, kończyna daleko od ciała) | średnia | czytelny powód odmowy, podgląd szkieletu i manekin na kartce (E11, E15) |
| R-12 | Jeden uporządkowany kanał danych: zgubiony pakiet wstrzymuje kolejne pozy i zamiary do retransmisji, a zerwanie widać dopiero po 10 s ciszy | średnia | mecz wstrzymują cisza gościa ponad próg z ustawień i ukryta karta hosta (E17-02); nadmiar działań, które po zatorze doszły naraz, odrzuca `intent-gate.js` (E17-01); gdy gość nie potwierdza doręczenia, host nie dosyła póz (E17-04). Osobny kanał póz bez retransmisji na razie niepotrzebny: w pomiarze na udawanych łączach dobrym nic nie zmienia, a na słabym (3% strat) skraca opóźnienie obrazu z ok. 0,38 do 0,16 s — wrócić do niego, jeśli walka na prawdziwym telefonie się zacina |
| R-13 | Przebudowa Zabawy na wspólne ciało gubi to, co użytkownik w niej ceni (szturchnięcie, deformacja) | średnia | jeden silnik i te same testy dla obu trybów; ocena użytkownika w E12-05 i E12-06; do przełączenia Zabawy pilnuje wzorzec ruchu, a wycofanie to powrót do dotychczasowych modułów |

### 7.4 Pomysły poza zakresem

Nowy pomysł trafia tutaj jednym wierszem, a nie do kodu. Do realizacji przechodzi dopiero jako zadanie w §5, po decyzji użytkownika.

- Wielu gości w pokoju: każdy ze swoim stworkiem albo wspólny rysunek.
- Zapis stworka u hosta albo galeria.
- Suwaki parametrów fizyki na żywo w panelu hosta.
- Kolory pędzla (grubość — E3-09).
- Pęcznienie kreski przy oddechu: stworek narysowany jedną kreską wzdłuż osi nie oddycha widocznie, bo oddech skaluje odsunięcie tuszu od osi (E5-06).
- Własna bezwładność kończyn: kreski daleko od osi (nogi, ręce, uszy) spóźniają się i dobijają za ciałem, zamiast ruszać się sztywno z kręgosłupem.
- Kierunek osi i głowa wskazywane przez wybrane oczy także w rysunku niewydłużonym (dziś taki rysunek zawsze stoi pionowo — §7.2).
- Muzyka i taniec (dawne E8-04, odłożone 2026-12-12): skąd muzyka (D-07); taniec w takt także w lustrze gościa, które pokazuje go z opóźnieniem bufora póz (D-17); fazę taktu brać z zegara audio jako wejście trybu, bo `rig.time()` staje przy zatrzymaniu i gubi czas przy długich klatkach (audyt E5); takt podawać przez nową metodę wejścia sesji stworka, ponawianą na każdym nowym stworku z OŻYW jak tryb (audyt E7); menedżer dźwięku gra dziś tylko krótkie głosy — wyciszony nie tworzy głosu, każdy liczy się do `maxVoices` i ma szczyt 1/`maxVoices`, a zegara nie podaje — więc muzyka potrzebuje osobnej szyny poza limitem głosów, wyciszenia samym wzmocnieniem, odczytu zegara audio (`currentTime`, `outputLatency`) i opóźnienia lustra w K-3 (audyt E8).
- Pojedynek: tajne rysowanie i ekran „kontra” — odsłonięcie obu zawodników tuż przed walką.
- Pojedynek: powtórka nokautu w zwolnionym tempie (pozy z bufora) i statystyki po meczu.
- Pojedynek: rewanż z poprawką rysunku w tym samym pokoju.
- Pojedynek: walka na broń dorysowaną przez gracza (zasięg i ciężar z rysunku) albo przedmioty na arenie — wtedy rani tylko broń (D-31).
- Pojedynek: tryb dla jednego gracza — kolejni przeciwnicy-boty, coraz trudniejsi, z gotowych zawodników (D-35).
- Pojedynek: inne platformy (decyzja użytkownika 2026-12-22: będą; do rozpisania na zadanie w rewizji planu — dane areny stoją w ustawieniach, więc świat i kamera przyjmą inne wymiary, ale jedną platformę); arena kurcząca się w dogrywce; przegrany rundy dorysowuje przeszkodę na następną.
- Pojedynek: ogon jako osobna część i zawodnik bez rąk i nóg (wąż); chodzenie na nogach do wskazanego punktu.
- Pojedynek: obrażenia widoczne na rysunku (blednące kreski, nokaut rozsypuje zawodnika na kreski); wibracja telefonu przy trafieniu.
- Wersja polska i wybór języka (D-33): drugi słownik w `src/i18n/` i przełącznik na oknie startowym.
- Zmiana trybu w pokoju bez nowego linku; zawodnik z częściami ciała także w Zabawie; turniej (wymaga wielu gości).

## 8. Mechanizm sesji

Instrukcja dla użytkownika. Asystent zagląda tutaj tylko wtedy, gdy mechanizm wymaga naprawy.

### 8.1 Jak to działa

1. Jedno okno rozmowy realizuje jeden etap. Przy starcie okna w tym folderze — także po `/clear`, po wznowieniu i po kompaktowaniu — Claude Code uruchamia hook `SessionStart` zapisany w `.claude/settings.json`.
2. Hook woła `node .claude/hooks/session-briefing.mjs`. Skrypt czyta ten plik i składa briefing: sekcję 0, sekcję aktywnego etapu i mapę numerów wierszy. Sam dolicza postęp etapu, pierwsze niezrobione zadanie, zalecany model i moc oraz podsumowanie poprzedniego etapu.
3. Każde okno dostaje więc te same zasady i ten sam przebieg pracy; różni się tylko etapem. Pracę zaczyna zwykły tekst wklejany przez użytkownika (§8.2) — celowo nie polecenie ze slashem, bo panel VS Code nie pokazał polecenia projektu. Skilli ani innych hooków projekt nie ma i nie potrzebuje: drugi opis „jak pracować” byłby drugim źródłem prawdy. Jedyny dodatek to agent `audytor-etapu` (`.claude/agents/`) do audytu na koniec etapu: ma tylko narzędzia do czytania, a zakres i kryteria bierze z §6.4.
4. Hook nie przełącza modelu sam — hook startowy nie ma takiej możliwości. Pokazuje zalecenie na starcie okna i zgłasza, gdy okno działa na innym modelu. Model zmienia się poleceniem `/model`, moc poleceniem `/effort`; mocy hook nie widzi, więc jej nie sprawdza. Nowe okno startuje domyślnie na mocy xhigh — ustawia to `effortLevel` w `.claude/settings.json` (D-19).
5. Claude Code przyjmuje z hooka najwyżej 10 000 znaków, dlatego skrypt pilnuje rozmiaru, a resztę planu asystent doczytuje punktowo.

Skrypt tylko czyta pliki w folderze projektu: niczego nie zapisuje, nie uruchamia innych programów i nie łączy się z siecią.

### 8.2 Jak pracować

Nowy etap — nowe okno i jedno wklejone polecenie, zawsze to samo:

```text
START ETAPU — Live Creature. Wykonaj listę „Start” z sekcji 0.3 briefingu sesji. Jeśli w tej rozmowie nie ma bloku „LIVE CREATURE — BRIEFING SESJI”, najpierw uruchom: node .claude/hooks/session-briefing.mjs --podglad i potraktuj wynik jako briefing.
```

- Polecenie działa niezależnie od tego, czy hook wczytał briefing: w razie potrzeby asystent wczytuje go skryptem.
- Asystent zaczyna odpowiedź od wiersza stanu (numer i nazwa etapu, postęp, pierwsze zadanie, zalecany model i moc, źródło briefingu), więc od razu widać, co startuje. Przy innym modelu niż zalecany pyta, czy kontynuować — wtedy przełącz model i potwierdź.
- Po każdym zadaniu (albo kroku dużego zadania) asystent się zatrzymuje i podaje wynik. „dalej” zaczyna następne — także przyjmuje zaproponowany podział zadania na kroki; zmiany podziału napisz zwykłym tekstem.
- Na koniec etapu asystent robi audyt i rewizję planu następnych etapów (§6.4), poprawia potwierdzone błędy i dopiero wtedy pyta o commit; po pushu sprawdza wynik testów na GitHubie.
- Etap przerwany w połowie: nowe okno i to samo polecenie — odhaczone zadania mówią, gdzie stanęła praca.
- Inny etap niż aktywny: dopisz numer zaraz po słowach „START ETAPU”, np. „START ETAPU 3 — Live Creature. …”; asystent najpierw zapyta, czy na pewno zmienić kolejność.
- Wynik testu ręcznego: „testy etapu 2 przeszły na telefonie”.
- Zmiana planu bez kodowania: „zmieniam decyzję D-06: …” albo „dopisz pomysł: …”.

### 8.3 Co zmienia się w planie

W trakcie pracy zmieniają się tylko pola wyboru zadań, „Stan bieżący” i wiersz etapu w §7.1. Decyzje, kontrakty i otwarte problemy — wyłącznie wtedy, gdy naprawdę się zmieniły. Nie ma dziennika sesji ani dziennika testów; historia jest w commitach. Kontrola `--sprawdz` odrzuca podsumowanie etapu dłuższe niż 400 znaków i ostrzega, gdy plan przekracza 1200 wierszy; rozmiaru briefingu pilnuje dla etapu aktywnego i następnych — zakończony już nie wystartuje.

System pracy — sekcja 0 bez „Stanu bieżącego”, §6.4, §8, folder `.claude/`, `CLAUDE.md` oraz strażnicy (`tools/system-lock.mjs`, przepływ testów `.github/workflows/tests.yml` i testy planu, skryptu briefingu, odcisków i struktury) — zmienia się tylko za zgodą użytkownika (zasada 13). Pilnują tego trzy warstwy. Reguły `ask` w `.claude/settings.json` każą potwierdzić każdą edycję w `.claude/`, `.github/` i `CLAUDE.md`, także w trybie automatycznym. Test odcisków (`tests/unit/system-lock.test.js`) oblewa `node --test`, gdy cokolwiek z systemu pracy różni się od stanu zatwierdzonego w `.claude/system-lock.json` — także po zmianie zrobionej skryptem, której reguła nie widzi. Trzecia warstwa działa poza komputerem: po każdym pushu GitHub uruchamia te same testy (§3.5), więc niezatwierdzona zmiana daje tam czerwony wynik, a zatwierdzoną wypisuje podsumowanie przebiegu. To samo zdanie — czy system pracy zmienił się od ostatniego commita — kończy tabelę `check-all` (`node tools/system-lock.mjs --od`), żeby użytkownik widział je przed zgodą na commit. Przyjęcie zmiany: asystent ją opisuje, użytkownik się zgadza, a asystent zapisuje w pliku odcisków wynik `node tools/system-lock.mjs --pokaz` — ten zapis też wymaga kliknięcia zgody.

### 8.4 Pliki, podgląd, naprawa

| Plik | Rola |
|---|---|
| `plan_pracy_live_creature.md` | treść briefingu: sekcja 0 między znacznikami `BRIEFING:START` i `BRIEFING:END` oraz sekcje `### Etap N` |
| `.claude/settings.json` | rejestruje hook `SessionStart` |
| `.claude/hooks/session-briefing.mjs` | składa briefing, pilnuje limitu, sprawdza spójność i zwięzłość planu |
| `.claude/agents/audytor-etapu.md` | agent audytu na koniec etapu: tylko odczyt, kryteria w §6.4 |
| `.claude/system-lock.json` | zatwierdzone odciski systemu pracy (§8.3) |
| `tools/system-lock.mjs` | liczy odciski i pokazuje, co różni się od zatwierdzonych; `--od` — co zmieniło się od wskazanego commita |
| `.github/workflows/tests.yml` | testy bez przeglądarki po każdym pushu i zdanie o zmianach systemu pracy (§3.5) |
| `CLAUDE.md` | awaryjny wskaźnik: gdy hook nie zadziała, każe przeczytać sekcję 0 i powiedzieć o tym użytkownikowi |

- Podgląd tego, co dostaje okno rozmowy: `node .claude/hooks/session-briefing.mjs --podglad` (dla innego etapu dodaj `--etap 3`).
- Kontrola planu: `node .claude/hooks/session-briefing.mjs --sprawdz`.
- W planie muszą zostać nienaruszone: oba znaczniki briefingu, wiersz „Aktywny etap” z samą liczbą, nagłówki `### Etap N — nazwa`, wiersze `**Model i moc:** model · moc`, wiersze zadań zaczynające się od pola wyboru i pogrubionego identyfikatora `E#-##` oraz tabela w §7.1.
- Briefing się nie pojawia: sprawdź `/hooks` w Claude Code (hook powinien być na liście), czy folder jest zaufany i czy `node` działa w terminalu. Zmiana w `.claude/settings.json` działa od następnego okna. Praca nie staje: polecenie startowe z §8.2 wczytuje wtedy briefing skryptem.
- Hook zgłasza, że nie znajduje skryptu: w `.claude/settings.json` usuń wiersz `"args"`, a jako `"command"` wpisz `node \"$CLAUDE_PROJECT_DIR/.claude/hooks/session-briefing.mjs\"` — to postać uruchamiana przez powłokę zamiast bezpośredniej.
- Wyłączenie mechanizmu: usuń blok `SessionStart` z `.claude/settings.json`.
