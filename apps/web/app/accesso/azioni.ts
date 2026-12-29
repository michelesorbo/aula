"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { autentica, getDb, registraAudit, trovaUtente, utenteAttivo } from "@/lib/dominio";
import { campo, tenta, type Esito } from "@/lib/modulo";
import { accessoDemoAbilitato, impostaSessione, terminaSessione } from "@/lib/sessione";
import { ritornoSicuro } from "@/lib/vendite";

/** Accesso con email e password. */
export async function accedi(_precedente: Esito, dati: FormData): Promise<Esito> {
  return tenta(async () => {
    const indirizzo = (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim() || "locale";
    const password = dati.get("password");
    const utente = await autentica(campo(dati, "email", 200), typeof password === "string" ? password : "", indirizzo, await getDb());
    await impostaSessione(utente);
    redirect(ritornoSicuro(dati.get("torna")) || "/pannello");
  });
}

/** Accesso demo: si sceglie un utente inventato, senza password. Vale solo per gli indirizzi @example.test. */
export async function entra(datiModulo: FormData): Promise<void> {
  if (!accessoDemoAbilitato()) throw new Error("Accesso demo disattivato");
  const db = await getDb();
  const utente = await trovaUtente(String(datiModulo.get("utente") ?? ""), db);
  if (!utente || !utente.email.endsWith("@example.test") || !utenteAttivo(utente)) redirect("/accesso?errore=1");
  await impostaSessione(utente);
  await registraAudit(db, utente.id, "accesso_demo", { ruolo: utente.ruolo });
  redirect(ritornoSicuro(datiModulo.get("torna")) || "/pannello");
}

export async function esci(): Promise<void> {
  await terminaSessione();
  redirect("/accesso");
}
