// Chi può vedere o modificare cosa. Ogni pagina, azione e API passa da qui:
// un id nell'indirizzo non basta mai.
//   allievo: solo le edizioni a cui è iscritto, se non ha esercitato il recesso
//   docente: le edizioni in cui insegna, i corsi che ha creato o in cui insegna
//   amministratore: tutto
//   ispettore: tutto in sola lettura, nella regione assegnata (CAL-05, CAM-03)
import { notFound } from "next/navigation";
import { getDb, leggiCorso, leggiLayout, registraAudit, type Corso, type Layout, type Regione } from "@/lib/dominio";
import { richiediRuolo, type Ruolo, type Sessione } from "@/lib/sessione";

export type Edizione = {
  id: string; corso_id: string; corso: string; tema: string; copertina_id: string | null; regione: Regione; tipo: string; ore_totali: number; modalita: string;
  docente_id: string; docente: string; data_inizio: string; data_fine: string; stato: "pianificata" | "attiva" | "conclusa"; iscritti: number;
};

const STAFF: Ruolo[] = ["docente", "amministratore", "ispettore"];
export const FORMATO_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Condizione SQL sulle edizioni visibili: usa gli alias `e` (edizioni) e `c` (corsi) e i parametri $1-$3. */
export const EDIZIONI_VISIBILI = `(
  $1 = 'amministratore'
  OR ($1 = 'docente' AND e.docente_id = $2)
  OR ($1 = 'ispettore' AND ($3::text IS NULL OR c.regione = $3))
  OR ($1 = 'allievo' AND EXISTS (SELECT 1 FROM iscrizioni ii WHERE ii.edizione_id = e.id AND ii.allievo_id = $2 AND ii.chiusa_il IS NULL)))`;
export const parametriVisibilita = (s: Sessione) => [s.ruolo, s.id, s.ambitoRegione];

const SQL_EDIZIONI = `
  SELECT e.id, e.corso_id, c.titolo AS corso, c.tema, c.copertina_id, c.regione, c.tipo, c.ore_totali, c.modalita, e.docente_id, d.nome AS docente,
         e.data_inizio::text, e.data_fine::text, e.stato, (SELECT count(*)::int FROM iscrizioni i WHERE i.edizione_id = e.id) AS iscritti
    FROM edizioni e JOIN corsi c ON c.id = e.corso_id JOIN docenti d ON d.id = e.docente_id
   WHERE ${EDIZIONI_VISIBILI}`;

export async function edizioniVisibili(s: Sessione): Promise<Edizione[]> {
  const db = await getDb();
  return db.query<Edizione>(
    `${SQL_EDIZIONI} ORDER BY CASE e.stato WHEN 'attiva' THEN 0 WHEN 'pianificata' THEN 1 ELSE 2 END, e.data_inizio DESC, e.id`,
    parametriVisibilita(s),
  );
}

export async function trovaEdizione(s: Sessione, edizioneId: string): Promise<Edizione | null> {
  const db = await getDb();
  const [edizione] = await db.query<Edizione>(`${SQL_EDIZIONI} AND e.id = $4`, [...parametriVisibilita(s), edizioneId]);
  return edizione ?? null;
}

/** Una riga per edizione ogni 15 minuti: passare da una scheda all'altra è la stessa consultazione. */
async function registraConsultazione(ispettoreId: string, edizioneId: string): Promise<void> {
  const db = await getDb();
  const recenti = await db.query(
    `SELECT 1 FROM audit_log WHERE attore = $1 AND azione = 'consulta_edizione' AND dettagli->>'edizioneId' = $2
        AND creato_il > now() - interval '15 minutes' LIMIT 1`,
    [ispettoreId, edizioneId],
  );
  if (recenti.length === 0) await registraAudit(db, ispettoreId, "consulta_edizione", { edizioneId });
}

/** Edizione vista da docenti, amministratori e ispettori. */
export async function richiediEdizione(edizioneId: string): Promise<{ sessione: Sessione; edizione: Edizione; gestisce: boolean }> {
  const sessione = await richiediRuolo(...STAFF);
  const edizione = await trovaEdizione(sessione, edizioneId);
  if (!edizione) notFound();
  if (sessione.ruolo === "ispettore") await registraConsultazione(sessione.id, edizioneId);
  return { sessione, edizione, gestisce: sessione.ruolo !== "ispettore" };
}

/** Come `richiediEdizione`, ma per le modifiche: l'ispettore resta fuori. */
export async function richiediGestioneEdizione(edizioneId: string, ...ruoli: Ruolo[]): Promise<{ sessione: Sessione; edizione: Edizione }> {
  const sessione = await richiediRuolo(...(ruoli.length > 0 ? ruoli : (["docente", "amministratore"] as Ruolo[])));
  const edizione = await trovaEdizione(sessione, edizioneId);
  if (!edizione) notFound();
  return { sessione, edizione };
}

export async function puoModificareCorso(s: Sessione, corsoId: string): Promise<boolean> {
  if (s.ruolo !== "amministratore" && s.ruolo !== "docente") return false;
  const db = await getDb();
  const righe = await db.query(
    `SELECT 1 FROM corsi c WHERE c.id = $1 AND ($2 = 'amministratore' OR c.creato_da = $3
        OR EXISTS (SELECT 1 FROM edizioni e WHERE e.corso_id = c.id AND e.docente_id = $3))`,
    [corsoId, s.ruolo, s.id],
  );
  return righe.length > 0;
}

export async function richiediCorsoModificabile(corsoId: string): Promise<{ sessione: Sessione; corso: Corso }> {
  const sessione = await richiediRuolo("docente", "amministratore");
  const corso = (await puoModificareCorso(sessione, corsoId)) ? await leggiCorso(corsoId, await getDb()) : null;
  if (!corso) notFound();
  return { sessione, corso };
}

/** Layout di attestato che l'utente può modificare: quelli della piattaforma solo l'amministratore, gli altri chi modifica il corso. */
export async function richiediLayoutModificabile(layoutId: string): Promise<{ sessione: Sessione; layout: Layout }> {
  const sessione = await richiediRuolo("docente", "amministratore");
  const layout = FORMATO_UUID.test(layoutId) ? await leggiLayout(layoutId, await getDb()) : null;
  if (!layout || !(layout.corso_id === null ? sessione.ruolo === "amministratore" : await puoModificareCorso(sessione, layout.corso_id))) notFound();
  return { sessione, layout };
}

export type IscrizioneCorso = { edizione_id: string; corso_id: string; corso: string; tema: string; copertina_id: string | null; regione: Regione; stato: string; data_fine: string };

/** Edizione in cui l'allievo segue il corso: quella attiva, altrimenti la più recente. */
export async function iscrizioneAlCorso(allievoId: string, corsoId: string): Promise<IscrizioneCorso | null> {
  const db = await getDb();
  const [riga] = await db.query<IscrizioneCorso>(
    `SELECT e.id AS edizione_id, c.id AS corso_id, c.titolo AS corso, c.tema, c.copertina_id, c.regione, e.stato, e.data_fine::text
       FROM iscrizioni i JOIN edizioni e ON e.id = i.edizione_id JOIN corsi c ON c.id = e.corso_id
      WHERE i.allievo_id = $1 AND i.chiusa_il IS NULL AND c.id = $2 AND c.stato <> 'bozza'
      ORDER BY (e.stato = 'attiva') DESC, e.data_inizio DESC LIMIT 1`,
    [allievoId, corsoId],
  );
  return riga ?? null;
}

export type UsoFile = "materiale" | "consegna" | "copertina" | "logo";
export type FileCaricato = { id: string; nome: string; tipo: string; dimensione: number; percorso: string; corso_id: string | null; caricato_da: string; uso: UsoFile };

/**
 * File che l'utente può scaricare, o null. I materiali si vedono se una lezione di un proprio
 * corso li usa; i loghi se li usa un attestato visibile o, per i docenti, un layout che possono scegliere.
 */
export async function trovaFile(s: Sessione, fileId: string): Promise<FileCaricato | null> {
  if (!FORMATO_UUID.test(fileId)) return null;
  const db = await getDb();
  const [file] = await db.query<FileCaricato>(
    `SELECT f.id, f.nome, f.tipo, f.dimensione, f.percorso, f.corso_id, f.caricato_da, f.uso FROM file_caricati f
      WHERE f.id = $4 AND (
        f.caricato_da = $2 OR $1 = 'amministratore'
        OR (f.uso = 'consegna' AND $1 <> 'allievo' AND EXISTS (
              SELECT 1 FROM consegne k JOIN edizioni e ON e.id = k.edizione_id JOIN corsi c ON c.id = e.corso_id
               WHERE k.file_id = f.id AND ${EDIZIONI_VISIBILI}))
        OR (f.uso = 'materiale' AND $1 = 'docente' AND EXISTS (
              SELECT 1 FROM corsi c WHERE c.id = f.corso_id AND (c.creato_da = $2 OR EXISTS (
                SELECT 1 FROM edizioni e WHERE e.corso_id = c.id AND e.docente_id = $2))))
        OR (f.uso = 'materiale' AND EXISTS (
              SELECT 1 FROM lezioni l JOIN moduli m ON m.id = l.modulo_id JOIN corsi c ON c.id = m.corso_id JOIN edizioni e ON e.corso_id = c.id
               WHERE (l.pubblicata OR $1 <> 'allievo') AND l.blocchi::text LIKE '%/file/' || f.id::text || '%' AND ${EDIZIONI_VISIBILI}))
        OR (f.uso = 'logo' AND EXISTS (
              SELECT 1 FROM attestati a JOIN edizioni e ON e.id = a.edizione_id JOIN corsi c ON c.id = e.corso_id
               WHERE a.layout->'disegno' @> $5::jsonb AND ($1 <> 'allievo' OR a.allievo_id = $2) AND ${EDIZIONI_VISIBILI}))
        OR (f.uso = 'logo' AND $1 = 'docente' AND EXISTS (
              SELECT 1 FROM layout_attestati l LEFT JOIN corsi c ON c.id = l.corso_id OR c.layout_id = l.id
               WHERE l.disegno @> $5::jsonb AND (l.predefinito OR c.creato_da = $2 OR EXISTS (
                 SELECT 1 FROM edizioni e WHERE e.corso_id = c.id AND e.docente_id = $2)))))`,
    [...parametriVisibilita(s), fileId, JSON.stringify({ elementi: [{ fileId: fileId.toLowerCase() }] })],
  );
  return file ?? null;
}
