// Report PDF di fine corso (CAL-07), generato dal server.
//   /edizioni/EDZ-DEMO-001-A/registro/pdf                   tutta l'edizione
//   /edizioni/EDZ-DEMO-001-A/registro/pdf?allievo=ALL-0001  un solo allievo
// Stessi controlli della pagina del registro: vedi `richiediEdizione`.
import { notFound } from "next/navigation";
import { getDb, registraAudit, registroEdizione } from "@/lib/dominio";
import { rispostaPdf } from "@/lib/pdf";
import { creaPdfRegistro, nomeFilePdf } from "@/lib/pdf-registro";
import { richiediEdizione } from "@/lib/permessi";

export async function GET(request: Request, { params }: { params: Promise<{ edizioneId: string }> }): Promise<Response> {
  const { sessione, edizione } = await richiediEdizione((await params).edizioneId);
  const allievoId = new URL(request.url).searchParams.get("allievo") ?? undefined;
  const db = await getDb();
  const registro = await registroEdizione(edizione.id, db, { allievoId });
  if (!registro) notFound();

  const pdf = await creaPdfRegistro(registro, { generatoIl: new Date(), allievoId });
  // Chi scarica un report con dati personali resta tracciato.
  await registraAudit(db, sessione.id, "report_pdf", { edizioneId: edizione.id, allievoId: allievoId ?? null });
  return rispostaPdf(pdf, nomeFilePdf(registro, allievoId));
}
