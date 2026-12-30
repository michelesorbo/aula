// Job: toglie ogni notte ciò che non serve più a nessuno.
// - i file che un allievo ha caricato per un compito senza poi consegnarlo;
// - i caricamenti interrotti, rimasti in `in-arrivo`;
// - i conteggi dei limiti d'uso (registrazioni, tutor, caricamenti). Gli accessi con
//   la password restano: per quanto, lo decide l'ente (docs/privacy).
// Non tocca materiali, consegne, prove di frequenza e registro delle attività.
import { readdir, rm, stat } from "node:fs/promises";
import path from "node:path";
import { cartellaFile } from "../../../../packages/core/src/file-caricati.ts";
import type { Db } from "../../../../packages/db/src/client.ts";

const ORE = 24;

export async function pulizia(_dati: Record<string, never>, db: Db, adesso = new Date()) {
  const cartella = cartellaFile();
  const soli = await db.query<{ percorso: string }>(
    `DELETE FROM file_caricati f WHERE f.uso = 'consegna' AND f.creato_il < $1::timestamptz - make_interval(hours => $2)
        AND NOT EXISTS (SELECT 1 FROM consegne c WHERE c.file_id = f.id) RETURNING percorso`,
    [adesso, ORE],
  );
  // `basename`: dal database arriva un nome, mai una cartella.
  for (const { percorso } of soli) await rm(path.join(cartella, path.basename(percorso)), { force: true });

  let interrotti = 0;
  const arrivo = path.join(cartella, "in-arrivo");
  for (const nome of await readdir(arrivo).catch(() => [])) {
    const file = path.join(arrivo, nome);
    const info = await stat(file).catch(() => null);
    if (!info?.isFile() || info.mtimeMs > adesso.getTime() - ORE * 3_600_000) continue;
    await rm(file, { force: true });
    interrotti++;
  }

  const conteggi = await db.query(
    "DELETE FROM tentativi_accesso WHERE email LIKE '(%)' AND avvenuto_il < $1::timestamptz - make_interval(hours => $2) RETURNING id",
    [adesso, ORE],
  );
  return { fileMaiConsegnati: soli.length, caricamentiInterrotti: interrotti, conteggi: conteggi.length };
}
