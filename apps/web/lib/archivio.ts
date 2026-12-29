// File caricati: materiali delle lezioni, consegne degli allievi, copertine dei corsi, loghi degli attestati.
// Il tipo lo decide il server dall'estensione, mai il browser. Niente SVG o
// HTML: potrebbero eseguire codice nell'origine di Aula.
import { randomUUID } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { mkdir, open, rename, rm, stat } from "node:fs/promises";
import path from "node:path";
import { Readable, Transform } from "node:stream";
import type { ReadableStream as FlussoWeb } from "node:stream/web";
import { pipeline } from "node:stream/promises";
import { ErroreUtente, getDb, radiceProgetto, tipoImmagine } from "@/lib/dominio";
import { peso } from "@/lib/formato";
import type { UsoFile } from "@/lib/permessi";

export const TIPI_FILE: Record<string, string> = {
  png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp",
  mp3: "audio/mpeg", m4a: "audio/mp4", ogg: "audio/ogg", wav: "audio/wav",
  mp4: "video/mp4", webm: "video/webm",
  pdf: "application/pdf", txt: "text/plain; charset=utf-8", csv: "text/csv; charset=utf-8",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  odt: "application/vnd.oasis.opendocument.text", ods: "application/vnd.oasis.opendocument.spreadsheet", odp: "application/vnd.oasis.opendocument.presentation",
  zip: "application/zip",
};
export const MASSIMO_MATERIALE = 200 * 1024 * 1024;
export const MASSIMO_CONSEGNA = 20 * 1024 * 1024;
export const MASSIMO_COPERTINA = 5 * 1024 * 1024;
export const MASSIMO_LOGO = 5 * 1024 * 1024;
export const MASSIMO_SCORM = 200 * 1024 * 1024;

export const cartellaFile = () => path.resolve(radiceProgetto(), process.env.CARTELLA_FILE || path.join(".aula", "file"));

/** Scrive il corpo della richiesta in un file temporaneo, fermandosi oltre il limite. */
export async function scaricaCorpo(request: Request, massimo: number): Promise<{ percorso: string; dimensione: number }> {
  if (!request.body) throw new ErroreUtente("File mancante.");
  const cartella = path.join(cartellaFile(), "in-arrivo");
  await mkdir(cartella, { recursive: true });
  const percorso = path.join(cartella, randomUUID());
  let dimensione = 0;
  const limite = new Transform({
    transform(pezzo: Buffer, _codifica, avanti) {
      dimensione += pezzo.length;
      avanti(dimensione > massimo ? new ErroreUtente(`File troppo grande: al massimo ${peso(massimo)}.`) : null, pezzo);
    },
  });
  try {
    await pipeline(Readable.fromWeb(request.body as FlussoWeb), limite, createWriteStream(percorso, { flags: "wx" }));
    if (dimensione === 0) throw new ErroreUtente("Il file è vuoto.");
    return { percorso, dimensione };
  } catch (errore) {
    await rm(percorso, { force: true });
    throw errore;
  }
}

/** Nome del file inviato dal browser nell'intestazione X-Nome-File (codificato come in un URL). */
export function nomeFile(request: Request): string {
  let nome = "";
  try {
    nome = decodeURIComponent(request.headers.get("x-nome-file") ?? "");
  } catch {
    // Codifica non valida: vale come nome mancante.
  }
  // eslint-disable-next-line no-control-regex
  nome = nome.replace(/[\u0000-\u001f\u007f"\\/]/g, "_").trim().slice(-150);
  if (!nome) throw new ErroreUtente("Nome del file mancante.");
  return nome;
}

const MASSIMI: Record<UsoFile, number> = { materiale: MASSIMO_MATERIALE, consegna: MASSIMO_CONSEGNA, copertina: MASSIMO_COPERTINA, logo: MASSIMO_LOGO };

async function leggiTipoImmagine(percorso: string): Promise<string | null> {
  const file = await open(percorso);
  try {
    const { buffer, bytesRead } = await file.read(Buffer.alloc(12), 0, 12, 0);
    return tipoImmagine(buffer.subarray(0, bytesRead));
  } finally {
    await file.close();
  }
}

export async function salvaFile(
  request: Request,
  dati: { uso: UsoFile; corsoId: string | null; utenteId: string },
): Promise<{ id: string; nome: string; url: string }> {
  const nome = nomeFile(request);
  const immagine = dati.uso === "copertina" || dati.uso === "logo";
  const soloImmagini = "Qui serve un'immagine JPG, PNG o WebP.";
  let tipo: string | null | undefined = TIPI_FILE[path.extname(nome).slice(1).toLowerCase()];
  if (immagine && !tipo?.startsWith("image/")) throw new ErroreUtente(soloImmagini);
  if (!tipo) throw new ErroreUtente(`Tipo di file non ammesso. Puoi caricare: ${Object.keys(TIPI_FILE).join(", ")}.`);
  const { percorso, dimensione } = await scaricaCorpo(request, MASSIMI[dati.uso]);
  if (immagine) {
    // La vedono altre persone: conta cosa contiene il file, non come si chiama.
    tipo = await leggiTipoImmagine(percorso);
    if (!tipo) {
      await rm(percorso, { force: true });
      throw new ErroreUtente(soloImmagini);
    }
  }
  const id = randomUUID();
  await rename(percorso, path.join(/* turbopackIgnore: true */ cartellaFile(), id));
  const db = await getDb();
  await db.query("INSERT INTO file_caricati (id, nome, tipo, dimensione, percorso, corso_id, caricato_da, uso) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)", [
    id, nome, tipo, dimensione, id, dati.corsoId, dati.utenteId, dati.uso,
  ]);
  return { id, nome, url: `/file/${id}` };
}

/** Cancella dal disco un file già tolto dal database. */
export const cancellaFile = (percorso: string) => rm(path.join(/* turbopackIgnore: true */ cartellaFile(), path.basename(percorso)), { force: true });

/**
 * Invia un file a chi ha già il diritto di vederlo. Gestisce le richieste parziali
 * (Range): servono ai lettori audio e video.
 */
export async function inviaContenuto(request: Request, file: { nome: string; tipo: string; percorso: string }, cache: string): Promise<Response> {
  const percorso = path.join(/* turbopackIgnore: true */ cartellaFile(), path.basename(file.percorso));
  const dimensione = await stat(percorso).then((s) => s.size, () => null);
  if (dimensione === null) return new Response("Non trovato", { status: 404 });

  const mostrabile = /^(image|audio|video)\//.test(file.tipo) || file.tipo === "application/pdf";
  const intestazioni: Record<string, string> = {
    "Content-Type": file.tipo,
    "Content-Disposition": `${mostrabile ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(file.nome)}`,
    "X-Content-Type-Options": "nosniff",
    "Cache-Control": cache,
    "Accept-Ranges": "bytes",
    // Il lettore PDF del browser non parte dentro una sandbox.
    ...(file.tipo === "application/pdf" ? {} : { "Content-Security-Policy": "default-src 'none'; sandbox" }),
  };

  const richiesto = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get("range") ?? "");
  let inizio = 0;
  let fine = dimensione - 1;
  if (richiesto && (richiesto[1] || richiesto[2])) {
    inizio = richiesto[1] ? Number(richiesto[1]) : Math.max(0, dimensione - Number(richiesto[2]));
    if (richiesto[1] && richiesto[2]) fine = Math.min(fine, Number(richiesto[2]));
    if (inizio > fine) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${dimensione}` } });
    intestazioni["Content-Range"] = `bytes ${inizio}-${fine}/${dimensione}`;
  }
  intestazioni["Content-Length"] = String(fine - inizio + 1);
  return new Response(Readable.toWeb(createReadStream(percorso, { start: inizio, end: fine })) as ReadableStream, {
    status: intestazioni["Content-Range"] ? 206 : 200,
    headers: intestazioni,
  });
}

/** Risposta JSON con un messaggio per l'utente; gli errori imprevisti finiscono nei log. */
export async function rispondi(azione: () => Promise<Response>): Promise<Response> {
  try {
    return await azione();
  } catch (errore) {
    if (errore instanceof ErroreUtente) return Response.json({ errore: errore.message }, { status: 400 });
    console.error("[api]", errore instanceof Error ? errore.message : errore);
    return Response.json({ errore: "Operazione non riuscita. Riprova." }, { status: 500 });
  }
}
