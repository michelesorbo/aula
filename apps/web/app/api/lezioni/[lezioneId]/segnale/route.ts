// Tempo di studio: la pagina della lezione dice "sono aperta e visibile".
// Nessun dato su clic, tasti o mouse. L'ora è quella del server.
import { avviaLezione, getDb, segnalaAttivita } from "@/lib/dominio";
import { leggiSessione } from "@/lib/sessione";
import { trovaLezione } from "@/lib/studio";

export async function POST(request: Request, { params }: { params: Promise<{ lezioneId: string }> }): Promise<Response> {
  const sessione = await leggiSessione();
  if (!sessione) return new Response(null, { status: 401 });
  const trovata = await trovaLezione(sessione, (await params).lezioneId);
  // Le lezioni SCORM registrano da sole il proprio tempo.
  if (!trovata?.attiva || trovata.lezione.tipo === "scorm") return new Response(null, { status: 404 });
  const corpo = (await request.json().catch(() => null)) as { tipo?: unknown } | null;
  const db = await getDb();
  if (corpo?.tipo === "avvio") await avviaLezione(trovata.chiave, db);
  else await segnalaAttivita(trovata.chiave, corpo?.tipo === "presenza" ? "verifica_presenza" : "attivita_lezione", db);
  return new Response(null, { status: 204 });
}
