// Regole regionali su frequenza e FAD.
// Fonte: REQUISITI-NORMATIVI.md, bozza NON validata. I valori servono a
// segnalare situazioni da controllare, non a dichiarare la conformità.

export type Regione = "Calabria" | "Campania" | "Piemonte";

export type QuotaFad = {
  /** ID del requisito in REQUISITI-NORMATIVI.md. */
  requisito: string;
  /** Quota massima di ore in FAD sul totale indicato, in percentuale. */
  massimaPercentuale: number;
  su: "ore di teoria" | "ore totali";
  sincronaPercentuale?: number;
  asincronaPercentuale?: number;
  soloSincrona?: boolean;
};

export type RegoleRegione = {
  regione: Regione;
  stato: "bozza da validare";
  /** Ore massime di FAD in un giorno (CAL-03). */
  oreMassimeGiornaliere: number | null;
  /** Pausa obbligatoria (CAL-03): `minuti` ogni `ogniMinuti` di collegamento. */
  pausa: { minuti: number; ogniMinuti: number } | null;
  /**
   * Richiesta periodica di conferma della presenza nella fruizione asincrona
   * (CAL-03): compare `ogniMinuti` dopo l'avvio o l'ultima conferma. Il tempo tra
   * la comparsa e il clic non si conta. Negli SCORM, senza clic entro
   * `rispostaEntroMinuti` si registra la mancata risposta. `null`: non prevista.
   */
  verificaPresenzaPopup: { ogniMinuti: number; rispostaEntroMinuti: number } | null;
  /** Ritardo oltre il quale l'ingresso vale come assenza (CAM-05). */
  ritardoMassimoMinuti: number | null;
  /** Uscita anticipata oltre la quale si registra l'assenza (CAM-05). */
  uscitaAnticipataMassimaMinuti: number | null;
  /** Giorni per la fruizione asincrona dalla calendarizzazione (CAM-06). */
  giorniFruizioneAsincrona: number | null;
  /** Conservazione minima dei report, in mesi dalla fine dell'attività (CAM-02). */
  conservazioneReportMesi: number | null;
  quotaFad: { regolamentati: QuotaFad | null; nonRegolamentati: QuotaFad | null; fsePlus?: QuotaFad };
  /** ID dei requisiti in REQUISITI-NORMATIVI.md. */
  requisiti: string[];
  fonti: string[];
};
