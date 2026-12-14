// Sessione dell'utente: cookie firmato (HMAC-SHA256), httpOnly.
// L'identità di chi chiama viene SEMPRE da qui, mai dal corpo della richiesta
// né da ciò che scrive un modello.
//
// L'accesso è dimostrativo: si sceglie un utente demo senza password.
// CAL-07 chiede la verifica dell'identità all'accesso: in produzione va
// sostituito con un'autenticazione vera, e infatti con NODE_ENV=production
// l'accesso demo è disattivato (salvo AULA_ACCESSO_DEMO=1).
import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";

export type Ruolo = "allievo" | "docente" | "ispettore";
export type Sessione = { ruolo: Ruolo; id: string; nome: string; scade: number };

const COOKIE = "aula_sessione";
const DURATA_SECONDI = 8 * 3600;

// Ruolo "ispettore" in sola visione per l'Amministrazione (CAL-05, CAM-03).
export const ISPETTORE_DEMO = { id: "ISP-DEMO", nome: "Ispettore regionale (demo)" };

export function accessoDemoAbilitato(): boolean {
  return process.env.NODE_ENV !== "production" || process.env.AULA_ACCESSO_DEMO === "1";
}

function segreto(): string {
  const valore = process.env.AULA_SESSIONE_SEGRETO;
  if (valore && valore.length >= 32) return valore;
  if (process.env.NODE_ENV === "production") {
    throw new Error("AULA_SESSIONE_SEGRETO mancante o più corto di 32 caratteri");
  }
  return "solo-sviluppo-locale-non-usare-in-produzione";
}

const firma = (valore: string) => createHmac("sha256", segreto()).update(valore).digest();

export function codificaSessione(sessione: Sessione): string {
  const valore = Buffer.from(JSON.stringify(sessione)).toString("base64url");
  return `${valore}.${firma(valore).toString("base64url")}`;
}

export function decodificaSessione(token: string | undefined, adesso = Date.now()): Sessione | null {
  if (!token) return null;
  const [valore, firmaRicevuta] = token.split(".");
  if (!valore || !firmaRicevuta) return null;
  const attesa = firma(valore);
  const ricevuta = Buffer.from(firmaRicevuta, "base64url");
  if (attesa.length !== ricevuta.length || !timingSafeEqual(attesa, ricevuta)) return null;
  try {
    const s = JSON.parse(Buffer.from(valore, "base64url").toString("utf8")) as Partial<Sessione>;
    if (s.ruolo !== "allievo" && s.ruolo !== "docente" && s.ruolo !== "ispettore") return null;
    if (typeof s.id !== "string" || typeof s.nome !== "string" || typeof s.scade !== "number") return null;
    if (s.scade < adesso) return null;
    return { ruolo: s.ruolo, id: s.id, nome: s.nome, scade: s.scade };
  } catch {
    return null;
  }
}

export async function leggiSessione(): Promise<Sessione | null> {
  return decodificaSessione((await cookies()).get(COOKIE)?.value);
}

/** Sessione con uno dei ruoli indicati, altrimenti rimanda alla pagina di accesso. */
export async function richiediRuolo(...ruoli: Ruolo[]): Promise<Sessione> {
  const sessione = await leggiSessione();
  if (!sessione || !ruoli.includes(sessione.ruolo)) redirect("/accesso");
  return sessione;
}

export async function impostaSessione(dati: Omit<Sessione, "scade">): Promise<void> {
  const sessione: Sessione = { ...dati, scade: Date.now() + DURATA_SECONDI * 1000 };
  (await cookies()).set(COOKIE, codificaSessione(sessione), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: DURATA_SECONDI,
  });
}

export async function terminaSessione(): Promise<void> {
  (await cookies()).delete(COOKIE);
}
