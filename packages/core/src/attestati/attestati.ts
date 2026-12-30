// Attestati: requisiti, emissione, verifica pubblica, revoca.
// I contenuti minimi seguono l'Accordo Stato-Regioni 59/CSR, parte I punto 6
// (ASR-05). Un attestato emesso conserva una copia dei dati e non cambia.
import { randomBytes } from "node:crypto";
import type { Db } from "../../../db/src/client.ts";
import { percorsoAllievo } from "../didattica/progressi.ts";
import { presaVisione } from "../didattica/scheda-corso.ts";
import { percentualeFrequenza } from "../didattica/verifica-finale.ts";
import { generaReportFrequenza, totaliReport } from "../frequenza/report.ts";
import { ErroreUtente } from "../identita/utenti.ts";
import { leggiImpostazioni, notifica, registraAudit, type Ente } from "../registro.ts";
import { layoutDaEmettere, type LayoutEmesso } from "./gestione-layout.ts";

export type Requisito = { nome: string; soddisfatto: boolean; dettaglio: string; bloccante: boolean };

type RigaEdizione = {
  corso_id: string; corso: string; riferimento_normativo: string; ore_totali: number; modalita: string; soglia_frequenza: number; presa_visione: boolean;
  data_inizio: string; data_fine: string; allievo: string; codice_fiscale: string | null; data_nascita: string | null; luogo_nascita: string | null; chiusa: boolean;
};

const SQL_EDIZIONE = `
  SELECT c.id AS corso_id, c.titolo AS corso, c.riferimento_normativo, c.ore_totali, c.modalita, c.soglia_frequenza, c.presa_visione,
         e.data_inizio::text, e.data_fine::text, a.nome AS allievo, a.codice_fiscale, a.data_nascita::text, a.luogo_nascita, i.chiusa_il IS NOT NULL AS chiusa
    FROM iscrizioni i JOIN edizioni e ON e.id = i.edizione_id JOIN corsi c ON c.id = e.corso_id JOIN allievi a ON a.id = i.allievo_id
   WHERE i.edizione_id = $1 AND i.allievo_id = $2`;

/** Requisiti per l'attestato, uno per uno, con il motivo. */
export async function requisitiAttestato(edizioneId: string, allievoId: string, db: Db): Promise<Requisito[]> {
  const [dati] = await db.query<RigaEdizione>(SQL_EDIZIONE, [edizioneId, allievoId]);
  if (!dati) throw new ErroreUtente("L'allievo non è iscritto a questa edizione.");
  const minuti = totaliReport(await generaReportFrequenza(edizioneId, allievoId, db)).totale;
  const percentuale = percentualeFrequenza(minuti, dati.ore_totali);
  const percorso = await percorsoAllievo(dati.corso_id, edizioneId, allievoId, db);
  const verifiche = await db.query<{ titolo: string; superata: boolean }>(
    `SELECT l.titolo, EXISTS (SELECT 1 FROM tentativi_quiz t WHERE t.quiz_id = q.id AND t.allievo_id = $3 AND t.edizione_id = $2 AND t.stato = 'superato') AS superata
       FROM lezioni l JOIN moduli m ON m.id = l.modulo_id JOIN quiz q ON q.id = l.quiz_id
      WHERE m.corso_id = $1 AND l.pubblicata AND q.tipo = 'verifica_finale'`,
    [dati.corso_id, edizioneId, allievoId],
  );
  const letta = dati.presa_visione ? await presaVisione(edizioneId, allievoId, db) : null;
  const [gradimento] = await db.query("SELECT 1 FROM gradimento_compilato WHERE edizione_id = $1 AND allievo_id = $2", [edizioneId, allievoId]);

  return [
    ...(dati.chiusa ? [{ nome: "Iscrizione", soddisfatto: false, dettaglio: "chiusa dopo un recesso", bloccante: true }] : []),
    {
      nome: "Frequenza",
      soddisfatto: percentuale >= dati.soglia_frequenza,
      dettaglio: `${percentuale}% di ${dati.ore_totali} ore, richiesto ${dati.soglia_frequenza}%`,
      bloccante: true,
    },
    {
      nome: "Lezioni obbligatorie",
      soddisfatto: percorso.completate >= percorso.totale,
      dettaglio: percorso.totale === 0 ? "nessuna lezione online prevista" : `${percorso.completate} di ${percorso.totale} completate`,
      bloccante: true,
    },
    {
      nome: "Verifica finale",
      soddisfatto: verifiche.every((v) => v.superata),
      dettaglio: verifiche.length === 0 ? "nessuna verifica finale online" : verifiche.map((v) => `${v.titolo}: ${v.superata ? "superata" : "da superare"}`).join("; "),
      bloccante: true,
    },
    {
      nome: "Codice fiscale",
      soddisfatto: dati.codice_fiscale !== null,
      dettaglio: dati.codice_fiscale ? "presente in anagrafica" : "manca in anagrafica",
      bloccante: true,
    },
    ...(dati.presa_visione
      ? [{ nome: "Scheda del corso", soddisfatto: letta !== null, dettaglio: letta ? "letta e confermata" : "da leggere e confermare (non blocca l'emissione)", bloccante: false }]
      : []),
    {
      nome: "Questionario di gradimento",
      soddisfatto: gradimento !== undefined,
      dettaglio: gradimento ? "compilato" : "non compilato (non blocca l'emissione)",
      bloccante: false,
    },
  ];
}

export type DatiAttestato = {
  ente: Ente;
  allievo: { nome: string; codiceFiscale: string; dataNascita: string | null; luogoNascita: string | null };
  corso: { titolo: string; riferimentoNormativo: string; ore: number; modalita: string; dal: string; al: string };
  luogo: string;
};
export type Attestato = {
  id: string; edizione_id: string; allievo_id: string; codice_verifica: string; dati: DatiAttestato;
  emesso_il: Date; emesso_da: string; revocato_il: Date | null; motivo_revoca: string | null;
  /** Nullo: aspetto classico di Aula. */
  layout: LayoutEmesso | null;
};

// Niente lettere o cifre che si confondono: il codice si può dettare al telefono.
const ALFABETO = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const codiceVerifica = () => {
  const c = [...randomBytes(12)].map((b) => ALFABETO[b % 32]).join("");
  return `${c.slice(0, 4)}-${c.slice(4, 8)}-${c.slice(8)}`;
};

/** `campi`: valori dei campi personalizzati che il layout chiede all'emissione, per chiave. */
export async function emettiAttestato(edizioneId: string, allievoId: string, attore: string, db: Db, campi: Readonly<Record<string, string>> = {}): Promise<string> {
  const mancanti = (await requisitiAttestato(edizioneId, allievoId, db)).filter((r) => r.bloccante && !r.soddisfatto);
  if (mancanti.length > 0) {
    throw new ErroreUtente(`Requisiti mancanti: ${mancanti.map((r) => `${r.nome.toLowerCase()} (${r.dettaglio})`).join("; ")}.`);
  }
  const { ente } = await leggiImpostazioni(db);
  return db.transazione(async (tx) => {
    const [dati] = await tx.query<RigaEdizione>(SQL_EDIZIONE, [edizioneId, allievoId]);
    const esistente = await tx.query<{ id: string }>(
      "SELECT id FROM attestati WHERE edizione_id = $1 AND allievo_id = $2 AND revocato_il IS NULL",
      [edizioneId, allievoId],
    );
    if (esistente[0]) throw new ErroreUtente(`Attestato già emesso: ${esistente[0].id}.`);
    const contenuto: DatiAttestato = {
      ente,
      allievo: { nome: dati!.allievo, codiceFiscale: dati!.codice_fiscale!, dataNascita: dati!.data_nascita, luogoNascita: dati!.luogo_nascita },
      corso: {
        titolo: dati!.corso, riferimentoNormativo: dati!.riferimento_normativo, ore: dati!.ore_totali, modalita: dati!.modalita,
        dal: dati!.data_inizio, al: dati!.data_fine,
      },
      luogo: ente.sede,
    };
    const layout = await layoutDaEmettere(dati!.corso_id, campi, tx);
    const [riga] = await tx.query<{ id: string }>(
      `INSERT INTO attestati (id, edizione_id, allievo_id, codice_verifica, dati, emesso_da, layout)
       VALUES ('ATT-' || to_char(now(), 'YYYY') || '-' || lpad(nextval('attestati_numero')::text, 6, '0'), $1, $2, $3, $4::jsonb, $5, $6::jsonb) RETURNING id`,
      [edizioneId, allievoId, codiceVerifica(), JSON.stringify(contenuto), attore, layout && JSON.stringify(layout)],
    );
    await registraAudit(tx, attore, "emetti_attestato", { attestatoId: riga!.id, edizioneId, allievoId });
    await notifica(tx, [allievoId], { titolo: "Il tuo attestato è pronto", testo: dati!.corso, link: `/attestati/${riga!.id}` });
    return riga!.id;
  });
}

export async function revocaAttestato(id: string, motivo: string, attore: string, db: Db): Promise<void> {
  if (motivo.trim().length < 5) throw new ErroreUtente("Scrivi il motivo della revoca.");
  const righe = await db.query<{ edizione_id: string }>("UPDATE attestati SET revocato_il = now(), motivo_revoca = $2 WHERE id = $1 AND revocato_il IS NULL RETURNING edizione_id", [
    id, motivo.trim().slice(0, 500),
  ]);
  if (righe.length === 0) throw new ErroreUtente("Attestato non trovato o già revocato.");
  await registraAudit(db, attore, "revoca_attestato", { attestatoId: id, edizioneId: righe[0]!.edizione_id, motivo: motivo.trim() });
}

const CAMPI = "id, edizione_id, allievo_id, codice_verifica, dati, emesso_il, emesso_da, revocato_il, motivo_revoca, layout";

export async function leggiAttestato(id: string, db: Db): Promise<Attestato | null> {
  const [a] = await db.query<Attestato>(`SELECT ${CAMPI} FROM attestati WHERE id = $1`, [id]);
  return a ?? null;
}

/** Verifica pubblica per codice. Chi chiama mostra solo i dati necessari a riconoscere l'attestato. */
export async function verificaAttestato(codice: string, db: Db): Promise<Attestato | null> {
  const pulito = codice.trim().toUpperCase();
  if (!/^[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(pulito)) return null;
  const [a] = await db.query<Attestato>(`SELECT ${CAMPI} FROM attestati WHERE codice_verifica = $1`, [pulito]);
  return a ?? null;
}

// --- Gradimento --------------------------------------------------------------------

/** Aree indicate dall'Accordo 59/CSR, parte IV punto 5 (ASR-07). */
export const DOMANDE_GRADIMENTO = [
  { id: "chiarezza", area: "Didattica", testo: "I docenti hanno spiegato in modo chiaro" },
  { id: "contenuti", area: "Didattica", testo: "I contenuti erano adeguati e aggiornati" },
  { id: "materiali", area: "Didattica", testo: "I materiali e gli esercizi mi hanno aiutato" },
  { id: "organizzazione", area: "Organizzazione", testo: "Il corso era ben organizzato" },
  { id: "piattaforma", area: "Organizzazione", testo: "La piattaforma è stata facile da usare" },
  { id: "assistenza", area: "Organizzazione", testo: "Ho ricevuto assistenza quando serviva" },
  { id: "utilita", area: "Utilità", testo: "Userò quello che ho imparato nel mio lavoro" },
  { id: "aspettative", area: "Utilità", testo: "Il corso ha soddisfatto le mie aspettative" },
] as const;

/** Sotto questa soglia i risultati non si mostrano: in una classe piccola si riconosce chi ha scritto. */
export const MINIMO_RISPOSTE_GRADIMENTO = 3;

export async function inviaGradimento(edizioneId: string, allievoId: string, risposte: Record<string, unknown>, commento: string, db: Db): Promise<void> {
  const voti: Record<string, number> = {};
  for (const d of DOMANDE_GRADIMENTO) {
    const voto = Number(risposte[d.id]);
    if (!Number.isInteger(voto) || voto < 1 || voto > 5) throw new ErroreUtente("Rispondi a tutte le domande.");
    voti[d.id] = voto;
  }
  await db.transazione(async (tx) => {
    const nuova = await tx.query(
      `INSERT INTO gradimento_compilato (edizione_id, allievo_id)
       SELECT edizione_id, allievo_id FROM iscrizioni WHERE edizione_id = $1 AND allievo_id = $2 AND chiusa_il IS NULL ON CONFLICT DO NOTHING RETURNING edizione_id`,
      [edizioneId, allievoId],
    );
    if (nuova.length === 0) throw new ErroreUtente("Hai già compilato il questionario.");
    await tx.query("INSERT INTO risposte_gradimento (edizione_id, risposte) VALUES ($1, $2::jsonb)", [
      edizioneId, JSON.stringify({ voti, commento: commento.trim().slice(0, 2000) }),
    ]);
  });
}

export async function risultatiGradimento(edizioneId: string, db: Db) {
  // Ordine per id casuale: non rivela la sequenza di compilazione.
  const righe = await db.query<{ risposte: { voti: Record<string, number>; commento: string } }>(
    "SELECT risposte FROM risposte_gradimento WHERE edizione_id = $1 ORDER BY id",
    [edizioneId],
  );
  if (righe.length < MINIMO_RISPOSTE_GRADIMENTO) return { risposte: righe.length, medie: null, commenti: [] };
  return {
    risposte: righe.length,
    medie: DOMANDE_GRADIMENTO.map((d) => ({
      ...d,
      media: Math.round((righe.reduce((s, r) => s + (r.risposte.voti[d.id] ?? 0), 0) / righe.length) * 10) / 10,
    })),
    commenti: righe.map((r) => r.risposte.commento).filter(Boolean),
  };
}
