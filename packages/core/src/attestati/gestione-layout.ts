// Archivio dei layout degli attestati. Quelli senza corso sono della piattaforma e li
// gestisce l'amministratore; gli altri sono personalizzati per un corso.
// Chi chiama ha già verificato che l'utente può modificare il layout o il corso.
import type { Db } from "../../../db/src/client.ts";
import { ErroreUtente } from "../identita/utenti.ts";
import { registraAudit } from "../registro.ts";
import { contenutiMancanti, immaginiUsate, validaDisegno, type Disegno } from "./layout.ts";

export type Layout = { id: string; corso_id: string | null; nome: string; disegno: Disegno; predefinito: boolean; principale: boolean; corsi: number };
/** Copia conservata nell'attestato: i campi hanno già il loro valore. */
export type LayoutEmesso = { nome: string; disegno: Disegno };

// `corsi`: quanti corsi lo hanno scelto in modo esplicito.
const CAMPI = `l.id, l.corso_id, l.nome, l.disegno, l.predefinito, l.principale,
  (SELECT count(*)::int FROM corsi c WHERE c.layout_id = l.id) AS corsi`;

export async function leggiLayout(id: string, db: Db): Promise<Layout | null> {
  const [layout] = await db.query<Layout>(`SELECT ${CAMPI} FROM layout_attestati l WHERE l.id = $1`, [id]);
  return layout ?? null;
}

export const layoutPiattaforma = (db: Db): Promise<Layout[]> =>
  db.query<Layout>(`SELECT ${CAMPI} FROM layout_attestati l WHERE l.corso_id IS NULL ORDER BY l.principale DESC, l.predefinito DESC, l.nome, l.id`);

/** Layout che il corso può usare: i suoi, quelli di default e quello già scelto, anche se non è più di default. */
export const layoutPerCorso = (corsoId: string, db: Db): Promise<Layout[]> =>
  db.query<Layout>(
    `SELECT ${CAMPI} FROM layout_attestati l
      WHERE l.corso_id = $1 OR l.predefinito OR l.id = (SELECT layout_id FROM corsi WHERE id = $1)
      ORDER BY (l.corso_id IS NULL), l.principale DESC, l.nome, l.id`,
    [corsoId],
  );

/** Layout con cui si emettono gli attestati del corso: `scelto` se l'ha indicato il corso, altrimenti il principale. Nullo = aspetto classico. */
export async function layoutDelCorso(corsoId: string, db: Db): Promise<{ id: string; nome: string; disegno: Disegno; scelto: boolean } | null> {
  const [layout] = await db.query<{ id: string; nome: string; disegno: Disegno; scelto: boolean }>(
    `SELECT l.id, l.nome, l.disegno, c.layout_id IS NOT NULL AS scelto
       FROM corsi c JOIN layout_attestati l ON l.id = c.layout_id OR (c.layout_id IS NULL AND l.principale) WHERE c.id = $1`,
    [corsoId],
  );
  return layout ?? null;
}

// --- Modifica -----------------------------------------------------------------------

function controlla(nome: string, disegno: unknown): { nome: string; disegno: Disegno } {
  const pulito = nome.trim().slice(0, 120);
  if (!pulito) throw new ErroreUtente("Dai un nome al layout.");
  try {
    return { nome: pulito, disegno: validaDisegno(disegno) };
  } catch (e) {
    throw new ErroreUtente(e instanceof Error ? e.message : String(e));
  }
}

function pretendiCompleto(disegno: Disegno, perche: string): void {
  const mancanti = contenutiMancanti(disegno);
  if (mancanti.length > 0) throw new ErroreUtente(`${perche} Aggiungi: ${mancanti.join(", ")}.`);
}

/** Le immagini devono essere loghi della piattaforma o del corso, oppure già presenti nel layout da cui si parte. */
async function controllaImmagini(tx: Db, disegno: Disegno, corsoId: string | null, giaPresenti: readonly string[]): Promise<void> {
  const daVerificare = immaginiUsate(disegno).filter((f) => !giaPresenti.includes(f));
  if (daVerificare.length === 0) return;
  const trovati = await tx.query(
    "SELECT id FROM file_caricati WHERE id = ANY($1::uuid[]) AND uso = 'logo' AND (corso_id IS NULL OR corso_id = $2)",
    [daVerificare, corsoId],
  );
  if (trovati.length !== daVerificare.length) throw new ErroreUtente("Un'immagine non è disponibile: caricala di nuovo.");
}

/** Toglie dal database le immagini che né un layout né un attestato usano più. Restituisce i percorsi da cancellare dal disco. */
async function togliImmagini(tx: Db, id: readonly string[]): Promise<string[]> {
  const percorsi: string[] = [];
  for (const file of id) {
    const [tolto] = await tx.query<{ percorso: string }>(
      `DELETE FROM file_caricati WHERE id = $1 AND uso = 'logo'
          AND NOT EXISTS (SELECT 1 FROM layout_attestati WHERE disegno @> $2::jsonb)
          AND NOT EXISTS (SELECT 1 FROM attestati WHERE layout->'disegno' @> $2::jsonb) RETURNING percorso`,
      [file, JSON.stringify({ elementi: [{ fileId: file }] })],
    );
    if (tolto) percorsi.push(tolto.percorso);
  }
  return percorsi;
}

/** Nuovo layout. `origine`: layout da cui si parte, le cui immagini si possono riusare. */
export async function creaLayout(
  dati: { corsoId: string | null; nome: string; disegno: unknown; origine?: Layout | null },
  attore: string,
  db: Db,
): Promise<string> {
  const { nome, disegno } = controlla(dati.nome, dati.disegno);
  return db.transazione(async (tx) => {
    await controllaImmagini(tx, disegno, dati.corsoId, dati.origine ? immaginiUsate(dati.origine.disegno) : []);
    const [riga] = await tx.query<{ id: string }>(
      "INSERT INTO layout_attestati (corso_id, nome, disegno, creato_da) VALUES ($1, $2, $3::jsonb, $4) RETURNING id",
      [dati.corsoId, nome, JSON.stringify(disegno), attore],
    );
    await registraAudit(tx, attore, "crea_layout_attestato", { layoutId: riga!.id, corsoId: dati.corsoId, nome });
    return riga!.id;
  });
}

/**
 * Salva un layout. Se è in uso deve restare completo. Restituisce le immagini da
 * cancellare dal disco. Gli attestati già emessi hanno la loro copia e non cambiano.
 */
export async function salvaLayout(id: string, dati: { nome: string; disegno: unknown }, attore: string, db: Db): Promise<string[]> {
  const { nome, disegno } = controlla(dati.nome, dati.disegno);
  return db.transazione(async (tx) => {
    await tx.query("SELECT 1 FROM layout_attestati WHERE id = $1 FOR UPDATE", [id]);
    const attuale = await leggiLayout(id, tx);
    if (!attuale) throw new ErroreUtente("Layout non trovato.");
    if (attuale.predefinito || attuale.corsi > 0) pretendiCompleto(disegno, "Questo layout è in uso e non può perdere contenuti obbligatori.");
    const prima = immaginiUsate(attuale.disegno);
    await controllaImmagini(tx, disegno, attuale.corso_id, prima);
    await tx.query("UPDATE layout_attestati SET nome = $2, disegno = $3::jsonb, aggiornato_il = now() WHERE id = $1", [id, nome, JSON.stringify(disegno)]);
    await registraAudit(tx, attore, "modifica_layout_attestato", { layoutId: id, corsoId: attuale.corso_id, nome });
    const dopo = immaginiUsate(disegno);
    return togliImmagini(tx, prima.filter((f) => !dopo.includes(f)));
  });
}

export async function eliminaLayout(id: string, attore: string, db: Db): Promise<string[]> {
  return db.transazione(async (tx) => {
    await tx.query("SELECT 1 FROM layout_attestati WHERE id = $1 FOR UPDATE", [id]);
    const layout = await leggiLayout(id, tx);
    if (!layout) throw new ErroreUtente("Layout non trovato.");
    if (layout.predefinito) throw new ErroreUtente("È un layout di default: prima toglilo dai default.");
    if (layout.corsi > 0) {
      throw new ErroreUtente(layout.corso_id ? "Il corso lo sta usando: prima scegli un altro layout." : `Lo usano ancora dei corsi (${layout.corsi}): prima scegli per loro un altro layout.`);
    }
    await tx.query("DELETE FROM layout_attestati WHERE id = $1", [id]);
    await registraAudit(tx, attore, "elimina_layout_attestato", { layoutId: id, corsoId: layout.corso_id, nome: layout.nome });
    return togliImmagini(tx, immaginiUsate(layout.disegno));
  });
}

// --- Layout di default (amministratore) ------------------------------------------------

export type RuoloLayout = "bozza" | "predefinito" | "principale";

/**
 * Dichiara un layout della piattaforma di default, principale tra quelli di default, o
 * di nuovo in bozza. In bozza i corsi che lo hanno già scelto continuano a usarlo.
 */
export async function dichiaraLayout(id: string, ruolo: RuoloLayout, attore: string, db: Db): Promise<void> {
  await db.transazione(async (tx) => {
    await tx.query("SELECT 1 FROM layout_attestati WHERE id = $1 FOR UPDATE", [id]);
    const layout = await leggiLayout(id, tx);
    if (!layout || layout.corso_id !== null) throw new ErroreUtente("Layout non trovato.");
    if (ruolo !== "bozza") pretendiCompleto(layout.disegno, "Un layout di default deve avere tutti i contenuti obbligatori.");
    if (ruolo === "principale") await tx.query("UPDATE layout_attestati SET principale = false WHERE principale AND id <> $1", [id]);
    await tx.query("UPDATE layout_attestati SET predefinito = $2, principale = $3 WHERE id = $1", [id, ruolo !== "bozza", ruolo === "principale"]);
    await registraAudit(tx, attore, "dichiara_layout_attestato", { layoutId: id, nome: layout.nome, ruolo });
  });
}

// --- Scelta del corso --------------------------------------------------------------------

/** Layout usato dal corso; `null` = quello principale della piattaforma. */
export async function scegliLayoutCorso(corsoId: string, layoutId: string | null, attore: string, db: Db): Promise<void> {
  await db.transazione(async (tx) => {
    if (layoutId) {
      const layout = (await layoutPerCorso(corsoId, tx)).find((l) => l.id === layoutId);
      if (!layout) throw new ErroreUtente("Questo layout non è disponibile per il corso.");
      pretendiCompleto(layout.disegno, "A questo layout mancano dei contenuti obbligatori.");
    }
    const cambiati = await tx.query("UPDATE corsi SET layout_id = $2, aggiornato_il = now() WHERE id = $1 AND layout_id IS DISTINCT FROM $2 RETURNING id", [corsoId, layoutId]);
    if (cambiati.length > 0) await registraAudit(tx, attore, "scegli_layout_attestato", { corsoId, layoutId });
  });
}

/** Per un corso duplicato: stesso layout, con una copia propria se è personalizzato. */
export async function copiaLayoutCorso(origine: string, nuovoCorso: string, attore: string, tx: Db): Promise<void> {
  await tx.query("UPDATE corsi SET layout_id = (SELECT l.id FROM corsi c JOIN layout_attestati l ON l.id = c.layout_id WHERE c.id = $1 AND l.corso_id IS NULL) WHERE id = $2", [
    origine, nuovoCorso,
  ]);
  const [copia] = await tx.query<{ id: string }>(
    `INSERT INTO layout_attestati (corso_id, nome, disegno, creato_da)
     SELECT $2, l.nome, l.disegno, $3 FROM corsi c JOIN layout_attestati l ON l.id = c.layout_id WHERE c.id = $1 AND l.corso_id = $1 RETURNING id`,
    [origine, nuovoCorso, attore],
  );
  if (copia) await tx.query("UPDATE corsi SET layout_id = $2 WHERE id = $1", [nuovoCorso, copia.id]);
}

/** Layout da conservare nell'attestato, con i campi compilati all'emissione. */
export async function layoutDaEmettere(corsoId: string, compilati: Readonly<Record<string, string>>, tx: Db): Promise<LayoutEmesso | null> {
  const layout = await layoutDelCorso(corsoId, tx);
  if (!layout) return null;
  const campi = layout.disegno.campi.map((c) => {
    if (c.compilazione === "fisso") return c;
    const valore = (Object.hasOwn(compilati, c.chiave) ? compilati[c.chiave]! : c.valore).trim().slice(0, 300);
    if (c.obbligatorio && !valore) throw new ErroreUtente(`Compila il campo "${c.etichetta}".`);
    return { ...c, valore };
  });
  return { nome: layout.nome, disegno: { ...layout.disegno, campi } };
}
