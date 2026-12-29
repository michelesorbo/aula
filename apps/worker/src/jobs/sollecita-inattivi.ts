// Job: prepara i solleciti per gli allievi inattivi. Non invia messaggi: li
// registra in `audit_log` perché il tutor umano li veda e decida (PIE-02:
// il monitoraggio automatico è un supporto, non un sostituto). Il promemoria
// parte dal pannello, quando lo decide una persona (posta/solleciti.ts).
import { allieviInattivi } from "../../../../packages/core/src/formazione/consultazioni.ts";
import type { Db } from "../../../../packages/db/src/client.ts";

export type DatiSolleciti = { giorni?: number; edizioneId?: string };

export async function sollecitaInattivi(dati: DatiSolleciti, db: Db) {
  const inattivi = await allieviInattivi({ giorni: dati.giorni ?? 7, edizioneId: dati.edizioneId }, db);
  let registrati = 0;
  for (const allievo of inattivi) {
    // Al massimo un sollecito al giorno per allievo ed edizione.
    const recenti = await db.query(
      `SELECT 1 FROM audit_log
        WHERE azione = 'sollecito_inattivo' AND creato_il > now() - interval '20 hours'
          AND dettagli->>'allievoId' = $1 AND dettagli->>'edizioneId' = $2`,
      [allievo.allievoId, allievo.edizioneId],
    );
    if (recenti.length > 0) continue;
    await db.query("INSERT INTO audit_log (attore, azione, dettagli) VALUES ('worker', 'sollecito_inattivo', $1::jsonb)", [
      JSON.stringify({ allievoId: allievo.allievoId, edizioneId: allievo.edizioneId, motivi: allievo.motivi }),
    ]);
    registrati++;
  }
  return { inattivi: inattivi.length, solleciti: registrati };
}
