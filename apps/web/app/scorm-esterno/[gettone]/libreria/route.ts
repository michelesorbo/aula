// scorm-again per il lettore sull'origine separata, nella versione del pacchetto.
import { readFile } from "node:fs/promises";
import path from "node:path";
import { radiceProgetto } from "@/lib/dominio";
import { nonTrovato } from "@/lib/contenuti-scorm";
import { tentativoEsterno } from "@/lib/scorm-esterno";

export async function GET(request: Request, { params }: { params: Promise<{ gettone: string }> }): Promise<Response> {
  const tentativo = await tentativoEsterno(request, (await params).gettone);
  if (!tentativo) return nonTrovato();
  const nome = tentativo.versione === "1.2" ? "scorm12.min.js" : "scorm2004.min.js";
  const testo = await readFile(path.join(radiceProgetto(), "node_modules", "scorm-again", "dist", nome), "utf8");
  return new Response(testo, { headers: { "Content-Type": "text/javascript; charset=utf-8", "Cache-Control": "private, max-age=3600" } });
}
