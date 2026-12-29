// Scheda del corso con presa visione dell'allievo (ASR-08, Accordo 59/CSR parte
// IV, 3.3.4). Si chiede solo nei corsi che la prevedono (`corsi.presa_visione`).
// La conferma conserva una copia di ciò che l'allievo ha letto.
import type { Db } from "../../../db/src/client.ts";
import { ErroreUtente } from "../identita/utenti.ts";
import { leggiImpostazioni, registraAudit } from "../registro.ts";
import { strutturaCorso } from "./corsi.ts";

export type SchedaCorso = {
  ente: string;
  titolo: string;
  descrizione: string;
  obiettivi: string;
  riferimentoNormativo: string;
  modalita: string;
  ore: number;
  frequenzaMinima: number;
  docente: string;
  dal: string;
  al: string;
  programma: Array<{ titolo: string; lezioni: Array<{ titolo: string; tipo: string; minuti: number }> }>;
};

export async function schedaCorso(edizioneId: string, db: Db): Promise<SchedaCorso | null> {
  const [e] = await db.query<Omit<SchedaCorso, "ente" | "programma"> & { corso_id: string }>(
    `SELECT c.id AS corso_id, c.titolo, c.descrizione, c.obiettivi, c.riferimento_normativo AS "riferimentoNormativo", c.modalita, c.ore_totali AS ore,
            c.soglia_frequenza AS "frequenzaMinima", d.nome AS docente, e.data_inizio::text AS dal, e.data_fine::text AS al
       FROM edizioni e JOIN corsi c ON c.id = e.corso_id JOIN docenti d ON d.id = e.docente_id WHERE e.id = $1`,
    [edizioneId],
  );
  if (!e) return null;
  const { corso_id, ...dati } = e;
  const [moduli, { ente }] = await Promise.all([strutturaCorso(corso_id, db, { soloPubblicate: true }), leggiImpostazioni(db)]);
  return {
    ente: ente.nome,
    ...dati,
    programma: moduli.map((m) => ({ titolo: m.titolo, lezioni: m.lezioni.map((l) => ({ titolo: l.titolo, tipo: l.tipo, minuti: l.durata_minuti })) })),
  };
}

/** Quando l'allievo ha confermato la scheda, o null. */
export async function presaVisione(edizioneId: string, allievoId: string, db: Db): Promise<Date | null> {
  const [riga] = await db.query<{ confermata_il: Date }>("SELECT confermata_il FROM prese_visione WHERE edizione_id = $1 AND allievo_id = $2", [edizioneId, allievoId]);
  return riga?.confermata_il ?? null;
}

/** Registra la conferma. Ripeterla non cambia la prima. */
export async function confermaPresaVisione(edizioneId: string, allievoId: string, db: Db): Promise<void> {
  const scheda = await schedaCorso(edizioneId, db);
  await db.transazione(async (tx) => {
    const iscritto = await tx.query("SELECT 1 FROM iscrizioni WHERE edizione_id = $1 AND allievo_id = $2", [edizioneId, allievoId]);
    if (!scheda || iscritto.length === 0) throw new ErroreUtente("Non risulti iscritto a questo corso.");
    const nuova = await tx.query(
      "INSERT INTO prese_visione (edizione_id, allievo_id, scheda) VALUES ($1, $2, $3::jsonb) ON CONFLICT DO NOTHING RETURNING edizione_id",
      [edizioneId, allievoId, JSON.stringify(scheda)],
    );
    if (nuova.length > 0) await registraAudit(tx, allievoId, "presa_visione_scheda", { edizioneId });
  });
}
