/**
 * KursyWalut - Obsługa formularza zlecenia alertu kursowego (formularz.html).
 * Plik przypisany do Osoby B zgodnie z CONTRIBUTING.md.
 *
 * Wymaga zalogowania (stan sesji pobierany z window.KursyAuth w js/common.js).
 * Realizuje walidację HTML5 + 3 dodatkowe warunki w JavaScript:
 *   1. Wymagane aktywne konto (zalogowanie) do zatwierdzenia alertu.
 *   2. Data ważności musi być w przyszłości i przypadać w dzień roboczy NBP (pon–pt).
 *   3. Logiczna weryfikacja progu kursowego względem aktualnego kursu rynkowego NBP.
 */

// Aktualne kursy referencyjne NBP (6 podstawowych walut, stan na 27.11.2026)
const KURSY_REFERENCYJNE = {
  EUR: 4.4673,
  USD: 4.0754,
  GBP: 5.3497,
  CHF: 4.8775,
  JPY: 0.025549,
  AUD: 2.7202
};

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

/**
 * Zwraca bieżącego zalogowanego użytkownika (z window.KursyAuth) albo null.
 * @returns {Object|null} { imieNazwisko, email, telefon } albo null
 */
function pobierzAktywneKonto() {
  if (window.KursyAuth && typeof window.KursyAuth.pobierzUzytkownika === "function") {
    return window.KursyAuth.pobierzUzytkownika();
  }
  return null;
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

  if (uzytkownik) {
    if (banerGosc) { banerGosc.setAttribute("hidden", "true"); }
    if (banerZalogowany) { banerZalogowany.removeAttribute("hidden"); }
    if (poleNazwa) { poleNazwa.textContent = uzytkownik.imieNazwisko; }
    if (poleKontakt) {
      const daneKontaktowe = uzytkownik.telefon
        ? uzytkownik.email + ", tel. " + uzytkownik.telefon
        : uzytkownik.email;
      poleKontakt.textContent = daneKontaktowe;
    }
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

  const kanal = form.querySelector('input[name="kanal"]:checked')?.value || "email";
  const dataWaznosci = document.getElementById("alert-data-waznosci")?.value || "";
  const waluta = document.getElementById("alert-waluta")?.value || "";
  const prog = parseFloat(document.getElementById("alert-prog")?.value || "0");
  const kierunek = document.getElementById("alert-kierunek")?.value || "powyzej";

  // Sprawdzenie, czy konto ma numer telefonu przy wyborze SMS
  if ((kanal === "sms" || kanal === "oba") && !uzytkownik.telefon) {
    pokazKomunikatFormularza("Na Twoim koncie nie zapisano numeru telefonu dla powiadomień SMS. Wybierz kanał „Tylko E-mail” lub uzupełnij telefon w profilu.", "blad");
    return false;
  }

  // WARUNEK DODATKOWY 2: Weryfikacja daty (przyszłość + wyłącznie dni robocze NBP)
  const dzis = new Date().toISOString().split("T")[0];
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

  // WARUNEK DODATKOWY 3: Logiczna weryfikacja progu kursowego względem rynku NBP
  if (waluta && KURSY_REFERENCYJNE[waluta]) {
    const kursAktualny = KURSY_REFERENCYJNE[waluta];
    if (kierunek === "powyzej" && prog <= kursAktualny * 0.7) {
      pokazKomunikatFormularza(`Docelowy próg kursowy (${formatujProgKursu(prog)} zł) jest znacznie niższy od obecnego kursu rynkowego ${waluta} (${formatujProgKursu(kursAktualny)} zł) dla warunku „powyżej”. Sprawdź poprawność wprowadzonej wartości.`, "blad");
      document.getElementById("alert-prog")?.focus();
      return false;
    }
    if (kierunek === "ponizej" && prog >= kursAktualny * 1.3) {
      pokazKomunikatFormularza(`Docelowy próg kursowy (${formatujProgKursu(prog)} zł) jest znacznie wyższy od obecnego kursu rynkowego ${waluta} (${formatujProgKursu(kursAktualny)} zł) dla warunku „poniżej”. Sprawdź poprawność wprowadzonej wartości.`, "blad");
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
    kierunek: document.getElementById("alert-kierunek")?.value || "powyzej",
    prog: parseFloat(document.getElementById("alert-prog")?.value || "0"),
    kwota: parseFloat(document.getElementById("alert-kwota")?.value || "0") || null,
    dataWaznosci: document.getElementById("alert-data-waznosci")?.value || "",
    kanal: form.querySelector('input[name="kanal"]:checked')?.value || "email",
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
  const etykietyKanalu = {
    email: `E-mail (${uzytkownik.email})`,
    sms: `SMS (${uzytkownik.telefon || "z profilu"})`,
    oba: `E-mail (${uzytkownik.email}) oraz SMS (${uzytkownik.telefon || "z profilu"})`
  };

  const etykietyRodzaju = {
    sredni: "kurs średni NBP (Tabela A)",
    sprzedaz: "kurs sprzedaży (Tabela C)",
    kupno: "kurs kupna (Tabela C)"
  };

  const kierunekTekst = daneAlertu.kierunek === "powyzej" ? "Wzrost powyżej (≥)" : "Spadek poniżej (≤)";

  const poleOsoba = document.getElementById("podsumowanie-osoba");
  if (poleOsoba) { poleOsoba.textContent = uzytkownik.imieNazwisko; }

  const poleKontakt = document.getElementById("podsumowanie-kontakt");
  if (poleKontakt) { poleKontakt.textContent = etykietyKanalu[daneAlertu.kanal] || uzytkownik.email; }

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

  // Jeśli strona działa na serwerze Express/Render, próbujemy zapisać alert przez /api/alerty
  if (window.location.protocol !== "file:") {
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
}

// Inicjalizacja zdarzeń po załadowaniu DOM
document.addEventListener("DOMContentLoaded", function () {
  const form = document.getElementById("formularz-alertu");
  if (!form) {
    return;
  }

  // Ustawienie początkowego stanu dostępu oraz reakcja na zmianę sesji z common.js
  zaktualizujWidokDostepu(pobierzAktywneKonto());
  document.addEventListener("kursywalut:zmianaSesji", function (zdarzenie) {
    zaktualizujWidokDostepu(zdarzenie.detail);
  });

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
      const kod = selectWaluta.value;
      if (kod && KURSY_REFERENCYJNE[kod]) {
        const sugerowany = formatujProgKursu(KURSY_REFERENCYJNE[kod] * 1.01);
        inputProg.placeholder = "np. " + sugerowany;
      }
    });
  }
});
