// File del pacchetto sull'origine separata.
import { nonTrovato, servi } from "@/lib/contenuti-scorm";
import { tentativoEsterno } from "@/lib/scorm-esterno";

export async function GET(request: Request, { params }: { params: Promise<{ gettone: string; percorso: string[] }> }): Promise<Response> {
  const { gettone, percorso } = await params;
  const tentativo = await tentativoEsterno(request, gettone);
  return tentativo ? servi(tentativo.cartella, percorso, { esterno: tentativo.config.aula }) : nonTrovato();
}
