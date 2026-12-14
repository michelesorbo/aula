// Tool `report_frequenza`: report di frequenza di un allievo in un'edizione.
import type { McpServer } from "@modelcontextprotocol/server";
import * as z from "zod/v4";
import { AllievoNonIscrittoError } from "../../../../packages/core/src/frequenza/report.ts";
import { FORMATO_ALLIEVO, FORMATO_EDIZIONE, generaReportFrequenza, totaliReport } from "../dati.ts";
import { registraChiamata, risultatoErrore, risultatoJson } from "./risultati.ts";

export function registraReportFrequenza(server: McpServer): void {
  server.registerTool(
    "report_frequenza",
    {
      title: "Report di frequenza",
      description:
        "Restituisce il report di frequenza di un allievo in un'edizione: un collegamento per riga con giorno, " +
        "fascia oraria, durata in minuti, modalità (sincrona/asincrona) e attività, più i totali. Sola lettura.",
      // I parametri li sceglie il modello: vanno validati e autorizzati qui,
      // non ci si fida della descrizione del tool.
      inputSchema: z.object({
        edizioneId: z.string().regex(FORMATO_EDIZIONE).describe("Codice dell'edizione, ad esempio EDZ-DEMO-001-A."),
        allievoId: z.string().regex(FORMATO_ALLIEVO).describe("Codice dell'allievo, ad esempio ALL-0001."),
      }),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ edizioneId, allievoId }) => {
      try {
        const righe = await generaReportFrequenza(edizioneId, allievoId);
        registraChiamata("report_frequenza", `${edizioneId} ${allievoId} -> ${righe.length} righe`);
        return risultatoJson({
          edizioneId,
          allievoId,
          fusoOrario: "Europe/Rome",
          righe,
          totaliMinuti: totaliReport(righe),
          nota: "Report generato dai dati demo. I requisiti regionali sono in bozza: vedi REQUISITI-NORMATIVI.md.",
        });
      } catch (errore) {
        if (errore instanceof AllievoNonIscrittoError) return risultatoErrore(errore.message);
        throw errore;
      }
    },
  );
}
