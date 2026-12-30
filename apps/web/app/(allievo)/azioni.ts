"use server";

import { redirect } from "next/navigation";
import {
  avviaTentativo, completaLezione, confermaPresaVisione, consegnaCompito, DOMANDE_GRADIMENTO, ErroreUtente, getDb, inviaGradimento, inviaTentativo, leggiTentativo, notifica,
} from "@/lib/dominio";
import { campo, tenta, uuid, type Esito } from "@/lib/modulo";
import { iscrizioneAlCorso } from "@/lib/permessi";
import { richiediRuolo } from "@/lib/sessione";
import { trovaLezione } from "@/lib/studio";

async function lezioneAttiva(dati: FormData) {
  const sessione = await richiediRuolo("allievo");
  const trovata = await trovaLezione(sessione, campo(dati, "lezioneId", 40));
  if (!trovata) throw new ErroreUtente("Lezione non trovata.");
  if (!trovata.attiva) throw new ErroreUtente("Questa lezione non è disponibile adesso.");
  return { sessione, trovata };
}

export async function completa(_precedente: Esito, dati: FormData): Promise<Esito> {
  return tenta(async () => {
    const { trovata } = await lezioneAttiva(dati);
    await completaLezione(trovata.chiave, await getDb());
    const tutte = trovata.percorso.moduli.flatMap((m) => m.lezioni);
    const prossima = tutte[tutte.findIndex((l) => l.id === trovata.lezione.id) + 1];
    redirect(prossima ? `/lezioni/${prossima.id}` : `/corsi/${trovata.iscrizione.corso_id}`);
  });
}

export async function inizia(_precedente: Esito, dati: FormData): Promise<Esito> {
  return tenta(async () => {
    const { sessione, trovata } = await lezioneAttiva(dati);
    if (!trovata.lezione.quiz_id) throw new ErroreUtente("Questa lezione non è un esercizio.");
    redirect(`/tentativi/${await avviaTentativo(trovata.lezione.quiz_id, sessione.id, trovata.iscrizione.edizione_id, await getDb())}`);
  });
}

/** Consegna di un esercizio. Se serve la correzione a mano, avvisa il docente. */
export async function consegnaEsercizio(tentativoId: string, risposte: unknown): Promise<Esito> {
  return tenta(async () => {
    const sessione = await richiediRuolo("allievo");
    const db = await getDb();
    const prima = await leggiTentativo(uuid(tentativoId), db);
    const stato = await inviaTentativo(tentativoId, sessione.id, risposte, db);
    // Solo alla prima consegna: rimandarla non deve riempire di avvisi il docente.
    if (stato === "da_correggere" && prima?.stato === "in_corso") {
      const [t] = await db.query<{ docente_id: string; titolo: string }>(
        `SELECT e.docente_id, l.titolo FROM tentativi_quiz t JOIN edizioni e ON e.id = t.edizione_id JOIN lezioni l ON l.quiz_id = t.quiz_id WHERE t.id = $1`,
        [tentativoId],
      );
      if (t) await notifica(db, [t.docente_id], { titolo: "Un esercizio da correggere", testo: `${sessione.nome}: ${t.titolo}`, link: `/valutazioni/quiz/${tentativoId}` });
    }
    return { ok: "Consegnato." };
  });
}

export async function consegna(_precedente: Esito, dati: FormData): Promise<Esito> {
  return tenta(async () => {
    const { sessione, trovata } = await lezioneAttiva(dati);
    if (trovata.lezione.tipo !== "compito") throw new ErroreUtente("Questa lezione non è un compito.");
    const db = await getDb();
    const fileId = campo(dati, "fileId", 40) || null;
    if (fileId) {
      const propri = await db.query("SELECT 1 FROM file_caricati WHERE id = $1 AND caricato_da = $2 AND uso = 'consegna'", [uuid(fileId), sessione.id]);
      if (propri.length === 0) throw new ErroreUtente("File non trovato: caricalo di nuovo.");
    }
    await consegnaCompito(trovata.chiave, { testo: campo(dati, "testo", 20_000), fileId }, db);
    const [e] = await db.query<{ docente_id: string }>("SELECT docente_id FROM edizioni WHERE id = $1", [trovata.iscrizione.edizione_id]);
    await notifica(db, [e!.docente_id], { titolo: "Un compito da valutare", testo: `${sessione.nome}: ${trovata.lezione.titolo}`, link: "/valutazioni" });
    return { ok: "Compito consegnato. Ti avvisiamo quando il docente lo valuta." };
  });
}

export async function confermaScheda(_precedente: Esito, dati: FormData): Promise<Esito> {
  return tenta(async () => {
    const sessione = await richiediRuolo("allievo");
    const iscrizione = await iscrizioneAlCorso(sessione.id, campo(dati, "corsoId", 60));
    if (!iscrizione) throw new ErroreUtente("Corso non trovato.");
    await confermaPresaVisione(iscrizione.edizione_id, sessione.id, await getDb());
    return { ok: "Conferma registrata." };
  });
}

export async function compilaGradimento(_precedente: Esito, dati: FormData): Promise<Esito> {
  return tenta(async () => {
    const sessione = await richiediRuolo("allievo");
    const iscrizione = await iscrizioneAlCorso(sessione.id, campo(dati, "corsoId", 60));
    if (!iscrizione) throw new ErroreUtente("Corso non trovato.");
    const risposte = Object.fromEntries(DOMANDE_GRADIMENTO.map((d) => [d.id, campo(dati, d.id, 1)]));
    await inviaGradimento(iscrizione.edizione_id, sessione.id, risposte, campo(dati, "commento", 2000), await getDb());
    return { ok: "Grazie: le tue risposte sono state registrate senza il tuo nome." };
  });
}
