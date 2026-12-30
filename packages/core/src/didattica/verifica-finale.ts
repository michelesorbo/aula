// Verifica finale: chi può iniziarla (ASR-03) e verbale (ASR-06).
// Accordo 59/CSR, parte I, punti 3 e) e 5. Obbligatori solo per i corsi sulla
// sicurezza (`corsi.sicurezza_lavoro`), dove il blocco è sempre acceso; negli altri
// si attiva corso per corso (`corsi.verifica_con_frequenza`).
// Il confronto con il testo dell'Accordo è in docs/CORSI-SICUREZZA.md.
import type { Db } from "../../../db/src/client.ts";
import { generaReportFrequenza, totaliReport } from "../frequenza/report.ts";
import { leggiImpostazioni } from "../registro.ts";
import type { Corso, Progetto } from "./corsi.ts";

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

export type VerificaFinale = { lezione_id: string; quiz_id: string; titolo: string; domande: number; soglia: number; tempo_minuti: number | null; tentativi_massimi: number | null };

/** Le verifiche finali pubblicate di un corso, nell'ordine del programma. */
export const verificheFinali = (corsoId: string, db: Db): Promise<VerificaFinale[]> =>
  db.query<VerificaFinale>(
    `SELECT l.id AS lezione_id, q.id AS quiz_id, l.titolo, q.soglia, q.tempo_minuti, q.tentativi_massimi,
            least(q.domande_estratte, (SELECT count(*)::int FROM domande x WHERE x.quiz_id = q.id)) AS domande
       FROM lezioni l JOIN moduli m ON m.id = l.modulo_id JOIN quiz q ON q.id = l.quiz_id
      WHERE m.corso_id = $1 AND l.pubblicata AND q.tipo = 'verifica_finale' ORDER BY m.posizione, l.posizione, l.id`,
    [corsoId],
  );

/** L'Accordo conta le risposte esatte, non i punti (parte IV, 6.3). */
export const QUOTA_RISPOSTE_ESATTE = 70;

export type RigaVerbale = {
  allievo: { id: string; nome: string; codiceFiscale: string | null };
  /** Poteva sostenere la prova: frequenza raggiunta, prova già svolta, oppure corso senza questo vincolo. */
  ammesso: boolean;
  frequenza: number;
  /** Frequenza almeno pari alla soglia del corso. */
  frequenzaRaggiunta: boolean;
  tentativi: number;
  /** Il tentativo superato o, se manca, l'ultimo consegnato. */
  consegnataIl: Date | null;
  punteggio: number | null;
  /** Risposte del tutto esatte sulle domande ricevute. Null se la prova manca o non ha il dettaglio. */
  esatte: { numero: number; domande: number } | null;
  esito: "superato" | "non_superato" | "da_correggere" | "non_svolta";
};
export type VerbaleVerifica = {
  ente: { nome: string; sede: string; codiceFiscale: string };
  edizione: {
    id: string; corso: string; riferimentoNormativo: string; regione: string; docente: string; dataInizio: string; dataFine: string; oreTotali: number;
    sogliaFrequenza: number; modalita: Corso["modalita"]; sicurezzaLavoro: boolean;
    /** Chi deve sottoscrivere il verbale. Vuoto se non indicato nel corso. */
    responsabile: string;
  };
  /** Attività online di ogni modulo. Le lezioni in aula o in diretta non appartengono a un modulo. */
  moduli: Array<{ titolo: string; minuti: number }>;
  /** `online` nullo: prova fuori da Aula (colloquio, simulazione, prova pratica), con gli esiti da scrivere a mano. */
  prove: Array<{
    titolo: string;
    online: { lezioneId: string; domande: number; soglia: number; tempoMinuti: number | null; tentativiMassimi: number | null } | null;
    righe: RigaVerbale[];
  }>;
};

/**
 * Una prova per ogni verifica finale pubblicata del corso. Null se l'edizione non
 * esiste o non ne ha: i corsi sulla sicurezza però hanno sempre un verbale.
 */
export async function verbaleVerifica(edizioneId: string, db: Db): Promise<VerbaleVerifica | null> {
  const [e] = await db.query<{
    id: string; corso_id: string; corso: string; riferimento_normativo: string; regione: string; docente: string; data_inizio: string; data_fine: string;
    ore_totali: number; soglia_frequenza: number; verifica_con_frequenza: boolean; modalita: Corso["modalita"]; sicurezza_lavoro: boolean; progetto: Partial<Progetto>;
  }>(
    `SELECT e.id, c.id AS corso_id, c.titolo AS corso, c.riferimento_normativo, c.regione, d.nome AS docente, e.data_inizio::text, e.data_fine::text, c.ore_totali, c.soglia_frequenza,
            c.verifica_con_frequenza, c.modalita, c.sicurezza_lavoro, c.progetto
       FROM edizioni e JOIN corsi c ON c.id = e.corso_id JOIN docenti d ON d.id = e.docente_id WHERE e.id = $1`,
    [edizioneId],
  );
  if (!e) return null;
  const verifiche = await verificheFinali(e.corso_id, db);
  if (verifiche.length === 0 && !e.sicurezza_lavoro) return null;

  const [iscritti, tentativi, moduli, { ente }] = await Promise.all([
    db.query<{ id: string; nome: string; codice_fiscale: string | null }>(
      "SELECT a.id, a.nome, a.codice_fiscale FROM iscrizioni i JOIN allievi a ON a.id = i.allievo_id WHERE i.edizione_id = $1 ORDER BY a.nome, a.id",
      [edizioneId],
    ),
    db.query<{ quiz_id: string; allievo_id: string; stato: "superato" | "non_superato" | "da_correggere"; punteggio: number | null; inviato_il: Date; domande: number; esatte: number }>(
      `SELECT quiz_id, allievo_id, stato, punteggio::float8 AS punteggio, inviato_il, jsonb_array_length(domande) AS domande,
              (SELECT count(*)::int FROM jsonb_each(correzioni) c WHERE (c.value->>'quota')::float8 >= 1) AS esatte
         FROM tentativi_quiz
        WHERE edizione_id = $1 AND quiz_id = ANY ($2::uuid[]) AND stato <> 'in_corso' ORDER BY numero DESC`,
      [edizioneId, verifiche.map((v) => v.quiz_id)],
    ),
    db.query<{ titolo: string; minuti: number }>(
      `SELECT m.titolo, sum(l.durata_minuti)::int AS minuti FROM moduli m JOIN lezioni l ON l.modulo_id = m.id
        WHERE m.corso_id = $1 AND l.pubblicata GROUP BY m.id ORDER BY m.posizione, m.id`,
      [e.corso_id],
    ),
    leggiImpostazioni(db),
  ]);
  const frequenze = new Map(
    await Promise.all(
      iscritti.map(async (a) => [a.id, percentualeFrequenza(totaliReport(await generaReportFrequenza(edizioneId, a.id, db)).totale, e.ore_totali)] as const),
    ),
  );

  const righe = (quizId: string | null) =>
    iscritti.map((a): RigaVerbale => {
      const svolti = tentativi.filter((t) => t.quiz_id === quizId && t.allievo_id === a.id);
      const valido = svolti.find((t) => t.stato === "superato") ?? svolti[0];
      const frequenza = frequenze.get(a.id)!;
      const frequenzaRaggiunta = frequenza >= e.soglia_frequenza;
      return {
        allievo: { id: a.id, nome: a.nome, codiceFiscale: a.codice_fiscale },
        ammesso: !e.verifica_con_frequenza || frequenzaRaggiunta || svolti.length > 0,
        frequenza,
        frequenzaRaggiunta,
        tentativi: svolti.length,
        consegnataIl: valido?.inviato_il ?? null,
        punteggio: valido?.punteggio ?? null,
        esatte: valido && valido.stato !== "da_correggere" && valido.domande > 0 ? { numero: valido.esatte, domande: valido.domande } : null,
        esito: valido?.stato ?? "non_svolta",
      };
    });

  return {
    ente: { nome: ente.nome, sede: ente.sede, codiceFiscale: ente.codiceFiscale },
    edizione: {
      id: e.id, corso: e.corso, riferimentoNormativo: e.riferimento_normativo, regione: e.regione, docente: e.docente,
      dataInizio: e.data_inizio, dataFine: e.data_fine, oreTotali: e.ore_totali, sogliaFrequenza: e.soglia_frequenza,
      modalita: e.modalita, sicurezzaLavoro: e.sicurezza_lavoro, responsabile: e.progetto.responsabile ?? "",
    },
    moduli,
    prove:
      verifiche.length > 0
        ? verifiche.map((v) => ({
            titolo: v.titolo,
            online: { lezioneId: v.lezione_id, domande: v.domande, soglia: v.soglia, tempoMinuti: v.tempo_minuti, tentativiMassimi: v.tentativi_massimi },
            righe: righe(v.quiz_id),
          }))
        : [{ titolo: "Verifica finale", online: null, righe: righe(null) }],
  };
}
