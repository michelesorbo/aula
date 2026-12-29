"use server";

import { cambiaPassword, ErroreUtente, getDb, trovaUtente } from "@/lib/dominio";
import { tenta, type Esito } from "@/lib/modulo";
import { impostaSessione, richiediRuolo } from "@/lib/sessione";

export async function nuovaPassword(_precedente: Esito, dati: FormData): Promise<Esito> {
  return tenta(async () => {
    const sessione = await richiediRuolo("allievo", "docente", "amministratore", "ispettore");
    const nuova = String(dati.get("nuova") ?? "");
    if (nuova !== dati.get("ripetuta")) throw new ErroreUtente("Le due password non coincidono.");
    const db = await getDb();
    await cambiaPassword(sessione.id, String(dati.get("attuale") ?? ""), nuova, db);
    // Le altre sessioni aperte si chiudono; questa prosegue.
    await impostaSessione((await trovaUtente(sessione.id, db))!);
    return { ok: "Password cambiata. Gli altri dispositivi sono stati disconnessi." };
  });
}
