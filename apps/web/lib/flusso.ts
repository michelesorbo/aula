// Contenuto di un file come risposta HTTP. Il file si apre solo quando qualcuno
// comincia a leggere: Next esegue le richieste HEAD chiamando GET e butta via la
// risposta, e con `createReadStream` ogni HEAD lasciava un file aperto per sempre.
import { open, type FileHandle } from "node:fs/promises";

const PEZZO = 128 * 1024;

/** Da `inizio` a `fine` compresi. */
export function flussoFile(percorso: string, inizio: number, fine: number): ReadableStream<Uint8Array> {
  let file: FileHandle | null = null;
  let posizione = inizio;
  let annullato = false;
  const chiudi = async () => {
    const aperto = file;
    file = null;
    await aperto?.close();
  };
  return new ReadableStream<Uint8Array>(
    {
      async pull(uscita) {
        try {
          if (posizione <= fine) {
            file ??= await open(percorso);
            if (annullato) return await chiudi();
            const { bytesRead, buffer } = await file.read(Buffer.allocUnsafe(Math.min(PEZZO, fine - posizione + 1)), 0, null, posizione);
            if (annullato) return await chiudi();
            if (bytesRead === 0) throw new Error("File più corto del previsto");
            posizione += bytesRead;
            uscita.enqueue(new Uint8Array(buffer.buffer, buffer.byteOffset, bytesRead));
          }
          if (posizione > fine) {
            await chiudi();
            uscita.close();
          }
        } catch (errore) {
          await chiudi().catch(() => {});
          throw errore;
        }
      },
      async cancel() {
        annullato = true;
        await chiudi();
      },
    },
    { highWaterMark: 0 },
  );
}
