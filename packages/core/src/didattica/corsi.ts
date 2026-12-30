// Progettazione dei corsi: corsi, moduli, lezioni, quiz.
// Chi chiama ha già verificato che l'utente può modificare il corso.
import { randomBytes } from "node:crypto";
import type { Db } from "../../../db/src/client.ts";
import { copiaLayoutCorso } from "../attestati/gestione-layout.ts";
import { ErroreUtente } from "../identita/utenti.ts";
import { registraAudit } from "../registro.ts";
import type { Regione } from "../regioni/tipi.ts";
import { validaBlocchi, type Blocco } from "./blocchi.ts";
import { validaDomanda, type Domanda } from "./domande.ts";

export type TipoLezione = "contenuto" | "quiz" | "scorm" | "compito";
export type Corso = {
  id: string;
  titolo: string;
  descrizione: string;
  obiettivi: string;
  regione: Regione;
  tipo: "finanziato" | "autofinanziato" | "riconosciuto";
  regolamentato: boolean;
  ore_totali: number;
  /** Base delle quote FAD in Calabria e Piemonte; null se non indicate. */
  ore_teoria: number | null;
  test_previsti: number;
  stato: "bozza" | "pubblicato" | "archiviato";
  modalita: "presenza" | "videoconferenza" | "e-learning" | "mista";
  riferimento_normativo: string;
  tema: string;
  sequenziale: boolean;
  soglia_frequenza: number;
  /** La verifica finale si apre solo con la frequenza minima (ASR-03). */
  verifica_con_frequenza: boolean;
  /** L'allievo conferma di aver letto la scheda del corso (ASR-08). */
  presa_visione: boolean;
  /** Il corso segue l'Accordo 59/CSR: vedi `regoleSicurezza`. */
  sicurezza_lavoro: boolean;
  progetto: Progetto;
  copertina_id: string | null;
};
/** Scheda progettuale (ASR-08): ciò che Aula non può ricavare da sola. Vuoto = non indicato. */
export type Progetto = {
  /** Firma il verbale della verifica finale (ASR-06). */
  responsabile: string;
  tutorContenuto: string;
  tutorProcesso: string;
  sviluppatore: string;
  /** Chi ha scritto i contenuti di ogni unità didattica. */
  autori: string;
  /** Titoli o competenze richiesti per iscriversi. */
  requisitiIngresso: string;
};
export const PROGETTO_VUOTO: Progetto = { responsabile: "", tutorContenuto: "", tutorProcesso: "", sviluppatore: "", autori: "", requisitiIngresso: "" };
/** La copertina si cambia a parte: vedi copertine.ts. */
export type DatiCorso = Omit<Corso, "id" | "copertina_id">;
export type Lezione = {
  id: string;
  modulo_id: string;
  titolo: string;
  tipo: TipoLezione;
  pubblicata: boolean;
  obbligatoria: boolean;
  durata_minuti: number;
  minuti_minimi: number;
  blocchi: Blocco[];
  quiz_id: string | null;
  pacchetto_id: string | null;
};
export type Modulo = { id: string; titolo: string; descrizione: string; lezioni: Array<Omit<Lezione, "blocchi">> };

const CAMPI_CORSO = `id, titolo, descrizione, obiettivi, regione, tipo, regolamentato, ore_totali, test_previsti, stato, modalita,
  riferimento_normativo, tema, sequenziale, soglia_frequenza, verifica_con_frequenza, presa_visione, ore_teoria, sicurezza_lavoro, progetto, copertina_id`;

export async function leggiCorso(corsoId: string, db: Db): Promise<Corso | null> {
  const [corso] = await db.query<Corso>(`SELECT ${CAMPI_CORSO} FROM corsi WHERE id = $1`, [corsoId]);
  return corso ? { ...corso, progetto: { ...PROGETTO_VUOTO, ...corso.progetto } } : null;
}

/** Il corso ha una parte e-learning: l'Accordo chiede la scheda progettuale con presa visione (parte IV, 3.3.4 e 3.4). */
export const haElearning = (modalita: Corso["modalita"]): boolean => modalita === "e-learning" || modalita === "mista";

/**
 * Regole che l'Accordo 59/CSR impone ai corsi sulla sicurezza: si accendono da sole.
 * Le ripete il vincolo `corsi_regole_sicurezza` del database.
 */
export function regoleSicurezza<T extends Pick<DatiCorso, "sicurezza_lavoro" | "soglia_frequenza" | "verifica_con_frequenza" | "presa_visione" | "modalita">>(d: T): T {
  if (!d.sicurezza_lavoro) return d;
  if (d.soglia_frequenza < 90) throw new ErroreUtente("I corsi sulla sicurezza sul lavoro chiedono almeno il 90% di frequenza.");
  return { ...d, verifica_con_frequenza: true, presa_visione: d.presa_visione || haElearning(d.modalita) };
}

const valoriCorso = (d: DatiCorso) => [
  d.titolo, d.descrizione, d.obiettivi, d.regione, d.tipo, d.regolamentato, d.ore_totali, d.test_previsti, d.stato,
  d.modalita, d.riferimento_normativo, d.tema, d.sequenziale, d.soglia_frequenza, d.verifica_con_frequenza, d.presa_visione, d.ore_teoria,
  d.sicurezza_lavoro, JSON.stringify(d.progetto),
];

const codice = (prefisso: string) => `${prefisso}-${randomBytes(4).toString("hex").toUpperCase()}`;

export async function creaCorso(richiesti: DatiCorso, attore: string, db: Db): Promise<string> {
  const dati = regoleSicurezza(richiesti);
  const id = codice("CRS");
  await db.transazione(async (tx) => {
    await tx.query(
      `INSERT INTO corsi (id, titolo, descrizione, obiettivi, regione, tipo, regolamentato, ore_totali, test_previsti, stato,
                          modalita, riferimento_normativo, tema, sequenziale, soglia_frequenza, verifica_con_frequenza, presa_visione, ore_teoria,
                          sicurezza_lavoro, progetto, creato_da)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20::jsonb, $21)`,
      [id, ...valoriCorso(dati), attore],
    );
    await tx.query("INSERT INTO moduli (corso_id, titolo) VALUES ($1, 'Modulo 1')", [id]);
    await registraAudit(tx, attore, "crea_corso", { corsoId: id });
  });
  return id;
}

/**
 * Decidono ore, attestati e quale regione controlla il corso. A edizioni avviate li cambia
 * solo l'amministratore: il docente di una classe non deve spostare le regole di tutte.
 */
const REGOLE: ReadonlyArray<[keyof DatiCorso, string]> = [
  ["regione", "regione"], ["tipo", "tipo"], ["regolamentato", "corso regolamentato"], ["ore_totali", "ore totali"], ["ore_teoria", "ore di teoria"],
  ["test_previsti", "test previsti"], ["modalita", "modalità"], ["soglia_frequenza", "frequenza minima"], ["verifica_con_frequenza", "verifica solo con la frequenza"], ["presa_visione", "conferma della scheda"],
  ["sicurezza_lavoro", "corso sulla sicurezza sul lavoro"],
];

export async function aggiornaCorso(corsoId: string, richiesti: DatiCorso, attore: string, db: Db, { amministratore }: { amministratore: boolean }): Promise<void> {
  const dati = regoleSicurezza(richiesti);
  const attuale = await leggiCorso(corsoId, db);
  if (!attuale) throw new ErroreUtente("Corso non trovato.");
  const cambiate = REGOLE.filter(([campo]) => attuale[campo] !== dati[campo]);
  const nascosto = dati.stato === "bozza" && attuale.stato !== "bozza";
  if (!amministratore && (cambiate.length > 0 || nascosto)) {
    const avviate = await db.query("SELECT 1 FROM edizioni WHERE corso_id = $1 AND stato <> 'pianificata' LIMIT 1", [corsoId]);
    if (avviate.length > 0) {
      const cosa = [...cambiate.map(([, nome]) => nome), ...(nascosto ? ["ritorno in bozza"] : [])].join(", ");
      throw new ErroreUtente(`Il corso ha già edizioni avviate: questi dati li può cambiare solo un amministratore (${cosa}).`);
    }
  }
  await db.query(
    `UPDATE corsi SET titolo = $2, descrizione = $3, obiettivi = $4, regione = $5, tipo = $6, regolamentato = $7, ore_totali = $8,
            test_previsti = $9, stato = $10, modalita = $11, riferimento_normativo = $12, tema = $13, sequenziale = $14,
            soglia_frequenza = $15, verifica_con_frequenza = $16, presa_visione = $17, ore_teoria = $18,
            sicurezza_lavoro = $19, progetto = $20::jsonb, aggiornato_il = now()
      WHERE id = $1`,
    [corsoId, ...valoriCorso(dati)],
  );
  // Le regole con il valore di prima e di dopo: chi controlla deve poter ricostruire il cambiamento.
  const regole = Object.fromEntries(cambiate.map(([campo]) => [campo, { prima: attuale[campo], dopo: dati[campo] }]));
  await registraAudit(db, attore, "modifica_corso", { corsoId, ...regole, ...(attuale.stato !== dati.stato && { stato: { prima: attuale.stato, dopo: dati.stato } }) });
}

const CAMPI_LEZIONE = "l.id, l.modulo_id, l.titolo, l.tipo, l.pubblicata, l.obbligatoria, l.durata_minuti, l.minuti_minimi, l.quiz_id, l.pacchetto_id";

export async function strutturaCorso(corsoId: string, db: Db, opzioni: { soloPubblicate?: boolean } = {}): Promise<Modulo[]> {
  const moduli = await db.query<Omit<Modulo, "lezioni">>(
    "SELECT id, titolo, descrizione FROM moduli WHERE corso_id = $1 ORDER BY posizione, id",
    [corsoId],
  );
  const lezioni = await db.query<Omit<Lezione, "blocchi">>(
    `SELECT ${CAMPI_LEZIONE} FROM lezioni l JOIN moduli m ON m.id = l.modulo_id
      WHERE m.corso_id = $1 AND (l.pubblicata OR NOT $2) ORDER BY l.posizione, l.id`,
    [corsoId, opzioni.soloPubblicate === true],
  );
  return moduli.map((m) => ({ ...m, lezioni: lezioni.filter((l) => l.modulo_id === m.id) }));
}

export async function leggiLezione(lezioneId: string, db: Db): Promise<(Lezione & { corso_id: string; modulo: string }) | null> {
  const [lezione] = await db.query<Lezione & { corso_id: string; modulo: string }>(
    `SELECT ${CAMPI_LEZIONE}, l.blocchi, m.corso_id, m.titolo AS modulo FROM lezioni l JOIN moduli m ON m.id = l.modulo_id WHERE l.id = $1`,
    [lezioneId],
  );
  return lezione ?? null;
}

// --- Moduli ----------------------------------------------------------------------

export async function creaModulo(corsoId: string, titolo: string, db: Db): Promise<void> {
  await db.query(
    `INSERT INTO moduli (corso_id, titolo, posizione)
     VALUES ($1, $2, (SELECT coalesce(max(posizione), 0) + 1 FROM moduli WHERE corso_id = $1))`,
    [corsoId, titolo.trim().slice(0, 200) || "Nuovo modulo"],
  );
}

export async function rinominaModulo(moduloId: string, titolo: string, db: Db): Promise<void> {
  if (titolo.trim()) await db.query("UPDATE moduli SET titolo = $2 WHERE id = $1", [moduloId, titolo.trim().slice(0, 200)]);
}

async function haAttivita(colonna: "l.modulo_id" | "l.id", valore: string, db: Db): Promise<boolean> {
  const [riga] = await db.query<{ usata: boolean }>(
    `SELECT EXISTS (
       SELECT 1 FROM lezioni l WHERE ${colonna} = $1 AND (
         EXISTS (SELECT 1 FROM progressi_lezioni p WHERE p.lezione_id = l.id)
         OR EXISTS (SELECT 1 FROM consegne c WHERE c.lezione_id = l.id)
         OR EXISTS (SELECT 1 FROM tentativi_quiz t WHERE t.quiz_id = l.quiz_id))) AS usata`,
    [valore],
  );
  return riga!.usata;
}

export async function eliminaModulo(moduloId: string, db: Db): Promise<void> {
  if (await haAttivita("l.modulo_id", moduloId, db)) {
    throw new ErroreUtente("Il modulo contiene lezioni già seguite da allievi: sono prove di fruizione. Togli la pubblicazione invece di eliminarlo.");
  }
  await db.transazione(async (tx) => {
    const quiz = await tx.query<{ quiz_id: string }>("SELECT quiz_id FROM lezioni WHERE modulo_id = $1 AND quiz_id IS NOT NULL", [moduloId]);
    await tx.query("DELETE FROM moduli WHERE id = $1", [moduloId]);
    for (const q of quiz) await tx.query("DELETE FROM quiz WHERE id = $1", [q.quiz_id]);
  });
}

// --- Lezioni ----------------------------------------------------------------------

const TITOLI: Record<TipoLezione, string> = {
  contenuto: "Nuova lezione",
  quiz: "Nuovo esercizio",
  scorm: "Contenuto SCORM",
  compito: "Nuovo compito",
};

export async function creaLezione(
  dati: { moduloId: string; corsoId: string; tipo: TipoLezione; titolo?: string; pacchettoId?: string | null },
  db: Db,
): Promise<string> {
  return db.transazione(async (tx) => {
    let quizId: string | null = null;
    if (dati.tipo === "quiz") {
      const [quiz] = await tx.query<{ id: string }>("INSERT INTO quiz (corso_id) VALUES ($1) RETURNING id", [dati.corsoId]);
      quizId = quiz!.id;
    }
    const [lezione] = await tx.query<{ id: string }>(
      `INSERT INTO lezioni (modulo_id, titolo, tipo, quiz_id, pacchetto_id, posizione)
       VALUES ($1, $2, $3, $4, $5, (SELECT coalesce(max(posizione), 0) + 1 FROM lezioni WHERE modulo_id = $1)) RETURNING id`,
      [dati.moduloId, dati.titolo?.trim().slice(0, 200) || TITOLI[dati.tipo], dati.tipo, quizId, dati.tipo === "scorm" ? (dati.pacchettoId ?? null) : null],
    );
    return lezione!.id;
  });
}

export type DatiLezione = {
  titolo: string;
  pubblicata: boolean;
  obbligatoria: boolean;
  durata_minuti: number;
  minuti_minimi: number;
  blocchi?: unknown;
  pacchetto_id?: string | null;
};

const intero = (v: unknown, minimo: number, massimo: number, predefinito: number) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(massimo, Math.max(minimo, n)) : predefinito;
};

export async function salvaLezione(lezioneId: string, dati: DatiLezione, db: Db): Promise<void> {
  const titolo = dati.titolo.trim().slice(0, 200);
  if (!titolo) throw new ErroreUtente("Scrivi un titolo per la lezione.");
  const blocchi = dati.blocchi === undefined ? null : JSON.stringify(validaBlocchi(dati.blocchi));
  await db.query(
    `UPDATE lezioni SET titolo = $2, pubblicata = $3, obbligatoria = $4, durata_minuti = $5, minuti_minimi = $6,
            blocchi = coalesce($7::jsonb, blocchi), pacchetto_id = CASE WHEN tipo = 'scorm' THEN coalesce($8, pacchetto_id) END,
            aggiornata_il = now()
      WHERE id = $1`,
    [
      lezioneId, titolo, dati.pubblicata === true, dati.obbligatoria !== false,
      intero(dati.durata_minuti, 1, 600, 10), intero(dati.minuti_minimi, 0, 600, 0), blocchi, dati.pacchetto_id ?? null,
    ],
  );
}

export async function eliminaLezione(lezioneId: string, db: Db): Promise<void> {
  if (await haAttivita("l.id", lezioneId, db)) {
    throw new ErroreUtente("La lezione è già stata seguita da allievi: è una prova di fruizione. Togli la pubblicazione invece di eliminarla.");
  }
  await db.transazione(async (tx) => {
    const [riga] = await tx.query<{ quiz_id: string | null }>("DELETE FROM lezioni WHERE id = $1 RETURNING quiz_id", [lezioneId]);
    if (riga?.quiz_id) await tx.query("DELETE FROM quiz WHERE id = $1", [riga.quiz_id]);
  });
}

/** Sposta di un posto un modulo nel corso o una lezione nel modulo (e oltre, nel modulo vicino). */
export async function sposta(tabella: "moduli" | "lezioni", id: string, verso: "su" | "giu", db: Db): Promise<void> {
  await db.transazione(async (tx) => {
    const genitore = tabella === "moduli" ? "corso_id" : "modulo_id";
    const voci = await tx.query<{ id: string; genitore: string }>(
      `SELECT id, ${genitore} AS genitore FROM ${tabella} WHERE ${genitore} = (SELECT ${genitore} FROM ${tabella} WHERE id = $1)
        ORDER BY posizione, id FOR UPDATE`,
      [id],
    );
    const da = voci.findIndex((v) => v.id === id);
    if (da < 0) return;
    const a = verso === "su" ? da - 1 : da + 1;
    if (a < 0 || a >= voci.length) {
      if (tabella === "moduli") return;
      const [vicino] = await tx.query<{ id: string }>(
        `SELECT v.id FROM moduli m JOIN moduli v ON v.corso_id = m.corso_id
          WHERE m.id = $1 AND ${verso === "su" ? "(v.posizione, v.id) < (m.posizione, m.id)" : "(v.posizione, v.id) > (m.posizione, m.id)"}
          ORDER BY v.posizione ${verso === "su" ? "DESC" : "ASC"}, v.id LIMIT 1`,
        [voci[da]!.genitore],
      );
      if (!vicino) return;
      const estremo = verso === "su" ? "coalesce(max(posizione), 0) + 1" : "coalesce(min(posizione), 0) - 1";
      await tx.query(`UPDATE lezioni SET modulo_id = $2, posizione = (SELECT ${estremo} FROM lezioni WHERE modulo_id = $2) WHERE id = $1`, [id, vicino.id]);
      return;
    }
    [voci[da], voci[a]] = [voci[a]!, voci[da]!];
    for (const [posizione, voce] of voci.entries()) await tx.query(`UPDATE ${tabella} SET posizione = $2 WHERE id = $1`, [voce.id, posizione]);
  });
}

// --- Quiz -------------------------------------------------------------------------

export type ImpostazioniQuiz = {
  istruzioni: string;
  tipo: "esercizio" | "verifica_finale";
  soglia: number;
  tentativi_massimi: number | null;
  tempo_minuti: number | null;
  domande_estratte: number | null;
  mescola_domande: boolean;
  mescola_risposte: boolean;
  mostra_soluzioni: "mai" | "dopo_invio" | "dopo_superamento";
};
export type Quiz = ImpostazioniQuiz & { id: string; corso_id: string; domande: Domanda[] };

export async function leggiQuiz(quizId: string, db: Db): Promise<Quiz | null> {
  const [quiz] = await db.query<Omit<Quiz, "domande">>(
    `SELECT id, corso_id, istruzioni, tipo, soglia, tentativi_massimi, tempo_minuti, domande_estratte, mescola_domande, mescola_risposte, mostra_soluzioni
       FROM quiz WHERE id = $1`,
    [quizId],
  );
  if (!quiz) return null;
  const domande = await db.query<Domanda & { punti: unknown }>(
    "SELECT id, tipo, testo, spiegazione, punti::float8 AS punti, dati FROM domande WHERE quiz_id = $1 ORDER BY posizione, id",
    [quizId],
  );
  return { ...quiz, domande: domande as Domanda[] };
}

export async function salvaQuiz(quizId: string, impostazioni: ImpostazioniQuiz, domande: unknown, db: Db): Promise<void> {
  if (!Array.isArray(domande) || domande.length > 300) throw new ErroreUtente("Al massimo 300 domande per esercizio.");
  let valide: Domanda[];
  try {
    valide = domande.map((d, i) => validaDomanda(d, i + 1));
  } catch (e) {
    throw new ErroreUtente(e instanceof Error ? e.message : String(e));
  }
  const facoltativo = (v: unknown, massimo: number) => (v === null || v === undefined || v === "" || Number(v) <= 0 ? null : intero(v, 1, massimo, 1));
  await db.transazione(async (tx) => {
    await tx.query(
      `UPDATE quiz SET istruzioni = $2, tipo = $3, soglia = $4, tentativi_massimi = $5, tempo_minuti = $6, domande_estratte = $7,
              mescola_domande = $8, mescola_risposte = $9, mostra_soluzioni = $10 WHERE id = $1`,
      [
        quizId, String(impostazioni.istruzioni ?? "").slice(0, 5000),
        impostazioni.tipo === "verifica_finale" ? "verifica_finale" : "esercizio", intero(impostazioni.soglia, 0, 100, 70),
        facoltativo(impostazioni.tentativi_massimi, 100), facoltativo(impostazioni.tempo_minuti, 600), facoltativo(impostazioni.domande_estratte, 300),
        impostazioni.mescola_domande === true, impostazioni.mescola_risposte === true,
        impostazioni.mostra_soluzioni === "mai" || impostazioni.mostra_soluzioni === "dopo_superamento" ? impostazioni.mostra_soluzioni : "dopo_invio",
      ],
    );
    // I tentativi già svolti conservano la loro copia delle domande.
    await tx.query("DELETE FROM domande WHERE quiz_id = $1", [quizId]);
    const usati = new Set<string>();
    for (const [posizione, d] of valide.entries()) {
      const id = usati.has(d.id) ? globalThis.crypto.randomUUID() : d.id;
      usati.add(id);
      await tx.query(
        `INSERT INTO domande (id, quiz_id, tipo, testo, spiegazione, punti, dati, posizione) VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8)`,
        [id, quizId, d.tipo, d.testo, d.spiegazione, d.punti, JSON.stringify(d.dati), posizione],
      );
    }
  });
}

// --- Duplicazione ------------------------------------------------------------------

/** Copia un corso con moduli, lezioni, quiz e pacchetti. La copia nasce in bozza, senza iscritti. */
export async function duplicaCorso(corsoId: string, attore: string, db: Db): Promise<string> {
  const corso = await leggiCorso(corsoId, db);
  if (!corso) throw new ErroreUtente("Corso non trovato.");
  const moduli = await strutturaCorso(corsoId, db);
  const nuovoCorso = codice("CRS");
  await db.transazione(async (tx) => {
    const { id: _id, copertina_id, ...dati } = corso;
    await tx.query(
      `INSERT INTO corsi (id, titolo, descrizione, obiettivi, regione, tipo, regolamentato, ore_totali, test_previsti, stato,
                          modalita, riferimento_normativo, tema, sequenziale, soglia_frequenza, verifica_con_frequenza, presa_visione, ore_teoria,
                          sicurezza_lavoro, progetto, creato_da, copertina_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20::jsonb, $21, $22)`,
      [nuovoCorso, ...valoriCorso({ ...dati, titolo: `${dati.titolo} (copia)`, stato: "bozza" }), attore, copertina_id],
    );
    await copiaLayoutCorso(corsoId, nuovoCorso, attore, tx);
    const pacchetti = new Map<string, string>();
    for (const [posizioneModulo, modulo] of moduli.entries()) {
      const [nuovoModulo] = await tx.query<{ id: string }>(
        "INSERT INTO moduli (corso_id, titolo, descrizione, posizione) VALUES ($1, $2, $3, $4) RETURNING id",
        [nuovoCorso, modulo.titolo, modulo.descrizione, posizioneModulo],
      );
      for (const [posizione, l] of modulo.lezioni.entries()) {
        let quizId: string | null = null;
        if (l.quiz_id) {
          const [quiz] = await tx.query<{ id: string }>(
            `INSERT INTO quiz (corso_id, istruzioni, tipo, soglia, tentativi_massimi, tempo_minuti, domande_estratte, mescola_domande, mescola_risposte, mostra_soluzioni)
             SELECT $2, istruzioni, tipo, soglia, tentativi_massimi, tempo_minuti, domande_estratte, mescola_domande, mescola_risposte, mostra_soluzioni
               FROM quiz WHERE id = $1 RETURNING id`,
            [l.quiz_id, nuovoCorso],
          );
          quizId = quiz!.id;
          await tx.query(
            `INSERT INTO domande (quiz_id, tipo, testo, spiegazione, punti, dati, posizione)
             SELECT $2, tipo, testo, spiegazione, punti, dati, posizione FROM domande WHERE quiz_id = $1`,
            [l.quiz_id, quizId],
          );
        }
        let pacchettoId = l.pacchetto_id ? pacchetti.get(l.pacchetto_id) : undefined;
        if (l.pacchetto_id && !pacchettoId) {
          // I file del pacchetto sono in sola lettura: la copia usa la stessa cartella.
          pacchettoId = codice("PKG");
          pacchetti.set(l.pacchetto_id, pacchettoId);
          await tx.query(
            `INSERT INTO pacchetti_scorm (id, corso_id, titolo, versione, sco, cartella)
             SELECT $2, $3, titolo, versione, sco, cartella FROM pacchetti_scorm WHERE id = $1`,
            [l.pacchetto_id, pacchettoId, nuovoCorso],
          );
        }
        await tx.query(
          `INSERT INTO lezioni (modulo_id, titolo, tipo, posizione, pubblicata, obbligatoria, durata_minuti, minuti_minimi, blocchi, quiz_id, pacchetto_id)
           SELECT $2, titolo, tipo, $3, pubblicata, obbligatoria, durata_minuti, minuti_minimi, blocchi, $4, $5 FROM lezioni WHERE id = $1`,
          [l.id, nuovoModulo!.id, posizione, quizId, pacchettoId ?? null],
        );
      }
    }
    // I materiali non si copiano: un file si vede se una lezione del proprio
    // corso lo usa (vedi puoVedereFile in apps/web/lib/permessi.ts).
    await registraAudit(tx, attore, "duplica_corso", { origine: corsoId, corsoId: nuovoCorso });
  });
  return nuovoCorso;
}
