import type { McpServer } from "@modelcontextprotocol/server";
import * as z from "zod/v4";
import { allieviInattivi, dataRiferimento, FORMATO_EDIZIONE } from "../dati.ts";
import { registraChiamata, risultatoJson } from "./risultati.ts";

export function registraAllieviInattivi(server: McpServer): void {
  server.registerTool(
    "allievi_inattivi",
    {
      title: "Allievi inattivi",
      description:
        "Allievi delle edizioni attive senza accessi da almeno N giorni o con test non svolti, con il motivo. " +
        "Serve al tutor umano per decidere chi contattare. Sola lettura.",
      inputSchema: z.object({
        giorni: z.number().int().min(1).max(365).default(7).describe("Giorni senza accessi. Predefinito: 7."),
        edizioneId: z.string().regex(FORMATO_EDIZIONE).optional().describe("Limita a un'edizione."),
        includiTestNonSvolti: z
          .boolean()
          .default(true)
          .describe("Se vero, include anche chi ha svolto meno test di quelli previsti."),
      }),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ giorni, edizioneId, includiTestNonSvolti }) => {
      const allievi = await allieviInattivi({ giorni, edizioneId, includiTestNonSvolti });
      registraChiamata("allievi_inattivi", `giorni=${giorni} -> ${allievi.length} allievi`);
      return risultatoJson({ dataRiferimento: dataRiferimento(), giorni, allievi });
    },
  );
}
