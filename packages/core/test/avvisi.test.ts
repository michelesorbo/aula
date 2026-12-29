// Avvisi del registro: pausa obbligatoria (CAL-03) e fruizione asincrona entro
// il settimo giorno dalla calendarizzazione (CAM-06).
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { creaDbDemo, type Db } from "../../db/src/client.ts";
import { calendarioAsincrono } from "../src/formazione/consultazioni.ts";
import { generaReportFrequenza, type RigaReportFrequenza } from "../src/frequenza/report.ts";
import { avvisiFrequenza, regoleRegione, type Avviso } from "../src/regioni/index.ts";

const calabria = regoleRegione("Calabria");
const campania = regoleRegione("Campania");

/** Riga di report; la durata si ricava dalla fascia oraria. */
function riga(giorno: string, fasciaOraria: string, modalita: RigaReportFrequenza["modalita"] = "sincrona", attivita = "A"): RigaReportFrequenza {
  const [inizio, fine] = fasciaOraria.split("-").map((ora) => {
    const [ore, minuti] = ora.split(":").map(Number);
    return ore! * 60 + minuti!;
  });
  return { giorno, fasciaOraria, durataMinuti: (fine! - inizio! + 1440) % 1440, modalita, attivita };
}
const messaggi = (avvisi: Avviso[]) => avvisi.map((a) => `${a.requisito} ${a.messaggio}`);

// --- CAL-03: 15 minuti di pausa ogni 120 di collegamento -----------------------

test("CAL-03 pausa: tre ore di fila senza pausa segnalate", () => {
  assert.deepEqual(messaggi(avvisiFrequenza([riga("2026-12-04", "09:00-12:00")], calabria)), [
    "CAL-03 2026-12-04: 180 minuti di collegamento tra le 09:00 e le 12:00 senza una pausa di almeno 15 minuti (richiesta ogni 120)",
  ]);
});

test("CAL-03 pausa: 120 minuti esatti, o pause di almeno 15 minuti, non vengono segnalati", () => {
  assert.deepEqual(avvisiFrequenza([riga("2026-12-04", "09:00-11:00")], calabria), []);
  const conPause = [
    riga("2026-12-04", "13:30-14:30", "asincrona", "B"),
    riga("2026-12-04", "09:00-11:00"),
    riga("2026-12-04", "11:15-13:15"),
  ];
  assert.deepEqual(avvisiFrequenza(conPause, calabria), []);
});

test("CAL-03 pausa: un'interruzione più breve di 15 minuti non vale come pausa", () => {
  // 90 + 40 = 130 minuti di collegamento; i 10 minuti di interruzione non si contano.
  const righe = [riga("2026-12-04", "09:00-10:30"), riga("2026-12-04", "10:40-11:20", "asincrona", "B")];
  assert.deepEqual(messaggi(avvisiFrequenza(righe, calabria)), [
    "CAL-03 2026-12-04: 130 minuti di collegamento tra le 09:00 e le 11:20 senza una pausa di almeno 15 minuti (richiesta ogni 120)",
  ]);
  // 90 + 30 = 120: nessun avviso, anche se dalle 09:00 alle 11:10 passano 130 minuti.
  assert.deepEqual(avvisiFrequenza([riga("2026-12-04", "09:00-10:30"), riga("2026-12-04", "10:40-11:10")], calabria), []);
});

test("CAL-03 pausa: collegamenti sovrapposti contati una volta; tratti a cavallo della mezzanotte", () => {
  // Sincrona e asincrona insieme: dalle 09:00 alle 11:00 sono 120 minuti, non 150.
  const sovrapposti = [riga("2026-12-04", "09:00-10:30"), riga("2026-12-04", "10:00-11:00", "asincrona", "B")];
  assert.deepEqual(avvisiFrequenza(sovrapposti, calabria), []);
  // 90 + 45 = 135 minuti, con una pausa di soli 5 minuti dopo la mezzanotte.
  const notte = [riga("2026-12-05", "00:35-01:20"), riga("2026-12-04", "23:00-00:30")];
  assert.deepEqual(messaggi(avvisiFrequenza(notte, calabria)), [
    "CAL-03 2026-12-04: 135 minuti di collegamento tra le 23:00 e le 01:20 senza una pausa di almeno 15 minuti (richiesta ogni 120)",
  ]);
});

test("CAL-03 pausa: nessun controllo per le regioni senza la regola", () => {
  assert.deepEqual(avvisiFrequenza([riga("2026-12-04", "09:00-12:00")], regoleRegione("Piemonte")), []);
  assert.deepEqual(avvisiFrequenza([riga("2026-12-04", "09:00-12:00")], campania), []);
});

// --- CAM-06: fruizione asincrona entro le 24:00 del settimo giorno ---------------

const calendario = { attivitaAsincrone: [{ titolo: "Obiezioni", calendarizzatoIl: "2026-11-23" }] };
const TERMINE = "le 24:00 del 2026-11-30 (7 giorni dalla calendarizzazione del 2026-11-23)";

test("CAM-06: fruizione entro il settimo giorno senza avvisi; dopo, segnalata", () => {
  const inTempo = [riga("2026-11-24", "10:00-10:30", "asincrona", "Obiezioni"), riga("2026-11-30", "22:30-23:59", "asincrona", "Obiezioni")];
  assert.deepEqual(avvisiFrequenza(inTempo, campania, [], calendario), []);

  const inRitardo = [
    riga("2026-11-30", "22:30-23:10", "asincrona", "Obiezioni"),
    riga("2026-12-01", "21:10-21:34", "asincrona", "Obiezioni"),
    riga("2026-12-03", "08:00-08:20", "asincrona", "Obiezioni"),
  ];
  assert.deepEqual(messaggi(avvisiFrequenza(inRitardo, campania, [], calendario)), [
    `CAM-06 Obiezioni: fruita dopo ${TERMINE}: 2026-12-01 21:10-21:34, 2026-12-03 08:00-08:20`,
  ]);
});

test("CAM-06: un collegamento che supera la mezzanotte della scadenza è fuori termine", () => {
  const oltre = [riga("2026-11-30", "23:30-00:15", "asincrona", "Obiezioni")];
  assert.deepEqual(messaggi(avvisiFrequenza(oltre, campania, [], calendario)), [
    `CAM-06 Obiezioni: fruita dopo ${TERMINE}: 2026-11-30 23:30-00:15`,
  ]);
  const finoAMezzanotte = [riga("2026-11-30", "23:30-00:00", "asincrona", "Obiezioni")];
  assert.deepEqual(avvisiFrequenza(finoAMezzanotte, campania, [], calendario), []);
});

test("CAM-06: contano solo le righe asincrone della stessa attività", () => {
  const altre = [riga("2026-12-02", "10:00-11:00", "asincrona", "Altro"), riga("2026-12-02", "14:00-15:00", "sincrona", "Obiezioni")];
  assert.deepEqual(avvisiFrequenza(altre, campania, [], calendario), []);
});

test("CAM-06: attività mai fruita segnalata solo con la scadenza passata", () => {
  const conOggi = (oggi?: string) => avvisiFrequenza([], campania, [], { ...calendario, oggi });
  assert.deepEqual(conOggi(undefined), []);
  assert.deepEqual(conOggi("2026-11-30"), []);
  assert.deepEqual(messaggi(conOggi("2026-12-01")), [`CAM-06 Obiezioni: non fruita entro ${TERMINE}`]);
});

test("CAM-06: nessun controllo per le regioni senza la regola", () => {
  const tardi = [riga("2026-12-05", "10:00-10:30", "asincrona", "Obiezioni")];
  assert.deepEqual(avvisiFrequenza(tardi, calabria, [], { ...calendario, oggi: "2026-12-09" }), []);
});

// --- Dati demo: gli avvisi che compaiono nel registro ---------------------------

let db: Db;
before(async () => {
  db = await creaDbDemo();
});
after(() => db.chiudi());

test("dati demo, Calabria (EDZ-DEMO-003-A): Ada collegata tre ore il 4/12 senza pausa", async () => {
  const righe = await generaReportFrequenza("EDZ-DEMO-003-A", "ALL-0001", db);
  assert.deepEqual(messaggi(avvisiFrequenza(righe, calabria)), [
    "CAL-03 2026-12-04: 180 minuti di collegamento tra le 09:00 e le 12:00 senza una pausa di almeno 15 minuti (richiesta ogni 120)",
  ]);
});

test("dati demo, Campania (EDZ-DEMO-002-A): calendario dal database, Carla fuori termine, Bruno mai", async () => {
  const attivitaAsincrone = await calendarioAsincrono("EDZ-DEMO-002-A", db);
  assert.deepEqual(attivitaAsincrone, [{ lezioneId: "30000000-0000-4000-8000-000000000006", titolo: "Gestire le obiezioni", calendarizzatoIl: "2026-11-23" }]);
  assert.deepEqual(await calendarioAsincrono("EDZ-DEMO-001-A", db), []);

  const opzioni = { attivitaAsincrone, oggi: "2026-12-09" };
  const carla = avvisiFrequenza(await generaReportFrequenza("EDZ-DEMO-002-A", "ALL-0003", db), campania, [], opzioni);
  assert.deepEqual(messaggi(carla), [
    "CAM-06 Gestire le obiezioni: fruita dopo le 24:00 del 2026-11-30 (7 giorni dalla calendarizzazione del 2026-11-23): 2026-12-01 21:10-21:34",
  ]);
  const bruno = avvisiFrequenza(await generaReportFrequenza("EDZ-DEMO-002-A", "ALL-0002", db), campania, [], opzioni);
  assert.deepEqual(messaggi(bruno), [
    "CAM-06 Gestire le obiezioni: non fruita entro le 24:00 del 2026-11-30 (7 giorni dalla calendarizzazione del 2026-11-23)",
  ]);
});
