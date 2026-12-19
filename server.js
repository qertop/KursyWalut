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
 *   APP_URL        - (opcjonalnie) publiczny adres strony do linków w e-mailach;
 *                    na Render domyślnie używany jest RENDER_EXTERNAL_URL
 */

const path = require("path");
const fs = require("fs");
const crypto = require("crypto");
const express = require("express");
const session = require("express-session");
const PgSession = require("connect-pg-simple")(session);
const { Pool } = require("pg");
const bcrypt = require("bcryptjs");
const helmet = require("helmet");
const { rateLimit } = require("express-rate-limit");
const { sprawdzAlerty, wyslijEmail } = require("./powiadomienia");
const { czyPopularneHaslo } = require("./hasla-popularne");

const PORT = process.env.PORT || 3000;
const PRODUKCJA = process.env.NODE_ENV === "production";

if (!process.env.DATABASE_URL) {
  console.error("Brak zmiennej DATABASE_URL - ustaw adres bazy PostgreSQL.");
  process.exit(1);
}
// Sekret sesji jest wymagany zawsze (także lokalnie), żeby nigdy nie użyć jawnego sekretu z repozytorium
if (!process.env.SESSION_SECRET || process.env.SESSION_SECRET.length < 32) {
  console.error("Brak zmiennej SESSION_SECRET (minimum 32 znaki). Wygeneruj ją poleceniem:\n" +
    "  node -e \"console.log(require('crypto').randomBytes(32).toString('hex'))\"");
  process.exit(1);
}

// Publiczny adres strony do linków w e-mailach. Nie bierzemy go z nagłówka Host,
// bo napastnik mógłby podmienić domenę w linku aktywacyjnym (Host header injection).
const ADRES_APLIKACJI = (process.env.APP_URL || process.env.RENDER_EXTERNAL_URL ||
  "http://localhost:" + PORT).replace(/\/+$/, "");

// Pula połączeń z bazą. Wewnętrzny adres Render nie wymaga SSL, zewnętrzny tak.
const pula = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_SSL === "true" ? { rejectUnauthorized: false } : false
});

const app = express();

// Render stoi za proxy HTTPS - bez tego ciasteczko "secure" nie zostałoby wysłane
app.set("trust proxy", 1);
app.disable("x-powered-by");

// Nagłówki bezpieczeństwa: CSP, HSTS, X-Frame-Options, X-Content-Type-Options, Referrer-Policy i inne.
// Wszystkie skrypty i style są lokalne, więc polityka CSP nie potrzebuje wyjątków.
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      "default-src": ["'self'"],
      "script-src": ["'self'"],
      "style-src": ["'self'"],
      "img-src": ["'self'", "data:"],
      "connect-src": ["'self'"],
      "font-src": ["'self'"],
      "object-src": ["'none'"],
      "base-uri": ["'self'"],
      "form-action": ["'self'"],
      "frame-ancestors": ["'none'"],
      "upgrade-insecure-requests": PRODUKCJA ? [] : null
    }
  },
  xFrameOptions: { action: "deny" },
  strictTransportSecurity: PRODUKCJA ? { maxAge: 31536000, includeSubDomains: true } : false
}));
app.use((req, res, next) => {
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=()");
  next();
});

app.use(express.json({ limit: "20kb" }));
// Żądanie bez treści JSON (np. text/plain) daje pusty obiekt zamiast undefined, więc kod nie rzuca wyjątku
app.use(function (req, res, next) {
  if (req.body === undefined || req.body === null || typeof req.body !== "object") {
    req.body = {};
  }
  next();
});

app.use(session({
  store: new PgSession({ pool: pula, tableName: "session" }),
  name: "kw.sid",
  secret: process.env.SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    sameSite: "lax",
    secure: PRODUKCJA,
    maxAge: 1000 * 60 * 60 * 24 * 7 // 7 dni
  }
}));

/* ---------- Dziennik zdarzeń bezpieczeństwa ---------- */

/**
 * Zapisuje zdarzenie bezpieczeństwa w logach serwera jako jedną linię JSON (bez haseł i tokenów).
 * @param {string} typ - rodzaj zdarzenia, np. "logowanie_nieudane"
 * @param {Object} req - żądanie Express (do adresu IP)
 * @param {Object} [dane] - dodatkowe pola, np. { email }
 */
function zdarzenieBezpieczenstwa(typ, req, dane) {
  console.warn(JSON.stringify(Object.assign({
    zdarzenie: typ,
    czas: new Date().toISOString(),
    ip: req.ip
  }, dane || {})));
}

/* ---------- Limity liczby żądań (ochrona przed atakiem słownikowym i masową rejestracją) ---------- */

/**
 * Tworzy limiter żądań z polskim komunikatem i wpisem w dzienniku zdarzeń.
 * @param {number} limit - maksymalna liczba żądań w oknie czasowym
 * @param {number} minuty - długość okna czasowego
 * @returns {Function} middleware Express
 */
function utworzLimiter(limit, minuty) {
  return rateLimit({
    windowMs: minuty * 60 * 1000,
    limit: limit,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    handler: function (req, res) {
      zdarzenieBezpieczenstwa("limit_przekroczony", req, { sciezka: req.path });
      res.status(429).json({ blad: "Za dużo prób. Spróbuj ponownie za " + minuty + " minut." });
    }
  });
}

const limitLogowania = utworzLimiter(10, 15);
const limitRejestracji = utworzLimiter(5, 60);

/* ---------- Walidacja danych (te same reguły co w public/js/auth.js) ---------- */

const WZOR_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const MIN_DLUGOSC_HASLA = 10;

/**
 * Sprawdza hasło według zaleceń NIST SP 800-63B: minimum 10 znaków, najwyżej 72 bajty
 * (limit algorytmu bcrypt), hasło spoza listy najpopularniejszych i niezawierające adresu e-mail.
 * @param {string} haslo - hasło z formularza
 * @param {string} email - e-mail użytkownika (hasło nie może go zawierać)
 * @returns {string|null} komunikat błędu albo null, gdy hasło jest poprawne
 */
function bladHasla(haslo, email) {
  if (typeof haslo !== "string" || haslo.length < MIN_DLUGOSC_HASLA) {
    return "Hasło musi mieć co najmniej " + MIN_DLUGOSC_HASLA + " znaków.";
  }
  if (Buffer.byteLength(haslo, "utf8") > 72) {
    return "Hasło jest za długie (maksymalnie 72 bajty, polskie litery liczą się podwójnie).";
  }
  const lokalnaCzesc = String(email || "").split("@")[0];
  if (czyPopularneHaslo(haslo) || (lokalnaCzesc.length >= 4 && haslo.toLowerCase().includes(lokalnaCzesc))) {
    return "To hasło jest zbyt łatwe do odgadnięcia. Wybierz inne, np. kilka losowych słów.";
  }
  return null;
}

// Skrót porównywany, gdy konto nie istnieje - logowanie trwa wtedy tyle samo (brak enumeracji kont po czasie)
const SKROT_ZASTEPCZY = bcrypt.hashSync(crypto.randomBytes(16).toString("hex"), 10);
const WAZNOSC_LINKU_H = 24;
const MAKS_AKTYWNYCH_ALERTOW = 5;

/**
 * Tworzy jednorazowy token potwierdzenia adresu e-mail, zapisuje jego skrót w bazie
 * i wysyła link aktywacyjny na adres użytkownika.
 * @param {Object} wiersz - rekord użytkownika (id, email, imie_nazwisko)
 * @returns {Promise<void>}
 */
async function wyslijLinkPotwierdzenia(wiersz) {
  const token = crypto.randomBytes(32).toString("base64url");
  const skrot = crypto.createHash("sha256").update(token).digest("hex");
  await pula.query(
    "UPDATE uzytkownicy SET token_potwierdzenia = $1, token_wygasa = NOW() + make_interval(hours => $2) WHERE id = $3",
    [skrot, WAZNOSC_LINKU_H, wiersz.id]
  );
  const link = ADRES_APLIKACJI + "/api/potwierdz-email?token=" + token;
  await wyslijEmail(wiersz.email, wiersz.imie_nazwisko, {
    temat: "Potwierdź adres e-mail w KursyWalut",
    tresc: [
      "Dzień dobry,",
      "",
      "ktoś (prawdopodobnie Ty) założył konto w serwisie KursyWalut na ten adres e-mail.",
      "Aby aktywować konto i alerty kursowe, otwórz link (ważny " + WAZNOSC_LINKU_H + " godziny):",
      link,
      "",
      "Jeśli to nie Ty, zignoruj tę wiadomość - konto bez potwierdzenia nie otrzyma żadnych powiadomień.",
      "",
      "KursyWalut – projekt na przedmiot Aplikacje internetowe"
    ].join("\n")
  });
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
 * POST /api/register - zakłada konto i wysyła link aktywacyjny na podany adres e-mail.
 * Body: { imieNazwisko, email, haslo }
 * Odpowiedź jest taka sama dla nowego i zajętego adresu, więc nie da się sprawdzić, kto ma konto.
 */
app.post("/api/register", limitRejestracji, async function (req, res, next) {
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
    const komunikatHasla = bladHasla(haslo, email);
    if (komunikatHasla) {
      return res.status(400).json({ blad: komunikatHasla });
    }

    const hash = await bcrypt.hash(haslo, 10);
    const wynik = await pula.query(
      "INSERT INTO uzytkownicy (imie_nazwisko, email, haslo_hash, email_potwierdzony) VALUES ($1, $2, $3, FALSE) " +
      "ON CONFLICT (email) DO NOTHING RETURNING id, email, imie_nazwisko",
      [imieNazwisko, email, hash]
    );

    if (wynik.rowCount === 0) {
      zdarzenieBezpieczenstwa("rejestracja_zajety_email", req, { email: email });
    } else {
      zdarzenieBezpieczenstwa("rejestracja", req, { email: email });
      await wyslijLinkPotwierdzenia(wynik.rows[0]);
    }

    res.status(202).json({
      wymagaPotwierdzenia: true,
      komunikat: "Sprawdź skrzynkę " + email + ". Jeśli adres nie był wcześniej zarejestrowany, " +
        "wysłaliśmy na niego link aktywacyjny ważny " + WAZNOSC_LINKU_H + " godziny."
    });
  } catch (blad) {
    next(blad);
  }
});

/**
 * GET /api/potwierdz-email?token=... - aktywuje konto po kliknięciu linku z e-maila.
 */
app.get("/api/potwierdz-email", async function (req, res, next) {
  try {
    const token = String(req.query.token || "");
    if (!/^[A-Za-z0-9_-]{43}$/.test(token)) {
      return res.redirect(303, "/logowanie.html?potwierdzenie=blad");
    }
    const skrot = crypto.createHash("sha256").update(token).digest("hex");
    const wynik = await pula.query(
      "UPDATE uzytkownicy SET email_potwierdzony = TRUE, token_potwierdzenia = NULL, token_wygasa = NULL " +
      "WHERE token_potwierdzenia = $1 AND token_wygasa > NOW() RETURNING email",
      [skrot]
    );
    if (wynik.rowCount === 0) {
      return res.redirect(303, "/logowanie.html?potwierdzenie=blad");
    }
    zdarzenieBezpieczenstwa("email_potwierdzony", req, { email: wynik.rows[0].email });
    res.redirect(303, "/logowanie.html?potwierdzenie=ok");
  } catch (blad) {
    next(blad);
  }
});

/**
 * POST /api/login - loguje użytkownika.
 * Body: { email, haslo }. Ten sam komunikat dla złego e-maila i hasła (nie zdradzamy, które konto istnieje).
 */
app.post("/api/login", limitLogowania, async function (req, res, next) {
  try {
    const email = normalizujEmail(req.body.email);
    const haslo = typeof req.body.haslo === "string" ? req.body.haslo : "";

    const wynik = await pula.query("SELECT * FROM uzytkownicy WHERE email = $1", [email]);
    const wiersz = wynik.rows[0];
    // bcrypt wykonuje się zawsze (także dla nieistniejącego konta), więc czas odpowiedzi nie zdradza, czy konto istnieje
    const poprawne = await bcrypt.compare(haslo, wiersz ? wiersz.haslo_hash : SKROT_ZASTEPCZY);

    if (!wiersz || !poprawne) {
      zdarzenieBezpieczenstwa("logowanie_nieudane", req, { email: email });
      return res.status(401).json({ blad: "Nieprawidłowy adres e-mail lub hasło." });
    }
    if (!wiersz.email_potwierdzony) {
      // Hasło jest poprawne, więc wysyłamy świeży link (poprzedni mógł wygasnąć)
      await wyslijLinkPotwierdzenia(wiersz);
      return res.status(403).json({
        blad: "Konto nie jest jeszcze aktywne. Wysłaliśmy nowy link aktywacyjny na adres " + wiersz.email + "."
      });
    }

    zdarzenieBezpieczenstwa("logowanie", req, { email: email });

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

    const aktywne = await pula.query(
      "SELECT COUNT(*)::int AS liczba FROM alerty WHERE uzytkownik_id = $1 AND aktywny",
      [req.session.uzytkownikId]
    );
    if (aktywne.rows[0].liczba >= MAKS_AKTYWNYCH_ALERTOW) {
      return res.status(409).json({
        blad: "Możesz mieć najwyżej " + MAKS_AKTYWNYCH_ALERTOW + " aktywnych alertów. Usuń jeden z nich w sekcji „Moje alerty”."
      });
    }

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
 * GET /api/alerty - lista alertów zalogowanego użytkownika (do zarządzania nimi na stronie formularza).
 */
app.get("/api/alerty", wymagajLogowania, async function (req, res, next) {
  try {
    const wynik = await pula.query(
      "SELECT id, waluta, rodzaj_kursu, kierunek, prog, czestotliwosc, aktywny, " +
      "to_char(data_waznosci, 'YYYY-MM-DD') AS data_waznosci FROM alerty WHERE uzytkownik_id = $1 ORDER BY id DESC",
      [req.session.uzytkownikId]
    );
    res.json({ alerty: wynik.rows.map(function (w) {
      return { id: w.id, waluta: w.waluta, rodzajKursu: w.rodzaj_kursu, kierunek: w.kierunek, prog: Number(w.prog),
        czestotliwosc: w.czestotliwosc, aktywny: w.aktywny, dataWaznosci: w.data_waznosci };
    }) });
  } catch (blad) {
    next(blad);
  }
});

/**
 * DELETE /api/alerty/:id - usuwa alert. Warunek uzytkownik_id = sesja nie pozwala usunąć cudzego alertu (IDOR).
 */
app.delete("/api/alerty/:id", wymagajLogowania, async function (req, res, next) {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ blad: "Niepoprawny identyfikator alertu." });
    }
    const wynik = await pula.query("DELETE FROM alerty WHERE id = $1 AND uzytkownik_id = $2", [id, req.session.uzytkownikId]);
    if (wynik.rowCount === 0) {
      return res.status(404).json({ blad: "Nie znaleziono alertu." });
    }
    res.json({ ok: true });
  } catch (blad) {
    next(blad);
  }
});

/**
 * DELETE /api/konto - trwale usuwa konto i wszystkie alerty (RODO, art. 17). Wymaga podania hasła.
 * Body: { haslo }
 */
app.delete("/api/konto", wymagajLogowania, limitLogowania, async function (req, res, next) {
  try {
    const haslo = typeof req.body.haslo === "string" ? req.body.haslo : "";
    const wynik = await pula.query("SELECT haslo_hash, email FROM uzytkownicy WHERE id = $1", [req.session.uzytkownikId]);
    const wiersz = wynik.rows[0];
    if (!wiersz || !(await bcrypt.compare(haslo, wiersz.haslo_hash))) {
      return res.status(401).json({ blad: "Nieprawidłowe hasło." });
    }
    await pula.query("DELETE FROM uzytkownicy WHERE id = $1", [req.session.uzytkownikId]);
    zdarzenieBezpieczenstwa("konto_usuniete", req, { email: wiersz.email });
    req.session.destroy(function () {
      res.clearCookie("kw.sid");
      res.json({ ok: true });
    });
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
    zdarzenieBezpieczenstwa("cron_odmowa", req);
    return res.status(401).json({ blad: "Brak uprawnień." });
  }
  try {
    const podsumowanie = await sprawdzAlerty(pula);
    console.log("Sprawdzanie alertów:", podsumowanie);
    // Szczegóły tylko w logach serwera - log GitHub Actions jest publiczny
    res.json({ ok: true });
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
  if (res.headersSent) { return next(blad); }
  // Błędy klienta z parsera treści (np. zły JSON - 400, za duże żądanie - 413) zwracamy z ich własnym kodem
  const status = blad.status >= 400 && blad.status < 500 ? blad.status : 500;
  if (status === 500) { console.error(blad); }
  const komunikaty = { 413: "Żądanie jest za duże.", 415: "Nieobsługiwany format danych." };
  res.status(status).json({
    blad: status === 500 ? "Błąd serwera. Spróbuj ponownie za chwilę." : (komunikaty[status] || "Niepoprawne dane żądania.")
  });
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
