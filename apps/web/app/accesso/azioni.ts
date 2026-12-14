"use server";

import { redirect } from "next/navigation";
import { getDb } from "@/lib/dominio";
import { accessoDemoAbilitato, impostaSessione, ISPETTORE_DEMO, terminaSessione, type Ruolo } from "@/lib/sessione";

async function trovaUtente(id: string): Promise<{ ruolo: Ruolo; nome: string } | null> {
  if (id === ISPETTORE_DEMO.id) return { ruolo: "ispettore", nome: ISPETTORE_DEMO.nome };
  const db = await getDb();
  if (/^ALL-\d{4}$/.test(id)) {
    const [riga] = await db.query<{ nome: string }>("SELECT nome FROM allievi WHERE id = $1", [id]);
    return riga ? { ruolo: "allievo", nome: riga.nome } : null;
  }
  if (/^DOC-\d{4}$/.test(id)) {
    const [riga] = await db.query<{ nome: string }>("SELECT nome FROM docenti WHERE id = $1", [id]);
    return riga ? { ruolo: "docente", nome: riga.nome } : null;
  }
  return null;
}

/** Accesso demo: si sceglie un utente inventato, senza password. */
export async function entra(datiModulo: FormData): Promise<void> {
  if (!accessoDemoAbilitato()) throw new Error("Accesso demo disattivato");
  const id = String(datiModulo.get("utente") ?? "");
  const utente = await trovaUtente(id);
  if (!utente) redirect("/accesso?errore=1");

  await impostaSessione({ ruolo: utente.ruolo, id, nome: utente.nome });
  const db = await getDb();
  await db.query("INSERT INTO audit_log (attore, azione, dettagli) VALUES ($1, 'accesso_demo', $2::jsonb)", [
    id,
    JSON.stringify({ ruolo: utente.ruolo }),
  ]);
  redirect(utente.ruolo === "allievo" ? "/corsi" : "/edizioni");
}

export async function esci(): Promise<void> {
  await terminaSessione();
  redirect("/accesso");
}
