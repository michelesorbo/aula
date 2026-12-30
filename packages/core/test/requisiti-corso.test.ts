// Regole attivate corso per corso: frequenza per la verifica finale (ASR-03),
// verbale (ASR-06), presa visione (ASR-08), corsi sulla sicurezza, date delle attività online (CAM-06).
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { requisitiAttestato } from "../src/attestati/attestati.ts";
import { aggiornaCorso, creaCorso, duplicaCorso, leggiCorso, PROGETTO_VUOTO } from "../src/didattica/corsi.ts";
import { percorsoAllievo } from "../src/didattica/progressi.ts";
import { salvaCalendarioAsincrono } from "../src/didattica/edizioni.ts";
import { avviaTentativo, inviaTentativo, leggiTentativo } from "../src/didattica/quiz.ts";
import { confermaPresaVisione, mancanzeProgetto, presaVisione, schedaCorso } from "../src/didattica/scheda-corso.ts";
import { accessoVerificaFinale, verbaleVerifica } from "../src/didattica/verifica-finale.ts";
import { calendarioAsincrono } from "../src/formazione/consultazioni.ts";
import { conservazioneMinima, regoleRegione } from "../src/regioni/index.ts";
import { avvisiQuotaFad, quotaFadEdizione, type CorsoPerQuota } from "../src/regioni/quote.ts";
import { creaDbDemo, type Db } from "../../db/src/client.ts";

const VERIFICA = "20000000-0000-4000-8000-000000000002";
const [ED1, ED2, ED3] = ["EDZ-DEMO-001-A", "EDZ-DEMO-002-A", "EDZ-DEMO-003-A"];
const ADA = "ALL-0001";

let db: Db;
before(async () => {
  db = await creaDbDemo();
});
after(() => db.chiudi());

test("verifica finale: libera se il corso non chiede la frequenza, bloccata sotto la soglia", async () => {
  assert.equal(await accessoVerificaFinale(ED1, ADA, db), null);

  await db.query("UPDATE corsi SET verifica_con_frequenza = true WHERE id = 'CRS-DEMO-001'");
  assert.deepEqual(await accessoVerificaFinale(ED1, ADA, db), { ammesso: false, frequenza: 16, soglia: 90 });
  await assert.rejects(avviaTentativo(VERIFICA, ADA, ED1, db), /almeno il 90% di frequenza: finora risulta il 16%/);
  // Il blocco vale solo per la verifica finale, non per gli esercizi.
  assert.ok(await avviaTentativo("20000000-0000-4000-8000-000000000001", ADA, ED1, db));

  // Chi raggiunge la soglia entra; un tentativo già aperto si riprende anche se la soglia cambia.
  await db.query("UPDATE corsi SET soglia_frequenza = 16 WHERE id = 'CRS-DEMO-001'");
  const tentativo = await avviaTentativo(VERIFICA, ADA, ED1, db);
  await db.query("UPDATE corsi SET soglia_frequenza = 90 WHERE id = 'CRS-DEMO-001'");
  assert.equal(await avviaTentativo(VERIFICA, ADA, ED1, db), tentativo);
});

test("verbale: tutti gli iscritti, con il tentativo che vale", async () => {
  assert.equal(await verbaleVerifica(ED2, db), null); // nessuna verifica finale online
  assert.equal(await verbaleVerifica("EDZ-NON-ESISTE", db), null);

  // Il tentativo aperto non è ancora una prova svolta.
  const riga = async () => (await verbaleVerifica(ED1, db))!.prove[0]!.righe.find((r) => r.allievo.id === ADA)!;
  assert.deepEqual([(await riga()).esito, (await riga()).tentativi], ["non_svolta", 0]);

  const aperto = await avviaTentativo(VERIFICA, ADA, ED1, db);
  await inviaTentativo(aperto, ADA, {}, db);
  const dopo = await riga();
  assert.equal(dopo.esito, (await leggiTentativo(aperto, db))!.stato);
  assert.equal(dopo.tentativi, 1);
  assert.ok(dopo.consegnataIl);
  assert.equal(dopo.frequenza, 16);
  assert.equal(dopo.frequenzaRaggiunta, false);

  // Un tentativo superato vale più di quelli successivi.
  await db.query(
    `INSERT INTO tentativi_quiz (quiz_id, allievo_id, edizione_id, numero, stato, domande, soglia, punteggio, inviato_il) VALUES
       ($1, $2, $3, 2, 'superato', '[]', 70, 85, '2026-12-10 10:00+01'), ($1, $2, $3, 3, 'non_superato', '[]', 70, 40, '2026-12-11 10:00+01')`,
    [VERIFICA, ADA, ED1],
  );
  const finale = await riga();
  assert.deepEqual([finale.esito, finale.punteggio, finale.tentativi], ["superato", 85, 3]);

  const verbale = (await verbaleVerifica(ED1, db))!;
  assert.equal(verbale.prove.length, 1);
  assert.equal(verbale.prove[0]!.online!.domande, 5);
  assert.equal(verbale.prove[0]!.righe.length, (await db.query("SELECT 1 FROM iscrizioni WHERE edizione_id = $1", [ED1])).length);
});

test("presa visione: solo se il corso la chiede, una volta, con la copia della scheda letta", async () => {
  const nomi = async (edizione: string) => (await requisitiAttestato(edizione, ADA, db)).map((r) => r.nome);
  assert.ok(!(await nomi(ED1)).includes("Scheda del corso"));
  assert.ok((await nomi(ED3)).includes("Scheda del corso"));

  assert.equal(await presaVisione(ED3, ADA, db), null);
  await confermaPresaVisione(ED3, ADA, db);
  const quando = await presaVisione(ED3, ADA, db);
  assert.ok(quando);
  const requisito = (await requisitiAttestato(ED3, ADA, db)).find((r) => r.nome === "Scheda del corso")!;
  assert.deepEqual([requisito.soddisfatto, requisito.bloccante], [true, false]);

  // Cambiare il corso o confermare di nuovo non tocca ciò che è stato letto.
  const letta = (await schedaCorso(ED3, db))!;
  await db.query("UPDATE corsi SET titolo = 'Titolo nuovo' WHERE id = 'CRS-DEMO-003'");
  await confermaPresaVisione(ED3, ADA, db);
  const righe = await db.query<{ scheda: { titolo: string }; confermata_il: Date }>("SELECT scheda, confermata_il FROM prese_visione WHERE edizione_id = $1", [ED3]);
  assert.equal(righe.length, 1);
  assert.equal(righe[0]!.scheda.titolo, letta.titolo);
  assert.equal(righe[0]!.confermata_il.getTime(), quando.getTime());
  assert.equal((await db.query("SELECT 1 FROM audit_log WHERE azione = 'presa_visione_scheda'")).length, 1);

  await assert.rejects(db.query("DELETE FROM prese_visione"), /sola aggiunta/);
  await assert.rejects(confermaPresaVisione(ED2, ADA, db), /Non risulti iscritto/);
});

test("duplicazione del corso: conserva le regole attivate", async () => {
  const copia = (await leggiCorso(await duplicaCorso("CRS-DEMO-003", "AMM-DEMO", db), db))!;
  assert.deepEqual([copia.presa_visione, copia.verifica_con_frequenza], [true, false]);
});

test("date delle attività online: si salvano, si cambiano, si tolgono, solo per lezioni del corso", async () => {
  const lezione = "30000000-0000-4000-8000-000000000006";
  const date = async () => (await calendarioAsincrono(ED2, db)).filter((v) => v.lezioneId === lezione).map((v) => v.calendarizzatoIl);
  assert.deepEqual(await date(), ["2026-11-23"]);
  await salvaCalendarioAsincrono(ED2, [{ lezioneId: lezione, giorno: "2026-12-14" }], "DOC-0002", db);
  assert.deepEqual(await date(), ["2026-12-14"]);
  await salvaCalendarioAsincrono(ED2, [{ lezioneId: lezione, giorno: null }], "DOC-0002", db);
  assert.deepEqual(await date(), []);
  assert.ok((await db.query("SELECT 1 FROM audit_log WHERE azione = 'calendario_attivita_online'")).length >= 1);
  // La lezione di un altro corso non entra nel calendario di questa edizione.
  await salvaCalendarioAsincrono(ED2, [{ lezioneId: "30000000-0000-4000-8000-000000000001", giorno: "2026-12-14" }], "DOC-0002", db).catch(() => undefined);
  assert.deepEqual((await calendarioAsincrono(ED2, db)).map((v) => v.lezioneId), []);
});

test("quote FAD: percentuali sulla base giusta per regione e tipo di corso", () => {
  const ore = (sincrona: number, asincrona: number) => ({ sincrona: sincrona * 60, asincrona: asincrona * 60, presenza: 0 });
  const corso = (dati: Partial<CorsoPerQuota>): CorsoPerQuota => ({ tipo: "autofinanziato", regolamentato: false, ore_totali: 100, ore_teoria: 60, ...dati });
  const requisiti = (...a: Parameters<typeof avvisiQuotaFad>) => avvisiQuotaFad(...a).map((v) => v.requisito);
  const [calabria, campania, piemonte] = [regoleRegione("Calabria"), regoleRegione("Campania"), regoleRegione("Piemonte")];

  // Regolamentati: 50% della teoria, di cui 40% sincrona e 10% asincrona.
  assert.deepEqual(avvisiQuotaFad(ore(24, 6), corso({ regolamentato: true }), calabria), []);
  const oltre = avvisiQuotaFad(ore(24, 12), corso({ regolamentato: true }), piemonte);
  assert.deepEqual(oltre.map((v) => v.requisito), ["PIE-04", "PIE-04"]);
  assert.match(oltre[0]!.messaggio, /formazione a distanza: 36 ore, il 60% delle 60 ore di teoria; massimo 50%/);
  assert.match(oltre[1]!.messaggio, /parte asincrona: 12 ore, il 20%/);

  // Piemonte, non regolamentati: solo sincrona.
  assert.deepEqual(avvisiQuotaFad(ore(30, 0), corso({}), piemonte), []);
  assert.match(avvisiQuotaFad(ore(10, 1), corso({}), piemonte)[0]!.messaggio, /solo la modalità sincrona/);

  // Senza ore di teoria si segnala, non si indovina.
  assert.match(avvisiQuotaFad(ore(10, 0), corso({ ore_teoria: null }), piemonte)[0]!.messaggio, /mancano le ore di teoria/);
  // Campania: 40% delle ore totali, solo per i corsi finanziati (FSE+).
  assert.deepEqual(requisiti(ore(41, 0), corso({ tipo: "finanziato", ore_teoria: null }), campania), ["CAM-07"]);
  assert.deepEqual(requisiti(ore(40, 0), corso({ tipo: "finanziato", ore_teoria: null }), campania), []);
  assert.deepEqual(requisiti(ore(90, 0), corso({}), campania), []);
  // Nessuna ora a distanza, nessun avviso.
  assert.deepEqual(requisiti(ore(0, 0), corso({ ore_teoria: null }), piemonte), []);
});

test("ore previste di un'edizione: calendario e attività online pubblicate", async () => {
  const fad = (await quotaFadEdizione(ED1, db))!;
  assert.equal(fad.previste.sincrona, 240);
  assert.equal(fad.previste.presenza, 0);
  assert.ok(fad.previste.asincrona > 0);
  assert.ok(fad.avvisi.every((v) => v.requisito === "PIE-03"));
  assert.equal(await quotaFadEdizione("EDZ-NON-ESISTE", db), null);
});

test("conservazione dei report: mesi dalla fine del corso, e nessuna cancellazione", async () => {
  assert.equal(conservazioneMinima("2027-01-29", regoleRegione("Campania")), "2027-04-29");
  assert.equal(conservazioneMinima("2026-11-30", regoleRegione("Campania")), "2027-02-28");
  assert.equal(conservazioneMinima("2027-01-29", regoleRegione("Piemonte")), null);
  await db.query("INSERT INTO report_frequenza (edizione_id, allievo_id, minuti_totali, righe) VALUES ($1, $2, 0, '[]')", [ED1, ADA]);
  await assert.rejects(db.query("DELETE FROM report_frequenza"), /sola aggiunta/);
  await assert.rejects(db.query("UPDATE report_frequenza SET minuti_totali = 999"), /sola aggiunta/);
});

// --- Corsi sulla sicurezza sul lavoro (Accordo 59/CSR) ---

const sicurezza = async (dati: Record<string, unknown> = {}) => {
  const { id: _id, copertina_id: _copertina, ...corso } = (await leggiCorso("CRS-DEMO-001", db))!;
  return { ...corso, soglia_frequenza: 90, verifica_con_frequenza: false, presa_visione: false, sicurezza_lavoro: true, ...dati };
};

test("corso sulla sicurezza: le regole dell'Accordo si accendono da sole e non si spengono", async () => {
  const regole = async (id: string) => {
    const c = (await leggiCorso(id, db))!;
    return [c.soglia_frequenza, c.verifica_con_frequenza, c.presa_visione];
  };
  const id = await creaCorso(await sicurezza({ modalita: "mista" }), "AMM-DEMO", db);
  assert.deepEqual(await regole(id), [90, true, true]);
  await aggiornaCorso(id, await sicurezza({ modalita: "e-learning", soglia_frequenza: 95 }), "AMM-DEMO", db, { amministratore: true });
  assert.deepEqual(await regole(id), [95, true, true]);
  // La scheda progettuale con presa visione riguarda l'e-learning.
  assert.deepEqual(await regole(await creaCorso(await sicurezza({ modalita: "presenza" }), "AMM-DEMO", db)), [90, true, false]);

  await assert.rejects(creaCorso(await sicurezza({ soglia_frequenza: 89 }), "AMM-DEMO", db), /almeno il 90%/);
  for (const cambio of ["soglia_frequenza = 80", "verifica_con_frequenza = false", "presa_visione = false"]) {
    await assert.rejects(db.query(`UPDATE corsi SET ${cambio} WHERE id = $1`, [id]), /corsi_regole_sicurezza/);
  }
  // A edizioni avviate non decide il docente di una classe.
  await assert.rejects(aggiornaCorso("CRS-DEMO-001", await sicurezza(), "DOC-0001", db, { amministratore: false }), /solo un amministratore .*corso sulla sicurezza sul lavoro/);
  assert.equal((await leggiCorso(await duplicaCorso(id, "AMM-DEMO", db), db))!.sicurezza_lavoro, true);
});

test("corso sulla sicurezza: le lezioni si aprono dopo la presa visione, con la scheda progettuale completa", async () => {
  const [allievo] = await db.query<{ allievo_id: string }>("SELECT allievo_id FROM iscrizioni WHERE edizione_id = $1 ORDER BY allievo_id LIMIT 1", [ED1]);
  const chi = allievo!.allievo_id;
  const percorso = () => percorsoAllievo("CRS-DEMO-001", ED1, chi, db);
  const daFare = async () => (await percorso()).moduli.flatMap((m) => m.lezioni).filter((l) => l.stato !== "completata");
  assert.equal((await percorso()).schedaDaConfermare, false);
  assert.deepEqual((await schedaCorso(ED1, db))!.progettuale, []);

  const progetto = { ...PROGETTO_VUOTO, responsabile: "Rita Inventata", tutorContenuto: "Tullio Finto", autori: "Elena Modello: moduli 1 e 2" };
  await aggiornaCorso("CRS-DEMO-001", await sicurezza({ modalita: "mista", progetto }), "AMM-DEMO", db, { amministratore: true });
  assert.deepEqual(mancanzeProgetto((await leggiCorso("CRS-DEMO-001", db))!), ["tutor di processo", "sviluppatore della piattaforma"]);

  assert.equal((await percorso()).schedaDaConfermare, true);
  assert.equal((await percorso()).prossima, null);
  assert.ok((await daFare()).length > 0 && (await daFare()).every((l) => l.stato === "bloccata"));
  // Ciò che era già completato resta completato.
  assert.equal((await percorso()).completate, (await percorsoAllievo("CRS-DEMO-001", ED1, chi, db)).completate);

  await confermaPresaVisione(ED1, chi, db);
  assert.equal((await percorso()).schedaDaConfermare, false);
  assert.ok((await daFare()).every((l) => l.stato !== "bloccata"));

  const [letta] = await db.query<{ scheda: { progettuale: Array<{ voce: string; testo: string }> } }>("SELECT scheda FROM prese_visione WHERE edizione_id = $1 AND allievo_id = $2", [ED1, chi]);
  const testo = letta!.scheda.progettuale.map((v) => `${v.voce}: ${v.testo}`).join("\n");
  for (const atteso of ["e-learning asincrono", "Rita Inventata", "Tutor di processo: da indicare", "Elena Modello", "browser aggiornato", "password personali", "Requisiti di ingresso: Nessuno", "tempo di studio", "dal 16/11/2026 al 18/12/2026", "Verifica finale online: 5 domande, si supera con 70 su 100", "almeno il 90% di frequenza"]) {
    assert.ok(testo.includes(atteso), `nella scheda manca "${atteso}"\n${testo}`);
  }
});

test("verbale di un corso sulla sicurezza: ammessi, risposte esatte, responsabile, prova fuori da Aula", async () => {
  // Continua dal test precedente: CRS-DEMO-001 è un corso sulla sicurezza.
  const verbale = (await verbaleVerifica(ED1, db))!;
  assert.deepEqual([verbale.edizione.sicurezzaLavoro, verbale.edizione.responsabile, verbale.edizione.modalita], [true, "Rita Inventata", "mista"]);
  assert.deepEqual(verbale.moduli.map((m) => [m.titolo, m.minuti]), [["Riconoscere le minacce", 25], ["Proteggere gli account", 70]]);
  const righe = verbale.prove[0]!.righe;
  // Ada ha svolto la prova, quindi era stata ammessa; gli altri sono sotto il 90%.
  assert.deepEqual(righe.filter((r) => r.ammesso).map((r) => r.allievo.id), [ADA]);
  assert.ok(righe.length > 1);

  await db.query(
    `INSERT INTO tentativi_quiz (quiz_id, allievo_id, edizione_id, numero, stato, domande, correzioni, soglia, punteggio, inviato_il)
     VALUES ($1, 'ALL-0002', $2, 1, 'superato', '[{}, {}, {}]', '{"a": {"quota": 1}, "b": {"quota": 0.5}, "c": {"quota": 1}}', 70, 80, '2026-12-10 10:00+01')`,
    [VERIFICA, ED1],
  );
  assert.deepEqual((await verbaleVerifica(ED1, db))!.prove[0]!.righe.find((r) => r.allievo.id === "ALL-0002")!.esatte, { numero: 2, domande: 3 });

  // Senza verifica online il verbale c'è lo stesso: gli esiti si scrivono a mano.
  assert.equal(await verbaleVerifica(ED2, db), null);
  await db.query("UPDATE corsi SET sicurezza_lavoro = true, verifica_con_frequenza = true, presa_visione = true WHERE id = 'CRS-DEMO-002'");
  const aMano = (await verbaleVerifica(ED2, db))!;
  assert.equal(aMano.prove.length, 1);
  assert.equal(aMano.prove[0]!.online, null);
  assert.ok(aMano.prove[0]!.righe.every((r) => r.ammesso === r.frequenzaRaggiunta && r.esito === "non_svolta"));
});
