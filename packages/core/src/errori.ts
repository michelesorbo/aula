/** Errore da mostrare così com'è a chi usa la piattaforma. */
export class ErroreUtente extends Error {
  constructor(messaggio: string) {
    super(messaggio);
    this.name = "ErroreUtente";
  }
}
