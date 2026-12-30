// Accesso al database di Aula.
//
// - Con DATABASE_URL: PostgreSQL tramite `pg`. Sono ammessi solo host locali o
//   di prova (vedi `verificaDestinazione`): Aula non si collega mai alla
//   piattaforma in produzione.
// - Senza DATABASE_URL: modalità demo. PGlite (PostgreSQL compilato in
//   WebAssembly) in memoria, con migrazioni e dati demo caricati all'avvio.
//   Ogni processo ha il suo database, che riparte da zero a ogni avvio.
//
// Convenzioni per le query: parametri sempre posizionali ($1, $2...), mai testo
// concatenato; i valori jsonb si passano come stringa JSON con cast `$n::jsonb`;
// i conteggi con `::int`; le date (tipo `date`) con `::text`.
import { statSync } from "node:fs";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import pg from "pg";
import { PGlite, type Transaction } from "@electric-sql/pglite";
import { radiceProgetto } from "./percorsi.ts";

export interface Db {
  readonly modalita: "postgres" | "demo";
  /** Esegue una query parametrica e restituisce le righe. */
  query<R = Record<string, unknown>>(sql: string, parametri?: readonly unknown[]): Promise<R[]>;
  /** Esegue più istruzioni SQL senza parametri (migrazioni, dati demo). */
  esegui(sql: string): Promise<void>;
  /** Esegue `lavoro` in una transazione: COMMIT se riesce, ROLLBACK se lancia. */
  transazione<T>(lavoro: (tx: Db) => Promise<T>): Promise<T>;
  chiudi(): Promise<void>;
}

// --- Destinazioni ammesse ------------------------------------------------------

const HOST_LOCALI = new Set(["", "localhost", "127.0.0.1", "::1", "[::1]"]);

/**
 * Rifiuta un DATABASE_URL che non punta a un database locale o di prova.
 * Host ammessi: localhost, 127.0.0.1, ::1, nomi che finiscono in .localhost o
 * .test, e quelli elencati in AULA_DB_HOST_CONSENTITI (separati da virgola),
 * ad esempio il nome del servizio in docker-compose.
 * Il messaggio d'errore non riporta mai l'URL: può contenere la password.
 */
export function verificaDestinazione(url: string, consentiti = process.env.AULA_DB_HOST_CONSENTITI): void {
  let host: string;
  let parametri: URLSearchParams;
  try {
    ({ hostname: host, searchParams: parametri } = new URL(url));
    host = host.toLowerCase();
  } catch {
    throw new Error("DATABASE_URL non è un URL valido");
  }
  // `pg` dà la precedenza a ?host=: il controllo guarderebbe un server e ci si collegherebbe a un altro.
  // Resta ammessa la cartella di un socket locale (?host=/tmp).
  if (parametri.has("hostaddr") || parametri.getAll("host").some((h) => !h.startsWith("/"))) throw new Error("DATABASE_URL: l'host va scritto prima del nome del database, non tra i parametri");
  const extra = (consentiti ?? "")
    .split(",")
    .map((voce) => voce.trim().toLowerCase())
    .filter(Boolean);
  if (HOST_LOCALI.has(host) || host.endsWith(".localhost") || host.endsWith(".test") || extra.includes(host)) {
    return;
  }
  throw new Error(
    `DATABASE_URL punta all'host "${host}", che non è locale né di prova. ` +
      "Aula usa solo database locali o di prova: per un host di prova aggiungerlo ad AULA_DB_HOST_CONSENTITI.",
  );
}

// --- PostgreSQL ------------------------------------------------------------------

type Interrogabile = { query: (sql: string, parametri?: unknown[]) => Promise<{ rows: unknown[] }> };

function dbDaClient(client: Interrogabile): Db {
  const db: Db = {
    modalita: "postgres",
    async query<R>(sql: string, parametri: readonly unknown[] = []) {
      const risultato = await client.query(sql, [...parametri]);
      return risultato.rows as R[];
    },
    async esegui(sql: string) {
      await client.query(sql);
    },
    // Già dentro una transazione: si prosegue nella stessa.
    transazione: (lavoro) => lavoro(db),
    async chiudi() {},
  };
  return db;
}

/** Apre un PostgreSQL preciso. Di solito si usa `getDb`: questo serve a chi ne apre un secondo, come la prova di ripristino. */
export function apriPostgres(url: string, { tempoMassimoMs = 0 }: { tempoMassimoMs?: number } = {}): Db {
  verificaDestinazione(url);
  // Se il database non risponde è meglio un errore dopo un po' che pagine ferme per sempre.
  const pool = new pg.Pool({ connectionString: url, max: 10, connectionTimeoutMillis: 15_000, statement_timeout: tempoMassimoMs || undefined });
  pool.on("error", (errore) => console.error("[db] errore su una connessione inattiva:", errore.message));
  const base = dbDaClient(pool);
  return {
    ...base,
    async transazione(lavoro) {
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        const risultato = await lavoro(dbDaClient(client));
        await client.query("COMMIT");
        return risultato;
      } catch (errore) {
        await client.query("ROLLBACK").catch(() => {});
        throw errore;
      } finally {
        client.release();
      }
    },
    chiudi: () => pool.end(),
  };
}

// --- PGlite (modalità demo) ------------------------------------------------------

function dbDaPglite(istanza: PGlite | Transaction): Db {
  const db: Db = {
    modalita: "demo",
    async query<R>(sql: string, parametri: readonly unknown[] = []) {
      const risultato = await istanza.query<R>(sql, [...parametri]);
      return risultato.rows;
    },
    async esegui(sql: string) {
      await istanza.exec(sql);
    },
    transazione: (lavoro) =>
      istanza instanceof PGlite ? istanza.transaction((tx) => lavoro(dbDaPglite(tx))) : lavoro(db),
    async chiudi() {
      if (istanza instanceof PGlite) await istanza.close();
    },
  };
  return db;
}

/** Nuovo database demo in memoria, con migrazioni e dati demo già caricati. */
export async function creaDbDemo(opzioni: { datiDemo?: boolean } = {}): Promise<Db> {
  const db = dbDaPglite(await PGlite.create());
  await applicaMigrazioni(db);
  if (opzioni.datiDemo !== false) await caricaDatiDemo(db);
  return db;
}

// --- Migrazioni e dati demo --------------------------------------------------------

const cartellaDb = () => path.join(radiceProgetto(), "packages", "db");
const cartellaMigrazioni = () => path.join(cartellaDb(), "migrations");

/** Applica in ordine le migrazioni non ancora applicate. Restituisce i nomi applicati. */
export async function applicaMigrazioni(db: Db): Promise<string[]> {
  await db.esegui(
    "CREATE TABLE IF NOT EXISTS schema_migrazioni (nome text PRIMARY KEY, applicata_il timestamptz NOT NULL DEFAULT now())",
  );
  const cartella = cartellaMigrazioni();
  const file = (await readdir(cartella)).filter((nome) => /^\d{4}_[a-z0-9_-]+\.sql$/.test(nome)).sort();
  const applicate = new Set(
    (await db.query<{ nome: string }>("SELECT nome FROM schema_migrazioni")).map((riga) => riga.nome),
  );

  const nuove: string[] = [];
  for (const nome of file) {
    if (applicate.has(nome)) continue;
    const sql = await readFile(path.join(cartella, nome), "utf8");
    await db.transazione(async (tx) => {
      await tx.esegui(sql);
      await tx.query("INSERT INTO schema_migrazioni (nome) VALUES ($1)", [nome]);
    });
    nuove.push(nome);
  }
  return nuove;
}

/** Carica i dati demo se il database non ha ancora allievi. Restituisce true se li ha caricati. */
export async function caricaDatiDemo(db: Db): Promise<boolean> {
  const [{ n }] = await db.query<{ n: number }>("SELECT count(*)::int AS n FROM allievi");
  if (n > 0) return false;
  const file = ["dati-demo.sql", "dati-demo-lms.sql", "dati-demo-iscrizioni.sql"].map((nome) => readFile(path.join(cartellaDb(), "seed", nome), "utf8"));
  const sql = await Promise.all(file);
  await db.transazione(async (tx) => {
    for (const istruzioni of sql) await tx.esegui(istruzioni);
  });
  return true;
}

// --- Istanza condivisa del processo -----------------------------------------------

// Su globalThis: Next.js compila ogni route separatamente e senza questo
// ogni route avrebbe il suo database demo.
const CHIAVE = Symbol.for("aula.db");
const VERSIONE = Symbol.for("aula.db.migrazioni");
type ConDb = typeof globalThis & { [CHIAVE]?: Promise<Db>; [VERSIONE]?: number };

/**
 * In sviluppo il database demo resta in memoria mentre il codice cambia: qui si
 * applicano le migrazioni aggiunte dopo l'avvio, senza riavviare e senza perdere i
 * dati. La data della cartella dice se è cambiato qualcosa; chi arriva intanto aspetta.
 */
function aggiornaDbDemo(globale: ConDb, attuale: Promise<Db>): Promise<Db> {
  const versione = statSync(cartellaMigrazioni()).mtimeMs;
  if (globale[VERSIONE] === versione) return attuale;
  globale[VERSIONE] = versione;
  return (globale[CHIAVE] = attuale.then(async (db) => {
    try {
      const nuove = await applicaMigrazioni(db);
      if (nuove.length) console.warn(`[db] migrazioni applicate al database demo: ${nuove.join(", ")}`);
    } catch (errore) {
      delete globale[VERSIONE]; // si riprova alla prossima richiesta
      console.error("[db] migrazione non applicata al database demo:", errore);
    }
    return db;
  }));
}

/** Database del processo: PostgreSQL se c'è DATABASE_URL, altrimenti demo in memoria. */
export function getDb(): Promise<Db> {
  const globale = globalThis as ConDb;
  const url = process.env.DATABASE_URL;
  const attuale = globale[CHIAVE];
  if (attuale && !url && process.env.NODE_ENV === "development") return aggiornaDbDemo(globale, attuale);
  if (!attuale) {
    // Un server in esercizio senza database non deve partire con quello dimostrativo, che si perde a ogni riavvio.
    const senzaDatabase = !url && process.env.NODE_ENV === "production" && process.env.AULA_ACCESSO_DEMO !== "1";
    if (senzaDatabase) return Promise.reject(new Error("In produzione serve DATABASE_URL"));
    // Il limite di tempo vale per le pagine: migrazioni, backup e report del worker possono durare di più.
    const creazione = url ? Promise.resolve().then(() => apriPostgres(url, { tempoMassimoMs: process.env.NEXT_RUNTIME ? 30_000 : 0 })) : creaDbDemo();
    globale[CHIAVE] = creazione.catch((errore: unknown) => {
      delete globale[CHIAVE];
      throw errore;
    });
    if (!url) console.warn("[db] modalità demo: PostgreSQL in memoria (PGlite) con i dati demo");
  }
  return globale[CHIAVE]!;
}
