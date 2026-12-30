// Catalogo pubblico e iscrizione autonoma. Prezzo, posti e periodo stanno
// sull'edizione; per quelle a pagamento vedi ordini.ts.
import type { Db } from "../../../db/src/client.ts";
import { DA_CONFERMARE, ErroreUtente } from "../identita/utenti.ts";
import { postaAttiva } from "../posta/coda.ts";
import { notifica, registraAudit } from "../registro.ts";
import type { Regione } from "../regioni/tipi.ts";
import type { RegimeIva } from "./fattura.ts";

export type IscrizioneOnline = {
  iscrizione: "segreteria" | "autonoma";
  /** Prezzo finale, IVA compresa. */
  prezzo_centesimi: number;
  iva: RegimeIva;
  iscrizioni_dal: string | null;
  iscrizioni_al: string | null;
  posti_massimi: number | null;
};

const PREZZO_MASSIMO = 9_999_999;

/**
 * Da "49", "49,5" o "49.50" a centesimi. Il separatore delle migliaia è
 * rifiutato: "1.290" potrebbe essere 1,29 euro o 1290.
 */
export function leggiImporto(testo: string): number {
  const pulito = testo.replace(/[\s€]/g, "");
  if (pulito === "") return 0;
  const parti = /^(\d{1,5})(?:[.,](\d{1,2}))?$/.exec(pulito);
  if (!parti) throw new ErroreUtente("Prezzo non valido: scrivilo senza punti per le migliaia, ad esempio 1290 oppure 49,50.");
  return Number(parti[1]) * 100 + Number((parti[2] ?? "").padEnd(2, "0"));
}

export async function leggiIscrizioneOnline(edizioneId: string, db: Db): Promise<IscrizioneOnline | null> {
  const [riga] = await db.query<IscrizioneOnline>(
    "SELECT iscrizione, prezzo_centesimi, iva, iscrizioni_dal::text, iscrizioni_al::text, posti_massimi FROM edizioni WHERE id = $1",
    [edizioneId],
  );
  return riga ?? null;
}

/** Il prezzo nuovo vale per i prossimi ordini: quelli già fatti conservano il loro. */
export async function salvaIscrizioneOnline(edizioneId: string, d: IscrizioneOnline, attore: string, db: Db): Promise<void> {
  if (!Number.isInteger(d.prezzo_centesimi) || d.prezzo_centesimi < 0 || d.prezzo_centesimi > PREZZO_MASSIMO) throw new ErroreUtente("Prezzo non valido.");
  if (d.iscrizione === "autonoma" && d.prezzo_centesimi > 0 && d.iva === "da_decidere") {
    throw new ErroreUtente("Scegli il trattamento IVA prima di vendere questa edizione: se hai dubbi chiedi al commercialista.");
  }
  if (d.iscrizioni_dal && d.iscrizioni_al && d.iscrizioni_al < d.iscrizioni_dal) throw new ErroreUtente("La chiusura delle iscrizioni viene prima dell'apertura.");
  await db.transazione(async (tx) => {
    await tx.query(
      "UPDATE edizioni SET iscrizione = $2, prezzo_centesimi = $3, iscrizioni_dal = $4, iscrizioni_al = $5, posti_massimi = $6, iva = $7 WHERE id = $1",
      [edizioneId, d.iscrizione, d.prezzo_centesimi, d.iscrizioni_dal, d.iscrizioni_al, d.posti_massimi, d.iva],
    );
    await registraAudit(tx, attore, "modifica_iscrizioni_online", {
      edizioneId, iscrizione: d.iscrizione, prezzoCentesimi: d.prezzo_centesimi, iva: d.iva, dal: d.iscrizioni_dal, al: d.iscrizioni_al, posti: d.posti_massimi,
    });
  });
}

// --- Catalogo ----------------------------------------------------------------------

export type Offerta = {
  id: string;
  corso_id: string;
  corso: string;
  data_inizio: string;
  data_fine: string;
  stato: "pianificata" | "attiva";
  prezzo_centesimi: number;
  iva: RegimeIva;
  iscrizioni_dal: string | null;
  iscrizioni_al: string | null;
  /** `null`: nessun limite. Gli ordini in attesa occupano un posto finché non scadono. */
  posti_liberi: number | null;
  /** Falso se le iscrizioni devono ancora aprire. */
  aperta: boolean;
};
export type CorsoInCatalogo = {
  id: string; titolo: string; descrizione: string; obiettivi: string; tema: string; copertina_id: string | null; regione: Regione; tipo: string; modalita: string; ore_totali: number;
  riferimento_normativo: string; offerte: Offerta[];
};

/** Posti ancora liberi nell'edizione con alias `e`, o NULL senza limite. */
export const POSTI_LIBERI = `CASE WHEN e.posti_massimi IS NOT NULL THEN GREATEST(0, e.posti_massimi
           - (SELECT count(*) FROM iscrizioni i WHERE i.edizione_id = e.id AND i.chiusa_il IS NULL)
           - (SELECT count(*) FROM ordini o WHERE o.edizione_id = e.id AND o.stato = 'in_attesa' AND o.scade_il > now()
                AND NOT EXISTS (SELECT 1 FROM iscrizioni i WHERE i.edizione_id = o.edizione_id AND i.allievo_id = o.allievo_id AND i.chiusa_il IS NULL)))::int END`;
const OGGI = "(now() AT TIME ZONE 'Europe/Rome')::date";
const SQL_OFFERTE = `
  SELECT e.id, e.corso_id, c.titolo AS corso, e.data_inizio::text, e.data_fine::text, e.stato, e.prezzo_centesimi, e.iva,
         e.iscrizioni_dal::text, e.iscrizioni_al::text, (e.iscrizioni_dal IS NULL OR e.iscrizioni_dal <= ${OGGI}) AS aperta,
         ${POSTI_LIBERI} AS posti_liberi
    FROM edizioni e JOIN corsi c ON c.id = e.corso_id
   WHERE e.iscrizione = 'autonoma' AND c.stato = 'pubblicato' AND e.stato <> 'conclusa' AND e.data_fine >= ${OGGI}
     AND (e.iscrizioni_al IS NULL OR e.iscrizioni_al >= ${OGGI})`;

/** Corsi con almeno un'edizione a cui ci si può iscrivere da soli. Dati pubblici: niente nomi di docenti o iscritti. */
export async function catalogo(db: Db, corsoId: string | null = null): Promise<CorsoInCatalogo[]> {
  const offerte = await db.query<Offerta>(`${SQL_OFFERTE} AND ($1::text IS NULL OR c.id = $1) ORDER BY e.data_inizio, e.id`, [corsoId]);
  if (offerte.length === 0) return [];
  const corsi = await db.query<Omit<CorsoInCatalogo, "offerte">>(
    `SELECT id, titolo, descrizione, obiettivi, tema, copertina_id, regione, tipo, modalita, ore_totali, riferimento_normativo
       FROM corsi WHERE id = ANY ($1::text[]) ORDER BY titolo, id`,
    [[...new Set(offerte.map((o) => o.corso_id))]],
  );
  return corsi.map((c) => ({ ...c, offerte: offerte.filter((o) => o.corso_id === c.id) }));
}

export async function leggiOfferta(edizioneId: string, db: Db): Promise<Offerta | null> {
  const [offerta] = await db.query<Offerta>(`${SQL_OFFERTE} AND e.id = $1`, [edizioneId]);
  return offerta ?? null;
}

// --- Iscrizione ---------------------------------------------------------------------

/**
 * Blocca l'edizione fino alla fine della transazione: due persone non possono
 * prendere insieme l'ultimo posto. Il conteggio va fatto DOPO, con un'altra
 * query: quella che aspetta il blocco vedrebbe ancora i numeri di prima.
 */
export async function bloccaEdizione(tx: Db, edizioneId: string): Promise<void> {
  await tx.query("SELECT 1 FROM edizioni WHERE id = $1 FOR UPDATE", [edizioneId]);
}

/**
 * Un'iscrizione alla volta per allievo: due richieste insieme su due edizioni dello
 * stesso corso non diventano due iscrizioni. Va chiamata prima di `bloccaEdizione`.
 */
export async function bloccaAllievo(tx: Db, allievoId: string): Promise<void> {
  await tx.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [`aula.iscrizione.${allievoId}`]);
}

/** Offerta a cui l'allievo si può iscrivere adesso. Va chiamata dopo `bloccaEdizione`. */
export async function offertaDisponibile(tx: Db, edizioneId: string, allievoId: string): Promise<Offerta> {
  // Senza questo controllo bastano account con email inventate per riservare tutti i posti.
  if (postaAttiva() && (await tx.query(`SELECT 1 FROM utenti WHERE id = $1 AND ${DA_CONFERMARE}`, [allievoId])).length > 0) {
    throw new ErroreUtente("Prima conferma il tuo indirizzo email: apri il link nel messaggio che ti abbiamo mandato, o chiedine uno nuovo dal tuo profilo.");
  }
  const offerta = await leggiOfferta(edizioneId, tx);
  if (!offerta?.aperta) throw new ErroreUtente("Le iscrizioni a questa edizione non sono aperte.");
  const gia = await tx.query(
    `SELECT 1 FROM iscrizioni i JOIN edizioni e ON e.id = i.edizione_id
      WHERE i.allievo_id = $1 AND i.chiusa_il IS NULL AND e.corso_id = $2 AND (e.id = $3 OR e.stato <> 'conclusa')`,
    [allievoId, offerta.corso_id, edizioneId],
  );
  if (gia.length > 0) throw new ErroreUtente("Sei già iscritto a questo corso.");
  if (offerta.posti_liberi === 0) throw new ErroreUtente("I posti per questa edizione sono esauriti.");
  return offerta;
}

/** Iscrizione immediata a un'edizione gratuita. */
export async function iscrivitiDaSolo(edizioneId: string, allievoId: string, db: Db): Promise<Offerta> {
  return db.transazione(async (tx) => {
    await bloccaAllievo(tx, allievoId);
    await bloccaEdizione(tx, edizioneId);
    const offerta = await offertaDisponibile(tx, edizioneId, allievoId);
    if (offerta.prezzo_centesimi > 0) throw new ErroreUtente("Questa edizione è a pagamento.");
    // Chi aveva un'iscrizione chiusa da un recesso riprende quella.
    await tx.query(
      `INSERT INTO iscrizioni (edizione_id, allievo_id, origine) VALUES ($1, $2, 'autonoma')
       ON CONFLICT (edizione_id, allievo_id) DO UPDATE SET chiusa_il = NULL, origine = 'autonoma'`,
      [edizioneId, allievoId],
    );
    await notifica(tx, [allievoId], { titolo: "Iscrizione confermata", testo: offerta.corso, link: `/corsi/${offerta.corso_id}` });
    await registraAudit(tx, allievoId, "iscrizione_autonoma", { edizioneId, allievoId });
    return offerta;
  });
}
