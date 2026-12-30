// Route e Server Action dell'app web, chiamate direttamente: chi può fare cosa.
import "./finti/registra.ts";
import { after, before, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { imposta, leggiCookie, Rinvio } from "./finti/next.ts";
import type { Db } from "../../../packages/db/src/client.ts";

const { getDb, creaUtente, creaInvito } = await import("../lib/dominio.ts");
const { codificaSessione } = await import("../lib/sessione.ts");
const { permessoScorm } = await import("../lib/permessi-firmati.ts");
const { POST: commit } = await import("../app/api/scorm/[tentativoId]/commit/route.ts");
const { POST: avvio } = await import("../app/api/scorm/[tentativoId]/avvio/route.ts");
const { GET: contenuto } = await import("../app/contenuti-scorm/[pacchettoId]/[...percorso]/route.ts");
const { GET: lettore } = await import("../app/scorm-esterno/[gettone]/lettore/route.ts");
const { GET: libreria } = await import("../app/scorm-esterno/[gettone]/libreria/route.ts");
const { GET: file } = await import("../app/scorm-esterno/[gettone]/file/[...percorso]/route.ts");
const { POST: commitEsterno } = await import("../app/scorm-esterno/[gettone]/commit/route.ts");
const { POST: avvioEsterno } = await import("../app/scorm-esterno/[gettone]/avvio/route.ts");
const { GET: registroPdf } = await import("../app/(docente)/edizioni/[edizioneId]/registro/pdf/route.ts");
const { GET: verbalePdf } = await import("../app/(docente)/edizioni/[edizioneId]/verbale/route.ts");
const { POST: caricaFile } = await import("../app/api/file/route.ts");
const { GET: esporta } = await import("../app/api/esporta/[tipo]/route.ts");
const { mandaPromemoria } = await import("../app/(docente)/edizioni/azioni.ts");
const { nuovoUtente, cambiaStato } = await import("../app/(amministrazione)/amministrazione/azioni.ts");
const { impostaPassword } = await import("../app/invito/[token]/azioni.ts");
const { accedi } = await import("../app/accesso/azioni.ts");
const { ordina, pagaSimulato, recedi, registraRecesso, respingi, rimborsa, annotaDocumento } = await import("../app/ordini/azioni.ts");
const { iscrizioneAlCorso, trovaEdizione } = await import("../lib/permessi.ts");
const { metodiPagamento } = await import("../lib/vendite.ts");
const { leggiImpostazioni } = await import("../lib/dominio.ts");

let db: Db;
let tentativo: string;
const p = <T>(valori: T) => ({ params: Promise.resolve(valori) });
const modulo = (valori: Record<string, string>) => {
  const dati = new FormData();
  for (const [nome, valore] of Object.entries(valori)) dati.set(nome, valore);
  return dati;
};
async function entraCome(id: string) {
  const [u] = await db.query<{ ruolo: "allievo" | "docente" | "amministratore" | "ispettore"; versione_sessione: number }>("SELECT ruolo, versione_sessione FROM utenti WHERE id = $1", [id]);
  imposta.cookie("aula_sessione", codificaSessione({ id, ruolo: u!.ruolo, versione: u!.versione_sessione, scade: Date.now() + 60_000 }));
}
const richiesta = (url: string, corpo?: unknown, host = new URL(url).host) =>
  new Request(url, { headers: { host }, ...(corpo === undefined ? {} : { method: "POST", body: JSON.stringify(corpo) }) });
const cmi = (stato: string) => ({ cmi: { core: { lesson_status: stato, score: { raw: "80" } }, suspend_data: "pag=2" } });
const stato = async () => (await db.query<{ stato: string }>("SELECT stato FROM tentativi_scorm WHERE id = $1", [tentativo]))[0]!.stato;

before(async () => {
  db = await getDb();
  const [t] = await db.query<{ id: string }>(
    `INSERT INTO tentativi_scorm (pacchetto_id, allievo_id, edizione_id) VALUES ('PKG-DEMO-001', 'ALL-0001', 'EDZ-DEMO-001-A')
     ON CONFLICT (pacchetto_id, allievo_id, edizione_id) DO UPDATE SET cmi = '{}' RETURNING id`,
  );
  tentativo = t!.id;
});
beforeEach(() => {
  imposta.azzera();
  delete process.env.AULA_SCORM_URL;
  delete process.env.AULA_URL;
});
after(() => db.chiudi());

const permesso = async () => {
  const [u] = await db.query<{ v: number }>("SELECT versione_sessione AS v FROM utenti WHERE id = 'ALL-0001'");
  return permessoScorm(tentativo, u!.v);
};
const separa = () => {
  process.env.AULA_SCORM_URL = "http://127.0.0.1:3000";
  process.env.AULA_URL = "http://localhost:3000";
};
const FUORI = "http://127.0.0.1:3000/scorm-esterno/x/lettore";

test("commit SCORM in Aula: solo dell'allievo a cui appartiene il tentativo", async () => {
  const invia = (corpo: unknown) => commit(richiesta("http://localhost:3000/x", corpo), p({ tentativoId: tentativo }));
  assert.equal((await invia(cmi("completed"))).status, 401);
  await entraCome("ALL-0002");
  assert.equal((await invia(cmi("completed"))).status, 404);
  assert.equal((await avvio(richiesta("http://localhost:3000/x", {}), p({ tentativoId: tentativo }))).status, 404);
  await entraCome("DOC-0001");
  assert.equal((await invia(cmi("completed"))).status, 401);
  await entraCome("ALL-0001");
  assert.equal((await commit(richiesta("http://localhost:3000/x", {}), p({ tentativoId: "x" }))).status, 404);
  await db.query("UPDATE tentativi_scorm SET stato = 'non_iniziato' WHERE id = $1", [tentativo]);
  assert.deepEqual(await (await invia(cmi("incomplete"))).json(), { result: true, errorCode: 0 });
  assert.equal(await stato(), "in_corso");
  assert.deepEqual(await (await invia({ altro: 1 })).json(), { result: false, errorCode: 101 });
  assert.equal((await invia({ cmi: { x: "a".repeat(140_000) } })).status, 413);
  assert.equal((await avvio(richiesta("http://localhost:3000/x", {}), p({ tentativoId: tentativo }))).status, 204);
});

test("sessione: chi viene sospeso o cambia versione la perde subito", async () => {
  await entraCome("ALL-0001");
  const apri = () => contenuto(richiesta("http://localhost:3000/x"), p({ pacchettoId: "PKG-DEMO-001", percorso: ["index.html"] }));
  const aperto = await apri();
  assert.equal(aperto.status, 200);
  assert.match(aperto.headers.get("Content-Security-Policy")!, /connect-src 'none'/);
  await db.query("UPDATE utenti SET stato = 'sospeso' WHERE id = 'ALL-0001'");
  assert.equal((await apri()).status, 401);
  await db.query("UPDATE utenti SET stato = 'attivo', versione_sessione = versione_sessione + 1 WHERE id = 'ALL-0001'");
  assert.equal((await apri()).status, 401);
  // Con l'origine separata i file non si leggono più da Aula.
  await entraCome("ALL-0001");
  separa();
  assert.equal((await apri()).status, 404);
});

test("origine separata: pagina, libreria, file e progressi con il solo permesso firmato", async () => {
  separa();
  const gettone = await permesso();
  const pagina = await lettore(richiesta(FUORI), p({ gettone }));
  assert.equal(pagina.status, 200);
  assert.match(pagina.headers.get("Content-Security-Policy")!, /frame-ancestors http:\/\/localhost:3000$/);
  const dati = JSON.parse((await pagina.text()).match(/id="dati">(.*?)<\/script>/s)![1]!) as { cmi: { core: Record<string, string> }; avvio: string };
  assert.equal(dati.cmi.core.student_id, "ALL-0001");
  assert.equal(dati.cmi.core.entry, "resume");
  assert.match(await (await libreria(richiesta(FUORI), p({ gettone }))).text(), /Scorm12API/);

  const documento = await file(richiesta(FUORI), p({ gettone, percorso: [dati.avvio] }));
  assert.equal(documento.status, 200);
  assert.match(documento.headers.get("Content-Security-Policy")!, /connect-src 'self'.*frame-ancestors 'self' http:\/\/localhost:3000$/);
  assert.equal((await file(richiesta(FUORI), p({ gettone, percorso: ["..", "..", "package.json"] }))).status, 404);

  assert.equal((await avvioEsterno(richiesta(FUORI, {}), p({ gettone }))).status, 204);
  assert.deepEqual(await (await commitEsterno(richiesta(FUORI, cmi("completed")), p({ gettone }))).json(), { result: true, errorCode: 0 });
  assert.equal(await stato(), "completato");
});

test("origine separata: niente senza permesso, dall'indirizzo di Aula o con l'account sospeso", async () => {
  const gettone = await permesso();
  const risposta = async (g: string, url = FUORI) => (await lettore(richiesta(url), p({ gettone: g }))).status;
  assert.equal(await risposta(gettone), 404); // non configurata
  separa();
  assert.equal(await risposta(gettone), 200);
  assert.equal(await risposta("falso"), 404);
  assert.equal(await risposta(gettone, "http://localhost:3000/scorm-esterno/x/lettore"), 404);
  assert.equal((await commitEsterno(richiesta("http://localhost:3000/x", cmi("passed")), p({ gettone }))).status, 404);
  await db.query("UPDATE utenti SET stato = 'sospeso' WHERE id = 'ALL-0001'");
  assert.equal(await risposta(gettone), 404);
  await db.query("UPDATE utenti SET stato = 'attivo' WHERE id = 'ALL-0001'");
  assert.equal(await risposta(gettone), 200);
  // Account scaduto.
  await db.query("UPDATE utenti SET valido_fino = '2020-01-01' WHERE id = 'ALL-0001'");
  assert.equal(await risposta(gettone), 404);
  await db.query("UPDATE utenti SET valido_fino = NULL WHERE id = 'ALL-0001'");
  // Corso finito: il contenuto non si apre e non registra più nulla.
  await db.query("UPDATE edizioni SET stato = 'conclusa' WHERE id = 'EDZ-DEMO-001-A'");
  assert.equal(await risposta(gettone), 404);
  await entraCome("ALL-0001");
  assert.equal((await commit(richiesta("http://localhost:3000/x", cmi("passed")), p({ tentativoId: tentativo }))).status, 404);
  await db.query("UPDATE edizioni SET stato = 'attiva' WHERE id = 'EDZ-DEMO-001-A'");
  // Password cambiata: il vecchio indirizzo non vale più.
  await db.query("UPDATE utenti SET versione_sessione = versione_sessione + 1 WHERE id = 'ALL-0001'");
  assert.equal(await risposta(gettone), 404);
  assert.equal(await risposta(await permesso()), 200);
});

test("caricamenti: fuori da proxy.ts ma con gli stessi controlli, e un file arrivato a metà si rifiuta", async () => {
  const cartella = await mkdtemp(path.join(tmpdir(), "aula-file-"));
  process.env.CARTELLA_FILE = cartella;
  try {
    await entraCome("DOC-0001");
    const invia = async (altre: Record<string, string>, url = "http://localhost:3000/api/file?corso=CRS-DEMO-001") => {
      const esito = await caricaFile(new Request(url, { method: "POST", body: "prova", headers: { host: new URL(url).host, "x-nome-file": "nota.txt", ...altre } }));
      return [esito.status, ((await esito.json()) as { errore?: string }).errore];
    };
    assert.deepEqual(await invia({ "sec-fetch-site": "same-origin", "content-length": "5" }), [200, undefined]);
    assert.deepEqual(await invia({ "sec-fetch-site": "same-site" }), [400, "Richiesta non ammessa."]);
    assert.deepEqual(await invia({ "content-length": "9000" }), [400, "Il file non è arrivato intero: riprova."]);
    separa();
    assert.deepEqual(await invia({}, "http://127.0.0.1:3000/api/file?corso=CRS-DEMO-001"), [400, "Richiesta non ammessa."]);
    assert.deepEqual(await readdir(path.join(cartella, "in-arrivo")), []);
  } finally {
    delete process.env.CARTELLA_FILE;
    await rm(cartella, { recursive: true, force: true });
  }
});

test("ogni route che riceve file è esclusa da proxy.ts, che la taglierebbe a 10 MB", async () => {
  const web = path.resolve(import.meta.dirname, "..");
  const [, matcher] = /matcher: "(.+)"/.exec(await readFile(path.join(web, "proxy.ts"), "utf8"))!;
  const passa = (percorso: string) => new RegExp(`^${matcher}$`).test(percorso);
  const riceventi: string[] = [];
  for (const file of await readdir(path.join(web, "app"), { recursive: true })) {
    if (file.endsWith("route.ts") && /\b(salvaFile|scaricaCorpo)\(/.test(await readFile(path.join(web, "app", file), "utf8"))) riceventi.push(`/${path.dirname(file)}`);
  }
  assert.deepEqual(riceventi.sort(), ["/api/file", "/api/scorm/importa"]);
  assert.deepEqual(riceventi.filter(passa), []);
  for (const pagina of ["/", "/pannello", "/api/file/altro", "/file/x", "/api/scorm/genera", "/scorm-esterno/x/lettore"]) assert.equal(passa(pagina), true, pagina);
});

test("PDF ed esportazioni: solo per le proprie edizioni", async () => {
  const pdf = (route: typeof registroPdf | typeof verbalePdf, edizioneId = "EDZ-DEMO-001-A") => route(richiesta("http://localhost:3000/x"), p({ edizioneId }));
  await assert.rejects(async () => pdf(registroPdf), (e) => e instanceof Rinvio && e.verso === "/accesso");
  await entraCome("ALL-0001");
  await assert.rejects(async () => pdf(registroPdf));
  await entraCome("DOC-0002");
  await assert.rejects(async () => pdf(registroPdf));
  await assert.rejects(async () => pdf(verbalePdf));
  await entraCome("DOC-0001");
  for (const route of [registroPdf, verbalePdf]) {
    const risposta = await pdf(route);
    assert.equal(risposta.headers.get("Content-Type"), "application/pdf");
    assert.equal(Buffer.from(await risposta.arrayBuffer()).subarray(0, 5).toString(), "%PDF-");
  }
  const archivio = await esporta(richiesta("http://localhost:3000/api/esporta/archivio?edizione=EDZ-DEMO-001-A"), p({ tipo: "archivio" }));
  assert.match(await archivio.text(), /Codice allievo/);
});

test("azioni: ruolo e titolarità si controllano sul server", async () => {
  const promemoria = () => mandaPromemoria(null, modulo({ edizioneId: "EDZ-DEMO-001-A", allievoId: "ALL-0001" }));
  await entraCome("ALL-0001");
  await assert.rejects(promemoria());
  await assert.rejects(nuovoUtente(null, modulo({ ruolo: "amministratore", nome: "Intruso Finto", email: "intruso@example.test" })), Rinvio);
  await entraCome("DOC-0002");
  await assert.rejects(promemoria());
  await entraCome("DOC-0001");
  await assert.rejects(cambiaStato(null, modulo({ utenteId: "ALL-0001" })), Rinvio);
  assert.match((await promemoria())!.ok!, /in Aula/);
  assert.match((await promemoria())!.errore!, /già partito/);
  assert.equal((await db.query("SELECT 1 FROM utenti WHERE email = 'intruso@example.test'")).length, 0);
});

test("invito e accesso: password scelta con il link, poi si entra; niente rinvii esterni", async () => {
  const id = await creaUtente("allievo", { nome: "Prova Accesso", email: "accesso@example.test" }, "AMM-DEMO", db);
  const password = "una frase lunga di prova";
  const token = await creaInvito(id, "AMM-DEMO", db);
  assert.match((await impostaPassword(null, modulo({ token, password, ripetuta: "altra" })))!.errore!, /non coincidono/);
  await assert.rejects(impostaPassword(null, modulo({ token, password, ripetuta: password })), Rinvio);
  assert.ok(leggiCookie("aula_sessione"));
  imposta.azzera();
  assert.match((await accedi(null, modulo({ email: "accesso@example.test", password: "sbagliata sbagliata" })))!.errore!, /non corrette/);
  await assert.rejects(accedi(null, modulo({ email: "accesso@example.test", password, torna: "https://male.example" })), (e) => e instanceof Rinvio && e.verso === "/pannello");
});

test("ordine e recesso: solo di chi ha comprato, poi l'accesso si chiude ovunque; il CSV ha i dati per la fattura", async () => {
  const compra = await creaUtente("allievo", { nome: "Rosa Recede", email: "rosa@example.test" }, "AMM-DEMO", db);
  await db.query("INSERT INTO consensi (utente_id, documento, versione) VALUES ($1, 'privacy', 1), ($1, 'condizioni', 1)", [compra]);
  const dati = {
    edizioneId: "EDZ-DEMO-001-B", metodo: "online", importoVisto: "4900", condizioniViste: "1", recessoVisto: "1", accetto: "on", tipoCliente: "persona", intestatario: "Rosa Recede",
    codiceFiscale: "RCDRSO00A00Z000X", indirizzo: "Via Inventata 1", cap: "00000", comune: "Città Inventata", provincia: "XX",
  };
  await entraCome(compra);
  assert.match((await ordina(null, modulo(dati)))!.errore!, /chiedere di iniziare subito/);
  const verso = await ordina(null, modulo({ ...dati, avvioAnticipato: "on" })).then(() => "", (e: unknown) => (e instanceof Rinvio ? e.verso : Promise.reject(e)));
  const ordineId = verso.split("/").pop()!;
  assert.match(ordineId, /^ORD-/);
  assert.equal((await pagaSimulato(null, modulo({ ordineId })))!.ok, "Pagamento riuscito.");
  const io = { id: compra, nome: "Rosa Recede", ruolo: "allievo" as const, ambitoRegione: null } as Parameters<typeof trovaEdizione>[0];
  assert.ok(await iscrizioneAlCorso(compra, "CRS-DEMO-001"));
  const [t] = await db.query<{ id: string }>("INSERT INTO tentativi_scorm (pacchetto_id, allievo_id, edizione_id) VALUES ('PKG-DEMO-001', $1, 'EDZ-DEMO-001-B') RETURNING id", [compra]);
  const invia = () => commit(richiesta("http://localhost:3000/x", cmi("incomplete")), p({ tentativoId: t!.id }));
  assert.equal((await invia()).status, 200);

  await entraCome("ALL-0001");
  assert.match((await recedi(null, modulo({ ordineId, nome: "Ada" })))!.errore!, /non trovato/, "l'ordine è di un'altra persona");
  assert.ok(await iscrizioneAlCorso(compra, "CRS-DEMO-001"));
  for (const riservata of [registraRecesso, respingi, rimborsa, annotaDocumento]) {
    await assert.rejects(riservata(null, modulo({ ordineId, nome: "Ada", motivo: "x", ricevutoIl: "2026-12-30", tipo: "fattura" })), Rinvio, "solo la segreteria");
  }

  await entraCome(compra);
  await assert.rejects(recedi(null, modulo({ ordineId, nome: "Rosa Recede" })), (e: unknown) => e instanceof Rinvio && e.verso === `/ordini/${ordineId}`);
  assert.equal(await iscrizioneAlCorso(compra, "CRS-DEMO-001"), null);
  assert.equal(await trovaEdizione(io, "EDZ-DEMO-001-B"), null);
  assert.equal((await invia()).status, 404, "una lezione rimasta aperta non registra più nulla");

  await entraCome("AMM-DEMO");
  assert.match((await annotaDocumento(null, modulo({ ordineId, tipo: "fattura", numero: "7", data: "2026-12-01" })))!.ok!, /Salvato/);
  const righe = (await (await esporta(richiesta("http://localhost:3000/api/esporta/ordini?stato=recesso"), p({ tipo: "ordini" }))).text()).trim().split("\r\n");
  assert.equal(righe.length, 2);
  const riga = Object.fromEntries(righe[0]!.replace("\uFEFF", "").split(";").map((nome, i) => [nome, righe[1]!.split(";")[i]]));
  assert.deepEqual(
    [riga["Cliente"], riga["Codice fiscale"], riga["CAP"], riga["Aliquota"], riga["Bollo"], riga["Fattura"], riga["Data fattura"]],
    ["Persona", "RCDRSO00A00Z000X", "00000", "22", "NO", "7", "2026-12-01"],
  );
  assert.match(riga["Imponibile"]!, /40,16/);
  assert.match((await rimborsa(null, modulo({ ordineId, motivo: "Recesso", somma: "45,00" })))!.ok!, /Rimborso registrato/);
});

test("fuori dalla demo non si vende con le condizioni di esempio", async () => {
  const imp = await leggiImpostazioni(db);
  const pronte = { ...imp, condizioniVendita: { versione: 2, testo: "Condizioni dell'ente." } };
  assert.ok(metodiPagamento(imp).includes("bonifico"), "nella demo si può provare tutto");
  const { NODE_ENV: prima } = process.env;
  Object.assign(process.env, { NODE_ENV: "production" });
  try {
    assert.deepEqual(metodiPagamento(imp), []);
    assert.deepEqual(metodiPagamento(pronte), ["bonifico"]);
  } finally {
    if (prima === undefined) Reflect.deleteProperty(process.env, "NODE_ENV");
    else Object.assign(process.env, { NODE_ENV: prima });
  }
});
