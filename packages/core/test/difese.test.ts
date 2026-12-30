// Difese contro l'abuso trovate nella revisione di sicurezza (docs/CARICO-E-SICUREZZA.md).
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { creaDbDemo, verificaDestinazione, type Db } from "../../db/src/client.ts";
import { chiaviUsate, type Disegno } from "../src/attestati/layout.ts";
import { testoInHtml } from "../src/didattica/blocchi.ts";
import { aggiornaCorso, leggiCorso } from "../src/didattica/corsi.ts";
import { iscrivi } from "../src/didattica/edizioni.ts";
import { avviaTentativo, inviaTentativo, salvaRisposte } from "../src/didattica/quiz.ts";
import { consegnaCompito } from "../src/didattica/progressi.ts";
import { entroIlLimite } from "../src/identita/limiti.ts";
import { autentica, creaInvito, creaUtente, importaAllievi, registraAllievo, trovaUtente, usaInvito } from "../src/identita/utenti.ts";
import { creaCsv } from "../src/registro.ts";
import { analizzaManifest } from "../src/scorm/manifest.ts";
import { iscrivitiDaSolo } from "../src/vendite/catalogo.ts";

const ADMIN = "AMM-DEMO";
const EDIZIONE = "EDZ-DEMO-001-A";
const PASSWORD = "una frase lunga di prova";
let db: Db;
before(async () => {
  db = await creaDbDemo();
});
after(() => db.chiudi());

test("limiti d'uso: richieste insieme contano una per una", async () => {
  const esiti = await Promise.all(Array.from({ length: 12 }, () => entroIlLimite("(prova)", "ALL-0001", { massimo: 5, minuti: 15 }, db)));
  assert.equal(esiti.filter(Boolean).length, 5);
  assert.equal(await entroIlLimite("(prova)", "ALL-0002", { massimo: 5, minuti: 15 }, db), true, "gli altri non c'entrano");
});

test("account registrato con l'email di un altro: l'importazione lo passa alla segreteria", async () => {
  const falso = await registraAllievo({ nome: "Chi Sono", email: "vera.persona@example.test", password: PASSWORD }, "10.2.0.1", db);
  await assert.rejects(iscrivi(EDIZIONE, [falso.id], ADMIN, db), /non ha mai confermato l'email: Chi Sono/);
  const esito = await importaAllievi([{ nome: "Vera", cognome: "Persona", email: "vera.persona@example.test" }], EDIZIONE, ADMIN, db);
  assert.deepEqual([esito.creati, esito.ripresi, esito.iscritti, esito.errori], [[], [falso.id], 1, []]);
  await assert.rejects(autentica("vera.persona@example.test", PASSWORD, "10.2.0.2", db), /non corrette/);
  const dopo = (await trovaUtente(falso.id, db))!;
  assert.equal(dopo.nome, "Vera Persona");
  assert.equal(dopo.versione_sessione, falso.versione_sessione + 1, "le sessioni aperte si chiudono");
  // La persona vera entra con il link della segreteria e poi l'account è come gli altri.
  await usaInvito(await creaInvito(falso.id, ADMIN, db), "un'altra frase molto lunga", db);
  const ancora = await importaAllievi([{ nome: "Vera Persona", email: "vera.persona@example.test" }], EDIZIONE, ADMIN, db);
  assert.deepEqual([ancora.ripresi, ancora.iscritti], [[], 0]);
  assert.ok(await autentica("vera.persona@example.test", "un'altra frase molto lunga", "10.2.0.2", db));
});

test("ripresa da un elenco: o tutto o niente, e la scheda non si perde", async () => {
  const { id } = await registraAllievo({ nome: "Nome Inventato", email: "ripresa@example.test", password: PASSWORD }, "10.2.0.4", db);
  await db.query("UPDATE allievi SET telefono = '000 111', luogo_nascita = 'Torino', data_nascita = '1990-02-03' WHERE id = $1", [id]);
  const riga = { nome: "Nome Vero", email: "ripresa@example.test" };
  const sbagliata = await importaAllievi([{ ...riga, "codice fiscale": "ERRATO" }], EDIZIONE, ADMIN, db);
  assert.deepEqual([sbagliata.ripresi, sbagliata.iscritti, sbagliata.errori.length], [[], 0, 1]);
  assert.equal((await autentica("ripresa@example.test", PASSWORD, "10.2.0.4", db)).id, id, "con un dato sbagliato non è cambiato nulla");
  assert.deepEqual((await importaAllievi([riga], EDIZIONE, ADMIN, db)).ripresi, [id]);
  const [scheda] = await db.query("SELECT nome, telefono, luogo_nascita, data_nascita::text FROM allievi WHERE id = $1", [id]);
  assert.deepEqual(scheda, { nome: "Nome Vero", telefono: "000 111", luogo_nascita: "Torino", data_nascita: "1990-02-03" });
});

test("molti accessi insieme: chi trova la fila piena riprova subito, e dopo tutto torna normale", async () => {
  const esiti = await Promise.all(Array.from({ length: 120 }, (_, n) => autentica(`nessuno-${n}@example.test`, PASSWORD, "10.2.0.5", db).then(() => "", (e: Error) => e.message)));
  assert.deepEqual([...new Set(esiti)].sort(), ["Email o password non corrette.", "In questo momento stanno entrando molte persone: riprova tra qualche secondo."]);
  await assert.rejects(autentica("ancora-nessuno@example.test", PASSWORD, "10.2.0.6", db), /non corrette/);
});

test("iscriversi da soli: con la posta attiva serve l'email confermata", async () => {
  const nuovo = await registraAllievo({ nome: "Senza Conferma", email: "senza.conferma@example.test", password: PASSWORD }, "10.2.0.3", db);
  const [gratis] = await db.query<{ id: string }>("SELECT id FROM edizioni WHERE iscrizione = 'autonoma' AND prezzo_centesimi = 0 AND stato <> 'conclusa' LIMIT 1");
  const prima = { posta: process.env.AULA_POSTA_MITTENTE, url: process.env.AULA_URL };
  process.env.AULA_POSTA_MITTENTE = "aula@ente.example";
  process.env.AULA_URL = "http://localhost:3000";
  try {
    await assert.rejects(iscrivitiDaSolo(gratis!.id, nuovo.id, db), /Prima conferma il tuo indirizzo email/);
    await db.query("UPDATE utenti SET email_verificata_il = now() WHERE id = $1", [nuovo.id]);
    await iscrivitiDaSolo(gratis!.id, nuovo.id, db);
  } finally {
    for (const [nome, valore] of [["AULA_POSTA_MITTENTE", prima.posta], ["AULA_URL", prima.url]] as const) {
      if (valore === undefined) delete process.env[nome];
      else process.env[nome] = valore;
    }
  }
});

test("codici: dopo ALL-9999 si continua", async () => {
  await db.query("INSERT INTO allievi (id, nome, email) VALUES ('ALL-9999', 'Ultimo A Quattro', 'ultimo@example.test')");
  assert.equal(await creaUtente("allievo", { nome: "Primo Oltre", email: "oltre@example.test" }, ADMIN, db), "ALL-10000");
  assert.equal(await creaUtente("allievo", { nome: "Secondo Oltre", email: "oltre2@example.test" }, ADMIN, db), "ALL-10001");
});

test("esercizio lasciato aperto: a corso concluso non si salva e non si consegna", async () => {
  const [quiz] = await db.query<{ quiz_id: string }>("SELECT l.quiz_id FROM lezioni l JOIN quiz q ON q.id = l.quiz_id JOIN moduli m ON m.id = l.modulo_id WHERE m.corso_id = 'CRS-DEMO-001' AND q.tipo <> 'verifica_finale' LIMIT 1");
  const tentativo = await avviaTentativo(quiz!.quiz_id, "ALL-0002", EDIZIONE, db);
  await db.query("UPDATE edizioni SET stato = 'conclusa' WHERE id = $1", [EDIZIONE]);
  assert.equal(await salvaRisposte(tentativo, "ALL-0002", {}, db), false);
  await assert.rejects(inviaTentativo(tentativo, "ALL-0002", {}, db), /non è più attivo/);
  await db.query("UPDATE edizioni SET stato = 'attiva' WHERE id = $1", [EDIZIONE]);
  assert.equal(await salvaRisposte(tentativo, "ALL-0002", {}, db), true);
});

test("compito: due invii insieme fanno una consegna sola", async () => {
  const [compito] = await db.query<{ id: string }>("SELECT l.id FROM lezioni l JOIN moduli m ON m.id = l.modulo_id WHERE l.tipo = 'compito' AND m.corso_id = 'CRS-DEMO-001' LIMIT 1");
  const chiave = { lezioneId: compito!.id, allievoId: "ALL-0003", edizioneId: EDIZIONE };
  await db.query("DELETE FROM consegne WHERE lezione_id = $1 AND allievo_id = $2", [chiave.lezioneId, chiave.allievoId]);
  const esiti = await Promise.allSettled([1, 2, 3].map((n) => consegnaCompito(chiave, { testo: `invio ${n}`, fileId: null }, db)));
  assert.equal(esiti.filter((e) => e.status === "fulfilled").length, 1);
});

test("regole del corso: a edizioni avviate le cambia solo l'amministratore, e resta scritto cosa", async () => {
  const { id, copertina_id: _copertina, ...corso } = (await leggiCorso("CRS-DEMO-001", db))!;
  const nuovo = { ...corso, titolo: "Titolo del docente" };
  await aggiornaCorso(id, nuovo, "DOC-0001", db, { amministratore: false });
  await assert.rejects(aggiornaCorso(id, { ...nuovo, soglia_frequenza: 1, regione: "Campania" }, "DOC-0001", db, { amministratore: false }), /solo un amministratore \(regione, frequenza minima\)/);
  await assert.rejects(aggiornaCorso(id, { ...nuovo, stato: "bozza" }, "DOC-0001", db, { amministratore: false }), /ritorno in bozza/);
  await aggiornaCorso(id, { ...nuovo, soglia_frequenza: 70 }, ADMIN, db, { amministratore: true });
  const [audit] = await db.query<{ dettagli: Record<string, unknown> }>("SELECT dettagli FROM audit_log WHERE azione = 'modifica_corso' ORDER BY id DESC LIMIT 1");
  assert.deepEqual(audit!.dettagli["soglia_frequenza"], { prima: corso.soglia_frequenza, dopo: 70 });
});

test("testi fatti per rallentare il server: si leggono subito", () => {
  const inizio = performance.now();
  chiaviUsate({ elementi: Array.from({ length: 60 }, () => ({ tipo: "testo", testo: `{{${" ".repeat(1998)}` })) } as unknown as Disegno);
  testoInHtml("[".repeat(20_000));
  assert.ok(performance.now() - inizio < 500);
  assert.match(testoInHtml("vedi [il sito](https://example.test/a)"), /<a href="https:\/\/example\.test\/a"/);
});

test("CSV: niente formule, nemmeno dopo uno spazio o una virgola", () => {
  const righe = creaCsv(["a"], [[" =1+1"], ["＝1+1"], ["Rossi,=cmd"]]).split("\r\n");
  assert.deepEqual(righe.slice(1, 4), ["' =1+1", "'＝1+1", '"Rossi,=cmd"']);
});

test("manifest: l'indirizzo di un contenuto non esce dal pacchetto", () => {
  const manifest = (href: string) => `<manifest identifier="m"><metadata><schemaversion>1.2</schemaversion></metadata><organizations><organization><title>T</title><item identifierref="r"><title>S</title></item></organization></organizations><resources><resource identifier="r" adlcp:scormtype="sco" href="${href}"/></resources></manifest>`;
  assert.equal(analizzaManifest(manifest("sco/index.html")).sco[0]!.href, "sco/index.html");
  for (const href of ["../../pannello", "sco/../../x", "https://altro.test/", "/pannello", "\\x"]) assert.throws(() => analizzaManifest(manifest(href)), /percorso relativo/, href);
});

test("DATABASE_URL: l'host non si nasconde tra i parametri", () => {
  assert.throws(() => verificaDestinazione("postgres://u@localhost/aula?host=altro.example"), /tra i parametri/);
  assert.doesNotThrow(() => verificaDestinazione("postgres://u@localhost/aula?application_name=prova"));
});
