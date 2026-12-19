/**
 * KursyWalut - wykrywanie haseł łatwych do odgadnięcia (zalecenie NIST SP 800-63B, pkt 3.1.1.2:
 * odrzucać hasła z list popularnych haseł zamiast wymuszać reguły złożoności).
 *
 * Hasło uznajemy za popularne, gdy:
 *   - po usunięciu cyfr i znaków specjalnych zostaje mniej niż 4 litery (np. "A1234567890"),
 *   - ma mniej niż 4 różne znaki (np. "aaaaaaaaaa1"),
 *   - jego część literowa jest popularnym słowem (np. "Haslo12345!", "Qwerty2026"),
 *   - jest na liście popularnych haseł o długości co najmniej 10 znaków.
 */

const POPULARNE_SLOWA = new Set([
  "password", "passw", "haslo", "hasło", "haselko", "qwerty", "qwertyuiop", "qwertyui", "asdfgh", "asdfghjkl",
  "zxcvbn", "zxcvbnm", "qazwsx", "zaqwsx", "qwe", "qwer", "qwert", "asdf", "abcd", "abcde", "abcdef", "abcdefgh",
  "admin", "administrator", "root", "user", "uzytkownik", "użytkownik", "login", "test", "tester", "welcome",
  "letmein", "iloveyou", "kocham", "kochamcie", "kochanie", "polska", "polskaa", "monkey", "dragon", "football",
  "pilka", "piłka", "master", "superman", "batman", "sunshine", "princess", "starwars", "pokemon", "minecraft",
  "kursywalut", "kursy", "waluta", "waluty", "kurs", "nbp", "bank", "zaq", "wsx", "cde", "xsw", "mateusz", "michal",
  "michał", "marcin", "kasia", "agnieszka", "tomek", "piotr", "pawel", "paweł", "kacper", "jakub", "kuba", "ania",
  "anna", "maciek", "lukasz", "łukasz", "dawid", "bartek", "wiosna", "lato", "jesien", "zima", "styczen", "grudzien"
]);

const POPULARNE_HASLA = new Set([
  "1q2w3e4r5t", "1q2w3e4r5t6y", "1qaz2wsx3edc", "zaq12wsxcde3", "zaq1@wsx", "zaq1@wsxcde3", "1qazxsw23edc",
  "qwerty123456", "qwertyuiop1", "password123", "password1234", "passw0rd123", "haslo12345", "haslo123456",
  "iloveyou123", "abcd123456", "abc1234567", "a123456789", "q123456789", "q1w2e3r4t5", "q1w2e3r4t5y6",
  "1234qwerasdf", "qwer1234asdf", "asdf1234qwer", "1234567890", "0987654321", "11111111111", "123123123123"
]);

/**
 * Sprawdza, czy hasło jest łatwe do odgadnięcia.
 * @param {string} haslo - hasło do sprawdzenia
 * @returns {boolean} true, gdy hasło jest popularne lub przewidywalne
 */
function czyPopularneHaslo(haslo) {
  const male = String(haslo).toLowerCase();
  const litery = male.replace(/[^a-ząćęłńóśźż]/g, "");
  return POPULARNE_HASLA.has(male) ||
    new Set(male).size < 4 ||
    litery.length < 4 ||
    POPULARNE_SLOWA.has(litery);
}

module.exports = { czyPopularneHaslo };
