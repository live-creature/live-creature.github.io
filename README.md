# Live Creature

Rysujesz na telefonie, a rysunek ożywa na dużym ekranie. Gra działa w przeglądarce, na stronie
<https://live-creature.github.io/>: niczego się nie instaluje, nie zakłada konta i nic się nie płaci.

Napisy w grze są po angielsku. W tej instrukcji są **pogrubione** i podane tak, jak widać je na ekranie.

## Jak zagrać razem

1. **Host** otwiera stronę, najlepiej na komputerze, i wybiera tryb: **Play** (stworek) albo **Duel** (walka).
2. **Gość** skanuje telefonem kod QR z ekranu hosta. Może też otworzyć link, który host wysłał mu przyciskiem **Copy**,
   albo na stronie gry wpisać czteroznakowy kod i nacisnąć **Join**.
3. W **Play** rysuje gość: może zacząć, gdy host zobaczy **Guest connected**. W **Duel** rysują obaj, a host może zacząć
   od razu.

Pokój przyjmuje jednego gościa i istnieje, dopóki host ma otwartą kartę z grą. Po zerwaniu połączenia gość łączy się
ponownie sam, a rysunek zostaje.

## Play: żywy stworek

- Gość rysuje stworka. **Draw eyes** służy do rysowania własnych oczu, a **Googly eyes** wstawia gotowe.
- Host naciska **BRING TO LIFE** i stworek ożywa na obu ekranach. Na telefonie widać go po obróceniu ekranu w poziomie.
- Kliknięcie szturcha stworka. **Behavior** zmienia zachowanie, **Size** wielkość, a **Controls** oddaje sterowanie
  gościowi.
- **Keep drawing** wraca do kartki. Zmieniony rysunek ożywa po kolejnym **BRING TO LIFE**.

## Duel: walka jeden na jednego

Każdy rysuje własnego zawodnika z części ciała. Wystarczy kręgosłup (**Spine**), głowa (**Head**) i jedna ręka (**Arm**)
albo noga (**Leg**). Tusz (**Ink**) jest ograniczony, a paski pokazują, jakie cechy daje rysunek. Kto nie chce rysować,
wybiera gotowego zawodnika: **Or pick a ready-made fighter**.

Gdy obaj nacisną **Ready**, zaczyna się mecz do trzech wygranych rund. Rundę wygrywa ten, kto odbierze przeciwnikowi całe
życie albo zrzuci go z areny. Po 60 sekundach zaczyna się **Overtime!** i życie ubywa obu. Bez drugiej osoby można zagrać
z komputerem: **Fight a bot**.

| Ruch | Komputer | Telefon, trzymany poziomo |
|---|---|---|
| Chodzenie | tylko odskokami | lewy kciuk: drążek |
| Skok | kliknięcie obok zawodnika: odskakuje od kursora | **Jump**, w stronę wychylenia drążka |
| Szarża | przytrzymanie klawisza S, odciągnięcie kursora od zawodnika i puszczenie | **Dash**, a bez drążka prosto na przeciwnika |
| Obrona | przytrzymanie **Guard** albo klawisza D | przytrzymanie **Guard** |

Im dłużej trzymasz skok, tym jest mocniejszy. Szarża na telefonie działa tak samo, a na komputerze liczy się, jak daleko
odciągniesz kursor. Ruchy kosztują energię: to pasek pod życiem.
Obrona naciśnięta tuż przed ciosem odbija go i ogłusza przeciwnika.

## Znane ograniczenia

- Gra była sprawdzana na komputerach z Windows i telefonach z Androidem, w przeglądarkach Chrome i Edge. iPhone'y i iPady
  nie były sprawdzane.
- Jeden pokój to jeden host i jeden gość.
- Obie strony łączą się bezpośrednio, a gdy sieć na to nie pozwala, przez darmowy przekaźnik. Niektóre sieci, na przykład
  firmowe, blokują jedno i drugie. Pomaga zmiana sieci, na przykład na dane komórkowe.
- Poza Chrome i Edge gest „Wstecz” na telefonie zamyka walkę bez pytania.
- Po odświeżeniu strony hosta trwający mecz się kończy, a obaj wracają do swoich rysunków.
- Rysunki nie są nigdzie zapisywane. Znikają po zamknięciu karty.

## Dla testerów

Dopisz `?debug` do adresu strony głównej: <https://live-creature.github.io/?debug>. Na dole pojawi się pasek z liczbą klatek
na sekundę, czasem pracy gry i ruchem w sieci. Stuknięcie w pasek kopiuje raport, który można wkleić do wiadomości. W linku
do pokoju, który ma już znak zapytania, dopisz na końcu `&debug`.

Przy każdym teście zanotuj model telefonu, przeglądarkę, sieć obu osób (Wi-Fi czy dane komórkowe) i skopiowany raport.

**Telefon**

1. Narysuj stworka w pionie i w poziomie. Kartka nie może się przewijać ani odświeżać pod palcem.
2. Po **BRING TO LIFE** obróć telefon w poziomie: stworek ma wypełnić okno i ruszać się płynnie. Pełny ekran włącza
   przycisk **Turn the screen**, widoczny w pionie.
3. Zagraj w **Duel** mecz z botem do końca. Sprawdź, czy przyciski dają się trafić kciukami i nie zasłaniają walki.
4. W trakcie walki użyj gestu „Wstecz”. Pierwszy może tylko zamknąć pełny ekran, a następny ma zapytać o wyjście.
5. Zablokuj na chwilę ekran w trakcie walki. Po odblokowaniu mecz ma iść dalej.

**Dwie osoby i różne sieci**

1. Połączcie się w tym samym Wi-Fi, potem z różnych miejsc, a na koniec z telefonem na danych komórkowych.
2. Zagrajcie w obu trybach. Obie osoby mają widzieć ten sam ruch, a wynik ma się zgadzać.
3. W trakcie meczu przełącz telefon z Wi-Fi na dane komórkowe. Gra ma się wstrzymać i połączyć sama.
4. Zapisz, co było widać na ekranie, jeśli połączenie się nie udało.
