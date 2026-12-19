/**
 * KursyWalut - Wspólna logika dla wszystkich podstron
 * Obsługa motywu (jasny / ciemny) w localStorage oraz zarządzanie
 * widocznym stanem sesji użytkownika (/api/me, /api/logout) w nagłówku.
 */

// Klucze pamięci podręcznej przeglądarki
const KLUCZ_MOTYWU = "kursywalut_motyw";
const KLUCZ_SESJI = "kursywalut_uzytkownik";

/**
 * Pobiera zapisany motyw z localStorage lub sprawdza preferencje systemowe.
 * @returns {string} "dark" lub "light"
 */
function pobierzPoczatkowyMotyw() {
  const zapisany = localStorage.getItem(KLUCZ_MOTYWU);
  if (zapisany === "dark" || zapisany === "light") {
    return zapisany;
  }
  const preferujeCiemny = window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
  return preferujeCiemny ? "dark" : "light";
}

/**
 * Ustawia wybrany motyw na elemencie <html> i aktualizuje etykietę przycisku.
 * @param {string} motyw - "dark" lub "light"
 */
function ustawMotyw(motyw) {
  if (motyw === "dark") {
    document.documentElement.setAttribute("data-theme", "dark");
  } else {
    document.documentElement.removeAttribute("data-theme");
  }

  const przycisk = document.getElementById("przelacznik-motywu");
  if (przycisk) {
    if (motyw === "dark") {
      przycisk.textContent = "Motyw jasny";
      przycisk.setAttribute("aria-label", "Przełącz na motyw jasny");
    } else {
      przycisk.textContent = "Motyw ciemny";
      przycisk.setAttribute("aria-label", "Przełącz na motyw ciemny");
    }
  }

  localStorage.setItem(KLUCZ_MOTYWU, motyw);
}

/**
 * Przełącza bieżący motyw na przeciwny.
 */
function przelaczMotyw() {
  const aktualny = document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light";
  const nowy = aktualny === "dark" ? "light" : "dark";
  ustawMotyw(nowy);
}

/**
 * Normalizuje obiekt użytkownika zwracany przez backend (obsługuje polskie i angielskie nazwy pól).
 * @param {Object|null} dane - obiekt użytkownika z API lub sessionStorage
 * @returns {Object|null} ujednolicony obiekt { imieNazwisko, email } albo null
 */
function normalizujUzytkownika(dane) {
  if (!dane || typeof dane !== "object") {
    return null;
  }
  const zrodlo = dane.uzytkownik || dane.user || dane;
  if (!zrodlo || !zrodlo.email) {
    return null;
  }
  return {
    imieNazwisko: zrodlo.imieNazwisko || zrodlo.imie_nazwisko || zrodlo.name || zrodlo.email,
    email: String(zrodlo.email)
  };
}

/**
 * Odczytuje zapisane w sessionStorage dane zalogowanego użytkownika (tylko do celów UI).
 * @returns {Object|null} obiekt użytkownika albo null
 */
function pobierzZalogowanegoUzytkownika() {
  try {
    const surowy = sessionStorage.getItem(KLUCZ_SESJI);
    if (!surowy) {
      return null;
    }
    return normalizujUzytkownika(JSON.parse(surowy));
  } catch (e) {
    return null;
  }
}

/**
 * Zapisuje dane zalogowanego użytkownika w sessionStorage i informuje stronę o zmianie sesji.
 * @param {Object|null} uzytkownik - dane użytkownika albo null przy wylogowaniu
 */
function ustawStanSesji(uzytkownik) {
  const znormalizowany = normalizujUzytkownika(uzytkownik);
  if (znormalizowany) {
    sessionStorage.setItem(KLUCZ_SESJI, JSON.stringify(znormalizowany));
  } else {
    sessionStorage.removeItem(KLUCZ_SESJI);
  }
  aktualizujNaglowekKonta(znormalizowany);
  document.dispatchEvent(new CustomEvent("kursywalut:zmianaSesji", { detail: znormalizowany }));
}

/**
 * Wylogowuje użytkownika przez endpoint POST /api/logout i czyści lokalny stan sesji.
 */
async function wylogujUzytkownika() {
  if (window.location.protocol !== "file:") {
    try {
      await fetch("/api/logout", {
        method: "POST",
        credentials: "same-origin"
      });
    } catch (e) {
      // Brak połączenia z serwerem nie blokuje wyczyszczenia sesji po stronie UI
    }
  }
  ustawStanSesji(null);
}

/**
 * Aktualizuje strefę konta w nagłówku strony (przycisk Zaloguj się albo dane konta + Wyloguj).
 * Używa wyłącznie createElement i textContent (ochrona przed XSS).
 * @param {Object|null} uzytkownik - zalogowany użytkownik albo null
 */
function aktualizujNaglowekKonta(uzytkownik) {
  const strefa = document.getElementById("strefa-uzytkownika");
  if (!strefa) {
    return;
  }
  strefa.replaceChildren();

  if (uzytkownik) {
    const badge = document.createElement("span");
    badge.id = "uzytkownik-etykieta";
    badge.className = "uzytkownik-badge";
    badge.textContent = uzytkownik.imieNazwisko;
    badge.title = uzytkownik.email;

    const przyciskWyloguj = document.createElement("button");
    przyciskWyloguj.type = "button";
    przyciskWyloguj.id = "przycisk-wyloguj";
    przyciskWyloguj.className = "przycisk-motyw";
    przyciskWyloguj.textContent = "Wyloguj";
    przyciskWyloguj.setAttribute("aria-label", "Wyloguj z konta");
    przyciskWyloguj.addEventListener("click", wylogujUzytkownika);

    strefa.append(badge, przyciskWyloguj);
  } else {
    const linkLogowanie = document.createElement("a");
    linkLogowanie.href = "logowanie.html";
    linkLogowanie.id = "link-logowanie";
    linkLogowanie.className = "przycisk-naglowek-konto";
    linkLogowanie.textContent = "Zaloguj się";
    strefa.appendChild(linkLogowanie);
  }
}

/**
 * Weryfikuje bieżącą sesję na serwerze (GET /api/me).
 * Gdy strona jest otwarta przez file:// bez serwera Express, zwraca stan lokalny.
 * @returns {Promise<Object|null>} zalogowany użytkownik albo null
 */
async function sprawdzSesje() {
  if (window.location.protocol === "file:") {
    const lokalny = pobierzZalogowanegoUzytkownika();
    aktualizujNaglowekKonta(lokalny);
    return lokalny;
  }

  try {
    const odpowiedz = await fetch("/api/me", {
      method: "GET",
      credentials: "same-origin",
      headers: { Accept: "application/json" }
    });

    if (odpowiedz.ok) {
      const dane = await odpowiedz.json();
      const uzytkownik = normalizujUzytkownika(dane);
      ustawStanSesji(uzytkownik);
      return uzytkownik;
    }

    if (odpowiedz.status === 401 || odpowiedz.status === 403) {
      ustawStanSesji(null);
      return null;
    }
  } catch (e) {
    // Brak dostępnego endpointu /api/me (np. podgląd statyczny)
  }

  const zapasowy = pobierzZalogowanegoUzytkownika();
  aktualizujNaglowekKonta(zapasowy);
  return zapasowy;
}

// Udostępnienie pomocników sesji dla pozostałych skryptów (auth.js, formularz.js)
window.KursyAuth = {
  pobierzUzytkownika: pobierzZalogowanegoUzytkownika,
  ustawSesje: ustawStanSesji,
  wyloguj: wylogujUzytkownika,
  sprawdzSesje: sprawdzSesje
};

// Inicjalizacja motywu i stanu logowania po załadowaniu drzewa DOM
document.addEventListener("DOMContentLoaded", function () {
  const motyw = pobierzPoczatkowyMotyw();
  ustawMotyw(motyw);

  const przycisk = document.getElementById("przelacznik-motywu");
  if (przycisk) {
    przycisk.addEventListener("click", przelaczMotyw);
  }

  // Formularze działające tylko w JavaScripcie (kalkulator, filtry, analiza) nie mogą przeładować strony.
  // Zastępuje dawne atrybuty onsubmit="return false;", które blokuje polityka CSP (script-src-attr 'none').
  document.querySelectorAll("form[data-bez-wysylki]").forEach(function (formularz) {
    formularz.addEventListener("submit", function (zdarzenie) {
      zdarzenie.preventDefault();
    });
  });

  // Natychmiastowe odświeżenie nagłówka z cache, a następnie weryfikacja na serwerze
  aktualizujNaglowekKonta(pobierzZalogowanegoUzytkownika());
  sprawdzSesje();
});
