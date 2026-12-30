// Difese dell'app web trovate nella revisione di sicurezza (docs/CARICO-E-SICUREZZA.md).
import "./finti/registra.ts";
import { after, before, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { imposta } from "./finti/next.ts";
import type { Db } from "../../../packages/db/src/client.ts";

const { getDb } = await import("../lib/dominio.ts");
const { codificaSessione } = await import("../lib/sessione.ts");
const { inviaContenuto } = await import("../lib/archivio.ts");
const { cspPagina, haCspPropria } = await import("../lib/csp.ts");
const { pacchettiEsterniAmmessi } = await import("../lib/origine-scorm.ts");
const { riepilogoEdizioni } = await import("../lib/report.ts");
const { POST: caricaFile } = await import("../app/api/file/route.ts");
const { GET: scarica } = await import("../app/file/[fileId]/route.ts");
const { POST: webhook } = await import("../app/api/bbb/webhook/route.ts");
const { apriDiscussione } = await import("../app/discussioni/azioni.ts");

const EDIZIONE = "EDZ-DEMO-001-A";
let db: Db;
let cartella: string;
async function entraCome(id: string) {
  const [u] = await db.query<{ ruolo: "allievo" | "docente" | "amministratore"; v: number }>("SELECT ruolo, versione_sessione AS v FROM utenti WHERE id = $1", [id]);
  imposta.cookie("aula_sessione", codificaSessione({ id, ruolo: u!.ruolo, versione: u!.v, scade: Date.now() + 60_000 }));
}
before(async () => {
  db = await getDb();
  cartella = await mkdtemp(path.join(tmpdir(), "aula-difese-"));
  process.env.CARTELLA_FILE = cartella;
});
beforeEach(() => imposta.azzera());
after(async () => {
  delete process.env.CARTELLA_FILE;
  await db.chiudi();
  await rm(cartella, { recursive: true, force: true });
});

test("file: chi chiede solo le intestazioni o se ne va a metà non lascia file aperti", async () => {
  await writeFile(path.join(cartella, "prova"), Buffer.alloc(600_000, 7));
  const file = { nome: "prova.zip", tipo: "application/zip", percorso: "prova" };
  const chiedi = (range?: string) => inviaContenuto(new Request("http://localhost:3000/file/x", { headers: range ? { range } : {} }), file, "private");
  const aperti = async () => (await readdir("/dev/fd")).length;
  const prima = await aperti();
  for (let n = 0; n < 40; n++) await chiedi(); // come fa Next con HEAD: la risposta non si legge
  for (let n = 0; n < 40; n++) {
    const lettore = (await chiedi()).body!.getReader();
    await lettore.read();
    await lettore.cancel();
  }
  assert.ok((await aperti()) <= prima + 2);
  assert.equal((await (await chiedi()).arrayBuffer()).byteLength, 600_000);
  const parte = await chiedi("bytes=10-19");
  assert.deepEqual([parte.status, parte.headers.get("content-length"), (await parte.arrayBuffer()).byteLength], [206, "10", 10]);
});

test("consegne: un allievo non riempie il disco con file mai consegnati", async () => {
  await entraCome("ALL-0002");
  const [compito] = await db.query<{ id: string }>("SELECT l.id FROM lezioni l JOIN moduli m ON m.id = l.modulo_id WHERE l.tipo = 'compito' AND m.corso_id = 'CRS-DEMO-001' LIMIT 1");
  const url = `http://localhost:3000/api/file?lezione=${compito!.id}`;
  const invia = () => caricaFile(new Request(url, { method: "POST", body: "prova", headers: { host: "localhost:3000", "x-nome-file": "compito.pdf" } }));
  let ultimo = "";
  for (let n = 0; n < 10; n++) {
    const risposta = await invia();
    assert.equal(risposta.status, 200);
    ultimo = ((await risposta.json()) as { id: string }).id;
  }
  const rifiuto = await invia();
  assert.equal(rifiuto.status, 400);
  assert.match(((await rifiuto.json()) as { errore: string }).errore, /senza consegnarli/);
  // Il lavoro di una persona non resta nella memoria del browser, e gli altri non lo vedono.
  const leggi = () => scarica(new Request(`http://localhost:3000/file/${ultimo}`), { params: Promise.resolve({ fileId: ultimo }) });
  assert.equal((await leggi()).headers.get("cache-control"), "private, no-store");
  await entraCome("ALL-0001");
  assert.equal((await leggi()).status, 404);
});

test("BigBlueButton: con BBB_WEBHOOK_URL vuota la firma usa l'indirizzo pubblico, non quello interno", async () => {
  const prima = { ...process.env };
  Object.assign(process.env, { BBB_SECRET: "segreto-di-prova", BBB_WEBHOOK_URL: "", AULA_URL: "https://aula.example.test" });
  try {
    const corpo = "[]";
    const firma = (base: string) => createHash("sha256").update(`${base}/api/bbb/webhook${corpo}segreto-di-prova`).digest("hex");
    const manda = (checksum: string) =>
      webhook(new Request(`http://localhost:3000/api/bbb/webhook?checksum=${checksum}`, { method: "POST", body: corpo, headers: { "content-type": "application/json" } }));
    assert.equal((await manda(firma("https://aula.example.test"))).status, 200);
    assert.equal((await manda(firma("http://localhost:3000"))).status, 401);
  } finally {
    for (const nome of ["BBB_SECRET", "BBB_WEBHOOK_URL", "AULA_URL"]) {
      if (prima[nome] === undefined) delete process.env[nome];
      else process.env[nome] = prima[nome];
    }
  }
});

test("discussioni: un allievo non può sommergere la classe di avvisi", async () => {
  await entraCome("ALL-0001");
  const apri = async (n: number) => {
    const dati = new FormData();
    for (const [nome, valore] of Object.entries({ edizioneId: EDIZIONE, tipo: "forum", titolo: `Domanda ${n}`, testo: "Testo" })) dati.set(nome, valore);
    return apriDiscussione(null, dati).then((e) => e?.errore ?? "ok", () => "aperta");
  };
  const esiti: string[] = [];
  for (let n = 0; n < 11; n++) esiti.push(await apri(n));
  assert.deepEqual([...new Set(esiti.slice(0, 10))], ["aperta"]);
  assert.match(esiti[10]!, /molte volte in poco tempo/);
});

test("report: il gradimento è la media dei voti, da tre risposte in su", async () => {
  await db.query("DELETE FROM risposte_gradimento WHERE edizione_id = $1", [EDIZIONE]);
  const vota = (voto: number) => db.query("INSERT INTO risposte_gradimento (edizione_id, risposte) VALUES ($1, $2::jsonb)", [EDIZIONE, JSON.stringify({ voti: { chiarezza: voto, utilita: voto }, commento: "5" })]);
  const riga = async () => (await riepilogoEdizioni({ id: "AMM-DEMO", ruolo: "amministratore", nome: "Segreteria" } as never)).find((r) => r.id === EDIZIONE)!;
  await vota(5);
  await vota(4);
  assert.deepEqual([(await riga()).questionari, (await riga()).gradimento], [2, null]);
  await vota(3);
  assert.deepEqual([(await riga()).questionari, (await riga()).gradimento], [3, 4]);
});

test("pacchetti SCORM di altri: in esercizio solo con l'indirizzo separato", () => {
  const separato = { AULA_URL: "https://aula.example.test", AULA_SCORM_URL: "https://corsi.example.org" };
  assert.equal(pacchettiEsterniAmmessi({ NODE_ENV: "production" }), false);
  assert.equal(pacchettiEsterniAmmessi({ NODE_ENV: "production", ...separato, AULA_SCORM_URL: separato.AULA_URL }), false);
  assert.equal(pacchettiEsterniAmmessi({ NODE_ENV: "production", ...separato }), true);
  assert.equal(pacchettiEsterniAmmessi({ NODE_ENV: "development" }), true);
});

test("Content-Security-Policy: niente script senza nonce, e ogni route con la propria la dichiara", async () => {
  const csp = cspPagina("abc", { scorm: "https://corsi.example.org" });
  assert.match(csp, /script-src 'self' 'nonce-abc' 'strict-dynamic';/);
  assert.match(csp, /frame-src [^;]*https:\/\/corsi\.example\.org;/);
  assert.doesNotMatch(csp, /unsafe-eval/);
  assert.equal(haCspPropria("/pannello"), false);
  assert.equal(haCspPropria("/edizioni/EDZ-DEMO-001-A/registro"), false);
  assert.equal(haCspPropria("/edizioni/EDZ-DEMO-001-A/registro/pdf"), true);
  // Le route escluse servono file o contenuti: devono pensarci da sole.
  const web = path.resolve(import.meta.dirname, "..");
  for (const nome of ["lib/archivio.ts", "lib/contenuti-scorm.ts", "app/scorm-esterno/[gettone]/lettore/route.ts"]) {
    assert.match(await readFile(path.join(web, nome), "utf8"), /Content-Security-Policy/, nome);
  }
});
