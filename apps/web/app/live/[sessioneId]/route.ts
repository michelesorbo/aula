// Ingresso in una lezione in diretta. Con BBB_URL e BBB_SECRET crea la
// riunione e rimanda all'indirizzo personale: così i webhook riconoscono chi
// entra. Altrimenti rimanda al link scritto a calendario.
import { getDb, ingressoBbb, registraAudit } from "@/lib/dominio";
import { indirizzoPubblico } from "@/lib/richiesta";
import { ingressoAperto, trovaSessioneLive } from "@/lib/letture";
import { leggiSessione } from "@/lib/sessione";

/** Pagina minima: i messaggi sono tutti scritti qui sotto, mai dati degli utenti. */
const testo = (messaggio: string, status: number) =>
  new Response(
    `<!doctype html><html lang="it"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Aula virtuale · Aula</title>
<style>body{font:1.1rem/1.6 system-ui,sans-serif;color:#12302c;background:#f2f7f5;display:grid;place-items:center;min-height:90vh;margin:0;padding:1rem;text-align:center}a{color:#0e6b5c;font-weight:600}</style>
<main><p>${messaggio}</p><a href="/agenda">Torna all'agenda</a></main></html>`,
    { status, headers: { "Content-Type": "text/html; charset=utf-8" } },
  );
const vai = (indirizzo: string) => new Response(null, { status: 303, headers: { Location: indirizzo, "Referrer-Policy": "no-referrer", "Cache-Control": "no-store" } });

export async function GET(request: Request, { params }: { params: Promise<{ sessioneId: string }> }): Promise<Response> {
  const sessione = await leggiSessione();
  if (!sessione) return vai("/accesso");
  const live = await trovaSessioneLive(sessione, (await params).sessioneId);
  if (!live) return testo("Lezione non trovata.", 404);
  if (!ingressoAperto(live)) return testo("L'aula apre 15 minuti prima dell'inizio e chiude alla fine della lezione.", 409);

  const { BBB_URL: url, BBB_SECRET: segreto } = process.env;
  if (url && segreto) {
    try {
      const indirizzo = await ingressoBbb(
        {
          sessioneId: live.id,
          titolo: live.titolo,
          utente: { id: sessione.id, nome: sessione.nome, moderatore: sessione.ruolo === "docente" || sessione.ruolo === "amministratore" },
          urlUscita: indirizzoPubblico("/agenda", request),
        },
        { url, segreto },
      );
      await registraAudit(await getDb(), sessione.id, "ingresso_lezione_live", { sessioneId: live.id });
      return vai(indirizzo);
    } catch (errore) {
      console.error("[live]", errore instanceof Error ? errore.message : errore);
      if (!live.link_accesso) return testo("L'aula virtuale non risponde. Riprova tra qualche minuto o scrivi all'assistenza.", 502);
    }
  }
  if (live.link_accesso) return vai(live.link_accesso);
  return testo("Il link di questa lezione non è ancora stato inserito. Il docente lo aggiunge dal calendario dell'edizione.", 409);
}
