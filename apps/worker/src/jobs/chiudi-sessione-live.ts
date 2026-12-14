// Job: chiude le lezioni live terminate. Per chi risulta ancora collegato
// registra un'uscita all'ora di chiusura (origine 'chiusura-sessione'), così
// il report non resta con un ingresso aperto. Non modifica né cancella
// presenze: aggiunge righe (presenze_live è in sola aggiunta).
import type { Db } from "../../../../packages/db/src/client.ts";

export type DatiChiusura = {
  /** Chiude solo questa sessione. Senza, tutte quelle finite da almeno `margineMinuti`. */
  sessioneLiveId?: string;
  margineMinuti?: number;
};

type Presenza = { utente_esterno_id: string; tipo: "ingresso" | "uscita"; avvenuto_il: Date };

/** Utenti con più ingressi che uscite: risultano ancora collegati. */
function ancoraCollegati(presenze: readonly Presenza[]): string[] {
  const saldo = new Map<string, number>();
  for (const p of presenze) {
    const attuale = saldo.get(p.utente_esterno_id) ?? 0;
    saldo.set(p.utente_esterno_id, p.tipo === "ingresso" ? attuale + 1 : Math.max(0, attuale - 1));
  }
  return [...saldo].filter(([, n]) => n > 0).map(([utente]) => utente);
}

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
    usciteRegistrate += await db.transazione(async (tx) => {
      await tx.query("UPDATE sessioni_live SET chiusa_il = $2 WHERE id = $1 AND chiusa_il IS NULL", [sessione.id, sessione.chiusura]);
      const presenze = await tx.query<Presenza>(
        `SELECT utente_esterno_id, tipo, avvenuto_il FROM presenze_live
          WHERE sessione_live_id = $1 AND avvenuto_il <= $2
          ORDER BY avvenuto_il, CASE tipo WHEN 'ingresso' THEN 0 ELSE 1 END, id`,
        [sessione.id, sessione.chiusura],
      );
      const utenti = ancoraCollegati(presenze);
      for (const utente of utenti) {
        await tx.query(
          `INSERT INTO presenze_live (sessione_live_id, utente_esterno_id, tipo, avvenuto_il, origine)
           VALUES ($1, $2, 'uscita', $3, 'chiusura-sessione') ON CONFLICT DO NOTHING`,
          [sessione.id, utente, sessione.chiusura],
        );
      }
      if (utenti.length > 0) {
        await tx.query("INSERT INTO audit_log (attore, azione, dettagli) VALUES ('worker', 'chiudi_sessione_live', $1::jsonb)", [
          JSON.stringify({ sessioneLiveId: sessione.id, usciteRegistrate: utenti }),
        ]);
      }
      return utenti.length;
    });
  }
  return { sessioni: sessioni.length, usciteRegistrate };
}
