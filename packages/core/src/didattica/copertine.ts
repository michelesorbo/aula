// Immagine di copertina dei corsi. I file stanno in `file_caricati` con uso 'copertina'.
// Chi chiama ha già verificato che l'utente può modificare il corso.
import type { Db } from "../../../db/src/client.ts";
import { ErroreUtente } from "../identita/utenti.ts";
import { registraAudit } from "../registro.ts";

/** Tipo dell'immagine letto dai primi byte, non dal nome del file. Nullo se non è un formato ammesso. */
export function tipoImmagine(inizio: Uint8Array): "image/png" | "image/jpeg" | "image/webp" | null {
  const firma = (da: number, byte: number[]) => byte.every((b, i) => inizio[da + i] === b);
  if (firma(0, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "image/png";
  if (firma(0, [0xff, 0xd8, 0xff])) return "image/jpeg";
  if (firma(0, [0x52, 0x49, 0x46, 0x46]) && firma(8, [0x57, 0x45, 0x42, 0x50])) return "image/webp";
  return null;
}

/**
 * Cambia la copertina, o la toglie con `null`. Restituisce il percorso del file
 * precedente se nessun altro corso lo usa: va cancellato dal disco da chi chiama.
 */
export async function impostaCopertina(corsoId: string, fileId: string | null, attore: string, db: Db): Promise<string | null> {
  return db.transazione(async (tx) => {
    const [corso] = await tx.query<{ copertina_id: string | null }>("SELECT copertina_id FROM corsi WHERE id = $1 FOR UPDATE", [corsoId]);
    if (!corso) throw new ErroreUtente("Corso non trovato.");
    if (fileId && (await tx.query("SELECT 1 FROM file_caricati WHERE id = $1 AND uso = 'copertina' AND corso_id = $2", [fileId, corsoId])).length === 0) {
      throw new ErroreUtente("Immagine non trovata: caricala di nuovo.");
    }
    if (corso.copertina_id === fileId) return null;
    await tx.query("UPDATE corsi SET copertina_id = $2, aggiornato_il = now() WHERE id = $1", [corsoId, fileId]);
    await registraAudit(tx, attore, fileId ? "cambia_copertina" : "togli_copertina", { corsoId });
    const [vecchio] = await tx.query<{ percorso: string }>(
      "DELETE FROM file_caricati f WHERE f.id = $1 AND NOT EXISTS (SELECT 1 FROM corsi c WHERE c.copertina_id = f.id) RETURNING percorso",
      [corso.copertina_id],
    );
    return vecchio?.percorso ?? null;
  });
}

export type Copertina = { nome: string; tipo: string; percorso: string; corso_id: string; bozza: boolean };

/** Copertina in uso. `bozza`: nessun corso visibile la usa, quindi la vede solo chi può modificare `corso_id`. */
export async function leggiCopertina(fileId: string, db: Db): Promise<Copertina | null> {
  const [copertina] = await db.query<Copertina>(
    `SELECT f.nome, f.tipo, f.percorso, c.id AS corso_id, c.stato = 'bozza' AS bozza
       FROM file_caricati f JOIN corsi c ON c.copertina_id = f.id
      WHERE f.id = $1 AND f.uso = 'copertina' ORDER BY (c.stato = 'bozza'), c.id LIMIT 1`,
    [fileId],
  );
  return copertina ?? null;
}
