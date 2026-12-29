// Riceve i commit di scorm-again dal lettore dentro Aula. L'identità viene dalla sessione.
import { getDb } from "@/lib/dominio";
import { FORMATO_UUID } from "@/lib/permessi";
import { esitoCommit, riceviCommit } from "@/lib/scorm-tentativo";
import { leggiSessione } from "@/lib/sessione";

export async function POST(request: Request, { params }: { params: Promise<{ tentativoId: string }> }): Promise<Response> {
  const sessione = await leggiSessione();
  if (!sessione || sessione.ruolo !== "allievo") return esitoCommit(false, 401);

  const { tentativoId } = await params;
  if (!FORMATO_UUID.test(tentativoId)) return esitoCommit(false, 404);

  const [tentativo] = await (await getDb()).query<{ allievo_id: string }>(
    "SELECT t.allievo_id FROM tentativi_scorm t JOIN edizioni e ON e.id = t.edizione_id WHERE t.id = $1 AND e.stato = 'attiva'",
    [tentativoId],
  );
  // Stessa risposta per "non esiste", "corso finito" e "non è tuo": non si rivela quali tentativi esistono.
  if (!tentativo || tentativo.allievo_id !== sessione.id) return esitoCommit(false, 404);
  return riceviCommit(request, tentativoId);
}
