import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { InMemoryTransport } from "@modelcontextprotocol/server";
import { createServer } from "../src/server.ts";

// Client JSON-RPC minimo sopra il trasporto in memoria dell'SDK.
type Risposta = { id: number; result?: Record<string, unknown>; error?: { message: string } };
const [lato, latoServer] = InMemoryTransport.createLinkedPair();
const inAttesa = new Map<number, (r: Risposta) => void>();
let prossimoId = 1;
lato.onmessage = (messaggio) => {
  const r = messaggio as unknown as Risposta;
  inAttesa.get(r.id)?.(r);
  inAttesa.delete(r.id);
};
function richiesta(method: string, params: Record<string, unknown> = {}): Promise<Risposta> {
  const id = prossimoId++;
  return new Promise((risolvi) => {
    inAttesa.set(id, risolvi);
    void lato.send({ jsonrpc: "2.0", id, method, params });
  });
}
async function chiama(name: string, args: Record<string, unknown>) {
  const r = await richiesta("tools/call", { name, arguments: args });
  const result = r.result as { content: Array<{ text: string }>; isError?: boolean };
  return { isError: result.isError === true, testo: result.content[0]!.text };
}

const server = createServer();
before(async () => {
  await server.connect(latoServer);
  await lato.start();
  const init = await richiesta("initialize", {
    protocolVersion: "2025-06-18",
    capabilities: {},
    clientInfo: { name: "test", version: "0" },
  });
  assert.equal((init.result?.serverInfo as { name: string }).name, "formazione");
  await lato.send({ jsonrpc: "2.0", method: "notifications/initialized" });
});
after(() => server.close());

test("quattro tool, tutti in sola lettura", async () => {
  const r = await richiesta("tools/list");
  const tools = r.result?.tools as Array<{ name: string; annotations?: { readOnlyHint?: boolean } }>;
  assert.deepEqual(tools.map((t) => t.name).sort(), ["allievi_inattivi", "elenca_corsi", "report_frequenza", "stato_allievo"]);
  assert.ok(tools.every((t) => t.annotations?.readOnlyHint === true));
});

test("elenca_corsi filtra per regione", async () => {
  const { isError, testo } = await chiama("elenca_corsi", { regione: "Calabria" });
  assert.equal(isError, false);
  assert.deepEqual(JSON.parse(testo).map((c: { id: string }) => c.id), ["CRS-DEMO-003"]);
});

test("stato_allievo e report_frequenza sui dati demo", async () => {
  const stato = JSON.parse((await chiama("stato_allievo", { allievoId: "ALL-0001" })).testo);
  assert.equal(stato.nome, "Ada Finta");
  const report = JSON.parse((await chiama("report_frequenza", { edizioneId: "EDZ-DEMO-001-A", allievoId: "ALL-0001" })).testo);
  assert.deepEqual(report.totaliMinuti, { sincrona: 226, asincrona: 18, totale: 244 });
});

test("allievi_inattivi usa la soglia predefinita di 7 giorni", async () => {
  const dati = JSON.parse((await chiama("allievi_inattivi", { includiTestNonSvolti: false })).testo);
  assert.equal(dati.giorni, 7);
  assert.deepEqual(dati.allievi.map((a: { allievoId: string }) => a.allievoId), ["ALL-0002", "ALL-0003", "ALL-0004"]);
});

test("parametri scelti dal modello: validati prima di toccare i dati", async () => {
  const iniezione = await chiama("stato_allievo", { allievoId: "ALL-0001' OR '1'='1" });
  assert.equal(iniezione.isError, true);
  assert.match(iniezione.testo, /validation/i);
  const nonIscritto = await chiama("report_frequenza", { edizioneId: "EDZ-DEMO-001-A", allievoId: "ALL-0004" });
  assert.equal(nonIscritto.isError, true);
  assert.match(nonIscritto.testo, /non è iscritto/);
  assert.equal((await chiama("stato_allievo", { allievoId: "ALL-9999" })).isError, true);
});
