import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { strToU8, zipSync } from "fflate";
import { generaReportFrequenza } from "../../../packages/core/src/frequenza/report.ts";
import { creaDbDemo, type Db } from "../../../packages/db/src/client.ts";
import { radiceProgetto } from "../../../packages/db/src/percorsi.ts";
import { chiudiSessioneLive } from "../src/jobs/chiudi-sessione-live.ts";
import { generaReportFrequenzaJob } from "../src/jobs/genera-report-frequenza.ts";
import { importaPacchettoScorm } from "../src/jobs/importa-pacchetto-scorm.ts";
import { pulizia } from "../src/jobs/pulizia.ts";
import { sollecitaInattivi } from "../src/jobs/sollecita-inattivi.ts";

let db: Db;
let cartella: string;
before(async () => {
  db = await creaDbDemo();
  cartella = await mkdtemp(path.join(tmpdir(), "aula-worker-"));
});
after(async () => {
  await db.chiudi();
  await rm(cartella, { recursive: true, force: true });
});

test("chiudi-sessione-live: uscita registrata per chi è rimasto collegato", async () => {
  await db.query(
    `INSERT INTO presenze_live (sessione_live_id, utente_esterno_id, tipo, avvenuto_il)
     VALUES ('SES-DEMO-003-02', 'ALL-0004', 'ingresso', '2026-12-15 09:10+01'),
            ('SES-DEMO-003-02', 'ALL-0001', 'ingresso', '2026-12-15 09:00+01'),
            ('SES-DEMO-003-02', 'ALL-0001', 'uscita',   '2026-12-15 11:30+01')`,
  );
  const adesso = new Date("2026-12-15T13:00:00+01:00");
  assert.deepEqual(await chiudiSessioneLive({}, db, adesso), { sessioni: 1, usciteRegistrate: 1 });
  // Una seconda esecuzione non aggiunge nulla.
  assert.deepEqual(await chiudiSessioneLive({}, db, adesso), { sessioni: 1, usciteRegistrate: 0 });

  const righe = await generaReportFrequenza("EDZ-DEMO-003-A", "ALL-0004", db);
  assert.deepEqual(righe.map((r) => `${r.giorno} ${r.fasciaOraria} ${r.durataMinuti}`), ["2026-12-15 09:10-12:00 170"]);
});

test("genera-report-frequenza: un report per iscritto, archiviato", async () => {
  assert.deepEqual(await generaReportFrequenzaJob({ edizioneId: "EDZ-DEMO-001-A" }, db), { report: 2 });
  const [ada] = await db.query<{ minuti_totali: number }>(
    "SELECT minuti_totali FROM report_frequenza WHERE edizione_id = 'EDZ-DEMO-001-A' AND allievo_id = 'ALL-0001'",
  );
  assert.equal(ada!.minuti_totali, 244);
});

test("sollecita-inattivi: registra i solleciti una volta al giorno, senza inviare nulla", async () => {
  const primo = await sollecitaInattivi({ giorni: 7 }, db);
  assert.ok(primo.solleciti > 0);
  assert.equal(primo.solleciti, primo.inattivi);
  assert.equal((await sollecitaInattivi({ giorni: 7 }, db)).solleciti, 0);
});

test("importa-pacchetto-scorm: estrae, registra il pacchetto e l'audit", async () => {
  const sorgente = path.join(radiceProgetto(), "fixtures", "scorm", "demo-sicurezza");
  const zip = path.join(cartella, "pacchetto.zip");
  await writeFile(
    zip,
    zipSync({
      "imsmanifest.xml": strToU8(await readFile(path.join(sorgente, "imsmanifest.xml"), "utf8")),
      "index.html": strToU8(await readFile(path.join(sorgente, "index.html"), "utf8")),
    }),
  );
  const destinazione = path.join(cartella, "pacchetti");
  const esito = await importaPacchettoScorm(
    { pacchettoId: "PKG-TEST-001", corsoId: "CRS-DEMO-001", percorsoZip: zip, cartellaDestinazione: destinazione },
    db,
  );
  assert.deepEqual(esito, { pacchettoId: "PKG-TEST-001", versione: "1.2", sco: 1, file: 2 });
  assert.ok(existsSync(path.join(destinazione, "PKG-TEST-001", "index.html")));
  // Importarlo due volte con lo stesso codice si rifiuta, e i file del primo restano.
  await assert.rejects(importaPacchettoScorm({ pacchettoId: "PKG-TEST-001", corsoId: "CRS-DEMO-001", percorsoZip: zip, cartellaDestinazione: destinazione }, db), /esiste già/);
  assert.ok(existsSync(path.join(destinazione, "PKG-TEST-001", "index.html")));
  const [riga] = await db.query<{ titolo: string; cartella: string }>("SELECT titolo, cartella FROM pacchetti_scorm WHERE id = 'PKG-TEST-001'");
  assert.equal(riga!.titolo, "Password e autenticazione");
  assert.equal(riga!.cartella, path.join(destinazione, "PKG-TEST-001"));

  await assert.rejects(
    importaPacchettoScorm({ pacchettoId: "../../etc", corsoId: "CRS-DEMO-001", percorsoZip: zip, cartellaDestinazione: destinazione }, db),
    /non valido/,
  );
});

test("importa-pacchetto-scorm: pacchetto con zip slip rifiutato e ripulito", async () => {
  const zip = path.join(cartella, "cattivo.zip");
  const manifest = await readFile(path.join(radiceProgetto(), "fixtures", "scorm", "demo-sicurezza", "imsmanifest.xml"), "utf8");
  await writeFile(zip, zipSync({ "imsmanifest.xml": strToU8(manifest), "../../fuori.txt": strToU8("x") }));
  const destinazione = path.join(cartella, "pacchetti");
  await assert.rejects(
    importaPacchettoScorm({ pacchettoId: "PKG-TEST-002", corsoId: "CRS-DEMO-001", percorsoZip: zip, cartellaDestinazione: destinazione }, db),
  );
  assert.equal(existsSync(path.join(destinazione, "PKG-TEST-002")), false);
  assert.equal((await db.query("SELECT 1 FROM pacchetti_scorm WHERE id = 'PKG-TEST-002'")).length, 0);
});

test("genera-report-frequenza: se si interrompe non lascia report a metà", async () => {
  const conta = async () => (await db.query("SELECT 1 FROM report_frequenza")).length;
  const prima = await conta();
  // Il terzo inserimento fallisce.
  await db.esegui(`CREATE FUNCTION guasto_di_prova() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN IF (SELECT count(*) FROM report_frequenza) >= ${prima + 2} THEN RAISE EXCEPTION 'guasto di prova'; END IF; RETURN NEW; END $$;
    CREATE TRIGGER guasto_di_prova BEFORE INSERT ON report_frequenza FOR EACH ROW EXECUTE FUNCTION guasto_di_prova();`);
  await assert.rejects(generaReportFrequenzaJob({}, db), /guasto di prova/);
  assert.equal(await conta(), prima);
  await db.esegui("DROP TRIGGER guasto_di_prova ON report_frequenza; DROP FUNCTION guasto_di_prova();");
  const { report } = await generaReportFrequenzaJob({}, db);
  assert.equal(await conta(), prima + report);
});

test("pulizia: via i file mai consegnati e i conteggi vecchi, il resto resta", async () => {
  const file = path.join(cartella, "file");
  await mkdir(path.join(file, "in-arrivo"), { recursive: true });
  process.env.CARTELLA_FILE = file;
  try {
    const [compito] = await db.query<{ id: string }>("SELECT l.id FROM lezioni l JOIN moduli m ON m.id = l.modulo_id WHERE l.tipo = 'compito' AND m.corso_id = 'CRS-DEMO-001' LIMIT 1");
    const carica = async (nome: string, uso: string, ore: number) => {
      await writeFile(path.join(file, nome), "x");
      const [riga] = await db.query<{ id: string }>(
        `INSERT INTO file_caricati (nome, tipo, dimensione, percorso, corso_id, caricato_da, uso, creato_il)
         VALUES ($1, 'application/pdf', 1, $1, NULL, 'ALL-0002', $2, now() - make_interval(hours => $3)) RETURNING id`,
        [nome, uso, ore],
      );
      return riga!.id;
    };
    await carica("dimenticato", "consegna", 30);
    await carica("recente", "consegna", 2);
    await carica("materiale", "materiale", 30);
    const consegnato = await carica("consegnato", "consegna", 30);
    await db.query("INSERT INTO consegne (lezione_id, allievo_id, edizione_id, testo, file_id) VALUES ($1, 'ALL-0002', 'EDZ-DEMO-001-A', '', $2)", [compito!.id, consegnato]);
    await writeFile(path.join(file, "in-arrivo", "interrotto"), "x");
    await db.query("DELETE FROM tentativi_accesso");
    await db.query("INSERT INTO tentativi_accesso (email, indirizzo, riuscito, avvenuto_il) SELECT e, 'x', false, now() - interval '30 hours' FROM unnest(ARRAY['(tutor in 60 minuti)', 'vera@example.test']) e");

    assert.deepEqual(await pulizia({}, db), { fileMaiConsegnati: 1, caricamentiInterrotti: 0, conteggi: 1 });
    assert.deepEqual((await readdir(file)).sort(), ["consegnato", "in-arrivo", "materiale", "recente"]);
    assert.deepEqual(await db.query("SELECT email FROM tentativi_accesso"), [{ email: "vera@example.test" }]);
    // Due giorni dopo anche il caricamento interrotto e il file recente sono da togliere.
    assert.deepEqual(await pulizia({}, db, new Date(Date.now() + 48 * 3_600_000)), { fileMaiConsegnati: 1, caricamentiInterrotti: 1, conteggi: 0 });
  } finally {
    delete process.env.CARTELLA_FILE;
  }
});
