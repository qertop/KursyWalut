# CONTRIBUTING – KursyWalut

Projekt: strona z historycznymi kursami walut (HTML5, CSS3, czysty JS, Chart.js, Node/Express + PostgreSQL na Render).
Ten plik zmieniamy tylko przez PR zatwierdzony przez obu autorów.

## 1. Podział pracy (kto jakie pliki zmienia)
| Osoba | Pliki |
|---|---|
| A | backend (Node + Express + PostgreSQL), `data/`, `public/js/data.js`, `public/js/table.js`, `public/js/analiza.js`, `public/js/kalkulator.js` |
| B | `public/*.html`, `public/css/style.css`, `public/js/formularz.js`, `public/js/auth.js`, `public/img/` |
| Wspólne (przez PR) | `README.md`, `docs/`, `public/js/common.js`, ten plik |

Pliki statyczne serwowane przez Express znajdują się w katalogu `public/`. Wszystkie ścieżki w linkach i tagach `script` pozostają względne.
Nie edytujemy cudzych plików. Potrzebna zmiana → napisz do właściciela lub otwórz PR z prośbą o review.

## 2. Format danych
Plik `public/js/data.js` definiuje tablicę `kursy`. Jeden rekord = jedna waluta w jednym dniu:

    { waluta: "EUR", data: "2026-10-19", sredni: 4.2315, kupno: 4.2020, sprzedaz: 4.2870 }

- `waluta`: kod ISO 4217 wielkimi literami (USD, EUR, GBP, CHF, JPY, AUD)
- `data`: tekst `RRRR-MM-DD`
- `sredni`: liczba (kurs średni NBP, tabela A, w PLN za 1 jednostkę; JPY przeliczone na 1)
- `kupno`, `sprzedaz`: liczba albo `null`, jeśli NBP nie publikuje (tabela C)
- Kwoty zawsze jako liczby, nigdy jako tekst, z kropką dziesiętną.
- Każdy rekord ma wszystkie pola. Formatu nie zmieniamy bez zgody obu osób.

## 3. Nazwy elementów (HTML ↔ JS)
Nazwy `id` zapisujemy małymi literami z myślnikami. B tworzy elementy, A podpina logikę.
Zmiana nazwy bez uzgodnienia jest niedozwolona. Nowe elementy dopisujemy do tabeli.

| Strona | id | Opis |
|---|---|---|
| index | `kalk-kwota`, `kalk-z`, `kalk-na`, `kalk-data`, `kalk-rodzaj`, `kalk-przelicz`, `kalk-wynik` | kalkulator |
| index | `mini-wykres` | canvas mini-wykresu |
| dane | `filtr-waluta`, `filtr-od`, `filtr-do`, `filtr-szukaj`, `tabela-kursow` | filtry i tabela |
| dane | `th[data-sort="data"]`, `th[data-sort="sredni"]` itd. | nagłówki do sortowania |
| analiza | `wskaznik-min`, `wskaznik-max`, `wskaznik-srednia`, `wskaznik-zmiana`, `wykres-glowny` | dashboard |
| analiza | `tytul-ranking`, `ranking-wzrosty`, `ranking-spadki` | ranking TOP 3 wzrostów i spadków |
| logowanie | `formularz-logowania`, `login-email`, `login-haslo`, `przycisk-zaloguj`, `login-komunikat` | logowanie użytkownika |
| rejestracja | `formularz-rejestracji`, `rej-imie-nazwisko`, `rej-email`, `rej-haslo`, `rej-haslo-powtorz`, `rej-zgoda`, `przycisk-zarejestruj`, `rej-komunikat` | rejestracja konta |
| formularz | `alert-baner-gosc`, `alert-baner-zalogowany`, `formularz-alertu`, `przycisk-wyslij-alert`, `alert-podsumowanie` | alert kursowy (wymaga zalogowania) |
| wszystkie | `przelacznik-motywu`, `strefa-uzytkownika` | motyw jasny/ciemny oraz strefa konta |

## 3a. Kontrakt API (Frontend ↔ Express na Render)
Wszystkie wywołania wysyłają `credentials: "same-origin"` i `Content-Type: application/json`:
- `POST /api/register` — body: `{ imieNazwisko, email, haslo }` → `202` `{ wymagaPotwierdzenia: true, komunikat }` (ta sama odpowiedź dla nowego i zajętego adresu) lub `400` `{ blad: "..." }`; wysyła link aktywacyjny. Limit: 5 żądań na godzinę z jednego IP
- `GET /api/potwierdz-email?token=...` — aktywuje konto i przekierowuje na `logowanie.html?potwierdzenie=ok|blad`
- `POST /api/login` — body: `{ email, haslo }` → `200` `{ uzytkownik: { imieNazwisko, email } }`, `401` (złe dane), `403` (konto niepotwierdzone, wysyłany jest nowy link) lub `429` (limit 10 prób na 15 minut)
- `POST /api/logout` — kończy sesję (`200`)
- `GET /api/me` — zwraca `200` `{ uzytkownik: { imieNazwisko, email } }` dla zalogowanego albo `200` `{ uzytkownik: null }` dla gościa (bez `401`, żeby konsola przeglądarki była czysta)
- `POST /api/alerty` — zapisuje alert dla zalogowanego użytkownika (`{ waluta, rodzajKursu, kierunek, prog, kwota, dataWaznosci, czestotliwosc, uwagi, zgodaMarketing }`), najwyżej 5 aktywnych alertów (`409` po przekroczeniu)
- `GET /api/alerty` — lista alertów zalogowanego użytkownika
- `DELETE /api/alerty/:id` — usuwa własny alert
- `DELETE /api/konto` — body: `{ haslo }`, trwale usuwa konto i alerty
- `POST /api/cron/sprawdz-alerty` — tylko dla GitHub Actions (nagłówek `Authorization: Bearer <CRON_TOKEN>`): sprawdza alerty według bieżących tabel NBP i wysyła e-maile przez Brevo, zwraca `{ ok: true }` (podsumowanie `{ dataNotowania, sprawdzone, wyslane, bledy, wygasle }` trafia tylko do logów serwera)

Klasy CSS: `kebab-case` (np. `karta-waluty`). Funkcje i zmienne JS: `camelCase`, konsekwentnie w jednym języku w całym projekcie.

## 4. Git
- `main` jest zawsze działający i nie pushujemy do niego bezpośrednio (deploy na Render dzieje się automatycznie po każdym pushu na `main`).
- Gałąź na krok: `feat/<krok>` (np. `feat/tabela`, `feat/logowanie-i-public`).
- Jeden PR na zakończony krok, merge przez *squash*. Opis PR: co zrobiono i jak to sprawdzić.
- Drugą osobę prosimy o krótki review przed scaleniem.
- Przed rozpoczęciem pracy: `git pull` na `main` i nowa gałąź.
- Do repo nie trafiają pliki tymczasowe.

## 5. Styl kodu
- Wcięcie 2 spacje, kodowanie UTF-8.
- Komentarz przy każdej funkcji (co robi, co przyjmuje, co zwraca) – to ułatwia obronę.
- Brak powielonego kodu: wspólne rzeczy trafiają do funkcji.
- Brak `innerHTML` z danymi od użytkownika; używamy `textContent` (ochrona przed XSS).
- Żadnych błędów w konsoli przed zamknięciem PR.

## 6. Definicja „gotowe”
Krok jest zamknięty, gdy: działa w Chrome/Firefox na desktopie i w widoku mobilnym, konsola jest czysta, wszystkie linki i obrazki się ładują, a kod ma komentarze.
