import type { RegoleRegione } from "./tipi.ts";

// D.D. n. 554 del 26.9.2025, sezione 6 "Linee guida per la FAD".
// Da acquisire: D.D. n. 351 del 18.6.2025 ("Tracciatura della FAD"), che
// dovrebbe precisare log e report richiesti nei controlli.
export const regolePiemonte: RegoleRegione = {
  regione: "Piemonte",
  stato: "bozza da validare",
  oreMassimeGiornaliere: null,
  pausa: null,
  verificaPresenzaPopup: null,
  ritardoMassimoMinuti: null,
  uscitaAnticipataMassimaMinuti: null,
  giorniFruizioneAsincrona: null,
  conservazioneReportMesi: null,
  quotaFad: {
    regolamentati: { requisito: "PIE-04", massimaPercentuale: 50, su: "ore di teoria", sincronaPercentuale: 40, asincronaPercentuale: 10 },
    nonRegolamentati: { requisito: "PIE-03", massimaPercentuale: 50, su: "ore di teoria", soloSincrona: true },
  },
  requisiti: ["COM-01", "PIE-01", "PIE-02", "PIE-03", "PIE-04", "PIE-05"],
  fonti: [
    "https://www.regione.piemonte.it/governo/bollettino/abbonati/2025/40/attach/dda1500000554_11600.pdf",
  ],
};
