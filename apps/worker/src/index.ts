// Worker di Aula: esegue i job in background con pg-boss (coda su PostgreSQL).
// Richiede DATABASE_URL (vedi docker-compose.yml). Per provare un job senza
// PostgreSQL: `npm run accoda -w @aula/worker -- --subito <job> '<json>'`.
import { PgBoss } from "pg-boss";
import { getDb, verificaDestinazione } from "../../../packages/db/src/client.ts";
import { JOB, type NomeJob } from "./code.ts";

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("Il worker richiede PostgreSQL: impostare DATABASE_URL (vedi docker-compose.yml e docs/lezione-in-aula.md).");
  process.exit(1);
}
verificaDestinazione(url);

const db = await getDb();
const boss = new PgBoss({ connectionString: url, schema: "pgboss" });
boss.on("error", (errore) => console.error("[worker] pg-boss:", errore));
await boss.start();

for (const [nome, job] of Object.entries(JOB) as Array<[NomeJob, (typeof JOB)[NomeJob]]>) {
  await boss.createQueue(nome, { retryLimit: job.tentativi, retryBackoff: true, expireInSeconds: "scadenza" in job ? job.scadenza : 900 });
  await boss.work<Record<string, unknown>>(nome, async (lavori) => {
    for (const lavoro of lavori) {
      console.error(`[worker] ${nome} ${lavoro.id}`);
      // I dati arrivano dalla coda: ogni job valida ciò che usa.
      const esito = await (job.esegui as (dati: unknown, db: unknown) => Promise<unknown>)(lavoro.data ?? {}, db);
      console.error(`[worker] ${nome} ${lavoro.id} completato`, esito);
    }
  });
  if ("pianificazione" in job) await boss.schedule(nome, job.pianificazione, {}, { tz: "Europe/Rome" });
}
console.error(`[worker] in ascolto su ${Object.keys(JOB).length} code`);

async function arresta() {
  console.error("[worker] arresto in corso...");
  await boss.stop({ graceful: true, timeout: 30_000 });
  await db.chiudi();
  process.exit(0);
}
process.once("SIGINT", arresta);
process.once("SIGTERM", arresta);
