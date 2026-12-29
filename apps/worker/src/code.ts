// Code dei job e loro pianificazione. Un nome per coda, uguale al file del job.
import type { Db } from "../../../packages/db/src/client.ts";
import { backupNotturno, type DatiBackup } from "./jobs/backup-notturno.ts";
import { chiudiSessioneLive, type DatiChiusura } from "./jobs/chiudi-sessione-live.ts";
import { generaReportFrequenzaJob, type DatiReport } from "./jobs/genera-report-frequenza.ts";
import { importaPacchettoScorm, type DatiImportazione } from "./jobs/importa-pacchetto-scorm.ts";
import { inviaPosta } from "./jobs/invia-posta.ts";
import { sollecitaInattivi, type DatiSolleciti } from "./jobs/sollecita-inattivi.ts";

type Job<D> = {
  esegui: (dati: D, db: Db) => Promise<unknown>;
  /** Cron (5 campi, ora italiana). Assente: solo su richiesta. */
  pianificazione?: string;
  tentativi: number;
};

export const JOB = {
  "importa-pacchetto-scorm": { esegui: importaPacchettoScorm, tentativi: 0 } satisfies Job<DatiImportazione>,
  "chiudi-sessione-live": { esegui: chiudiSessioneLive, pianificazione: "*/15 * * * *", tentativi: 2 } satisfies Job<DatiChiusura>,
  "genera-report-frequenza": { esegui: generaReportFrequenzaJob, pianificazione: "30 1 * * *", tentativi: 2 } satisfies Job<DatiReport>,
  "sollecita-inattivi": { esegui: sollecitaInattivi, pianificazione: "0 9 * * 1-5", tentativi: 1 } satisfies Job<DatiSolleciti>,
  // Nessun tentativo di pg-boss: la coda della posta riprova da sola al minuto dopo.
  "invia-posta": { esegui: inviaPosta, pianificazione: "* * * * *", tentativi: 0 } satisfies Job<Record<string, unknown>>,
  // Alle 3:30, dopo i report delle 1:30, e fuori dall'ora che il cambio dell'ora
  // legale salta (marzo) o ripete (ottobre).
  "backup-notturno": { esegui: backupNotturno, pianificazione: "30 3 * * *", tentativi: 2 } satisfies Job<DatiBackup>,
};

export type NomeJob = keyof typeof JOB;

export function nomeJob(valore: string | undefined): NomeJob {
  if (valore && Object.hasOwn(JOB, valore)) return valore as NomeJob;
  throw new Error(`Job sconosciuto: ${valore ?? "(nessuno)"}. Job disponibili: ${Object.keys(JOB).join(", ")}`);
}
