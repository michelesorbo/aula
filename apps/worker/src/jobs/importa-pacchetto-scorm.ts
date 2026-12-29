// Job: importa un pacchetto SCORM. La logica è in packages/core, condivisa con
// il caricamento dal browser (apps/web/app/api/scorm/importa).
import { importaPacchettoScorm as importa, type DatiImportazione } from "../../../../packages/core/src/scorm/importa.ts";
import type { Db } from "../../../../packages/db/src/client.ts";

export type { DatiImportazione };

export async function importaPacchettoScorm(dati: DatiImportazione, db: Db) {
  const esito = await importa(dati, db);
  console.error(`[worker] pacchetto ${esito.pacchettoId}: SCORM ${esito.versione}, ${esito.sco} SCO, ${esito.file} file`);
  return esito;
}
