// Salvataggio automatico delle risposte durante un esercizio. La correzione
// avviene solo alla consegna.
import { getDb, salvaRisposte } from "@/lib/dominio";
import { FORMATO_UUID } from "@/lib/permessi";
import { leggiSessione } from "@/lib/sessione";

export async function POST(request: Request, { params }: { params: Promise<{ tentativoId: string }> }): Promise<Response> {
  const sessione = await leggiSessione();
  if (!sessione || sessione.ruolo !== "allievo") return new Response(null, { status: 401 });
  const { tentativoId } = await params;
  if (!FORMATO_UUID.test(tentativoId)) return new Response(null, { status: 404 });
  const testo = await request.text();
  if (testo.length > 250_000) return new Response(null, { status: 413 });
  let risposte: unknown;
  try {
    risposte = JSON.parse(testo);
  } catch {
    return new Response(null, { status: 400 });
  }
  const salvate = await salvaRisposte(tentativoId, sessione.id, risposte, await getDb());
  return new Response(null, { status: salvate ? 204 : 409 });
}
