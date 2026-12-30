// Lettura ed estrazione di archivi zip non fidati (pacchetti SCORM).
// Difese: limiti di dimensione e di numero di file (zip bomb), nomi validati da
// yauzl (niente percorsi assoluti né ".."), e ogni file scritto passa da
// `percorsoSicuro`. I collegamenti simbolici non vengono mai creati.
import { createWriteStream } from "node:fs";
import { mkdir, stat } from "node:fs/promises";
import { dirname } from "node:path";
import { Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import yauzl from "yauzl";
import { percorsoSicuro } from "./manifest.ts";

export type LimitiArchivio = {
  dimensioneZip: number;
  dimensioneFile: number;
  dimensioneTotale: number;
  numeroFile: number;
};

export const LIMITI_PREDEFINITI: LimitiArchivio = {
  dimensioneZip: 500 * 1024 * 1024,
  dimensioneFile: 200 * 1024 * 1024,
  dimensioneTotale: 1024 * 1024 * 1024,
  numeroFile: 10_000,
};

async function apri(percorsoZip: string, limiti: LimitiArchivio) {
  const { size } = await stat(percorsoZip);
  if (size > limiti.dimensioneZip) throw new Error("Archivio troppo grande");
  return yauzl.openPromise(percorsoZip, { strictFileNames: true, validateEntrySizes: true });
}

/** Conta i byte che passano e interrompe oltre il limite (le dimensioni dichiarate nello zip possono mentire). */
function limitatore(massimo: number, rispetto: { letti: number; totale?: { letti: number; massimo: number } }) {
  return new Transform({
    transform(pezzo: Buffer, _codifica, fatto) {
      rispetto.letti += pezzo.length;
      if (rispetto.totale) rispetto.totale.letti += pezzo.length;
      if (rispetto.letti > massimo) return fatto(new Error("File troppo grande nell'archivio"));
      if (rispetto.totale && rispetto.totale.letti > rispetto.totale.massimo) {
        return fatto(new Error("Contenuto dell'archivio troppo grande"));
      }
      fatto(null, pezzo);
    },
  });
}

/** Legge un singolo file (nella radice dell'archivio) senza estrarre il resto. */
export async function leggiFileDaZip(
  percorsoZip: string,
  nome: string,
  dimensioneMassima: number,
  limiti: LimitiArchivio = LIMITI_PREDEFINITI,
): Promise<Buffer> {
  const zip = await apri(percorsoZip, limiti);
  try {
    let contati = 0;
    for await (const voce of zip.eachEntry()) {
      if (++contati > limiti.numeroFile) throw new Error("Troppi file nell'archivio");
      if (voce.fileName !== nome) continue;
      if (voce.uncompressedSize > dimensioneMassima) throw new Error(`${nome} troppo grande`);
      const pezzi: Buffer[] = [];
      const contatore = { letti: 0 };
      const flusso = (await zip.openReadStreamPromise(voce)).pipe(limitatore(dimensioneMassima, contatore));
      for await (const pezzo of flusso) pezzi.push(pezzo as Buffer);
      return Buffer.concat(pezzi);
    }
    throw new Error(`${nome} non trovato nella radice del pacchetto`);
  } finally {
    zip.close();
  }
}

/** Estrae l'archivio in `cartellaDestinazione`. Restituisce l'elenco dei file scritti. */
export async function estraiZip(
  percorsoZip: string,
  cartellaDestinazione: string,
  limiti: LimitiArchivio = LIMITI_PREDEFINITI,
): Promise<string[]> {
  const zip = await apri(percorsoZip, limiti);
  const scritti: string[] = [];
  const totale = { letti: 0, massimo: limiti.dimensioneTotale };
  // Contano anche le cartelle: un archivio può averne milioni senza un solo file.
  let voci = 0;
  try {
    for await (const voce of zip.eachEntry()) {
      if (++voci > limiti.numeroFile) throw new Error("Troppi file nell'archivio");
      const destinazione = percorsoSicuro(cartellaDestinazione, voce.fileName);
      if (voce.fileName.endsWith("/")) {
        await mkdir(destinazione, { recursive: true });
        continue;
      }
      // Bit "symlink" negli attributi Unix: i collegamenti non vengono estratti.
      if (((voce.externalFileAttributes >>> 16) & 0o170000) === 0o120000) {
        throw new Error(`Collegamento simbolico non ammesso: ${voce.fileName}`);
      }
      if (voce.uncompressedSize > limiti.dimensioneFile) throw new Error(`File troppo grande: ${voce.fileName}`);
      await mkdir(dirname(destinazione), { recursive: true });
      await pipeline(
        await zip.openReadStreamPromise(voce),
        limitatore(limiti.dimensioneFile, { letti: 0, totale }),
        createWriteStream(destinazione, { flags: "wx", mode: 0o644 }),
      );
      scritti.push(voce.fileName);
    }
  } finally {
    zip.close();
  }
  return scritti;
}
