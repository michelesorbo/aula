"use server";

import { redirect } from "next/navigation";
import { getDb } from "@/lib/dominio";
import { tenta, type Esito } from "@/lib/modulo";
import { richiediRuolo } from "@/lib/sessione";

const TUTTI = ["allievo", "docente", "amministratore", "ispettore"] as const;

export async function segnaLette(): Promise<Esito> {
  return tenta(async () => {
    const sessione = await richiediRuolo(...TUTTI);
    const db = await getDb();
    await db.query("UPDATE notifiche SET letta_il = now() WHERE utente_id = $1 AND letta_il IS NULL", [sessione.id]);
    return { ok: "Tutte lette." };
  });
}

/** Segna come letta e apre la pagina collegata. */
export async function apriNotifica(dati: FormData): Promise<void> {
  const sessione = await richiediRuolo(...TUTTI);
  const db = await getDb();
  const id = String(dati.get("id") ?? "");
  if (!/^\d{1,15}$/.test(id)) redirect("/notifiche");
  const [n] = await db.query<{ link: string | null }>(
    "UPDATE notifiche SET letta_il = coalesce(letta_il, now()) WHERE id = $1 AND utente_id = $2 RETURNING link",
    [id, sessione.id],
  );
  redirect(n?.link ?? "/notifiche");
}
