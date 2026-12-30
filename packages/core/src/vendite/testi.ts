// Testi della vendita e controllo di quello che manca per vendere davvero.
import type { Ente, Impostazioni } from "../registro.ts";

/** Segnaposto: Aula li sostituisce con i dati dell'ente quando mostra e salva il testo. */
export const SEGNAPOSTO_ENTE = "{ente}";
export const NOME_FUNZIONE_RECESSO = "Recedere dal contratto qui";

/**
 * Istruzioni e modulo dell'allegato I del Codice del consumo (parti A e B, testo del
 * D.Lgs. 21/2014 con le modifiche del D.Lgs. 209/2025), compilati per un contratto di
 * servizi. L'ultima frase degli effetti e il paragrafo finale sono da validare.
 */
export const INFORMAZIONI_RECESSO = `DIRITTO DI RECESSO

Lei ha il diritto di recedere dal contratto, senza indicarne le ragioni, entro 14 giorni.

Il periodo di recesso scade dopo 14 giorni dal giorno della conclusione del contratto.

Per esercitare il diritto di recesso, Lei è tenuto a informarci (${SEGNAPOSTO_ENTE}) della sua decisione di recedere dal presente contratto tramite una dichiarazione esplicita (ad esempio lettera inviata per posta o posta elettronica). A tal fine può utilizzare il modulo tipo di recesso allegato, ma non è obbligatorio.

È inoltre possibile esercitare il diritto di recesso online su Aula, nella pagina dell'ordine (menu "I miei ordini"), con il comando "${NOME_FUNZIONE_RECESSO}". Se si utilizza questa funzione online, trasmetteremo senza indebito ritardo un avviso di ricevimento del recesso su un supporto durevole (ad esempio tramite posta elettronica), compresi il suo contenuto e la data e l'ora della sua trasmissione.

Per rispettare il termine di recesso, è sufficiente che Lei invii la comunicazione relativa all'esercizio del diritto di recesso prima della scadenza del periodo di recesso.

EFFETTI DEL RECESSO

Se Lei recede dal presente contratto, Le saranno rimborsati tutti i pagamenti che ha effettuato a nostro favore, senza indebito ritardo e in ogni caso non oltre 14 giorni dal giorno in cui siamo informati della Sua decisione di recedere dal presente contratto. Detti rimborsi saranno effettuati utilizzando lo stesso mezzo di pagamento da Lei usato per la transazione iniziale, salvo che Lei non abbia espressamente convenuto altrimenti; in ogni caso, non dovrà sostenere alcun costo quale conseguenza di tale rimborso.

Se Lei ha chiesto di iniziare la prestazione di servizi durante il periodo di recesso, è tenuto a pagarci un importo proporzionale a quanto fornito fino al momento in cui Lei ci ha comunicato il Suo recesso dal presente contratto, rispetto a tutte le prestazioni previste dal contratto.

QUANDO IL RECESSO NON È PIÙ POSSIBILE

Se Lei ha chiesto di iniziare durante il periodo di recesso, il diritto di recesso si perde quando il corso è stato completamente svolto.

MODULO DI RECESSO TIPO
(compilare e restituire il presente modulo solo se si desidera recedere dal contratto)

- Destinatario: ${SEGNAPOSTO_ENTE}
- Con la presente io/noi (*) notifichiamo il recesso dal mio/nostro (*) contratto di vendita dei seguenti beni/servizi (*)
- Ordinato il (*)/ricevuto il (*)
- Nome del/dei consumatore(i)
- Indirizzo del/dei consumatore(i)
- Firma del/dei consumatore(i) (solo se il presente modulo è notificato in versione cartacea)
- Data

(*) Cancellare la dicitura inutile.`;

export const CONDIZIONI_DI_ESEMPIO =
  "TESTO DI ESEMPIO, da sostituire con le condizioni di vendita dell'ente (bozza in docs/vendite/condizioni-di-vendita.txt).\n\nQui vanno indicati almeno: chi vende, cosa comprende il prezzo, come e quando si paga, il diritto di recesso con i suoi termini e le sue eccezioni, come chiedere un rimborso e a chi rivolgersi per un reclamo.";

const datiEnte = (e: Ente): string =>
  [e.nome, e.sede, e.telefono && `telefono ${e.telefono}`, e.email && `email ${e.email}`].filter(Boolean).join(", ");

export const compilaTesto = (testo: string, ente: Ente): string => testo.replaceAll(SEGNAPOSTO_ENTE, datiEnte(ente));

/**
 * Cosa manca per vendere: chi compra deve sapere chi vende e a quali condizioni
 * (Codice del consumo, art. 49). Un elenco vuoto non vuol dire che i testi vadano
 * bene: quello lo dice un legale.
 */
export function mancanzeVendita({ ente, condizioniVendita, recesso }: Pick<Impostazioni, "ente" | "condizioniVendita" | "recesso">): string[] {
  const DATI: Array<[keyof Ente, string]> = [["sede", "sede"], ["codiceFiscale", "codice fiscale o partita IVA"], ["email", "email"], ["telefono", "telefono"]];
  const assenti = DATI.filter(([campo]) => !ente[campo].trim()).map(([, nome]) => nome);
  const provvisorio = (testo: string) => /TESTO DI ESEMPIO|\[(DA |SE )/.test(testo);
  return [
    ...(assenti.length > 0 ? [`Dati dell'ente da completare: ${assenti.join(", ")}.`] : []),
    ...(provvisorio(condizioniVendita.testo) ? ["Le condizioni di vendita sono ancora di esempio o hanno parti da completare."] : []),
    ...(provvisorio(recesso.testo) ? ["Le informazioni sul recesso hanno parti da completare."] : []),
  ];
}
