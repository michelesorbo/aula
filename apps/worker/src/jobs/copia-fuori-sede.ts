// Copia fuori sede del backup notturno, cifrata, con restic (https://restic.net).
// Il backup sta sulla stessa macchina dell'app: se la macchina si perde, resta
// solo questa copia. Senza RESTIC_REPOSITORY il job non fa nulla.
//
// Ogni copia contiene l'ultimo file di dati e le cartelle `file/` e `scorm/`,
// cioè tutto ciò che serve a ripristinare Aula. restic non rispedisce ciò che è
// già nell'archivio. Aula non elimina mai le copie vecchie e non crea l'archivio:
// un indirizzo sbagliato deve dare errore, non un archivio nuovo e vuoto.
//
// L'esito (riuscita, fallita) va in `audit_log` e si legge in Impostazioni.
import { spawn } from "node:child_process";
import { readdir } from "node:fs/promises";
import path from "node:path";
import type { Db } from "../../../../packages/db/src/client.ts";
import { cartellaBackup } from "./backup-notturno.ts";

const FILE_DATI = /^aula-[0-9TZ-]+\.json\.gz$/;
export const ETICHETTE = ["--host", "aula", "--tag", "aula"];

// restic riceve solo le variabili che gli servono, non quelle del database o della posta.
const VARIABILI = /^(RESTIC_|AWS_|B2_|AZURE_|GOOGLE_|(PATH|HOME|TMPDIR|HTTPS_PROXY|NO_PROXY)$)/;

const MOTIVI: Record<number, string> = {
  3: "alcuni file non si leggono: la copia è incompleta",
  10: "l'archivio non esiste: va creato una volta con `restic init` (vedi docs/INSTALLAZIONE.md)",
  11: "l'archivio è occupato da un'altra operazione",
  12: "la password dell'archivio è sbagliata",
};

/** Le credenziali scritte in un indirizzo non devono finire nei registri. */
const senzaCredenziali = (testo: string) => testo.replace(/\/\/[^/@\s]+@/g, "//…@");

/** Esegue restic e restituisce l'ultima riga scritta; se fallisce lancia un errore che dice perché. */
export function restic(argomenti: readonly string[], cartella: string): Promise<string> {
  return new Promise((risolvi, rifiuta) => {
    const ambiente = Object.fromEntries(Object.entries(process.env).filter(([nome, valore]) => VARIABILI.test(nome) && valore)) as NodeJS.ProcessEnv;
    const processo = spawn("restic", argomenti, { cwd: cartella, env: ambiente, stdio: ["ignore", "pipe", "pipe"] });
    let uscita = "";
    let errori = "";
    // Con `--json` restic racconta anche l'avanzamento: basta la fine.
    processo.stdout.setEncoding("utf8").on("data", (pezzo: string) => (uscita = (uscita + pezzo).slice(-20_000)));
    processo.stderr.setEncoding("utf8").on("data", (pezzo: string) => (errori = (errori + pezzo).slice(-2_000)));
    processo.on("error", (errore: NodeJS.ErrnoException) => rifiuta(errore.code === "ENOENT" ? new Error("restic non è installato") : errore));
    processo.on("close", (codice) => {
      if (codice === 0) return risolvi(uscita.trimEnd().split("\n").at(-1) ?? "");
      const motivo = MOTIVI[codice ?? -1] ?? (errori.trim().split("\n").at(-1) || "errore senza spiegazione");
      rifiuta(new Error(`restic ${argomenti[0]}: ${senzaCredenziali(motivo)} (codice ${codice})`));
    });
  });
}

/** Nome dell'ultimo file di dati nella cartella dei backup: i nomi sono in ordine di data. */
export async function ultimoBackup(cartella: string): Promise<string> {
  const file = (await readdir(cartella).catch(() => [])).filter((nome) => FILE_DATI.test(nome)).sort().at(-1);
  if (!file) throw new Error(`Nessun backup in ${cartella}`);
  return file;
}

export async function copiaFuoriSede(_dati: Record<string, never>, db: Db, opzioni: { cartella?: string } = {}) {
  if (!process.env.RESTIC_REPOSITORY) return { esito: "non configurata" };
  const registra = (dettagli: object) =>
    db.query("INSERT INTO audit_log (attore, azione, dettagli) VALUES ('worker', 'copia_fuori_sede', $1::jsonb)", [JSON.stringify(dettagli)]);
  try {
    const cartella = path.resolve(opzioni.cartella ?? cartellaBackup());
    const file = await ultimoBackup(cartella);
    // Percorsi relativi: nella copia non resta traccia di dov'era la cartella.
    // Il nome del file cambia ogni notte, quindi la copia precedente si cerca per etichetta.
    const riepilogo = await restic(["backup", "--json", ...ETICHETTE, "--group-by", "host,tags", file, "file", "scorm"], cartella);
    await restic(["check"], cartella);
    const { snapshot_id, data_added_packed, total_bytes_processed } = JSON.parse(riepilogo) as { snapshot_id: string; data_added_packed: number; total_bytes_processed: number };
    const esito = { esito: "riuscita", file, copia: snapshot_id.slice(0, 8), byte: total_bytes_processed, byteSpediti: data_added_packed };
    await registra(esito);
    return esito;
  } catch (errore) {
    const messaggio = errore instanceof Error ? errore.message : String(errore);
    await registra({ esito: "fallita", errore: messaggio }).catch((e: unknown) => console.error("[worker] copia: esito non registrato in audit_log:", e instanceof Error ? e.message : e));
    throw errore; // pg-boss riprova (vedi `tentativi` in code.ts)
  }
}
