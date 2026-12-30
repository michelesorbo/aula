// Job: backup notturno del database (CAL-07). Pianificato ogni notte.
//
// Esportazione in Node, senza programmi esterni: pg_dump non c'è sulle
// macchine dell'aula (macOS non lo include). Ogni tabella dello schema `public`
// diventa JSON, letta in un'unica transazione di sola lettura (una fotografia
// coerente). Il file è compresso con gzip e ha una riga JSON per blocco di
// record, così si scrive e si legge un pezzo alla volta anche quando è enorme:
//   {"formato", "creatoIl", "origine", "migrazioni"}
//   {"tabella", "righe": [...]}            più volte per ogni tabella
//   {"sequenze", "totali"}                 ultima riga: senza, il file è a metà
// Non è un dump completo: restano fuori lo schema `pgboss` (la coda dei job),
// ruoli e permessi. Lo schema si ricrea con le migrazioni, i dati con
// `ripristinaBackup` (`npm run ripristina -w @aula/worker`, verificato dai test).
//
// Accanto ai file dei dati, le cartelle `file/` e `scorm/` raccolgono i file
// caricati e i pacchetti SCORM citati dal database. Dopo il caricamento non
// cambiano mai: ogni notte si copiano solo quelli nuovi.
//
// Destinazioni consentite:
// - sorgente: lo stesso controllo dell'host di `packages/db` (`verificaDestinazione`),
//   quindi mai la piattaforma in produzione;
// - cartella: AULA_CARTELLA_BACKUP (predefinita `.aula/backup`). Non arriva dai
//   dati del job: chi può mettere un job in coda non deve poter scegliere dove
//   scrivere. Nel repository è ammessa solo sotto `.aula/` (esclusa da git), e
//   mai nelle cartelle dei pacchetti SCORM e dei file caricati, che l'app serve via web.
//
// L'esito (riuscito, incompleto se manca un file caricato, fallito) va in
// `audit_log` e si legge in Impostazioni. Il file contiene dati personali: è
// leggibile solo dall'utente che esegue il worker (0600).
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { cp, mkdir, open, realpath, rename, rm, stat } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { createGunzip, createGzip } from "node:zlib";
import { verificaDestinazione, type Db } from "../../../../packages/db/src/client.ts";
import { radiceProgetto } from "../../../../packages/db/src/percorsi.ts";
import { cartellaFile } from "../../../../packages/core/src/file-caricati.ts";
import { cartellaPacchetti, percorsoPacchetto } from "../../../../packages/core/src/scorm/importa.ts";

/** Nessun dato: cosa salvare e dove lo decide la configurazione, non la coda. */
export type DatiBackup = Record<string, never>;

export const FORMATO_BACKUP = "aula-backup/2";
const RIGHE_PER_BLOCCO = 500;

type Testata = { formato: typeof FORMATO_BACKUP; creatoIl: string; origine: { modalita: Db["modalita"]; host: string | null }; migrazioni: string[] };
/** `testo` è la riga com'è nel file: si ripristina quella, perché JavaScript arrotonderebbe i numeri molto lunghi. */
type Blocco = { tabella: string; righe: unknown[]; testo: string };
/** Tutte le sequenze, anche quelle non legate a una colonna: i numeri di attestati e ordini. */
type Coda = { sequenze: Record<string, { valore: string; usata: boolean }>; totali: Record<string, number> };
export type VoceBackup = Testata | Blocco | Coda;

export function cartellaBackup(): string {
  return path.resolve(radiceProgetto(), process.env.AULA_CARTELLA_BACKUP || ".aula/backup");
}

const dentro = (percorso: string, cartella: string) => {
  const relativo = path.relative(cartella, percorso);
  return relativo === "" || (!relativo.startsWith("..") && !path.isAbsolute(relativo));
};

/** Rifiuta una cartella di backup non consentita (vedi l'intestazione del file). */
export function verificaCartellaBackup(cartella: string, vincoli = { radice: radiceProgetto(), scorm: cartellaPacchetti(), file: cartellaFile() }): void {
  if (!path.isAbsolute(cartella)) throw new Error("Cartella dei backup non consentita: serve un percorso assoluto");
  if (dentro(cartella, vincoli.scorm)) {
    throw new Error(`Cartella dei backup non consentita: ${cartella} è dentro la cartella dei pacchetti SCORM, servita dall'app`);
  }
  if (dentro(cartella, vincoli.file)) throw new Error(`Cartella dei backup non consentita: ${cartella} è dentro la cartella dei file caricati`);
  if (dentro(cartella, vincoli.radice) && !dentro(cartella, path.join(vincoli.radice, ".aula"))) {
    throw new Error(
      `Cartella dei backup non consentita: ${cartella} è nel repository ma fuori da .aula/, quindi potrebbe finire in un commit`,
    );
  }
}

/** Percorso reale, risolti i link simbolici, anche se le ultime cartelle non esistono ancora. */
async function percorsoReale(percorso: string): Promise<string> {
  const mancanti: string[] = [];
  let esistente = percorso;
  for (;;) {
    try {
      return path.join(await realpath(esistente), ...mancanti.reverse());
    } catch {
      const superiore = path.dirname(esistente);
      if (superiore === esistente) throw new Error(`Percorso non risolvibile: ${percorso}`);
      mancanti.push(path.basename(esistente));
      esistente = superiore;
    }
  }
}

/** Controlla la cartella così com'è scritta e sul percorso reale, prima di crearla. */
async function preparaCartella(cartella: string): Promise<string> {
  verificaCartellaBackup(cartella);
  const reale = await percorsoReale(cartella);
  const [radice, scorm, file] = await Promise.all([radiceProgetto(), cartellaPacchetti(), cartellaFile()].map(percorsoReale));
  verificaCartellaBackup(reale, { radice: radice!, scorm: scorm!, file: file! });
  await mkdir(reale, { recursive: true, mode: 0o700 });
  return reale;
}

function nomeSicuro(nome: string): string {
  if (!/^[a-z_][a-z0-9_]*$/.test(nome)) throw new Error(`Nome inatteso nel database: ${JSON.stringify(nome)}`);
  return `"${nome}"`;
}
const identificatore = (nome: string) => `public.${nomeSicuro(nome)}`;

function origine(db: Db): Testata["origine"] {
  if (db.modalita === "demo") return { modalita: "demo", host: null };
  const url = process.env.DATABASE_URL ?? "";
  verificaDestinazione(url);
  return { modalita: "postgres", host: new URL(url).hostname };
}

type DaCopiare = { file: Array<{ percorso: string }>; pacchetti: Array<{ id: string; cartella: string }> };

/** Le righe del backup, una alla volta. `tx` è una transazione di sola lettura già aperta. */
async function* esporta(tx: Db, testata: Omit<Testata, "migrazioni">, totali: Record<string, number>): AsyncGenerator<string> {
  // Le date si scrivono sempre in UTC: due backup degli stessi dati sono uguali su ogni server.
  await tx.esegui("SET LOCAL TIME ZONE 'UTC'");
  const migrazioni = (await tx.query<{ nome: string }>("SELECT nome FROM schema_migrazioni ORDER BY nome")).map((m) => m.nome);
  yield `${JSON.stringify({ ...testata, migrazioni } satisfies Testata)}\n`;
  const nomi = (tipo: "r" | "S") =>
    tx.query<{ nome: string }>(
      `SELECT c.relname AS nome FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'public' AND c.relkind = $1::"char" ORDER BY c.relname`,
      [tipo],
    );
  for (const { nome } of await nomi("r")) {
    totali[nome] = 0;
    // È PostgreSQL a scrivere il JSON: date, numeric e jsonb escono uguali con `pg` e con PGlite.
    await tx.esegui(`DECLARE righe_backup NO SCROLL CURSOR FOR SELECT row_to_json(t)::text AS riga FROM ${identificatore(nome)} t`);
    for (;;) {
      const righe = await tx.query<{ riga: string }>(`FETCH ${RIGHE_PER_BLOCCO} FROM righe_backup`);
      if (righe.length === 0) break;
      totali[nome] += righe.length;
      // Il testo di PostgreSQL passa com'è. Gli a capo dentro ai valori JSON sono già \\n.
      yield `{"tabella":${JSON.stringify(nome)},"righe":[${righe.map((r) => r.riga).join(",")}]}\n`;
    }
    await tx.esegui("CLOSE righe_backup");
  }
  // Dopo le tabelle: le sequenze non seguono la fotografia della transazione, e
  // lette per ultime non possono restare indietro rispetto alle righe salvate.
  const sequenze: Coda["sequenze"] = {};
  for (const { nome } of await nomi("S")) {
    const [riga] = await tx.query<{ valore: string; usata: boolean }>(`SELECT last_value::text AS valore, is_called AS usata FROM ${identificatore(nome)}`);
    sequenze[nome] = riga!;
  }
  yield `${JSON.stringify({ sequenze, totali } satisfies Coda)}\n`;
}

/** Il contenuto di un database come lo darebbe `leggiBackup`, senza passare da un file. `tx` è una transazione già aperta. */
export async function* leggiDatabase(tx: Db): AsyncGenerator<VoceBackup> {
  const testata = { formato: FORMATO_BACKUP, creatoIl: "", origine: { modalita: tx.modalita, host: null } } as const;
  for await (const riga of esporta(tx, testata, {})) yield JSON.parse(riga) as VoceBackup;
}

const esiste = (percorso: string) => stat(percorso).then(() => true, () => false);

/** Copia in `destinazione` ciò che manca. Prima con un nome provvisorio: una copia interrotta non passa per buona. */
async function copiaNuovi(voci: ReadonlyArray<{ origine: string; nome: string }>, destinazione: string) {
  await mkdir(destinazione, { recursive: true, mode: 0o700 });
  const esito = { copiati: 0, mancanti: [] as string[] };
  for (const { origine: sorgente, nome } of voci) {
    const arrivo = path.join(destinazione, path.basename(nome));
    if (await esiste(arrivo)) continue;
    if (!(await esiste(sorgente))) {
      esito.mancanti.push(nome);
      continue;
    }
    const provvisorio = `${arrivo}.parziale`;
    await rm(provvisorio, { recursive: true, force: true });
    await cp(sorgente, provvisorio, { recursive: true });
    await rename(provvisorio, arrivo);
    esito.copiati++;
  }
  return esito;
}

async function copiaFile({ file, pacchetti }: DaCopiare, cartella: string) {
  return {
    file: await copiaNuovi(file.map((f) => ({ origine: path.join(cartellaFile(), path.basename(f.percorso)), nome: f.percorso })), path.join(cartella, "file")),
    scorm: await copiaNuovi(pacchetti.map((p) => ({ origine: path.resolve(radiceProgetto(), p.cartella), nome: p.id })), path.join(cartella, "scorm")),
  };
}

export async function backupNotturno(_dati: DatiBackup, db: Db, opzioni: { cartella?: string; adesso?: Date } = {}) {
  const adesso = opzioni.adesso ?? new Date();
  const richiesta = path.resolve(opzioni.cartella ?? cartellaBackup());
  let parziale: string | undefined;
  try {
    const sorgente = origine(db);
    const cartella = await preparaCartella(richiesta);

    // Si scrive un file temporaneo e lo si rinomina solo a scrittura completata:
    // nella cartella non resta mai un backup a metà.
    const file = `aula-${adesso.toISOString().replace(/[:.]/g, "-")}.json.gz`;
    parziale = path.join(cartella, `${file}.parziale`);
    const righe: Record<string, number> = {};
    const impronta = createHash("sha256");
    let byte = 0;
    const handle = await open(parziale, "wx", 0o600);
    let daCopiare: DaCopiare;
    try {
      daCopiare = await db.transazione(async (tx) => {
        await tx.esegui("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY");
        await pipeline(Readable.from(esporta(tx, { formato: FORMATO_BACKUP, creatoIl: adesso.toISOString(), origine: sorgente }, righe)), createGzip(), async (pezzi) => {
          for await (const pezzo of pezzi as AsyncIterable<Buffer>) {
            impronta.update(pezzo);
            byte += pezzo.length;
            await handle.writeFile(pezzo);
          }
        });
        return {
          file: await tx.query<{ percorso: string }>("SELECT percorso FROM file_caricati"),
          pacchetti: await tx.query<{ id: string; cartella: string }>("SELECT id, cartella FROM pacchetti_scorm"),
        };
      });
      await handle.sync();
    } finally {
      await handle.close();
    }
    const sha256 = impronta.digest("hex");
    const copie = await copiaFile(daCopiare, cartella);
    await rename(parziale, path.join(cartella, file));
    parziale = undefined;

    const mancanti = copie.file.mancanti.length + copie.scorm.mancanti.length;
    const esito = { esito: mancanti > 0 ? "incompleto" : "riuscito", cartella, file, byte, sha256, righe, copie };
    await db.query("INSERT INTO audit_log (attore, azione, dettagli) VALUES ('worker', 'backup_notturno', $1::jsonb)", [
      JSON.stringify(esito),
    ]);
    console.error(`[worker] backup ${file}: ${byte} byte, sha256 ${sha256}${mancanti > 0 ? `; ATTENZIONE: ${mancanti} file citati dal database non ci sono` : ""}`);
    return esito;
  } catch (errore) {
    if (parziale) await rm(parziale, { force: true });
    const messaggio = errore instanceof Error ? errore.message : String(errore);
    await db
      .query("INSERT INTO audit_log (attore, azione, dettagli) VALUES ('worker', 'backup_notturno', $1::jsonb)", [
        JSON.stringify({ esito: "fallito", cartella: richiesta, errore: messaggio }),
      ])
      .catch((e: unknown) => console.error("[worker] backup: esito non registrato in audit_log:", e instanceof Error ? e.message : e));
    throw errore; // pg-boss riprova (vedi `tentativi` in code.ts)
  }
}

// --- Ripristino ------------------------------------------------------------------

/** Righe di un file compresso. Non `readline`: va a capo anche su U+2028, che nei testi può esserci. */
async function* righeDi(file: string): AsyncGenerator<string> {
  const testo = createGunzip();
  // Un errore di lettura chiude `testo` e arriva al ciclo qui sotto.
  pipeline(createReadStream(file), testo).catch(() => {});
  let resto = "";
  for await (const pezzo of testo.setEncoding("utf8") as AsyncIterable<string>) {
    const righe = (resto + pezzo).split("\n");
    resto = righe.pop()!;
    yield* righe;
  }
  if (resto) yield resto;
}

/** Legge un backup un blocco alla volta: prima la testata, poi le tabelle, infine sequenze e totali. */
export async function* leggiBackup(file: string): AsyncGenerator<VoceBackup> {
  let prima = true;
  let ultima: Partial<Testata & Blocco & Coda> | undefined;
  for await (const riga of righeDi(file)) {
    ultima = JSON.parse(riga) as Partial<Testata & Blocco & Coda>;
    if (prima && ultima.formato !== FORMATO_BACKUP) throw new Error(`Il file non è un backup di Aula nel formato ${FORMATO_BACKUP}`);
    prima = false;
    yield (ultima.tabella ? { ...ultima, testo: riga } : ultima) as VoceBackup;
  }
  if (!ultima?.totali) throw new Error("Il file di backup è incompleto: manca la parte finale");
}

/**
 * Ripristina un backup in un database preparato con le stesse migrazioni e
 * senza dati (ad esempio `creaDbDemo({ datiDemo: false })` o un PostgreSQL
 * nuovo dopo `npm run db:prepara` senza dati demo). Restituisce le righe per tabella.
 * Se qualcosa non torna il database resta vuoto.
 */
export async function ripristinaBackup(file: string, db: Db): Promise<Record<string, number>> {
  const voci = leggiBackup(file);
  const { migrazioni } = (await voci.next()).value as Testata;
  const applicate = (await db.query<{ nome: string }>("SELECT nome FROM schema_migrazioni ORDER BY nome")).map((m) => m.nome);
  if (applicate.join() !== migrazioni.join()) {
    throw new Error(`Migrazioni diverse: backup [${migrazioni.join(", ")}], database [${applicate.join(", ")}]`);
  }
  const tabelle = await db.query<{ nome: string }>(
    `SELECT c.relname AS nome FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relkind = 'r' AND c.relname <> 'schema_migrazioni'`,
  );
  for (const { nome } of tabelle) {
    const [{ n }] = (await db.query<{ n: number }>(`SELECT count(*)::int AS n FROM ${identificatore(nome)}`)) as [{ n: number }];
    if (n > 0) throw new Error(`La tabella ${nome} non è vuota: il ripristino si fa solo su un database senza dati`);
  }
  return db.transazione(async (tx) => {
    // Alcune tabelle si riferiscono a vicenda (corsi, file caricati, layout degli
    // attestati): nessun ordine andrebbe bene. Le chiavi esterne si controllano
    // tutte alla fine, dentro la stessa transazione.
    const chiavi = await tx.query<{ tabella: string; vincolo: string }>(
      `SELECT f.relname AS tabella, c.conname AS vincolo FROM pg_constraint c
         JOIN pg_class f ON f.oid = c.conrelid JOIN pg_namespace n ON n.oid = f.relnamespace
        WHERE c.contype = 'f' AND n.nspname = 'public' AND NOT c.condeferrable`,
    );
    // I trigger all'inserimento creerebbero righe che il backup contiene già (gli
    // utenti di allievi e docenti). Quelli che proteggono le registrazioni restano attivi.
    const automatismi = await tx.query<{ tabella: string; nome: string }>(
      `SELECT c.relname AS tabella, t.tgname AS nome FROM pg_trigger t
         JOIN pg_class c ON c.oid = t.tgrelid JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'public' AND NOT t.tgisinternal AND (t.tgtype & 4) <> 0`,
    );
    for (const { tabella, vincolo } of chiavi) await tx.esegui(`ALTER TABLE ${identificatore(tabella)} ALTER CONSTRAINT ${nomeSicuro(vincolo)} DEFERRABLE INITIALLY DEFERRED`);
    for (const { tabella, nome } of automatismi) await tx.esegui(`ALTER TABLE ${identificatore(tabella)} DISABLE TRIGGER ${nomeSicuro(nome)}`);

    const righe: Record<string, number> = {};
    let coda: Coda | undefined;
    for await (const voce of voci) {
      if ("totali" in voce) coda = voce;
      if (!("tabella" in voce) || voce.tabella === "schema_migrazioni") continue;
      await tx.query(
        `INSERT INTO ${identificatore(voce.tabella)} SELECT * FROM json_populate_recordset(NULL::${identificatore(voce.tabella)}, $1::json -> 'righe')`,
        [voce.testo],
      );
      righe[voce.tabella] = (righe[voce.tabella] ?? 0) + voce.righe.length;
    }
    const { schema_migrazioni: _migrazioni, ...totali } = coda!.totali;
    for (const [nome, attese] of Object.entries(totali)) {
      righe[nome] ??= 0;
      if (righe[nome] !== attese) throw new Error(`Backup rovinato: ${nome} ha ${righe[nome]} righe invece di ${attese}`);
    }

    await tx.esegui("SET CONSTRAINTS ALL IMMEDIATE"); // qui falliscono i riferimenti mancanti
    for (const { tabella, nome } of automatismi) await tx.esegui(`ALTER TABLE ${identificatore(tabella)} ENABLE TRIGGER ${nomeSicuro(nome)}`);
    for (const { tabella, vincolo } of chiavi) await tx.esegui(`ALTER TABLE ${identificatore(tabella)} ALTER CONSTRAINT ${nomeSicuro(vincolo)} NOT DEFERRABLE`);

    for (const [nome, { valore, usata }] of Object.entries(coda!.sequenze)) {
      await tx.query("SELECT setval($1::regclass, $2::bigint, $3)", [identificatore(nome), valore, usata]);
    }
    return righe;
  });
}

/**
 * Dopo il ripristino i pacchetti SCORM stanno dove dice CARTELLA_SCORM, che può
 * essere diversa da quella della macchina di prima: si aggiorna il percorso salvato.
 */
export async function riallineaPacchetti(db: Db): Promise<number> {
  const pacchetti = await db.query<{ id: string }>("SELECT id FROM pacchetti_scorm");
  for (const { id } of pacchetti) await db.query("UPDATE pacchetti_scorm SET cartella = $2 WHERE id = $1", [id, percorsoPacchetto(path.join(cartellaPacchetti(), id))]);
  return pacchetti.length;
}
