// Eseguito prima di ogni richiesta. Tiene separati l'indirizzo di Aula e quello
// dei contenuti SCORM (lib/origine-scorm.ts) e rifiuta le modifiche chieste da
// altri siti. Aggiunge alle pagine la Content-Security-Policy (lib/csp.ts). Non
// sostituisce i controlli delle singole pagine.
//
// I caricamenti di file non passano da qui: Next terrebbe il file in memoria e lo
// taglierebbe in silenzio a 10 MB. Gli stessi controlli li fa `scaricaCorpo`
// (lib/archivio.ts): una nuova route che riceve file va aggiunta al matcher.
import { NextResponse, type NextRequest } from "next/server";
import { cspPagina, haCspPropria } from "@/lib/csp";
import { leggiOrigineScorm, origineAmmessa, percorsoAmmesso } from "@/lib/origine-scorm";

export function proxy(request: NextRequest): NextResponse {
  if (!origineAmmessa(request.method, request.headers.get("sec-fetch-site"))) return new NextResponse("Richiesta non ammessa", { status: 403 });
  const { pathname } = request.nextUrl;
  const { config: origini } = leggiOrigineScorm();
  if (!percorsoAmmesso(request.headers.get("host"), pathname, origini)) return new NextResponse("Non trovato", { status: 404 });
  if (haCspPropria(pathname)) return NextResponse.next();

  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const csp = cspPagina(nonce, { scorm: origini?.scorm, sviluppo: process.env.NODE_ENV === "development" });
  // Next legge il nonce dall'intestazione della richiesta e lo mette sui suoi script.
  const intestazioni = new Headers(request.headers);
  intestazioni.set("Content-Security-Policy", csp);
  const risposta = NextResponse.next({ request: { headers: intestazioni } });
  risposta.headers.set("Content-Security-Policy", csp);
  return risposta;
}

export const config = { matcher: "/((?!api/file$|api/scorm/importa$).*)" };
