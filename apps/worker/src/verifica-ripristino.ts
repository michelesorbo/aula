// Verifica che un backup si ripristini davvero: lo carica in un database vuoto,
// lo rilegge e confronta ogni riga con quelle del file. Poi controlla che i file
// caricati e i pacchetti SCORM citati dal database ci siano, interi.
import { createHash } from "node:crypto";
import { stat } from "node:fs/promises";
import path from "node:path";
import type { Db } from "../../../packages/db/src/client.ts";
import { leggiBackup, leggiDatabase, ripristinaBackup, type VoceBackup } from "./jobs/backup-notturno.ts";

export type EsitoVerifica = {
  esito: "riuscita" | "fallita";
  file: string;
  creatoIl: string;
  righe: number;
  tabelle: number;
  fileCaricati: number;
  pacchetti: number;
  problemi: string[];
};

type Contenuto = { creatoIl: string; impronte: Map<string, bigint>; sequenze: string };

/** Impronta di ogni tabella, uguale qualunque sia l'ordine delle righe. */
async function riassumi(voci: AsyncIterable<VoceBackup>): Promise<Contenuto> {
  const contenuto: Contenuto = { creatoIl: "", impronte: new Map(), sequenze: "" };
  for await (const voce of voci) {
    if ("formato" in voce) contenuto.creatoIl = voce.creatoIl;
    else if ("sequenze" in voce) contenuto.sequenze = JSON.stringify(voce.sequenze);
    else if (voce.tabella !== "schema_migrazioni") {
      let somma = contenuto.impronte.get(voce.tabella) ?? 0n;
      for (const riga of voce.righe) somma += BigInt(`0x${createHash("sha256").update(JSON.stringify(riga)).digest("hex")}`);
      contenuto.impronte.set(voce.tabella, somma);
    }
  }
  return contenuto;
}

/** `vuoto` è un database con le migrazioni e senza dati: alla fine contiene il backup. */
export async function verificaRipristino(file: string, vuoto: Db): Promise<EsitoVerifica> {
  const problemi: string[] = [];
  const righe = await ripristinaBackup(file, vuoto);

  const atteso = await riassumi(leggiBackup(file));
  const trovato = await vuoto.transazione((tx) => riassumi(leggiDatabase(tx)));
  for (const tabella of new Set([...atteso.impronte.keys(), ...trovato.impronte.keys()])) {
    if (atteso.impronte.get(tabella) !== trovato.impronte.get(tabella)) problemi.push(`tabella ${tabella}: il contenuto non corrisponde`);
  }
  if (atteso.sequenze !== trovato.sequenze) problemi.push("i numeratori non corrispondono");

  const cartella = path.dirname(file);
  const caricati = await vuoto.query<{ percorso: string; dimensione: number }>("SELECT percorso, dimensione FROM file_caricati ORDER BY id");
  for (const { percorso, dimensione } of caricati) {
    const trovata = await stat(path.join(cartella, "file", path.basename(percorso))).then((s) => s.size, () => null);
    if (trovata === null) problemi.push(`file ${percorso}: manca`);
    else if (trovata !== dimensione) problemi.push(`file ${percorso}: ${trovata} byte invece di ${dimensione}`);
  }
  const pacchetti = await vuoto.query<{ id: string }>("SELECT id FROM pacchetti_scorm ORDER BY id");
  for (const { id } of pacchetti) {
    if (!(await stat(path.join(cartella, "scorm", id, "imsmanifest.xml")).then((s) => s.isFile(), () => false))) problemi.push(`pacchetto SCORM ${id}: manca`);
  }

  return {
    esito: problemi.length === 0 ? "riuscita" : "fallita",
    file: path.basename(file),
    creatoIl: atteso.creatoIl,
    righe: Object.values(righe).reduce((s, n) => s + n, 0),
    tabelle: Object.keys(righe).length,
    fileCaricati: caricati.length,
    pacchetti: pacchetti.length,
    problemi,
  };
}
