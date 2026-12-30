"use server";

import { redirect } from "next/navigation";
import {
  aggiornaEdizione, aggiornaSessioneLive, annullaIscrizione, chiudiLezioneLive, creaSessioneLive, eliminaSessioneLive, emettiAttestato, ErroreUtente, getDb,
  iscrittiEdizione, iscrivi, leggiAttestato, leggiImporto, notifica, registraAppello, registraAudit, REGIMI_IVA, revocaAttestato, salvaCalendarioAsincrono, salvaIscrizioneOnline, sollecitaAllievo,
  type DatiSessione,
} from "@/lib/dominio";
import { dataOra, istanteItaliano } from "@/lib/formato";
import { trovaSessioneLive } from "@/lib/letture";
import { campo, giorno, numero, obbligatorio, scelta, spunta, tenta, uuid, type Esito } from "@/lib/modulo";
import { richiediGestioneEdizione } from "@/lib/permessi";
import { richiediRuolo } from "@/lib/sessione";

// --- Solo amministratore ---------------------------------------------------------------

export async function salvaEdizione(_precedente: Esito, dati: FormData): Promise<Esito> {
  return tenta(async () => {
    const { sessione, edizione } = await richiediGestioneEdizione(campo(dati, "edizioneId", 60), "amministratore");
    await aggiornaEdizione(
      edizione.id,
      {
        corsoId: edizione.corso_id,
        docenteId: obbligatorio(dati, "docenteId", "Docente", 20),
        dataInizio: giorno(dati, "dataInizio", "Inizio"),
        dataFine: giorno(dati, "dataFine", "Fine"),
        stato: scelta(dati, "stato", ["pianificata", "attiva", "conclusa"]),
      },
      sessione.id,
      await getDb(),
    );
    return { ok: "Edizione salvata." };
  });
}

export async function salvaIscrizioni(_precedente: Esito, dati: FormData): Promise<Esito> {
  return tenta(async () => {
    const { sessione, edizione } = await richiediGestioneEdizione(campo(dati, "edizioneId", 60), "amministratore");
    const iscrizione = scelta(dati, "iscrizione", ["segreteria", "autonoma"]);
    await salvaIscrizioneOnline(
      edizione.id,
      {
        iscrizione,
        prezzo_centesimi: leggiImporto(campo(dati, "prezzo", 20)),
        iva: scelta(dati, "iva", REGIMI_IVA),
        iscrizioni_dal: campo(dati, "dal", 10) ? giorno(dati, "dal", "Apertura") : null,
        iscrizioni_al: campo(dati, "al", 10) ? giorno(dati, "al", "Chiusura") : null,
        posti_massimi: campo(dati, "posti", 10) ? numero(dati, "posti", "Posti", 1, 100_000) : null,
      },
      sessione.id,
      await getDb(),
    );
    return { ok: iscrizione === "autonoma" ? "Salvato: ci si può iscrivere dal catalogo." : "Salvato: iscrive solo la segreteria." };
  });
}

export async function iscriviAllievi(_precedente: Esito, dati: FormData): Promise<Esito> {
  return tenta(async () => {
    const { sessione, edizione } = await richiediGestioneEdizione(campo(dati, "edizioneId", 60), "amministratore");
    const scelti = dati.getAll("allievi").filter((a): a is string => typeof a === "string");
    const nuovi = await iscrivi(edizione.id, scelti, sessione.id, await getDb());
    return { ok: `${nuovi} ${nuovi === 1 ? "allievo iscritto" : "allievi iscritti"}.` };
  });
}

export async function togliIscrizione(_precedente: Esito, dati: FormData): Promise<Esito> {
  return tenta(async () => {
    const { sessione, edizione } = await richiediGestioneEdizione(campo(dati, "edizioneId", 60), "amministratore");
    await annullaIscrizione(edizione.id, campo(dati, "allievoId", 20), sessione.id, await getDb());
    return { ok: "Iscrizione annullata." };
  });
}

export async function emetti(_precedente: Esito, dati: FormData): Promise<Esito> {
  return tenta(async () => {
    const { sessione, edizione } = await richiediGestioneEdizione(campo(dati, "edizioneId", 60), "amministratore");
    // Campi personalizzati del layout: nel modulo si chiamano "campo-<chiave>".
    const campi = Object.fromEntries([...dati.keys()].filter((n) => n.startsWith("campo-")).map((n) => [n.slice(6), campo(dati, n, 300)]));
    const id = await emettiAttestato(edizione.id, campo(dati, "allievoId", 20), sessione.id, await getDb(), campi);
    return { ok: `Attestato ${id} emesso.` };
  });
}

export async function revoca(_precedente: Esito, dati: FormData): Promise<Esito> {
  return tenta(async () => {
    const sessione = await richiediRuolo("amministratore");
    const db = await getDb();
    const attestato = await leggiAttestato(campo(dati, "attestatoId", 40), db);
    if (!attestato) throw new ErroreUtente("Attestato non trovato.");
    await revocaAttestato(attestato.id, campo(dati, "motivo", 500), sessione.id, db);
    await notifica(db, [attestato.allievo_id], { titolo: "Un attestato è stato revocato", testo: attestato.dati.corso.titolo, link: `/attestati/${attestato.id}` });
    return { ok: "Attestato revocato." };
  });
}

// --- Calendario e presenze: docente dell'edizione e amministratore -----------------------

function istante(dati: FormData, nome: string, etichetta: string, data: string): Date {
  const orario = campo(dati, nome, 5);
  if (!/^\d{2}:\d{2}$/.test(orario)) throw new ErroreUtente(`${etichetta}: ora non valida.`);
  try {
    return istanteItaliano(data, orario);
  } catch {
    throw new ErroreUtente(`${etichetta}: quest'ora non esiste, c'è il cambio dell'ora legale.`);
  }
}

function datiSessione(dati: FormData): DatiSessione {
  const data = giorno(dati, "data", "Giorno");
  return {
    titolo: obbligatorio(dati, "titolo", "Titolo", 200),
    inizio: istante(dati, "dalle", "Inizio", data),
    fine: istante(dati, "alle", "Fine", data),
    modalita: scelta(dati, "modalita", ["videoconferenza", "presenza"]),
    piattaforma: campo(dati, "piattaforma", 100),
    linkAccesso: campo(dati, "linkAccesso", 500) || null,
    luogo: campo(dati, "luogo", 200),
  };
}

/** Lezione in calendario di un'edizione che l'utente può gestire. */
async function richiediSessione(dati: FormData) {
  const sessione = await richiediRuolo("docente", "amministratore");
  const live = await trovaSessioneLive(sessione, campo(dati, "sessioneId", 60));
  if (!live) throw new ErroreUtente("Lezione non trovata.");
  return { sessione, live, db: await getDb() };
}

export async function nuovaSessione(_precedente: Esito, dati: FormData): Promise<Esito> {
  return tenta(async () => {
    const { sessione, edizione } = await richiediGestioneEdizione(campo(dati, "edizioneId", 60));
    const db = await getDb();
    const nuova = datiSessione(dati);
    await creaSessioneLive(edizione.id, nuova, sessione.id, db);
    await notifica(db, await iscrittiEdizione(db, edizione.id), { titolo: "Nuova lezione in calendario", testo: `${nuova.titolo}, ${dataOra(nuova.inizio)}`, link: "/agenda" });
    return { ok: "Lezione aggiunta: gli allievi ricevono una notifica." };
  });
}

export async function modificaSessione(_precedente: Esito, dati: FormData): Promise<Esito> {
  return tenta(async () => {
    const { sessione, live, db } = await richiediSessione(dati);
    const nuova = datiSessione(dati);
    await aggiornaSessioneLive(live.id, nuova, sessione.id, db);
    if (nuova.inizio.getTime() !== live.inizio_previsto.getTime() || nuova.fine.getTime() !== live.fine_prevista.getTime()) {
      await notifica(db, await iscrittiEdizione(db, live.edizione_id), { titolo: "Cambia l'orario di una lezione", testo: `${nuova.titolo}: ${dataOra(nuova.inizio)}`, link: "/agenda" });
    }
    return { ok: "Lezione aggiornata." };
  });
}

export async function eliminaSessione(_precedente: Esito, dati: FormData): Promise<Esito> {
  return tenta(async () => {
    const { sessione, live, db } = await richiediSessione(dati);
    await eliminaSessioneLive(live.id, sessione.id, db);
    if (live.fine_prevista > new Date()) {
      await notifica(db, await iscrittiEdizione(db, live.edizione_id), { titolo: "Lezione annullata", testo: `${live.titolo}, ${dataOra(live.inizio_previsto)}`, link: "/agenda" });
    }
    redirect(`/edizioni/${live.edizione_id}/calendario`);
  });
}

export async function chiudiSessione(_precedente: Esito, dati: FormData): Promise<Esito> {
  return tenta(async () => {
    const { sessione, live, db } = await richiediSessione(dati);
    const adesso = new Date();
    if (live.chiusa_il) throw new ErroreUtente("La lezione è già chiusa.");
    if (live.inizio_previsto > adesso) throw new ErroreUtente("La lezione non è ancora iniziata.");
    const chiusura = live.fine_prevista < adesso ? live.fine_prevista : adesso;
    const uscite = await chiudiLezioneLive(live.id, chiusura, sessione.id, db);
    return { ok: uscite.length > 0 ? `Lezione chiusa. Uscita registrata per chi era ancora collegato: ${uscite.length}.` : "Lezione chiusa." };
  });
}

export async function appello(_precedente: Esito, dati: FormData): Promise<Esito> {
  return tenta(async () => {
    const { sessione, live, db } = await richiediSessione(dati);
    const data = giorno(dati, "data", "Giorno");
    const presenti = (await iscrittiEdizione(db, live.edizione_id)).filter((a) => spunta(dati, `presente-${a}`));
    const righe = presenti.map((a) => ({ allievoId: a, ingresso: istante(dati, `ingresso-${a}`, "Ingresso", data), uscita: istante(dati, `uscita-${a}`, "Uscita", data) }));
    const registrate = await registraAppello(live.id, righe, sessione.id, db);
    return { ok: `Presenze registrate: ${registrate}. Non si possono più modificare.` };
  });
}

/** Date delle attività online (CAM-06): un campo "giorno-<lezione>" per lezione, vuoto = nessuna data. */
export async function salvaAttivitaOnline(_precedente: Esito, dati: FormData): Promise<Esito> {
  return tenta(async () => {
    const { sessione, edizione } = await richiediGestioneEdizione(campo(dati, "edizioneId", 60));
    const voci = [...dati.keys()]
      .filter((n) => n.startsWith("giorno-"))
      .map((n) => ({ lezioneId: uuid(n.slice(7)), giorno: campo(dati, n, 10) ? giorno(dati, n, "Giorno") : null }));
    const cambiate = await salvaCalendarioAsincrono(edizione.id, voci, sessione.id, await getDb());
    return { ok: cambiate === 0 ? "Nessuna data cambiata." : "Date salvate." };
  });
}

// --- Comunicazioni ------------------------------------------------------------------------

export async function pubblicaAvviso(_precedente: Esito, dati: FormData): Promise<Esito> {
  return tenta(async () => {
    const { sessione, edizione } = await richiediGestioneEdizione(campo(dati, "edizioneId", 60));
    const titolo = obbligatorio(dati, "titolo", "Titolo", 200);
    const testo = obbligatorio(dati, "testo", "Testo");
    const db = await getDb();
    await db.transazione(async (tx) => {
      await tx.query("INSERT INTO avvisi (edizione_id, titolo, testo, autore_id) VALUES ($1, $2, $3, $4)", [edizione.id, titolo, testo, sessione.id]);
      await notifica(tx, await iscrittiEdizione(tx, edizione.id), { titolo: `Avviso: ${titolo}`, testo: edizione.corso, link: `/corsi/${edizione.corso_id}` });
      await registraAudit(tx, sessione.id, "pubblica_avviso", { edizioneId: edizione.id, titolo });
    });
    return { ok: "Avviso pubblicato: gli allievi ricevono una notifica." };
  });
}

export async function eliminaAvviso(_precedente: Esito, dati: FormData): Promise<Esito> {
  return tenta(async () => {
    const { sessione, edizione } = await richiediGestioneEdizione(campo(dati, "edizioneId", 60));
    const db = await getDb();
    const tolti = await db.query<{ titolo: string }>("DELETE FROM avvisi WHERE id = $1 AND edizione_id = $2 RETURNING titolo", [uuid(campo(dati, "avvisoId", 40)), edizione.id]);
    if (tolti[0]) await registraAudit(db, sessione.id, "elimina_avviso", { edizioneId: edizione.id, titolo: tolti[0].titolo });
    return { ok: "Avviso eliminato." };
  });
}

/** Promemoria a un allievo fermo: notifica in Aula e, se la posta è attiva, email. */
export async function mandaPromemoria(_precedente: Esito, dati: FormData): Promise<Esito> {
  return tenta(async () => {
    const { sessione, edizione } = await richiediGestioneEdizione(campo(dati, "edizioneId", 60));
    const email = await sollecitaAllievo(edizione.id, campo(dati, "allievoId", 20), sessione.id, await getDb());
    return { ok: email ? "Promemoria mandato in Aula. Parte anche un'email." : "Promemoria mandato in Aula. L'invio di email non è attivo." };
  });
}
