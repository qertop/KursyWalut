/**
 * KursyWalut - sprawdzanie alertów kursowych i wysyłka powiadomień e-mail.
 *
 * Raz dziennie (wywołanie POST /api/cron/sprawdz-alerty z GitHub Actions) serwer:
 *   1. pobiera bieżące tabele A (kurs średni) i C (kupno/sprzedaż) z API NBP,
 *   2. wyłącza alerty, którym minęła data ważności,
 *   3. dla każdego aktywnego alertu sprawdza warunek „powyżej” / „poniżej” progu,
 *   4. wysyła e-mail przez API Brevo (darmowy Render blokuje SMTP, więc używamy HTTPS),
 *   5. zapisuje datę wysyłki, a alert „jednorazowy” wyłącza.
 * Jeden alert dostaje najwyżej jeden e-mail na jedną tabelę NBP.
 *
 * Zmienne środowiskowe:
 *   BREVO_API_KEY - klucz API z panelu Brevo (bez niego e-maile są tylko wypisywane w logach)
 *   MAIL_NADAWCA  - zweryfikowany w Brevo adres nadawcy
 */

const ADRES_NBP = "https://api.nbp.pl/api/exchangerates/tables/";
const ADRES_BREVO = "https://api.brevo.com/v3/smtp/email";

const OPISY_RODZAJU = {
  sredni: "kurs średni NBP (Tabela A)",
  kupno: "kurs kupna NBP (Tabela C)",
  sprzedaz: "kurs sprzedaży NBP (Tabela C)"
};

/**
 * Pobiera najnowszą tabelę kursów NBP.
 * @param {string} tabela - "A" albo "C"
 * @returns {Promise<Object>} obiekt tabeli z API NBP (effectiveDate, rates)
 */
async function pobierzTabeleNBP(tabela) {
  const odpowiedz = await fetch(ADRES_NBP + tabela + "/?format=json", {
    headers: { Accept: "application/json" }
  });
  if (!odpowiedz.ok) {
    throw new Error("API NBP zwróciło status " + odpowiedz.status + " dla tabeli " + tabela);
  }
  const dane = await odpowiedz.json();
  return dane[0];
}

/**
 * Pobiera bieżące kursy wszystkich walut z tabel A i C.
 * @returns {Promise<Object>} { data: "RRRR-MM-DD", kursy: { EUR: { sredni, kupno, sprzedaz }, ... } }
 */
async function pobierzBiezaceKursy() {
  const [tabelaA, tabelaC] = await Promise.all([pobierzTabeleNBP("A"), pobierzTabeleNBP("C")]);
  const kursy = {};
  tabelaA.rates.forEach(function (pozycja) {
    kursy[pozycja.code] = { sredni: pozycja.mid, kupno: null, sprzedaz: null };
  });
  tabelaC.rates.forEach(function (pozycja) {
    if (!kursy[pozycja.code]) {
      kursy[pozycja.code] = { sredni: null };
    }
    kursy[pozycja.code].kupno = pozycja.bid;
    kursy[pozycja.code].sprzedaz = pozycja.ask;
  });
  // Za datę notowań przyjmujemy datę tabeli A (kursy średnie publikowane ok. 12:00)
  return { data: tabelaA.effectiveDate, kursy: kursy };
}

/**
 * Sprawdza, czy kurs spełnia warunek alertu.
 * @param {number} kurs - bieżący kurs w PLN
 * @param {string} kierunek - "powyzej" albo "ponizej"
 * @param {number} prog - próg z alertu
 * @returns {boolean} true, gdy trzeba wysłać powiadomienie
 */
function czyWarunekSpelniony(kurs, kierunek, prog) {
  return kierunek === "powyzej" ? kurs >= prog : kurs <= prog;
}

/**
 * Formatuje kurs: 6 miejsc po przecinku dla małych kursów (np. JPY), 4 dla pozostałych.
 * @param {number} wartosc - kurs w PLN
 * @returns {string} sformatowany kurs
 */
function formatujKurs(wartosc) {
  return Number(wartosc).toFixed(wartosc < 0.1 ? 6 : 4);
}

/**
 * Buduje treść e-maila z powiadomieniem (zwykły tekst, więc dane użytkownika nie są interpretowane jako HTML).
 * Notatka użytkownika celowo nie trafia do e-maila (nie przesyłamy dowolnego tekstu z formularza).
 * @param {Object} alert - wiersz alertu połączony z danymi użytkownika
 * @param {number} kurs - bieżący kurs
 * @param {string} dataNotowania - data tabeli NBP
 * @returns {Object} { temat, tresc }
 */
function zbudujWiadomosc(alert, kurs, dataNotowania) {
  const warunek = alert.kierunek === "powyzej" ? "osiągnął lub przekroczył próg" : "spadł do progu lub poniżej";
  const temat = "Alert KursyWalut: " + alert.waluta + " " + formatujKurs(kurs) + " zł";
  const linie = [
    "Dzień dobry " + alert.imie_nazwisko + ",",
    "",
    "Twój alert kursowy został spełniony: " + OPISY_RODZAJU[alert.rodzaj_kursu] + " waluty " +
      alert.waluta + " " + warunek + " " + formatujKurs(Number(alert.prog)) + " zł.",
    "Kurs z tabeli NBP z dnia " + dataNotowania + ": " + formatujKurs(kurs) + " zł.",
    ""
  ];
  if (alert.kwota) {
    const wartosc = (Number(alert.kwota) * kurs).toFixed(2);
    linie.push("Szacowana wartość " + Number(alert.kwota) + " " + alert.waluta + ": " + wartosc + " zł.");
  }
  linie.push(alert.czestotliwosc === "jednorazowo"
    ? "To był alert jednorazowy, więc został wyłączony."
    : "Alert jest aktywny do " + alert.data_waznosci_tekst + ".");
  linie.push("Alerty możesz wyłączyć lub usunąć po zalogowaniu na stronie formularza alertów.");
  linie.push("", "KursyWalut – projekt na przedmiot Aplikacje internetowe");
  return { temat: temat, tresc: linie.join("\n") };
}

/**
 * Wysyła e-mail przez API Brevo. Bez klucza API tylko wypisuje wiadomość w logach (tryb testowy).
 * @param {string} doEmail - adres odbiorcy
 * @param {string} doNazwa - imię i nazwisko odbiorcy
 * @param {Object} wiadomosc - { temat, tresc }
 * @returns {Promise<void>}
 */
async function wyslijEmail(doEmail, doNazwa, wiadomosc) {
  if (!process.env.BREVO_API_KEY || !process.env.MAIL_NADAWCA) {
    console.log("[tryb testowy, bez BREVO_API_KEY] e-mail do " + doEmail + ": " + wiadomosc.temat);
    // Lokalnie wypisujemy całą treść, żeby dało się kliknąć link aktywacyjny bez skrzynki e-mail
    if (process.env.NODE_ENV !== "production") {
      console.log(wiadomosc.tresc);
    }
    return;
  }
  const odpowiedz = await fetch(ADRES_BREVO, {
    method: "POST",
    headers: {
      "api-key": process.env.BREVO_API_KEY,
      "Content-Type": "application/json",
      Accept: "application/json"
    },
    body: JSON.stringify({
      sender: { email: process.env.MAIL_NADAWCA, name: "KursyWalut" },
      to: [{ email: doEmail, name: doNazwa }],
      subject: wiadomosc.temat,
      textContent: wiadomosc.tresc
    })
  });
  if (!odpowiedz.ok) {
    throw new Error("Brevo zwróciło status " + odpowiedz.status + ": " + (await odpowiedz.text()));
  }
}

/**
 * Sprawdza wszystkie aktywne alerty i wysyła powiadomienia dla spełnionych warunków.
 * @param {Object} pula - pula połączeń pg
 * @returns {Promise<Object>} podsumowanie: { dataNotowania, sprawdzone, wyslane, bledy, wygasle }
 */
async function sprawdzAlerty(pula) {
  const { data: dataNotowania, kursy } = await pobierzBiezaceKursy();

  // Alerty po terminie ważności przestają być aktywne
  const wygasle = await pula.query(
    "UPDATE alerty SET aktywny = FALSE WHERE aktywny AND data_waznosci < CURRENT_DATE"
  );

  // Aktywne alerty potwierdzonych kont, które nie dostały jeszcze e-maila dla tej tabeli NBP
  const wynik = await pula.query(
    "SELECT a.*, to_char(a.data_waznosci, 'YYYY-MM-DD') AS data_waznosci_tekst, " +
    "u.email, u.imie_nazwisko FROM alerty a JOIN uzytkownicy u ON u.id = a.uzytkownik_id " +
    "WHERE a.aktywny AND u.email_potwierdzony AND (a.ostatnio_wyslano IS NULL OR a.ostatnio_wyslano < $1)",
    [dataNotowania]
  );

  const podsumowanie = { dataNotowania: dataNotowania, sprawdzone: wynik.rowCount, wyslane: 0, bledy: 0, wygasle: wygasle.rowCount };

  for (const alert of wynik.rows) {
    const kursWaluty = kursy[alert.waluta];
    const kurs = kursWaluty ? kursWaluty[alert.rodzaj_kursu] : null;
    if (typeof kurs !== "number" || !czyWarunekSpelniony(kurs, alert.kierunek, Number(alert.prog))) {
      continue;
    }
    try {
      await wyslijEmail(alert.email, alert.imie_nazwisko, zbudujWiadomosc(alert, kurs, dataNotowania));
      await pula.query(
        "UPDATE alerty SET ostatnio_wyslano = $1, aktywny = $2 WHERE id = $3",
        [dataNotowania, alert.czestotliwosc !== "jednorazowo", alert.id]
      );
      podsumowanie.wyslane += 1;
    } catch (blad) {
      // Błąd jednego e-maila nie zatrzymuje pozostałych, alert spróbujemy ponownie przy kolejnym wywołaniu
      console.error("Nie wysłano alertu " + alert.id + ":", blad.message);
      podsumowanie.bledy += 1;
    }
  }
  return podsumowanie;
}

module.exports = { sprawdzAlerty, czyWarunekSpelniony, wyslijEmail };
