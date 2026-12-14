// Job: importa un pacchetto SCORM caricato da un docente o ricevuto da un
// fornitore. Il pacchetto è input non fidato: limiti di dimensione, nomi dei
// file validati, ogni file scritto passa da `percorsoSicuro`.
import { rm } from "node:fs/promises";
import path from "node:path";
import { estraiZip } from "../../../../packages/core/src/scorm/archivio.ts";
import { leggiManifest, percorsoSicuro } from "../../../../packages/core/src/scorm/manifest.ts";
import type { Db } from "../../../../packages/db/src/client.ts";
import { radiceProgetto } from "../../../../packages/db/src/percorsi.ts";

export type DatiImportazione = {
  pacchettoId: string;
  corsoId: string;
  percorsoZip: string;
  /** Cartella che conterrà le cartelle dei pacchetti. Predefinita: CARTELLA_SCORM o .aula/scorm. */
  cartellaDestinazione?: string;
  attore?: string;
};

export const FORMATO_PACCHETTO = /^PKG-[A-Z0-9-]{1,40}$/;

export function cartellaPacchetti(): string {
  return path.resolve(radiceProgetto(), process.env.CARTELLA_SCORM ?? ".aula/scorm");
}

export async function importaPacchettoScorm(dati: DatiImportazione, db: Db) {
  if (!FORMATO_PACCHETTO.test(dati.pacchettoId)) throw new Error(`Codice pacchetto non valido: ${dati.pacchettoId}`);
  const [corso] = await db.query("SELECT 1 FROM corsi WHERE id = $1", [dati.corsoId]);
  if (!corso) throw new Error(`Corso ${dati.corsoId} non trovato`);

  // Prima si legge il manifest: se il pacchetto non è valido non si scrive nulla.
  const manifest = await leggiManifest(dati.percorsoZip);
  const destinazione = percorsoSicuro(dati.cartellaDestinazione ?? cartellaPacchetti(), dati.pacchettoId);

  let file: string[];
  try {
    file = await estraiZip(dati.percorsoZip, destinazione);
  } catch (errore) {
    await rm(destinazione, { recursive: true, force: true });
    throw errore;
  }

  // Nel database il percorso è relativo alla radice del repository, se possibile.
  const relativo = path.relative(radiceProgetto(), destinazione);
  const cartella = relativo.startsWith("..") || path.isAbsolute(relativo) ? destinazione : relativo;

  await db.transazione(async (tx) => {
    await tx.query(
      `INSERT INTO pacchetti_scorm (id, corso_id, titolo, versione, sco, cartella)
       VALUES ($1, $2, $3, $4, $5::jsonb, $6)`,
      [dati.pacchettoId, dati.corsoId, manifest.titolo, manifest.versione, JSON.stringify(manifest.sco), cartella],
    );
    await tx.query("INSERT INTO audit_log (attore, azione, dettagli) VALUES ($1, 'importa_pacchetto_scorm', $2::jsonb)", [
      dati.attore ?? "worker",
      JSON.stringify({ pacchettoId: dati.pacchettoId, corsoId: dati.corsoId, versione: manifest.versione, file: file.length }),
    ]);
  });

  console.error(`[worker] pacchetto ${dati.pacchettoId}: SCORM ${manifest.versione}, ${manifest.sco.length} SCO, ${file.length} file`);
  return { pacchettoId: dati.pacchettoId, versione: manifest.versione, sco: manifest.sco.length, file: file.length };
}
