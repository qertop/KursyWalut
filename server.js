/**
 * KursyWalut - serwer Express (hosting: Render Web Service + Render PostgreSQL).
 * Serwuje statyczny frontend z katalogu public/ oraz API kont i alertów
 * zgodnie z kontraktem opisanym w CONTRIBUTING.md (sekcja 3a):
 *   POST /api/register, POST /api/login, POST /api/logout, GET /api/me, POST /api/alerty
 *
 * Wymagane zmienne środowiskowe:
 *   DATABASE_URL   - adres bazy PostgreSQL (na Render: Internal Database URL)
 *   SESSION_SECRET - losowy sekret do podpisywania ciasteczka sesji
 *   PORT           - port HTTP (Render ustawia go automatycznie)
 *   CRON_TOKEN     - sekret, którym GitHub Actions uruchamia sprawdzanie alertów
 *   BREVO_API_KEY, MAIL_NADAWCA - wysyłka e-maili (patrz powiadomienia.js)
 */

const path = require("path");
const fs = require("fs");
const crypto = require("crypto");
const express = require("express");
const session = require("express-session");
const PgSession = require("connect-pg-simple")(session);
const { Pool } = require("pg");
const bcrypt = require("bcryptjs");
const { sprawdzAlerty } = require("./powiadomienia");

const PORT = process.env.PORT || 3000;
const PRODUKCJA = process.env.NODE_ENV === "production";

if (!process.env.DATABASE_URL) {
  console.error("Brak zmiennej DATABASE_URL - ustaw adres bazy PostgreSQL.");
  process.exit(1);
}
if (PRODUKCJA && !process.env.SESSION_SECRET) {
  console.error("Brak zmiennej SESSION_SECRET - wymagana w trybie produkcyjnym.");
  process.exit(1);
}

// Pula połączeń z bazą. Wewnętrzny adres Render nie wymaga SSL, zewnętrzny tak.
const pula = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_SSL === "true" ? { rejectUnauthorized: false } : false
});

const app = express();

// Render stoi za proxy HTTPS - bez tego ciasteczko "secure" nie zostałoby wysłane
app.set("trust proxy", 1);
app.use(express.json({ limit: "20kb" }));

app.use(session({
  store: new PgSession({ pool: pula, tableName: "session" }),
  name: "kw.sid",
  secret: process.env.SESSION_SECRET || "lokalny-sekret-deweloperski",
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    sameSite: "lax",
    secure: PRODUKCJA,
    maxAge: 1000 * 60 * 60 * 24 * 7 // 7 dni
  }
}));

/* ---------- Walidacja danych (te same reguły co w public/js/auth.js) ---------- */

const WZOR_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Sprawdza siłę hasła: minimum 8 znaków, wielka litera i cyfra.
 * @param {string} haslo - hasło z formularza
 * @returns {boolean} true, jeśli hasło spełnia wymagania
 */
function czySilneHaslo(haslo) {
  return typeof haslo === "string" && haslo.length >= 8 && haslo.length <= 72 &&
    /[A-ZĄĆĘŁŃÓŚŹŻ]/.test(haslo) && /[0-9]/.test(haslo);
}

/**
 * Normalizuje adres e-mail (przycięcie spacji, małe litery).
 * @param {*} email - wartość z body żądania
 * @returns {string} znormalizowany e-mail
 */
function normalizujEmail(email) {
  return String(email || "").trim().toLowerCase();
}

/**
 * Zamienia wiersz z tabeli uzytkownicy na obiekt zwracany przez API.
 * @param {Object} wiersz - rekord z bazy
 * @returns {Object} { imieNazwisko, email }
 */
function doJsonUzytkownika(wiersz) {
  return { imieNazwisko: wiersz.imie_nazwisko, email: wiersz.email };
}

/**
 * Zapisuje użytkownika w sesji, generując wcześniej nowy identyfikator sesji
 * (ochrona przed atakiem session fixation).
 * @param {Object} req - żądanie Express
 * @param {Object} wiersz - rekord użytkownika z bazy
 * @returns {Promise<void>}
 */
function zalogujWSesji(req, wiersz) {
  return new Promise(function (resolve, reject) {
    req.session.regenerate(function (blad) {
      if (blad) { return reject(blad); }
      req.session.uzytkownikId = wiersz.id;
      req.session.uzytkownik = doJsonUzytkownika(wiersz);
      req.session.save(function (bladZapisu) {
        return bladZapisu ? reject(bladZapisu) : resolve();
      });
    });
  });
}

/**
 * Middleware: przepuszcza tylko zalogowanych użytkowników, pozostałym zwraca 401.
 */
function wymagajLogowania(req, res, next) {
  if (!req.session.uzytkownikId) {
    return res.status(401).json({ blad: "Musisz być zalogowany." });
  }
  next();
}

/* ---------- Endpointy API ---------- */

/**
 * POST /api/register - zakłada konto i od razu loguje użytkownika.
 * Body: { imieNazwisko, email, haslo }
 */
app.post("/api/register", async function (req, res, next) {
  try {
    const imieNazwisko = String(req.body.imieNazwisko || "").trim();
    const email = normalizujEmail(req.body.email);
    const haslo = req.body.haslo;

    if (imieNazwisko.length < 3 || imieNazwisko.length > 100) {
      return res.status(400).json({ blad: "Podaj imię i nazwisko (3-100 znaków)." });
    }
    if (!WZOR_EMAIL.test(email) || email.length > 254) {
      return res.status(400).json({ blad: "Podaj poprawny adres e-mail." });
    }
    if (!czySilneHaslo(haslo)) {
      return res.status(400).json({ blad: "Hasło musi mieć 8-72 znaki, wielką literę i cyfrę." });
    }

    const hash = await bcrypt.hash(haslo, 10);
    const wynik = await pula.query(
      "INSERT INTO uzytkownicy (imie_nazwisko, email, haslo_hash) VALUES ($1, $2, $3) " +
      "ON CONFLICT (email) DO NOTHING RETURNING *",
      [imieNazwisko, email, hash]
    );

    if (wynik.rowCount === 0) {
      return res.status(409).json({ blad: "Konto z tym adresem e-mail już istnieje." });
    }

    await zalogujWSesji(req, wynik.rows[0]);
    res.status(201).json({ uzytkownik: doJsonUzytkownika(wynik.rows[0]) });
  } catch (blad) {
    next(blad);
  }
});

/**
 * POST /api/login - loguje użytkownika.
 * Body: { email, haslo }. Ten sam komunikat dla złego e-maila i hasła (nie zdradzamy, które konto istnieje).
 */
app.post("/api/login", async function (req, res, next) {
  try {
    const email = normalizujEmail(req.body.email);
    const haslo = typeof req.body.haslo === "string" ? req.body.haslo : "";

    const wynik = await pula.query("SELECT * FROM uzytkownicy WHERE email = $1", [email]);
    const wiersz = wynik.rows[0];
    const poprawne = wiersz ? await bcrypt.compare(haslo, wiersz.haslo_hash) : false;

    if (!poprawne) {
      return res.status(401).json({ blad: "Nieprawidłowy adres e-mail lub hasło." });
    }

    await zalogujWSesji(req, wiersz);
    res.json({ uzytkownik: doJsonUzytkownika(wiersz) });
  } catch (blad) {
    next(blad);
  }
});

/**
 * POST /api/logout - kończy sesję i usuwa ciasteczko.
 */
app.post("/api/logout", function (req, res, next) {
  req.session.destroy(function (blad) {
    if (blad) { return next(blad); }
    res.clearCookie("kw.sid");
    res.json({ ok: true });
  });
});

/**
 * GET /api/me - zwraca zalogowanego użytkownika albo { uzytkownik: null } dla gościa.
 * Gość dostaje 200 zamiast 401, żeby przeglądarka nie logowała błędu w konsoli na każdej stronie.
 */
app.get("/api/me", function (req, res) {
  res.json({ uzytkownik: req.session.uzytkownik || null });
});

const DOZWOLONE_ALERTU = {
  waluta: ["EUR", "USD", "GBP", "CHF", "JPY", "AUD"],
  rodzajKursu: ["sredni", "kupno", "sprzedaz"],
  kierunek: ["powyzej", "ponizej"],
  czestotliwosc: ["natychmiast", "raz-dziennie", "jednorazowo"]
};

/**
 * POST /api/alerty - zapisuje alert kursowy zalogowanego użytkownika.
 * Body: { waluta, rodzajKursu, kierunek, prog, kwota, dataWaznosci, czestotliwosc, uwagi, zgodaMarketing }
 * Powiadomienia są wyłącznie e-mailowe, więc kolumna kanal zawsze ma wartość "email".
 */
app.post("/api/alerty", wymagajLogowania, async function (req, res, next) {
  try {
    const b = req.body;
    for (const pole of Object.keys(DOZWOLONE_ALERTU)) {
      if (!DOZWOLONE_ALERTU[pole].includes(b[pole])) {
        return res.status(400).json({ blad: "Niepoprawna wartość pola: " + pole + "." });
      }
    }
    const prog = Number(b.prog);
    if (!Number.isFinite(prog) || prog <= 0) {
      return res.status(400).json({ blad: "Próg kursu musi być liczbą większą od zera." });
    }
    const kwota = b.kwota === null || b.kwota === undefined || b.kwota === "" ? null : Number(b.kwota);
    if (kwota !== null && (!Number.isFinite(kwota) || kwota < 0)) {
      return res.status(400).json({ blad: "Niepoprawna kwota." });
    }
    const dataWaznosci = /^\d{4}-\d{2}-\d{2}$/.test(b.dataWaznosci || "") ? b.dataWaznosci : null;
    const uwagi = String(b.uwagi || "").slice(0, 500);

    const wynik = await pula.query(
      "INSERT INTO alerty (uzytkownik_id, waluta, rodzaj_kursu, kierunek, prog, kwota, data_waznosci, " +
      "kanal, czestotliwosc, uwagi, zgoda_marketing) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING id",
      [req.session.uzytkownikId, b.waluta, b.rodzajKursu, b.kierunek, prog, kwota, dataWaznosci,
        "email", b.czestotliwosc, uwagi, Boolean(b.zgodaMarketing)]
    );
    res.status(201).json({ id: wynik.rows[0].id });
  } catch (blad) {
    next(blad);
  }
});

/**
 * Sprawdza nagłówek "Authorization: Bearer <CRON_TOKEN>" w stałym czasie (bez zdradzania tokenu przez pomiar czasu).
 * @param {Object} req - żądanie Express
 * @returns {boolean} true, gdy token jest poprawny
 */
function czyPoprawnyTokenCron(req) {
  const oczekiwany = process.env.CRON_TOKEN;
  const naglowek = String(req.get("authorization") || "");
  if (!oczekiwany || !naglowek.startsWith("Bearer ")) {
    return false;
  }
  const a = crypto.createHash("sha256").update(naglowek.slice(7)).digest();
  const b = crypto.createHash("sha256").update(oczekiwany).digest();
  return crypto.timingSafeEqual(a, b);
}

/**
 * POST /api/cron/sprawdz-alerty - sprawdza alerty i wysyła e-maile.
 * Wywoływany raz dziennie przez GitHub Actions (.github/workflows/alerty.yml).
 */
app.post("/api/cron/sprawdz-alerty", async function (req, res, next) {
  if (!czyPoprawnyTokenCron(req)) {
    return res.status(401).json({ blad: "Brak uprawnień." });
  }
  try {
    const podsumowanie = await sprawdzAlerty(pula);
    console.log("Sprawdzanie alertów:", podsumowanie);
    res.json(podsumowanie);
  } catch (blad) {
    next(blad);
  }
});

// Nieznany adres pod /api zwraca JSON zamiast strony HTML
app.use("/api", function (req, res) {
  res.status(404).json({ blad: "Nie znaleziono endpointu." });
});

/* ---------- Pliki statyczne ---------- */

app.use(express.static(path.join(__dirname, "public"), { extensions: ["html"] }));

// Ogólna obsługa błędów - szczegóły tylko w logach serwera, użytkownik dostaje krótki komunikat
app.use(function (blad, req, res, next) {
  console.error(blad);
  if (res.headersSent) { return next(blad); }
  const status = blad.type === "entity.parse.failed" ? 400 : 500;
  res.status(status).json({ blad: status === 400 ? "Niepoprawne dane żądania." : "Błąd serwera. Spróbuj ponownie za chwilę." });
});

/**
 * Tworzy tabele (db/schema.sql) i uruchamia serwer HTTP.
 */
async function start() {
  const schemat = fs.readFileSync(path.join(__dirname, "db", "schema.sql"), "utf8");
  await pula.query(schemat);
  app.listen(PORT, function () {
    console.log("KursyWalut działa na porcie " + PORT);
  });
}

start().catch(function (blad) {
  console.error("Nie udało się uruchomić serwera:", blad);
  process.exit(1);
});
