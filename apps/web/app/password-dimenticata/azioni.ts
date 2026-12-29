"use server";

import { chiediNuovaPassword, getDb } from "@/lib/dominio";
import { campo, tenta, type Esito } from "@/lib/modulo";
import { indirizzoClient } from "@/lib/richiesta";

export async function chiediLink(_precedente: Esito, dati: FormData): Promise<Esito> {
  return tenta(async () => {
    const indirizzo = await indirizzoClient();
    await chiediNuovaPassword(campo(dati, "email", 200), indirizzo, await getDb());
    // Uguale per tutti: non si rivela quali email hanno un account.
    return { ok: "Se l'indirizzo appartiene a un account, tra pochi minuti arriva un messaggio con il link. Guarda anche nella posta indesiderata." };
  });
}
