"use server";

import { redirect } from "next/navigation";
import { ErroreUtente, getDb, registraConsensi } from "@/lib/dominio";
import { spunta, tenta, type Esito } from "@/lib/modulo";
import { leggiSessione } from "@/lib/sessione";

export async function accetta(_precedente: Esito, dati: FormData): Promise<Esito> {
  return tenta(async () => {
    const sessione = await leggiSessione();
    if (!sessione) redirect("/accesso");
    if (!spunta(dati, "privacy") || !spunta(dati, "condizioni")) throw new ErroreUtente("Per entrare nei corsi servono entrambe le conferme.");
    await registraConsensi(sessione.id, await getDb());
    redirect("/pannello");
  });
}
