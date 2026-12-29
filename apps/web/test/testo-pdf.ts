import { inflateSync } from "node:zlib";

/** Testo visibile del PDF: le stringhe dei comandi TJ, flussi decompressi, codifica WinAnsi. */
export function testoPdf(pdf: Buffer): string {
  const winAnsi = new TextDecoder("windows-1252");
  const righe: string[] = [];
  for (const flusso of pdf.toString("latin1").matchAll(/stream\r?\n([\s\S]*?)\r?\nendstream/g)) {
    let contenuto: string;
    try {
      contenuto = inflateSync(Buffer.from(flusso[1]!, "latin1")).toString("latin1");
    } catch {
      continue; // flusso non compresso o non di testo
    }
    for (const tj of contenuto.matchAll(/\[([^\]]*)\]\s*TJ/g)) {
      righe.push([...tj[1]!.matchAll(/<([0-9a-fA-F]*)>/g)].map((h) => winAnsi.decode(Buffer.from(h[1]!, "hex"))).join(""));
    }
  }
  return righe.join("\n");
}
