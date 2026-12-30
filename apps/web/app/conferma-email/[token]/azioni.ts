"use server";

import { confermaEmail, getDb } from "@/lib/dominio";
import { tenta, type Esito } from "@/lib/modulo";
import { leggiSessione } from "@/lib/sessione";

export async function conferma(_precedente: Esito, dati: FormData): Promise<Esito> {
  return tenta(async () => {
    await confermaEmail(String(dati.get("token") ?? ""), (await leggiSessione())?.id ?? null, await getDb());
    return { ok: "Indirizzo confermato. Puoi chiudere questa pagina o entrare in Aula." };
  });
}
