// Riceve i webhook di BigBlueButton.
// Tutto ciò che arriva qui è input non fidato finché la firma non è verificata,
// e anche dopo: nomi visualizzati e chat sono scritti dagli utenti.
// BBB riprova più volte la consegna con lo stesso timestamp: la scrittura è
// idempotente (UNIQUE su presenze_live + ON CONFLICT DO NOTHING).
import {
  fineRiunioneBbb,
  getDb,
  leggiEventiWebhook,
  normalizzaEventoBbb,
  verificaChecksumWebhook,
} from "@/lib/dominio";
import { indirizzoPubblico } from "@/lib/richiesta";

const DIMENSIONE_MASSIMA = 1024 * 1024;

const nonNullo = <T,>(valore: T | null): valore is T => valore !== null;

export async function POST(request: Request): Promise<Response> {
  const segreto = process.env.BBB_SECRET;
  if (!segreto) return new Response("Configurazione mancante", { status: 500 });

  const url = new URL(request.url);
  const checksum = url.searchParams.get("checksum") ?? "";
  url.searchParams.delete("checksum");
  // La firma usa l'indirizzo registrato su BBB: di solito quello pubblico di Aula. Se è
  // un altro lo dice BBB_WEBHOOK_URL (vuota, come la passa docker compose, non conta).
  const callbackUrl = process.env.BBB_WEBHOOK_URL || indirizzoPubblico(`${url.pathname}${url.search}`, request);

  const corpo = await request.text();
  if (corpo.length > DIMENSIONE_MASSIMA) return new Response("Corpo troppo grande", { status: 413 });
  if (!verificaChecksumWebhook(callbackUrl, corpo, checksum, segreto)) {
    return new Response("Firma non valida", { status: 401 });
  }

  let eventi: unknown[];
  try {
    eventi = leggiEventiWebhook(corpo, request.headers.get("content-type"));
  } catch {
    return new Response("Corpo non valido", { status: 400 });
  }

  const presenze = eventi.map(normalizzaEventoBbb).filter(nonNullo);
  const fini = eventi.map(fineRiunioneBbb).filter(nonNullo);

  const db = await getDb();
  const esito = await db.transazione(async (tx) => {
    let registrate = 0;
    for (const p of presenze) {
      // Solo sessioni note e utenti iscritti all'edizione (o il suo docente).
      const righe = await tx.query(
        `INSERT INTO presenze_live (sessione_live_id, utente_esterno_id, tipo, avvenuto_il)
         SELECT s.id, $2, $3, $4
           FROM sessioni_live s
          WHERE s.id = $1
            AND (EXISTS (SELECT 1 FROM iscrizioni i WHERE i.edizione_id = s.edizione_id AND i.allievo_id = $2)
                 OR EXISTS (SELECT 1 FROM edizioni e WHERE e.id = s.edizione_id AND e.docente_id = $2))
         ON CONFLICT DO NOTHING
         RETURNING id`,
        [p.sessioneLiveId, p.utenteEsternoId, p.tipo, p.avvenutoIl],
      );
      registrate += righe.length;
    }
    for (const f of fini) {
      await tx.query("UPDATE sessioni_live SET chiusa_il = $2 WHERE id = $1 AND chiusa_il IS NULL", [f.sessioneLiveId, f.avvenutaIl]);
    }
    await tx.query("INSERT INTO audit_log (attore, azione, dettagli) VALUES ('bbb', 'webhook_bbb', $1::jsonb)", [
      JSON.stringify({ eventi: eventi.length, presenze: presenze.length, registrate, fineRiunione: fini.length }),
    ]);
    return { ricevuti: eventi.length, registrate, ignorate: presenze.length - registrate };
  });

  return Response.json(esito);
}
