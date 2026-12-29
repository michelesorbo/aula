// Crea il primo amministratore e stampa il link per scegliere la password.
// Uso: npm run admin:crea -- "Nome Cognome" nome@esempio.it
// Serve un database PostgreSQL già preparato con `npm run db:prepara`: il
// database demo in memoria ha già il suo amministratore.
import { getDb } from "../../../db/src/client.ts";
import { creaInvito, creaUtente, ErroreUtente } from "./utenti.ts";

const [nome, email] = process.argv.slice(2);
if (!nome || !email) {
  console.error('Uso: npm run admin:crea -- "Nome Cognome" nome@esempio.it');
  process.exit(1);
}
if (!process.env.DATABASE_URL) {
  console.error("DATABASE_URL non impostata: l'account sparirebbe alla fine del comando.");
  process.exit(1);
}

const db = await getDb();
try {
  const id = await creaUtente("amministratore", { nome, email }, "sistema", db);
  const invito = await creaInvito(id, "sistema", db);
  const base = (process.env.AULA_URL || "http://localhost:3000").replace(/\/+$/, "");
  console.log(`Amministratore ${id} creato. Link per scegliere la password, valido una volta sola e per 72 ore:`);
  console.log(`${base}/invito/${invito}`);
} catch (errore) {
  if (!(errore instanceof ErroreUtente)) throw errore;
  console.error(errore.message);
  process.exitCode = 1;
} finally {
  await db.chiudi();
}
