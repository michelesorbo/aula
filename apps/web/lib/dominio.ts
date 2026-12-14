// Punto unico da cui l'app web importa il codice di packages/*.
export { getDb, type Db } from "../../../packages/db/src/client.ts";
export { radiceProgetto } from "../../../packages/db/src/percorsi.ts";
export { verificaChecksumWebhook } from "../../../packages/core/src/bbb/checksum.ts";
export { fineRiunioneBbb, leggiEventiWebhook, normalizzaEventoBbb } from "../../../packages/core/src/bbb/eventi.ts";
export { statoAllievo, type StatoAllievo, type StatoIscrizione } from "../../../packages/core/src/formazione/consultazioni.ts";
export {
  AllievoNonIscrittoError,
  generaReportFrequenza,
  totaliReport,
  type RigaReportFrequenza,
} from "../../../packages/core/src/frequenza/report.ts";
export { avvisiFrequenza, regoleRegione, type Avviso } from "../../../packages/core/src/regioni/index.ts";
export { estraiCmi, salvaCommitScorm, TentativoNonTrovatoError } from "../../../packages/core/src/scorm/commit.ts";
export { percorsoSicuro, type ScoScorm } from "../../../packages/core/src/scorm/manifest.ts";
export { costruisciPromptTutor } from "../../../packages/core/src/tutor/prompt.ts";
