-- KursyWalut - schemat bazy PostgreSQL.
-- Wykonywany automatycznie przy starcie serwera (server.js), dlatego każda
-- instrukcja używa IF NOT EXISTS i można ją bezpiecznie uruchamiać wielokrotnie.

-- Konta użytkowników (hasło przechowywane wyłącznie jako skrót bcrypt)
CREATE TABLE IF NOT EXISTS uzytkownicy (
  id            SERIAL PRIMARY KEY,
  imie_nazwisko VARCHAR(100) NOT NULL,
  email         VARCHAR(254) NOT NULL UNIQUE,
  haslo_hash    VARCHAR(100) NOT NULL,
  utworzono     TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

-- Numer telefonu był potrzebny tylko do alertów SMS, które usunięto.
-- Usuwamy kolumnę także z bazy utworzonej wcześniejszą wersją schematu.
ALTER TABLE uzytkownicy DROP COLUMN IF EXISTS telefon;

-- Potwierdzanie adresu e-mail (link aktywacyjny). Konta założone przed wprowadzeniem
-- potwierdzania dostają TRUE (DEFAULT przy dodaniu kolumny), nowe konta zapisują FALSE jawnie w INSERT.
ALTER TABLE uzytkownicy ADD COLUMN IF NOT EXISTS email_potwierdzony BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE uzytkownicy ALTER COLUMN email_potwierdzony SET DEFAULT FALSE;
-- Przechowujemy wyłącznie skrót SHA-256 tokenu, nie sam token
ALTER TABLE uzytkownicy ADD COLUMN IF NOT EXISTS token_potwierdzenia CHAR(64);
ALTER TABLE uzytkownicy ADD COLUMN IF NOT EXISTS token_wygasa TIMESTAMPTZ;
CREATE INDEX IF NOT EXISTS idx_uzytkownicy_token ON uzytkownicy (token_potwierdzenia);

-- Alerty kursowe zapisane z formularz.html (jeden użytkownik może mieć wiele alertów)
CREATE TABLE IF NOT EXISTS alerty (
  id              SERIAL PRIMARY KEY,
  uzytkownik_id   INTEGER      NOT NULL REFERENCES uzytkownicy(id) ON DELETE CASCADE,
  waluta          CHAR(3)      NOT NULL,
  rodzaj_kursu    VARCHAR(10)  NOT NULL,
  kierunek        VARCHAR(10)  NOT NULL,
  prog            NUMERIC(12,4) NOT NULL,
  kwota           NUMERIC(14,2),
  data_waznosci   DATE,
  kanal           VARCHAR(10)  NOT NULL,
  czestotliwosc   VARCHAR(20)  NOT NULL,
  uwagi           VARCHAR(500) NOT NULL DEFAULT '',
  zgoda_marketing BOOLEAN      NOT NULL DEFAULT FALSE,
  utworzono       TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

-- Stan wysyłki powiadomień e-mail (dodane po pierwszej wersji, dlatego ALTER ... IF NOT EXISTS)
ALTER TABLE alerty ADD COLUMN IF NOT EXISTS aktywny BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE alerty ADD COLUMN IF NOT EXISTS ostatnio_wyslano DATE;

-- Sesje logowania (format wymagany przez bibliotekę connect-pg-simple)
CREATE TABLE IF NOT EXISTS session (
  sid    VARCHAR      NOT NULL PRIMARY KEY,
  sess   JSON         NOT NULL,
  expire TIMESTAMP(6) NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_session_expire ON session (expire);
