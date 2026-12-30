// Operazioni su un tentativo SCORM, uguali per il lettore dentro Aula (identità
// dalla sessione) e per quello sull'origine separata (permesso firmato). Chi
// chiama ha già stabilito di chi è il tentativo.
import { estraiCmi, getDb, salvaCommitScorm } from "@/lib/dominio";

const DIMENSIONE_MASSIMA = 128 * 1024;

/** scorm-again si aspetta { result, errorCode }; 101 = errore generico. */
export const esitoCommit = (ok: boolean, status = 200): Response => Response.json({ result: ok, errorCode: ok ? 0 : 101 }, { status });

/**
 * Salva un commit di scorm-again. Il corpo lo scrive il pacchetto: dati
 * dichiarati, non verificati. Il commit finale arriva con navigator.sendBeacon
 * come text/plain: per questo si legge il corpo come testo e poi come JSON.
 */
export async function riceviCommit(request: Request, tentativoId: string): Promise<Response> {
  const testo = await request.text();
  if (testo.length > DIMENSIONE_MASSIMA) return esitoCommit(false, 413);
  try {
    await salvaCommitScorm(tentativoId, estraiCmi(JSON.parse(testo)), await getDb());
  } catch (errore) {
    console.error(`[scorm] commit rifiutato per ${tentativoId}:`, errore instanceof Error ? errore.message : errore);
    return esitoCommit(false);
  }
  return esitoCommit(true);
}

/** Registra l'avvio di uno SCO come prova di fruizione, con l'orario del server. */
export async function registraAvvio(tentativoId: string, allievoId: string): Promise<boolean> {
  // Avvii ravvicinati contano una volta sola: la risposta resta positiva, il registro non cresce.
  const [esito] = await (await getDb()).query<{ valido: boolean }>(
    `WITH tentativo AS (
       SELECT t.id, t.allievo_id, t.edizione_id FROM tentativi_scorm t JOIN edizioni e ON e.id = t.edizione_id
         JOIN iscrizioni i ON i.edizione_id = t.edizione_id AND i.allievo_id = t.allievo_id AND i.chiusa_il IS NULL
        WHERE t.id = $1 AND t.allievo_id = $2 AND e.stato = 'attiva'
     ), nuovo AS (
       INSERT INTO eventi_fruizione (allievo_id, edizione_id, tentativo_id, tipo)
       SELECT allievo_id, edizione_id, id, 'avvio_sco' FROM tentativo
        WHERE NOT EXISTS (SELECT 1 FROM eventi_fruizione WHERE tentativo_id = $1 AND tipo = 'avvio_sco' AND avvenuto_il > now() - interval '10 seconds')
     )
     SELECT EXISTS (SELECT 1 FROM tentativo) AS valido`,
    [tentativoId, allievoId],
  );
  return esito!.valido;
}
