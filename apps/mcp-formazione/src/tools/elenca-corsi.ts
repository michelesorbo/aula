import type { McpServer } from "@modelcontextprotocol/server";
import * as z from "zod/v4";
import { elencaCorsi } from "../dati.ts";
import { registraChiamata, risultatoJson } from "./risultati.ts";

export function registraElencaCorsi(server: McpServer): void {
  server.registerTool(
    "elenca_corsi",
    {
      title: "Elenco dei corsi",
      description:
        "Elenca i corsi della piattaforma Aula con le edizioni attive (date, docente, numero di iscritti). " +
        "Si può filtrare per tipo di corso e per regione. Sola lettura, dati demo.",
      inputSchema: z.object({
        tipo: z
          .enum(["finanziato", "autofinanziato", "riconosciuto"])
          .optional()
          .describe("Tipo di corso. Se assente, tutti i tipi."),
        regione: z
          .enum(["Calabria", "Campania", "Piemonte"])
          .optional()
          .describe("Regione del corso. Se assente, tutte le regioni."),
      }),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ tipo, regione }) => {
      const corsi = await elencaCorsi({ tipo, regione });
      registraChiamata("elenca_corsi", `-> ${corsi.length} corsi`);
      return risultatoJson(corsi);
    },
  );
}
