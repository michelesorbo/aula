import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { creaDbDemo, type Db } from "../../db/src/client.ts";
import { ingressoBbb, urlBbb } from "../src/bbb/api.ts";
import { domandaPubblica, type Domanda } from "../src/didattica/domande.ts";
import {
  aggiornaEdizione, aggiornaSessioneLive, annullaIscrizione, chiudiLezioneLive, creaEdizione, creaSessioneLive, eliminaSessioneLive, iscrivi, registraAppello,
} from "../src/didattica/edizioni.ts";
import { generaReportFrequenza } from "../src/frequenza/report.ts";
import { consensiMancanti, leggiImpostazioni, registraConsensi, salvaImpostazioni } from "../src/registro.ts";

const ADMIN = "AMM-DEMO";
const DOCENTE = "DOC-0001";
let db: Db;
before(async () => {
  db = await creaDbDemo();
});
after(() => db.chiudi());

const DATI = { corsoId: "CRS-DEMO-001", docenteId: DOCENTE, dataInizio: "2026-03-02", dataFine: "2026-03-31", stato: "attiva" as const };
const lezione = (dalle: string, alle: string) => ({
  titolo: "Lezione di prova", inizio: new Date(`2026-03-10T${dalle}:00Z`), fine: new Date(`2026-03-10T${alle}:00Z`),
  modalita: "presenza" as const, piattaforma: "", linkAccesso: null, luogo: "Aula 1",
});

test("edizione: date e docente controllati, iscrizioni una volta sola", async () => {
  await assert.rejects(creaEdizione({ ...DATI, dataFine: "2026-03-01" }, ADMIN, db), /fine viene prima/);
  await assert.rejects(creaEdizione({ ...DATI, docenteId: "DOC-9999" }, ADMIN, db), /docente/);
  const id = await creaEdizione(DATI, ADMIN, db);
  assert.match(id, /^EDZ-[0-9A-F]{8}$/);
  assert.equal(await iscrivi(id, ["ALL-0001", "ALL-0002", "ALL-9999"], ADMIN, db), 2);
  assert.equal(await iscrivi(id, ["ALL-0001"], ADMIN, db), 0);
  const notifiche = await db.query("SELECT 1 FROM notifiche WHERE utente_id = 'ALL-0001' AND titolo LIKE 'Sei iscritto%'");
  assert.equal(notifiche.length, 1);
  await annullaIscrizione(id, "ALL-0002", ADMIN, db);
  await aggiornaEdizione(id, { ...DATI, stato: "conclusa" }, ADMIN, db);
  const [e] = await db.query<{ stato: string; n: number }>("SELECT stato, (SELECT count(*)::int FROM iscrizioni WHERE edizione_id = e.id) AS n FROM edizioni e WHERE id = $1", [id]);
  assert.deepEqual(e, { stato: "conclusa", n: 1 });
});

test("l'iscrizione di chi ha già frequentato non si annulla", async () => {
  await assert.rejects(annullaIscrizione("EDZ-DEMO-001-A", "ALL-0001", ADMIN, db), /fa parte del registro/);
});

test("calendario e appello: controlli sugli orari, presenze nel report, poi niente modifiche", async () => {
  const id = await creaEdizione(DATI, ADMIN, db);
  await iscrivi(id, ["ALL-0001", "ALL-0002"], ADMIN, db);
  await assert.rejects(creaSessioneLive(id, lezione("12:00", "09:00"), DOCENTE, db), /ora di fine/);
  await assert.rejects(creaSessioneLive(id, { ...lezione("09:00", "12:00"), linkAccesso: "javascript:alert(1)" }, DOCENTE, db), /https/);
  const s = await creaSessioneLive(id, lezione("08:00", "12:00"), DOCENTE, db);
  await aggiornaSessioneLive(s, lezione("09:00", "12:00"), DOCENTE, db);

  const ora = (o: string) => new Date(`2026-03-10T${o}:00Z`);
  const presente = (allievoId: string, dalle: string, alle: string) => [{ allievoId, ingresso: ora(dalle), uscita: ora(alle) }];
  await assert.rejects(registraAppello(s, presente("ALL-0001", "09:00", "12:00"), DOCENTE, db, ora("08:30")), /non è ancora iniziata/);
  await assert.rejects(registraAppello(s, presente("ALL-0001", "09:00", "12:00"), DOCENTE, db, ora("10:00")), /nel futuro/);
  await assert.rejects(registraAppello(s, presente("ALL-0001", "08:00", "12:00"), DOCENTE, db), /dentro quelli della lezione/);
  assert.equal(await registraAppello(s, [...presente("ALL-0001", "09:15", "12:00"), ...presente("ALL-0003", "09:00", "12:00")], DOCENTE, db), 1, "chi non è iscritto non entra");
  assert.equal(await registraAppello(s, presente("ALL-0001", "09:00", "12:00"), DOCENTE, db), 0, "le presenze già scritte non cambiano");

  const report = await generaReportFrequenza(id, "ALL-0001", db);
  assert.deepEqual(report.map((r) => [r.durataMinuti, r.modalita]), [[165, "sincrona"]]);
  await assert.rejects(aggiornaSessioneLive(s, lezione("08:00", "12:00"), DOCENTE, db), /già presenze/);
  await assert.rejects(eliminaSessioneLive(s, DOCENTE, db), /già presenze/);
});

test("chiusura: l'uscita di chi è ancora collegato resta anche nel registro attività dell'edizione", async () => {
  const id = await creaEdizione(DATI, ADMIN, db);
  await iscrivi(id, ["ALL-0001"], ADMIN, db);
  const s = await creaSessioneLive(id, lezione("09:00", "12:00"), DOCENTE, db);
  await db.query("INSERT INTO presenze_live (sessione_live_id, utente_esterno_id, tipo, avvenuto_il) VALUES ($1, 'ALL-0001', 'ingresso', '2026-03-10T09:10:00Z')", [s]);
  assert.deepEqual(await chiudiLezioneLive(s, new Date("2026-03-10T12:00:00Z"), DOCENTE, db), ["ALL-0001"]);
  assert.equal((await generaReportFrequenza(id, "ALL-0001", db))[0]?.durataMinuti, 170);
  const audit = await db.query("SELECT 1 FROM audit_log WHERE azione = 'chiudi_sessione_live' AND dettagli->>'edizioneId' = $1", [id]);
  assert.equal(audit.length, 1);
});

test("consensi: una nuova versione del documento va accettata di nuovo", async () => {
  await registraConsensi("ALL-0004", db);
  assert.deepEqual(await consensiMancanti("ALL-0004", db), []);
  const { ente, privacy, condizioni } = await leggiImpostazioni(db);
  await salvaImpostazioni({ ente, privacy: `${privacy.testo}\nUna riga in più.`, condizioni: condizioni.testo }, ADMIN, db);
  assert.deepEqual(await consensiMancanti("ALL-0004", db), ["privacy"]);
});

test("ordinamento: l'ordine mostrato non è mai quello giusto", () => {
  for (const ids of [["a", "b", "c"], ["c", "b", "a"], ["b", "a", "c"]]) {
    const d = { id: "d1", tipo: "ordinamento", testo: "Metti in ordine", punti: 1, spiegazione: "", dati: { elementi: ids.map((id) => ({ id, testo: id })) } } as Domanda;
    const mostrato = (domandaPubblica(d) as { opzioni: Array<{ id: string }> }).opzioni.map((o) => o.id);
    assert.notDeepEqual(mostrato, ids);
    assert.deepEqual([...mostrato].sort(), [...ids].sort());
  }
});

// Il primo valore è l'esempio della documentazione di BigBlueButton.
test("BigBlueButton: firma delle chiamate e ingresso con il codice Aula", async () => {
  const query = { name: "Test Meeting", meetingID: "abc123", attendeePW: "111222", moderatorPW: "333444" };
  assert.match(urlBbb("https://bbb.test/api/", "create", query, "639259d4-9dd8-4b25-bf01-95f9567eaf4b", "sha1"), /^https:\/\/bbb\.test\/api\/create\?name=Test\+Meeting&.*&checksum=1fcbb0c4fc1f039f73aa6d697d2db9ba7f803f17$/);

  const chiamate: string[] = [];
  const finta = (esito: string) => (async (url: string) => {
    chiamate.push(String(url));
    return new Response(`<response><returncode>${esito}</returncode></response>`);
  }) as unknown as typeof fetch;
  const dati = { sessioneId: "SES-1", titolo: "Lezione 1", utente: { id: "ALL-0001", nome: "Ada Demo", moderatore: false }, urlUscita: "http://localhost:3000/agenda" };
  const config = { url: "https://bbb.test/bigbluebutton/", segreto: "segreto-di-prova" };
  const ingresso = new URL(await ingressoBbb(dati, config, finta("SUCCESS")));
  assert.equal(ingresso.pathname, "/bigbluebutton/api/join");
  assert.equal(ingresso.searchParams.get("userID"), "ALL-0001");
  assert.equal(ingresso.searchParams.get("role"), "VIEWER");
  assert.equal(new URL(chiamate[0]!).pathname, "/bigbluebutton/api/create");
  await assert.rejects(ingressoBbb(dati, config, finta("FAILED")), /non ha creato la riunione/);
});
