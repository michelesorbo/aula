// Pagina che ospita il contenuto SCORM sull'origine separata: l'API di
// scorm-again e, in un iframe, il contenuto. La carica il lettore di Aula.
import { randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { cmiPerAvvio, radiceProgetto } from "@/lib/dominio";
import { nonTrovato } from "@/lib/contenuti-scorm";
import { tentativoEsterno } from "@/lib/scorm-esterno";

export async function GET(request: Request, { params }: { params: Promise<{ gettone: string }> }): Promise<Response> {
  const tentativo = await tentativoEsterno(request, (await params).gettone);
  const sco = tentativo?.sco[0];
  if (!tentativo || !sco) return nonTrovato();
  const { aula } = tentativo.config;
  const dati = { versione: tentativo.versione, cmi: cmiPerAvvio(tentativo.versione, tentativo.cmi, tentativo.allievo), avvio: sco.href, aula };
  const lettore = await readFile(path.join(radiceProgetto(), "packages", "core", "src", "scorm", "lettore-esterno.js"), "utf8");
  const nonce = randomBytes(16).toString("base64");
  const html = `<!DOCTYPE html>
<html lang="it">
<head>
<meta charset="utf-8">
<title>Contenuto del corso</title>
<style nonce="${nonce}">html, body { margin: 0; height: 100%; } iframe { display: block; width: 100%; height: 100%; border: 0; }</style>
</head>
<body>
<script type="application/json" id="dati">${JSON.stringify(dati).replaceAll("<", "\\u003c")}</script>
<script src="libreria"></script>
<script nonce="${nonce}">${lettore}</script>
</body>
</html>
`;
  return new Response(html, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Content-Security-Policy": [
        "default-src 'none'",
        `script-src 'self' 'nonce-${nonce}'`,
        `style-src 'nonce-${nonce}'`,
        "connect-src 'self'",
        "frame-src 'self'",
        "base-uri 'none'",
        "form-action 'none'",
        `frame-ancestors ${aula}`,
      ].join("; "),
      "Referrer-Policy": "no-referrer",
      "Cache-Control": "no-store",
    },
  });
}
