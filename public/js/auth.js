/**
 * KursyWalut - Obsługa formularzy logowania (logowanie.html) oraz rejestracji (rejestracja.html).
 * Wysyła dane przez fetch do endpointów backendu Express/Render:
 *   - POST /api/login    { email, haslo }
 *   - POST /api/register { imieNazwisko, email, haslo }
 * Komunikaty renderowane są wyłącznie przez textContent (ochrona przed XSS).
 */

// Dozwolone względne adresy powrotu po zalogowaniu (ochrona przed Open Redirect)
const DOZWOLONE_POWROTY = ["index.html", "dane.html", "analiza.html", "formularz.html", "o-projekcie.html"];

/**
 * Odczytuje bezpieczny względny adres przekierowania z parametru URL ?powrot=...
 * @returns {string} nazwa bezpiecznej podstrony (domyślnie "formularz.html")
 */
function pobierzBezpiecznyPowrot() {
  const parametry = new URLSearchParams(window.location.search);
  const cel = parametry.get("powrot");
  if (cel && DOZWOLONE_POWROTY.indexOf(cel) !== -1) {
    return cel;
  }
  return "formularz.html";
}

/**
 * Wyświetla komunikat (błąd, sukces lub informacja o łączeniu) w wybranym kontenerze.
 * @param {string} idKontenera - id elementu komunikatu
 * @param {string} tresc - tekst komunikatu
 * @param {string} typ - "blad", "sukces" albo "info"
 */
function pokazKomunikatAuth(idKontenera, tresc, typ) {
  const kontener = document.getElementById(idKontenera);
  if (!kontener) {
    return;
  }
  kontener.textContent = tresc;
  kontener.className = "alert-komunikat alert-komunikat-" + typ;
  kontener.removeAttribute("hidden");
  kontener.scrollIntoView({ behavior: "smooth", block: "center" });
}

/**
 * Ukrywa kontener komunikatu.
 * @param {string} idKontenera - id elementu komunikatu
 */
function ukryjKomunikatAuth(idKontenera) {
  const kontener = document.getElementById(idKontenera);
  if (!kontener) {
    return;
  }
  kontener.setAttribute("hidden", "true");
  kontener.textContent = "";
}

const MIN_DLUGOSC_HASLA = 10;

/**
 * Ocenia siłę hasła w skali 0–4 (długość, małe/wielkie litery, cyfry, znaki specjalne).
 * @param {string} haslo - hasło wpisane przez użytkownika
 * @returns {Object} { punkty, etykieta, klasa }
 */
function ocenSileHasla(haslo) {
  // Długość liczy się najbardziej (NIST SP 800-63B); rodzaje znaków tylko ją uzupełniają
  if (haslo.length < MIN_DLUGOSC_HASLA) {
    return { punkty: 0, etykieta: "Zbyt krótkie (minimum " + MIN_DLUGOSC_HASLA + " znaków)", klasa: "sila-slaba" };
  }
  const litery = haslo.toLowerCase().replace(/[^a-ząćęłńóśźż]/g, "");
  if (litery.length < 4 || new Set(haslo.toLowerCase()).size < 4) {
    return { punkty: 1, etykieta: "Słabe hasło (za mało liter lub powtarzające się znaki)", klasa: "sila-slaba" };
  }
  let punkty = 1;
  if (haslo.length >= 14) { punkty += 1; }
  if (/[A-ZĄĆĘŁŃÓŚŹŻ]/.test(haslo) && /[a-ząćęłńóśźż]/.test(haslo)) { punkty += 1; }
  if (/[0-9]/.test(haslo) || /[^A-Za-z0-9ĄĆĘŁŃÓŚŹŻąćęłńóśźż]/.test(haslo)) { punkty += 1; }

  const opisy = [
    { etykieta: "Zbyt krótkie", klasa: "sila-slaba" },
    { etykieta: "Słabe hasło", klasa: "sila-slaba" },
    { etykieta: "Średnie hasło", klasa: "sila-srednia" },
    { etykieta: "Dobre hasło", klasa: "sila-dobra" },
    { etykieta: "Silne hasło", klasa: "sila-silna" }
  ];
  return { punkty: punkty, etykieta: opisy[punkty].etykieta, klasa: opisy[punkty].klasa };
}

/**
 * Aktualizuje wizualny pasek siły hasła podczas wpisywania w formularzu rejestracji.
 */
function odswiezSileHasla() {
  const pole = document.getElementById("rej-haslo");
  const wypelnienie = document.getElementById("pasek-sily-hasla-wypelnienie");
  const tekst = document.getElementById("tekst-sily-hasla");
  if (!pole || !wypelnienie || !tekst) {
    return;
  }
  const haslo = pole.value;
  if (!haslo) {
    wypelnienie.style.width = "0%";
    wypelnienie.className = "pasek-sily-wypelnienie";
    tekst.textContent = "Minimum " + MIN_DLUGOSC_HASLA + " znaków. Najlepiej kilka losowych słów, np. „zielony-rower-pada-deszcz”.";
    return;
  }
  const ocena = ocenSileHasla(haslo);
  wypelnienie.style.width = (ocena.punkty * 25) + "%";
  wypelnienie.className = "pasek-sily-wypelnienie " + ocena.klasa;
  tekst.textContent = "Siła hasła: " + ocena.etykieta;
}

/**
 * Bezpiecznie odczytuje treść JSON z odpowiedzi serwera (nawet gdy serwer zwróci pusty tekst lub HTML).
 * @param {Response} odpowiedz - obiekt Response z fetch
 * @returns {Promise<Object>} sparsowany obiekt albo pusty obiekt
 */
async function bezpiecznyJson(odpowiedz) {
  try {
    return await odpowiedz.json();
  } catch (e) {
    return {};
  }
}

/**
 * Obsługuje wysłanie formularza logowania (POST /api/login).
 * @param {Event} zdarzenie - zdarzenie submit
 */
async function obsluzLogowanie(zdarzenie) {
  zdarzenie.preventDefault();
  const form = zdarzenie.currentTarget;
  const przycisk = document.getElementById("przycisk-zaloguj");
  ukryjKomunikatAuth("login-komunikat");

  const email = document.getElementById("login-email").value.trim();
  const haslo = document.getElementById("login-haslo").value;

  if (!form.checkValidity() || !email || haslo.length < 8) {
    pokazKomunikatAuth("login-komunikat", "Podaj poprawny adres e-mail oraz hasło (minimum 8 znaków).", "blad");
    return;
  }

  if (window.location.protocol === "file:") {
    pokazKomunikatAuth("login-komunikat", "Logowanie wymaga uruchomienia serwera Node/Express (np. na Render), który obsługuje endpoint /api/login.", "blad");
    return;
  }

  przycisk.disabled = true;
  pokazKomunikatAuth("login-komunikat", "Łączenie z serwerem i weryfikacja konta… (pierwsze wybudzenie serwera na Render może potrwać do 30 sekund).", "info");

  try {
    const odpowiedz = await fetch("/api/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify({ email: email, haslo: haslo })
    });

    const dane = await bezpiecznyJson(odpowiedz);

    if (!odpowiedz.ok) {
      const komunikat = dane.blad || dane.error || dane.message || "Nieprawidłowy adres e-mail lub hasło.";
      pokazKomunikatAuth("login-komunikat", komunikat, "blad");
      przycisk.disabled = false;
      return;
    }

    const uzytkownik = dane.uzytkownik || dane.user || { email: email, imieNazwisko: email };
    if (window.KursyAuth) {
      window.KursyAuth.ustawSesje(uzytkownik);
    }

    const cel = pobierzBezpiecznyPowrot();
    pokazKomunikatAuth("login-komunikat", "Zalogowano pomyślnie! Przekierowywanie…", "sukces");
    window.setTimeout(function () {
      window.location.href = cel;
    }, 600);
  } catch (blad) {
    pokazKomunikatAuth("login-komunikat", "Nie udało się połączyć z serwerem (/api/login). Sprawdź połączenie lub spróbuj ponownie za chwilę.", "blad");
    przycisk.disabled = false;
  }
}

/**
 * Obsługuje wysłanie formularza rejestracji (POST /api/register).
 * @param {Event} zdarzenie - zdarzenie submit
 */
async function obsluzRejestracje(zdarzenie) {
  zdarzenie.preventDefault();
  const form = zdarzenie.currentTarget;
  const przycisk = document.getElementById("przycisk-zarejestruj");
  ukryjKomunikatAuth("rej-komunikat");

  const imieNazwisko = document.getElementById("rej-imie-nazwisko").value.trim();
  const email = document.getElementById("rej-email").value.trim();
  const haslo = document.getElementById("rej-haslo").value;
  const hasloPowtorz = document.getElementById("rej-haslo-powtorz").value;
  const zgoda = document.getElementById("rej-zgoda").checked;

  // Walidacja po stronie klienta (uzupełnia walidację serwerową Express)
  if (imieNazwisko.length < 3 || !form.elements.imieNazwisko.checkValidity()) {
    pokazKomunikatAuth("rej-komunikat", "Podaj imię i nazwisko oddzielone spacją (same litery, minimum 3 znaki).", "blad");
    document.getElementById("rej-imie-nazwisko").focus();
    return;
  }
  if (!form.elements.email.checkValidity()) {
    pokazKomunikatAuth("rej-komunikat", "Podaj poprawny adres e-mail.", "blad");
    document.getElementById("rej-email").focus();
    return;
  }
  if (haslo.length < MIN_DLUGOSC_HASLA) {
    pokazKomunikatAuth("rej-komunikat", "Hasło musi mieć co najmniej " + MIN_DLUGOSC_HASLA + " znaków.", "blad");
    document.getElementById("rej-haslo").focus();
    return;
  }
  if (haslo !== hasloPowtorz) {
    pokazKomunikatAuth("rej-komunikat", "Wprowadzone hasła nie są identyczne. Sprawdź pole „Powtórz hasło”.", "blad");
    document.getElementById("rej-haslo-powtorz").focus();
    return;
  }
  if (!zgoda) {
    pokazKomunikatAuth("rej-komunikat", "Aby założyć konto, zaakceptuj regulamin i politykę prywatności.", "blad");
    document.getElementById("rej-zgoda").focus();
    return;
  }

  if (window.location.protocol === "file:") {
    pokazKomunikatAuth("rej-komunikat", "Rejestracja wymaga uruchomienia serwera Node/Express (np. na Render), który obsługuje endpoint /api/register.", "blad");
    return;
  }

  przycisk.disabled = true;
  pokazKomunikatAuth("rej-komunikat", "Tworzenie konta na serwerze… (pierwsze wybudzenie serwera na Render może potrwać do 30 sekund).", "info");

  try {
    const odpowiedz = await fetch("/api/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify({
        imieNazwisko: imieNazwisko,
        email: email,
        haslo: haslo
      })
    });

    const dane = await bezpiecznyJson(odpowiedz);

    if (!odpowiedz.ok) {
      const komunikat = dane.blad || dane.error || dane.message || "Nie udało się utworzyć konta. Sprawdź dane lub czy adres e-mail nie jest już zajęty.";
      pokazKomunikatAuth("rej-komunikat", komunikat, "blad");
      przycisk.disabled = false;
      return;
    }

    const cel = pobierzBezpiecznyPowrot();
    if (dane.wymagaPotwierdzenia) {
      // Konto aktywuje się dopiero po kliknięciu linku z e-maila
      pokazKomunikatAuth("rej-komunikat", dane.komunikat || "Sprawdź skrzynkę e-mail i kliknij link aktywacyjny.", "sukces");
      form.reset();
      odswiezSileHasla();
      przycisk.disabled = false;
    } else if (dane.uzytkownik || dane.user || dane.zalogowany) {
      const uzytkownik = dane.uzytkownik || dane.user || { imieNazwisko: imieNazwisko, email: email };
      if (window.KursyAuth) {
        window.KursyAuth.ustawSesje(uzytkownik);
      }
      pokazKomunikatAuth("rej-komunikat", "Konto zostało utworzone i zalogowane! Przekierowywanie…", "sukces");
      window.setTimeout(function () {
        window.location.href = cel;
      }, 800);
    } else {
      pokazKomunikatAuth("rej-komunikat", "Konto zostało utworzone! Możesz się teraz zalogować.", "sukces");
      window.setTimeout(function () {
        window.location.href = "logowanie.html?powrot=" + encodeURIComponent(cel);
      }, 1200);
    }
  } catch (blad) {
    pokazKomunikatAuth("rej-komunikat", "Nie udało się połączyć z serwerem (/api/register). Spróbuj ponownie za chwilę.", "blad");
    przycisk.disabled = false;
  }
}

/**
 * Podpina przyciski „Pokaż / Ukryj” przy polach hasła.
 */
function podepnijPrzelacznikiHasla() {
  document.querySelectorAll(".przycisk-pokaz-haslo").forEach(function (przycisk) {
    przycisk.addEventListener("click", function () {
      const celId = przycisk.dataset.cel;
      const pole = document.getElementById(celId);
      if (!pole) {
        return;
      }
      const ukryte = pole.type === "password";
      pole.type = ukryte ? "text" : "password";
      przycisk.textContent = ukryte ? "Ukryj" : "Pokaż";
      przycisk.setAttribute("aria-pressed", ukryte ? "true" : "false");
    });
  });
}

// Inicjalizacja po załadowaniu drzewa DOM
document.addEventListener("DOMContentLoaded", function () {
  podepnijPrzelacznikiHasla();

  const formLogowania = document.getElementById("formularz-logowania");
  const potwierdzenie = new URLSearchParams(window.location.search).get("potwierdzenie");
  if (formLogowania && potwierdzenie === "ok") {
    pokazKomunikatAuth("login-komunikat", "Adres e-mail został potwierdzony. Możesz się teraz zalogować.", "sukces");
  } else if (formLogowania && potwierdzenie === "blad") {
    pokazKomunikatAuth("login-komunikat", "Link aktywacyjny jest nieprawidłowy lub wygasł. Zaloguj się, a wyślemy nowy.", "blad");
  }
  if (formLogowania) {
    formLogowania.addEventListener("submit", obsluzLogowanie);
    formLogowania.addEventListener("input", function () {
      ukryjKomunikatAuth("login-komunikat");
    });
  }

  const formRejestracji = document.getElementById("formularz-rejestracji");
  if (formRejestracji) {
    formRejestracji.addEventListener("submit", obsluzRejestracje);
    formRejestracji.addEventListener("input", function () {
      ukryjKomunikatAuth("rej-komunikat");
    });
    const poleHaslo = document.getElementById("rej-haslo");
    if (poleHaslo) {
      poleHaslo.addEventListener("input", odswiezSileHasla);
    }
  }
});
