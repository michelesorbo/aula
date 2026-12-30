// Consultazioni in sola lettura su corsi e allievi.
// Usate dal server MCP "formazione" e dal tutor AI. Nessuna funzione qui
// modifica dati. I campi di testo (titoli, nomi) li ha scritti qualcuno:
// chi li passa a un modello li tratta come dati.
import { getDb, type Db } from "../../../db/src/client.ts";
import { generaReportFrequenza, totaliReport } from "../frequenza/report.ts";
import type { AttivitaCalendarizzata } from "../regioni/index.ts";
import type { Regione } from "../regioni/tipi.ts";

/**
 * Data di riferimento per "giorni dall'ultimo accesso": i dati demo sono una
 * fotografia al 9 dicembre 2026. AULA_DATA_RIFERIMENTO=oggi usa la data reale,
 * che in produzione è già quella predefinita.
 */
export function dataRiferimento(): string {
  const valore = process.env.AULA_DATA_RIFERIMENTO || (process.env.NODE_ENV === "production" ? "oggi" : "2026-12-09");
  if (valore === "oggi") return new Date().toISOString().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(valore) || Number.isNaN(Date.parse(valore))) {
    throw new Error("AULA_DATA_RIFERIMENTO deve essere AAAA-MM-GG oppure 'oggi'");
  }
  return valore;
}

/** Giorni interi trascorsi tra un istante e la data di riferimento. */
export function giorniDa(istante: Date | string, riferimento = dataRiferimento()): number {
  const ms = Date.parse(`${riferimento}T23:59:59Z`) - new Date(istante).getTime();
  return Math.max(0, Math.floor(ms / 86_400_000));
}

export type TipoCorso = "finanziato" | "autofinanziato" | "riconosciuto";
export type FiltriCorsi = { tipo?: TipoCorso; regione?: Regione };
export type CorsoConEdizioni = {
  id: string;
  titolo: string;
  tipo: TipoCorso;
  regione: Regione;
  oreTotali: number;
  edizioniAttive: Array<{ id: string; dataInizio: string; dataFine: string; docente: string; iscritti: number }>;
};

export const MAX_RISULTATI = 50;

/** Corsi ed edizioni attive. */
export async function elencaCorsi(filtri: FiltriCorsi = {}, db?: Db): Promise<CorsoConEdizioni[]> {
  const conn = db ?? (await getDb());
  const righe = await conn.query<{
    id: string; titolo: string; tipo: TipoCorso; regione: Regione; ore_totali: number;
    edizione_id: string | null; data_inizio: string | null; data_fine: string | null; docente: string | null; iscritti: number | null;
  }>(
    `SELECT c.id, c.titolo, c.tipo, c.regione, c.ore_totali,
            e.id AS edizione_id, e.data_inizio::text, e.data_fine::text, d.nome AS docente,
            (SELECT count(*)::int FROM iscrizioni i WHERE i.edizione_id = e.id) AS iscritti
       FROM corsi c
       LEFT JOIN edizioni e ON e.corso_id = c.id AND e.stato = 'attiva'
       LEFT JOIN docenti d ON d.id = e.docente_id
      WHERE ($1::text IS NULL OR c.tipo = $1) AND ($2::text IS NULL OR c.regione = $2)
      ORDER BY c.id, e.data_inizio`,
    [filtri.tipo ?? null, filtri.regione ?? null],
  );

  const corsi = new Map<string, CorsoConEdizioni>();
  for (const r of righe) {
    let corso = corsi.get(r.id);
    if (!corso) {
      corso = { id: r.id, titolo: r.titolo, tipo: r.tipo, regione: r.regione, oreTotali: r.ore_totali, edizioniAttive: [] };
      corsi.set(r.id, corso);
    }
    if (r.edizione_id) {
      corso.edizioniAttive.push({
        id: r.edizione_id,
        dataInizio: r.data_inizio!,
        dataFine: r.data_fine!,
        docente: r.docente!,
        iscritti: r.iscritti ?? 0,
      });
    }
  }
  return [...corsi.values()].slice(0, MAX_RISULTATI);
}

type RigaIscrizione = {
  allievo_id: string;
  allievo: string;
  edizione_id: string;
  corso_id: string;
  corso: string;
  regione: Regione;
  test_previsti: number;
  test_svolti: number;
  pacchetti: number;
  pacchetti_completati: number;
  ultimo_accesso: Date | null;
};

// Ultimo accesso = ultimo ingresso a una lezione live o ultimo evento di fruizione.
const SQL_ISCRIZIONI = `
  SELECT a.id AS allievo_id, a.nome AS allievo, e.id AS edizione_id, c.id AS corso_id, c.titolo AS corso,
         c.regione, c.test_previsti,
         (SELECT count(*)::int FROM eventi_fruizione f
           WHERE f.edizione_id = e.id AND f.allievo_id = a.id AND f.tipo = 'test_svolto') AS test_svolti,
         (SELECT count(*)::int FROM pacchetti_scorm ps WHERE ps.corso_id = c.id) AS pacchetti,
         (SELECT count(*)::int FROM tentativi_scorm t
           WHERE t.edizione_id = e.id AND t.allievo_id = a.id AND t.stato IN ('completato', 'superato')) AS pacchetti_completati,
         GREATEST(
           (SELECT max(p.avvenuto_il) FROM presenze_live p JOIN sessioni_live s ON s.id = p.sessione_live_id
             WHERE s.edizione_id = e.id AND p.utente_esterno_id = a.id AND p.tipo = 'ingresso'),
           (SELECT max(f.avvenuto_il) FROM eventi_fruizione f WHERE f.edizione_id = e.id AND f.allievo_id = a.id)
         ) AS ultimo_accesso
    FROM iscrizioni i
    JOIN allievi a ON a.id = i.allievo_id
    JOIN edizioni e ON e.id = i.edizione_id
    JOIN corsi c ON c.id = e.corso_id`;

export type StatoIscrizione = {
  edizioneId: string;
  corsoId: string;
  corso: string;
  regione: Regione;
  ultimoAccesso: string | null;
  giorniDallUltimoAccesso: number | null;
  minutiFrequenza: { sincrona: number; asincrona: number; totale: number };
  test: { svolti: number; previsti: number };
  contenutiScorm: { completati: number; totali: number };
};
export type StatoAllievo = { id: string; nome: string; iscrizioni: StatoIscrizione[] };

/** Avanzamento, ultimo accesso e test svolti di un allievo, per ogni edizione a cui è iscritto. */
export async function statoAllievo(allievoId: string, db?: Db): Promise<StatoAllievo | null> {
  const conn = db ?? (await getDb());
  const [allievo] = await conn.query<{ id: string; nome: string }>("SELECT id, nome FROM allievi WHERE id = $1", [allievoId]);
  if (!allievo) return null;
  const righe = await conn.query<RigaIscrizione>(`${SQL_ISCRIZIONI} WHERE a.id = $1 ORDER BY e.data_inizio`, [allievoId]);

  const iscrizioni: StatoIscrizione[] = [];
  for (const r of righe) {
    const report = await generaReportFrequenza(r.edizione_id, allievoId, conn);
    iscrizioni.push({
      edizioneId: r.edizione_id,
      corsoId: r.corso_id,
      corso: r.corso,
      regione: r.regione,
      ultimoAccesso: r.ultimo_accesso?.toISOString() ?? null,
      giorniDallUltimoAccesso: r.ultimo_accesso ? giorniDa(r.ultimo_accesso) : null,
      minutiFrequenza: totaliReport(report),
      test: { svolti: r.test_svolti, previsti: r.test_previsti },
      contenutiScorm: { completati: r.pacchetti_completati, totali: r.pacchetti },
    });
  }
  return { ...allievo, iscrizioni };
}

export type AllievoInattivo = {
  allievoId: string;
  nome: string;
  edizioneId: string;
  corso: string;
  ultimoAccesso: string | null;
  motivi: string[];
};

/** Allievi senza accessi da `giorni` giorni o con test non svolti, nelle edizioni attive. */
export async function allieviInattivi(
  opzioni: { giorni?: number; edizioneId?: string; includiTestNonSvolti?: boolean } = {},
  db?: Db,
): Promise<AllievoInattivo[]> {
  const conn = db ?? (await getDb());
  const giorni = opzioni.giorni ?? 7;
  const righe = await conn.query<RigaIscrizione>(
    `${SQL_ISCRIZIONI} WHERE e.stato = 'attiva' AND i.chiusa_il IS NULL AND ($1::text IS NULL OR e.id = $1) ORDER BY a.id, e.id`,
    [opzioni.edizioneId ?? null],
  );

  const risultato: AllievoInattivo[] = [];
  for (const r of righe) {
    const motivi: string[] = [];
    if (!r.ultimo_accesso) motivi.push("mai collegato");
    else if (giorniDa(r.ultimo_accesso) >= giorni) motivi.push(`nessun accesso da ${giorniDa(r.ultimo_accesso)} giorni`);
    if (opzioni.includiTestNonSvolti !== false && r.test_svolti < r.test_previsti) {
      motivi.push(`test svolti ${r.test_svolti} su ${r.test_previsti}`);
    }
    if (motivi.length > 0) {
      risultato.push({
        allievoId: r.allievo_id,
        nome: r.allievo,
        edizioneId: r.edizione_id,
        corso: r.corso,
        ultimoAccesso: r.ultimo_accesso?.toISOString() ?? null,
        motivi,
      });
    }
  }
  return risultato.slice(0, MAX_RISULTATI);
}

/**
 * Attività online calendarizzate nell'edizione (CAM-06). Il titolo è quello che
 * compare nel report di frequenza: per gli SCORM è il titolo del pacchetto.
 */
export async function calendarioAsincrono(edizioneId: string, db?: Db): Promise<Array<AttivitaCalendarizzata & { lezioneId: string }>> {
  const conn = db ?? (await getDb());
  const righe = await conn.query<{ lezione_id: string; titolo: string; calendarizzato_il: string }>(
    `SELECT c.lezione_id, coalesce(p.titolo, l.titolo) AS titolo, c.calendarizzato_il::text
       FROM calendario_asincrono c JOIN lezioni l ON l.id = c.lezione_id LEFT JOIN pacchetti_scorm p ON p.id = l.pacchetto_id
      WHERE c.edizione_id = $1
      ORDER BY c.calendarizzato_il, titolo`,
    [edizioneId],
  );
  return righe.map((r) => ({ lezioneId: r.lezione_id, titolo: r.titolo, calendarizzatoIl: r.calendarizzato_il }));
}
