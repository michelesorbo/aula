// Mette un job in coda (o lo esegue subito con --subito).
//   npm run accoda -w @aula/worker -- genera-report-frequenza '{"edizioneId":"EDZ-DEMO-001-A"}'
//   npm run accoda -w @aula/worker -- --subito sollecita-inattivi '{"giorni":7}'
// Con --subito il job gira in questo processo: senza DATABASE_URL usa il
// database demo in memoria, utile in aula per vedere l'effetto di un job.
import { PgBoss } from "pg-boss";
import { getDb } from "../../../packages/db/src/client.ts";
import { JOB, nomeJob } from "./code.ts";

const argomenti = process.argv.slice(2);
const subito = argomenti[0] === "--subito";
const [nome, json = "{}"] = subito ? argomenti.slice(1) : argomenti;
const job = nomeJob(nome);
const dati: unknown = JSON.parse(json);

if (subito) {
  const db = await getDb();
  try {
    const esito = await (JOB[job].esegui as (dati: unknown, db: unknown) => Promise<unknown>)(dati, db);
    console.log(JSON.stringify(esito, null, 2));
    const audit = await db.query("SELECT creato_il, attore, azione, dettagli FROM audit_log ORDER BY id DESC LIMIT 5");
    console.log("Ultime righe di audit_log:", audit);
  } finally {
    await db.chiudi();
  }
} else {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("Per mettere in coda serve DATABASE_URL; per provare senza, usare --subito");
  const boss = new PgBoss({ connectionString: url, schema: "pgboss" });
  await boss.start();
  const id = await boss.send(job, dati as object);
  console.log(`Job ${job} in coda: ${id}`);
  await boss.stop({ graceful: false });
}
