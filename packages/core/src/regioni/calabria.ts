import type { RegoleRegione } from "./tipi.ts";

// DGR n. 133 del 28.3.2022, Allegato 2. Da validare (docs/VALIDAZIONE-REGIONI.md):
// se vale ancora dopo la L.R. 51/2025 (D1), il 40% trattato come massimo (D4), blocco
// e pausa automatica (D6), quota dei non regolamentati (D8), conservazione (D23).
export const regoleCalabria: RegoleRegione = {
  regione: "Calabria",
  stato: "bozza da validare",
  oreMassimeGiornaliere: 8,
  pausa: { minuti: 15, ogniMinuti: 120 },
  // All. 2, art. 4 c. 2 lett. d: il pop-up blocca il tempo finché l'allievo non
  // clicca. L'atto non fissa frequenza né tempo di risposta: 15 e 2 minuti sono
  // valori in bozza, da validare. La frequenza deve restare sotto la pausa
  // massima di 30 minuti tra eventi SCORM usata da frequenza/report.ts.
  verificaPresenzaPopup: { ogniMinuti: 15, rispostaEntroMinuti: 2 },
  ritardoMassimoMinuti: null,
  uscitaAnticipataMassimaMinuti: null,
  giorniFruizioneAsincrona: null,
  conservazioneReportMesi: null,
  quotaFad: {
    regolamentati: { requisito: "COM-01", massimaPercentuale: 50, su: "ore di teoria", sincronaPercentuale: 40, asincronaPercentuale: 10 },
    nonRegolamentati: null,
  },
  requisiti: ["COM-01", "CAL-01", "CAL-02", "CAL-03", "CAL-04", "CAL-05", "CAL-06", "CAL-07", "CAL-08"],
  fonti: [
    "https://www.regione.calabria.it/wp-content/uploads/2022/04/dgr-n.-133_2022.pdf",
    "https://www.regione.calabria.it/wp-content/uploads/2021/11/allegato_a--decreto-n.-8361.pdf",
  ],
};
