// Generatore di pacchetti SCORM 1.2 e 2004 a partire da lezioni ed esercizi.
// Un solo SCO con navigazione interna: è la forma che ogni LMS sa avviare.
//
// Limite di SCORM, non di Aula: la correzione avviene nel browser, quindi le
// soluzioni sono dentro il pacchetto. Per le verifiche finali usare i quiz interni.
import { readFile } from "node:fs/promises";
import path from "node:path";
import { radiceProgetto } from "../../../db/src/percorsi.ts";
import { bloccoInHtml, fileUsati, neutralizza, type Blocco } from "../didattica/blocchi.ts";
import { soluzione, type Domanda } from "../didattica/domande.ts";
import { creaZip } from "./zip.ts";

export type PaginaScorm =
  | { tipo: "contenuto"; titolo: string; blocchi: readonly Blocco[] }
  | { tipo: "quiz"; titolo: string; istruzioni: string; domande: readonly Domanda[] };
export type FilePacchetto = { id: string; nome: string; contenuto: Buffer };
export type RichiestaScorm = {
  identificativo: string;
  titolo: string;
  versione: "1.2" | "2004";
  /** Punteggio minimo, da 0 a 100. Conta solo se ci sono esercizi. */
  soglia: number;
  pagine: readonly PaginaScorm[];
  file: readonly FilePacchetto[];
};

const CARTELLA_MODELLO = path.join("packages", "core", "src", "scorm", "modello");

function manifest(r: RichiestaScorm, elenco: readonly string[]): string {
  const id = neutralizza(r.identificativo);
  const titolo = neutralizza(r.titolo);
  const file = elenco.map((nome) => `      <file href="${neutralizza(nome)}"/>`).join("\n");
  const haQuiz = r.pagine.some((p) => p.tipo === "quiz");
  if (r.versione === "1.2") {
    return `<?xml version="1.0" encoding="UTF-8"?>
<manifest identifier="${id}" version="1.0"
  xmlns="http://www.imsproject.org/xsd/imscp_rootv1p1p2"
  xmlns:adlcp="http://www.adlnet.org/xsd/adlcp_rootv1p2">
  <metadata>
    <schema>ADL SCORM</schema>
    <schemaversion>1.2</schemaversion>
  </metadata>
  <organizations default="ORG-1">
    <organization identifier="ORG-1">
      <title>${titolo}</title>
      <item identifier="ITEM-1" identifierref="RES-1">
        <title>${titolo}</title>${haQuiz ? `\n        <adlcp:masteryscore>${r.soglia}</adlcp:masteryscore>` : ""}
      </item>
    </organization>
  </organizations>
  <resources>
    <resource identifier="RES-1" type="webcontent" adlcp:scormtype="sco" href="index.html">
${file}
    </resource>
  </resources>
</manifest>
`;
  }
  return `<?xml version="1.0" encoding="UTF-8"?>
<manifest identifier="${id}" version="1.0"
  xmlns="http://www.imsglobal.org/xsd/imscp_v1p1"
  xmlns:adlcp="http://www.adlnet.org/xsd/adlcp_v1p3"
  xmlns:imsss="http://www.imsglobal.org/xsd/imsss">
  <metadata>
    <schema>ADL SCORM</schema>
    <schemaversion>2004 3rd Edition</schemaversion>
  </metadata>
  <organizations default="ORG-1">
    <organization identifier="ORG-1">
      <title>${titolo}</title>
      <item identifier="ITEM-1" identifierref="RES-1">
        <title>${titolo}</title>${
          haQuiz
            ? `
        <imsss:sequencing>
          <imsss:objectives>
            <imsss:primaryObjective objectiveID="OBJ-1" satisfiedByMeasure="true">
              <imsss:minNormalizedMeasure>${(r.soglia / 100).toFixed(2)}</imsss:minNormalizedMeasure>
            </imsss:primaryObjective>
          </imsss:objectives>
        </imsss:sequencing>`
            : ""
        }
      </item>
    </organization>
  </organizations>
  <resources>
    <resource identifier="RES-1" type="webcontent" adlcp:scormType="sco" href="index.html">
${file}
    </resource>
  </resources>
</manifest>
`;
}

const PAGINA = (titolo: string) => `<!DOCTYPE html>
<html lang="it">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${neutralizza(titolo)}</title>
  <link rel="stylesheet" href="aula.css">
</head>
<body>
  <header><p id="titolo"></p><div id="avanzamento" role="progressbar" aria-label="Avanzamento" aria-valuemin="0" aria-valuemax="100"><span></span></div></header>
  <main id="pagina" tabindex="-1"></main>
  <footer><button type="button" id="indietro" class="secondario">Indietro</button><span id="contatore"></span><button type="button" id="avanti">Avanti</button></footer>
  <noscript>Questo contenuto richiede JavaScript.</noscript>
  <script src="contenuto.js"></script>
  <script src="aula.js"></script>
</body>
</html>
`;

/** Crea lo zip del pacchetto. Le domande aperte non si possono correggere da sole e vengono escluse. */
export async function generaPacchettoScorm(r: RichiestaScorm): Promise<{ zip: Buffer; domandeEscluse: number }> {
  const usati = new Set(r.pagine.flatMap((p) => (p.tipo === "contenuto" ? fileUsati(p.blocchi) : [])));
  const percorsi = new Map<string, string>();
  for (const f of r.file) {
    if (usati.has(f.id)) percorsi.set(`/file/${f.id}`, `media/${f.id}${path.extname(f.nome).toLowerCase().replace(/[^.a-z0-9]/g, "")}`);
  }
  const risolvi = (url: string) => percorsi.get(url) ?? url;

  let domandeEscluse = 0;
  const pagine = r.pagine.flatMap((p): object[] => {
    if (p.tipo === "contenuto") {
      return [
        {
          tipo: p.tipo,
          titolo: p.titolo,
          blocchi: p.blocchi.map((b) =>
            b.tipo === "domanda"
              ? { tipo: "domanda", testo: b.testo, spiegazione: b.spiegazione, opzioni: b.opzioni.map(({ testo, corretta }) => ({ testo, corretta })) }
              : { tipo: "html", html: bloccoInHtml(b, { risolvi, incorpora: false }) },
          ),
        },
      ];
    }
    const domande = p.domande.filter((d) => d.tipo !== "aperta");
    domandeEscluse += p.domande.length - domande.length;
    if (domande.length === 0) return [];
    return [{ tipo: p.tipo, titolo: p.titolo, istruzioni: p.istruzioni, domande: domande.map((d) => ({ ...d, soluzione: soluzione(d) })) }];
  });
  if (pagine.length === 0) throw new Error("Scegli almeno una lezione o un esercizio con domande a correzione automatica.");

  const modello = path.join(radiceProgetto(), CARTELLA_MODELLO);
  const [script, stile] = await Promise.all([readFile(path.join(modello, "aula.js"), "utf8"), readFile(path.join(modello, "aula.css"), "utf8")]);
  const dati = JSON.stringify({ titolo: r.titolo, soglia: r.soglia, pagine })
    .replaceAll("\u2028", "\\u2028")
    .replaceAll("\u2029", "\\u2029");
  const contenuti = [
    { nome: "index.html", contenuto: PAGINA(r.titolo) },
    { nome: "aula.js", contenuto: script },
    { nome: "aula.css", contenuto: stile },
    { nome: "contenuto.js", contenuto: `window.AULA_CONTENUTO = ${dati};\n` },
    ...r.file.filter((f) => usati.has(f.id)).map((f) => ({ nome: percorsi.get(`/file/${f.id}`)!, contenuto: f.contenuto })),
  ];
  const zip = creaZip([{ nome: "imsmanifest.xml", contenuto: manifest(r, contenuti.map((c) => c.nome)) }, ...contenuti]);
  return { zip, domandeEscluse };
}
