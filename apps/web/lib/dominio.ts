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
export { allieviInattivi, statoAllievo, type StatoAllievo, type StatoIscrizione } from "../../../packages/core/src/formazione/consultazioni.ts";
export {
  AllievoNonIscrittoError,
  generaReportFrequenza,
  totaliReport,
  type RigaReportFrequenza,
} from "../../../packages/core/src/frequenza/report.ts";
export * from "../../../packages/core/src/identita/utenti.ts";
export { avvisiFrequenza, regoleRegione, type Avviso, type Regione } from "../../../packages/core/src/regioni/index.ts";
export * from "../../../packages/core/src/registro.ts";
export { estraiCmi, salvaCommitScorm, TentativoNonTrovatoError } from "../../../packages/core/src/scorm/commit.ts";
export { generaPacchettoScorm, type PaginaScorm } from "../../../packages/core/src/scorm/genera.ts";
export { importaPacchettoScorm } from "../../../packages/core/src/scorm/importa.ts";
export { percorsoSicuro, type ScoScorm } from "../../../packages/core/src/scorm/manifest.ts";
export { costruisciPromptTutor } from "../../../packages/core/src/tutor/prompt.ts";
export * from "../../../packages/core/src/vendite/catalogo.ts";
export * from "../../../packages/core/src/vendite/ordini.ts";
export * from "../../../packages/core/src/vendite/stripe.ts";
