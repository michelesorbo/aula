// Job: chiude le lezioni live terminate. Per chi risulta ancora collegato
// registra un'uscita all'ora di chiusura (origine 'chiusura-sessione'), così
// il report non resta con un ingresso aperto. Non modifica né cancella
// presenze: aggiunge righe (presenze_live è in sola aggiunta).
import { chiudiLezioneLive } from "../../../../packages/core/src/didattica/edizioni.ts";
import type { Db } from "../../../../packages/db/src/client.ts";

export type DatiChiusura = {
  /** Chiude solo questa sessione. Senza, tutte quelle finite da almeno `margineMinuti`. */
  sessioneLiveId?: string;
  margineMinuti?: number;
};

export async function chiudiSessioneLive(dati: DatiChiusura, db: Db, adesso = new Date()) {
  const margine = dati.margineMinuti ?? 30;
  const sessioni = await db.query<{ id: string; chiusura: Date }>(
    `SELECT id, coalesce(chiusa_il, fine_prevista) AS chiusura
       FROM sessioni_live
      WHERE ($1::text IS NOT NULL AND id = $1)
         OR ($1::text IS NULL AND (
              (chiusa_il IS NULL AND fine_prevista + make_interval(mins => $2) < $3)
              OR chiusa_il > $3::timestamptz - interval '2 days'))`,
    [dati.sessioneLiveId ?? null, margine, adesso],
  );

  let usciteRegistrate = 0;
  for (const sessione of sessioni) {
    usciteRegistrate += (await chiudiLezioneLive(sessione.id, sessione.chiusura, "worker", db)).length;
  }
  return { sessioni: sessioni.length, usciteRegistrate };
}
