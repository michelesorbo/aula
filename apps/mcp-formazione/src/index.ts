// Avvio del server MCP "formazione" su stdio (vedi .mcp.json).
// Su stdout passa solo il protocollo: i messaggi di log vanno su stderr.
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { createServer } from "./server.ts";

serveStdio(createServer);
console.error('Server MCP "formazione" in ascolto su stdio');
