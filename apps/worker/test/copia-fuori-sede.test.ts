// restic qui è finto: un programma con lo stesso nome che copia i file in una
// cartella. Quello vero si prova con scripts/prova-installazione.ts.
import { after, before, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { chmod, cp, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { statoBackup } from "../../../packages/core/src/registro.ts";
import { creaDbDemo, type Db } from "../../../packages/db/src/client.ts";
import { JOB } from "../src/code.ts";
import { backupNotturno } from "../src/jobs/backup-notturno.ts";
import { copiaFuoriSede, restic } from "../src/jobs/copia-fuori-sede.ts";
import { verificaRipristino } from "../src/verifica-ripristino.ts";

const FINTO = `#!${process.execPath}
const fs = require("node:fs"), path = require("node:path");
const [comando, ...resto] = process.argv.slice(2);
const archivio = process.env.RESTIC_REPOSITORY;
fs.appendFileSync(path.join(path.dirname(archivio), "chiamate.jsonl"), JSON.stringify({ comando, resto, variabili: Object.keys(process.env).sort() }) + "\\n");
if (!fs.existsSync(archivio)) { console.error("Fatal: repository does not exist"); process.exit(10); }
if (fs.existsSync(path.join(archivio, "guasto"))) { console.error("Fatal: unable to open https://utente:parola@copie.example/aula: timeout"); process.exit(1); }
if (comando === "backup") {
  const percorsi = resto.slice(resto.indexOf("host,tags") + 1);
  for (const p of percorsi) fs.cpSync(p, path.join(archivio, "ultima", p), { recursive: true });
  console.log(JSON.stringify({ message_type: "status", percent_done: 1 }));
  console.log(JSON.stringify({ message_type: "summary", snapshot_id: "abcdef0123456789", data_added_packed: 10, total_bytes_processed: 20 }));
}
`;

let db: Db;
let cartella: string;
let backup: string;
let archivio: string;
const PATH = process.env.PATH;
const chiamate = async () =>
  (await readFile(path.join(cartella, "chiamate.jsonl"), "utf8")).trim().split("\n").map((r) => JSON.parse(r) as { comando: string; resto: string[]; variabili: string[] });
const esiti = async () => (await db.query<{ dettagli: Record<string, unknown> }>("SELECT dettagli FROM audit_log WHERE azione = 'copia_fuori_sede' ORDER BY id")).map((r) => r.dettagli);

before(async () => {
  db = await creaDbDemo();
  cartella = await mkdtemp(path.join(tmpdir(), "aula-copia-"));
  backup = path.join(cartella, "backup");
  archivio = path.join(cartella, "archivio");
  await mkdir(path.join(cartella, "bin"));
  await writeFile(path.join(cartella, "bin", "restic"), FINTO);
  await chmod(path.join(cartella, "bin", "restic"), 0o755);
  process.env.CARTELLA_FILE = path.join(cartella, "caricati");
  await mkdir(process.env.CARTELLA_FILE);
  const id = "50000000-0000-4000-8000-000000000009";
  await writeFile(path.join(process.env.CARTELLA_FILE, id), "dispensa");
  await db.query("INSERT INTO file_caricati (id, nome, tipo, dimensione, percorso, caricato_da, uso) VALUES ($1::uuid, 'd.pdf', 'application/pdf', 8, $1::uuid::text, 'DOC-0001', 'materiale')", [id]);
  await backupNotturno({}, db, { cartella: backup, adesso: new Date("2026-12-09T02:30:00Z") });
  await backupNotturno({}, db, { cartella: backup, adesso: new Date("2026-12-10T02:30:00Z") });
});
beforeEach(() => {
  process.env.PATH = `${path.join(cartella, "bin")}${path.delimiter}${PATH}`;
  process.env.RESTIC_REPOSITORY = archivio;
});
after(async () => {
  process.env.PATH = PATH;
  delete process.env.RESTIC_REPOSITORY;
  delete process.env.CARTELLA_FILE;
  await db.chiudi();
  await rm(cartella, { recursive: true, force: true });
});

test("copia-fuori-sede: dopo il backup, e senza configurazione non fa nulla", async () => {
  assert.equal(JOB["copia-fuori-sede"].pianificazione, "30 4 * * *");
  delete process.env.RESTIC_REPOSITORY;
  assert.deepEqual(await copiaFuoriSede({}, db, { cartella: backup }), { esito: "non configurata" });
  assert.deepEqual(await esiti(), []);
  assert.equal((await statoBackup(db)).copia, null);
});

test("copia-fuori-sede: un archivio che non c'è dà errore e non viene creato", async () => {
  await assert.rejects(copiaFuoriSede({}, db, { cartella: backup }), /l'archivio non esiste.*restic init/);
  await assert.rejects(readdir(archivio), /ENOENT/);
  assert.equal((await esiti()).at(-1)?.esito, "fallita");
  assert.equal((await statoBackup(db)).copia?.inRitardo, true);
});

test("copia-fuori-sede: spedisce l'ultimo backup con i suoi file, senza le variabili di Aula", async () => {
  await mkdir(archivio);
  process.env.AULA_PROVA_RISERVATA = "non deve arrivare a restic";
  const esito = await copiaFuoriSede({}, db, { cartella: backup });
  delete process.env.AULA_PROVA_RISERVATA;
  assert.deepEqual(esito, { esito: "riuscita", file: "aula-2026-12-10T02-30-00-000Z.json.gz", copia: "abcdef01", byte: 20, byteSpediti: 10 });
  assert.deepEqual((await readdir(path.join(archivio, "ultima"))).sort(), ["aula-2026-12-10T02-30-00-000Z.json.gz", "file", "scorm"]);
  const ultime = (await chiamate()).slice(-2);
  assert.deepEqual(ultime.map((c) => c.comando), ["backup", "check"]);
  assert.ok(ultime.every((c) => !c.variabili.some((v) => v.startsWith("AULA_") || v.startsWith("CARTELLA_"))));
  assert.deepEqual(await esiti().then((e) => e.at(-1)), esito);
  const stato = await statoBackup(db);
  assert.deepEqual([stato.copia?.esito, stato.copia?.inRitardo], ["riuscita", false]);
  assert.equal((await statoBackup(db, new Date(Date.now() + 48 * 3600_000))).copia?.inRitardo, true);
});

test("copia-fuori-sede: gli errori si leggono nel registro, senza credenziali", async () => {
  await writeFile(path.join(archivio, "guasto"), "");
  await assert.rejects(copiaFuoriSede({}, db, { cartella: backup }), /https:\/\/…@copie\.example\/aula: timeout \(codice 1\)/);
  assert.ok(!JSON.stringify(await esiti()).includes("parola"));
  await rm(path.join(archivio, "guasto"));
  await assert.rejects(copiaFuoriSede({}, db, { cartella: path.join(cartella, "vuota") }), /Nessun backup/);
  process.env.PATH = path.join(cartella, "niente");
  await assert.rejects(restic(["check"], cartella), /restic non è installato/);
});

test("prova di ripristino: la copia fuori sede riporta gli stessi dati; un file perso o rovinato si vede", async () => {
  const copia = path.join(archivio, "ultima");
  const file = path.join(copia, "aula-2026-12-10T02-30-00-000Z.json.gz");
  const prova = async () => {
    const vuoto = await creaDbDemo({ datiDemo: false });
    try {
      return await verificaRipristino(file, vuoto);
    } finally {
      await vuoto.chiudi();
    }
  };
  const esito = await prova();
  assert.deepEqual([esito.esito, esito.problemi, esito.fileCaricati, esito.pacchetti, esito.creatoIl], ["riuscita", [], 1, 3, "2026-12-10T02:30:00.000Z"]);
  assert.ok(esito.righe > 100 && esito.tabelle > 30, `${esito.righe} righe, ${esito.tabelle} tabelle`);

  await writeFile(path.join(copia, "file", "50000000-0000-4000-8000-000000000009"), "disp");
  await cp(path.join(copia, "scorm", "PKG-DEMO-001"), path.join(cartella, "altrove"), { recursive: true });
  await rm(path.join(copia, "scorm", "PKG-DEMO-001"), { recursive: true });
  const guasta = await prova();
  assert.equal(guasta.esito, "fallita");
  assert.deepEqual(guasta.problemi, ["file 50000000-0000-4000-8000-000000000009: 4 byte invece di 8", "pacchetto SCORM PKG-DEMO-001: manca"]);
});
