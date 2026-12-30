// Report PDF di fine corso (CAL-07). Stessi dati della pagina del registro:
// programma e calendario dell'edizione, poi per ogni allievo un collegamento per
// riga, totali, avvisi da controllare, contenuti SCORM.
import type { RegistroEdizione, SchedaRegistro } from "./dominio.ts";
import { data, dataOra, giaContati, minuti, ora, STATI_TENTATIVO, TIPI_LEZIONE } from "./formato.ts";
import { creaPdf, MARGINE, nomePdf, scriviTabella, scriviTitolo, TENUE, type Pdf } from "./pdf.ts";

export const nomeFilePdf = (registro: RegistroEdizione, allievoId?: string): string => nomePdf("report-fine-corso", registro.edizione.id, allievoId);

/**
 * Genera il PDF del registro. `allievoId` va passato quando il registro è stato
 * caricato per un solo allievo: finisce nel titolo e nel piè di pagina, e la
 * scheda si può consegnare da sola, senza programma e calendario.
 */
export function creaPdfRegistro(registro: RegistroEdizione, opzioni: { generatoIl: Date; allievoId?: string }): Promise<Buffer> {
  const { ente, edizione, regole, schede } = registro;
  const titolo = `Report di fine corso · ${edizione.id}${opzioni.allievoId ? ` · ${opzioni.allievoId}` : ""}`;

  return creaPdf({ titolo, oggetto: `${edizione.corso}: presenze e fruizione per allievo`, autore: ente, generatoIl: opzioni.generatoIl }, (doc) => {
    doc.font("Helvetica-Bold").fontSize(16).text("Report di fine corso");
    doc.font("Helvetica").fontSize(12).text(edizione.corso);
    doc.moveDown(0.4).fontSize(9).fillColor(TENUE);
    if (ente) doc.text(ente);
    doc.text(
      `Edizione ${edizione.id} · ${edizione.regione} · docente ${edizione.docente} · ` +
        `${data(edizione.dataInizio)} – ${data(edizione.dataFine)} · ${edizione.oreTotali} ore`,
    );
    if (edizione.riferimentoNormativo) doc.text(edizione.riferimentoNormativo);
    doc.text(
      `Orari in ora italiana, misurati dal server. Gli avvisi applicano le regole di ${regole.regione} ` +
        `(${regole.stato}): sono casi da controllare, non un giudizio di conformità.`,
    );
    doc.text(`Generato il ${dataOra(opzioni.generatoIl)}.`);
    doc.fillColor("black");

    if (!opzioni.allievoId) {
      scriviProgramma(doc, registro);
      scriviCalendario(doc, registro);
      scriviQuote(doc, registro);
      if (schede.length > 0) doc.addPage();
    }

    if (schede.length === 0) doc.moveDown().fontSize(10).text("Nessun allievo iscritto.");
    schede.forEach((scheda, i) => {
      // Un allievo per pagina: le schede si possono consegnare separate.
      if (i > 0) doc.addPage();
      else if (opzioni.allievoId) doc.moveDown(1.2);
      scriviScheda(doc, scheda, edizione.chiedePresaVisione);
    });
  });
}

function scriviProgramma(doc: Pdf, { programma }: RegistroEdizione): void {
  scriviTitolo(doc, "Programma");
  if (programma.length === 0) doc.text("Nessuna attività online.");
  for (const modulo of programma) {
    doc.font("Helvetica-Bold").text(modulo.titolo).font("Helvetica");
    for (const l of modulo.lezioni) doc.text(`${l.titolo} (${TIPI_LEZIONE[l.tipo] ?? l.tipo}, ${l.durata_minuti} min)`, { indent: 10 });
    doc.moveDown(0.4);
  }
}

/** Ore previste e quote di formazione a distanza, sotto il calendario. */
function scriviQuote(doc: Pdf, { fad }: RegistroEdizione): void {
  const { sincrona, asincrona, presenza } = fad.previste;
  doc.moveDown(0.6).font("Helvetica").fontSize(9);
  doc.text(`Ore previste: in presenza ${minuti(presenza)} · in videoconferenza ${minuti(sincrona)} · online asincrone ${minuti(asincrona)}`);
  for (const avviso of fad.avvisi) {
    doc.font("Helvetica-Bold").text(`${avviso.requisito}  `, { continued: true });
    doc.font("Helvetica").text(avviso.messaggio);
  }
}

function scriviCalendario(doc: Pdf, { sessioni }: RegistroEdizione): void {
  scriviTitolo(doc, "Calendario");
  if (sessioni.length === 0) {
    doc.text("Nessuna lezione in aula o in diretta.");
    return;
  }
  scriviTabella(
    doc,
    ["*", 70, 70, 120, 74],
    ["Lezione", "Giorno", "Orario", "Dove", "Stato"],
    sessioni.map((s) => [
      s.titolo,
      data(s.inizio_previsto),
      `${ora(s.inizio_previsto)}-${ora(s.fine_prevista)}`,
      s.modalita === "presenza" ? `In presenza${s.luogo ? `, ${s.luogo}` : ""}` : s.piattaforma || "Videoconferenza",
      s.chiusa_il ? "Conclusa" : "Non conclusa",
    ]),
  );
}

function scriviScheda(doc: Pdf, scheda: SchedaRegistro, chiedePresaVisione: boolean): void {
  const { allievo, righe, totali, frequenza, attivita, avvisi, contenutiScorm, presaVisione } = scheda;
  doc.x = MARGINE;
  doc.font("Helvetica-Bold").fontSize(13).fillColor("black").text(`${allievo.nome}  `, { continued: true });
  doc.font("Helvetica").fontSize(10).fillColor(TENUE).text(allievo.id);
  // La riga continua prende l'altezza del font più piccolo: si recupera lo spazio del titolo.
  doc.moveDown(0.3).fillColor("black").text(
    `Sincrona ${minuti(totali.sincrona)} · asincrona ${minuti(totali.asincrona)} · totale ${minuti(totali.totale)} (${frequenza}% delle ore) · ` +
      `attività completate ${attivita.completate} di ${attivita.totale}`,
  );

  if (chiedePresaVisione) doc.text(presaVisione ? `Scheda del corso letta il ${dataOra(presaVisione)}` : "Scheda del corso non ancora confermata");

  if (avvisi.length > 0) {
    doc.moveDown(0.4).fontSize(9);
    for (const avviso of avvisi) {
      doc.font("Helvetica-Bold").text(`${avviso.requisito}  `, { continued: true });
      doc.font("Helvetica").text(avviso.messaggio);
    }
  }

  doc.moveDown(0.6).fontSize(9);
  if (righe.length === 0) {
    doc.font("Helvetica").text("Nessun collegamento registrato.");
  } else {
    scriviTabella(
      doc,
      [62, 70, { width: 44, align: { x: "right" } }, 60, "*"],
      ["Giorno", "Fascia oraria", "Minuti", "Modalità", "Attività"],
      righe.map((r) => [data(r.giorno), r.fasciaOraria, String(r.durataMinuti), r.modalita, r.attivita + giaContati(r)]),
    );
  }

  if (contenutiScorm.length > 0) {
    const elenco = contenutiScorm
      .map((t) => `${t.titolo} (${STATI_TENTATIVO[t.stato] ?? t.stato}${t.punteggio ? `, ${t.punteggio}` : ""})`)
      .join("; ");
    doc.moveDown(0.6).font("Helvetica").fontSize(9).fillColor(TENUE).text(`Contenuti SCORM: ${elenco}`);
    doc.fillColor("black");
  }
}
