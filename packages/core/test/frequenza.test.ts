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
  const riga = { giorno: "2026-12-10", fasciaOraria: "08:00-13:00", durataMinuti: 300, modalita: "sincrona" as const, attivita: "A" };
  const avvisi = avvisiFrequenza([riga, { ...riga, fasciaOraria: "14:00-18:00", durataMinuti: 240 }], regoleRegione("Calabria"));
  assert.equal(avvisi.length, 1);
  assert.equal(avvisi[0]!.requisito, "CAL-03");
  assert.throws(() => regoleRegione("Lombardia"), /non gestita/);
});
