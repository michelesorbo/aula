import type { RegoleRegione } from "./tipi.ts";

// Manuale operativo per la formazione professionale autofinanziata (SILF),
// attuativo della D.G.R. 294/2018; Linee guida PR Campania FSE+ 2021-2027 v. 2.
// Da validare (docs/VALIDAZIONE-REGIONI.md): base attuale per la distanza (D2), i 30 e
// 15 minuti, che nell'atto sono i tempi dell'ente per registrare le assenze (D10),
// limiti di orario (D11), quote degli autofinanziati (D13), conservazione FSE+ (D23).
export const regoleCampania: RegoleRegione = {
  regione: "Campania",
  stato: "bozza da validare",
  oreMassimeGiornaliere: null,
  pausa: null,
  verificaPresenzaPopup: null,
  ritardoMassimoMinuti: 30,
  uscitaAnticipataMassimaMinuti: 15,
  giorniFruizioneAsincrona: 7,
  conservazioneReportMesi: 3,
  quotaFad: {
    regolamentati: null,
    nonRegolamentati: null,
    fsePlus: { requisito: "CAM-07", massimaPercentuale: 40, su: "ore totali" },
  },
  requisiti: ["CAM-01", "CAM-02", "CAM-03", "CAM-04", "CAM-05", "CAM-06", "CAM-07"],
  fonti: [
    "https://burc.regione.campania.it/eBurcWeb/directServlet?DOCUMENT_ID=127895&ATTACH_ID=191062",
    "https://fse.regione.campania.it/wp-content/uploads/2024/05/Linee-guida-per-i-beneficiari.pdf",
  ],
};
