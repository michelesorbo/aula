// Endpoint del tutor AI: Claude con due tool in sola lettura sui dati
// dell'allievo collegato.
//
// Regola chiave: l'identità viene dalla sessione, MAI dal corpo della
// richiesta né dal modello. Per questo i tool non hanno un parametro
// allievoId: l'id lo mette il server. Una richiesta del tipo "mostrami i dati
// di Bruno" non ha modo di arrivare ai dati di Bruno.
import Anthropic from "@anthropic-ai/sdk";
import { betaZodTool } from "@anthropic-ai/sdk/helpers/beta/zod";
import * as z from "zod/v4";
import { consensiMancanti, costruisciPromptTutor, entroIlLimite, generaReportFrequenza, getDb, statoAllievo, totaliReport } from "@/lib/dominio";
import { leggiSessione } from "@/lib/sessione";

const MODELLO = "claude-opus-5-5";
// Ogni domanda costa all'ente: bastano per studiare, non per farne un altro uso.
const LIMITI = [{ massimo: 20, minuti: 60 }, { massimo: 60, minuti: 24 * 60 }] as const;

const errore = (messaggio: string, status: number) => Response.json({ errore: messaggio }, { status });

export async function POST(request: Request): Promise<Response> {
  const sessione = await leggiSessione();
  if (!sessione || sessione.ruolo !== "allievo") return errore("Non autenticato", 401);

  let corpo: { messaggio?: unknown; corsoId?: unknown };
  try {
    corpo = (await request.json()) as typeof corpo;
  } catch {
    return errore("Richiesta non valida", 400);
  }
  const { messaggio, corsoId } = corpo ?? {};
  if (typeof messaggio !== "string" || messaggio.trim().length === 0 || messaggio.length > 2000) {
    return errore("Messaggio non valido", 400);
  }

  const allievoId = sessione.id;
  const db = await getDb();
  if ((await consensiMancanti(allievoId, db)).length > 0) return errore("Prima accetta l'informativa e le condizioni.", 403);
  const stato = await statoAllievo(allievoId);
  const iscrizione = stato?.iscrizioni.find((i) => i.corsoId === corsoId) ?? stato?.iscrizioni[0];
  if (!stato || !iscrizione) return errore("Nessuna iscrizione attiva", 403);

  for (const limite of LIMITI) {
    const azione = `(tutor in ${limite.minuti} minuti)` as const;
    if (!(await entroIlLimite(azione, allievoId, limite, db))) return errore(`Hai fatto molte domande: riprova ${limite.minuti > 60 ? "domani" : "tra un'ora"}, o scrivi al docente.`, 429);
  }

  const mioStato = betaZodTool({
    name: "mio_stato",
    description:
      "Avanzamento dell'allievo con cui stai parlando in tutti i suoi corsi: ultimo accesso, minuti di frequenza, test svolti, contenuti completati.",
    inputSchema: z.object({}),
    run: async () => JSON.stringify(await statoAllievo(allievoId)),
  });
  const miaFrequenza = betaZodTool({
    name: "mia_frequenza",
    description: `Report di frequenza dell'allievo nel corso "${iscrizione.corso}": un collegamento per riga con giorno, fascia oraria, minuti e attività.`,
    inputSchema: z.object({}),
    run: async () => {
      const righe = await generaReportFrequenza(iscrizione.edizioneId, allievoId);
      return JSON.stringify({ edizioneId: iscrizione.edizioneId, righe, totaliMinuti: totaliReport(righe) });
    },
  });

  try {
    const client = new Anthropic();
    const risposta = await client.beta.messages.toolRunner({
      model: MODELLO,
      max_tokens: 4000,
      max_iterations: 5,
      thread: false,
      // Domande brevi su dati già pronti: basta poco ragionamento.
      output_config: { effort: "low" },
      // Se il modello rifiuta per una regola di sicurezza, l'API riprova su un modello di riserva.
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      system: costruisciPromptTutor({ nomeAllievo: sessione.nome, titoloCorso: iscrizione.corso }),
      tools: [mioStato, miaFrequenza],
      messages: [{ role: "user", content: messaggio }],
    });

    if (risposta.stop_reason === "refusal") {
      return Response.json({ risposta: "Su questo non posso aiutarti: rivolgiti al tutor del corso." });
    }
    const testo = risposta.content
      .flatMap((blocco) => (blocco.type === "text" ? [blocco.text] : []))
      .join("\n")
      .trim();
    if (!testo || risposta.stop_reason === "tool_use") {
      return Response.json({ risposta: "Non sono riuscito a completare la risposta: riprova con una domanda più semplice." });
    }
    return Response.json({ risposta: risposta.stop_reason === "max_tokens" ? `${testo}\n[risposta troncata]` : testo });
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) {
      return errore("Tutor non configurato: manca una credenziale valida per l'API di Claude.", 503);
    }
    if (e instanceof Anthropic.RateLimitError) return errore("Troppe richieste: riprova tra poco.", 429);
    if (e instanceof Anthropic.APIError) return errore(`Servizio del tutor non disponibile (${e.status ?? "rete"}).`, 502);
    console.error("[tutor]", e instanceof Error ? e.message : e);
    return errore("Tutor non disponibile: credenziali per l'API di Claude mancanti o non valide.", 503);
  }
}
