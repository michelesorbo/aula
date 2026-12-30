// Permessi firmati (HMAC-SHA256) e a scadenza, da mettere in un indirizzo dove i
// cookie non arrivano. Ognuno vale per una cosa sola. Nessun import da Next.
import { createHmac, timingSafeEqual } from "node:crypto";

function segreto(): string {
  const valore = process.env.AULA_SESSIONE_SEGRETO;
  if (valore && valore.length >= 32) return valore;
  if (process.env.NODE_ENV === "production") {
    throw new Error("AULA_SESSIONE_SEGRETO mancante o più corto di 32 caratteri");
  }
  return "solo-sviluppo-locale-non-usare-in-produzione";
}

export const firma = (valore: string): Buffer => createHmac("sha256", segreto()).update(valore).digest();

export function firmaValida(valore: string, ricevuta: string): boolean {
  const attesa = firma(valore);
  const data = Buffer.from(ricevuta, "base64url");
  return attesa.length === data.length && timingSafeEqual(attesa, data);
}

function crea(scopo: string, soggetto: string, durataMs: number): string {
  const scade = Date.now() + durataMs;
  return `${scade}.${firma(`${scopo}:${soggetto}:${scade}`).toString("base64url")}`;
}
function valido(scopo: string, soggetto: string, permesso: string): boolean {
  const [scade = "", ricevuta = ""] = permesso.split(".");
  return /^\d{13}$/.test(scade) && Number(scade) >= Date.now() && firmaValida(`${scopo}:${soggetto}:${scade}`, ricevuta);
}

// --- Anteprima dei pacchetti SCORM ---------------------------------------------
// Il codice di un pacchetto non deve girare con la sessione di un docente o di un
// amministratore. L'anteprima ha quindi un'origine isolata (CSP sandbox), dove i
// cookie non arrivano: a dare accesso ai file è questo permesso firmato e breve.
const DURATA_ANTEPRIMA_MS = 60 * 60_000;
export const permessoAnteprima = (pacchettoId: string): string => crea("anteprima", pacchettoId, DURATA_ANTEPRIMA_MS);
export const anteprimaPermessa = (permesso: string, pacchettoId: string): boolean => valido("anteprima", pacchettoId, permesso);

// --- Contenuti SCORM su un'origine separata ------------------------------------
// Vale per un solo tentativo: leggere i file di quel pacchetto e salvarne i
// progressi. Dura quanto una sessione, perché un contenuto lungo non si interrompa,
// e come la sessione non vale più se l'utente cambia password o viene sospeso: per
// questo porta con sé `versione_sessione`, che chi lo usa confronta con il database.
const DURATA_SCORM_MS = 8 * 3600_000;
const FORMATO_TENTATIVO = /^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})~(\d{1,9})~(.+)$/;
export const permessoScorm = (tentativoId: string, versione: number): string =>
  `${tentativoId}~${versione}~${crea("scorm", `${tentativoId}:${versione}`, DURATA_SCORM_MS)}`;

/** Tentativo e versione della sessione a cui si riferisce il permesso, o null se è falso o scaduto. */
export function tentativoDaPermesso(permesso: string): { tentativoId: string; versione: number } | null {
  const [, tentativoId, versione, resto] = FORMATO_TENTATIVO.exec(permesso) ?? [];
  return tentativoId && resto && valido("scorm", `${tentativoId}:${versione}`, resto) ? { tentativoId, versione: Number(versione) } : null;
}
