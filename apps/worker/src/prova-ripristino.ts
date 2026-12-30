// Prova di ripristino (CAL-07): dimostra che l'ultimo backup si può usare, senza
// toccare i dati in esercizio.
//   npm run prova-ripristino -w @aula/worker                    dall'ultimo backup locale
//   npm run prova-ripristino -w @aula/worker -- --fuori-sede    dall'ultima copia fuori sede
//   npm run prova-ripristino -w @aula/worker -- <file>          da un file preciso
// Crea un database provvisorio sullo stesso server, ci ripristina il backup, lo
// confronta e alla fine lo elimina. L'esito va in `audit_log`.
import { randomBytes } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { applicaMigrazioni, apriPostgres, getDb } from "../../../packages/db/src/client.ts";
import { radiceProgetto } from "../../../packages/db/src/percorsi.ts";
import { registraAudit } from "../../../packages/core/src/registro.ts";
import { cartellaBackup } from "./jobs/backup-notturno.ts";
import { ETICHETTE, restic, ultimoBackup } from "./jobs/copia-fuori-sede.ts";
import { verificaRipristino } from "./verifica-ripristino.ts";

const [argomento] = process.argv.slice(2);
const url = process.env.DATABASE_URL;
if (!url) throw new Error("La prova di ripristino richiede DATABASE_URL");
const fuoriSede = argomento === "--fuori-sede";

const db = await getDb();
const nome = `aula_prova_${randomBytes(6).toString("hex")}`;
const provvisoria = await mkdtemp(path.join(tmpdir(), "aula-prova-"));
let creato = false;
try {
  let file: string;
  if (fuoriSede) {
    console.error("[prova] scarico l'ultima copia fuori sede…");
    await restic(["restore", "latest", ...ETICHETTE, "--target", provvisoria], provvisoria);
    file = path.join(provvisoria, await ultimoBackup(provvisoria));
  } else {
    const cartella = cartellaBackup();
    file = argomento ? path.resolve(radiceProgetto(), argomento) : path.join(cartella, await ultimoBackup(cartella));
  }

  console.error(`[prova] ripristino ${path.basename(file)} nel database provvisorio ${nome}…`);
  await db.esegui(`CREATE DATABASE ${nome}`);
  creato = true;
  const indirizzo = new URL(url);
  indirizzo.pathname = `/${nome}`;
  const vuoto = apriPostgres(indirizzo.toString());
  try {
    await applicaMigrazioni(vuoto);
    const esito = { ...(await verificaRipristino(file, vuoto)), origine: fuoriSede ? "copia fuori sede" : "backup locale" };
    await registraAudit(db, "worker", "prova_ripristino", esito);
    console.log(JSON.stringify(esito, null, 2));
    if (esito.esito !== "riuscita") process.exitCode = 1;
  } finally {
    await vuoto.chiudi();
  }
} catch (errore) {
  const messaggio = errore instanceof Error ? errore.message : String(errore);
  await registraAudit(db, "worker", "prova_ripristino", { esito: "fallita", problemi: [messaggio] });
  throw errore;
} finally {
  if (creato) await db.esegui(`DROP DATABASE ${nome}`);
  await rm(provvisoria, { recursive: true, force: true });
  await db.chiudi();
}
