// Scheda del corso con presa visione dell'allievo (ASR-08, Accordo 59/CSR parte
// IV, 3.3.4). Si chiede solo nei corsi che la prevedono (`corsi.presa_visione`).
// Nei corsi sulla sicurezza è la scheda progettuale completa, con i dieci elementi
// dell'Accordo, e le lezioni si aprono dopo la conferma (vedi progressi.ts).
// La conferma conserva una copia di ciò che l'allievo ha letto.
import type { Db } from "../../../db/src/client.ts";
import { ErroreUtente } from "../identita/utenti.ts";
import { leggiImpostazioni, registraAudit } from "../registro.ts";
import { haElearning, PROGETTO_VUOTO, strutturaCorso, type Corso, type Modulo, type Progetto } from "./corsi.ts";
import { verificheFinali, type VerificaFinale } from "./verifica-finale.ts";

export type SchedaCorso = {
  ente: string;
  titolo: string;
  descrizione: string;
  obiettivi: string;
  riferimentoNormativo: string;
  modalita: Corso["modalita"];
  ore: number;
  frequenzaMinima: number;
  docente: string;
  dal: string;
  al: string;
  programma: Array<{ titolo: string; lezioni: Array<{ titolo: string; tipo: string; minuti: number }> }>;
  /** Gli altri elementi della scheda progettuale. Vuoto nei corsi che non seguono l'Accordo. */
  progettuale: Array<{ voce: string; testo: string }>;
};

const NOMI_PROGETTO: ReadonlyArray<[keyof Progetto, string]> = [
  ["responsabile", "responsabile del progetto formativo"],
  ["tutorContenuto", "tutor di contenuto"],
  ["tutorProcesso", "tutor di processo"],
  ["sviluppatore", "sviluppatore della piattaforma"],
  ["autori", "autori dei contenuti"],
];

/**
 * Dati che l'Accordo chiede e che nel corso mancano. Fuori dall'e-learning serve
 * solo il responsabile, che firma il verbale. I requisiti di ingresso sono "eventuali".
 */
export const mancanzeProgetto = (corso: Pick<Corso, "progetto" | "modalita">): string[] =>
  NOMI_PROGETTO.filter(([campo]) => corso.progetto[campo] === "" && (campo === "responsabile" || haElearning(corso.modalita))).map(([, nome]) => nome);

const EROGAZIONE: Record<Corso["modalita"], string> = {
  presenza: "In presenza fisica.",
  videoconferenza: "In videoconferenza sincrona.",
  "e-learning": "E-learning, asincrona: ognuno segue le lezioni quando vuole.",
  mista: "Mista: una parte in e-learning asincrono, una parte in aula o in videoconferenza.",
};
const giorno = (iso: string) => iso.split("-").reverse().join("/");
const quanti = (n: number, uno: string, tanti: string) => `${n} ${n === 1 ? uno : tanti}`;

function descriviVerifiche(finali: readonly VerificaFinale[], moduli: readonly Modulo[], frequenza: number): string {
  const lezioni = moduli.flatMap((m) => m.lezioni);
  const intermedie = lezioni.filter((l) => l.tipo === "compito" || (l.tipo === "quiz" && !finali.some((f) => f.quiz_id === l.quiz_id))).length;
  const finale = finali.map((f) =>
    [
      `${finali.length > 1 ? `${f.titolo}, ` : ""}${quanti(f.domande, "domanda", "domande")}`,
      `si supera con ${f.soglia} su 100`,
      f.tempo_minuti ? `${quanti(f.tempo_minuti, "minuto", "minuti")} di tempo` : "senza limite di tempo",
      f.tentativi_massimi ? `al massimo ${quanti(f.tentativi_massimi, "tentativo", "tentativi")}` : "tentativi senza limite",
    ].join(", "),
  );
  return [
    `Verifiche intermedie online: ${intermedie === 0 ? "nessuna" : intermedie}.`,
    finale.length > 0 ? `${finale.length > 1 ? "Verifiche finali" : "Verifica finale"} online: ${finale.join("; ")}.` : "Verifica finale: si svolge fuori da Aula, con le modalità comunicate dall'ente.",
    `Alla verifica finale si accede con almeno il ${frequenza}% di frequenza.`,
  ].join(" ");
}

export async function schedaCorso(edizioneId: string, db: Db): Promise<SchedaCorso | null> {
  const [e] = await db.query<Omit<SchedaCorso, "ente" | "programma" | "progettuale"> & { corso_id: string; sicurezza_lavoro: boolean; progetto: Partial<Progetto> }>(
    `SELECT c.id AS corso_id, c.titolo, c.descrizione, c.obiettivi, c.riferimento_normativo AS "riferimentoNormativo", c.modalita, c.ore_totali AS ore,
            c.soglia_frequenza AS "frequenzaMinima", d.nome AS docente, e.data_inizio::text AS dal, e.data_fine::text AS al, c.sicurezza_lavoro, c.progetto
       FROM edizioni e JOIN corsi c ON c.id = e.corso_id JOIN docenti d ON d.id = e.docente_id WHERE e.id = $1`,
    [edizioneId],
  );
  if (!e) return null;
  const { corso_id, sicurezza_lavoro, progetto, ...dati } = e;
  const [moduli, finali, { ente }] = await Promise.all([strutturaCorso(corso_id, db, { soloPubblicate: true }), verificheFinali(corso_id, db), leggiImpostazioni(db)]);
  return {
    ente: ente.nome,
    ...dati,
    programma: moduli.map((m) => ({ titolo: m.titolo, lezioni: m.lezioni.map((l) => ({ titolo: l.titolo, tipo: l.tipo, minuti: l.durata_minuti })) })),
    progettuale: sicurezza_lavoro ? elementiProgettuali({ ...PROGETTO_VUOTO, ...progetto }, dati, moduli, finali) : [],
  };
}

/**
 * Elementi 2-10 del punto 3.3.4; il primo, il programma, è già nella scheda. Ciò che
 * riguarda la piattaforma è scritto qui: va aggiornato se Aula cambia modo di funzionare.
 */
function elementiProgettuali(p: Progetto, d: Pick<SchedaCorso, "modalita" | "dal" | "al" | "frequenzaMinima" | "ore">, moduli: Modulo[], finali: VerificaFinale[]): SchedaCorso["progettuale"] {
  const indicato = (valore: string) => valore || "da indicare";
  const minuti = moduli.flatMap((m) => m.lezioni).reduce((somma, l) => somma + l.durata_minuti, 0);
  return [
    { voce: "Modalità e strumenti", testo: `${EROGAZIONE[d.modalita]} Strumenti: lezioni online con testi, video ed esercizi, forum del corso, assistenza dalla piattaforma, calendario delle lezioni in aula o in diretta.` },
    ...(haElearning(d.modalita)
      ? [
          {
            voce: "Figure del corso",
            testo: `Responsabile del progetto formativo: ${indicato(p.responsabile)}\nTutor di contenuto: ${indicato(p.tutorContenuto)}\nTutor di processo: ${indicato(p.tutorProcesso)}\nSviluppatore della piattaforma: ${indicato(p.sviluppatore)}`,
          },
          { voce: "Autori dei contenuti", testo: indicato(p.autori) },
        ]
      : [{ voce: "Responsabile del progetto formativo", testo: indicato(p.responsabile) }]),
    {
      voce: "Cosa serve per seguirlo",
      testo:
        "Un computer o un tablet con un browser aggiornato e una connessione a Internet stabile; per video e lezioni in diretta anche audio e microfono. Non si installa nulla: i contenuti arrivano da Aula con connessione cifrata. Le pagine sono state controllate con strumenti automatici e da tastiera secondo le WCAG 2.2, livello AA; per difficoltà di accesso si scrive all'assistenza.",
    },
    {
      voce: "Iscrizione e accesso",
      testo:
        "Iscrive la segreteria oppure, se il corso è nel catalogo, l'allievo da solo. Si entra con email e password personali; ogni allievo vede solo i propri corsi. Il trattamento dei dati è descritto nell'informativa privacy mostrata al primo accesso.",
    },
    { voce: "Requisiti di ingresso", testo: p.requisitiIngresso || "Nessuno." },
    {
      voce: "Cosa viene registrato",
      testo:
        "Il server registra lezioni aperte e completate, tempo di studio con la pagina visibile, esercizi ed esiti, orari di ingresso e uscita nelle lezioni in aula o in diretta. Non usa dati biometrici e non registra tasti, clic o movimenti del mouse.",
    },
    {
      voce: "Tempi",
      testo: `Disponibile dal ${giorno(d.dal)} al ${giorno(d.al)}. Le attività online richiedono circa ${quanti(minuti, "minuto", "minuti")}; la durata di ognuna è nel programma. Frequenza minima: ${d.frequenzaMinima}% di ${quanti(d.ore, "ora", "ore")}.`,
    },
    { voce: "Come si verifica l'apprendimento", testo: descriviVerifiche(finali, moduli, d.frequenzaMinima) },
  ];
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
