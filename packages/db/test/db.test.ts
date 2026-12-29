import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { applicaMigrazioni, caricaDatiDemo, creaDbDemo, getDb, verificaDestinazione, type Db } from "../src/client.ts";

let db: Db;
before(async () => {
  db = await creaDbDemo();
});
after(() => db.chiudi());

test("migrazioni e dati demo: codici di STRUTTURA.md", async () => {
  const allievi = await db.query<{ id: string; nome: string }>("SELECT id, nome FROM allievi ORDER BY id");
  assert.deepEqual(
    allievi.map((a) => `${a.id} ${a.nome}`),
    ["ALL-0001 Ada Finta", "ALL-0002 Bruno Prova", "ALL-0003 Carla Esempio", "ALL-0004 Dario Campione"],
  );
  const corsi = await db.query<{ id: string }>("SELECT id FROM corsi ORDER BY id");
  assert.deepEqual(corsi.map((c) => c.id), ["CRS-DEMO-001", "CRS-DEMO-002", "CRS-DEMO-003"]);
});

test("migrazioni e dati demo non si applicano due volte", async () => {
  assert.deepEqual(await applicaMigrazioni(db), []);
  assert.equal(await caricaDatiDemo(db), false);
});

test("in sviluppo il database demo già acceso riceve le migrazioni nuove e tiene i dati", async () => {
  const { DATABASE_URL, NODE_ENV } = process.env;
  const acceso = await creaDbDemo();
  // Come se il server fosse partito prima dell'ultima migrazione.
  const ultima = "0006_layout_attestati.sql";
  await acceso.esegui(`
    ALTER TABLE corsi DROP COLUMN layout_id;
    ALTER TABLE attestati DROP COLUMN layout;
    DROP TABLE layout_attestati;
    DELETE FROM schema_migrazioni WHERE nome = '${ultima}';
    INSERT INTO impostazioni (chiave, valore) VALUES ('prova', '"resta"');
  `);
  const globale = globalThis as { [chiave: symbol]: unknown };
  globale[Symbol.for("aula.db")] = Promise.resolve(acceso);
  delete process.env.DATABASE_URL;
  Object.assign(process.env, { NODE_ENV: "development" });
  try {
    // Due richieste insieme: la migrazione si applica una volta sola.
    const [uno, due] = await Promise.all([getDb(), getDb()]);
    assert.equal(uno, acceso);
    assert.equal(due, acceso);
    assert.deepEqual(await acceso.query("SELECT count(*)::int AS n FROM layout_attestati"), [{ n: 0 }]);
    assert.deepEqual(await acceso.query("SELECT valore FROM impostazioni WHERE chiave = 'prova'"), [{ valore: "resta" }]);
  } finally {
    for (const [nome, valore] of Object.entries({ DATABASE_URL, NODE_ENV })) {
      if (valore === undefined) delete process.env[nome];
      else process.env[nome] = valore;
    }
    delete globale[Symbol.for("aula.db")];
    delete globale[Symbol.for("aula.db.migrazioni")];
    await acceso.chiudi();
  }
});

for (const tabella of ["presenze_live", "eventi_fruizione", "audit_log"]) {
  test(`${tabella} è in sola aggiunta: UPDATE, DELETE e TRUNCATE rifiutati`, async () => {
    await assert.rejects(db.query(`UPDATE ${tabella} SET id = id`), /sola aggiunta/);
    await assert.rejects(db.query(`DELETE FROM ${tabella}`), /sola aggiunta/);
    await assert.rejects(db.query(`TRUNCATE ${tabella} CASCADE`), /sola aggiunta/);
    const [{ n }] = await db.query<{ n: number }>(`SELECT count(*)::int AS n FROM ${tabella}`);
    assert.ok(n > 0);
  });
}

test("presenze duplicate (webhook riconsegnato) ignorate con ON CONFLICT", async () => {
  const inserisci = () =>
    db.query(
      `INSERT INTO presenze_live (sessione_live_id, utente_esterno_id, tipo, avvenuto_il)
       VALUES ('SES-DEMO-003-02', 'ALL-0004', 'ingresso', '2026-12-15 09:00+01')
       ON CONFLICT DO NOTHING RETURNING id`,
    );
  assert.equal((await inserisci()).length, 1);
  assert.equal((await inserisci()).length, 0);
});

test("transazione: ROLLBACK se il lavoro fallisce", async () => {
  await assert.rejects(
    db.transazione(async (tx) => {
      await tx.query("INSERT INTO docenti (id, nome, email) VALUES ('DOC-0099', 'Prova', 'prova@example.test')");
      throw new Error("annulla");
    }),
    /annulla/,
  );
  assert.equal((await db.query("SELECT 1 FROM docenti WHERE id = 'DOC-0099'")).length, 0);
});

test("DATABASE_URL: solo host locali o di prova", () => {
  for (const url of [
    "postgres://aula:x@localhost:5433/aula",
    "postgres://aula:x@127.0.0.1/aula",
    "postgres://aula:x@db.aula.test/aula",
    "postgresql:///aula?host=/tmp",
  ]) {
    assert.doesNotThrow(() => verificaDestinazione(url, ""), url);
  }
  assert.throws(() => verificaDestinazione("postgres://u:segretissima@db.produzione.example.com/aula", ""), (e: Error) => {
    assert.match(e.message, /db\.produzione\.example\.com/);
    assert.doesNotMatch(e.message, /segretissima/);
    return true;
  });
  assert.doesNotThrow(() => verificaDestinazione("postgres://u:p@postgres:5432/aula", "postgres"));
});
