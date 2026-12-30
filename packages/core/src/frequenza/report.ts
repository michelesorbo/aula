// Report di frequenza per allievo: giorno, fascia oraria, durata, attività.
// Le prove di frequenza hanno peso normativo: vedi REQUISITI-NORMATIVI.md
// (bozza da validare: CAL-04, CAM-04). Ogni modifica a questo file passa da
// una persona (regola "ask" in .claude/settings.json).
import { getDb, type Db } from "../../../db/src/client.ts";
import type { PresenzaLive } from "../bbb/eventi.ts";
import { PAUSA_MASSIMA_LEZIONE_MS } from "../didattica/progressi.ts";
import { regoleRegione } from "../regioni/index.ts";
import { intervalliPresenza, minutiTra } from "./calcolo.ts";

export type RigaReportFrequenza = {
  giorno: string; // AAAA-MM-GG, ora italiana
  fasciaOraria: string; // HH:MM-HH:MM, ora italiana
  durataMinuti: number;
  modalita: "sincrona" | "asincrona";
  attivita: string;
  /** Minuti di questa riga già contati in un'altra: due attività aperte insieme valgono una volta sola nei totali. */
  minutiSovrapposti?: number;
};

export const FUSO_ORARIO = "Europe/Rome";

// Fruizione asincrona: eventi dello stesso contenuto distanti al massimo 30
// minuti formano un unico collegamento, misurato con l'orologio del server
// dal primo all'ultimo evento. Regola da validare con l'ufficio accreditamento.
// Le lezioni di Aula segnalano ogni minuto di essere aperte e visibili: per
// loro vale la pausa più corta di didattica/progressi.ts.
export const PAUSA_MASSIMA_ASINCRONA_MS = 30 * 60_000;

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
type RigaFruizione = { avvenuto_il: Date; tipo: string; titolo: string; lezione: boolean; contenuto: string };
type RigaConOrari = RigaReportFrequenza & { inizio: number; fine: number };

/** Produce il report per allievo: un collegamento per riga, in ordine di tempo. */
export async function generaReportFrequenza(
  edizioneId: string,
  allievoId: string,
  db?: Db,
): Promise<RigaReportFrequenza[]> {
  const conn = db ?? (await getDb());

  const [iscritto] = await conn.query<{ regione: string }>(
    `SELECT c.regione FROM iscrizioni i JOIN edizioni e ON e.id = i.edizione_id JOIN corsi c ON c.id = e.corso_id
      WHERE i.edizione_id = $1 AND i.allievo_id = $2`,
    [edizioneId, allievoId],
  );
  if (!iscritto) throw new AllievoNonIscrittoError(edizioneId, allievoId);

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
  const righe: RigaConOrari[] = intervalliPresenza(eventi, { chiusure }).map((i) => ({
    ...riga(i.inizio, i.fine, "sincrona", titoli.get(i.sessioneLiveId) ?? i.sessioneLiveId),
    inizio: i.inizio.getTime(),
    fine: i.fine.getTime(),
  }));

  // --- Fruizione asincrona (SCORM e lezioni di Aula) ---
  // Conferma periodica della presenza (CAL-03; DGR Calabria 133/2022, All. 2,
  // art. 4 c. 2 lett. d): il tempo corre fino alla comparsa della richiesta e
  // riparte dal clic. Nel frattempo gli eventi dello stesso contenuto (commit,
  // nuovo avvio, mancata risposta) non allungano il collegamento.
  // La richiesta la mostra il browser: se non arriva mai, il tempo si ferma lo
  // stesso dopo l'intervallo previsto più quello per rispondere. Riaprire il
  // contenuto non azzera il conto, solo una conferma.
  const popup = regoleRegione(iscritto.regione).verificaPresenzaPopup;
  const senzaConfermaMassimo = popup ? (popup.ogniMinuti + popup.rispostaEntroMinuti) * 60_000 : Infinity;
  const fruizione = await conn.query<RigaFruizione>(
    `SELECT e.avvenuto_il, e.tipo, coalesce(e.tentativo_id, e.lezione_id)::text AS contenuto,
            coalesce(l.titolo, p.titolo, 'Contenuto SCORM') AS titolo, e.lezione_id IS NOT NULL AS lezione
       FROM eventi_fruizione e
       LEFT JOIN lezioni l ON l.id = e.lezione_id
       LEFT JOIN tentativi_scorm t ON t.id = e.tentativo_id
       LEFT JOIN pacchetti_scorm p ON p.id = t.pacchetto_id
      WHERE e.edizione_id = $1 AND e.allievo_id = $2
        AND e.tipo IN ('avvio_sco', 'commit_scorm', 'verifica_presenza_mostrata', 'verifica_presenza_confermata',
                       'avvio_lezione', 'attivita_lezione', 'verifica_presenza', 'completamento_lezione')
      ORDER BY e.avvenuto_il, e.id`,
    [edizioneId, allievoId],
  );
  let gruppo: { inizio: Date; fine: Date; titolo: string } | null = null;
  const chiudiGruppo = () => {
    if (gruppo && minutiTra(gruppo.inizio, gruppo.fine) > 0) {
      righe.push({ ...riga(gruppo.inizio, gruppo.fine, "asincrona", gruppo.titolo), inizio: gruppo.inizio.getTime(), fine: gruppo.fine.getTime() });
    }
    gruppo = null;
  };
  // Contenuti in attesa di una conferma: il loro tempo è fermo.
  const fermi = new Set<string>();
  // Millisecondi contati per ogni contenuto dall'ultima conferma.
  const senzaConferma = new Map<string, number>();
  for (const evento of fruizione) {
    const conferma = evento.tipo === "verifica_presenza_confermata" || evento.tipo === "verifica_presenza";
    if (fermi.has(evento.contenuto)) {
      if (!conferma) continue;
      fermi.delete(evento.contenuto);
      chiudiGruppo();
    }
    const distanza: number = gruppo ? evento.avvenuto_il.getTime() - gruppo.fine.getTime() : Infinity;
    if (gruppo && gruppo.titolo === evento.titolo && distanza <= (evento.lezione ? PAUSA_MASSIMA_LEZIONE_MS : PAUSA_MASSIMA_ASINCRONA_MS)) {
      const contati = senzaConferma.get(evento.contenuto) ?? 0;
      const ammessi = Math.min(distanza, senzaConfermaMassimo - contati);
      gruppo.fine = new Date(gruppo.fine.getTime() + ammessi);
      senzaConferma.set(evento.contenuto, contati + ammessi);
      if (ammessi < distanza) {
        chiudiGruppo();
        if (!conferma) {
          fermi.add(evento.contenuto);
          continue;
        }
        gruppo = { inizio: evento.avvenuto_il, fine: evento.avvenuto_il, titolo: evento.titolo };
      }
    } else {
      chiudiGruppo();
      gruppo = { inizio: evento.avvenuto_il, fine: evento.avvenuto_il, titolo: evento.titolo };
    }
    if (conferma) senzaConferma.set(evento.contenuto, 0);
    if (evento.tipo === "verifica_presenza_mostrata") {
      chiudiGruppo();
      fermi.add(evento.contenuto);
    }
  }
  chiudiGruppo();

  return segnaSovrapposizioni(righe)
    .sort((a, b) => a.inizio - b.inizio)
    .map(({ inizio: _inizio, fine: _fine, ...resto }) => resto);
}

/**
 * Segna in ogni riga i minuti già contati da un'altra: chi tiene aperta una
 * lezione durante una diretta ha frequentato una volta sola. Le dirette hanno la
 * precedenza, poi vale l'ordine di inizio.
 */
function segnaSovrapposizioni(righe: readonly RigaConOrari[]): RigaConOrari[] {
  const ordinate = [...righe].sort((a, b) => Number(a.modalita === "asincrona") - Number(b.modalita === "asincrona") || a.inizio - b.inizio);
  let coperti: Array<{ inizio: number; fine: number }> = [];
  return ordinate.map((r) => {
    const comune = coperti.reduce((ms, c) => ms + Math.max(0, Math.min(r.fine, c.fine) - Math.max(r.inizio, c.inizio)), 0);
    // `coperti` resta senza sovrapposizioni: si unisce la riga con ciò che tocca.
    const tocca = (c: { inizio: number; fine: number }) => c.inizio <= r.fine && c.fine >= r.inizio;
    const vicini = coperti.filter(tocca);
    coperti = [
      ...coperti.filter((c) => !tocca(c)),
      { inizio: Math.min(r.inizio, ...vicini.map((c) => c.inizio)), fine: Math.max(r.fine, ...vicini.map((c) => c.fine)) },
    ];
    const minutiSovrapposti = r.durataMinuti - Math.floor((r.fine - r.inizio - comune) / 60_000);
    return minutiSovrapposti > 0 ? { ...r, minutiSovrapposti } : r;
  });
}

/** Minuti di una riga che contano nei totali. */
export const minutiContati = (r: RigaReportFrequenza): number => r.durataMinuti - (r.minutiSovrapposti ?? 0);

/** Totali in minuti per modalità. Attività aperte insieme contano una volta sola. */
export function totaliReport(righe: readonly RigaReportFrequenza[]): { sincrona: number; asincrona: number; totale: number } {
  const sincrona = righe.filter((r) => r.modalita === "sincrona").reduce((s, r) => s + minutiContati(r), 0);
  const asincrona = righe.filter((r) => r.modalita === "asincrona").reduce((s, r) => s + minutiContati(r), 0);
  return { sincrona, asincrona, totale: sincrona + asincrona };
}
