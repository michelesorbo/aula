import type { RegoleRegione } from "./tipi.ts";

// DGR n. 133 del 28.3.2022, Allegato 2. Da validare: il "20%" citato nel testo,
// la conservazione dei dati (non trovata) e le linee guida 2026 non lette.
export const regoleCalabria: RegoleRegione = {
  regione: "Calabria",
  stato: "bozza da validare",
  oreMassimeGiornaliere: 8,
  pausa: { minuti: 15, ogniMinuti: 120 },
  verificaPresenzaPopup: true,
  ritardoMassimoMinuti: null,
  uscitaAnticipataMassimaMinuti: null,
  giorniFruizioneAsincrona: null,
  conservazioneReportMesi: null,
  quotaFad: {
    regolamentati: { massimaPercentuale: 50, su: "ore di teoria", sincronaPercentuale: 40, asincronaPercentuale: 10 },
    nonRegolamentati: null,
  },
  requisiti: ["COM-01", "CAL-01", "CAL-02", "CAL-03", "CAL-04", "CAL-05", "CAL-06", "CAL-07", "CAL-08"],
  fonti: [
    "https://www.regione.calabria.it/wp-content/uploads/2022/04/dgr-n.-133_2022.pdf",
    "https://www.regione.calabria.it/wp-content/uploads/2021/11/allegato_a--decreto-n.-8361.pdf",
  ],
};
