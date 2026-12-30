// Posta in uscita: configurazione e coda. L'app web accoda, il worker spedisce.
// L'app web non ha bisogno della password del servizio: basta al worker.
import type { Db } from "../../../db/src/client.ts";

export type TipoPosta = "invito" | "conferma_email" | "notifica" | "sollecito" | "conferma_ordine" | "ricevuta_recesso";
type Ambiente = Record<string, string | undefined>;

export type ConfigPosta = {
  /** Indirizzo del mittente, dato da AULA_POSTA_MITTENTE. */
  mittente: string;
  /** Indirizzo pubblico di Aula (AULA_URL), per i link nei messaggi. */
  base: string;
};

/** Configurazione della posta, oppure il motivo per cui non è attiva. */
export function leggiConfigPosta(ambiente: Ambiente = process.env): { config: ConfigPosta | null; stato: string } {
  const mittente = ambiente.AULA_POSTA_MITTENTE?.trim();
  const spenta = (motivo: string) => ({ config: null, stato: `non attiva: ${motivo}` });
  if (!mittente) return spenta("manca AULA_POSTA_MITTENTE. I link di accesso si copiano a mano.");
  if (!/^[^\s@<>"]+@[^\s@<>"]+$/.test(mittente)) return spenta("AULA_POSTA_MITTENTE non è un indirizzo email.");
  let base: URL;
  try {
    base = new URL(ambiente.AULA_URL ?? "");
  } catch {
    return spenta("manca AULA_URL, l'indirizzo pubblico di Aula: serve per i link nei messaggi.");
  }
  const locale = ["localhost", "127.0.0.1", "[::1]"].includes(base.hostname);
  if (base.protocol !== "https:" && !(locale && base.protocol === "http:")) {
    return spenta("AULA_URL deve iniziare con https:// perché i messaggi contengono link di accesso.");
  }
  return { config: { mittente, base: base.origin }, stato: `attiva, mittente ${mittente}` };
}

export const postaAttiva = (ambiente?: Ambiente): boolean => leggiConfigPosta(ambiente).config !== null;

/**
 * Domini riservati alle prove (RFC 2606), come gli indirizzi dei dati demo:
 * nessuno li riceve e non vanno mai consegnati a un servizio di posta vero.
 */
export const indirizzoDimostrativo = (email: string): boolean =>
  /[@.](test|example|invalid|localhost)$|[@.]example\.(com|net|org)$/i.test(email.trim());

/** Mette un messaggio in coda per ogni utente attivo. Se la posta non è attiva non fa nulla e restituisce 0. */
export async function accodaPosta(db: Db, utenti: readonly string[], tipo: TipoPosta, dati: Record<string, unknown>, richiestaDa: string): Promise<number> {
  if (utenti.length === 0 || !postaAttiva()) return 0;
  const righe = await db.query(
    `INSERT INTO posta_in_uscita (utente_id, tipo, dati, richiesta_da)
     SELECT id, $2, $3::jsonb, $4 FROM utenti WHERE id = ANY($1::text[]) AND stato = 'attivo' RETURNING id`,
    [[...new Set(utenti)], tipo, JSON.stringify(dati), richiestaDa],
  );
  return righe.length;
}

/** Copia per email di una notifica: solo a chi ha confermato l'indirizzo e non le ha disattivate. */
export async function accodaNotifiche(db: Db, utenti: readonly string[], dati: { titolo: string; testo: string; link: string | null }): Promise<void> {
  if (utenti.length === 0 || !postaAttiva()) return;
  const ammessi = await db.query<{ id: string }>(
    "SELECT id FROM utenti WHERE id = ANY($1::text[]) AND email_notifiche AND email_verificata_il IS NOT NULL",
    [[...utenti]],
  );
  await accodaPosta(db, ammessi.map((u) => u.id), "notifica", dati, "sistema");
}

export type RiepilogoPosta = {
  inCoda: number;
  inviate: number;
  scartate: Array<{ id: string; utenteId: string; tipo: TipoPosta; motivo: string; quando: Date }>;
};

/** Situazione della coda negli ultimi 7 giorni, per la segreteria. */
export async function riepilogoPosta(db: Db): Promise<RiepilogoPosta> {
  const [conti] = await db.query<{ in_coda: number; inviate: number }>(
    `SELECT count(*) FILTER (WHERE stato = 'da_inviare')::int AS in_coda,
            count(*) FILTER (WHERE stato = 'inviata' AND conclusa_il > now() - interval '7 days')::int AS inviate
       FROM posta_in_uscita`,
  );
  const scartate = await db.query<{ id: string; utente_id: string; tipo: TipoPosta; motivo: string | null; conclusa_il: Date }>(
    `SELECT id::text, utente_id, tipo, motivo, conclusa_il FROM posta_in_uscita
      WHERE stato = 'scartata' AND conclusa_il > now() - interval '7 days' ORDER BY posta_in_uscita.id DESC LIMIT 20`,
  );
  return {
    inCoda: conti!.in_coda,
    inviate: conti!.inviate,
    scartate: scartate.map((r) => ({ id: r.id, utenteId: r.utente_id, tipo: r.tipo, motivo: r.motivo ?? "", quando: r.conclusa_il })),
  };
}
