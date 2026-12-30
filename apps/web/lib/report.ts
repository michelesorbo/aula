// Riepilogo delle edizioni: lo mostrano la pagina Report e le esportazioni.
import { getDb } from "@/lib/dominio";
import { EDIZIONI_VISIBILI, parametriVisibilita } from "@/lib/permessi";
import type { Sessione } from "@/lib/sessione";

export type RigaRiepilogo = {
  id: string; corso: string; regione: string; docente: string; stato: string; data_inizio: string; data_fine: string;
  iscritti: number; avanzamento: number | null; prove: number; superate: number; attestati: number; gradimento: number | null; questionari: number;
};

export async function riepilogoEdizioni(s: Sessione, filtri: { stato?: string; regione?: string } = {}): Promise<RigaRiepilogo[]> {
  const db = await getDb();
  const righe = await db.query<RigaRiepilogo>(
    `SELECT e.id, c.titolo AS corso, c.regione, d.nome AS docente, e.stato, e.data_inizio::text, e.data_fine::text, i.n AS iscritti,
            CASE WHEN i.n * l.n > 0 THEN round(100.0 * p.n / (i.n * l.n))::int END AS avanzamento,
            q.n AS prove, q.superate, t.n AS attestati, g.n AS questionari, CASE WHEN g.n >= 3 THEN g.media END AS gradimento
       FROM edizioni e JOIN corsi c ON c.id = e.corso_id JOIN docenti d ON d.id = e.docente_id
       CROSS JOIN LATERAL (SELECT count(*)::int AS n FROM iscrizioni WHERE edizione_id = e.id) i
       CROSS JOIN LATERAL (SELECT count(*)::int AS n FROM lezioni x JOIN moduli m ON m.id = x.modulo_id WHERE m.corso_id = c.id AND x.pubblicata AND x.obbligatoria) l
       CROSS JOIN LATERAL (SELECT count(*)::int AS n FROM progressi_lezioni x JOIN lezioni y ON y.id = x.lezione_id AND y.pubblicata AND y.obbligatoria
                            WHERE x.edizione_id = e.id AND x.completata_il IS NOT NULL) p
       CROSS JOIN LATERAL (SELECT count(*)::int AS n, count(*) FILTER (WHERE stato = 'superato')::int AS superate FROM tentativi_quiz
                            WHERE edizione_id = e.id AND stato IN ('superato', 'non_superato')) q
       CROSS JOIN LATERAL (SELECT count(*)::int AS n FROM attestati WHERE edizione_id = e.id AND revocato_il IS NULL) t
       CROSS JOIN LATERAL (SELECT count(DISTINCT r.id)::int AS n, avg(v.value::numeric)::float8 AS media FROM risposte_gradimento r
                            CROSS JOIN LATERAL jsonb_each_text(r.risposte->'voti') v WHERE r.edizione_id = e.id AND v.value ~ '^[1-5]$') g
      WHERE ${EDIZIONI_VISIBILI} AND ($4 = '' OR e.stato = $4) AND ($5 = '' OR c.regione = $5)
      ORDER BY e.data_inizio DESC, e.id LIMIT 500`,
    [...parametriVisibilita(s), filtri.stato ?? "", filtri.regione ?? ""],
  );
  return righe;
}
