// Job: genera e archivia i report di frequenza (una riga per allievo ed
// edizione in `report_frequenza`). Pianificato ogni notte; CAM-02 chiede
// report giornalieri automatici. O si salvano tutti o nessuno: i report non si
// possono cancellare, quindi un nuovo tentativo non deve lasciare doppioni.
import { generaReportFrequenza, totaliReport } from "../../../../packages/core/src/frequenza/report.ts";
import type { Db } from "../../../../packages/db/src/client.ts";

export type DatiReport = { edizioneId?: string };

export async function generaReportFrequenzaJob(dati: DatiReport, db: Db) {
  return db.transazione(async (tx) => {
    const iscrizioni = await tx.query<{ edizione_id: string; allievo_id: string }>(
      `SELECT i.edizione_id, i.allievo_id
         FROM iscrizioni i JOIN edizioni e ON e.id = i.edizione_id
        WHERE ($1::text IS NULL AND e.stato = 'attiva') OR e.id = $1
        ORDER BY i.edizione_id, i.allievo_id`,
      [dati.edizioneId ?? null],
    );
    for (const { edizione_id, allievo_id } of iscrizioni) {
      const righe = await generaReportFrequenza(edizione_id, allievo_id, tx);
      await tx.query(
        `INSERT INTO report_frequenza (edizione_id, allievo_id, minuti_totali, righe) VALUES ($1, $2, $3, $4::jsonb)`,
        [edizione_id, allievo_id, totaliReport(righe).totale, JSON.stringify(righe)],
      );
    }
    await tx.query("INSERT INTO audit_log (attore, azione, dettagli) VALUES ('worker', 'genera_report_frequenza', $1::jsonb)", [
      JSON.stringify({ edizioneId: dati.edizioneId ?? null, report: iscrizioni.length }),
    ]);
    return { report: iscrizioni.length };
  });
}
