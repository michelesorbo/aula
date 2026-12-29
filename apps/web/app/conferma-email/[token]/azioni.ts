"use server";

import { confermaEmail, getDb } from "@/lib/dominio";
import { tenta, type Esito } from "@/lib/modulo";

export async function conferma(_precedente: Esito, dati: FormData): Promise<Esito> {
  return tenta(async () => {
    await confermaEmail(String(dati.get("token") ?? ""), await getDb());
    return { ok: "Indirizzo confermato. Puoi chiudere questa pagina o entrare in Aula." };
  });
}
