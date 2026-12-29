// Eseguito prima di ogni richiesta. Tiene separati l'indirizzo di Aula e quello
// dei contenuti SCORM (lib/origine-scorm.ts) e rifiuta le modifiche chieste da
// altri siti. Non sostituisce i controlli delle singole pagine.
import { NextResponse, type NextRequest } from "next/server";
import { leggiOrigineScorm, origineAmmessa, percorsoAmmesso } from "@/lib/origine-scorm";

export function proxy(request: NextRequest): NextResponse {
  if (!origineAmmessa(request.method, request.headers.get("sec-fetch-site"))) return new NextResponse("Richiesta non ammessa", { status: 403 });
  return percorsoAmmesso(request.headers.get("host"), request.nextUrl.pathname, leggiOrigineScorm().config)
    ? NextResponse.next()
    : new NextResponse("Non trovato", { status: 404 });
}
