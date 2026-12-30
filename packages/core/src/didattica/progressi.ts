// Percorso dell'allievo: stato delle lezioni, tempo di studio, completamento.
// Il tempo si misura con l'orologio del server da segnali periodici inviati
// solo a pagina visibile. Nessun tracciamento di clic, tasti o mouse (GAR-01).
import type { Db } from "../../../db/src/client.ts";
import { ErroreUtente } from "../identita/utenti.ts";
import { registraAudit } from "../registro.ts";
import { strutturaCorso, type Lezione } from "./corsi.ts";

/** Ogni quanto la pagina della lezione segnala di essere aperta. */
export const SECONDI_SEGNALE = 60;
/** Distanza massima tra due segnali dello stesso collegamento. */
export const PAUSA_MASSIMA_LEZIONE_MS = 3 * 60_000;

export type StatoLezione = "bloccata" | "da_iniziare" | "in_corso" | "in_valutazione" | "completata";
export type LezionePercorso = Omit<Lezione, "blocchi"> & { stato: StatoLezione; voto: number | null };
export type Percorso = {
  moduli: Array<{ id: string; titolo: string; descrizione: string; lezioni: LezionePercorso[] }>;
  totale: number;
  completate: number;
  percentuale: number;
  prossima: LezionePercorso | null;
  /** Corso sulla sicurezza: le lezioni si aprono dopo la presa visione della scheda (ASR-08). */
  schedaDaConfermare: boolean;
};

/** Stato di ogni lezione pubblicata per un allievo in un'edizione. */
export async function percorsoAllievo(corsoId: string, edizioneId: string, allievoId: string, db: Db): Promise<Percorso> {
  const [corso] = await db.query<{ sequenziale: boolean; scheda_da_confermare: boolean }>(
    `SELECT sequenziale, sicurezza_lavoro AND presa_visione
              AND NOT EXISTS (SELECT 1 FROM prese_visione WHERE edizione_id = $2 AND allievo_id = $3) AS scheda_da_confermare
       FROM corsi WHERE id = $1`,
    [corsoId, edizioneId, allievoId],
  );
  const struttura = await strutturaCorso(corsoId, db, { soloPubblicate: true });
  const righe = await db.query<{ id: string; iniziata: boolean; completata: boolean; in_valutazione: boolean; voto: number | null }>(
    `SELECT l.id,
            (p.lezione_id IS NOT NULL OR t.id IS NOT NULL) AS iniziata,
            (p.completata_il IS NOT NULL OR t.stato IN ('completato', 'superato')) IS TRUE AS completata,
            (EXISTS (SELECT 1 FROM tentativi_quiz q WHERE q.quiz_id = l.quiz_id AND q.allievo_id = $3 AND q.edizione_id = $2 AND q.stato = 'da_correggere')
             OR (SELECT c.esito = 'da_valutare' FROM consegne c WHERE c.lezione_id = l.id AND c.allievo_id = $3 AND c.edizione_id = $2
                  ORDER BY c.inviata_il DESC LIMIT 1)) IS TRUE AS in_valutazione,
            coalesce(
              (SELECT max(q.punteggio) FROM tentativi_quiz q WHERE q.quiz_id = l.quiz_id AND q.allievo_id = $3 AND q.edizione_id = $2),
              (SELECT max(c.voto) FROM consegne c WHERE c.lezione_id = l.id AND c.allievo_id = $3 AND c.edizione_id = $2),
              t.punteggio)::float8 AS voto
       FROM lezioni l
       JOIN moduli m ON m.id = l.modulo_id
       LEFT JOIN progressi_lezioni p ON p.lezione_id = l.id AND p.allievo_id = $3 AND p.edizione_id = $2
       LEFT JOIN tentativi_scorm t ON t.pacchetto_id = l.pacchetto_id AND t.allievo_id = $3 AND t.edizione_id = $2
      WHERE m.corso_id = $1 AND l.pubblicata`,
    [corsoId, edizioneId, allievoId],
  );
  const stati = new Map(righe.map((r) => [r.id, r]));

  const schedaDaConfermare = corso?.scheda_da_confermare === true;
  let bloccato = schedaDaConfermare;
  const moduli = struttura
    .map((m) => ({
      ...m,
      lezioni: m.lezioni.map((l): LezionePercorso => {
        const s = stati.get(l.id);
        const completata = s?.completata === true;
        const stato: StatoLezione = completata
          ? "completata"
          : bloccato
            ? "bloccata"
            : s?.in_valutazione
              ? "in_valutazione"
              : s?.iniziata
                ? "in_corso"
                : "da_iniziare";
        if (corso?.sequenziale && l.obbligatoria && !completata) bloccato = true;
        return { ...l, stato, voto: s?.voto ?? null };
      }),
    }))
    .filter((m) => m.lezioni.length > 0);

  const tutte = moduli.flatMap((m) => m.lezioni);
  const obbligatorie = tutte.filter((l) => l.obbligatoria);
  const base = obbligatorie.length > 0 ? obbligatorie : tutte;
  const completate = base.filter((l) => l.stato === "completata").length;
  return {
    moduli,
    totale: base.length,
    completate,
    percentuale: base.length > 0 ? Math.round((completate / base.length) * 100) : 0,
    prossima: tutte.find((l) => l.stato === "in_corso") ?? tutte.find((l) => l.stato === "da_iniziare") ?? null,
    schedaDaConfermare,
  };
}

export type ChiaveProgresso = { lezioneId: string; allievoId: string; edizioneId: string };

/** Segna la lezione come iniziata e registra l'avvio. */
export async function avviaLezione(k: ChiaveProgresso, db: Db): Promise<void> {
  await db.transazione(async (tx) => {
    await tx.query(
      "INSERT INTO progressi_lezioni (lezione_id, allievo_id, edizione_id) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING",
      [k.lezioneId, k.allievoId, k.edizioneId],
    );
    // Ricaricare la pagina di continuo non deve riempire il registro.
    await tx.query(
      `INSERT INTO eventi_fruizione (allievo_id, edizione_id, lezione_id, tipo) SELECT $1, $2, $3, 'avvio_lezione'
        WHERE NOT EXISTS (SELECT 1 FROM eventi_fruizione WHERE allievo_id = $1 AND edizione_id = $2 AND lezione_id = $3
                             AND tipo = 'avvio_lezione' AND avvenuto_il > now() - interval '10 seconds')`,
      [k.allievoId, k.edizioneId, k.lezioneId],
    );
  });
}

/**
 * Segnale periodico della pagina, o risposta alla richiesta di conferma della
 * presenza (CAL-03). Più segnali ravvicinati contano una volta sola.
 */
export async function segnalaAttivita(k: ChiaveProgresso, tipo: "attivita_lezione" | "verifica_presenza", db: Db): Promise<boolean> {
  const righe = await db.query(
    `INSERT INTO eventi_fruizione (allievo_id, edizione_id, lezione_id, tipo)
     SELECT $1, $2, $3, $4
      WHERE EXISTS (SELECT 1 FROM progressi_lezioni WHERE lezione_id = $3 AND allievo_id = $1 AND edizione_id = $2)
        AND NOT EXISTS (SELECT 1 FROM eventi_fruizione
                         WHERE allievo_id = $1 AND edizione_id = $2 AND lezione_id = $3 AND tipo = $4
                           AND avvenuto_il > now() - make_interval(secs => $5))
     RETURNING id`,
    [k.allievoId, k.edizioneId, k.lezioneId, tipo, SECONDI_SEGNALE / 2],
  );
  return righe.length > 0;
}

/** Secondi di studio su una lezione, misurati dai segnali ricevuti. */
export async function secondiStudio(k: ChiaveProgresso, db: Db): Promise<number> {
  const eventi = await db.query<{ avvenuto_il: Date }>(
    `SELECT avvenuto_il FROM eventi_fruizione WHERE allievo_id = $1 AND edizione_id = $2 AND lezione_id = $3
        AND tipo IN ('avvio_lezione', 'attivita_lezione', 'verifica_presenza', 'completamento_lezione') ORDER BY avvenuto_il, id`,
    [k.allievoId, k.edizioneId, k.lezioneId],
  );
  let ms = 0;
  for (let i = 1; i < eventi.length; i++) {
    const distanza = eventi[i]!.avvenuto_il.getTime() - eventi[i - 1]!.avvenuto_il.getTime();
    if (distanza <= PAUSA_MASSIMA_LEZIONE_MS) ms += distanza;
  }
  return Math.floor(ms / 1000);
}

/** Completa una lezione di contenuto, se è passato il tempo minimo. */
export async function completaLezione(k: ChiaveProgresso, db: Db): Promise<void> {
  const [lezione] = await db.query<{ tipo: string; minuti_minimi: number }>("SELECT tipo, minuti_minimi FROM lezioni WHERE id = $1", [k.lezioneId]);
  if (lezione?.tipo !== "contenuto") throw new ErroreUtente("Questa lezione si completa superando l'attività.");
  const secondi = await secondiStudio(k, db);
  if (secondi < lezione.minuti_minimi * 60) {
    const mancano = Math.ceil((lezione.minuti_minimi * 60 - secondi) / 60);
    throw new ErroreUtente(`Per completare servono ancora circa ${mancano} ${mancano === 1 ? "minuto" : "minuti"} di studio.`);
  }
  await db.transazione(async (tx) => {
    const nuove = await tx.query(
      `UPDATE progressi_lezioni SET completata_il = now()
        WHERE lezione_id = $1 AND allievo_id = $2 AND edizione_id = $3 AND completata_il IS NULL RETURNING lezione_id`,
      [k.lezioneId, k.allievoId, k.edizioneId],
    );
    if (nuove.length > 0) {
      await tx.query("INSERT INTO eventi_fruizione (allievo_id, edizione_id, lezione_id, tipo) VALUES ($1, $2, $3, 'completamento_lezione')", [
        k.allievoId, k.edizioneId, k.lezioneId,
      ]);
    }
  });
}

// --- Compiti -----------------------------------------------------------------------

export async function consegnaCompito(k: ChiaveProgresso, dati: { testo: string; fileId: string | null }, db: Db): Promise<void> {
  const testo = dati.testo.trim().slice(0, 20_000);
  if (!testo && !dati.fileId) throw new ErroreUtente("Scrivi una risposta o allega un file.");
  await db.transazione(async (tx) => {
    // Due invii insieme, per esempio un doppio clic, non diventano due consegne.
    await tx.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [`aula.consegna.${k.lezioneId}.${k.allievoId}`]);
    const [ultima] = await tx.query<{ esito: string }>(
      "SELECT esito FROM consegne WHERE lezione_id = $1 AND allievo_id = $2 AND edizione_id = $3 ORDER BY inviata_il DESC LIMIT 1",
      [k.lezioneId, k.allievoId, k.edizioneId],
    );
    if (ultima && ultima.esito !== "da_rifare") throw new ErroreUtente("Hai già consegnato questo compito.");
    await tx.query("INSERT INTO consegne (lezione_id, allievo_id, edizione_id, testo, file_id) VALUES ($1, $2, $3, $4, $5)", [
      k.lezioneId, k.allievoId, k.edizioneId, testo, dati.fileId,
    ]);
    await tx.query("INSERT INTO eventi_fruizione (allievo_id, edizione_id, lezione_id, tipo) VALUES ($1, $2, $3, 'consegna_compito')", [
      k.allievoId, k.edizioneId, k.lezioneId,
    ]);
  });
}

export async function valutaConsegna(
  consegnaId: string,
  dati: { esito: "approvata" | "da_rifare"; voto: number | null; commento: string },
  attore: string,
  db: Db,
): Promise<{ allievoId: string; lezioneId: string }> {
  if (dati.voto !== null && (!Number.isInteger(dati.voto) || dati.voto < 0 || dati.voto > 100)) throw new ErroreUtente("Il voto va da 0 a 100.");
  return db.transazione(async (tx) => {
    const [attuale] = await tx.query<{ esito: string }>("SELECT esito FROM consegne WHERE id = $1 FOR UPDATE", [consegnaId]);
    // Dopo l'approvazione la lezione risulta completata: si correggono voto e commento, non l'esito.
    if (attuale?.esito === "approvata" && dati.esito !== "approvata") throw new ErroreUtente("Il compito è già approvato: puoi cambiare solo voto e commento.");
    const [c] = await tx.query<{ allievo_id: string; lezione_id: string; edizione_id: string }>(
      `UPDATE consegne SET esito = $2, voto = $3, commento = $4, valutata_da = $5, valutata_il = now() WHERE id = $1
       RETURNING allievo_id, lezione_id, edizione_id`,
      [consegnaId, dati.esito, dati.voto, dati.commento.trim().slice(0, 5000), attore],
    );
    if (!c) throw new ErroreUtente("Consegna non trovata.");
    if (dati.esito === "approvata") {
      await tx.query(
        `INSERT INTO progressi_lezioni (lezione_id, allievo_id, edizione_id, completata_il) VALUES ($1, $2, $3, now())
         ON CONFLICT (lezione_id, allievo_id, edizione_id) DO UPDATE SET completata_il = coalesce(progressi_lezioni.completata_il, now())`,
        [c.lezione_id, c.allievo_id, c.edizione_id],
      );
    }
    await registraAudit(tx, attore, "valuta_compito", { consegnaId, edizioneId: c.edizione_id, allievoId: c.allievo_id, esito: dati.esito, voto: dati.voto });
    return { allievoId: c.allievo_id, lezioneId: c.lezione_id };
  });
}
