// Origine separata per i contenuti SCORM: un secondo indirizzo che porta alla
// stessa applicazione. Lì il codice dei pacchetti non trova né la sessione né le
// pagine di Aula. Nessun import: questo modulo lo usa anche proxy.ts.
export type OrigineScorm = { scorm: string; aula: string };

const LOCALI = ["localhost", "127.0.0.1", "[::1]"];

function origine(valore: string | undefined): URL | null {
  try {
    const url = new URL(valore?.trim() ?? "");
    return url.protocol === "https:" || (url.protocol === "http:" && LOCALI.includes(url.hostname)) ? url : null;
  } catch {
    return null;
  }
}

/** Configurazione, oppure il motivo per cui i contenuti restano sull'indirizzo di Aula. */
export function leggiOrigineScorm(ambiente: Record<string, string | undefined> = process.env): { config: OrigineScorm | null; stato: string } {
  const spenta = (motivo: string) => ({ config: null, stato: `sullo stesso indirizzo di Aula: ${motivo}` });
  if (!ambiente.AULA_SCORM_URL?.trim()) return spenta("carica solo pacchetti di cui ti fidi. Per separarli serve AULA_SCORM_URL.");
  const [scorm, aula] = [origine(ambiente.AULA_SCORM_URL), origine(ambiente.AULA_URL)];
  if (!scorm) return spenta("AULA_SCORM_URL non è un indirizzo https valido.");
  if (!aula) return spenta("manca AULA_URL, l'indirizzo pubblico di Aula.");
  // I cookie non distinguono la porta: serve proprio un altro nome.
  if (scorm.hostname === aula.hostname) return spenta("AULA_SCORM_URL deve avere un nome diverso da AULA_URL.");
  const comune = dominioComune(scorm.hostname, aula.hostname);
  const consiglio = comune ? `. Condivide ${comune} con Aula: meglio un dominio del tutto diverso.` : "";
  return { config: { scorm: scorm.origin, aula: aula.origin }, stato: `su un indirizzo separato, ${scorm.origin}${consiglio}` };
}

/**
 * I pacchetti fatti da altri girano con la sessione dell'allievo se non hanno un
 * indirizzo loro: in esercizio si caricano solo quando c'è. Quelli creati da Aula sì.
 */
export const pacchettiEsterniAmmessi = (ambiente: Record<string, string | undefined> = process.env): boolean =>
  ambiente.NODE_ENV !== "production" || leggiOrigineScorm(ambiente).config !== null;

/** Parte finale uguale dei due nomi, almeno due etichette: "ente.it" per aula.ente.it e corsi.ente.it. */
function dominioComune(a: string, b: string): string | null {
  if (/^[\d.]+$|^\[/.test(a) || /^[\d.]+$|^\[/.test(b)) return null;
  const [x, y] = [a.split(".").reverse(), b.split(".").reverse()];
  let uguali = 0;
  while (uguali < Math.min(x.length, y.length) && x[uguali] === y[uguali]) uguali++;
  return uguali >= 2 ? x.slice(0, uguali).reverse().join(".") : null;
}

export const PERCORSO_ESTERNO = "/scorm-esterno/";

/**
 * Le richieste che cambiano qualcosa si accettano solo dalle pagine dello stesso
 * indirizzo. Il cookie di sessione è `sameSite: lax`, che non ferma un altro
 * sottodominio dell'ente. Webhook e programmi non mandano questa intestazione.
 */
export function origineAmmessa(metodo: string, secFetchSite: string | null): boolean {
  return ["GET", "HEAD", "OPTIONS"].includes(metodo) || secFetchSite === null || secFetchSite === "same-origin" || secFetchSite === "none";
}

/** Sull'indirizzo dei contenuti si servono solo i contenuti, sugli altri mai. */
export function percorsoAmmesso(host: string | null, percorso: string, config: OrigineScorm | null): boolean {
  const suiContenuti = config !== null && host?.toLowerCase() === new URL(config.scorm).host;
  return suiContenuti === percorso.startsWith(PERCORSO_ESTERNO);
}
