// Registro di un'edizione: programma, calendario, presenze e fruizione per
// allievo (CAL-04, CAM-04). Lo usano la pagina del registro e il report PDF di
// fine corso (CAL-07), così mostrano gli stessi dati.
// Chi chiama ha già verificato che l'utente può vedere l'edizione.
import type { Db } from "../../../db/src/client.ts";
import { calendarioAsincrono, dataRiferimento } from "../formazione/consultazioni.ts";
import { generaReportFrequenza, totaliReport, type RigaReportFrequenza } from "../frequenza/report.ts";
import { avvisiFrequenza, conservazioneMinima, regoleRegione, type Avviso, type RegoleRegione } from "../regioni/index.ts";
import { quotaFadEdizione, type OrePreviste } from "../regioni/quote.ts";
import { leggiImpostazioni } from "../registro.ts";
import { strutturaCorso, type Modulo } from "./corsi.ts";
import { percorsoAllievo } from "./progressi.ts";
import { percentualeFrequenza } from "./verifica-finale.ts";

export type SessioneRegistro = {
  id: string; titolo: string; inizio_previsto: Date; fine_prevista: Date; chiusa_il: Date | null;
  modalita: "videoconferenza" | "presenza"; piattaforma: string; luogo: string;
};
export type SchedaRegistro = {
  allievo: { id: string; nome: string };
  righe: RigaReportFrequenza[];
  totali: ReturnType<typeof totaliReport>;
  frequenza: number;
  attivita: { completate: number; totale: number };
  avvisi: Avviso[];
  contenutiScorm: Array<{ titolo: string; stato: string; punteggio: string | null }>;
  /** Quando l'allievo ha confermato la scheda del corso (ASR-08), se il corso lo chiede. */
  presaVisione: Date | null;
};
export type RegistroEdizione = {
  ente: string;
  edizione: { id: string; corso: string; riferimentoNormativo: string; regione: string; docente: string; dataInizio: string; dataFine: string; oreTotali: number; chiedePresaVisione: boolean };
  regole: RegoleRegione;
  programma: Modulo[];
  sessioni: SessioneRegistro[];
  schede: SchedaRegistro[];
  /** Ore previste a distanza e in presenza, con gli avvisi sulle quote. */
  fad: { previste: OrePreviste; avvisi: Avviso[] };
  /** Report giornalieri archiviati dal worker (CAM-02). */
  archivio: { report: number; ultimo: Date | null; conservareFinoAl: string | null };
};

/** Con `allievoId` la scheda è una sola. Null se l'edizione non esiste o l'allievo non è iscritto. */
export async function registroEdizione(edizioneId: string, db: Db, opzioni: { allievoId?: string } = {}): Promise<RegistroEdizione | null> {
  const [e] = await db.query<{
    id: string; corso_id: string; corso: string; riferimento_normativo: string; regione: string; docente: string; data_inizio: string; data_fine: string; ore_totali: number; presa_visione: boolean;
  }>(
    `SELECT e.id, c.id AS corso_id, c.titolo AS corso, c.riferimento_normativo, c.regione, d.nome AS docente, e.data_inizio::text, e.data_fine::text, c.ore_totali, c.presa_visione
       FROM edizioni e JOIN corsi c ON c.id = e.corso_id JOIN docenti d ON d.id = e.docente_id WHERE e.id = $1`,
    [edizioneId],
  );
  if (!e) return null;

  const [iscritti, sessioni, tentativi, conferme, programma, attivitaAsincrone, { ente }, fad, [archivio]] = await Promise.all([
    db.query<{ id: string; nome: string }>(
      `SELECT a.id, a.nome FROM iscrizioni i JOIN allievi a ON a.id = i.allievo_id
        WHERE i.edizione_id = $1 AND ($2::text IS NULL OR a.id = $2) ORDER BY a.nome, a.id`,
      [edizioneId, opzioni.allievoId ?? null],
    ),
    db.query<SessioneRegistro>(
      `SELECT id, titolo, inizio_previsto, fine_prevista, chiusa_il, modalita, piattaforma, luogo
         FROM sessioni_live WHERE edizione_id = $1 ORDER BY inizio_previsto, id`,
      [edizioneId],
    ),
    db.query<{ allievo_id: string; titolo: string; stato: string; punteggio: string | null }>(
      `SELECT t.allievo_id, p.titolo, t.stato, t.punteggio::text FROM tentativi_scorm t JOIN pacchetti_scorm p ON p.id = t.pacchetto_id
        WHERE t.edizione_id = $1 ORDER BY p.titolo`,
      [edizioneId],
    ),
    db.query<{ allievo_id: string; confermata_il: Date }>("SELECT allievo_id, confermata_il FROM prese_visione WHERE edizione_id = $1", [edizioneId]),
    strutturaCorso(e.corso_id, db, { soloPubblicate: true }),
    calendarioAsincrono(edizioneId, db),
    leggiImpostazioni(db),
    quotaFadEdizione(edizioneId, db),
    db.query<{ report: number; ultimo: Date | null }>("SELECT count(*)::int AS report, max(generato_il) AS ultimo FROM report_frequenza WHERE edizione_id = $1", [edizioneId]),
  ]);
  if (opzioni.allievoId !== undefined && iscritti.length === 0) return null;

  const regole = regoleRegione(e.regione);
  const concluse = sessioni.filter((s) => s.chiusa_il).map((s) => ({ titolo: s.titolo, inizioPrevisto: s.inizio_previsto, finePrevista: s.fine_prevista }));
  const oggi = dataRiferimento();
  const schede = await Promise.all(
    iscritti.map(async (allievo): Promise<SchedaRegistro> => {
      const [righe, percorso] = await Promise.all([generaReportFrequenza(edizioneId, allievo.id, db), percorsoAllievo(e.corso_id, edizioneId, allievo.id, db)]);
      const totali = totaliReport(righe);
      return {
        allievo,
        righe,
        totali,
        frequenza: percentualeFrequenza(totali.totale, e.ore_totali),
        attivita: { completate: percorso.completate, totale: percorso.totale },
        avvisi: avvisiFrequenza(righe, regole, concluse, { attivitaAsincrone, oggi }),
        contenutiScorm: tentativi.filter((t) => t.allievo_id === allievo.id).map(({ titolo, stato, punteggio }) => ({ titolo, stato, punteggio })),
        presaVisione: conferme.find((c) => c.allievo_id === allievo.id)?.confermata_il ?? null,
      };
    }),
  );
  return {
    ente: ente.nome,
    edizione: {
      id: e.id, corso: e.corso, riferimentoNormativo: e.riferimento_normativo, regione: e.regione, docente: e.docente,
      dataInizio: e.data_inizio, dataFine: e.data_fine, oreTotali: e.ore_totali, chiedePresaVisione: e.presa_visione,
    },
    regole, programma, sessioni, schede,
    fad: fad!,
    archivio: { ...archivio!, conservareFinoAl: conservazioneMinima(e.data_fine, regole) },
  };
}
