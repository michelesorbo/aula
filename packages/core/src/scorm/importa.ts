// Importazione di un pacchetto SCORM: caricato da un docente, ricevuto da un
// fornitore o creato dal generatore di Aula. Il pacchetto è input non fidato:
// limiti di dimensione, nomi dei file validati, ogni file scritto passa da
// `percorsoSicuro`. Usata dall'app web e dal job del worker.
import { rm } from "node:fs/promises";
import path from "node:path";
import type { Db } from "../../../db/src/client.ts";
import { radiceProgetto } from "../../../db/src/percorsi.ts";
import { registraAudit } from "../registro.ts";
import { estraiZip } from "./archivio.ts";
import { leggiManifest, percorsoSicuro } from "./manifest.ts";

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
  return path.resolve(radiceProgetto(), process.env.CARTELLA_SCORM || ".aula/scorm");
}

/** Percorso da salvare nel database: relativo alla radice del repository, se possibile. */
export function percorsoPacchetto(cartella: string): string {
  const relativo = path.relative(radiceProgetto(), cartella);
  return relativo.startsWith("..") || path.isAbsolute(relativo) ? cartella : relativo;
}

/** Cancella i file di un pacchetto. Solo dentro la cartella dei pacchetti: quelli demo, nel repository, restano. */
export async function cancellaCartellaPacchetto(cartella: string): Promise<void> {
  const percorso = path.resolve(radiceProgetto(), cartella);
  if (path.dirname(percorso) === cartellaPacchetti() && FORMATO_PACCHETTO.test(path.basename(percorso))) await rm(percorso, { recursive: true, force: true });
}

export async function importaPacchettoScorm(dati: DatiImportazione, db: Db) {
  if (!FORMATO_PACCHETTO.test(dati.pacchettoId)) throw new Error(`Codice pacchetto non valido: ${dati.pacchettoId}`);
  const [corso] = await db.query("SELECT 1 FROM corsi WHERE id = $1", [dati.corsoId]);
  if (!corso) throw new Error(`Corso ${dati.corsoId} non trovato`);
  // Prima di toccare il disco: se qualcosa va storto la cartella si cancella, e non deve essere quella di un altro.
  if ((await db.query("SELECT 1 FROM pacchetti_scorm WHERE id = $1", [dati.pacchettoId])).length > 0) throw new Error(`Il pacchetto ${dati.pacchettoId} esiste già`);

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

  const cartella = percorsoPacchetto(destinazione);
  try {
    await db.transazione(async (tx) => {
      await tx.query(
        `INSERT INTO pacchetti_scorm (id, corso_id, titolo, versione, sco, cartella)
         VALUES ($1, $2, $3, $4, $5::jsonb, $6)`,
        [dati.pacchettoId, dati.corsoId, manifest.titolo, manifest.versione, JSON.stringify(manifest.sco), cartella],
      );
      await registraAudit(tx, dati.attore ?? "worker", "importa_pacchetto_scorm", {
        pacchettoId: dati.pacchettoId,
        corsoId: dati.corsoId,
        versione: manifest.versione,
        file: file.length,
      });
    });
  } catch (errore) {
    await rm(destinazione, { recursive: true, force: true });
    throw errore;
  }
  return { pacchettoId: dati.pacchettoId, versione: manifest.versione, sco: manifest.sco.length, file: file.length };
}
