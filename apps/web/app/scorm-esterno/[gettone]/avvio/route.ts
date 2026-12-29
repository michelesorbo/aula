// Avvio del contenuto dall'origine separata: prova di fruizione.
import { tentativoEsterno } from "@/lib/scorm-esterno";
import { registraAvvio } from "@/lib/scorm-tentativo";

export async function POST(request: Request, { params }: { params: Promise<{ gettone: string }> }): Promise<Response> {
  const tentativo = await tentativoEsterno(request, (await params).gettone);
  const registrato = tentativo !== null && (await registraAvvio(tentativo.id, tentativo.allievo.id));
  return new Response(null, { status: registrato ? 204 : 404 });
}
