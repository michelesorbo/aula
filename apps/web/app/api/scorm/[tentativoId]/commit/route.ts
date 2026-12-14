// Riceve i commit di scorm-again. Il corpo lo scrive il pacchetto SCORM:
// dati dichiarati, non verificati. L'identità viene dalla sessione.
// Il commit finale (LMSFinish/Terminate) arriva con navigator.sendBeacon come
// text/plain: per questo si legge il corpo come testo e poi come JSON.
import { estraiCmi, getDb, salvaCommitScorm } from "@/lib/dominio";
import { leggiSessione } from "@/lib/sessione";

const FORMATO_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DIMENSIONE_MASSIMA = 128 * 1024;

// scorm-again si aspetta { result, errorCode }; 101 = errore generico.
const esito = (ok: boolean, status = 200) => Response.json({ result: ok, errorCode: ok ? 0 : 101 }, { status });

export async function POST(request: Request, { params }: { params: Promise<{ tentativoId: string }> }): Promise<Response> {
  const sessione = await leggiSessione();
  if (!sessione || sessione.ruolo !== "allievo") return esito(false, 401);

  const { tentativoId } = await params;
  if (!FORMATO_UUID.test(tentativoId)) return esito(false, 404);

  const testo = await request.text();
  if (testo.length > DIMENSIONE_MASSIMA) return esito(false, 413);

  const db = await getDb();
  const [tentativo] = await db.query<{ allievo_id: string }>("SELECT allievo_id FROM tentativi_scorm WHERE id = $1", [tentativoId]);
  // Stessa risposta per "non esiste" e "non è tuo": non si rivela quali tentativi esistono.
  if (!tentativo || tentativo.allievo_id !== sessione.id) return esito(false, 404);

  try {
    await salvaCommitScorm(tentativoId, estraiCmi(JSON.parse(testo)), db);
  } catch (errore) {
    console.error(`[scorm] commit rifiutato per ${tentativoId}:`, errore instanceof Error ? errore.message : errore);
    return esito(false);
  }
  return esito(true);
}
