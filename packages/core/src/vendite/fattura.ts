// Dati per la fattura: cliente, IVA, bollo. Aula non emette fatture e non calcola
// imposte da versare: prepara i dati per il programma di fatturazione. Le regole
// sono una bozza da validare con il commercialista (docs/VENDITE.md).
import { ErroreUtente } from "../identita/utenti.ts";

/** `persona`: compra per sé, vale il Codice del consumo. `azienda`: impresa, professionista o ente. */
export type TipoCliente = "persona" | "azienda";
/** Gli ordini più vecchi hanno solo nome, codice fiscale, un indirizzo libero e il recapito. */
export type Intestazione = {
  tipo?: TipoCliente;
  nome: string;
  codiceFiscale: string;
  partitaIva?: string;
  indirizzo: string;
  cap?: string;
  comune?: string;
  provincia?: string;
  /** PEC o codice destinatario. */
  recapito: string;
};

/** Negli ordini senza `tipo` decide la forma del codice fiscale: 16 caratteri = persona. */
export const consumatore = (i: Intestazione): boolean => (i.tipo ? i.tipo === "persona" : i.codiceFiscale.length === 16);

export const indirizzoCompleto = (i: Intestazione): string =>
  i.comune ? `${i.indirizzo}, ${i.cap} ${i.comune} (${i.provincia})` : i.indirizzo;

/**
 * Si controlla solo la forma: la validità fiscale la verifica il programma di
 * fatturazione. Solo indirizzi italiani: per vendere all'estero l'IVA segue altre
 * regole, e l'ordine passa dalla segreteria.
 */
export function ripulisciIntestazione(i: Intestazione): Required<Intestazione> {
  const testo = (v: string | undefined, massimo: number) => (v ?? "").replace(/\s+/g, " ").trim().slice(0, massimo);
  const codice = (v: string | undefined) => (v ?? "").replace(/\s/g, "").toUpperCase();
  const tipo: TipoCliente = i.tipo === "azienda" ? "azienda" : "persona";
  const pulita = {
    tipo, nome: testo(i.nome, 200), codiceFiscale: codice(i.codiceFiscale), partitaIva: tipo === "azienda" ? codice(i.partitaIva).replace(/^IT/, "") : "",
    indirizzo: testo(i.indirizzo, 200), cap: codice(i.cap), comune: testo(i.comune, 100), provincia: codice(i.provincia), recapito: testo(i.recapito, 200),
  };
  if (pulita.nome.length < 2) throw new ErroreUtente("Scrivi a chi va intestata la fattura.");
  if (tipo === "persona") {
    if (!/^[A-Z0-9]{16}$/.test(pulita.codiceFiscale)) throw new ErroreUtente("Il codice fiscale di una persona ha 16 caratteri. Se compri per un'azienda, sceglilo in alto.");
  } else {
    if (!pulita.partitaIva && !pulita.codiceFiscale) throw new ErroreUtente("Scrivi la partita IVA o, se non c'è, il codice fiscale.");
    if (pulita.partitaIva && !/^\d{11}$/.test(pulita.partitaIva)) throw new ErroreUtente("La partita IVA ha 11 cifre.");
    if (pulita.codiceFiscale && !/^([A-Z0-9]{16}|\d{11})$/.test(pulita.codiceFiscale)) throw new ErroreUtente("Il codice fiscale ha 16 caratteri oppure 11 cifre.");
  }
  if (pulita.indirizzo.length < 3) throw new ErroreUtente("Scrivi via e numero civico.");
  if (!/^\d{5}$/.test(pulita.cap)) throw new ErroreUtente("Il CAP ha 5 cifre. Per un indirizzo fuori dall'Italia scrivi alla segreteria.");
  if (pulita.comune.length < 2) throw new ErroreUtente("Scrivi il comune.");
  if (!/^[A-Z]{2}$/.test(pulita.provincia)) throw new ErroreUtente("La provincia ha 2 lettere, ad esempio TO.");
  // 7 caratteri per le aziende, 6 per la pubblica amministrazione.
  if (pulita.recapito && !/^[A-Z0-9]{6,7}$/i.test(pulita.recapito) && !/^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(pulita.recapito)) {
    throw new ErroreUtente("Scrivi una PEC oppure un codice destinatario di 7 caratteri.");
  }
  return pulita;
}

// --- IVA ------------------------------------------------------------------------------

export type RegimeIva = "da_decidere" | "ordinaria" | "esente";
export const REGIMI_IVA: readonly RegimeIva[] = ["da_decidere", "ordinaria", "esente"];
export const ALIQUOTA_ORDINARIA = 22;
/** Oltre questa somma una fattura senza IVA porta l'imposta di bollo: 77,47 euro. */
export const SOGLIA_BOLLO_CENTESIMI = 7_747;

export type IvaOrdine = { regime: Exclude<RegimeIva, "da_decidere">; aliquota: number; imponibile_centesimi: number; imposta_centesimi: number };

/** Scorpora l'IVA dal prezzo, che la comprende sempre. */
export function calcolaIva(importoCentesimi: number, regime: IvaOrdine["regime"]): IvaOrdine {
  const aliquota = regime === "ordinaria" ? ALIQUOTA_ORDINARIA : 0;
  const imponibile = Math.round((importoCentesimi * 100) / (100 + aliquota));
  return { regime, aliquota, imponibile_centesimi: imponibile, imposta_centesimi: importoCentesimi - imponibile };
}

export const serveBollo = (iva: IvaOrdine): boolean => iva.regime === "esente" && iva.imponibile_centesimi > SOGLIA_BOLLO_CENTESIMI;

/** Norma da citare in fattura per un corso esente: dal 1° gennaio 2027 vale il Testo unico IVA. */
export const normaEsenzione = (giorno: string): string =>
  giorno >= "2027-01-01" ? "art. 37, comma 1, lettera v), D.Lgs. 10/2026" : "art. 10, primo comma, n. 20, DPR 633/1972";
/** Natura dell'operazione nella fattura elettronica per le esenti. */
export const NATURA_ESENTE = "N4";

/** Accanto al prezzo, dove lo vede chi compra. */
export const notaIva = (regime: RegimeIva): string => (regime === "ordinaria" ? "IVA inclusa" : regime === "esente" ? "Esente IVA" : "");
