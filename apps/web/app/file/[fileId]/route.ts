// Scarica un file caricato, se la persona ha il diritto di vederlo.
import { inviaContenuto } from "@/lib/archivio";
import { trovaFile } from "@/lib/permessi";
import { leggiSessione } from "@/lib/sessione";

export async function GET(request: Request, { params }: { params: Promise<{ fileId: string }> }): Promise<Response> {
  const sessione = await leggiSessione();
  if (!sessione) return new Response("Non autenticato", { status: 401 });
  const file = await trovaFile(sessione, (await params).fileId);
  if (!file) return new Response("Non trovato", { status: 404 });
  // Le consegne sono lavori personali: su un computer condiviso non devono restare nella memoria del browser.
  return inviaContenuto(request, file, file.uso === "consegna" ? "private, no-store" : "private, max-age=300");
}
