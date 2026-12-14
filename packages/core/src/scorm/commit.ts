// Salvataggio dei dati CMI inviati da scorm-again (commit di un tentativo).
// Tutto ciò che arriva qui lo ha scritto il pacchetto SCORM, cioè codice di
// terzi che gira nel browser dell'allievo: stato e punteggio sono dichiarati,
// non verificati. La prova di fruizione è l'evento in `eventi_fruizione`,
// con l'orario del server.
import { getDb, type Db } from "../../../db/src/client.ts";

export type Cmi = Record<string, unknown>;
export type StatoTentativo = "non_iniziato" | "in_corso" | "completato" | "superato" | "non_superato";

// suspend_data: 4.096 caratteri in SCORM 1.2, 64.000 in SCORM 2004.
const DIMENSIONE_MASSIMA_CMI = 96 * 1024;

const oggetto = (v: unknown): Record<string, unknown> | undefined =>
  v !== null && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : undefined;

/** Ricostruisce un oggetto annidato da chiavi "cmi.core.lesson_status". */
function daPiatto(piatto: Record<string, unknown>): Cmi {
  const radice: Record<string, unknown> = {};
  for (const [chiave, valore] of Object.entries(piatto)) {
    const parti = chiave.split(".");
    if (parti[0] !== "cmi" || parti.length < 2) continue;
    if (parti.some((p) => p === "__proto__" || p === "constructor" || p === "prototype")) continue;
    let nodo = radice;
    for (const parte of parti.slice(1, -1)) {
      nodo[parte] = oggetto(nodo[parte]) ?? {};
      nodo = nodo[parte] as Record<string, unknown>;
    }
    nodo[parti.at(-1)!] = valore;
  }
  return radice;
}

/**
 * Estrae l'oggetto CMI dal corpo inviato da scorm-again. Formati accettati:
 * { cmi: {...} }, { runtimeData: { cmi: {...} } } e quello "flattened"
 * { "cmi.core.lesson_status": "..." }.
 */
export function estraiCmi(corpo: unknown): Cmi {
  const radice = oggetto(corpo);
  if (!radice) throw new Error("Corpo del commit non valido");
  const cmi = oggetto(radice.cmi) ?? oggetto(oggetto(radice.runtimeData)?.cmi);
  const risultato = cmi ?? (Object.keys(radice).some((k) => k.startsWith("cmi.")) ? daPiatto(radice) : undefined);
  if (!risultato) throw new Error("Dati CMI mancanti nel commit");
  if (JSON.stringify(risultato).length > DIMENSIONE_MASSIMA_CMI) throw new Error("Dati CMI troppo grandi");
  return risultato;
}

const testo = (v: unknown) => (typeof v === "string" ? v.trim().toLowerCase() : "");

function numero(v: unknown): number | null {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : NaN;
  return Number.isFinite(n) ? n : null;
}

/** Stato e punteggio del tentativo, per SCORM 1.2 e 2004. */
export function statoDaCmi(cmi: Cmi): { stato: StatoTentativo; punteggio: number | null } {
  const core = oggetto(cmi.core);
  if (core) {
    // SCORM 1.2
    const stato: Record<string, StatoTentativo> = {
      passed: "superato",
      failed: "non_superato",
      completed: "completato",
      incomplete: "in_corso",
      browsed: "in_corso",
      "not attempted": "non_iniziato",
    };
    return { stato: stato[testo(core.lesson_status)] ?? "in_corso", punteggio: numero(oggetto(core.score)?.raw) };
  }
  // SCORM 2004
  const successo = testo(cmi.success_status);
  const completamento = testo(cmi.completion_status);
  const punteggio = oggetto(cmi.score);
  const scalato = numero(punteggio?.scaled);
  const stato: StatoTentativo =
    successo === "passed"
      ? "superato"
      : successo === "failed"
        ? "non_superato"
        : completamento === "completed"
          ? "completato"
          : completamento === "not attempted"
            ? "non_iniziato"
            : "in_corso";
  return { stato, punteggio: numero(punteggio?.raw) ?? (scalato === null ? null : scalato * 100) };
}

export class TentativoNonTrovatoError extends Error {
  constructor(tentativoId: string) {
    super(`Tentativo SCORM ${tentativoId} non trovato`);
    this.name = "TentativoNonTrovatoError";
  }
}

/**
 * Salva i dati CMI inviati da scorm-again. Aggiorna lo stato corrente del
 * tentativo e aggiunge la prova di fruizione in `eventi_fruizione`.
 * Chi chiama ha già verificato che il tentativo appartiene all'utente collegato.
 */
export async function salvaCommitScorm(
  tentativoId: string,
  cmi: Cmi,
  db?: Db,
): Promise<{ stato: StatoTentativo; punteggio: number | null }> {
  const conn = db ?? (await getDb());
  const { stato, punteggio } = statoDaCmi(cmi);
  const json = JSON.stringify(cmi);
  if (json.length > DIMENSIONE_MASSIMA_CMI) throw new Error("Dati CMI troppo grandi");

  return conn.transazione(async (tx) => {
    const [precedente] = await tx.query<{ stato: StatoTentativo; allievo_id: string; edizione_id: string; pacchetto_id: string }>(
      "SELECT stato, allievo_id, edizione_id, pacchetto_id FROM tentativi_scorm WHERE id = $1 FOR UPDATE",
      [tentativoId],
    );
    if (!precedente) throw new TentativoNonTrovatoError(tentativoId);

    await tx.query(
      `UPDATE tentativi_scorm
          SET cmi = cmi || $2::jsonb, stato = $3, punteggio = $4, aggiornato_il = now()
        WHERE id = $1`,
      [tentativoId, json, stato, punteggio],
    );
    await tx.query(
      `INSERT INTO eventi_fruizione (allievo_id, edizione_id, tentativo_id, tipo, dettagli)
       VALUES ($1, $2, $3, 'commit_scorm', $4::jsonb)`,
      [precedente.allievo_id, precedente.edizione_id, tentativoId, JSON.stringify({ stato, punteggio })],
    );
    const esito = stato === "superato" || stato === "non_superato";
    const giaValutato = precedente.stato === "superato" || precedente.stato === "non_superato";
    if (esito && !giaValutato) {
      await tx.query(
        `INSERT INTO eventi_fruizione (allievo_id, edizione_id, tentativo_id, tipo, dettagli)
         VALUES ($1, $2, $3, 'test_svolto', $4::jsonb)`,
        [
          precedente.allievo_id,
          precedente.edizione_id,
          tentativoId,
          JSON.stringify({ origine: "scorm", pacchettoId: precedente.pacchetto_id, esito: stato, punteggio }),
        ],
      );
    }
    return { stato, punteggio };
  });
}
