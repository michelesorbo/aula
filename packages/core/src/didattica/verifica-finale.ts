// Verifica finale: chi può iniziarla (ASR-03) e verbale (ASR-06).
// Accordo 59/CSR, parte I, punti 3 e) e 5. Obbligatori solo per i corsi sulla
// sicurezza: il blocco si attiva corso per corso (`corsi.verifica_con_frequenza`).
import type { Db } from "../../../db/src/client.ts";
import { generaReportFrequenza, totaliReport } from "../frequenza/report.ts";
import { leggiImpostazioni } from "../registro.ts";

/** Minuti frequentati sulle ore del corso, in percentuale, arrotondata per difetto. */
export const percentualeFrequenza = (minuti: number, oreTotali: number): number => Math.floor((minuti / (oreTotali * 60)) * 100);

export type AccessoVerifica = { ammesso: boolean; frequenza: number; soglia: number };

/** Null se il corso non lega la verifica finale alla frequenza. */
export async function accessoVerificaFinale(edizioneId: string, allievoId: string, db: Db): Promise<AccessoVerifica | null> {
  const [corso] = await db.query<{ ore_totali: number; soglia_frequenza: number; verifica_con_frequenza: boolean }>(
    "SELECT c.ore_totali, c.soglia_frequenza, c.verifica_con_frequenza FROM edizioni e JOIN corsi c ON c.id = e.corso_id WHERE e.id = $1",
    [edizioneId],
  );
  if (!corso?.verifica_con_frequenza) return null;
  const { totale } = totaliReport(await generaReportFrequenza(edizioneId, allievoId, db));
  const frequenza = percentualeFrequenza(totale, corso.ore_totali);
  return { ammesso: frequenza >= corso.soglia_frequenza, frequenza, soglia: corso.soglia_frequenza };
}

export type RigaVerbale = {
  allievo: { id: string; nome: string; codiceFiscale: string | null };
  frequenza: number;
  /** Frequenza almeno pari alla soglia del corso. */
  frequenzaRaggiunta: boolean;
  tentativi: number;
  /** Il tentativo superato o, se manca, l'ultimo consegnato. */
  consegnataIl: Date | null;
  punteggio: number | null;
  esito: "superato" | "non_superato" | "da_correggere" | "non_svolta";
};
export type VerbaleVerifica = {
  ente: { nome: string; sede: string };
  edizione: {
    id: string; corso: string; riferimentoNormativo: string; regione: string; docente: string; dataInizio: string; dataFine: string; oreTotali: number;
    sogliaFrequenza: number;
  };
  prove: Array<{ lezioneId: string; titolo: string; domande: number; soglia: number; tempoMinuti: number | null; tentativiMassimi: number | null; righe: RigaVerbale[] }>;
};

/** Una prova per ogni verifica finale pubblicata del corso. Null se l'edizione non esiste o non ne ha. */
export async function verbaleVerifica(edizioneId: string, db: Db): Promise<VerbaleVerifica | null> {
  const [e] = await db.query<{
    id: string; corso_id: string; corso: string; riferimento_normativo: string; regione: string; docente: string; data_inizio: string; data_fine: string;
    ore_totali: number; soglia_frequenza: number;
  }>(
    `SELECT e.id, c.id AS corso_id, c.titolo AS corso, c.riferimento_normativo, c.regione, d.nome AS docente, e.data_inizio::text, e.data_fine::text, c.ore_totali, c.soglia_frequenza
       FROM edizioni e JOIN corsi c ON c.id = e.corso_id JOIN docenti d ON d.id = e.docente_id WHERE e.id = $1`,
    [edizioneId],
  );
  if (!e) return null;
  const verifiche = await db.query<{ lezione_id: string; quiz_id: string; titolo: string; domande: number; soglia: number; tempo_minuti: number | null; tentativi_massimi: number | null }>(
    `SELECT l.id AS lezione_id, q.id AS quiz_id, l.titolo, q.soglia, q.tempo_minuti, q.tentativi_massimi,
            least(q.domande_estratte, (SELECT count(*)::int FROM domande x WHERE x.quiz_id = q.id)) AS domande
       FROM lezioni l JOIN moduli m ON m.id = l.modulo_id JOIN quiz q ON q.id = l.quiz_id
      WHERE m.corso_id = $1 AND l.pubblicata AND q.tipo = 'verifica_finale' ORDER BY m.posizione, l.posizione, l.id`,
    [e.corso_id],
  );
  if (verifiche.length === 0) return null;

  const [iscritti, tentativi, { ente }] = await Promise.all([
    db.query<{ id: string; nome: string; codice_fiscale: string | null }>(
      "SELECT a.id, a.nome, a.codice_fiscale FROM iscrizioni i JOIN allievi a ON a.id = i.allievo_id WHERE i.edizione_id = $1 ORDER BY a.nome, a.id",
      [edizioneId],
    ),
    db.query<{ quiz_id: string; allievo_id: string; stato: "superato" | "non_superato" | "da_correggere"; punteggio: number | null; inviato_il: Date }>(
      `SELECT quiz_id, allievo_id, stato, punteggio::float8 AS punteggio, inviato_il FROM tentativi_quiz
        WHERE edizione_id = $1 AND quiz_id = ANY ($2::uuid[]) AND stato <> 'in_corso' ORDER BY numero DESC`,
      [edizioneId, verifiche.map((v) => v.quiz_id)],
    ),
    leggiImpostazioni(db),
  ]);
  const frequenze = new Map(
    await Promise.all(
      iscritti.map(async (a) => [a.id, percentualeFrequenza(totaliReport(await generaReportFrequenza(edizioneId, a.id, db)).totale, e.ore_totali)] as const),
    ),
  );

  return {
    ente: { nome: ente.nome, sede: ente.sede },
    edizione: {
      id: e.id, corso: e.corso, riferimentoNormativo: e.riferimento_normativo, regione: e.regione, docente: e.docente,
      dataInizio: e.data_inizio, dataFine: e.data_fine, oreTotali: e.ore_totali, sogliaFrequenza: e.soglia_frequenza,
    },
    prove: verifiche.map((v) => ({
      lezioneId: v.lezione_id, titolo: v.titolo, domande: v.domande, soglia: v.soglia, tempoMinuti: v.tempo_minuti, tentativiMassimi: v.tentativi_massimi,
      righe: iscritti.map((a): RigaVerbale => {
        const svolti = tentativi.filter((t) => t.quiz_id === v.quiz_id && t.allievo_id === a.id);
        const valido = svolti.find((t) => t.stato === "superato") ?? svolti[0];
        const frequenza = frequenze.get(a.id)!;
        return {
          allievo: { id: a.id, nome: a.nome, codiceFiscale: a.codice_fiscale },
          frequenza,
          frequenzaRaggiunta: frequenza >= e.soglia_frequenza,
          tentativi: svolti.length,
          consegnataIl: valido?.inviato_il ?? null,
          punteggio: valido?.punteggio ?? null,
          esito: valido?.stato ?? "non_svolta",
        };
      }),
    })),
  };
}
