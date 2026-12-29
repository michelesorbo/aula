// Letture condivise tra più pagine: sessioni in calendario, avvisi, discussioni.
import { notFound } from "next/navigation";
import { getDb } from "@/lib/dominio";
import { EDIZIONI_VISIBILI, FORMATO_UUID, parametriVisibilita } from "@/lib/permessi";
import type { Sessione } from "@/lib/sessione";

export type SessioneLive = {
  id: string; titolo: string; edizione_id: string; corso: string; corso_id: string; tema: string; inizio_previsto: Date; fine_prevista: Date;
  chiusa_il: Date | null; modalita: "videoconferenza" | "presenza"; piattaforma: string; link_accesso: string | null; luogo: string;
};

const SQL_SESSIONI = `
  SELECT s.id, s.titolo, s.edizione_id, c.titolo AS corso, c.id AS corso_id, c.tema, s.inizio_previsto, s.fine_prevista, s.chiusa_il,
         s.modalita, s.piattaforma, s.link_accesso, s.luogo
    FROM sessioni_live s JOIN edizioni e ON e.id = s.edizione_id JOIN corsi c ON c.id = e.corso_id
   WHERE ${EDIZIONI_VISIBILI}`;

export async function sessioniInCalendario(s: Sessione, opzioni: { edizioneId?: string; soloProssime?: boolean; limite?: number } = {}): Promise<SessioneLive[]> {
  const db = await getDb();
  return db.query<SessioneLive>(
    `${SQL_SESSIONI} AND ($4::text IS NULL OR s.edizione_id = $4) AND (NOT $5 OR (s.chiusa_il IS NULL AND s.fine_prevista > now()))
      ORDER BY s.inizio_previsto LIMIT $6`,
    [...parametriVisibilita(s), opzioni.edizioneId ?? null, opzioni.soloProssime === true, opzioni.limite ?? 500],
  );
}

export async function trovaSessioneLive(s: Sessione, sessioneId: string): Promise<SessioneLive | null> {
  const db = await getDb();
  const [riga] = await db.query<SessioneLive>(`${SQL_SESSIONI} AND s.id = $4`, [...parametriVisibilita(s), sessioneId]);
  return riga ?? null;
}

/** Si entra da 15 minuti prima dell'inizio fino alla fine, se la lezione non è stata chiusa. */
export function ingressoAperto(s: Pick<SessioneLive, "inizio_previsto" | "fine_prevista" | "chiusa_il" | "modalita">, adesso = Date.now()): boolean {
  return s.modalita === "videoconferenza" && !s.chiusa_il && adesso > s.inizio_previsto.getTime() - 15 * 60_000 && adesso < s.fine_prevista.getTime();
}

export type AvvisoPubblicato = { id: string; titolo: string; testo: string; autore: string; corso: string | null; pubblicato_il: Date };

export async function avvisiVisibili(s: Sessione, opzioni: { edizioneId?: string; limite?: number } = {}): Promise<AvvisoPubblicato[]> {
  const db = await getDb();
  return db.query<AvvisoPubblicato>(
    `SELECT a.id, a.titolo, a.testo, u.nome AS autore, c.titolo AS corso, a.pubblicato_il
       FROM avvisi a JOIN utenti u ON u.id = a.autore_id
       LEFT JOIN edizioni e ON e.id = a.edizione_id LEFT JOIN corsi c ON c.id = e.corso_id
      WHERE (a.edizione_id IS NULL AND $4::text IS NULL OR ${EDIZIONI_VISIBILI}) AND ($4::text IS NULL OR a.edizione_id = $4)
      ORDER BY a.pubblicato_il DESC LIMIT $5`,
    [...parametriVisibilita(s), opzioni.edizioneId ?? null, opzioni.limite ?? 50],
  );
}

export type Discussione = {
  id: string; edizione_id: string; corso: string; corso_id: string; tipo: "forum" | "assistenza"; titolo: string; autore_id: string; autore: string;
  chiusa: boolean; aggiornata_il: Date; messaggi: number; ultimo_da_staff: boolean;
};

// Forum: chi vede l'edizione. Assistenza: solo chi l'ha aperta e lo staff, mai l'ispettore.
const SQL_DISCUSSIONI = `
  SELECT d.id, d.edizione_id, c.titolo AS corso, c.id AS corso_id, d.tipo, d.titolo, d.autore_id, u.nome AS autore, d.chiusa, d.aggiornata_il,
         (SELECT count(*)::int FROM messaggi m WHERE m.discussione_id = d.id) AS messaggi,
         coalesce((SELECT m.autore_id !~ '^ALL' FROM messaggi m WHERE m.discussione_id = d.id ORDER BY m.id DESC LIMIT 1), false) AS ultimo_da_staff
    FROM discussioni d JOIN edizioni e ON e.id = d.edizione_id JOIN corsi c ON c.id = e.corso_id JOIN utenti u ON u.id = d.autore_id
   WHERE ${EDIZIONI_VISIBILI} AND (d.tipo = 'forum' OR d.autore_id = $2 OR $1 IN ('docente', 'amministratore'))`;

export async function discussioniVisibili(s: Sessione, tipo: "forum" | "assistenza", edizioneId?: string): Promise<Discussione[]> {
  const db = await getDb();
  return db.query<Discussione>(
    `${SQL_DISCUSSIONI} AND d.tipo = $4 AND ($5::text IS NULL OR d.edizione_id = $5) ORDER BY d.chiusa, d.aggiornata_il DESC LIMIT 200`,
    [...parametriVisibilita(s), tipo, edizioneId ?? null],
  );
}

export async function richiediDiscussione(s: Sessione, id: string): Promise<Discussione> {
  if (!FORMATO_UUID.test(id)) notFound();
  const db = await getDb();
  const [d] = await db.query<Discussione>(`${SQL_DISCUSSIONI} AND d.id = $4`, [...parametriVisibilita(s), id]);
  if (!d) notFound();
  return d;
}
