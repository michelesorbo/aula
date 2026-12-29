// Serve i file dei pacchetti SCORM estratti. Il percorso nell'URL è input non
// fidato: passa da `percorsoSicuro` e dal controllo sul percorso reale (niente
// collegamenti simbolici che escono dalla cartella del pacchetto).
import { createReadStream } from "node:fs";
import { realpath, stat } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { percorsoSicuro, radiceProgetto } from "@/lib/dominio";

const TIPI: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".htm": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".xml": "application/xml",
  ".txt": "text/plain; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".svg": "image/svg+xml",
  ".webp": "image/webp",
  ".mp3": "audio/mpeg",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".pdf": "application/pdf",
};

// Il contenuto può eseguire script propri, ma non contattare altri server.
const CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "media-src 'self'",
  "font-src 'self' data:",
  "connect-src 'none'",
  "form-action 'none'",
  "base-uri 'none'",
  "frame-ancestors 'self'",
].join("; ");

export const nonTrovato = () => new Response("Non trovato", { status: 404 });
export const FORMATO_CODICE_PACCHETTO = /^PKG-[A-Z0-9-]{1,40}$/;

/** `isolato`: il documento perde l'origine di Aula e non può usarne la sessione. */
export async function servi(cartella: string, percorso: string[], isolato: boolean): Promise<Response> {
  let file: string;
  try {
    const base = await realpath(path.resolve(radiceProgetto(), cartella));
    file = await realpath(percorsoSicuro(base, percorso.join("/")));
    if (!file.startsWith(base + path.sep)) return nonTrovato();
    if (!(await stat(file)).isFile()) return nonTrovato();
  } catch {
    return nonTrovato();
  }
  return new Response(Readable.toWeb(createReadStream(file)) as ReadableStream, {
    headers: {
      "Content-Type": TIPI[path.extname(file).toLowerCase()] ?? "application/octet-stream",
      "Content-Security-Policy": isolato ? `sandbox allow-scripts allow-popups; ${CSP}` : CSP,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, max-age=300",
      ...(isolato ? { "Referrer-Policy": "no-referrer", "Access-Control-Allow-Origin": "*" } : {}),
    },
  });
}
