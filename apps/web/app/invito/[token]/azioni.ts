"use server";

import { redirect } from "next/navigation";
import { ErroreUtente, getDb, trovaUtente, usaInvito } from "@/lib/dominio";
import { tenta, type Esito } from "@/lib/modulo";
import { impostaSessione } from "@/lib/sessione";

export async function impostaPassword(_precedente: Esito, dati: FormData): Promise<Esito> {
  return tenta(async () => {
    const password = String(dati.get("password") ?? "");
    if (password !== dati.get("ripetuta")) throw new ErroreUtente("Le due password non coincidono.");
    const db = await getDb();
    const id = await usaInvito(String(dati.get("token") ?? ""), password, db);
    await impostaSessione((await trovaUtente(id, db))!);
    redirect("/pannello");
  });
}
