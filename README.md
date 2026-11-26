# KursyWalut

Interaktywna witryna internetowa prezentująca i analizująca historyczne oraz bieżące kursy walut Narodowego Banku Polskiego (Tabela A i C).

Projekt zrealizowany w ramach przedmiotu **Aplikacje internetowe** (kierunek: *Inżynieria i analiza danych*, III rok, rok akademicki 2026/2027).

## Autorzy

- **Jakub Wójcik**
- **Jakub Świątek**

## Funkcje aplikacji

- **Kalkulator walut** (`index.html`) – przeliczanie kwot między wybranymi walutami (w tym PLN) po kursie średnim NBP (Tabela A) lub w trybie wymiany kantorowej (kurs kupna/sprzedaży z Tabeli C) z wybranego dnia oraz dynamiczny mini-wykres trendu.
- **Tabela kursów** (`dane.html`) – dynamicznie generowana tabela ze 186 notowaniami historycznymi NBP (6 walut × 31 dni sesyjnych), filtrowanie po walucie, zakresie dat i wyszukiwarce tekstowej, szybkie kategorie, sortowanie po wszystkich 8 kolumnach oraz paginacja.
- **Panel analizy i wykresów** (`analiza.html`) – 5 dynamicznie wyliczanych wskaźników statystycznych (Min, Max, Średnia, Zmiana, Rozstęp), wykres Chart.js (liniowy, obszarowy, słupkowy) dla 4 horyzontów czasowych, ranking TOP 3 wzrostów i spadków oraz porównywarka dwóch walut.
- **Formularz alertu kursowego** (`formularz.html`) – 14 kontrolek pogrupowanych w 3 sekcje `fieldset`, walidacja HTML5 + 3 dodatkowe reguły w JavaScript (weryfikacja telefonu dla SMS, walidacja dni roboczych NBP, kontrola realizmu progu) oraz podsumowanie generowane na stronie.
- **Tryb jasny / ciemny** – przełącznik dostępny na każdej podstronie, zapamiętywany w `localStorage` i automatycznie dostosowujący kolory wykresów Chart.js.

## Podstrony

| Strona | Zawartość |
|---|---|
| `index.html` | strona główna, karty popularnych walut, kalkulator, mini-wykres |
| `dane.html` | tabela kursów z filtrami, wyszukiwarką, sortowaniem i paginacją |
| `analiza.html` | panel statystyczny, wykres główny Chart.js, ranking TOP 3, porównywarka |
| `formularz.html` | konfigurator alertu kursowego z walidacją HTML5 i JS |
| `o-projekcie.html` | opis projektu, architektura, technologie i źródła danych |

## Instrukcja uruchomienia

Projekt działa lokalnie w dowolnej nowoczesnej przeglądarce internetowej (Chrome, Firefox, Edge, Safari) i **nie wymaga instalacji serwera ani dodatkowych narzędzi**:

1. Pobierz lub sklonuj repozytorium na dysk.
2. Otwórz plik `index.html` bezpośrednio w przeglądarce.
3. Nawiguj między podstronami za pomocą górnego menu.

*(Do załadowania biblioteki Chart.js z CDN wymagany jest dostęp do internetu; pozostałe funkcje i dane działają również offline.)*

## Technologie i źródła

- **Technologie:** HTML5 · CSS3 (Flexbox, Grid, Custom Properties, RWD) · czysty JavaScript (ES6+) · [Chart.js](https://www.chartjs.org/)
- **Źródło danych:** [Oficjalne API NBP](https://api.nbp.pl/) – Tabela A (kursy średnie) oraz Tabela C (kursy kupna i sprzedaży), okres `2026-10-01` – `2026-11-13`.
- **Zasoby graficzne:** własne wektorowe pliki SVG (logo, ilustracja oraz flagi państw) znajdujące się w katalogu `img/`.

## Współpraca

Zasady pracy w repozytorium i podział plików opisuje [CONTRIBUTING.md](CONTRIBUTING.md).
