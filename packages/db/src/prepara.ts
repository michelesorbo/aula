// Prepara un database PostgreSQL locale: migrazioni e, se vuoto, dati demo.
// Uso: DATABASE_URL=postgres://aula:aula-solo-locale@localhost:5433/aula npm run db:prepara
import { applicaMigrazioni, caricaDatiDemo, getDb } from "./client.ts";

if (!process.env.DATABASE_URL) {
  console.error("DATABASE_URL non impostata: senza, Aula usa già il database demo in memoria.");
  process.exit(1);
}

const db = await getDb();
try {
  const applicate = await applicaMigrazioni(db);
  console.log(applicate.length ? `Migrazioni applicate: ${applicate.join(", ")}` : "Nessuna migrazione da applicare.");
  console.log((await caricaDatiDemo(db)) ? "Dati demo caricati." : "Dati già presenti: dati demo non caricati.");
} finally {
  await db.chiudi();
}
