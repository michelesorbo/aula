// File dei pacchetti SCORM per l'allievo che li segue. Docenti, amministratori e
// ispettori usano l'anteprima isolata (app/anteprima-scorm). Con un'origine
// separata configurata gli allievi passano da app/scorm-esterno e questa si chiude.
import { getDb } from "@/lib/dominio";
import { FORMATO_CODICE_PACCHETTO, nonTrovato, servi } from "@/lib/contenuti-scorm";
import { leggiOrigineScorm } from "@/lib/origine-scorm";
import { leggiSessione } from "@/lib/sessione";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ pacchettoId: string; percorso: string[] }> },
): Promise<Response> {
  const sessione = await leggiSessione();
  if (!sessione) return new Response("Non autenticato", { status: 401 });

  if (leggiOrigineScorm().config) return nonTrovato();
  const { pacchettoId, percorso } = await params;
  if (!FORMATO_CODICE_PACCHETTO.test(pacchettoId) || sessione.ruolo !== "allievo") return nonTrovato();

  const db = await getDb();
  const [pacchetto] = await db.query<{ cartella: string }>(
    `SELECT p.cartella FROM pacchetti_scorm p
      WHERE p.id = $1 AND EXISTS (SELECT 1 FROM edizioni e JOIN iscrizioni i ON i.edizione_id = e.id
                                   WHERE e.corso_id = p.corso_id AND i.allievo_id = $2 AND i.chiusa_il IS NULL)`,
    [pacchettoId, sessione.id],
  );
  return pacchetto ? servi(pacchetto.cartella, percorso, "aula") : nonTrovato();
}
