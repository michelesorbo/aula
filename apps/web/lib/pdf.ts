// Base comune dei PDF generati dal server con pdfkit (https://pdfkit.org).
//
// Font standard del PDF (Helvetica): nessun file di font da distribuire, e la
// codifica WinAnsi copre le lettere accentate italiane. pdfkit è tra i
// `serverExternalPackages` di next.config.ts: legge le metriche dei font dalla
// sua cartella, che non deve finire nel bundle.
import PDFDocument from "pdfkit";

export type Pdf = PDFKit.PDFDocument;
export const MARGINE = 50;
export const TENUE = "#555555";
const BORDO = "#c8ced6";
const FONDO_INTESTAZIONE = "#eef1f5";

type OpzioniTabella = PDFKit.Mixins.TableOptionsWithData & {
  /** Righe di intestazione ripetute a ogni pagina (pdfkit ≥ 0.18, non ancora in @types/pdfkit). */
  headerRows?: number;
};

/** Crea il documento A4, lo fa riempire da `scrivi` e aggiunge "pagina N di M" a ogni pagina. */
export function creaPdf(dati: { titolo: string; oggetto: string; autore: string; generatoIl: Date }, scrivi: (doc: Pdf) => void): Promise<Buffer> {
  const doc = new PDFDocument({
    size: "A4",
    margin: MARGINE,
    bufferPages: true, // per scrivere "pagina N di M" alla fine
    lang: "it-IT",
    info: { Title: dati.titolo, Author: dati.autore || "Aula", Subject: dati.oggetto, CreationDate: dati.generatoIl },
  });
  const pezzi: Buffer[] = [];
  const completato = new Promise<Buffer>((resolve, reject) => {
    doc.on("data", (pezzo: Buffer) => pezzi.push(pezzo));
    doc.on("end", () => resolve(Buffer.concat(pezzi)));
    doc.on("error", reject);
  });

  scrivi(doc);

  const pagine = doc.bufferedPageRange();
  for (let i = 0; i < pagine.count; i++) {
    doc.switchToPage(pagine.start + i);
    // Il piè di pagina sta nel margine inferiore: senza azzerarlo pdfkit aprirebbe una pagina nuova.
    const margineInferiore = doc.page.margins.bottom;
    doc.page.margins.bottom = 0;
    doc
      .font("Helvetica")
      .fontSize(8)
      .fillColor(TENUE)
      .text(`Aula · ${dati.titolo} · pagina ${i + 1} di ${pagine.count}`, MARGINE, doc.page.height - MARGINE / 2 - 8, {
        width: doc.page.width - 2 * MARGINE,
        align: "center",
        lineBreak: false,
      });
    doc.page.margins.bottom = margineInferiore;
  }
  doc.end();
  return completato;
}

export function scriviTitolo(doc: Pdf, testo: string): void {
  doc.x = MARGINE;
  doc.moveDown(1).font("Helvetica-Bold").fontSize(13).fillColor("black").text(testo);
  doc.moveDown(0.3).font("Helvetica").fontSize(9);
}

/** Tabella con l'intestazione ripetuta a ogni pagina. */
export function scriviTabella(doc: Pdf, colonne: OpzioniTabella["columnStyles"], intestazioni: string[], righe: string[][]): void {
  const opzioni: OpzioniTabella = {
    headerRows: 1,
    columnStyles: colonne!,
    rowStyles: (i) => (i === 0 ? { backgroundColor: FONDO_INTESTAZIONE } : undefined),
    defaultStyle: { border: { bottom: 0.5 }, borderColor: BORDO, padding: 4 },
    data: [intestazioni.map((testo) => ({ text: testo, font: { src: "Helvetica-Bold" }, type: "TH" as const })), ...righe],
  };
  doc.font("Helvetica").table(opzioni);
  doc.x = MARGINE;
}

/** Risposta HTTP con un PDF da aprire nel browser; contiene dati personali, quindi niente cache. */
export const rispostaPdf = (pdf: Buffer, nome: string): Response =>
  new Response(new Uint8Array(pdf), {
    headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="${nome}"`, "Cache-Control": "private, no-store" },
  });

/** Nome del file proposto al browser: solo lettere, cifre e trattini. */
export const nomePdf = (...parti: Array<string | undefined>): string => `${parti.filter(Boolean).join("-").replace(/[^A-Za-z0-9-]/g, "_")}.pdf`;
