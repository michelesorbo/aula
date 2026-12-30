// Blocchi di contenuto delle lezioni. Lo stesso contenuto si mostra in
// piattaforma e si esporta in SCORM: per questo il passaggio a HTML è qui.
// Nessun HTML scritto dall'utente: si scrive testo con una formattazione
// minima, che viene prima neutralizzato e poi formattato.
// Questo file gira anche nel browser: niente import da Node.

export type Opzione = { id: string; testo: string; corretta: boolean };
export type Blocco = { id: string } & (
  | { tipo: "titolo"; testo: string }
  | { tipo: "testo"; testo: string }
  | { tipo: "immagine"; url: string; descrizione: string; didascalia: string }
  // Sottotitoli e trascrizione mancano nelle lezioni salvate prima che esistessero.
  | { tipo: "video"; url: string; titolo: string; sottotitoli?: string; trascrizione?: string }
  | { tipo: "audio"; url: string; titolo: string; trascrizione?: string }
  | { tipo: "file"; url: string; titolo: string }
  | { tipo: "riquadro"; stile: "info" | "attenzione" | "esempio"; testo: string }
  | { tipo: "espandibile"; titolo: string; testo: string }
  | { tipo: "domanda"; testo: string; opzioni: Opzione[]; spiegazione: string }
);
export type TipoBlocco = Blocco["tipo"];

export const nuovoId = () => globalThis.crypto.randomUUID().slice(0, 8);

const MASSIMO_BLOCCHI = 200;
const MASSIMO_TESTO = 20_000;

const URL_FILE = /^\/file\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export function urlAmmesso(url: string): boolean {
  if (URL_FILE.test(url)) return true;
  try {
    return new URL(url).protocol === "https:";
  } catch {
    return false;
  }
}

const testo = (v: unknown, massimo = MASSIMO_TESTO) => (typeof v === "string" ? v.slice(0, massimo) : "");
const idValido = (v: unknown) => (typeof v === "string" && /^[a-z0-9-]{1,40}$/i.test(v) ? v : nuovoId());

/** Valida i blocchi ricevuti dal browser: tiene solo i campi previsti. */
export function validaBlocchi(valore: unknown): Blocco[] {
  if (!Array.isArray(valore)) throw new Error("Contenuto della lezione non valido");
  if (valore.length > MASSIMO_BLOCCHI) throw new Error(`Al massimo ${MASSIMO_BLOCCHI} blocchi per lezione`);
  return valore.flatMap((grezzo): Blocco[] => {
    const b = (grezzo ?? {}) as Record<string, unknown>;
    const id = idValido(b["id"]);
    const url = testo(b["url"], 2000).trim();
    const conUrl = url === "" || urlAmmesso(url) ? url : "";
    const conTitolo = { id, url: conUrl, titolo: testo(b["titolo"], 300) };
    switch (b["tipo"]) {
      case "titolo":
        return [{ id, tipo: "titolo", testo: testo(b["testo"], 300) }];
      case "testo":
        return [{ id, tipo: "testo", testo: testo(b["testo"]) }];
      case "immagine":
        return [{ id, tipo: "immagine", url: conUrl, descrizione: testo(b["descrizione"], 500), didascalia: testo(b["didascalia"], 500) }];
      case "video": {
        const sottotitoli = testo(b["sottotitoli"], 100);
        return [{ ...conTitolo, tipo: "video", sottotitoli: URL_FILE.test(sottotitoli) ? sottotitoli : "", trascrizione: testo(b["trascrizione"]) }];
      }
      case "audio":
        return [{ ...conTitolo, tipo: "audio", trascrizione: testo(b["trascrizione"]) }];
      case "file":
        return [{ ...conTitolo, tipo: "file" }];
      case "riquadro": {
        const stile = b["stile"] === "attenzione" || b["stile"] === "esempio" ? b["stile"] : "info";
        return [{ id, tipo: "riquadro", stile, testo: testo(b["testo"]) }];
      }
      case "espandibile":
        return [{ id, tipo: "espandibile", titolo: testo(b["titolo"], 300), testo: testo(b["testo"]) }];
      case "domanda": {
        const opzioni = (Array.isArray(b["opzioni"]) ? b["opzioni"] : []).slice(0, 10).map((o: Record<string, unknown>) => ({
          id: idValido(o?.["id"]),
          testo: testo(o?.["testo"], 500),
          corretta: o?.["corretta"] === true,
        }));
        return [{ id, tipo: "domanda", testo: testo(b["testo"], 1000), opzioni, spiegazione: testo(b["spiegazione"], 2000) }];
      }
      default:
        return [];
    }
  });
}

// --- HTML ----------------------------------------------------------------------

const ENTITA: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
export const neutralizza = (v: string) => v.replace(/[&<>"']/g, (c) => ENTITA[c]!);

function inRiga(v: string): string {
  return neutralizza(v)
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/(^|[^*])\*([^*\s][^*]*)\*/g, "$1<em>$2</em>")
    .replace(/\[([^[\]]{1,300})\]\((https:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
}

/** Testo con formattazione minima: paragrafi, **grassetto**, *corsivo*, elenchi con "- " o "1. ", [link](https://...). */
export function testoInHtml(v: string): string {
  return v
    .split(/\n{2,}/)
    .map((paragrafo) => paragrafo.split("\n").filter((r) => r.trim() !== ""))
    .filter((righe) => righe.length > 0)
    .map((righe) => {
      const parti: string[] = [];
      let aperto: "ul" | "ol" | "p" | null = null;
      for (const riga of righe) {
        const elenco = /^\s*(?:(-|•)|(\d+)[.)])\s+(.*)$/.exec(riga);
        const tipo = elenco ? (elenco[1] ? "ul" : "ol") : "p";
        if (aperto !== tipo) {
          if (aperto) parti.push(`</${aperto}>`);
          parti.push(`<${tipo}>`);
          aperto = tipo;
        } else if (tipo === "p") parti.push("<br>");
        parti.push(elenco ? `<li>${inRiga(elenco[3]!)}</li>` : inRiga(riga));
      }
      return `${parti.join("")}</${aperto}>`;
    })
    .join("\n");
}

/** Indirizzo da incorporare per i video di YouTube (senza cookie) e Vimeo, o null. */
export function videoIncorporabile(url: string): string | null {
  const youtube = /^https:\/\/(?:www\.)?(?:youtube\.com\/watch\?(?:.*&)?v=|youtu\.be\/|youtube\.com\/embed\/)([\w-]{6,20})/.exec(url);
  if (youtube) return `https://www.youtube-nocookie.com/embed/${youtube[1]}`;
  const vimeo = /^https:\/\/(?:www\.)?vimeo\.com\/(\d+)/.exec(url);
  return vimeo ? `https://player.vimeo.com/video/${vimeo[1]}?dnt=1` : null;
}

/** Sottotitoli .srt nel formato .vtt, l'unico che i browser leggono: cambia l'intestazione e la virgola dei millesimi. */
export function sottotitoliInVtt(v: string): string {
  const righe = v.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n").trim();
  if (/^WEBVTT(\s|$)/.test(righe)) return `${righe}\n`;
  const convertite = righe.replace(/^(\d{1,2}:\d{2}:\d{2}),(\d{3})\s*-->\s*(\d{1,2}:\d{2}:\d{2}),(\d{3})/gm, "$1.$2 --> $3.$4");
  if (!/^\d{1,2}:\d{2}:\d{2}\.\d{3} --> /m.test(convertite)) throw new Error("Non sembra un file di sottotitoli: serve un .vtt o un .srt.");
  return `WEBVTT\n\n${convertite}\n`;
}

/** Vero se chi non sente ha un'alternativa a un video o a un audio. I video di altri siti hanno sottotitoli propri, da controllare lì. */
export const haAlternativa = (b: Blocco): boolean =>
  (b.tipo !== "video" && b.tipo !== "audio") || !URL_FILE.test(b.url) || (b.tipo === "video" && !!b.sottotitoli) || !!b.trascrizione?.trim();

const TITOLI_RIQUADRO = { info: "Da sapere", attenzione: "Attenzione", esempio: "Esempio" } as const;

/**
 * HTML di un blocco. `risolvi` trasforma gli indirizzi dei file caricati
 * (nei pacchetti SCORM diventano percorsi relativi). La domanda di
 * autoverifica è interattiva: la disegnano il lettore e il pacchetto SCORM.
 */
export function bloccoInHtml(b: Blocco, opzioni: { risolvi?: (url: string) => string; incorpora?: boolean } = {}): string {
  const indirizzo = (url: string) => neutralizza((opzioni.risolvi ?? ((u: string) => u))(url));
  const collegamento = (url: string, etichetta: string) =>
    `<a class="b-file" href="${indirizzo(url)}" target="_blank" rel="noopener noreferrer">${neutralizza(etichetta)}</a>`;
  const multimediale = (tag: "video" | "audio", titolo: string, traccia = "") =>
    `<figure><${tag} controls preload="metadata" aria-label="${neutralizza(titolo || (tag === "video" ? "Video" : "Audio"))}" src="${indirizzo("url" in b ? b.url : "")}">${traccia}</${tag}>${titolo ? `<figcaption>${neutralizza(titolo)}</figcaption>` : ""}</figure>`;
  const conTrascrizione = (html: string, trascrizione?: string) =>
    trascrizione?.trim() ? `${html}<details class="b-espandibile"><summary>Trascrizione</summary>${testoInHtml(trascrizione)}</details>` : html;
  switch (b.tipo) {
    case "titolo":
      return `<h2>${neutralizza(b.testo)}</h2>`;
    case "testo":
      return testoInHtml(b.testo);
    case "immagine":
      if (!b.url) return "";
      return `<figure><img src="${indirizzo(b.url)}" alt="${neutralizza(b.descrizione)}" loading="lazy">${
        b.didascalia ? `<figcaption>${neutralizza(b.didascalia)}</figcaption>` : ""
      }</figure>`;
    case "video": {
      if (!b.url) return "";
      const incorporato = videoIncorporabile(b.url);
      if (incorporato && opzioni.incorpora !== false) {
        return conTrascrizione(`<div class="b-video"><iframe src="${neutralizza(incorporato)}" title="${neutralizza(b.titolo || "Video")}" allow="fullscreen; picture-in-picture" loading="lazy" referrerpolicy="strict-origin-when-cross-origin"></iframe></div>`, b.trascrizione);
      }
      if (!b.url.startsWith("/file/")) return conTrascrizione(collegamento(b.url, b.titolo || "Guarda il video"), b.trascrizione);
      return conTrascrizione(
        multimediale("video", b.titolo, b.sottotitoli ? `<track kind="captions" srclang="it" label="Italiano" src="${indirizzo(b.sottotitoli)}" default>` : ""),
        b.trascrizione,
      );
    }
    case "audio":
      if (!b.url) return "";
      return conTrascrizione(multimediale("audio", b.titolo), b.trascrizione);
    case "file":
      return b.url ? collegamento(b.url, b.titolo || "Scarica il file") : "";
    case "riquadro":
      return `<aside class="b-riquadro b-${b.stile}"><strong>${TITOLI_RIQUADRO[b.stile]}</strong>${testoInHtml(b.testo)}</aside>`;
    case "espandibile":
      return `<details class="b-espandibile"><summary>${neutralizza(b.titolo)}</summary>${testoInHtml(b.testo)}</details>`;
    case "domanda":
      return "";
  }
}

/** Identificativi dei file caricati usati nei blocchi. */
export function fileUsati(blocchi: readonly Blocco[]): string[] {
  const indirizzi = blocchi.flatMap((b) => ("url" in b ? [b.url, (b.tipo === "video" && b.sottotitoli) || ""] : []));
  return [...new Set(indirizzi.filter((url) => URL_FILE.test(url)).map((url) => url.slice("/file/".length)))];
}
