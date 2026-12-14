// Client dei web service del Moodle DI PROVA (Lezione 1). Mai la produzione.
// Solo lettura: le funzioni ammesse sono in un elenco chiuso.
// Endpoint e parametri REST (server.php, wstoken, wsfunction, moodlewsrestformat)
// verificati sulla documentazione Moodle; i permessi del token sull'ambiente di prova.
const FUNZIONI_AMMESSE = new Set(["core_course_get_courses", "core_enrol_get_enrolled_users"]);
const TIMEOUT_MS = 10_000;

export class ErroreMoodle extends Error {
  readonly codice: string;
  constructor(codice: string, messaggio: string) {
    super(`Moodle di prova: ${messaggio}`);
    this.name = "ErroreMoodle";
    this.codice = codice;
  }
}

function indirizzoBase(): URL {
  const base = process.env.MOODLE_TEST_URL;
  if (!base) throw new Error("MOODLE_TEST_URL mancante");
  const url = new URL(base);
  const locale = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  // Il token viaggia nel corpo: in chiaro solo verso la propria macchina.
  if (url.protocol !== "https:" && !locale) throw new Error("MOODLE_TEST_URL deve usare https");
  return url;
}

export async function chiamaMoodle(
  funzione: string,
  parametri: Record<string, string> = {},
): Promise<unknown> {
  if (!FUNZIONI_AMMESSE.has(funzione)) {
    throw new Error(`Funzione Moodle non ammessa: ${funzione}`);
  }
  const base = indirizzoBase();
  const token = process.env.MOODLE_TEST_TOKEN;
  if (!token) throw new Error("MOODLE_TEST_TOKEN mancante");

  const corpo = new URLSearchParams({
    ...parametri,
    wstoken: token,
    wsfunction: funzione,
    moodlewsrestformat: "json",
  });
  // Il token viaggia nel corpo della richiesta, non nell'URL: così non finisce nei log.
  const risposta = await fetch(new URL("/webservice/rest/server.php", base), {
    method: "POST",
    body: corpo,
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!risposta.ok) throw new ErroreMoodle(`http_${risposta.status}`, `HTTP ${risposta.status}`);

  const dati: unknown = await risposta.json();
  // I web service segnalano gli errori (token non valido, permessi) con HTTP 200
  // e un oggetto { exception, errorcode, message }.
  if (dati !== null && typeof dati === "object" && !Array.isArray(dati) && ("exception" in dati || "errorcode" in dati)) {
    const errore = dati as { errorcode?: unknown; message?: unknown };
    throw new ErroreMoodle(String(errore.errorcode ?? "sconosciuto"), String(errore.message ?? "errore senza messaggio"));
  }
  // Titoli, descrizioni e post restituiti da Moodle sono scritti dagli utenti: testo non fidato.
  return dati;
}
