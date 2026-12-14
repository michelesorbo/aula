// Registra l'avvio di uno SCO (LMSInitialize/Initialize) come prova di
// fruizione, con l'orario del server.
import { getDb } from "@/lib/dominio";
import { leggiSessione } from "@/lib/sessione";

const FORMATO_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(_request: Request, { params }: { params: Promise<{ tentativoId: string }> }): Promise<Response> {
  const sessione = await leggiSessione();
  if (!sessione || sessione.ruolo !== "allievo") return new Response(null, { status: 401 });
  const { tentativoId } = await params;
  if (!FORMATO_UUID.test(tentativoId)) return new Response(null, { status: 404 });

  const db = await getDb();
  const righe = await db.query(
    `INSERT INTO eventi_fruizione (allievo_id, edizione_id, tentativo_id, tipo)
     SELECT allievo_id, edizione_id, id, 'avvio_sco' FROM tentativi_scorm WHERE id = $1 AND allievo_id = $2
     RETURNING id`,
    [tentativoId, sessione.id],
  );
  return new Response(null, { status: righe.length > 0 ? 204 : 404 });
}
