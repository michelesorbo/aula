// Anteprima di un pacchetto SCORM per lo staff: gira isolata, senza sessione e
// senza registrare nulla. Il permesso firmato lo rilascia la pagina SCORM del corso.
import { getDb } from "@/lib/dominio";
import { FORMATO_CODICE_PACCHETTO, nonTrovato, servi } from "@/lib/contenuti-scorm";
import { anteprimaPermessa } from "@/lib/permessi-firmati";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ gettone: string; pacchettoId: string; percorso: string[] }> },
): Promise<Response> {
  const { gettone, pacchettoId, percorso } = await params;
  if (!FORMATO_CODICE_PACCHETTO.test(pacchettoId) || !anteprimaPermessa(gettone, pacchettoId)) return nonTrovato();
  const db = await getDb();
  const [pacchetto] = await db.query<{ cartella: string }>("SELECT cartella FROM pacchetti_scorm WHERE id = $1", [pacchettoId]);
  return pacchetto ? servi(pacchetto.cartella, percorso, "isolato") : nonTrovato();
}
