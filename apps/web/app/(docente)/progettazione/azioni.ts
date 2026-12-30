"use server";

import { redirect } from "next/navigation";
import {
  aggiornaCorso, creaCorso, creaLezione, creaModulo, duplicaCorso, eliminaLezione, eliminaModulo, ErroreUtente, getDb, impostaCopertina, leggiLezione, cancellaCartellaPacchetto, registraAudit, rinominaModulo,
  salvaLezione, salvaQuiz, sposta, type DatiCorso, type DatiLezione, type ImpostazioniQuiz, type TipoLezione,
} from "@/lib/dominio";
import { cancellaFile } from "@/lib/archivio";
import { campo, numero, obbligatorio, scelta, spunta, tenta, uuid, type Esito } from "@/lib/modulo";
import { richiediCorsoModificabile } from "@/lib/permessi";
import { richiediRuolo } from "@/lib/sessione";

const TEMI = ["blu", "verde", "ambra", "corallo", "viola", "ardesia"] as const;

function datiCorso(dati: FormData): DatiCorso {
  const oreTotali = numero(dati, "ore_totali", "Ore totali", 1, 2000);
  return {
    titolo: obbligatorio(dati, "titolo", "Titolo", 200),
    descrizione: campo(dati, "descrizione"),
    obiettivi: campo(dati, "obiettivi").replace(/\r\n/g, "\n"),
    regione: scelta(dati, "regione", ["Calabria", "Campania", "Piemonte"]),
    tipo: scelta(dati, "tipo", ["finanziato", "autofinanziato", "riconosciuto"]),
    regolamentato: spunta(dati, "regolamentato"),
    ore_totali: oreTotali,
    ore_teoria: campo(dati, "ore_teoria") === "" ? null : numero(dati, "ore_teoria", "Ore di teoria", 0, oreTotali),
    test_previsti: numero(dati, "test_previsti", "Test previsti", 0, 100),
    stato: scelta(dati, "stato", ["bozza", "pubblicato", "archiviato"]),
    modalita: scelta(dati, "modalita", ["presenza", "videoconferenza", "e-learning", "mista"]),
    riferimento_normativo: campo(dati, "riferimento_normativo", 500),
    tema: scelta(dati, "tema", TEMI),
    sequenziale: spunta(dati, "sequenziale"),
    soglia_frequenza: numero(dati, "soglia_frequenza", "Frequenza minima", 0, 100),
    verifica_con_frequenza: spunta(dati, "verifica_con_frequenza"),
    presa_visione: spunta(dati, "presa_visione"),
    sicurezza_lavoro: spunta(dati, "sicurezza_lavoro"),
    progetto: {
      responsabile: campo(dati, "responsabile", 200),
      tutorContenuto: campo(dati, "tutor_contenuto", 200),
      tutorProcesso: campo(dati, "tutor_processo", 200),
      sviluppatore: campo(dati, "sviluppatore", 200),
      autori: campo(dati, "autori", 2000).replace(/\r\n/g, "\n"),
      requisitiIngresso: campo(dati, "requisiti_ingresso", 1000).replace(/\r\n/g, "\n"),
    },
  };
}

export async function nuovoCorso(_precedente: Esito, dati: FormData): Promise<Esito> {
  return tenta(async () => {
    const sessione = await richiediRuolo("docente", "amministratore");
    const id = await creaCorso(datiCorso(dati), sessione.id, await getDb());
    redirect(`/progettazione/${id}`);
  });
}

export async function modificaCorso(_precedente: Esito, dati: FormData): Promise<Esito> {
  return tenta(async () => {
    const { sessione, corso } = await richiediCorsoModificabile(campo(dati, "corsoId", 60));
    await aggiornaCorso(corso.id, datiCorso(dati), sessione.id, await getDb(), { amministratore: sessione.ruolo === "amministratore" });
    return { ok: "Corso salvato." };
  });
}

/** Il corso torna a mostrare il suo colore. */
export async function togliCopertina(_precedente: Esito, dati: FormData): Promise<Esito> {
  return tenta(async () => {
    const { sessione, corso } = await richiediCorsoModificabile(campo(dati, "corsoId", 60));
    const vecchio = await impostaCopertina(corso.id, null, sessione.id, await getDb());
    if (vecchio) await cancellaFile(vecchio);
    return { ok: "Immagine tolta." };
  });
}

export async function cambiaStatoCorso(_precedente: Esito, dati: FormData): Promise<Esito> {
  return tenta(async () => {
    const { sessione, corso } = await richiediCorsoModificabile(campo(dati, "corsoId", 60));
    const stato = scelta(dati, "stato", ["bozza", "pubblicato", "archiviato"]);
    const { id, ...attuale } = corso;
    await aggiornaCorso(id, { ...attuale, stato }, sessione.id, await getDb(), { amministratore: sessione.ruolo === "amministratore" });
    return { ok: stato === "pubblicato" ? "Corso pubblicato." : "Stato aggiornato." };
  });
}

export async function duplica(_precedente: Esito, dati: FormData): Promise<Esito> {
  return tenta(async () => {
    const { sessione, corso } = await richiediCorsoModificabile(campo(dati, "corsoId", 60));
    redirect(`/progettazione/${await duplicaCorso(corso.id, sessione.id, await getDb())}`);
  });
}

// --- Moduli e lezioni ---------------------------------------------------------------

/** Il modulo o la lezione deve appartenere a un corso che l'utente può modificare. */
async function richiediElemento(tabella: "moduli" | "lezioni", id: string) {
  const db = await getDb();
  const [riga] = await db.query<{ corso_id: string }>(
    tabella === "moduli"
      ? "SELECT corso_id FROM moduli WHERE id = $1"
      : "SELECT m.corso_id FROM lezioni l JOIN moduli m ON m.id = l.modulo_id WHERE l.id = $1",
    [uuid(id)],
  );
  if (!riga) throw new ErroreUtente("Elemento non trovato: ricarica la pagina.");
  return { db, ...(await richiediCorsoModificabile(riga.corso_id)) };
}

export async function aggiungiModulo(_precedente: Esito, dati: FormData): Promise<Esito> {
  return tenta(async () => {
    const { corso } = await richiediCorsoModificabile(campo(dati, "corsoId", 60));
    await creaModulo(corso.id, obbligatorio(dati, "titolo", "Titolo del modulo", 200), await getDb());
    return { ok: "Modulo aggiunto." };
  });
}

export async function cambiaNomeModulo(_precedente: Esito, dati: FormData): Promise<Esito> {
  return tenta(async () => {
    const id = campo(dati, "id", 40);
    const { db } = await richiediElemento("moduli", id);
    await rinominaModulo(id, obbligatorio(dati, "titolo", "Titolo del modulo", 200), db);
    return { ok: "Nome cambiato." };
  });
}

export async function aggiungiLezione(_precedente: Esito, dati: FormData): Promise<Esito> {
  return tenta(async () => {
    const moduloId = campo(dati, "moduloId", 40);
    const { db, corso } = await richiediElemento("moduli", moduloId);
    const tipo = scelta<TipoLezione>(dati, "tipo", ["contenuto", "quiz", "scorm", "compito"]);
    const id = await creaLezione({ moduloId, corsoId: corso.id, tipo }, db);
    redirect(`/progettazione/${corso.id}/lezioni/${id}`);
  });
}

export async function spostaElemento(_precedente: Esito, dati: FormData): Promise<Esito> {
  return tenta(async () => {
    const tabella = scelta(dati, "tabella", ["moduli", "lezioni"]);
    const id = campo(dati, "id", 40);
    const { db } = await richiediElemento(tabella, id);
    await sposta(tabella, id, scelta(dati, "verso", ["su", "giu"]), db);
    return {};
  });
}

export async function eliminaElemento(_precedente: Esito, dati: FormData): Promise<Esito> {
  return tenta(async () => {
    const tabella = scelta(dati, "tabella", ["moduli", "lezioni"]);
    const id = campo(dati, "id", 40);
    const { db, corso } = await richiediElemento(tabella, id);
    await (tabella === "moduli" ? eliminaModulo(id, db) : eliminaLezione(id, db));
    if (tabella === "lezioni" && spunta(dati, "torna")) redirect(`/progettazione/${corso.id}`);
    return { ok: "Eliminato." };
  });
}

export async function pubblicaLezione(_precedente: Esito, dati: FormData): Promise<Esito> {
  return tenta(async () => {
    const id = campo(dati, "id", 40);
    const { db } = await richiediElemento("lezioni", id);
    const lezione = (await leggiLezione(id, db))!;
    const pubblicata = !lezione.pubblicata;
    if (pubblicata) await controllaPubblicabile(id);
    await salvaLezione(id, { ...lezione, pubblicata, blocchi: undefined }, db);
    return {};
  });
}

async function controllaPubblicabile(lezioneId: string): Promise<void> {
  const db = await getDb();
  const [l] = await db.query<{ tipo: TipoLezione; vuota: boolean }>(
    `SELECT tipo, CASE tipo WHEN 'quiz' THEN NOT EXISTS (SELECT 1 FROM domande d WHERE d.quiz_id = l.quiz_id)
                            WHEN 'scorm' THEN pacchetto_id IS NULL ELSE blocchi = '[]'::jsonb END AS vuota
       FROM lezioni l WHERE id = $1`,
    [lezioneId],
  );
  if (!l?.vuota) return;
  const manca = { quiz: "aggiungi almeno una domanda", scorm: "scegli il pacchetto", contenuto: "aggiungi almeno un blocco", compito: "scrivi la consegna" }[l.tipo];
  throw new ErroreUtente(`Prima di pubblicare ${manca}.`);
}

export type DatiEditor = { lezione: DatiLezione; quiz?: { impostazioni: ImpostazioniQuiz; domande: unknown } };

/** Salvataggio dall'editor. Se la lezione non è pronta per gli allievi, resta in bozza e lo dice. */
export async function salvaEditor(lezioneId: string, dati: DatiEditor): Promise<Esito> {
  return tenta(async () => {
    const { db, corso } = await richiediElemento("lezioni", lezioneId);
    const attuale = (await leggiLezione(lezioneId, db))!;
    const { lezione, quiz } = dati;
    if (lezione.pacchetto_id) {
      const presenti = await db.query("SELECT 1 FROM pacchetti_scorm WHERE id = $1 AND corso_id = $2", [String(lezione.pacchetto_id), corso.id]);
      if (presenti.length === 0) throw new ErroreUtente("Il pacchetto scelto non è di questo corso.");
    }
    if (quiz && attuale.quiz_id) await salvaQuiz(attuale.quiz_id, quiz.impostazioni, quiz.domande, db);
    await salvaLezione(lezioneId, { ...lezione, titolo: String(lezione.titolo ?? ""), pubblicata: false }, db);
    if (lezione.pubblicata === true) {
      try {
        await controllaPubblicabile(lezioneId);
      } catch (errore) {
        if (!(errore instanceof ErroreUtente)) throw errore;
        return { ok: "Salvata come bozza.", errore: errore.message };
      }
      await db.query("UPDATE lezioni SET pubblicata = true WHERE id = $1", [lezioneId]);
    }
    return { ok: lezione.pubblicata ? "Salvata e visibile agli allievi." : "Salvata come bozza." };
  });
}

// --- Pacchetti SCORM -----------------------------------------------------------------

export async function lezioneDaPacchetto(_precedente: Esito, dati: FormData): Promise<Esito> {
  return tenta(async () => {
    const moduloId = campo(dati, "moduloId", 40);
    const pacchettoId = campo(dati, "pacchettoId", 60);
    const { db, corso } = await richiediElemento("moduli", moduloId);
    const [pacchetto] = await db.query<{ titolo: string }>("SELECT titolo FROM pacchetti_scorm WHERE id = $1 AND corso_id = $2", [pacchettoId, corso.id]);
    if (!pacchetto) throw new ErroreUtente("Pacchetto non trovato.");
    const id = await creaLezione({ moduloId, corsoId: corso.id, tipo: "scorm", titolo: pacchetto.titolo, pacchettoId }, db);
    redirect(`/progettazione/${corso.id}/lezioni/${id}`);
  });
}

/** Toglie un pacchetto mai usato. I file si cancellano se non servono a una copia del corso. */
export async function eliminaPacchetto(_precedente: Esito, dati: FormData): Promise<Esito> {
  return tenta(async () => {
    const { sessione, corso } = await richiediCorsoModificabile(campo(dati, "corsoId", 60));
    const db = await getDb();
    const pacchettoId = campo(dati, "pacchettoId", 60);
    const tolti = await db.query<{ cartella: string }>(
      `DELETE FROM pacchetti_scorm p WHERE p.id = $1 AND p.corso_id = $2
          AND NOT EXISTS (SELECT 1 FROM lezioni l WHERE l.pacchetto_id = p.id)
          AND NOT EXISTS (SELECT 1 FROM tentativi_scorm t WHERE t.pacchetto_id = p.id) RETURNING cartella`,
      [pacchettoId, corso.id],
    );
    if (tolti.length === 0) throw new ErroreUtente("Il pacchetto è in uso: non si può eliminare.");
    await registraAudit(db, sessione.id, "elimina_pacchetto_scorm", { corsoId: corso.id, pacchettoId });
    const { cartella } = tolti[0]!;
    if ((await db.query("SELECT 1 FROM pacchetti_scorm WHERE cartella = $1", [cartella])).length === 0) await cancellaCartellaPacchetto(cartella);
    return { ok: "Pacchetto eliminato." };
  });
}
