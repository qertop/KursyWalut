# KursyWalut

Interaktywna witryna internetowa prezentująca i analizująca historyczne oraz bieżące kursy walut Narodowego Banku Polskiego (Tabela A i C), z systemem kont użytkowników (logowanie i rejestracja) oraz alertami kursowymi.

Projekt zrealizowany w ramach przedmiotu **Aplikacje internetowe** (kierunek: *Inżynieria i analiza danych*, III rok, rok akademicki 2026/2027).

## Autorzy

- **Jakub Wójcik**
- **Jakub Świątek**

## Funkcje aplikacji

- **Kalkulator walut** (`public/index.html`) – przeliczanie kwot między 6 podstawowymi walutami (EUR, USD, GBP, CHF, JPY, AUD) i PLN po kursie średnim NBP (Tabela A) lub w trybie wymiany kantorowej (kurs kupna/sprzedaży z Tabeli C) z wybranego dnia oraz dynamiczny mini-wykres trendu.
- **Tabela kursów** (`public/dane.html`) – dynamicznie generowana tabela z 336 notowaniami historycznymi NBP (6 walut × 56 dni sesyjnych), filtrowanie po walucie, zakresie dat i wyszukiwarce tekstowej, szybkie kategorie, sortowanie po wszystkich 8 kolumnach oraz paginacja.
- **Panel analizy i wykresów** (`public/analiza.html`) – 5 dynamicznie wyliczanych wskaźników statystycznych (Min, Max, Średnia, Zmiana, Rozstęp), wykres Chart.js (liniowy, obszarowy, słupkowy) dla 4 horyzontów czasowych, ranking TOP 3 wzrostów i spadków oraz porównywarka dwóch walut.
- **System kont (Logowanie i Rejestracja)** (`public/logowanie.html`, `public/rejestracja.html`) – zakładanie konta z danymi kontaktowymi (imię i nazwisko, e-mail, silne hasło ze wskaźnikiem siły) oraz logowanie wysyłane przez `fetch` do `/api/register` i `/api/login` (Node + Express + PostgreSQL na Render).
- **Formularz alertu kursowego** (`public/formularz.html`) – 11 kontrolek w 2 sekcjach `fieldset` (parametry walutowe + konfiguracja powiadomień e-mail i zgody), dostępny do zatwierdzenia wyłącznie po zalogowaniu; walidacja HTML5 + 3 reguły JS oraz dynamiczne podsumowanie zlecenia na stronie.
- **Tryb jasny / ciemny** – przełącznik dostępny na każdej podstronie, zapamiętywany w `localStorage` i automatycznie dostosowujący kolory wykresów Chart.js.

## Podstrony (katalog `public/`)

| Strona | Zawartość |
|---|---|
| `public/index.html` | strona główna, karty 6 popularnych walut, kalkulator, mini-wykres |
| `public/dane.html` | tabela kursów z filtrami, wyszukiwarką, sortowaniem i paginacją |
| `public/analiza.html` | panel statystyczny, wykres główny Chart.js, ranking TOP 3, porównywarka |
| `public/formularz.html` | konfigurator alertu kursowego (aktywacja wymaga zalogowania) |
| `public/logowanie.html` | formularz logowania użytkownika (`POST /api/login`) |
| `public/rejestracja.html` | formularz rejestracji konta (imię i nazwisko, e-mail, hasło) (`POST /api/register`) |
| `public/o-projekcie.html` | opis projektu, architektura, technologie i źródła danych |

## Uruchomienie i hosting

- **Lokalnie (podgląd statyczny):** otwórz `public/index.html` bezpośrednio w przeglądarce. Działają kalkulator, tabela i analiza; logowanie i zapis alertów wymagają serwera.
- **Lokalnie z backendem:** potrzebny Node.js 20+ i PostgreSQL.

      npm install
      DATABASE_URL=postgres://uzytkownik:haslo@localhost:5432/kursywalut SESSION_SECRET=$(node -e "console.log(require('crypto').randomBytes(32).toString('hex'))") npm start

  Strona będzie pod `http://localhost:3000`. Tabele (`db/schema.sql`) tworzą się automatycznie przy starcie serwera.
- **Render:** Web Service (`npm install` / `npm start`) połączony z bazą Render PostgreSQL. Zmienne środowiskowe: `DATABASE_URL` (Internal Database URL), `SESSION_SECRET` (losowy ciąg, minimum 32 znaki, wymagany także lokalnie), `NODE_ENV=production`, a do alertów e-mail i linków aktywacyjnych także `BREVO_API_KEY`, `MAIL_NADAWCA` i `CRON_TOKEN`. Adres w linkach z e-maili to `APP_URL`, a gdy go brak, ustawiany automatycznie przez Render `RENDER_EXTERNAL_URL`.
- **Alerty e-mail:** w dni robocze ok. 12:30 workflow GitHub Actions (`.github/workflows/alerty.yml`) wywołuje `POST /api/cron/sprawdz-alerty`. Serwer pobiera bieżące tabele A i C z API NBP, sprawdza aktywne alerty i wysyła e-maile przez API [Brevo](https://www.brevo.com/) (darmowy Render blokuje SMTP). Workflow potrzebuje sekretów repozytorium `APP_URL` i `CRON_TOKEN`. Darmowy serwer przechodzi w stan uśpienia po 15 minutach bezczynności, więc pierwsze wejście może potrwać ok. 30 sekund.

## Technologie i źródła

- **Front-end:** HTML5 · CSS3 (Flexbox, Grid, Custom Properties, RWD) · czysty JavaScript (ES6+) · [Chart.js](https://www.chartjs.org/)
- **Back-end i hosting:** Node.js · Express · PostgreSQL · Render
- **Źródło danych:** [Oficjalne API NBP](https://api.nbp.pl/) – Tabela A (kursy średnie) oraz Tabela C (kursy kupna i sprzedaży), okres `2026-10-01` – `2026-12-18`.
- **Zasoby graficzne:** własne wektorowe pliki SVG (logo, ilustracja oraz flagi państw) w katalogu `public/img/`.

## Współpraca

Zasady pracy w repozytorium, podział plików oraz kontrakt API opisuje [CONTRIBUTING.md](CONTRIBUTING.md).
