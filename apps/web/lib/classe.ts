// Situazione della classe: una riga per iscritto. La usano la pagina
// dell'edizione, il registro e le esportazioni.
import { generaReportFrequenza, getDb, percentualeFrequenza, percorsoAllievo, totaliReport, type Percorso, type RigaReportFrequenza } from "@/lib/dominio";
import type { Edizione } from "@/lib/permessi";

export type AllievoClasse = {
  id: string; nome: string; email: string; codiceFiscale: string | null; ultimoAccesso: Date | null;
  /** Accesso chiuso dopo un recesso: resta nel registro per quello che ha frequentato. */
  chiusaIl: Date | null;
  percorso: Percorso; report: RigaReportFrequenza[]; totali: ReturnType<typeof totaliReport>;
  /** Frequenza sulle ore totali del corso, in percentuale. */
  frequenza: number;
};

export async function leggiClasse(edizione: Edizione, allievoId: string | null = null): Promise<AllievoClasse[]> {
  const db = await getDb();
  const iscritti = await db.query<{ id: string; nome: string; email: string; codice_fiscale: string | null; chiusa_il: Date | null; ultimo_accesso: Date | null }>(
    `SELECT a.id, a.nome, u.email, a.codice_fiscale, i.chiusa_il,
            -- Ultima volta in Aula, contando anche le lezioni seguite in questa edizione.
            GREATEST(u.ultimo_accesso,
              (SELECT max(f.avvenuto_il) FROM eventi_fruizione f WHERE f.edizione_id = i.edizione_id AND f.allievo_id = a.id),
              (SELECT max(p.avvenuto_il) FROM presenze_live p JOIN sessioni_live s ON s.id = p.sessione_live_id WHERE s.edizione_id = i.edizione_id AND p.utente_esterno_id = a.id)
            ) AS ultimo_accesso
       FROM iscrizioni i JOIN allievi a ON a.id = i.allievo_id JOIN utenti u ON u.id = a.id
      WHERE i.edizione_id = $1 AND ($2::text IS NULL OR a.id = $2) ORDER BY a.nome, a.id`,
    [edizione.id, allievoId],
  );
  return Promise.all(
    iscritti.map(async (a) => {
      const [percorso, report] = await Promise.all([percorsoAllievo(edizione.corso_id, edizione.id, a.id, db), generaReportFrequenza(edizione.id, a.id, db)]);
      const totali = totaliReport(report);
      return {
        id: a.id, nome: a.nome, email: a.email, codiceFiscale: a.codice_fiscale, ultimoAccesso: a.ultimo_accesso, chiusaIl: a.chiusa_il,
        percorso, report, totali, frequenza: percentualeFrequenza(totali.totale, edizione.ore_totali),
      };
    }),
  );
}
