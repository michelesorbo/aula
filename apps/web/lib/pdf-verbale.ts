// Verbale della verifica finale (ASR-06), precompilato con i dati registrati da
// Aula. Gli elementi seguono l'Accordo 59/CSR, parte I, punto 5: il confronto è in
// docs/CORSI-SICUREZZA.md. Va controllato e firmato: Aula non decide se basta.
import { QUOTA_RISPOSTE_ESATTE, type RigaVerbale, type VerbaleVerifica } from "./dominio.ts";
import { data, dataOra, MODALITA_CORSO, minuti } from "./formato.ts";
import { creaPdf, MARGINE, nomePdf, scriviTabella, scriviTitolo, TENUE, type Pdf } from "./pdf.ts";

const ESITI = { superato: "Superata", non_superato: "Non superata", da_correggere: "In correzione", non_svolta: "Non svolta" };
/** Spazio da compilare a mano. */
const DA_SCRIVERE = "_".repeat(38);

export const nomeFileVerbale = (verbale: VerbaleVerifica): string => nomePdf("verbale-verifica-finale", verbale.edizione.id);

export function creaPdfVerbale(verbale: VerbaleVerifica, generatoIl: Date): Promise<Buffer> {
  const { ente, edizione, moduli, prove } = verbale;
  const titolo = `Verbale della verifica finale · ${edizione.id}`;
  return creaPdf({ titolo, oggetto: edizione.corso, autore: ente.nome, generatoIl }, (doc) => {
    doc.font("Helvetica-Bold").fontSize(16).text("Verbale della verifica finale");
    doc.font("Helvetica").fontSize(12).text(edizione.corso);
    doc.moveDown(0.4).fontSize(9).fillColor(TENUE);
    doc.text(["Soggetto formatore: " + ente.nome, ente.sede, ente.codiceFiscale && `codice fiscale ${ente.codiceFiscale}`].filter(Boolean).join(", "));
    doc.text(
      `Edizione ${edizione.id} · ${edizione.regione} · docente ${edizione.docente} · ${data(edizione.dataInizio)} – ${data(edizione.dataFine)}`,
    );
    doc.text([edizione.riferimentoNormativo, `${edizione.oreTotali} ore`, `modalità: ${MODALITA_CORSO[edizione.modalita]!.toLowerCase()}`].filter(Boolean).join(" · "));
    if (moduli.length > 0) doc.text(`Attività online per modulo: ${moduli.map((m) => `${m.titolo} (${minuti(m.minuti)})`).join("; ")}`);
    doc.text(`Compilato da Aula il ${dataOra(generatoIl)} con i dati registrati dal server. Da controllare e firmare.`);

    for (const prova of prove) scriviProva(doc, prova, edizione);
    scriviFirme(doc, verbale);
  });
}

function scriviProva(doc: Pdf, { titolo, online, righe }: VerbaleVerifica["prove"][number], edizione: VerbaleVerifica["edizione"]): void {
  scriviTitolo(doc, titolo);
  const soglia = `frequenza minima del corso ${edizione.sogliaFrequenza}%`;
  if (online) {
    doc.text(
      [
        `${online.domande} ${online.domande === 1 ? "domanda" : "domande"}`,
        `si supera con ${online.soglia} su 100`,
        online.tempoMinuti ? `${online.tempoMinuti} minuti di tempo` : "senza limite di tempo",
        online.tentativiMassimi ? `al massimo ${online.tentativiMassimi} tentativi` : "tentativi senza limite",
        soglia,
      ].join(" · "),
    );
  } else {
    doc.text(`Colloquio, simulazione o prova pratica svolti fuori da Aula: esiti e argomenti si scrivono a mano · ${soglia}`);
  }
  const giorni = [...new Set(righe.flatMap((r) => (r.consegnataIl ? [r.consegnataIl.getTime()] : [])).sort((a, b) => a - b).map((t) => data(new Date(t))))];
  doc.moveDown(0.4);
  doc.text(`Data della verifica: ${giorni.length > 0 ? giorni.join(", ") : DA_SCRIVERE}`);
  // Aula sa quando la prova è stata consegnata, non da dove: il luogo è certo solo se il corso è tutto online.
  doc.text(`Luogo della verifica: ${online && edizione.modalita === "e-learning" ? "a distanza, sulla piattaforma Aula" : DA_SCRIVERE}`);
  doc.moveDown(0.6);
  if (righe.length === 0) {
    doc.text("Nessun allievo iscritto.");
    return;
  }

  const ammessi = righe.filter((r) => r.ammesso);
  const esclusi = righe.filter((r) => !r.ammesso);
  doc.font("Helvetica-Bold").text(`Ammessi alla verifica: ${ammessi.length} su ${righe.length} iscritti`).font("Helvetica").moveDown(0.3);
  if (ammessi.length > 0) {
    if (online) scriviEsiti(doc, ammessi);
    else {
      scriviTabella(doc, ["*", 110, 60, 80, 90], ["Allievo", "Codice fiscale", "Frequenza", "Data", "Esito"], ammessi.map((r) => [...anagrafica(r), "", ""]));
    }
  }
  doc.moveDown(0.6).font("Helvetica").fontSize(9);
  if (online) {
    const conta = (esito: keyof typeof ESITI) => ammessi.filter((r) => r.esito === esito).length;
    doc.text(`Superata da ${conta("superato")} · non superata da ${conta("non_superato")} · in correzione ${conta("da_correggere")} · non svolta da ${conta("non_svolta")}`);
  }
  if (esclusi.length > 0) doc.text(`Non ammessi, frequenza sotto il ${edizione.sogliaFrequenza}%: ${esclusi.map((r) => `${r.allievo.nome} (${r.frequenza}%)`).join(", ")}.`);

  const segnala = (testo: string, chi: RigaVerbale[]) => {
    if (chi.length > 0) doc.text(`Da controllare, ${testo}: ${chi.map((r) => r.allievo.nome).join(", ")}.`);
  };
  segnala(`prova svolta con frequenza sotto il ${edizione.sogliaFrequenza}%`, ammessi.filter((r) => !r.frequenzaRaggiunta && r.esito !== "non_svolta"));
  if (edizione.sicurezzaLavoro) {
    const poche = ({ esatte }: RigaVerbale) => esatte !== null && esatte.numero * 100 < esatte.domande * QUOTA_RISPOSTE_ESATTE;
    segnala(`prova superata con meno del ${QUOTA_RISPOSTE_ESATTE}% di risposte esatte`, ammessi.filter((r) => r.esito === "superato" && poche(r)));
  }
}

const anagrafica = (r: RigaVerbale): string[] => [r.allievo.nome, r.allievo.codiceFiscale ?? "manca", `${r.frequenza}%`];

function scriviEsiti(doc: Pdf, righe: RigaVerbale[]): void {
  const destra = (width: number) => ({ width, align: { x: "right" as const } });
  scriviTabella(
    doc,
    ["*", 100, destra(40), 88, destra(36), destra(46), destra(38), 62],
    ["Allievo", "Codice fiscale", "Freq.", "Consegnata il", "Prove", "Esatte", "Punti", "Esito"],
    righe.map((r) => [
      ...anagrafica(r),
      r.consegnataIl ? dataOra(r.consegnataIl) : "",
      String(r.tentativi),
      r.esatte ? `${r.esatte.numero}/${r.esatte.domande}` : "",
      r.punteggio === null ? "" : r.punteggio.toLocaleString("it-IT"),
      ESITI[r.esito],
    ]),
  );
}

function scriviFirme(doc: Pdf, { edizione, prove }: VerbaleVerifica): void {
  const aMano = prove.some((p) => !p.online);
  const righe = aMano ? 7 : 3;
  // Annotazioni e firme restano insieme: se non ci stanno, vanno su una pagina nuova.
  if (doc.y > doc.page.height - MARGINE - (140 + righe * 20)) doc.addPage();
  scriviTitolo(doc, aMano ? "Argomenti trattati e annotazioni" : "Annotazioni");
  const larghezza = doc.page.width - 2 * MARGINE;
  const riga = (x: number, y: number, larga: number) => doc.moveTo(x, y).lineTo(x + larga, y).lineWidth(0.5).strokeColor(TENUE).stroke();
  for (let i = 1; i <= righe; i++) riga(MARGINE, doc.y + i * 20, larghezza);
  const y = doc.y + righe * 20 + 50;
  // L'Accordo chiede la firma del responsabile del progetto formativo; quella del docente è in più.
  const firme: Array<[string, number]> = [
    ["Luogo e data del verbale", 130],
    ["Firma del docente", 130],
    [edizione.sicurezzaLavoro ? `Firma del responsabile del progetto formativo\n${edizione.responsabile || "(nome da indicare)"}` : "Firma del responsabile", larghezza - 300],
  ];
  let x = MARGINE;
  for (const [testo, larga] of firme) {
    riga(x, y, larga);
    doc.font("Helvetica").fontSize(8).fillColor(TENUE).text(testo, x, y + 4, { width: larga });
    x += larga + 20;
  }
}
