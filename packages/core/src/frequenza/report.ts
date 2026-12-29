// Report di frequenza per allievo: giorno, fascia oraria, durata, attività.
// Le prove di frequenza hanno peso normativo: vedi REQUISITI-NORMATIVI.md
// (bozza da validare: CAL-04, CAM-04). Ogni modifica a questo file passa da
// una persona (regola "ask" in .claude/settings.json).
import { getDb, type Db } from "../../../db/src/client.ts";
import type { PresenzaLive } from "../bbb/eventi.ts";
import { PAUSA_MASSIMA_LEZIONE_MS } from "../didattica/progressi.ts";
import { intervalliPresenza, minutiTra } from "./calcolo.ts";

export type RigaReportFrequenza = {
  giorno: string; // AAAA-MM-GG, ora italiana
  fasciaOraria: string; // HH:MM-HH:MM, ora italiana
  durataMinuti: number;
  modalita: "sincrona" | "asincrona";
  attivita: string;
};

export const FUSO_ORARIO = "Europe/Rome";

// Fruizione asincrona: eventi dello stesso contenuto distanti al massimo 30
// minuti formano un unico collegamento, misurato con l'orologio del server
// dal primo all'ultimo evento. Regola da validare con l'ufficio accreditamento.
// Le lezioni di Aula segnalano ogni minuto di essere aperte e visibili: per
// loro vale la pausa più corta di didattica/progressi.ts.
const PAUSA_MASSIMA_ASINCRONA_MS = 30 * 60_000;

const formatoGiorno = new Intl.DateTimeFormat("en-CA", {
  timeZone: FUSO_ORARIO,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
const formatoOra = new Intl.DateTimeFormat("it-IT", {
  timeZone: FUSO_ORARIO,
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

function riga(inizio: Date, fine: Date, modalita: RigaReportFrequenza["modalita"], attivita: string): RigaReportFrequenza {
  return {
    giorno: formatoGiorno.format(inizio),
    fasciaOraria: `${formatoOra.format(inizio)}-${formatoOra.format(fine)}`,
    durataMinuti: minutiTra(inizio, fine),
    modalita,
    attivita,
  };
}

export class AllievoNonIscrittoError extends Error {
  constructor(edizioneId: string, allievoId: string) {
    super(`L'allievo ${allievoId} non è iscritto all'edizione ${edizioneId}`);
    this.name = "AllievoNonIscrittoError";
  }
}

type RigaPresenza = {
  sessione_live_id: string;
  utente_esterno_id: string;
  tipo: "ingresso" | "uscita";
  avvenuto_il: Date;
};
type RigaSessione = { id: string; titolo: string; chiusa_il: Date | null };
type RigaFruizione = { avvenuto_il: Date; titolo: string; lezione: boolean };

/** Produce il report per allievo: un collegamento per riga, in ordine di tempo. */
export async function generaReportFrequenza(
  edizioneId: string,
  allievoId: string,
  db?: Db,
): Promise<RigaReportFrequenza[]> {
  const conn = db ?? (await getDb());

  const iscritto = await conn.query(
    "SELECT 1 FROM iscrizioni WHERE edizione_id = $1 AND allievo_id = $2",
    [edizioneId, allievoId],
  );
  if (iscritto.length === 0) throw new AllievoNonIscrittoError(edizioneId, allievoId);

  // --- Lezioni sincrone ---
  const sessioni = await conn.query<RigaSessione>(
    "SELECT id, titolo, chiusa_il FROM sessioni_live WHERE edizione_id = $1",
    [edizioneId],
  );
  const presenze = await conn.query<RigaPresenza>(
    `SELECT p.sessione_live_id, p.utente_esterno_id, p.tipo, p.avvenuto_il
       FROM presenze_live p
       JOIN sessioni_live s ON s.id = p.sessione_live_id
      WHERE s.edizione_id = $1 AND p.utente_esterno_id = $2
      ORDER BY p.avvenuto_il, p.id`,
    [edizioneId, allievoId],
  );

  const titoli = new Map(sessioni.map((s) => [s.id, s.titolo]));
  const chiusure: Record<string, Date> = {};
  for (const s of sessioni) if (s.chiusa_il) chiusure[s.id] = s.chiusa_il;

  const eventi: PresenzaLive[] = presenze.map((p) => ({
    sessioneLiveId: p.sessione_live_id,
    utenteEsternoId: p.utente_esterno_id,
    tipo: p.tipo,
    avvenutoIl: p.avvenuto_il,
  }));
  const righe: Array<RigaReportFrequenza & { inizio: number }> = intervalliPresenza(eventi, { chiusure }).map((i) => ({
    ...riga(i.inizio, i.fine, "sincrona", titoli.get(i.sessioneLiveId) ?? i.sessioneLiveId),
    inizio: i.inizio.getTime(),
  }));

  // --- Fruizione asincrona (SCORM e lezioni di Aula) ---
  const fruizione = await conn.query<RigaFruizione>(
    `SELECT e.avvenuto_il, coalesce(l.titolo, p.titolo, 'Contenuto SCORM') AS titolo, e.lezione_id IS NOT NULL AS lezione
       FROM eventi_fruizione e
       LEFT JOIN lezioni l ON l.id = e.lezione_id
       LEFT JOIN tentativi_scorm t ON t.id = e.tentativo_id
       LEFT JOIN pacchetti_scorm p ON p.id = t.pacchetto_id
      WHERE e.edizione_id = $1 AND e.allievo_id = $2
        AND e.tipo IN ('avvio_sco', 'commit_scorm', 'avvio_lezione', 'attivita_lezione', 'verifica_presenza', 'completamento_lezione')
      ORDER BY e.avvenuto_il, e.id`,
    [edizioneId, allievoId],
  );
  let gruppo: { inizio: Date; fine: Date; titolo: string } | null = null;
  const chiudiGruppo = () => {
    if (gruppo && minutiTra(gruppo.inizio, gruppo.fine) > 0) {
      righe.push({ ...riga(gruppo.inizio, gruppo.fine, "asincrona", gruppo.titolo), inizio: gruppo.inizio.getTime() });
    }
  };
  for (const evento of fruizione) {
    const continua =
      gruppo &&
      gruppo.titolo === evento.titolo &&
      evento.avvenuto_il.getTime() - gruppo.fine.getTime() <= (evento.lezione ? PAUSA_MASSIMA_LEZIONE_MS : PAUSA_MASSIMA_ASINCRONA_MS);
    if (gruppo && continua) {
      gruppo.fine = evento.avvenuto_il;
    } else {
      chiudiGruppo();
      gruppo = { inizio: evento.avvenuto_il, fine: evento.avvenuto_il, titolo: evento.titolo };
    }
  }
  chiudiGruppo();

  return righe.sort((a, b) => a.inizio - b.inizio).map(({ inizio: _inizio, ...resto }) => resto);
}

/** Totali in minuti per modalità. */
export function totaliReport(righe: readonly RigaReportFrequenza[]): { sincrona: number; asincrona: number; totale: number } {
  const sincrona = righe.filter((r) => r.modalita === "sincrona").reduce((s, r) => s + r.durataMinuti, 0);
  const asincrona = righe.filter((r) => r.modalita === "asincrona").reduce((s, r) => s + r.durataMinuti, 0);
  return { sincrona, asincrona, totale: sincrona + asincrona };
}
