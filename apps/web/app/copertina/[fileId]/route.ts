// Immagine di copertina di un corso. È pubblica come il catalogo; quella di un corso
// in bozza la vede solo chi può modificarlo. Cambiando immagine cambia l'indirizzo.
import { getDb, leggiCopertina } from "@/lib/dominio";
import { inviaContenuto } from "@/lib/archivio";
import { FORMATO_UUID, puoModificareCorso } from "@/lib/permessi";
import { leggiSessione } from "@/lib/sessione";

const nonTrovata = () => new Response("Non trovata", { status: 404 });

export async function GET(request: Request, { params }: { params: Promise<{ fileId: string }> }): Promise<Response> {
  const { fileId } = await params;
  const copertina = FORMATO_UUID.test(fileId) ? await leggiCopertina(fileId, await getDb()) : null;
  if (!copertina) return nonTrovata();
  if (copertina.bozza) {
    const sessione = await leggiSessione();
    if (!sessione || !(await puoModificareCorso(sessione, copertina.corso_id))) return nonTrovata();
  }
  return inviaContenuto(request, copertina, copertina.bozza ? "private, max-age=300" : "public, max-age=86400");
}
