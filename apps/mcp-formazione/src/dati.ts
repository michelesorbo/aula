// Dati del server "formazione". TUTTI INVENTATI: sono i dati demo di
// packages/db/seed/dati-demo.sql (codici e nomi di STRUTTURA.md), letti dal
// database. Nessun collegamento a Moodle né alla piattaforma in produzione.
//
// Senza DATABASE_URL il server usa il database demo in memoria: ogni avvio
// riparte dalla fotografia dei dati alla data di riferimento (9 dicembre 2026).
export {
  allieviInattivi,
  dataRiferimento,
  elencaCorsi,
  giorniDa,
  MAX_RISULTATI,
  statoAllievo,
  type AllievoInattivo,
  type CorsoConEdizioni,
  type StatoAllievo,
  type TipoCorso,
} from "../../../packages/core/src/formazione/consultazioni.ts";
export { generaReportFrequenza, totaliReport } from "../../../packages/core/src/frequenza/report.ts";
export type { Regione } from "../../../packages/core/src/regioni/tipi.ts";

/** Formati degli identificativi: i parametri li sceglie il modello, si validano sempre. */
export const FORMATO_ALLIEVO = /^ALL-\d{4,8}$/;
export const FORMATO_EDIZIONE = /^EDZ-[A-Z0-9-]{1,40}$/;
