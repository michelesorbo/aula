// Svolgimento e correzione dei quiz. Le domande con le soluzioni restano sul
// server: al browser va solo `domandaPubblica`.
import type { Db } from "../../../db/src/client.ts";
import { ErroreUtente } from "../identita/utenti.ts";
import { registraAudit } from "../registro.ts";
import { leggiQuiz } from "./corsi.ts";
import { correggi, mescola, type Domanda } from "./domande.ts";
import { accessoVerificaFinale } from "./verifica-finale.ts";

export type StatoTentativoQuiz = "in_corso" | "da_correggere" | "superato" | "non_superato";
export type TentativoQuiz = {
  id: string;
  quiz_id: string;
  allievo_id: string;
  edizione_id: string;
  numero: number;
  stato: StatoTentativoQuiz;
  domande: Domanda[];
  risposte: Record<string, unknown>;
  correzioni: Record<string, Correzione>;
  soglia: number;
  punteggio: number | null;
  iniziato_il: Date;
  scade_il: Date | null;
  inviato_il: Date | null;
};
export type Correzione = { quota: number | null; commento?: string };

const CAMPI = `id, quiz_id, allievo_id, edizione_id, numero, stato, domande, risposte, correzioni, soglia, punteggio::float8 AS punteggio,
  iniziato_il, scade_il, inviato_il`;
// Margine per la rete: un invio partito in tempo non va perso.
const TOLLERANZA_MS = 30_000;
const DIMENSIONE_MASSIMA_RISPOSTE = 200_000;

export async function tentativiQuiz(quizId: string, allievoId: string, edizioneId: string, db: Db): Promise<TentativoQuiz[]> {
  return db.query<TentativoQuiz>(
    `SELECT ${CAMPI} FROM tentativi_quiz WHERE quiz_id = $1 AND allievo_id = $2 AND edizione_id = $3 ORDER BY numero DESC`,
    [quizId, allievoId, edizioneId],
  );
}

export async function leggiTentativo(tentativoId: string, db: Db): Promise<TentativoQuiz | null> {
  const [t] = await db.query<TentativoQuiz>(`SELECT ${CAMPI} FROM tentativi_quiz WHERE id = $1`, [tentativoId]);
  return t ?? null;
}

/** Avvia un tentativo o riprende quello aperto. */
export async function avviaTentativo(quizId: string, allievoId: string, edizioneId: string, db: Db): Promise<string> {
  const quiz = await leggiQuiz(quizId, db);
  if (!quiz || quiz.domande.length === 0) throw new ErroreUtente("Questo esercizio non ha ancora domande.");
  return db.transazione(async (tx) => {
    await tx.query("SELECT pg_advisory_xact_lock(hashtext($1))", [`aula.quiz.${quizId}.${allievoId}.${edizioneId}`]);
    const svolti = await tx.query<{ id: string; numero: number; stato: StatoTentativoQuiz }>(
      "SELECT id, numero, stato FROM tentativi_quiz WHERE quiz_id = $1 AND allievo_id = $2 AND edizione_id = $3 ORDER BY numero DESC",
      [quizId, allievoId, edizioneId],
    );
    const aperto = svolti.find((t) => t.stato === "in_corso");
    if (aperto) return aperto.id;
    if (svolti.some((t) => t.stato === "da_correggere")) throw new ErroreUtente("Il docente sta ancora correggendo il tentativo precedente.");
    if (quiz.tipo === "verifica_finale" && svolti.some((t) => t.stato === "superato")) throw new ErroreUtente("Hai già superato questa verifica.");
    if (quiz.tentativi_massimi !== null && svolti.length >= quiz.tentativi_massimi) {
      throw new ErroreUtente("Hai usato tutti i tentativi disponibili: rivolgiti al docente.");
    }
    if (quiz.tipo === "verifica_finale") {
      const accesso = await accessoVerificaFinale(edizioneId, allievoId, tx);
      if (accesso && !accesso.ammesso) {
        throw new ErroreUtente(`Per la verifica finale serve almeno il ${accesso.soglia}% di frequenza: finora risulta il ${accesso.frequenza}%.`);
      }
    }
    let domande = quiz.domande_estratte !== null && quiz.domande_estratte < quiz.domande.length
      ? mescola(quiz.domande).slice(0, quiz.domande_estratte)
      : quiz.domande;
    if (quiz.mescola_domande) domande = mescola(domande);
    else domande = quiz.domande.filter((d) => domande.includes(d));
    if (quiz.mescola_risposte) {
      domande = domande.map((d): Domanda =>
        d.tipo === "scelta_singola" || d.tipo === "scelta_multipla" ? { ...d, dati: { ...d.dati, opzioni: mescola(d.dati.opzioni) } } : d,
      );
    }
    const [nuovo] = await tx.query<{ id: string }>(
      `INSERT INTO tentativi_quiz (quiz_id, allievo_id, edizione_id, numero, domande, soglia, scade_il)
       VALUES ($1, $2, $3, $4, $5::jsonb, $6, now() + make_interval(mins => $7::int)) RETURNING id`,
      [quizId, allievoId, edizioneId, (svolti[0]?.numero ?? 0) + 1, JSON.stringify(domande), quiz.soglia, quiz.tempo_minuti],
    );
    return nuovo!.id;
  });
}

const scaduto = (t: { scade_il: Date | null }, adesso: Date) => t.scade_il !== null && adesso.getTime() > t.scade_il.getTime() + TOLLERANZA_MS;

function soloPreviste(domande: readonly Domanda[], risposte: unknown): Record<string, unknown> {
  const date = (risposte !== null && typeof risposte === "object" ? risposte : {}) as Record<string, unknown>;
  if (JSON.stringify(date).length > DIMENSIONE_MASSIMA_RISPOSTE) throw new ErroreUtente("Risposte troppo lunghe.");
  return Object.fromEntries(domande.filter((d) => Object.hasOwn(date, d.id)).map((d) => [d.id, date[d.id]]));
}

/** A corso concluso, o dopo un recesso, il registro è chiuso: un esercizio lasciato aperto non si consegna più. */
async function corsoAperto(t: Pick<TentativoQuiz, "edizione_id" | "allievo_id">, db: Db): Promise<boolean> {
  const aperto = await db.query(
    `SELECT 1 FROM edizioni e WHERE e.id = $1 AND e.stato = 'attiva'
        AND NOT EXISTS (SELECT 1 FROM iscrizioni i WHERE i.edizione_id = e.id AND i.allievo_id = $2 AND i.chiusa_il IS NOT NULL)`,
    [t.edizione_id, t.allievo_id],
  );
  return aperto.length > 0;
}

/** Salva le risposte date finora, senza correggerle. */
export async function salvaRisposte(tentativoId: string, allievoId: string, risposte: unknown, db: Db, adesso = new Date()): Promise<boolean> {
  const t = await leggiTentativo(tentativoId, db);
  if (!t || t.allievo_id !== allievoId || t.stato !== "in_corso" || scaduto(t, adesso) || !(await corsoAperto(t, db))) return false;
  await db.query("UPDATE tentativi_quiz SET risposte = $2::jsonb WHERE id = $1 AND stato = 'in_corso'", [
    tentativoId,
    JSON.stringify(soloPreviste(t.domande, risposte)),
  ]);
  return true;
}

function valuta(domande: readonly Domanda[], correzioni: Record<string, Correzione>, soglia: number) {
  const totale = domande.reduce((s, d) => s + d.punti, 0);
  const daCorreggere = domande.some((d) => correzioni[d.id]?.quota == null);
  const ottenuti = domande.reduce((s, d) => s + d.punti * (correzioni[d.id]?.quota ?? 0), 0);
  const punteggio = totale > 0 ? Math.round((ottenuti / totale) * 1000) / 10 : 0;
  const stato: StatoTentativoQuiz = daCorreggere ? "da_correggere" : punteggio >= soglia ? "superato" : "non_superato";
  return { punteggio, stato };
}

/** Dopo una correzione completa: prova in `eventi_fruizione` e lezione completata se superata. */
async function registraEsito(tx: Db, t: TentativoQuiz, stato: StatoTentativoQuiz, punteggio: number): Promise<void> {
  if (stato !== "superato" && stato !== "non_superato") return;
  const [lezione] = await tx.query<{ id: string; tipo: string }>(
    "SELECT l.id, q.tipo FROM lezioni l JOIN quiz q ON q.id = l.quiz_id WHERE l.quiz_id = $1",
    [t.quiz_id],
  );
  if (!lezione) return;
  if (lezione.tipo === "verifica_finale") {
    // Come per SCORM: la prima valutazione conta come test svolto.
    const gia = await tx.query(
      "SELECT 1 FROM eventi_fruizione WHERE tipo = 'test_svolto' AND allievo_id = $1 AND edizione_id = $2 AND lezione_id = $3",
      [t.allievo_id, t.edizione_id, lezione.id],
    );
    if (gia.length === 0) {
      await tx.query(
        `INSERT INTO eventi_fruizione (allievo_id, edizione_id, lezione_id, tipo, dettagli) VALUES ($1, $2, $3, 'test_svolto', $4::jsonb)`,
        [t.allievo_id, t.edizione_id, lezione.id, JSON.stringify({ origine: "quiz", tentativoId: t.id, esito: stato, punteggio })],
      );
    }
  }
  if (stato === "superato") {
    const nuovo = await tx.query(
      `INSERT INTO progressi_lezioni (lezione_id, allievo_id, edizione_id, completata_il) VALUES ($1, $2, $3, now())
       ON CONFLICT (lezione_id, allievo_id, edizione_id) DO UPDATE SET completata_il = now() WHERE progressi_lezioni.completata_il IS NULL
       RETURNING lezione_id`,
      [lezione.id, t.allievo_id, t.edizione_id],
    );
    if (nuovo.length > 0) {
      await tx.query(
        "INSERT INTO eventi_fruizione (allievo_id, edizione_id, lezione_id, tipo, dettagli) VALUES ($1, $2, $3, 'completamento_lezione', $4::jsonb)",
        [t.allievo_id, t.edizione_id, lezione.id, JSON.stringify({ punteggio })],
      );
    }
  }
}

/** Invia il tentativo e lo corregge. Oltre il tempo valgono le risposte già salvate. */
export async function inviaTentativo(tentativoId: string, allievoId: string, risposte: unknown, db: Db, adesso = new Date()): Promise<StatoTentativoQuiz> {
  return db.transazione(async (tx) => {
    const [t] = await tx.query<TentativoQuiz>(`SELECT ${CAMPI} FROM tentativi_quiz WHERE id = $1 FOR UPDATE`, [tentativoId]);
    if (!t || t.allievo_id !== allievoId) throw new ErroreUtente("Tentativo non trovato.");
    if (t.stato !== "in_corso") return t.stato;
    if (!(await corsoAperto(t, tx))) throw new ErroreUtente("Il corso non è più attivo: l'esercizio non si può consegnare.");
    const valide = scaduto(t, adesso) ? t.risposte : soloPreviste(t.domande, risposte);
    const correzioni: Record<string, Correzione> = {};
    for (const d of t.domande) correzioni[d.id] = { quota: correggi(d, valide[d.id]) };
    const { punteggio, stato } = valuta(t.domande, correzioni, t.soglia);
    await tx.query(
      `UPDATE tentativi_quiz SET risposte = $2::jsonb, correzioni = $3::jsonb, stato = $4, punteggio = $5, inviato_il = $6 WHERE id = $1`,
      [tentativoId, JSON.stringify(valide), JSON.stringify(correzioni), stato, stato === "da_correggere" ? null : punteggio, adesso],
    );
    await registraEsito(tx, t, stato, punteggio);
    return stato;
  });
}

/** Correzione del docente: quota (0-100) e commento per ogni risposta aperta. */
export async function correggiTentativo(
  tentativoId: string,
  voti: Record<string, { percentuale: number; commento: string }>,
  attore: string,
  db: Db,
): Promise<{ allievoId: string; stato: StatoTentativoQuiz }> {
  return db.transazione(async (tx) => {
    const [t] = await tx.query<TentativoQuiz>(`SELECT ${CAMPI} FROM tentativi_quiz WHERE id = $1 FOR UPDATE`, [tentativoId]);
    if (!t || t.stato === "in_corso") throw new ErroreUtente("Tentativo non trovato o non ancora inviato.");
    const correzioni = { ...t.correzioni };
    for (const d of t.domande) {
      const voto = voti[d.id];
      if (d.tipo !== "aperta" || !voto) continue;
      const quota = Number(voto.percentuale) / 100;
      if (!Number.isFinite(quota) || quota < 0 || quota > 1) throw new ErroreUtente("Il voto va da 0 a 100.");
      correzioni[d.id] = { quota, commento: String(voto.commento ?? "").slice(0, 2000) };
    }
    const { punteggio, stato } = valuta(t.domande, correzioni, t.soglia);
    if (stato === "da_correggere") throw new ErroreUtente("Assegna un voto a tutte le risposte aperte.");
    await tx.query("UPDATE tentativi_quiz SET correzioni = $2::jsonb, stato = $3, punteggio = $4, corretto_da = $5 WHERE id = $1", [
      tentativoId, JSON.stringify(correzioni), stato, punteggio, attore,
    ]);
    await registraEsito(tx, t, stato, punteggio);
    await registraAudit(tx, attore, "correggi_quiz", { tentativoId, edizioneId: t.edizione_id, allievoId: t.allievo_id, precedente: t.punteggio, punteggio, stato });
    return { allievoId: t.allievo_id, stato };
  });
}
