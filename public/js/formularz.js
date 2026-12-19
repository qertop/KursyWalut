/**
 * KursyWalut - Obsługa formularza zlecenia alertu kursowego (formularz.html).
 * Plik przypisany do Osoby B zgodnie z CONTRIBUTING.md.
 *
 * Wymaga zalogowania (stan sesji pobierany z window.KursyAuth w js/common.js).
 * Realizuje walidację HTML5 + 3 dodatkowe warunki w JavaScript:
 *   1. Wymagane aktywne konto (zalogowanie) do zatwierdzenia alertu.
 *   2. Data ważności musi być w przyszłości i przypadać w dzień roboczy NBP (pon–pt).
 *   3. Logiczna weryfikacja progu kursowego względem ostatniego kursu NBP z js/data.js
 *      (warunek „powyżej” wymaga progu wyższego od kursu, „poniżej” – niższego).
 * Powiadomienia wysyłane są wyłącznie e-mailem na adres z konta.
 */

/**
 * Zwraca ostatni dostępny kurs waluty danego rodzaju z js/data.js.
 * @param {string} waluta - kod waluty, np. "EUR"
 * @param {string} rodzaj - "sredni", "kupno" albo "sprzedaz"
 * @returns {number|null} kurs w PLN albo null, gdy brak danych
 */
function kursReferencyjny(waluta, rodzaj) {
  if (typeof znajdzKurs !== "function" || typeof ostatniaData !== "function") {
    return null;
  }
  return znajdzKurs(waluta, ostatniaData(), rodzaj);
}

/**
 * Zamienia obiekt Date na tekst "RRRR-MM-DD" w czasie lokalnym przeglądarki.
 * @param {Date} data - data do sformatowania
 * @returns {string} np. "2026-12-19"
 */
function dataNaTekst(data) {
  const mm = String(data.getMonth() + 1).padStart(2, "0");
  const dd = String(data.getDate()).padStart(2, "0");
  return data.getFullYear() + "-" + mm + "-" + dd;
}

/**
 * Wpisuje do listy walut aktualny kurs średni z js/data.js (np. „EUR - Euro (kurs akt.: 4.4470 zł)”),
 * żeby etykiety nie wymagały ręcznej zmiany po aktualizacji danych.
 */
function odswiezEtykietyWalut() {
  document.querySelectorAll("#alert-waluta option[value]").forEach(function (opcja) {
    const kurs = kursReferencyjny(opcja.value, "sredni");
    if (opcja.value && kurs) {
      opcja.textContent = opcja.textContent.replace(/\(kurs akt\.: [^)]*\)/, "(kurs akt.: " + formatujProgKursu(kurs) + " zł)");
    }
  });
}

/**
 * Ustawia zakres pola „Ważność alertu do”: od dziś do roku naprzód,
 * a domyślnie pierwszy dzień roboczy za 30 dni.
 */
function ustawZakresDatyWaznosci() {
  const pole = document.getElementById("alert-data-waznosci");
  if (!pole) {
    return;
  }
  const dzis = new Date();
  const zaRok = new Date(dzis.getFullYear() + 1, dzis.getMonth(), dzis.getDate());
  const domyslna = new Date(dzis.getFullYear(), dzis.getMonth(), dzis.getDate() + 30);
  while (!czyDzienRoboczy(dataNaTekst(domyslna))) {
    domyslna.setDate(domyslna.getDate() + 1);
  }
  pole.min = dataNaTekst(dzis);
  pole.max = dataNaTekst(zaRok);
  pole.value = dataNaTekst(domyslna);
  pole.defaultValue = pole.value;
}

/**
 * Sprawdza, czy podana data przypada w dzień roboczy (poniedziałek–piątek).
 * NBP publikuje oficjalne notowania wyłącznie w dni robocze.
 * @param {string} dataTekst - data w formacie RRRR-MM-DD
 * @returns {boolean} true, jeśli data przypada w dzień roboczy
 */
function czyDzienRoboczy(dataTekst) {
  if (!dataTekst) {
    return false;
  }
  const data = new Date(dataTekst + "T12:00:00");
  const dzienTygodnia = data.getDay();
  return dzienTygodnia !== 0 && dzienTygodnia !== 6;
}

/**
 * Formatuje kurs z odpowiednią liczbą miejsc po przecinku (6 dla JPY, 4 dla pozostałych).
 * @param {number} wartosc - wartość kursu w PLN
 * @returns {string} sformatowana liczba
 */
function formatujProgKursu(wartosc) {
  return wartosc.toFixed(wartosc < 0.1 ? 6 : 4);
}

/**
 * Wyświetla komunikat błędu lub informacji w dedykowanym kontenerze alertu.
 * @param {string} tresc - treść komunikatu
 * @param {string} typ - "blad" lub "info"
 */
function pokazKomunikatFormularza(tresc, typ) {
  const kontener = document.getElementById("alert-komunikat");
  if (!kontener) {
    return;
  }
  kontener.textContent = tresc;
  kontener.className = "alert-komunikat alert-komunikat-" + (typ || "blad");
  kontener.removeAttribute("hidden");
  kontener.scrollIntoView({ behavior: "smooth", block: "center" });
}

/**
 * Ukrywa kontener komunikatów.
 */
function ukryjBlad() {
  const kontener = document.getElementById("alert-komunikat");
  if (!kontener) {
    return;
  }
  kontener.setAttribute("hidden", "true");
  kontener.textContent = "";
}

// Konto zastępcze dla strony otwartej z dysku (file://), gdzie nie ma serwera do logowania.
// Dzięki niemu formularz (walidacja i podsumowanie) działa także lokalnie, bez zapisu alertu.
const KONTO_LOKALNE = {
  imieNazwisko: "Tryb lokalny (bez serwera)",
  email: "brak – w trybie lokalnym alert nie jest wysyłany",
  lokalne: true
};

/**
 * Sprawdza, czy strona została otwarta bezpośrednio z pliku, bez serwera.
 * @returns {boolean} true dla adresu file://
 */
function czyTrybLokalny() {
  return window.location.protocol === "file:";
}

/**
 * Zwraca bieżącego zalogowanego użytkownika (z window.KursyAuth),
 * w trybie lokalnym konto zastępcze, a w pozostałych przypadkach null.
 * @returns {Object|null} { imieNazwisko, email } albo null
 */
function pobierzAktywneKonto() {
  let uzytkownik = null;
  if (window.KursyAuth && typeof window.KursyAuth.pobierzUzytkownika === "function") {
    uzytkownik = window.KursyAuth.pobierzUzytkownika();
  }
  if (!uzytkownik && czyTrybLokalny()) {
    return KONTO_LOKALNE;
  }
  return uzytkownik;
}

/**
 * Dostosowuje banery informacyjne oraz blokadę przycisku wysyłki do stanu logowania.
 * @param {Object|null} uzytkownik - zalogowany użytkownik albo null
 */
function zaktualizujWidokDostepu(uzytkownik) {
  const banerGosc = document.getElementById("alert-baner-gosc");
  const banerZalogowany = document.getElementById("alert-baner-zalogowany");
  const poleNazwa = document.getElementById("alert-zalogowany-uzytkownik");
  const poleKontakt = document.getElementById("alert-zalogowany-kontakt");
  const przyciskWyslij = document.getElementById("przycisk-wyslij-alert");

  if (uzytkownik && uzytkownik.lokalne) {
    // Strona z dysku: zostaje baner gościa z wyjaśnieniem, ale wysyłka jest odblokowana
    if (banerGosc) {
      banerGosc.removeAttribute("hidden");
      const opis = banerGosc.querySelector(".baner-auth-tekst p");
      if (opis) {
        opis.textContent = "Strona jest otwarta z dysku, bez serwera, więc logowanie jest niedostępne. Formularz możesz przetestować w trybie lokalnym: walidacja i podsumowanie działają, ale alert nie zostanie zapisany.";
      }
    }
    if (banerZalogowany) { banerZalogowany.setAttribute("hidden", "true"); }
    if (przyciskWyslij) {
      przyciskWyslij.disabled = false;
      przyciskWyslij.textContent = "Aktywuj alert kursowy (tryb lokalny)";
      przyciskWyslij.removeAttribute("title");
    }
  } else if (uzytkownik) {
    if (banerGosc) { banerGosc.setAttribute("hidden", "true"); }
    if (banerZalogowany) { banerZalogowany.removeAttribute("hidden"); }
    if (poleNazwa) { poleNazwa.textContent = uzytkownik.imieNazwisko; }
    if (poleKontakt) { poleKontakt.textContent = uzytkownik.email; }
    if (przyciskWyslij) {
      przyciskWyslij.disabled = false;
      przyciskWyslij.textContent = "Aktywuj alert kursowy";
      przyciskWyslij.removeAttribute("title");
    }
  } else {
    if (banerGosc) { banerGosc.removeAttribute("hidden"); }
    if (banerZalogowany) { banerZalogowany.setAttribute("hidden", "true"); }
    if (przyciskWyslij) {
      przyciskWyslij.disabled = true;
      przyciskWyslij.textContent = "Aktywuj alert kursowy (wymagane logowanie)";
      przyciskWyslij.title = "Zaloguj się lub załóż konto, aby potwierdzić wysyłanie alertu";
    }
  }
}

/**
 * Waliduje formularz pod kątem reguł biznesowych JavaScript oraz aktywnej sesji konta.
 * @param {HTMLFormElement} form - obiekt formularza
 * @param {Object|null} uzytkownik - dane zalogowanego użytkownika
 * @returns {boolean} true, jeśli walidacja przeszła pomyślnie
 */
function walidujFormularzJS(form, uzytkownik) {
  ukryjBlad();

  // WARUNEK DODATKOWY 1: Wymagane zalogowanie
  if (!uzytkownik) {
    pokazKomunikatFormularza("Aby potwierdzić i wysłać alert kursowy, musisz najpierw się zalogować lub założyć konto.", "blad");
    return false;
  }

  // Sprawdzenie standardowej walidacji HTML5
  if (!form.checkValidity()) {
    pokazKomunikatFormularza("Proszę uzupełnić wszystkie wymagane pola formularza poprawnymi danymi.", "blad");
    return false;
  }

  const dataWaznosci = document.getElementById("alert-data-waznosci")?.value || "";
  const waluta = document.getElementById("alert-waluta")?.value || "";
  const prog = parseFloat(document.getElementById("alert-prog")?.value || "0");
  const kierunek = form.querySelector('input[name="kierunek"]:checked')?.value || "powyzej";
  const rodzajKursu = document.getElementById("alert-rodzaj-kursu")?.value || "sredni";

  // WARUNEK DODATKOWY 2: Weryfikacja daty (przyszłość + wyłącznie dni robocze NBP)
  const dzis = dataNaTekst(new Date());
  if (dataWaznosci < dzis) {
    pokazKomunikatFormularza("Data ważności alertu nie może być datą z przeszłości.", "blad");
    document.getElementById("alert-data-waznosci")?.focus();
    return false;
  }

  if (!czyDzienRoboczy(dataWaznosci)) {
    pokazKomunikatFormularza("Wybrana data ważności przypada w weekend. Narodowy Bank Polski publikuje oficjalne tabele notowań wyłącznie w dni robocze (poniedziałek – piątek). Proszę wskazać dzień roboczy.", "blad");
    document.getElementById("alert-data-waznosci")?.focus();
    return false;
  }

  // WARUNEK DODATKOWY 3: Próg musi leżeć po właściwej stronie ostatniego kursu NBP
  // (inaczej warunek byłby spełniony od razu) i nie dalej niż 30% od niego (literówka).
  const kursAktualny = kursReferencyjny(waluta, rodzajKursu);
  if (kursAktualny) {
    const opisKursu = `ostatni kurs ${waluta} (${formatujProgKursu(kursAktualny)} zł)`;
    if (kierunek === "powyzej" && prog <= kursAktualny) {
      pokazKomunikatFormularza(`Próg ${formatujProgKursu(prog)} zł nie jest wyższy niż ${opisKursu}, więc warunek „wzrośnie powyżej” byłby spełniony od razu. Podaj wyższy próg lub wybierz „spadnie poniżej”.`, "blad");
      document.getElementById("alert-prog")?.focus();
      return false;
    }
    if (kierunek === "ponizej" && prog >= kursAktualny) {
      pokazKomunikatFormularza(`Próg ${formatujProgKursu(prog)} zł nie jest niższy niż ${opisKursu}, więc warunek „spadnie poniżej” byłby spełniony od razu. Podaj niższy próg lub wybierz „wzrośnie powyżej”.`, "blad");
      document.getElementById("alert-prog")?.focus();
      return false;
    }
    if (Math.abs(prog - kursAktualny) / kursAktualny > 0.3) {
      pokazKomunikatFormularza(`Próg ${formatujProgKursu(prog)} zł różni się o ponad 30% od ${opisKursu}. Sprawdź, czy wartość jest poprawna.`, "blad");
      document.getElementById("alert-prog")?.focus();
      return false;
    }
  }

  return true;
}

/**
 * Zbiera dane z formularza alertu do wysłania na serwer i prezentacji podsumowania.
 * @param {HTMLFormElement} form - obiekt formularza
 * @returns {Object} dane zlecenia alertu
 */
function zbierzDaneAlertu(form) {
  return {
    waluta: document.getElementById("alert-waluta")?.value || "",
    rodzajKursu: document.getElementById("alert-rodzaj-kursu")?.value || "sredni",
    kierunek: form.querySelector('input[name="kierunek"]:checked')?.value || "powyzej",
    prog: parseFloat(document.getElementById("alert-prog")?.value || "0"),
    kwota: parseFloat(document.getElementById("alert-kwota")?.value || "0") || null,
    dataWaznosci: document.getElementById("alert-data-waznosci")?.value || "",
    czestotliwosc: document.getElementById("alert-czestotliwosc")?.value || "natychmiast",
    uwagi: document.getElementById("alert-uwagi")?.value.trim() || "",
    zgodaMarketing: Boolean(document.getElementById("alert-zgoda-marketing")?.checked)
  };
}

/**
 * Generuje i prezentuje podsumowanie zlecenia alertu na stronie.
 * Wypełnia pola wyłącznie za pomocą textContent (ochrona przed XSS).
 * @param {HTMLFormElement} form - obiekt formularza
 * @param {Object} uzytkownik - dane zalogowanego użytkownika
 * @param {Object} daneAlertu - dane z zbierzDaneAlertu()
 */
function pokazPodsumowanieAlertu(form, uzytkownik, daneAlertu) {
  const etykietyRodzaju = {
    sredni: "kurs średni NBP (Tabela A)",
    sprzedaz: "kurs sprzedaży (Tabela C)",
    kupno: "kurs kupna (Tabela C)"
  };

  const kierunekTekst = daneAlertu.kierunek === "powyzej" ? "Wzrost powyżej (≥)" : "Spadek poniżej (≤)";

  const tytul = document.querySelector("#alert-podsumowanie .podsumowanie-tytul");
  if (tytul) {
    tytul.textContent = uzytkownik.lokalne
      ? "Alert kursowy poprawny (tryb lokalny, bez zapisu na serwerze)"
      : "Alert kursowy został pomyślnie zarejestrowany!";
  }

  const poleOsoba = document.getElementById("podsumowanie-osoba");
  if (poleOsoba) { poleOsoba.textContent = uzytkownik.imieNazwisko; }

  const poleKontakt = document.getElementById("podsumowanie-kontakt");
  if (poleKontakt) { poleKontakt.textContent = uzytkownik.email; }

  const poleWaluta = document.getElementById("podsumowanie-waluta");
  if (poleWaluta) { poleWaluta.textContent = `${daneAlertu.waluta} / PLN (${etykietyRodzaju[daneAlertu.rodzajKursu] || daneAlertu.rodzajKursu})`; }

  const poleWarunek = document.getElementById("podsumowanie-warunek");
  if (poleWarunek) { poleWarunek.textContent = `${kierunekTekst} ${formatujProgKursu(daneAlertu.prog)} PLN`; }

  const poleTermin = document.getElementById("podsumowanie-termin");
  if (poleTermin) { poleTermin.textContent = `Do dnia ${daneAlertu.dataWaznosci} r. (dni robocze sesji NBP)`; }

  const poleSzacowana = document.getElementById("podsumowanie-wartosc-szacowana");
  if (poleSzacowana) {
    if (daneAlertu.kwota && daneAlertu.kwota > 0) {
      const wartoscPln = (daneAlertu.kwota * daneAlertu.prog).toFixed(2);
      poleSzacowana.textContent = `${daneAlertu.kwota.toLocaleString("pl-PL")} ${daneAlertu.waluta} ≈ ${parseFloat(wartoscPln).toLocaleString("pl-PL")} PLN`;
    } else {
      poleSzacowana.textContent = "Nie podano kwoty wymiany (tylko powiadomienie kursowe)";
    }
  }

  const kartaPodsumowania = document.getElementById("alert-podsumowanie");
  if (kartaPodsumowania) {
    kartaPodsumowania.removeAttribute("hidden");
    kartaPodsumowania.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  form.style.display = "none";
}

/**
 * Resetuje widok formularza, umożliwiając dodanie kolejnego alertu.
 */
function resetujDoNowegoAlertu() {
  const form = document.getElementById("formularz-alertu");
  const kartaPodsumowania = document.getElementById("alert-podsumowanie");
  ukryjBlad();

  if (form) {
    form.reset();
    form.style.display = "flex";
    form.scrollIntoView({ behavior: "smooth", block: "start" });
  }
  if (kartaPodsumowania) {
    kartaPodsumowania.setAttribute("hidden", "true");
  }
}

/**
 * Obsługuje wysłanie formularza alertu (walidacja + opcjonalny zapis na POST /api/alerty).
 * @param {Event} zdarzenie - zdarzenie submit
 */
async function obsluzWyslanieAlertu(zdarzenie) {
  zdarzenie.preventDefault();
  const form = zdarzenie.currentTarget;
  const uzytkownik = pobierzAktywneKonto();

  if (!walidujFormularzJS(form, uzytkownik)) {
    return;
  }

  const daneAlertu = zbierzDaneAlertu(form);
  const przycisk = document.getElementById("przycisk-wyslij-alert");

  // Jeśli strona działa na serwerze Express/Render, zapisujemy alert przez /api/alerty
  if (!czyTrybLokalny()) {
    if (przycisk) { przycisk.disabled = true; }
    pokazKomunikatFormularza("Zapisywanie alertu na serwerze…", "info");

    try {
      const odpowiedz = await fetch("/api/alerty", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify(daneAlertu)
      });

      if (odpowiedz.status === 401 || odpowiedz.status === 403) {
        if (window.KursyAuth) {
          window.KursyAuth.ustawSesje(null);
        }
        pokazKomunikatFormularza("Twoja sesja wygasła. Zaloguj się ponownie, aby potwierdzić alert.", "blad");
        return;
      }

      if (!odpowiedz.ok && odpowiedz.status !== 404) {
        let komunikat = "Nie udało się zapisać alertu na serwerze. Spróbuj ponownie.";
        try {
          const blad = await odpowiedz.json();
          komunikat = blad.blad || blad.error || blad.message || komunikat;
        } catch (e) {
          // Zostawiamy domyślny komunikat błędu
        }
        pokazKomunikatFormularza(komunikat, "blad");
        if (przycisk) { przycisk.disabled = false; }
        return;
      }
    } catch (e) {
      // Brak endpointu /api/alerty po stronie backendu nie blokuje podsumowania
    } finally {
      if (przycisk && pobierzAktywneKonto()) {
        przycisk.disabled = false;
      }
    }
  }

  ukryjBlad();
  pokazPodsumowanieAlertu(form, uzytkownik, daneAlertu);
  odswiezMojeAlerty();
}

/* ---------- Moje alerty i usuwanie konta (RODO) ---------- */

const OPISY_KIERUNKU = { powyzej: "≥", ponizej: "≤" };

/**
 * Pokazuje komunikat w karcie „Moje alerty”.
 * @param {string} tresc - treść komunikatu
 * @param {string} typ - "blad", "sukces" albo "info"
 */
function pokazKomunikatKonta(tresc, typ) {
  const kontener = document.getElementById("moje-konto-komunikat");
  if (!kontener) {
    return;
  }
  kontener.textContent = tresc;
  kontener.className = "alert-komunikat alert-komunikat-" + typ;
  kontener.removeAttribute("hidden");
}

/**
 * Pobiera alerty zalogowanego użytkownika (GET /api/alerty) i wyświetla je z przyciskiem „Usuń”.
 */
async function odswiezMojeAlerty() {
  const karta = document.getElementById("moje-konto");
  const lista = document.getElementById("moje-alerty-lista");
  const pusto = document.getElementById("moje-alerty-pusto");
  if (!karta || !lista || czyTrybLokalny() || !pobierzAktywneKonto()) {
    if (karta) { karta.setAttribute("hidden", "true"); }
    return;
  }
  try {
    const odpowiedz = await fetch("/api/alerty", { credentials: "same-origin" });
    if (!odpowiedz.ok) {
      karta.setAttribute("hidden", "true");
      return;
    }
    const dane = await odpowiedz.json();
    lista.textContent = "";
    dane.alerty.forEach(function (alert) {
      const element = document.createElement("li");
      const opis = document.createElement("span");
      opis.textContent = alert.waluta + " " + (OPISY_KIERUNKU[alert.kierunek] || "") + " " +
        formatujProgKursu(alert.prog) + " zł" + (alert.aktywny ? "" : " (nieaktywny)");
      const przycisk = document.createElement("button");
      przycisk.type = "button";
      przycisk.className = "przycisk-usun-alert";
      przycisk.textContent = "Usuń";
      przycisk.setAttribute("aria-label", "Usuń alert " + opis.textContent);
      przycisk.addEventListener("click", function () {
        usunAlert(alert.id, przycisk);
      });
      element.appendChild(opis);
      element.appendChild(przycisk);
      lista.appendChild(element);
    });
    if (pusto) { pusto.hidden = dane.alerty.length > 0; }
    karta.removeAttribute("hidden");
  } catch (e) {
    karta.setAttribute("hidden", "true");
  }
}

/**
 * Usuwa alert (DELETE /api/alerty/:id) i odświeża listę.
 * @param {number} id - identyfikator alertu
 * @param {HTMLButtonElement} przycisk - przycisk, który wywołał akcję
 */
async function usunAlert(id, przycisk) {
  przycisk.disabled = true;
  try {
    const odpowiedz = await fetch("/api/alerty/" + encodeURIComponent(id), { method: "DELETE", credentials: "same-origin" });
    if (!odpowiedz.ok) {
      pokazKomunikatKonta("Nie udało się usunąć alertu.", "blad");
      przycisk.disabled = false;
      return;
    }
    await odswiezMojeAlerty();
  } catch (e) {
    pokazKomunikatKonta("Brak połączenia z serwerem.", "blad");
    przycisk.disabled = false;
  }
}

/**
 * Trwale usuwa konto po potwierdzeniu hasłem (DELETE /api/konto).
 * @param {Event} zdarzenie - zdarzenie submit
 */
async function obsluzUsuniecieKonta(zdarzenie) {
  zdarzenie.preventDefault();
  const pole = document.getElementById("usun-konto-haslo");
  const przycisk = zdarzenie.currentTarget.querySelector("button[type=submit]");
  przycisk.disabled = true;
  try {
    const odpowiedz = await fetch("/api/konto", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify({ haslo: pole.value })
    });
    const dane = await odpowiedz.json().catch(function () { return {}; });
    if (!odpowiedz.ok) {
      pokazKomunikatKonta(dane.blad || "Nie udało się usunąć konta.", "blad");
      przycisk.disabled = false;
      return;
    }
    if (window.KursyAuth) {
      window.KursyAuth.ustawSesje(null);
    }
    window.location.href = "index.html";
  } catch (e) {
    pokazKomunikatKonta("Brak połączenia z serwerem.", "blad");
    przycisk.disabled = false;
  }
}

// Inicjalizacja zdarzeń po załadowaniu DOM
document.addEventListener("DOMContentLoaded", function () {
  const form = document.getElementById("formularz-alertu");
  if (!form) {
    return;
  }

  ustawZakresDatyWaznosci();
  odswiezEtykietyWalut();

  // Ustawienie początkowego stanu dostępu oraz reakcja na zmianę sesji z common.js
  zaktualizujWidokDostepu(pobierzAktywneKonto());
  document.addEventListener("kursywalut:zmianaSesji", function (zdarzenie) {
    zaktualizujWidokDostepu(zdarzenie.detail || pobierzAktywneKonto());
    odswiezMojeAlerty();
  });
  odswiezMojeAlerty();

  const formUsunKonto = document.getElementById("formularz-usun-konto");
  if (formUsunKonto) {
    formUsunKonto.addEventListener("submit", obsluzUsuniecieKonta);
  }

  form.addEventListener("submit", obsluzWyslanieAlertu);

  const przyciskNowy = document.getElementById("przycisk-nowy-alert");
  if (przyciskNowy) {
    przyciskNowy.addEventListener("click", resetujDoNowegoAlertu);
  }

  form.addEventListener("input", ukryjBlad);

  // Dynamiczna podpowiedź progu przy zmianie waluty
  const selectWaluta = document.getElementById("alert-waluta");
  const inputProg = document.getElementById("alert-prog");
  if (selectWaluta && inputProg) {
    selectWaluta.addEventListener("change", function () {
      const kurs = kursReferencyjny(selectWaluta.value, "sredni");
      if (kurs) {
        inputProg.placeholder = "np. " + formatujProgKursu(kurs * 1.01);
      }
    });
  }
});
