// Route e Server Action dell'app web, chiamate direttamente: chi può fare cosa.
import "./finti/registra.ts";
import { after, before, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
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
const { GET: esporta } = await import("../app/api/esporta/[tipo]/route.ts");
const { mandaPromemoria } = await import("../app/(docente)/edizioni/azioni.ts");
const { nuovoUtente, cambiaStato } = await import("../app/(amministrazione)/amministrazione/azioni.ts");
const { impostaPassword } = await import("../app/invito/[token]/azioni.ts");
const { accedi } = await import("../app/accesso/azioni.ts");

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
