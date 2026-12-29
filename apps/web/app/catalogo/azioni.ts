"use server";

import { redirect } from "next/navigation";
import { getDb, iscrivitiDaSolo } from "@/lib/dominio";
import { campo, tenta, type Esito } from "@/lib/modulo";
import { richiediRuolo } from "@/lib/sessione";

/** Iscrizione immediata a un'edizione gratuita. */
export async function iscrivimi(_precedente: Esito, dati: FormData): Promise<Esito> {
  return tenta(async () => {
    const sessione = await richiediRuolo("allievo");
    const offerta = await iscrivitiDaSolo(campo(dati, "edizioneId", 60), sessione.id, await getDb());
    redirect(`/corsi/${offerta.corso_id}`);
  });
}
