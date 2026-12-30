// Accesso dell'allievo alle lezioni. Una lezione si apre se è pubblicata, se il
// corso è tra i propri e se le precedenti obbligatorie sono completate.
// Solo nelle edizioni in corso si registra l'attività: dopo si può rileggere.
import { cache } from "react";
import { getDb, leggiLezione, percorsoAllievo, type ChiaveProgresso, type LezionePercorso, type Percorso } from "@/lib/dominio";
import { FORMATO_UUID, iscrizioneAlCorso, type IscrizioneCorso } from "@/lib/permessi";
import type { Sessione } from "@/lib/sessione";

export type LezioneAllievo = {
  lezione: NonNullable<Awaited<ReturnType<typeof leggiLezione>>>;
  voce: LezionePercorso;
  iscrizione: IscrizioneCorso;
  percorso: Percorso;
  chiave: ChiaveProgresso;
  attiva: boolean;
};

/** Una volta sola per richiesta: la leggono sia la pagina sia il suo titolo. */
export const trovaLezione = cache(async (s: Sessione, lezioneId: string): Promise<LezioneAllievo | null> => {
  if (s.ruolo !== "allievo" || !FORMATO_UUID.test(lezioneId)) return null;
  const db = await getDb();
  const lezione = await leggiLezione(lezioneId, db);
  if (!lezione?.pubblicata) return null;
  const iscrizione = await iscrizioneAlCorso(s.id, lezione.corso_id);
  if (!iscrizione || iscrizione.stato === "pianificata") return null;
  const percorso = await percorsoAllievo(lezione.corso_id, iscrizione.edizione_id, s.id, db);
  const voce = percorso.moduli.flatMap((m) => m.lezioni).find((l) => l.id === lezioneId);
  if (!voce) return null;
  return {
    lezione, voce, iscrizione, percorso,
    chiave: { lezioneId, allievoId: s.id, edizioneId: iscrizione.edizione_id },
    attiva: iscrizione.stato === "attiva" && voce.stato !== "bloccata",
  };
});

/** Secondi che mancano a un istante, con l'orologio del server. */
export const secondiA = (istante: Date): number => Math.max(0, Math.round((istante.getTime() - Date.now()) / 1000));
