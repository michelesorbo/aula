// Promemoria a un allievo fermo. Lo manda una persona, dal pannello o dalla
// scheda dell'allievo: il monitoraggio automatico aiuta il tutor, non lo
// sostituisce (PIE-02).
import type { Db } from "../../../db/src/client.ts";
import { ErroreUtente } from "../identita/utenti.ts";
import { notifica, registraAudit } from "../registro.ts";
import { accodaPosta } from "./coda.ts";

const ORE_TRA_SOLLECITI = 72;

/** Restituisce true se parte anche un'email, false se resta solo la notifica in Aula. */
export async function sollecitaAllievo(edizioneId: string, allievoId: string, attore: string, db: Db): Promise<boolean> {
  return db.transazione(async (tx) => {
    const [iscrizione] = await tx.query<{ corso: string; corso_id: string; stato: string }>(
      `SELECT c.titolo AS corso, c.id AS corso_id, e.stato
         FROM iscrizioni i JOIN edizioni e ON e.id = i.edizione_id JOIN corsi c ON c.id = e.corso_id
        WHERE i.edizione_id = $1 AND i.allievo_id = $2 AND i.chiusa_il IS NULL FOR UPDATE OF i`,
      [edizioneId, allievoId],
    );
    if (!iscrizione) throw new ErroreUtente("L'allievo non è iscritto a questa edizione.");
    if (iscrizione.stato !== "attiva") throw new ErroreUtente("L'edizione non è in corso.");
    const recenti = await tx.query(
      `SELECT 1 FROM audit_log WHERE azione = 'manda_promemoria' AND creato_il > now() - make_interval(hours => $3)
          AND dettagli->>'edizioneId' = $1 AND dettagli->>'allievoId' = $2`,
      [edizioneId, allievoId, ORE_TRA_SOLLECITI],
    );
    if (recenti.length > 0) throw new ErroreUtente(`Un promemoria è già partito nelle ultime ${ORE_TRA_SOLLECITI} ore.`);
    // L'email del sollecito è diversa dalla copia della notifica: chi non è mai
    // entrato riceve anche il link per scegliere la password.
    await notifica(tx, [allievoId], { titolo: "Ti aspettiamo nel corso", testo: iscrizione.corso, link: `/corsi/${iscrizione.corso_id}` }, { soloInAula: true });
    const email = (await accodaPosta(tx, [allievoId], "sollecito", { corso: iscrizione.corso }, attore)) > 0;
    await registraAudit(tx, attore, "manda_promemoria", { edizioneId, allievoId, email });
    return email;
  });
}
