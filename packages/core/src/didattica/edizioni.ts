// Edizioni, iscrizioni, calendario e presenze registrate a mano.
// Chi chiama ha già verificato che l'utente può gestire l'edizione.
import { randomBytes } from "node:crypto";
import type { Db } from "../../../db/src/client.ts";
import { DA_CONFERMARE, ErroreUtente } from "../identita/utenti.ts";
import { notifica, registraAudit } from "../registro.ts";

const codice = (prefisso: string) => `${prefisso}-${randomBytes(4).toString("hex").toUpperCase()}`;

/** Limite di partecipanti fuori dall'e-learning (Accordo 59/CSR). Si avvisa, non si blocca. */
export const MASSIMO_PARTECIPANTI = 30;

export type DatiEdizione = {
  corsoId: string;
  docenteId: string;
  dataInizio: string;
  dataFine: string;
  stato: "pianificata" | "attiva" | "conclusa";
};

async function controlla(d: DatiEdizione, db: Db): Promise<void> {
  if (d.dataFine < d.dataInizio) throw new ErroreUtente("La data di fine viene prima di quella di inizio.");
  const [trovati] = await db.query<{ corso: string | null; docente: boolean }>(
    "SELECT (SELECT stato FROM corsi WHERE id = $1) AS corso, EXISTS (SELECT 1 FROM docenti WHERE id = $2) AS docente",
    [d.corsoId, d.docenteId],
  );
  if (!trovati?.corso) throw new ErroreUtente("Scegli un corso.");
  if (!trovati.docente) throw new ErroreUtente("Scegli un docente.");
  if (trovati.corso === "bozza" && d.stato === "attiva") {
    throw new ErroreUtente("Il corso è ancora in bozza: pubblicalo prima di avviare l'edizione.");
  }
}

export async function creaEdizione(d: DatiEdizione, attore: string, db: Db): Promise<string> {
  await controlla(d, db);
  const id = codice("EDZ");
  await db.query("INSERT INTO edizioni (id, corso_id, docente_id, data_inizio, data_fine, stato) VALUES ($1, $2, $3, $4, $5, $6)", [
    id, d.corsoId, d.docenteId, d.dataInizio, d.dataFine, d.stato,
  ]);
  await registraAudit(db, attore, "crea_edizione", { edizioneId: id, corsoId: d.corsoId, docenteId: d.docenteId });
  return id;
}

/** Il corso di un'edizione non cambia: le prove di frequenza sono legate ai suoi contenuti. */
export async function aggiornaEdizione(id: string, d: DatiEdizione, attore: string, db: Db): Promise<void> {
  await controlla(d, db);
  await db.query("UPDATE edizioni SET docente_id = $2, data_inizio = $3, data_fine = $4, stato = $5 WHERE id = $1", [
    id, d.docenteId, d.dataInizio, d.dataFine, d.stato,
  ]);
  await registraAudit(db, attore, "modifica_edizione", {
    edizioneId: id, docenteId: d.docenteId, stato: d.stato, dataInizio: d.dataInizio, dataFine: d.dataFine,
  });
}

export async function iscrivi(edizioneId: string, allieviId: readonly string[], attore: string, db: Db): Promise<number> {
  if (allieviId.length === 0) throw new ErroreUtente("Scegli almeno un allievo.");
  return db.transazione(async (tx) => {
    const incerti = await tx.query<{ nome: string }>(`SELECT nome FROM utenti WHERE id = ANY ($1::text[]) AND ${DA_CONFERMARE} ORDER BY nome`, [[...allieviId]]);
    if (incerti.length > 0) {
      throw new ErroreUtente(
        `Si è registrato da solo e non ha mai confermato l'email: ${incerti.map((u) => u.nome).join(", ")}. Verifica che sia la persona giusta e mandagli un link per entrare dalla sua scheda in Utenti: poi potrai iscriverlo.`,
      );
    }
    const nuove = await tx.query<{ allievo_id: string }>(
      `INSERT INTO iscrizioni (edizione_id, allievo_id) SELECT $1, id FROM allievi WHERE id = ANY ($2::text[])
       ON CONFLICT (edizione_id, allievo_id) DO UPDATE SET chiusa_il = NULL, origine = 'segreteria' WHERE iscrizioni.chiusa_il IS NOT NULL RETURNING allievo_id`,
      [edizioneId, [...allieviId]],
    );
    const [corso] = await tx.query<{ id: string; titolo: string }>(
      "SELECT c.id, c.titolo FROM edizioni e JOIN corsi c ON c.id = e.corso_id WHERE e.id = $1",
      [edizioneId],
    );
    const iscritti = nuove.map((n) => n.allievo_id);
    await notifica(tx, iscritti, { titolo: "Sei iscritto a un nuovo corso", testo: corso!.titolo, link: `/corsi/${corso!.id}` });
    if (iscritti.length > 0) await registraAudit(tx, attore, "iscrivi_allievi", { edizioneId, allievi: iscritti });
    return iscritti.length;
  });
}

/** Presenze, studio, prove o attestati: da qui in poi l'iscrizione fa parte del registro. */
export async function haProveDiFrequenza(edizioneId: string, allievoId: string, db: Db): Promise<boolean> {
  const [prove] = await db.query<{ presenti: boolean }>(
    `SELECT EXISTS (SELECT 1 FROM presenze_live p JOIN sessioni_live s ON s.id = p.sessione_live_id WHERE s.edizione_id = $1 AND p.utente_esterno_id = $2)
         OR EXISTS (SELECT 1 FROM eventi_fruizione WHERE edizione_id = $1 AND allievo_id = $2)
         OR EXISTS (SELECT 1 FROM tentativi_scorm WHERE edizione_id = $1 AND allievo_id = $2)
         OR EXISTS (SELECT 1 FROM tentativi_quiz WHERE edizione_id = $1 AND allievo_id = $2)
         OR EXISTS (SELECT 1 FROM consegne WHERE edizione_id = $1 AND allievo_id = $2)
         OR EXISTS (SELECT 1 FROM progressi_lezioni WHERE edizione_id = $1 AND allievo_id = $2)
         OR EXISTS (SELECT 1 FROM attestati WHERE edizione_id = $1 AND allievo_id = $2) AS presenti`,
    [edizioneId, allievoId],
  );
  return prove!.presenti;
}

/** Annulla un'iscrizione solo se non esistono prove di frequenza o di valutazione, né un pagamento da restituire. */
export async function annullaIscrizione(edizioneId: string, allievoId: string, attore: string, db: Db): Promise<void> {
  await db.transazione(async (tx) => {
    // Lo stesso blocco dei pagamenti: uno che arriva intanto aspetta e poi vede l'iscrizione tolta.
    await tx.query("SELECT 1 FROM edizioni WHERE id = $1 FOR UPDATE", [edizioneId]);
    if (await haProveDiFrequenza(edizioneId, allievoId, tx)) {
      throw new ErroreUtente("L'allievo ha già frequentato: l'iscrizione fa parte del registro e non si può annullare.");
    }
    const [pagato] = await tx.query<{ id: string }>("SELECT id FROM ordini WHERE edizione_id = $1 AND allievo_id = $2 AND stato = 'pagato' LIMIT 1", [edizioneId, allievoId]);
    if (pagato) throw new ErroreUtente(`L'allievo ha pagato con l'ordine ${pagato.id}: registra lì il rimborso, l'iscrizione si annulla insieme.`);
    const tolte = await tx.query("DELETE FROM iscrizioni WHERE edizione_id = $1 AND allievo_id = $2 RETURNING allievo_id", [edizioneId, allievoId]);
    if (tolte.length > 0) await registraAudit(tx, attore, "annulla_iscrizione", { edizioneId, allievoId });
  });
}

// --- Calendario ---------------------------------------------------------------------

export type DatiSessione = {
  titolo: string;
  inizio: Date;
  fine: Date;
  modalita: "videoconferenza" | "presenza";
  piattaforma: string;
  linkAccesso: string | null;
  luogo: string;
};

function valoriSessione(d: DatiSessione) {
  if (d.fine <= d.inizio) throw new ErroreUtente("L'ora di fine viene prima di quella di inizio.");
  if (d.fine.getTime() - d.inizio.getTime() > 12 * 3_600_000) throw new ErroreUtente("Una lezione dura al massimo 12 ore.");
  if (d.linkAccesso && !/^https?:\/\/\S+$/.test(d.linkAccesso)) throw new ErroreUtente("Il link di accesso deve iniziare con https://");
  return [d.titolo, d.inizio, d.fine, d.modalita, d.piattaforma, d.modalita === "videoconferenza" ? d.linkAccesso : null, d.luogo];
}

export async function creaSessioneLive(edizioneId: string, d: DatiSessione, attore: string, db: Db): Promise<string> {
  const valori = valoriSessione(d);
  const id = codice("SES");
  await db.query(
    `INSERT INTO sessioni_live (id, edizione_id, titolo, inizio_previsto, fine_prevista, modalita, piattaforma, link_accesso, luogo)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
    [id, edizioneId, ...valori],
  );
  await registraAudit(db, attore, "crea_lezione_live", { sessioneId: id, edizioneId, inizio: d.inizio.toISOString() });
  return id;
}

const SENZA_PRESENZE = "NOT EXISTS (SELECT 1 FROM presenze_live p WHERE p.sessione_live_id = s.id)";

/** Titolo e orari non cambiano più quando esistono presenze: il registro si legge rispetto a quelli. */
export async function aggiornaSessioneLive(id: string, d: DatiSessione, attore: string, db: Db): Promise<void> {
  const [riga] = await db.query<{ edizione_id: string }>(
    `UPDATE sessioni_live s SET titolo = $2, inizio_previsto = $3, fine_prevista = $4, modalita = $5, piattaforma = $6, link_accesso = $7, luogo = $8
      WHERE s.id = $1 AND s.chiusa_il IS NULL AND ${SENZA_PRESENZE} RETURNING s.edizione_id`,
    [id, ...valoriSessione(d)],
  );
  if (!riga) throw new ErroreUtente("La lezione ha già presenze registrate o è conclusa: non si può più modificare.");
  await registraAudit(db, attore, "modifica_lezione_live", { sessioneId: id, edizioneId: riga.edizione_id, inizio: d.inizio.toISOString() });
}

export async function eliminaSessioneLive(id: string, attore: string, db: Db): Promise<void> {
  const [riga] = await db.query<{ edizione_id: string; titolo: string }>(
    `DELETE FROM sessioni_live s WHERE s.id = $1 AND ${SENZA_PRESENZE} RETURNING s.edizione_id, s.titolo`,
    [id],
  );
  if (!riga) throw new ErroreUtente("La lezione ha già presenze registrate: fa parte del registro.");
  await registraAudit(db, attore, "elimina_lezione_live", { sessioneId: id, edizioneId: riga.edizione_id, titolo: riga.titolo });
}

/**
 * Date delle attività online di un'edizione (CAM-06). `giorno` nullo toglie la
 * data. Valgono solo le lezioni del corso dell'edizione.
 */
export async function salvaCalendarioAsincrono(
  edizioneId: string,
  voci: ReadonlyArray<{ lezioneId: string; giorno: string | null }>,
  attore: string,
  db: Db,
): Promise<number> {
  return db.transazione(async (tx) => {
    const [e] = await tx.query<{ data_inizio: string; data_fine: string }>("SELECT data_inizio::text, data_fine::text FROM edizioni WHERE id = $1 FOR UPDATE", [edizioneId]);
    if (!e) throw new ErroreUtente("Edizione non trovata.");
    const cambi: Array<{ lezioneId: string; prima: string | null; dopo: string | null }> = [];
    for (const { lezioneId, giorno } of voci) {
      if (giorno !== null && (giorno < e.data_inizio || giorno > e.data_fine)) throw new ErroreUtente("Le date devono stare dentro quelle dell'edizione.");
      const [lezione] = await tx.query<{ prima: string | null }>(
        `SELECT (SELECT k.calendarizzato_il::text FROM calendario_asincrono k WHERE k.edizione_id = e.id AND k.lezione_id = l.id) AS prima
           FROM lezioni l JOIN moduli m ON m.id = l.modulo_id JOIN edizioni e ON e.corso_id = m.corso_id
          WHERE l.id = $1 AND e.id = $2`,
        [lezioneId, edizioneId],
      );
      if (!lezione) throw new ErroreUtente("Lezione non trovata.");
      if (lezione.prima === giorno) continue;
      if (giorno === null) await tx.query("DELETE FROM calendario_asincrono WHERE edizione_id = $1 AND lezione_id = $2", [edizioneId, lezioneId]);
      else {
        await tx.query(
          `INSERT INTO calendario_asincrono (edizione_id, lezione_id, calendarizzato_il) VALUES ($1, $2, $3)
           ON CONFLICT (edizione_id, lezione_id) DO UPDATE SET calendarizzato_il = EXCLUDED.calendarizzato_il`,
          [edizioneId, lezioneId, giorno],
        );
      }
      cambi.push({ lezioneId, prima: lezione.prima, dopo: giorno });
    }
    // Una data spostata cambia gli avvisi del registro: resta scritto chi e come.
    if (cambi.length > 0) await registraAudit(tx, attore, "calendario_attivita_online", { edizioneId, cambi });
    return cambi.length;
  });
}

// --- Presenze ------------------------------------------------------------------------

type Presenza = { utente_esterno_id: string; tipo: "ingresso" | "uscita" };

/** Utenti con più ingressi che uscite: risultano ancora collegati. */
function ancoraCollegati(presenze: readonly Presenza[]): string[] {
  const saldo = new Map<string, number>();
  for (const p of presenze) {
    const attuale = saldo.get(p.utente_esterno_id) ?? 0;
    saldo.set(p.utente_esterno_id, p.tipo === "ingresso" ? attuale + 1 : Math.max(0, attuale - 1));
  }
  return [...saldo].filter(([, n]) => n > 0).map(([utente]) => utente);
}

/**
 * Chiude una lezione e registra l'uscita di chi risulta ancora collegato, così
 * il report non resta con un ingresso aperto. Aggiunge righe, non ne modifica.
 * Usata dal job del worker e dal pulsante del docente.
 */
export async function chiudiLezioneLive(sessioneId: string, chiusura: Date, attore: string, db: Db): Promise<string[]> {
  return db.transazione(async (tx) => {
    await tx.query("UPDATE sessioni_live SET chiusa_il = $2 WHERE id = $1 AND chiusa_il IS NULL", [sessioneId, chiusura]);
    const presenze = await tx.query<Presenza>(
      `SELECT utente_esterno_id, tipo FROM presenze_live
        WHERE sessione_live_id = $1 AND avvenuto_il <= $2
        ORDER BY avvenuto_il, CASE tipo WHEN 'ingresso' THEN 0 ELSE 1 END, id`,
      [sessioneId, chiusura],
    );
    const utenti = ancoraCollegati(presenze);
    for (const utente of utenti) {
      await tx.query(
        `INSERT INTO presenze_live (sessione_live_id, utente_esterno_id, tipo, avvenuto_il, origine)
         VALUES ($1, $2, 'uscita', $3, 'chiusura-sessione') ON CONFLICT DO NOTHING`,
        [sessioneId, utente, chiusura],
      );
    }
    if (utenti.length > 0 || attore !== "worker") {
      const [s] = await tx.query<{ edizione_id: string }>("SELECT edizione_id FROM sessioni_live WHERE id = $1", [sessioneId]);
      await registraAudit(tx, attore, "chiudi_sessione_live", { sessioneLiveId: sessioneId, edizioneId: s?.edizione_id, usciteRegistrate: utenti });
    }
    return utenti;
  });
}

export type RigaAppello = { allievoId: string; ingresso: Date; uscita: Date };

/**
 * Appello del docente per le lezioni in presenza o su piattaforme senza
 * tracciamento. Vale solo per chi non ha già presenze in quella lezione.
 */
export async function registraAppello(
  sessioneId: string,
  righe: readonly RigaAppello[],
  attore: string,
  db: Db,
  adesso = new Date(),
): Promise<number> {
  if (righe.length === 0) throw new ErroreUtente("Segna almeno un allievo presente.");
  return db.transazione(async (tx) => {
    const [s] = await tx.query<{ edizione_id: string; inizio_previsto: Date; fine_prevista: Date }>(
      "SELECT edizione_id, inizio_previsto, fine_prevista FROM sessioni_live WHERE id = $1 FOR UPDATE",
      [sessioneId],
    );
    if (!s) throw new ErroreUtente("Lezione non trovata.");
    if (s.inizio_previsto > adesso) throw new ErroreUtente("La lezione non è ancora iniziata.");
    let registrate = 0;
    for (const r of righe) {
      if (r.uscita <= r.ingresso) throw new ErroreUtente("L'uscita deve venire dopo l'ingresso.");
      if (r.ingresso < s.inizio_previsto || r.uscita > s.fine_prevista) throw new ErroreUtente("Gli orari devono stare dentro quelli della lezione.");
      if (r.uscita > adesso) throw new ErroreUtente("Non si può registrare un'uscita nel futuro: fai l'appello alla fine della lezione.");
      const ingresso = await tx.query(
        `INSERT INTO presenze_live (sessione_live_id, utente_esterno_id, tipo, avvenuto_il, origine, registrato_da)
         SELECT $1, i.allievo_id, 'ingresso', $4, 'registro', $5 FROM iscrizioni i
          WHERE i.edizione_id = $2 AND i.allievo_id = $3
            AND NOT EXISTS (SELECT 1 FROM presenze_live p WHERE p.sessione_live_id = $1 AND p.utente_esterno_id = i.allievo_id)
         RETURNING id`,
        [sessioneId, s.edizione_id, r.allievoId, r.ingresso, attore],
      );
      if (ingresso.length === 0) continue;
      await tx.query(
        `INSERT INTO presenze_live (sessione_live_id, utente_esterno_id, tipo, avvenuto_il, origine, registrato_da)
         VALUES ($1, $2, 'uscita', $3, 'registro', $4)`,
        [sessioneId, r.allievoId, r.uscita, attore],
      );
      registrate++;
    }
    await registraAudit(tx, attore, "appello", { sessioneId, edizioneId: s.edizione_id, registrate, allievi: righe.map((r) => r.allievoId) });
    return registrate;
  });
}
