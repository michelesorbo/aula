// Ripristina un backup notturno in un database vuoto.
//   DATABASE_URL=... npm run db:prepara -- --senza-demo
//   DATABASE_URL=... npm run ripristina -w @aula/worker -- .aula/backup/aula-<data>.json.gz
// Le cartelle `file/` e `scorm/` accanto al backup si ricopiano a mano dove
// indicano CARTELLA_FILE e CARTELLA_SCORM.
import path from "node:path";
import { getDb } from "../../../packages/db/src/client.ts";
import { radiceProgetto } from "../../../packages/db/src/percorsi.ts";
import { registraAudit } from "../../../packages/core/src/registro.ts";
import { riallineaPacchetti, ripristinaBackup } from "./jobs/backup-notturno.ts";

const [file] = process.argv.slice(2);
if (!file) throw new Error("Indicare il file di backup da ripristinare");
if (!process.env.DATABASE_URL) throw new Error("Il ripristino richiede DATABASE_URL: il database demo in memoria sparirebbe alla fine del comando");

const db = await getDb();
try {
  const righe = await ripristinaBackup(path.resolve(radiceProgetto(), file), db);
  await riallineaPacchetti(db);
  await registraAudit(db, "worker", "ripristina_backup", { file: path.basename(file) });
  console.log("Righe ripristinate per tabella:", righe);
} finally {
  await db.chiudi();
}
