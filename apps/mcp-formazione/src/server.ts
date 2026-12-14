// Server MCP "formazione": quattro tool in sola lettura sui dati di Aula.
import { McpServer } from "@modelcontextprotocol/server";
import { registraAllieviInattivi } from "./tools/allievi-inattivi.ts";
import { registraElencaCorsi } from "./tools/elenca-corsi.ts";
import { registraReportFrequenza } from "./tools/report-frequenza.ts";
import { registraStatoAllievo } from "./tools/stato-allievo.ts";

export function createServer(): McpServer {
  const server = new McpServer({ name: "formazione", version: "0.1.0" });
  registraElencaCorsi(server);
  registraStatoAllievo(server);
  registraReportFrequenza(server);
  registraAllieviInattivi(server);
  return server;
}
