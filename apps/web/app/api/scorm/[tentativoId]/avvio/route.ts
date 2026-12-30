// Registra l'avvio di uno SCO (LMSInitialize/Initialize) dal lettore dentro Aula.
import { FORMATO_UUID } from "@/lib/permessi";
import { registraAvvio } from "@/lib/scorm-tentativo";
import { leggiSessione } from "@/lib/sessione";

export async function POST(_request: Request, { params }: { params: Promise<{ tentativoId: string }> }): Promise<Response> {
  const sessione = await leggiSessione();
  if (!sessione || sessione.ruolo !== "allievo") return new Response(null, { status: 401 });
  const { tentativoId } = await params;
  const registrato = FORMATO_UUID.test(tentativoId) && (await registraAvvio(tentativoId, sessione.id));
  return new Response(null, { status: registrato ? 204 : 404 });
}
