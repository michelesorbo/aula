// Serve i file dei pacchetti SCORM estratti. Il percorso nell'URL è input non
// fidato: passa da `percorsoSicuro` e dal controllo sul percorso reale (niente
// collegamenti simbolici che escono dalla cartella del pacchetto).
import { createReadStream } from "node:fs";
import { realpath, stat } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { getDb, percorsoSicuro, radiceProgetto } from "@/lib/dominio";
import { leggiSessione } from "@/lib/sessione";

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

const nonTrovato = () => new Response("Non trovato", { status: 404 });

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ pacchettoId: string; percorso: string[] }> },
): Promise<Response> {
  const sessione = await leggiSessione();
  if (!sessione) return new Response("Non autenticato", { status: 401 });

  const { pacchettoId, percorso } = await params;
  if (!/^PKG-[A-Z0-9-]{1,40}$/.test(pacchettoId)) return nonTrovato();

  const db = await getDb();
  const [pacchetto] = await db.query<{ cartella: string }>(
    `SELECT p.cartella FROM pacchetti_scorm p
      WHERE p.id = $1
        AND ($2 = 'ispettore'
             OR ($2 = 'allievo' AND EXISTS (SELECT 1 FROM edizioni e JOIN iscrizioni i ON i.edizione_id = e.id
                                             WHERE e.corso_id = p.corso_id AND i.allievo_id = $3))
             OR ($2 = 'docente' AND EXISTS (SELECT 1 FROM edizioni e WHERE e.corso_id = p.corso_id AND e.docente_id = $3)))`,
    [pacchettoId, sessione.ruolo, sessione.id],
  );
  if (!pacchetto) return nonTrovato();

  let file: string;
  try {
    const base = await realpath(path.resolve(radiceProgetto(), pacchetto.cartella));
    file = await realpath(percorsoSicuro(base, percorso.join("/")));
    if (!file.startsWith(base + path.sep)) return nonTrovato();
    if (!(await stat(file)).isFile()) return nonTrovato();
  } catch {
    return nonTrovato();
  }

  const tipo = TIPI[path.extname(file).toLowerCase()] ?? "application/octet-stream";
  return new Response(Readable.toWeb(createReadStream(file)) as ReadableStream, {
    headers: {
      "Content-Type": tipo,
      "Content-Security-Policy": CSP,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, max-age=300",
    },
  });
}
