// Punto unico da cui l'app web importa il codice di packages/* sul server.
// I moduli che girano anche nel browser passano da lib/didattica.ts.
export { getDb, type Db } from "../../../packages/db/src/client.ts";
export { radiceProgetto } from "../../../packages/db/src/percorsi.ts";
export * from "../../../packages/core/src/attestati/attestati.ts";
export * from "../../../packages/core/src/attestati/gestione-layout.ts";
export { ingressoBbb } from "../../../packages/core/src/bbb/api.ts";
export { verificaChecksumWebhook } from "../../../packages/core/src/bbb/checksum.ts";
export { fineRiunioneBbb, leggiEventiWebhook, normalizzaEventoBbb } from "../../../packages/core/src/bbb/eventi.ts";
export * from "../../../packages/core/src/didattica/copertine.ts";
export * from "../../../packages/core/src/didattica/corsi.ts";
export * from "../../../packages/core/src/didattica/edizioni.ts";
export * from "../../../packages/core/src/didattica/progressi.ts";
export * from "../../../packages/core/src/didattica/quiz.ts";
export { registroEdizione, type RegistroEdizione, type SchedaRegistro } from "../../../packages/core/src/didattica/registro-edizione.ts";
export * from "../../../packages/core/src/didattica/scheda-corso.ts";
export * from "../../../packages/core/src/didattica/verifica-finale.ts";
export { cartellaFile } from "../../../packages/core/src/file-caricati.ts";
export { allieviInattivi, calendarioAsincrono, dataRiferimento, statoAllievo, type StatoAllievo, type StatoIscrizione } from "../../../packages/core/src/formazione/consultazioni.ts";
export {
  AllievoNonIscrittoError,
  generaReportFrequenza,
  minutiContati,
  totaliReport,
  type RigaReportFrequenza,
} from "../../../packages/core/src/frequenza/report.ts";
export { entroIlLimite } from "../../../packages/core/src/identita/limiti.ts";
export * from "../../../packages/core/src/identita/utenti.ts";
export { indirizzoDimostrativo, leggiConfigPosta, postaAttiva, riepilogoPosta } from "../../../packages/core/src/posta/coda.ts";
export { sollecitaAllievo } from "../../../packages/core/src/posta/solleciti.ts";
export { avvisiFrequenza, regoleRegione, scadenzaFruizione, type Avviso, type Regione, type RegoleRegione } from "../../../packages/core/src/regioni/index.ts";
export { avvisiQuotaFad, quotaFadEdizione, type OrePreviste } from "../../../packages/core/src/regioni/quote.ts";
export * from "../../../packages/core/src/registro.ts";
export { cmiPerAvvio, type VersioneScorm } from "../../../packages/core/src/scorm/avvio.ts";
export { estraiCmi, salvaCommitScorm, TentativoNonTrovatoError } from "../../../packages/core/src/scorm/commit.ts";
export { generaPacchettoScorm, type PaginaScorm } from "../../../packages/core/src/scorm/genera.ts";
export { cancellaCartellaPacchetto, importaPacchettoScorm } from "../../../packages/core/src/scorm/importa.ts";
export {
  AZIONI_VERIFICA, impostazioniVerifica, registraVerificaPresenza, secondiSenzaConferma, verificaAperta, type AzioneVerifica, type EsitoVerifica, type ImpostazioniVerifica,
} from "../../../packages/core/src/scorm/verifica-presenza.ts";
export { percorsoSicuro, type ScoScorm } from "../../../packages/core/src/scorm/manifest.ts";
export { costruisciPromptTutor } from "../../../packages/core/src/tutor/prompt.ts";
export * from "../../../packages/core/src/vendite/catalogo.ts";
export * from "../../../packages/core/src/vendite/fattura.ts";
export * from "../../../packages/core/src/vendite/ordini.ts";
export * from "../../../packages/core/src/vendite/recesso.ts";
export * from "../../../packages/core/src/vendite/stripe.ts";
export * from "../../../packages/core/src/vendite/termini.ts";
export * from "../../../packages/core/src/vendite/testi.ts";
