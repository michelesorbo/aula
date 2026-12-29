// Sessione dell'utente: cookie firmato (HMAC-SHA256), httpOnly.
// L'identità di chi chiama viene SEMPRE da qui, mai dal corpo della richiesta
// né da ciò che scrive un modello.
//
// A ogni richiesta si ricontrolla l'account sul database: chi viene sospeso, chi
// cambia password o ha l'accesso scaduto perde subito la sessione.
//
// Accanto all'accesso con email e password c'è quello dimostrativo, senza
// password: con NODE_ENV=production è disattivato (salvo AULA_ACCESSO_DEMO=1).
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { consensiMancanti, getDb, RUOLI, trovaUtente, utenteAttivo, type Regione, type Ruolo, type Utente } from "@/lib/dominio";
import { firma, firmaValida } from "@/lib/permessi-firmati";

export type { Ruolo };
type Cookie = { ruolo: Ruolo; id: string; scade: number; versione: number };
export type Sessione = { ruolo: Ruolo; id: string; nome: string; email: string; ambitoRegione: Regione | null };

const PRODUZIONE = process.env.NODE_ENV === "production";
// Con il prefisso __Host- il browser rifiuta un cookie scritto da un altro
// sottodominio, per esempio dal codice di un pacchetto SCORM. Richiede https.
const COOKIE = PRODUZIONE ? "__Host-aula_sessione" : "aula_sessione";
const ATTRIBUTI = { httpOnly: true, sameSite: "lax", secure: PRODUZIONE, path: "/" } as const;
const DURATA_SECONDI = 8 * 3600;

export function accessoDemoAbilitato(): boolean {
  return process.env.NODE_ENV !== "production" || process.env.AULA_ACCESSO_DEMO === "1";
}

export function codificaSessione(sessione: Cookie): string {
  const valore = Buffer.from(JSON.stringify(sessione)).toString("base64url");
  return `${valore}.${firma(valore).toString("base64url")}`;
}

export function decodificaSessione(token: string | undefined, adesso = Date.now()): Cookie | null {
  if (!token) return null;
  const [valore, firmaRicevuta] = token.split(".");
  if (!valore || !firmaRicevuta) return null;
  if (!firmaValida(valore, firmaRicevuta)) return null;
  try {
    const s = JSON.parse(Buffer.from(valore, "base64url").toString("utf8")) as Partial<Cookie>;
    if (!RUOLI.includes(s.ruolo as Ruolo)) return null;
    if (typeof s.id !== "string" || typeof s.scade !== "number" || typeof s.versione !== "number") return null;
    if (s.scade < adesso) return null;
    return { ruolo: s.ruolo!, id: s.id, scade: s.scade, versione: s.versione };
  } catch {
    return null;
  }
}

// `cache`: una sola lettura per richiesta, anche se la chiamano layout e pagina.
export const leggiSessione = cache(async (): Promise<Sessione | null> => {
  const cookie = decodificaSessione((await cookies()).get(COOKIE)?.value);
  if (!cookie) return null;
  const utente = await trovaUtente(cookie.id, await getDb());
  if (!utente || !utenteAttivo(utente) || utente.ruolo !== cookie.ruolo || utente.versione_sessione !== cookie.versione) return null;
  return { ruolo: utente.ruolo, id: utente.id, nome: utente.nome, email: utente.email, ambitoRegione: utente.ambito_regione };
});

/** Sessione con uno dei ruoli indicati. Gli allievi devono aver accettato privacy e condizioni. */
export async function richiediRuolo(...ruoli: Ruolo[]): Promise<Sessione> {
  const sessione = await leggiSessione();
  if (!sessione) redirect("/accesso");
  if (!ruoli.includes(sessione.ruolo)) redirect("/pannello");
  if (sessione.ruolo === "allievo" && (await consensiMancanti(sessione.id, await getDb())).length > 0) redirect("/consensi");
  return sessione;
}

export async function impostaSessione(utente: Pick<Utente, "ruolo" | "id" | "versione_sessione">): Promise<void> {
  const cookie: Cookie = { ruolo: utente.ruolo, id: utente.id, versione: utente.versione_sessione, scade: Date.now() + DURATA_SECONDI * 1000 };
  (await cookies()).set(COOKIE, codificaSessione(cookie), { ...ATTRIBUTI, maxAge: DURATA_SECONDI });
}

export async function terminaSessione(): Promise<void> {
  // Non `delete`: senza `secure` il browser ignora le modifiche a un cookie __Host-.
  (await cookies()).set(COOKIE, "", { ...ATTRIBUTI, maxAge: 0 });
}
