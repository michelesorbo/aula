// Ordini dei corsi a pagamento. Aula registra gli incassi, non muove denaro:
// - bonifico: l'amministratore conferma quando lo vede sul conto;
// - online: Stripe (vedi stripe.ts), oppure il pagamento simulato della demo. Un
//   altro servizio si collega allo stesso modo: `confermaPagamento` con
//   `importoCentesimi`, solo dopo aver verificato che la conferma venga da lui.
// L'iscrizione nasce solo da `confermaPagamento`.
import type { Db } from "../../../db/src/client.ts";
import { haProveDiFrequenza } from "../didattica/edizioni.ts";
import { ErroreUtente } from "../identita/utenti.ts";
import { leggiImpostazioni, notifica, registraAudit, type Documento } from "../registro.ts";
import { bloccaEdizione, offertaDisponibile, POSTI_LIBERI } from "./catalogo.ts";

export type MetodoPagamento = "bonifico" | "online";
/** `scaduto` non è salvato: è un ordine in attesa oltre il suo termine. */
export type StatoOrdine = "in_attesa" | "scaduto" | "pagato" | "annullato" | "rimborsato";
export const STATI_ORDINE_AMMESSI: readonly StatoOrdine[] = ["in_attesa", "scaduto", "pagato", "annullato", "rimborsato"];

export type Intestazione = { nome: string; codiceFiscale: string; indirizzo: string; recapito: string };
export type DatiOrdine = { corso: string; dataInizio: string; dataFine: string; intestazione: Intestazione; condizioni: Documento };
export type Ordine = {
  id: string; edizione_id: string; corso_id: string; allievo_id: string; allievo: string; email: string;
  importo_centesimi: number; metodo: MetodoPagamento; stato: StatoOrdine; dati: DatiOrdine;
  creato_il: Date; scade_il: Date; pagato_il: Date | null; riferimento: string | null; chiuso_il: Date | null; motivo_chiusura: string | null;
  sessione_stripe: string | null; problema_pagamento: string | null;
};

const MINUTI_PAGAMENTO_ONLINE = 60;

/** IBAN con le cifre di controllo giuste (ISO 13616, modulo 97). */
export function ibanValido(valore: string): boolean {
  const iban = valore.replace(/\s/g, "").toUpperCase();
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(iban) || (iban.startsWith("IT") && iban.length !== 27)) return false;
  const cifre = [...(iban.slice(4) + iban.slice(0, 4))].map((c) => (/[A-Z]/.test(c) ? String(c.charCodeAt(0) - 55) : c)).join("");
  return BigInt(cifre) % 97n === 1n;
}

/** Si controlla solo la forma: la validità fiscale la verifica il programma di fatturazione. */
function ripulisciIntestazione(i: Intestazione): Intestazione {
  const nome = i.nome.replace(/\s+/g, " ").trim().slice(0, 200);
  const codiceFiscale = i.codiceFiscale.replace(/\s/g, "").toUpperCase();
  const indirizzo = i.indirizzo.trim().slice(0, 300);
  if (nome.length < 2) throw new ErroreUtente("Scrivi a chi va intestata la fattura.");
  if (!/^([A-Z0-9]{16}|\d{11})$/.test(codiceFiscale)) throw new ErroreUtente("Il codice fiscale ha 16 caratteri, la partita IVA 11 cifre.");
  if (indirizzo.length < 5) throw new ErroreUtente("Scrivi l'indirizzo completo per la fattura.");
  return { nome, codiceFiscale, indirizzo, recapito: i.recapito.trim().slice(0, 200) };
}

const STATO = "CASE WHEN o.stato = 'in_attesa' AND o.scade_il <= now() THEN 'scaduto' ELSE o.stato END";
const SQL_ORDINI = `
  SELECT o.id, o.edizione_id, e.corso_id, o.allievo_id, a.nome AS allievo, a.email, o.importo_centesimi, o.metodo, ${STATO} AS stato, o.dati,
         o.creato_il, o.scade_il, o.pagato_il, o.riferimento, o.chiuso_il, o.motivo_chiusura,
         o.sessione_stripe, o.problema_pagamento
    FROM ordini o JOIN edizioni e ON e.id = o.edizione_id JOIN allievi a ON a.id = o.allievo_id`;

export async function leggiOrdine(ordineId: string, db: Db): Promise<Ordine | null> {
  const [ordine] = await db.query<Ordine>(`${SQL_ORDINI} WHERE o.id = $1`, [ordineId]);
  return ordine ?? null;
}

export async function elencoOrdini(filtri: { allievoId?: string; stato?: StatoOrdine; cerca?: string; limite?: number }, db: Db): Promise<Ordine[]> {
  return db.query<Ordine>(
    `${SQL_ORDINI}
      WHERE ($1::text IS NULL OR o.allievo_id = $1) AND ($2::text IS NULL OR ${STATO} = $2)
        AND ($3 = '' OR strpos(lower(concat_ws(' ', o.id, a.nome, a.email, o.dati->>'corso', o.dati->'intestazione'->>'nome', o.riferimento)), lower($3)) > 0)
      ORDER BY (o.problema_pagamento IS NOT NULL) DESC, o.creato_il DESC, o.id DESC LIMIT $4`,
    [filtri.allievoId ?? null, filtri.stato ?? null, filtri.cerca ?? "", filtri.limite ?? 300],
  );
}

/** Ordine ancora da pagare per il corso, di qualunque edizione. */
export async function ordineAperto(allievoId: string, corsoId: string, db: Db): Promise<{ id: string; edizione_id: string } | null> {
  const [aperto] = await db.query<{ id: string; edizione_id: string }>(
    `SELECT o.id, o.edizione_id FROM ordini o JOIN edizioni e ON e.id = o.edizione_id
      WHERE o.allievo_id = $1 AND e.corso_id = $2 AND o.stato = 'in_attesa' AND o.scade_il > now() ORDER BY o.creato_il DESC LIMIT 1`,
    [allievoId, corsoId],
  );
  return aperto ?? null;
}

export type RichiestaOrdine = {
  metodo: MetodoPagamento;
  intestazione: Intestazione;
  /** Prezzo e versione delle condizioni che la persona aveva davanti quando ha ordinato. */
  importoVisto: number;
  condizioniViste: number;
};

/** Crea l'ordine e riserva il posto. Se ce n'è già uno aperto per la stessa edizione restituisce quello. */
export async function creaOrdine(edizioneId: string, allievoId: string, r: RichiestaOrdine, db: Db): Promise<string> {
  const intestazione = ripulisciIntestazione(r.intestazione);
  return db.transazione(async (tx) => {
    await bloccaEdizione(tx, edizioneId);
    await tx.query(
      `UPDATE ordini SET stato = 'annullato', chiuso_il = now(), motivo_chiusura = 'Termine di pagamento scaduto'
        WHERE edizione_id = $1 AND allievo_id = $2 AND stato = 'in_attesa' AND scade_il <= now()`,
      [edizioneId, allievoId],
    );
    const [edizione] = await tx.query<{ corso_id: string }>("SELECT corso_id FROM edizioni WHERE id = $1", [edizioneId]);
    const aperto = edizione && (await ordineAperto(allievoId, edizione.corso_id, tx));
    if (aperto?.edizione_id === edizioneId) return aperto.id;
    if (aperto) throw new ErroreUtente(`Hai già un ordine da pagare per questo corso (${aperto.id}): completalo o annullalo.`);

    const offerta = await offertaDisponibile(tx, edizioneId, allievoId);
    if (offerta.prezzo_centesimi === 0) throw new ErroreUtente("Questa edizione è gratuita: iscriviti dalla pagina del corso.");
    if (offerta.prezzo_centesimi !== r.importoVisto) throw new ErroreUtente("Il prezzo è cambiato nel frattempo: ricarica la pagina e controlla.");
    const { vendite, condizioniVendita } = await leggiImpostazioni(tx);
    if (condizioniVendita.versione !== r.condizioniViste) throw new ErroreUtente("Le condizioni di vendita sono cambiate: ricarica la pagina e rileggile.");
    if (r.metodo === "bonifico" && !vendite.iban) throw new ErroreUtente("Il bonifico non è disponibile.");

    const dati: DatiOrdine = { corso: offerta.corso, dataInizio: offerta.data_inizio, dataFine: offerta.data_fine, intestazione, condizioni: condizioniVendita };
    const minuti = r.metodo === "bonifico" ? vendite.giorniPagamento * 24 * 60 : MINUTI_PAGAMENTO_ONLINE;
    const [ordine] = await tx.query<{ id: string }>(
      `INSERT INTO ordini (id, edizione_id, allievo_id, importo_centesimi, metodo, dati, scade_il)
       VALUES ('ORD-' || to_char(now() AT TIME ZONE 'Europe/Rome', 'YYYY') || '-' || lpad(nextval('ordini_numero')::text, 6, '0'),
               $1, $2, $3, $4, $5::jsonb, now() + make_interval(mins => $6)) RETURNING id`,
      [edizioneId, allievoId, offerta.prezzo_centesimi, r.metodo, JSON.stringify(dati), minuti],
    );
    // Senza edizioneId: importi e ordini non servono all'ispettore, che filtra su quel campo.
    await registraAudit(tx, allievoId, "crea_ordine", { ordineId: ordine!.id, importoCentesimi: offerta.prezzo_centesimi, metodo: r.metodo });
    return ordine!.id;
  });
}

/** Blocca prima l'edizione e poi l'ordine, sempre in quest'ordine: così due operazioni insieme non si fermano a vicenda. */
async function bloccaOrdine(tx: Db, ordineId: string): Promise<Ordine> {
  const trovato = await leggiOrdine(ordineId, tx);
  if (!trovato) throw new ErroreUtente("Ordine non trovato.");
  await bloccaEdizione(tx, trovato.edizione_id);
  await tx.query("SELECT 1 FROM ordini WHERE id = $1 FOR UPDATE", [ordineId]);
  return (await leggiOrdine(ordineId, tx))!;
}

/**
 * Registra l'incasso e iscrive l'allievo. Ripeterla non ha effetto: i servizi di
 * pagamento inviano più volte la stessa conferma. Restituisce falso se era già pagato.
 */
export async function confermaPagamento(
  ordineId: string,
  pagamento: { riferimento: string; attore: string; importoCentesimi?: number },
  db: Db,
): Promise<boolean> {
  return db.transazione(async (tx) => {
    const o = await bloccaOrdine(tx, ordineId);
    if (o.stato === "pagato") return false;
    if (o.stato === "annullato" || o.stato === "rimborsato") throw new ErroreUtente(`L'ordine è ${o.stato}: non si può più pagare.`);
    if (pagamento.importoCentesimi !== undefined && pagamento.importoCentesimi !== o.importo_centesimi) {
      throw new ErroreUtente("L'importo pagato non corrisponde a quello dell'ordine.");
    }
    const [e] = await tx.query<{ stato: string; iscritto: boolean; posti_liberi: number | null }>(
      `SELECT e.stato, ${POSTI_LIBERI} AS posti_liberi,
              EXISTS (SELECT 1 FROM iscrizioni x WHERE x.edizione_id = e.id AND x.allievo_id = $2) AS iscritto
         FROM edizioni e WHERE e.id = $1`,
      [o.edizione_id, o.allievo_id],
    );
    if (e!.stato === "conclusa") throw new ErroreUtente("L'edizione è conclusa: annulla l'ordine e restituisci la somma.");
    // Un ordine scaduto ha perso il posto: si può incassare solo se ce n'è ancora uno.
    if (o.stato === "scaduto" && e!.posti_liberi === 0 && !e!.iscritto) {
      throw new ErroreUtente("L'ordine era scaduto e i posti sono finiti: aumenta i posti dell'edizione o annulla l'ordine e restituisci la somma.");
    }
    await tx.query("UPDATE ordini SET stato = 'pagato', pagato_il = now(), riferimento = $2, confermato_da = $3, problema_pagamento = NULL WHERE id = $1", [
      ordineId, pagamento.riferimento.trim().slice(0, 200) || null, pagamento.attore,
    ]);
    const nuova = await tx.query(
      "INSERT INTO iscrizioni (edizione_id, allievo_id, origine) VALUES ($1, $2, 'pagamento') ON CONFLICT DO NOTHING RETURNING allievo_id",
      [o.edizione_id, o.allievo_id],
    );
    await notifica(tx, [o.allievo_id], { titolo: "Pagamento ricevuto: sei iscritto", testo: o.dati.corso, link: `/corsi/${o.corso_id}` });
    await registraAudit(tx, pagamento.attore, "conferma_pagamento", { ordineId, importoCentesimi: o.importo_centesimi, metodo: o.metodo });
    if (nuova.length > 0) await registraAudit(tx, pagamento.attore, "iscrizione_da_ordine", { edizioneId: o.edizione_id, allievoId: o.allievo_id, ordineId });
    return true;
  });
}

/** Annulla un ordine non pagato e libera il posto. */
export async function annullaOrdine(ordineId: string, motivo: string, attore: string, db: Db): Promise<void> {
  await db.transazione(async (tx) => {
    const o = await bloccaOrdine(tx, ordineId);
    if (o.stato !== "in_attesa" && o.stato !== "scaduto") throw new ErroreUtente(`L'ordine è già ${o.stato}.`);
    await tx.query("UPDATE ordini SET stato = 'annullato', chiuso_il = now(), motivo_chiusura = $2 WHERE id = $1", [ordineId, motivo.trim().slice(0, 500) || null]);
    if (attore !== o.allievo_id) await notifica(tx, [o.allievo_id], { titolo: "Ordine annullato", testo: `${ordineId}: ${o.dati.corso}`, link: `/ordini/${ordineId}` });
    await registraAudit(tx, attore, "annulla_ordine", { ordineId, motivo });
  });
}

/**
 * Registra un rimborso già eseguito fuori da Aula. Toglie l'iscrizione nata da
 * questo ordine, ma solo se non ci sono prove di frequenza: quelle restano nel registro.
 */
export async function rimborsaOrdine(ordineId: string, motivo: string, attore: string, db: Db): Promise<{ iscrizioneTolta: boolean }> {
  if (!motivo.trim()) throw new ErroreUtente("Scrivi il motivo del rimborso.");
  return db.transazione(async (tx) => {
    const o = await bloccaOrdine(tx, ordineId);
    if (o.stato !== "pagato") throw new ErroreUtente("Si rimborsa solo un ordine pagato.");
    await tx.query("UPDATE ordini SET stato = 'rimborsato', chiuso_il = now(), motivo_chiusura = $2 WHERE id = $1", [ordineId, motivo.trim().slice(0, 500)]);
    const tolte = (await haProveDiFrequenza(o.edizione_id, o.allievo_id, tx))
      ? []
      : await tx.query("DELETE FROM iscrizioni WHERE edizione_id = $1 AND allievo_id = $2 AND origine = 'pagamento' RETURNING allievo_id", [o.edizione_id, o.allievo_id]);
    await notifica(tx, [o.allievo_id], { titolo: "Ordine rimborsato", testo: `${ordineId}: ${o.dati.corso}`, link: `/ordini/${ordineId}` });
    await registraAudit(tx, attore, "rimborsa_ordine", { ordineId, importoCentesimi: o.importo_centesimi, motivo });
    if (tolte.length > 0) await registraAudit(tx, attore, "annulla_iscrizione", { edizioneId: o.edizione_id, allievoId: o.allievo_id, ordineId });
    return { iscrizioneTolta: tolte.length > 0 };
  });
}
