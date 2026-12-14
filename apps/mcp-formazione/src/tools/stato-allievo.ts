import type { McpServer } from "@modelcontextprotocol/server";
import * as z from "zod/v4";
import { FORMATO_ALLIEVO, statoAllievo } from "../dati.ts";
import { registraChiamata, risultatoErrore, risultatoJson } from "./risultati.ts";

export function registraStatoAllievo(server: McpServer): void {
  server.registerTool(
    "stato_allievo",
    {
      title: "Stato di un allievo",
      description:
        "Per ogni edizione a cui l'allievo è iscritto: ultimo accesso, minuti di frequenza (sincrona e asincrona), " +
        "test svolti su previsti, contenuti SCORM completati. Sola lettura, dati demo.",
      inputSchema: z.object({
        allievoId: z.string().regex(FORMATO_ALLIEVO).describe("Codice dell'allievo, ad esempio ALL-0001."),
      }),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ allievoId }) => {
      const stato = await statoAllievo(allievoId);
      registraChiamata("stato_allievo", `${allievoId} -> ${stato ? "trovato" : "non trovato"}`);
      return stato ? risultatoJson(stato) : risultatoErrore(`Allievo ${allievoId} non trovato`);
    },
  );
}
