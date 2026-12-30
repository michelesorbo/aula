// Verbale della verifica finale in PDF (ASR-06): /edizioni/EDZ-DEMO-001-A/verbale
import { notFound } from "next/navigation";
import { getDb, registraAudit, verbaleVerifica } from "@/lib/dominio";
import { rispostaPdf } from "@/lib/pdf";
import { creaPdfVerbale, nomeFileVerbale } from "@/lib/pdf-verbale";
import { richiediEdizione } from "@/lib/permessi";

export async function GET(_request: Request, { params }: { params: Promise<{ edizioneId: string }> }): Promise<Response> {
  const { sessione, edizione } = await richiediEdizione((await params).edizioneId);
  const db = await getDb();
  const verbale = await verbaleVerifica(edizione.id, db);
  if (!verbale) notFound();
  const pdf = await creaPdfVerbale(verbale, new Date());
  await registraAudit(db, sessione.id, "verbale_pdf", { edizioneId: edizione.id });
  return rispostaPdf(pdf, nomeFileVerbale(verbale));
}
