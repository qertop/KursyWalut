-- KursyWalut - schemat bazy PostgreSQL.
-- Wykonywany automatycznie przy starcie serwera (server.js), dlatego każda
-- instrukcja używa IF NOT EXISTS i można ją bezpiecznie uruchamiać wielokrotnie.

-- Konta użytkowników (hasło przechowywane wyłącznie jako skrót bcrypt)
CREATE TABLE IF NOT EXISTS uzytkownicy (
  id            SERIAL PRIMARY KEY,
  imie_nazwisko VARCHAR(100) NOT NULL,
  email         VARCHAR(254) NOT NULL UNIQUE,
  telefon       VARCHAR(20)  NOT NULL,
  haslo_hash    VARCHAR(100) NOT NULL,
  utworzono     TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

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

-- Sesje logowania (format wymagany przez bibliotekę connect-pg-simple)
CREATE TABLE IF NOT EXISTS session (
  sid    VARCHAR      NOT NULL PRIMARY KEY,
  sess   JSON         NOT NULL,
  expire TIMESTAMP(6) NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_session_expire ON session (expire);
