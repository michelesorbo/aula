// Recesso di chi compra come persona (Codice del consumo, artt. 52-59). La funzione
// online è obbligatoria dal 19 giugno 2026 (art. 54-bis). Aula registra la
// dichiarazione, chiude l'accesso e manda la ricevuta; il rimborso lo fa la
// segreteria. Bozza da validare: docs/VENDITE.md.
import type { Db } from "../../../db/src/client.ts";
import { haProveDiFrequenza } from "../didattica/edizioni.ts";
import { ErroreUtente } from "../identita/utenti.ts";
import { accodaPosta } from "../posta/coda.ts";
import { notifica, registraAudit } from "../registro.ts";
import { consumatore } from "./fattura.ts";
import { bloccaOrdine, recessoValido, type Ordine, type Recesso } from "./ordini.ts";
import { giornoItaliano, termineRecesso } from "./termini.ts";

/** Ordine che si può ancora sciogliere: né chiuso né già oggetto di un recesso. */
const aperto = (o: Ordine): boolean => consumatore(o.dati.intestazione) && ["in_attesa", "scaduto", "pagato"].includes(o.stato) && !recessoValido(o);

/** Vero finché la funzione online è disponibile. Dopo il termine un recesso lo può registrare solo la segreteria. */
export const puoRecedere = (o: Ordine, adesso = new Date()): boolean => aperto(o) && giornoItaliano(adesso) <= termineRecesso(o.creato_il);
export const recessoRegistrabile = (o: Ordine): boolean => aperto(o);

/**
 * Registra il recesso. Un ordine non pagato si annulla subito. In uno pagato si
 * chiude l'accesso al corso: senza prove di frequenza l'iscrizione si cancella e il
 * posto torna libero, altrimenti resta nel registro.
 * `ricevutoIl`: per i recessi arrivati alla segreteria per email o lettera.
 */
export async function recediOrdine(
  ordineId: string,
  r: { nome: string; canale: Recesso["canale"]; ricevutoIl?: Date },
  attore: string,
  db: Db,
): Promise<{ daRimborsare: boolean }> {
  const nome = r.nome.replace(/\s+/g, " ").trim().slice(0, 200);
  if (nome.length < 2) throw new ErroreUtente("Scrivi nome e cognome di chi recede.");
  return db.transazione(async (tx) => {
    const o = await bloccaOrdine(tx, ordineId);
    const adesso = new Date();
    const quando = r.ricevutoIl ?? adesso;
    if (!consumatore(o.dati.intestazione)) throw new ErroreUtente("Il recesso entro 14 giorni vale per chi compra come persona: per questo ordine scrivi alla segreteria.");
    if (recessoValido(o)) throw new ErroreUtente("Il recesso da questo ordine è già registrato.");
    if (!aperto(o)) throw new ErroreUtente(`L'ordine è già ${o.stato}.`);
    if (quando > adesso || giornoItaliano(quando) < giornoItaliano(o.creato_il)) throw new ErroreUtente("La data del recesso va dal giorno dell'ordine a oggi.");
    const fuoriTermine = giornoItaliano(quando) > termineRecesso(o.creato_il);
    if (fuoriTermine && r.canale === "online") throw new ErroreUtente("I 14 giorni per recedere sono passati. Se pensi di averne ancora diritto, scrivi alla segreteria.");

    const daRimborsare = o.stato === "pagato";
    const frequentato = daRimborsare && (await haProveDiFrequenza(o.edizione_id, o.allievo_id, tx));
    const recesso: Recesso = { nome, email: o.email, canale: r.canale, registrato_da: attore, fuori_termine: fuoriTermine, frequentato };
    await tx.query("UPDATE ordini SET recesso_il = $2, recesso = $3::jsonb WHERE id = $1", [ordineId, quando, JSON.stringify(recesso)]);
    if (daRimborsare) {
      const chiuse = await tx.query(
        frequentato
          ? "UPDATE iscrizioni SET chiusa_il = now() WHERE edizione_id = $1 AND allievo_id = $2 AND origine = 'pagamento' RETURNING allievo_id"
          : "DELETE FROM iscrizioni WHERE edizione_id = $1 AND allievo_id = $2 AND origine = 'pagamento' RETURNING allievo_id",
        [o.edizione_id, o.allievo_id],
      );
      if (chiuse.length > 0) await registraAudit(tx, attore, frequentato ? "chiude_iscrizione" : "annulla_iscrizione", { edizioneId: o.edizione_id, allievoId: o.allievo_id, ordineId });
    } else {
      await tx.query("UPDATE ordini SET stato = 'annullato', chiuso_il = now(), motivo_chiusura = 'Recesso' WHERE id = $1", [ordineId]);
    }
    await registraAudit(tx, attore, "recesso_ordine", { ordineId, canale: r.canale, ricevutoIl: quando.toISOString(), fuoriTermine });
    await accodaPosta(tx, [o.allievo_id], "ricevuta_recesso", { ordineId }, attore);
    const segreteria = await tx.query<{ id: string }>("SELECT id FROM utenti WHERE ruolo = 'amministratore' AND stato = 'attivo' AND id <> $1", [attore]);
    await notifica(tx, segreteria.map((u) => u.id), {
      titolo: daRimborsare ? "Recesso: ordine da rimborsare" : "Recesso da un ordine non pagato", testo: `${o.allievo}: ${ordineId}, ${o.dati.corso}`, link: `/ordini/${ordineId}`,
    });
    return { daRimborsare };
  });
}

/** Il recesso non spetta, o chi l'ha mandato ci ripensa: l'accesso si riapre. La dichiarazione resta nell'ordine. */
export async function respingiRecesso(ordineId: string, motivo: string, attore: string, db: Db): Promise<void> {
  const testo = motivo.trim().slice(0, 500);
  if (!testo) throw new ErroreUtente("Scrivi il motivo: lo legge anche l'allievo.");
  await db.transazione(async (tx) => {
    const o = await bloccaOrdine(tx, ordineId);
    if (o.stato !== "pagato" || !recessoValido(o)) throw new ErroreUtente("Non c'è un recesso da valutare per questo ordine.");
    const recesso: Recesso = { ...o.recesso!, respinto: { il: new Date().toISOString(), motivo: testo, da: attore } };
    await tx.query("UPDATE ordini SET recesso = $2::jsonb WHERE id = $1", [ordineId, JSON.stringify(recesso)]);
    await tx.query(
      `INSERT INTO iscrizioni (edizione_id, allievo_id, origine) VALUES ($1, $2, 'pagamento')
       ON CONFLICT (edizione_id, allievo_id) DO UPDATE SET chiusa_il = NULL`,
      [o.edizione_id, o.allievo_id],
    );
    await notifica(tx, [o.allievo_id], { titolo: "Recesso non accolto: il corso è di nuovo aperto", testo: `${ordineId}: ${testo}`, link: `/ordini/${ordineId}` });
    await registraAudit(tx, attore, "respinge_recesso", { ordineId, motivo: testo });
    await registraAudit(tx, attore, "riapre_iscrizione", { edizioneId: o.edizione_id, allievoId: o.allievo_id, ordineId });
  });
}
