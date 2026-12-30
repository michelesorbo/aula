// Lettura di imsmanifest.xml dai pacchetti SCORM.
// Il pacchetto è input non fidato: titoli, descrizioni e commenti del manifest
// sono testo scritto da terzi. Qui i commenti XML vengono scartati, ma questo
// NON rende il testo sicuro: un'istruzione può stare anche in un titolo.
import { resolve, sep } from "node:path";
import { XMLParser } from "fast-xml-parser";
import { leggiFileDaZip } from "./archivio.ts";

export type ScoScorm = { id: string; titolo: string; href: string };
export type ManifestScorm = { versione: "1.2" | "2004"; titolo: string; sco: ScoScorm[] };

const DIMENSIONE_MASSIMA_MANIFEST = 2 * 1024 * 1024;
const LUNGHEZZA_MASSIMA_TITOLO = 200;

// Impedisce che un file dell'archivio esca dalla cartella di destinazione
// (nomi come "../../.ssh/authorized_keys").
export function percorsoSicuro(cartellaDestinazione: string, nomeNelPacchetto: string): string {
  const base = resolve(cartellaDestinazione);
  const destinazione = resolve(base, nomeNelPacchetto);
  if (destinazione !== base && !destinazione.startsWith(base + sep)) {
    throw new Error(`Percorso fuori dalla cartella di destinazione: ${nomeNelPacchetto}`);
  }
  return destinazione;
}

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@_",
  removeNSPrefix: true, // "adlcp:scormtype" -> "scormtype": il prefisso lo sceglie l'autore
  parseTagValue: false,
  parseAttributeValue: false,
  processEntities: false, // niente espansione di entità; DOCTYPE rifiutato sotto
  isArray: (nome) => ["organization", "item", "resource", "file", "dependency"].includes(nome),
});

type Nodo = Record<string, unknown>;
const comeNodo = (v: unknown): Nodo => (v !== null && typeof v === "object" && !Array.isArray(v) ? (v as Nodo) : {});
const comeLista = (v: unknown): Nodo[] => (Array.isArray(v) ? v.map(comeNodo) : v === undefined ? [] : [comeNodo(v)]);

const ENTITA: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

/** Testo di un nodo, con le sole entità XML predefinite, ripulito e accorciato. */
function testo(valore: unknown): string {
  const grezzo = typeof valore === "string" ? valore : typeof comeNodo(valore)["#text"] === "string" ? (comeNodo(valore)["#text"] as string) : "";
  return grezzo
    .replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (_, nome: string) => {
      if (nome.startsWith("#x") || nome.startsWith("#X")) return String.fromCodePoint(parseInt(nome.slice(2), 16));
      if (nome.startsWith("#")) return String.fromCodePoint(parseInt(nome.slice(1), 10));
      return ENTITA[nome.toLowerCase()] ?? "";
    })
    // eslint-disable-next-line no-control-regex -- qui i caratteri di controllo vanno tolti apposta
    .replace(/[\u0000-\u001f\u007f]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, LUNGHEZZA_MASSIMA_TITOLO);
}

function riconosciVersione(xml: string, manifest: Nodo): ManifestScorm["versione"] {
  const metadata = comeNodo(manifest.metadata);
  const schemaversion = testo(metadata.schemaversion);
  if (schemaversion === "1.2") return "1.2";
  if (/2004|CAM 1\.3/i.test(schemaversion)) return "2004";
  if (xml.includes("adlcp_v1p3")) return "2004";
  if (xml.includes("adlcp_rootv1p2")) return "1.2";
  throw new Error("Versione SCORM non riconosciuta (attese 1.2 o 2004)");
}

/** Analizza il testo di imsmanifest.xml. */
export function analizzaManifest(xml: string): ManifestScorm {
  if (xml.length > DIMENSIONE_MASSIMA_MANIFEST) throw new Error("imsmanifest.xml troppo grande");
  if (/<!DOCTYPE|<!ENTITY/i.test(xml)) throw new Error("imsmanifest.xml con DOCTYPE o entità: rifiutato");

  const documento = comeNodo(parser.parse(xml));
  const manifest = comeNodo(documento.manifest);
  if (Object.keys(manifest).length === 0) throw new Error("Elemento <manifest> mancante");
  const versione = riconosciVersione(xml, manifest);

  const organizzazioni = comeNodo(manifest.organizations);
  const elenco = comeLista(organizzazioni.organization);
  const predefinita =
    elenco.find((o) => o["@_identifier"] === organizzazioni["@_default"]) ?? elenco[0] ?? {};

  // Titoli degli item, per identificativo della risorsa a cui puntano.
  const titoliPerRisorsa = new Map<string, string>();
  const visita = (item: Nodo) => {
    const ref = item["@_identifierref"];
    if (typeof ref === "string" && !titoliPerRisorsa.has(ref)) titoliPerRisorsa.set(ref, testo(item.title));
    comeLista(item.item).forEach(visita);
  };
  comeLista(predefinita.item).forEach(visita);

  const sco: ScoScorm[] = [];
  for (const risorsa of comeLista(comeNodo(manifest.resources).resource)) {
    const tipo = String(risorsa["@_scormtype"] ?? risorsa["@_scormType"] ?? "").toLowerCase();
    const id = risorsa["@_identifier"];
    const href = risorsa["@_href"];
    if (tipo !== "sco" || typeof id !== "string" || typeof href !== "string") continue;
    // Niente altri siti, percorsi assoluti, risalite o caratteri di controllo: aprirebbe un'altra pagina nel lettore.
    // eslint-disable-next-line no-control-regex
    if (/^[a-z][a-z0-9+.-]*:|^[/\\]|(^|[/\\])\.\.([/\\]|$)|[\u0000-\u001f]/i.test(href)) {
      throw new Error(`SCO ${id}: href deve essere un percorso relativo nel pacchetto`);
    }
    sco.push({ id: testo(id), titolo: titoliPerRisorsa.get(id) ?? testo(id), href });
  }
  if (sco.length === 0) throw new Error("Nessuno SCO nel manifest");

  const titolo = testo(predefinita.title) || testo(manifest["@_identifier"]) || "Pacchetto SCORM";
  return { versione, titolo, sco };
}

/** Legge `imsmanifest.xml` (nella radice del pacchetto) e riconosce SCORM 1.2 o 2004. */
export async function leggiManifest(percorsoZip: string): Promise<ManifestScorm> {
  const xml = await leggiFileDaZip(percorsoZip, "imsmanifest.xml", DIMENSIONE_MASSIMA_MANIFEST);
  return analizzaManifest(xml.toString("utf8"));
}
