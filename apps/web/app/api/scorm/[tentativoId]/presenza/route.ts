// Pop-up periodico di verifica della presenza (CAL-03): registra quando il
// pop-up compare, quando l'allievo conferma e quando non risponde in tempo.
// Stessi controlli delle altre API del tentativo: sessione da allievo e
// tentativo suo. Scadenze e ritardi li decide il server con il suo orologio.
// Corpo: { "azione": "mostrata" | "confermata" | "mancata" }.
import { AZIONI_VERIFICA, getDb, registraVerificaPresenza, type AzioneVerifica, type EsitoVerifica } from "@/lib/dominio";
import { leggiSessione } from "@/lib/sessione";

const FORMATO_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DIMENSIONE_MASSIMA = 1024;

const STATO_HTTP: Record<EsitoVerifica["esito"], number> = {
  mostrata: 200,
  confermata: 200,
  mancata: 200,
  // Stessa risposta per "non esiste" e "non è tuo": non si rivela quali tentativi esistono.
  non_trovato: 404,
  non_prevista: 409,
  nessuna_aperta: 409,
  non_scaduta: 409,
};

function leggiAzione(testo: string): AzioneVerifica | null {
  try {
    const azione: unknown = (JSON.parse(testo) as { azione?: unknown } | null)?.azione;
    return AZIONI_VERIFICA.find((a) => a === azione) ?? null;
  } catch {
    return null;
  }
}

export async function POST(request: Request, { params }: { params: Promise<{ tentativoId: string }> }): Promise<Response> {
  const sessione = await leggiSessione();
  if (!sessione || sessione.ruolo !== "allievo") return Response.json({ esito: "non_autenticato" }, { status: 401 });

  const { tentativoId } = await params;
  if (!FORMATO_UUID.test(tentativoId)) return Response.json({ esito: "non_trovato" }, { status: 404 });

  const testo = await request.text();
  if (testo.length > DIMENSIONE_MASSIMA) return Response.json({ esito: "troppo_grande" }, { status: 413 });
  const azione = leggiAzione(testo);
  if (!azione) return Response.json({ esito: "azione_non_valida" }, { status: 400 });

  const risultato = await registraVerificaPresenza(tentativoId, sessione.id, azione, await getDb());
  return Response.json(risultato, { status: STATO_HTTP[risultato.esito] });
}
