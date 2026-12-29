import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readdir, readFile, rm, stat, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { gunzipSync, gzipSync } from "node:zlib";
import { statoBackup } from "../../../packages/core/src/registro.ts";
import { creaDbDemo, type Db } from "../../../packages/db/src/client.ts";
import { radiceProgetto } from "../../../packages/db/src/percorsi.ts";
import { backupNotturno, leggiBackup, riallineaPacchetti, ripristinaBackup, verificaCartellaBackup } from "../src/jobs/backup-notturno.ts";
import { JOB } from "../src/code.ts";

const COPERTINA = "50000000-0000-4000-8000-000000000001";
let db: Db;
let cartella: string;
before(async () => {
  db = await creaDbDemo();
  cartella = await mkdtemp(path.join(tmpdir(), "aula-backup-"));
  // Un file caricato, usato come copertina: corsi e file_caricati si riferiscono a vicenda.
  process.env.CARTELLA_FILE = path.join(cartella, "caricati");
  await mkdir(process.env.CARTELLA_FILE);
  await writeFile(path.join(process.env.CARTELLA_FILE, COPERTINA), "immagine di prova");
  await db.query(
    "INSERT INTO file_caricati (id, nome, tipo, dimensione, percorso, corso_id, caricato_da, uso) VALUES ($1::uuid, 'copertina.png', 'image/png', 17, $1::uuid::text, 'CRS-DEMO-001', 'DOC-0001', 'copertina')",
    [COPERTINA],
  );
  await db.query("UPDATE corsi SET copertina_id = $1 WHERE id = 'CRS-DEMO-001'", [COPERTINA]);
  await db.query("SELECT nextval('attestati_numero')");
});
after(async () => {
  delete process.env.CARTELLA_FILE;
  await db.chiudi();
  await rm(cartella, { recursive: true, force: true });
});

const ultimoEsito = async () => {
  const [riga] = await db.query<{ dettagli: Record<string, unknown> }>(
    "SELECT dettagli FROM audit_log WHERE azione = 'backup_notturno' ORDER BY id DESC LIMIT 1",
  );
  return riga?.dettagli;
};

test("backup-notturno: pianificato ogni notte alle 3:30", () => {
  assert.equal(JOB["backup-notturno"].pianificazione, "30 3 * * *");
});

test("backup-notturno: file compresso, leggibile solo dal proprietario, esito in audit_log", async () => {
  const destinazione = path.join(cartella, "notte");
  const esito = await backupNotturno({}, db, { cartella: destinazione, adesso: new Date("2026-12-10T02:30:00Z") });
  assert.equal(esito.file, "aula-2026-12-10T02-30-00-000Z.json.gz");
  assert.deepEqual((await readdir(destinazione)).sort(), [esito.file, "file", "scorm"]); // nessun file .parziale

  const file = path.join(esito.cartella, esito.file);
  const contenuto = await readFile(file);
  assert.equal(createHash("sha256").update(contenuto).digest("hex"), esito.sha256);
  assert.equal((await stat(file)).mode & 0o777, 0o600);

  const voci: Array<Awaited<ReturnType<ReturnType<typeof leggiBackup>["next"]>>["value"]> = [];
  for await (const voce of leggiBackup(file)) voci.push(voce);
  const testata = voci[0] as { origine: unknown; migrazioni: string[] };
  assert.deepEqual(testata.origine, { modalita: "demo", host: null });
  assert.equal(testata.migrazioni[0], "0001_iniziale.sql");
  assert.equal(testata.migrazioni.length, (await db.query("SELECT 1 FROM schema_migrazioni")).length);
  assert.equal(voci.flatMap((v) => ("tabella" in v && v.tabella === "allievi" ? v.righe : [])).length, 4);
  assert.equal(esito.righe.allievi, 4);

  const registrato = await ultimoEsito();
  assert.equal(registrato?.esito, "riuscito");
  assert.equal(registrato?.sha256, esito.sha256);
});

test("backup-notturno: file caricati e pacchetti SCORM copiati una volta sola", async () => {
  const destinazione = path.join(cartella, "copie");
  const primo = await backupNotturno({}, db, { cartella: destinazione, adesso: new Date("2026-12-10T02:30:00Z") });
  assert.deepEqual(primo.copie, { file: { copiati: 1, mancanti: [] }, scorm: { copiati: 3, mancanti: [] } });
  assert.equal(await readFile(path.join(destinazione, "file", COPERTINA), "utf8"), "immagine di prova");
  assert.ok(existsSync(path.join(destinazione, "scorm", "PKG-DEMO-001", "imsmanifest.xml")));

  // Un file che il database cita ma che non c'è più finisce nell'esito, senza fermare il backup.
  const perso = "50000000-0000-4000-8000-000000000002";
  await db.query("INSERT INTO file_caricati (id, nome, tipo, dimensione, percorso, caricato_da, uso) VALUES ($1::uuid, 'perso.pdf', 'application/pdf', 1, $1::uuid::text, 'DOC-0001', 'materiale')", [perso]);
  const secondo = await backupNotturno({}, db, { cartella: destinazione, adesso: new Date("2026-12-11T02:30:00Z") });
  assert.deepEqual(secondo.copie, { file: { copiati: 0, mancanti: [perso] }, scorm: { copiati: 0, mancanti: [] } });
  // L'esito lo dice, e la segreteria lo legge in Impostazioni.
  assert.equal(secondo.esito, "incompleto");
  const stato = await statoBackup(db);
  assert.equal(stato.ultimo?.esito, "incompleto");
  assert.equal(stato.ultimo?.mancanti, 1);
  assert.ok(stato.riuscitoIl && !stato.inRitardo);
  assert.equal((await statoBackup(db, new Date(Date.now() + 48 * 3600_000))).inRitardo, true);
  await db.query("DELETE FROM file_caricati WHERE id = $1", [perso]);
});

test("backup-notturno: il ripristino in un database vuoto riporta gli stessi dati", async () => {
  const esito = await backupNotturno({}, db, { cartella: path.join(cartella, "ripristino") });
  const file = path.join(esito.cartella, esito.file);
  const vuoto = await creaDbDemo({ datiDemo: false });
  try {
    const righe = await ripristinaBackup(file, vuoto);
    const { schema_migrazioni: _migrazioni, ...attese } = esito.righe;
    assert.deepEqual(righe, attese);

    // Contenuto identico, compresi jsonb, numeric, uuid e date.
    for (const [tabella, ordine] of [["presenze_live", "id"], ["tentativi_scorm", "id"], ["iscrizioni", "edizione_id, allievo_id"], ["utenti", "id"], ["corsi", "id"], ["domande", "id"]]) {
      const sql = `SELECT coalesce(json_agg(t ORDER BY ${ordine}), '[]')::text AS j FROM ${tabella} t`;
      const [originale] = await db.query<{ j: string }>(sql);
      const [ripristinato] = await vuoto.query<{ j: string }>(sql);
      assert.equal(ripristinato!.j, originale!.j, tabella);
    }

    // Le sequenze ripartono dopo l'ultimo id ripristinato.
    const [{ id }] = (await vuoto.query<{ id: number }>(
      "INSERT INTO audit_log (attore, azione) VALUES ('test', 'dopo_ripristino') RETURNING id::int",
    )) as [{ id: number }];
    assert.ok(id > righe.audit_log!, `id ${id} dopo ${righe.audit_log} righe`);

    // Il prossimo numero di attestato non ripete quelli già usati.
    const prossimo = async (d: Db) => (await d.query<{ n: number }>("SELECT nextval('attestati_numero')::int AS n"))[0]!.n;
    assert.equal(await prossimo(vuoto), await prossimo(db));

    // Dopo il ripristino i controlli del database sono di nuovo attivi.
    await assert.rejects(vuoto.query("DELETE FROM audit_log"));
    await assert.rejects(vuoto.query("INSERT INTO iscrizioni (edizione_id, allievo_id) VALUES ('EDZ-NON-ESISTE', 'ALL-0001')"), /foreign key/);
    await vuoto.query("UPDATE allievi SET nome = 'Nome Nuovo' WHERE id = 'ALL-0001'");
    assert.deepEqual(await vuoto.query("SELECT nome FROM utenti WHERE id = 'ALL-0001'"), [{ nome: "Nome Nuovo" }]);

    await assert.rejects(ripristinaBackup(file, vuoto), /non è vuota/);
  } finally {
    await vuoto.chiudi();
  }
});

test("backup-notturno: tabelle più grandi di un blocco, caratteri speciali e numeri lunghi; un file a metà non si ripristina", async () => {
  await db.query("INSERT INTO audit_log (attore, azione, dettagli) SELECT 'test', 'riga ' || n, jsonb_build_object('numero', 12345678901234567890.10, 'separatore', chr(8232), 'testo', E'prima\nseconda \"tra virgolette\" \\\\ ' || n) FROM generate_series(1, 1200) n");
  const esito = await backupNotturno({}, db, { cartella: path.join(cartella, "grande") });
  const file = path.join(esito.cartella, esito.file);
  const vuoto = await creaDbDemo({ datiDemo: false });
  try {
    // Senza l'ultima riga il ripristino si ferma e il database resta vuoto.
    const intere = gunzipSync(await readFile(file)).toString("utf8").trimEnd().split("\n");
    const troncato = path.join(cartella, "troncato.json.gz");
    await writeFile(troncato, gzipSync(`${intere.slice(0, -1).join("\n")}\n`));
    await assert.rejects(ripristinaBackup(troncato, vuoto), /incompleto/);
    // Lo stesso per un file tagliato in mezzo o che non c'è: errore, non un blocco del programma.
    const tagliato = path.join(cartella, "tagliato.json.gz");
    await writeFile(tagliato, (await readFile(file)).subarray(0, 4000));
    await assert.rejects(ripristinaBackup(tagliato, vuoto));
    await assert.rejects(ripristinaBackup(path.join(cartella, "non-esiste.json.gz"), vuoto), /ENOENT/);
    assert.equal((await vuoto.query("SELECT 1 FROM audit_log")).length, 0);

    const righe = await ripristinaBackup(file, vuoto);
    assert.ok(righe.audit_log! >= 1200);
    const sql = "SELECT md5(string_agg(t::text, '' ORDER BY id)) AS impronta FROM audit_log t WHERE attore = 'test'";
    assert.deepEqual(await vuoto.query(sql), await db.query(sql));

    // I pacchetti si cercano nella cartella di questa macchina, non in quella di prima.
    process.env.CARTELLA_SCORM = path.join(cartella, "altra-macchina");
    assert.equal(await riallineaPacchetti(vuoto), 3);
    assert.deepEqual(await vuoto.query("SELECT cartella FROM pacchetti_scorm WHERE id = 'PKG-DEMO-001'"), [{ cartella: path.join(cartella, "altra-macchina", "PKG-DEMO-001") }]);
  } finally {
    delete process.env.CARTELLA_SCORM;
    await vuoto.chiudi();
  }
});

test("backup-notturno: cartelle non consentite rifiutate prima di scrivere, fallimento in audit_log", async () => {
  const radice = radiceProgetto();
  const vietata = path.join(radice, "apps", "web", "public", "backup");
  await assert.rejects(backupNotturno({}, db, { cartella: vietata }), /fuori da \.aula/);
  assert.equal(existsSync(vietata), false);
  const registrato = await ultimoEsito();
  assert.equal(registrato?.esito, "fallito");
  assert.match(String(registrato?.errore), /non consentita/);

  // Un collegamento simbolico fuori dal repository che punta dentro non basta.
  await symlink(path.join(radice, "apps", "web", "public"), path.join(cartella, "collegamento"));
  await assert.rejects(backupNotturno({}, db, { cartella: path.join(cartella, "collegamento", "backup") }), /fuori da \.aula/);
  assert.equal(existsSync(vietata), false);

  const vincoli = { radice, scorm: path.join(radice, ".aula", "scorm"), file: path.join(radice, ".aula", "file") };
  assert.throws(() => verificaCartellaBackup(path.join(radice, ".aula", "scorm", "PKG-X"), vincoli), /SCORM/);
  assert.throws(() => verificaCartellaBackup(path.join(radice, ".aula", "file", "x"), vincoli), /file caricati/);
  assert.throws(() => verificaCartellaBackup("relativa/backup", vincoli), /assoluto/);
  assert.doesNotThrow(() => verificaCartellaBackup(path.join(radice, ".aula", "backup"), vincoli));
  assert.doesNotThrow(() => verificaCartellaBackup(path.join(tmpdir(), "aula-backup"), vincoli));
});

test("backup-notturno: sorgente PostgreSQL solo su host locali o di prova", async () => {
  const postgres: Db = { ...db, modalita: "postgres" };
  const precedente = process.env.DATABASE_URL;
  process.env.DATABASE_URL = "postgres://aula:segretissima@db.produzione.example.com/aula";
  try {
    await assert.rejects(backupNotturno({}, postgres, { cartella: path.join(cartella, "produzione") }), /non è locale né di prova/);
  } finally {
    if (precedente === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = precedente;
  }
  assert.equal(existsSync(path.join(cartella, "produzione")), false);
  const registrato = await ultimoEsito();
  assert.equal(registrato?.esito, "fallito");
  assert.doesNotMatch(JSON.stringify(registrato), /segretissima/);
});
