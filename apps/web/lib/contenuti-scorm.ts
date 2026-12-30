// Serve i file dei pacchetti SCORM estratti. Il percorso nell'URL è input non
// fidato: passa da `percorsoSicuro` e dal controllo sul percorso reale (niente
// collegamenti simbolici che escono dalla cartella del pacchetto).
import { realpath, stat } from "node:fs/promises";
import path from "node:path";
import { percorsoSicuro, radiceProgetto } from "@/lib/dominio";
import { flussoFile } from "@/lib/flusso";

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
  ".vtt": "text/vtt; charset=utf-8",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".pdf": "application/pdf",
};

/**
 * Come gira il contenuto:
 * - "aula": nella stessa origine della piattaforma, per l'allievo;
 * - "isolato": anteprima dello staff, il documento perde l'origine (CSP sandbox);
 * - esterno: sull'origine dei contenuti, dentro la pagina di Aula indicata.
 */
export type ModoContenuto = "aula" | "isolato" | { esterno: string };

// Il contenuto può eseguire script propri, ma non contattare altri server.
function csp(modo: ModoContenuto): string {
  // Sull'origine separata non c'è una sessione da proteggere: i pacchetti dei
  // fornitori possono leggere i propri file ed eseguire il proprio motore.
  const esterno = typeof modo === "object";
  return [
    ...(modo === "isolato" ? ["sandbox allow-scripts allow-popups"] : []),
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline'${esterno ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' data:${esterno ? " blob:" : ""}`,
    `media-src 'self'${esterno ? " data: blob:" : ""}`,
    "font-src 'self' data:",
    `connect-src ${esterno ? "'self'" : "'none'"}`,
    "form-action 'none'",
    "base-uri 'none'",
    `frame-ancestors 'self'${esterno ? ` ${modo.esterno}` : ""}`,
  ].join("; ");
}

export const nonTrovato = () => new Response("Non trovato", { status: 404 });
export const FORMATO_CODICE_PACCHETTO = /^PKG-[A-Z0-9-]{1,40}$/;

export async function servi(cartella: string, percorso: string[], modo: ModoContenuto): Promise<Response> {
  let file: string;
  let dimensione: number;
  try {
    const base = await realpath(path.resolve(radiceProgetto(), cartella));
    file = await realpath(percorsoSicuro(base, percorso.join("/")));
    if (!file.startsWith(base + path.sep)) return nonTrovato();
    const info = await stat(file);
    if (!info.isFile()) return nonTrovato();
    dimensione = info.size;
  } catch {
    return nonTrovato();
  }
  return new Response(flussoFile(file, 0, dimensione - 1), {
    headers: {
      "Content-Length": String(dimensione),
      "Content-Type": TIPI[path.extname(file).toLowerCase()] ?? "application/octet-stream",
      "Content-Security-Policy": csp(modo),
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, max-age=300",
      ...(modo === "aula" ? {} : { "Referrer-Policy": "no-referrer" }),
      ...(modo === "isolato" ? { "Access-Control-Allow-Origin": "*" } : {}),
    },
  });
}
