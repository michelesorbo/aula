import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { creaDbDemo, type Db } from "../../db/src/client.ts";
import type { PresenzaLive } from "../src/bbb/eventi.ts";
import { calcolaMinutiPresenza, intervalliPresenza } from "../src/frequenza/calcolo.ts";
import { AllievoNonIscrittoError, generaReportFrequenza, totaliReport } from "../src/frequenza/report.ts";
import { avvisiFrequenza, regoleRegione } from "../src/regioni/index.ts";

const p = (tipo: "ingresso" | "uscita", ora: string, sessione = "S1", utente = "ALL-0001"): PresenzaLive => ({
  sessioneLiveId: sessione,
  utenteEsternoId: utente,
  tipo,
  avvenutoIl: new Date(`2026-12-01T${ora}:00+01:00`),
});

test("collegamenti sovrapposti (due dispositivi) contati una volta", () => {
  const presenze = [p("ingresso", "09:00"), p("ingresso", "09:30"), p("uscita", "10:00"), p("uscita", "11:00")];
  assert.equal(calcolaMinutiPresenza(presenze), 120);
  assert.equal(intervalliPresenza(presenze).length, 1);
});

test("ingresso senza uscita: contato solo fino alla chiusura della sessione", () => {
  const presenze = [p("ingresso", "09:00")];
  assert.equal(calcolaMinutiPresenza(presenze), 0);
  assert.equal(calcolaMinutiPresenza(presenze, { chiusure: { S1: new Date("2026-12-01T10:30:00+01:00") } }), 90);
});

test("uscita senza ingresso ignorata; cambio dispositivo nello stesso istante senza buchi", () => {
  assert.equal(calcolaMinutiPresenza([p("uscita", "09:00"), p("ingresso", "09:10"), p("uscita", "09:40")]), 30);
  const cambio = [p("ingresso", "09:00"), p("uscita", "10:00"), p("ingresso", "10:00"), p("uscita", "11:00")];
  assert.equal(intervalliPresenza(cambio).length, 1);
  assert.equal(calcolaMinutiPresenza(cambio), 120);
});

test("sessioni e utenti diversi non si mescolano; ordine di arrivo irrilevante", () => {
  const presenze = [
    p("uscita", "10:00", "S1", "ALL-0002"),
    p("ingresso", "09:00", "S1", "ALL-0001"),
    p("ingresso", "09:30", "S1", "ALL-0002"),
    p("uscita", "09:45", "S1", "ALL-0001"),
    p("ingresso", "09:00", "S2", "ALL-0001"),
    p("uscita", "09:10", "S2", "ALL-0001"),
  ];
  assert.equal(calcolaMinutiPresenza(presenze), 45 + 30 + 10);
});

let db: Db;
before(async () => {
  db = await creaDbDemo();
});
after(() => db.chiudi());

test("report di Ada Finta (EDZ-DEMO-001-A): giorno, fascia, durata, attività", async () => {
  const righe = await generaReportFrequenza("EDZ-DEMO-001-A", "ALL-0001", db);
  assert.deepEqual(righe, [
    { giorno: "2026-12-01", fasciaOraria: "08:58-11:00", durataMinuti: 122, modalita: "sincrona", attivita: "Minacce e phishing" },
    { giorno: "2026-12-03", fasciaOraria: "09:01-09:50", durataMinuti: 49, modalita: "sincrona", attivita: "Password e autenticazione a più fattori" },
    { giorno: "2026-12-03", fasciaOraria: "10:05-11:00", durataMinuti: 55, modalita: "sincrona", attivita: "Password e autenticazione a più fattori" },
    { giorno: "2026-12-05", fasciaOraria: "18:02-18:20", durataMinuti: 18, modalita: "asincrona", attivita: "Password e autenticazione" },
  ]);
  assert.deepEqual(totaliReport(righe), { sincrona: 226, asincrona: 18, totale: 244 });
});

test("report di Bruno Prova: uscita registrata dalla chiusura della sessione", async () => {
  const righe = await generaReportFrequenza("EDZ-DEMO-001-A", "ALL-0002", db);
  assert.deepEqual(
    righe.map((r) => `${r.giorno} ${r.fasciaOraria} ${r.durataMinuti}`),
    ["2026-11-20 21:00-21:06 6", "2026-12-01 09:20-10:30 70", "2026-12-03 09:05-11:02 117"],
  );
});

test("Calabria (CAL-03): il tempo asincrono è fermo dalla comparsa del pop-up al clic di conferma", async () => {
  const [{ id }] = await db.query<{ id: string }>(
    "INSERT INTO tentativi_scorm (pacchetto_id, allievo_id, edizione_id) VALUES ('PKG-DEMO-003', 'ALL-0001', 'EDZ-DEMO-003-A') RETURNING id",
  );
  const eventi: Array<[string, string]> = [
    ["10:00:00", "avvio_sco"],
    ["10:10:00", "commit_scorm"],
    ["10:15:00", "verifica_presenza_mostrata"],
    ["10:17:00", "verifica_presenza_mancata"],
    ["10:25:00", "commit_scorm"], // tempo fermo: non conta
    ["10:30:00", "avvio_sco"], // pagina ricaricata: il pop-up ricompare, il tempo resta fermo
    ["10:40:00", "verifica_presenza_confermata"],
    ["10:55:00", "commit_scorm"],
    ["10:55:10", "verifica_presenza_mostrata"],
    ["10:55:30", "verifica_presenza_confermata"],
    ["11:05:00", "commit_scorm"],
  ];
  for (const [ora, tipo] of eventi) {
    await db.query(
      `INSERT INTO eventi_fruizione (allievo_id, edizione_id, tentativo_id, tipo, avvenuto_il)
       VALUES ('ALL-0001', 'EDZ-DEMO-003-A', $1, $2, $3)`,
      [id, tipo, `2026-12-10T${ora}+01:00`],
    );
  }
  const righe = await generaReportFrequenza("EDZ-DEMO-003-A", "ALL-0001", db);
  assert.deepEqual(
    righe.map((r) => `${r.giorno} ${r.fasciaOraria} ${r.durataMinuti} ${r.modalita} ${r.attivita}`),
    [
      "2026-12-04 09:00-12:00 180 sincrona Partita doppia: le basi",
      "2026-12-10 10:00-10:15 15 asincrona Il bilancio in breve",
      "2026-12-10 10:40-10:55 15 asincrona Il bilancio in breve",
      "2026-12-10 10:55-11:05 9 asincrona Il bilancio in breve",
    ],
  );
  // Senza pop-up sarebbe stato un unico collegamento di 65 minuti.
  assert.equal(totaliReport(righe).asincrona, 39);
});

test("Calabria (CAL-03): se la richiesta di conferma non arriva mai il tempo si ferma da solo", async () => {
  const [{ id }] = (await db.query<{ id: string }>("SELECT id FROM tentativi_scorm WHERE pacchetto_id = 'PKG-DEMO-003' AND allievo_id = 'ALL-0001'")) as [{ id: string }];
  const inserisci = (colonna: "tentativo_id" | "lezione_id", valore: string, tipo: string, quando: string) =>
    db.query(`INSERT INTO eventi_fruizione (allievo_id, edizione_id, ${colonna}, tipo, avvenuto_il) VALUES ('ALL-0001', 'EDZ-DEMO-003-A', $1, $2, $3)`, [valore, tipo, quando]);
  const delGiorno = async (giorno: string) =>
    (await generaReportFrequenza("EDZ-DEMO-003-A", "ALL-0001", db)).filter((r) => r.giorno === giorno).map((r) => `${r.fasciaOraria} ${r.durataMinuti}`);

  // Tre ore di commit senza mai una richiesta: conta solo 15 minuti più 2 per rispondere. Riavviare non aiuta.
  await inserisci("tentativo_id", id, "verifica_presenza_confermata", "2026-12-11T09:00:00+01:00");
  for (let m = 1; m <= 180; m++) await inserisci("tentativo_id", id, m % 10 === 0 ? "avvio_sco" : "commit_scorm", new Date(Date.parse("2026-12-11T09:00:00+01:00") + m * 60_000).toISOString());
  assert.deepEqual(await delGiorno("2026-12-11"), ["09:00-09:17 17"]);
  // Una conferma lo fa ripartire.
  await inserisci("tentativo_id", id, "verifica_presenza_confermata", "2026-12-11T12:01:00+01:00");
  await inserisci("tentativo_id", id, "commit_scorm", "2026-12-11T12:06:00+01:00");
  assert.deepEqual(await delGiorno("2026-12-11"), ["09:00-09:17 17", "12:01-12:06 5"]);

  // Lo stesso per le lezioni di Aula.
  const [lezione] = await db.query<{ id: string }>("SELECT l.id FROM lezioni l JOIN moduli m ON m.id = l.modulo_id WHERE m.corso_id = 'CRS-DEMO-003' AND l.tipo = 'contenuto'");
  for (let m = 0; m <= 60; m++) await inserisci("lezione_id", lezione!.id, m === 0 ? "avvio_lezione" : "attivita_lezione", new Date(Date.parse("2026-12-12T09:00:00+01:00") + m * 60_000).toISOString());
  assert.deepEqual(await delGiorno("2026-12-12"), ["09:00-09:17 17"]);
});

test("diretta e lezione online aperte insieme contano una volta sola", async () => {
  // Il 1º dicembre Bruno era in diretta dalle 9:20 alle 10:30.
  const [lezione] = await db.query<{ id: string }>("SELECT l.id FROM lezioni l JOIN moduli m ON m.id = l.modulo_id WHERE m.corso_id = 'CRS-DEMO-001' AND l.tipo = 'contenuto'");
  const prima = totaliReport(await generaReportFrequenza("EDZ-DEMO-001-A", "ALL-0002", db));
  for (let m = 0; m <= 60; m++) {
    await db.query("INSERT INTO eventi_fruizione (allievo_id, edizione_id, lezione_id, tipo, avvenuto_il) VALUES ('ALL-0002', 'EDZ-DEMO-001-A', $1, 'attivita_lezione', $2)", [
      lezione!.id,
      new Date(Date.parse("2026-12-01T09:40:00+01:00") + m * 60_000).toISOString(),
    ]);
  }
  const righe = await generaReportFrequenza("EDZ-DEMO-001-A", "ALL-0002", db);
  const online = righe.find((r) => r.giorno === "2026-12-01" && r.modalita === "asincrona")!;
  assert.deepEqual([online.fasciaOraria, online.durataMinuti, online.minutiSovrapposti], ["09:40-10:40", 60, 50]);
  const dopo = totaliReport(righe);
  assert.deepEqual([dopo.sincrona - prima.sincrona, dopo.asincrona - prima.asincrona, dopo.totale - prima.totale], [0, 10, 10]);
});

test("report di un allievo non iscritto: errore", async () => {
  await assert.rejects(generaReportFrequenza("EDZ-DEMO-001-A", "ALL-0004", db), AllievoNonIscrittoError);
});

test("Campania (CAM-05): ritardo oltre 30 minuti e uscita anticipata oltre 15 segnalati", async () => {
  const sessioni = [
    {
      titolo: "Ascolto attivo e domande",
      inizioPrevisto: new Date("2026-12-02T14:00:00+01:00"),
      finePrevista: new Date("2026-12-02T17:00:00+01:00"),
    },
  ];
  const regole = regoleRegione("Campania");
  const carla = avvisiFrequenza(await generaReportFrequenza("EDZ-DEMO-002-A", "ALL-0003", db), regole, sessioni);
  assert.deepEqual(carla.map((a) => a.messaggio), ["Ascolto attivo e domande: ingresso con 35 minuti di ritardo"]);
  const bruno = avvisiFrequenza(await generaReportFrequenza("EDZ-DEMO-002-A", "ALL-0002", db), regole, sessioni);
  assert.deepEqual(bruno.map((a) => a.messaggio), ["Ascolto attivo e domande: uscita 20 minuti prima della fine"]);
});

test("Calabria (CAL-03): oltre 8 ore di FAD in un giorno segnalate", () => {
  // Blocchi da 120 minuti con pause di 20: solo il limite giornaliero (540 minuti) scatta.
  const riga = { giorno: "2026-12-10", fasciaOraria: "08:00-10:00", durataMinuti: 120, modalita: "sincrona" as const, attivita: "A" };
  const righe = [
    riga,
    { ...riga, fasciaOraria: "10:20-12:20" },
    { ...riga, fasciaOraria: "13:00-15:00" },
    { ...riga, fasciaOraria: "15:20-17:20" },
    { ...riga, fasciaOraria: "17:40-18:40", durataMinuti: 60 },
  ];
  const avvisi = avvisiFrequenza(righe, regoleRegione("Calabria"));
  assert.deepEqual(avvisi, [{ requisito: "CAL-03", messaggio: "2026-12-10: 540 minuti di FAD, oltre il limite di 8 ore" }]);
  assert.throws(() => regoleRegione("Lombardia"), /non gestita/);
});
