// Verbale della verifica finale (ASR-06), precompilato con i dati registrati da
// Aula. Va controllato e firmato: Aula non decide se basta per la Regione.
import type { VerbaleVerifica } from "./dominio.ts";
import { data, dataOra } from "./formato.ts";
import { creaPdf, MARGINE, nomePdf, scriviTabella, scriviTitolo, TENUE, type Pdf } from "./pdf.ts";

const ESITI = { superato: "Superata", non_superato: "Non superata", da_correggere: "In correzione", non_svolta: "Non svolta" };

export const nomeFileVerbale = (verbale: VerbaleVerifica): string => nomePdf("verbale-verifica-finale", verbale.edizione.id);

export function creaPdfVerbale(verbale: VerbaleVerifica, generatoIl: Date): Promise<Buffer> {
  const { ente, edizione, prove } = verbale;
  const titolo = `Verbale della verifica finale · ${edizione.id}`;
  return creaPdf({ titolo, oggetto: edizione.corso, autore: ente.nome, generatoIl }, (doc) => {
    doc.font("Helvetica-Bold").fontSize(16).text("Verbale della verifica finale");
    doc.font("Helvetica").fontSize(12).text(edizione.corso);
    doc.moveDown(0.4).fontSize(9).fillColor(TENUE);
    doc.text([ente.nome, ente.sede].filter(Boolean).join(", "));
    doc.text(
      `Edizione ${edizione.id} · ${edizione.regione} · docente ${edizione.docente} · ${data(edizione.dataInizio)} – ${data(edizione.dataFine)} · ${edizione.oreTotali} ore`,
    );
    if (edizione.riferimentoNormativo) doc.text(edizione.riferimentoNormativo);
    doc.text(`Compilato da Aula il ${dataOra(generatoIl)} con i dati registrati dal server. Da controllare e firmare.`);

    for (const prova of prove) {
      scriviTitolo(doc, prova.titolo);
      doc.text(
        [
          `${prova.domande} ${prova.domande === 1 ? "domanda" : "domande"}`,
          `si supera con ${prova.soglia} su 100`,
          prova.tempoMinuti ? `${prova.tempoMinuti} minuti di tempo` : "senza limite di tempo",
          prova.tentativiMassimi ? `al massimo ${prova.tentativiMassimi} tentativi` : "tentativi senza limite",
          `frequenza minima del corso ${edizione.sogliaFrequenza}%`,
        ].join(" · "),
      );
      doc.moveDown(0.6);
      if (prova.righe.length === 0) {
        doc.text("Nessun allievo iscritto.");
        continue;
      }
      scriviTabella(
        doc,
        ["*", 100, 60, 88, { width: 50, align: { x: "right" } }, { width: 50, align: { x: "right" } }, 62],
        ["Allievo", "Codice fiscale", "Frequenza", "Consegnata il", "Tentativi", "Punti", "Esito"],
        prova.righe.map((r) => [
          r.allievo.nome,
          r.allievo.codiceFiscale ?? "manca",
          `${r.frequenza}%`,
          r.consegnataIl ? dataOra(r.consegnataIl) : "",
          String(r.tentativi),
          r.punteggio === null ? "" : r.punteggio.toLocaleString("it-IT"),
          ESITI[r.esito],
        ]),
      );
      const conta = (esito: keyof typeof ESITI) => prova.righe.filter((r) => r.esito === esito).length;
      doc.moveDown(0.6).font("Helvetica").fontSize(9).text(
        `Iscritti ${prova.righe.length} · superata da ${conta("superato")} · non superata da ${conta("non_superato")} · in correzione ${conta("da_correggere")} · non svolta da ${conta("non_svolta")}`,
      );
      const sotto = prova.righe.filter((r) => !r.frequenzaRaggiunta && r.esito !== "non_svolta");
      if (sotto.length > 0) doc.text(`Da controllare, prova svolta con frequenza sotto il ${edizione.sogliaFrequenza}%: ${sotto.map((r) => r.allievo.nome).join(", ")}.`);
    }
    scriviFirme(doc);
  });
}

function scriviFirme(doc: Pdf): void {
  // Annotazioni e firme restano insieme: se non ci stanno, vanno su una pagina nuova.
  if (doc.y > doc.page.height - MARGINE - 190) doc.addPage();
  scriviTitolo(doc, "Annotazioni");
  const larghezza = doc.page.width - 2 * MARGINE;
  const riga = (x: number, y: number, larga: number) => doc.moveTo(x, y).lineTo(x + larga, y).lineWidth(0.5).strokeColor(TENUE).stroke();
  for (let i = 1; i <= 3; i++) riga(MARGINE, doc.y + i * 20, larghezza);
  const y = doc.y + 110;
  const colonna = (larghezza - 40) / 3;
  ["Luogo e data", "Firma del docente", "Firma del responsabile"].forEach((testo, i) => {
    const x = MARGINE + i * (colonna + 20);
    riga(x, y, colonna);
    doc.font("Helvetica").fontSize(8).fillColor(TENUE).text(testo, x, y + 4, { width: colonna, lineBreak: false });
  });
}
