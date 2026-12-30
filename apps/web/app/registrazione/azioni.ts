"use server";

import { redirect } from "next/navigation";
import { ErroreUtente, getDb, leggiImpostazioni, registraAllievo, registraConsensi } from "@/lib/dominio";
import { campo, spunta, tenta, type Esito } from "@/lib/modulo";
import { indirizzoClient } from "@/lib/richiesta";
import { impostaSessione } from "@/lib/sessione";
import { ritornoSicuro } from "@/lib/vendite";

export async function registrati(_precedente: Esito, dati: FormData): Promise<Esito> {
  return tenta(async () => {
    const db = await getDb();
    if (!(await leggiImpostazioni(db)).vendite.registrazioneAperta) throw new ErroreUtente("La registrazione non è attiva.");
    const password = String(dati.get("password") ?? "");
    if (password !== dati.get("ripetuta")) throw new ErroreUtente("Le due password non coincidono.");
    if (!spunta(dati, "privacy") || !spunta(dati, "condizioni")) throw new ErroreUtente("Per creare l'account servono entrambe le conferme.");
    const indirizzo = await indirizzoClient();
    const utente = await registraAllievo({ nome: campo(dati, "nome", 120), email: campo(dati, "email", 200), password }, indirizzo, db);
    await registraConsensi(utente.id, db);
    await impostaSessione(utente);
    redirect(ritornoSicuro(dati.get("torna")) || "/catalogo");
  });
}
