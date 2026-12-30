"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import {
  aggiornaUtente, cambiaStatoUtente, creaEdizione, creaInvito, creaUtente, ErroreUtente, getDb, ibanValido, importaAllievi, leggiCsv, mandaInvito, registraAudit, RUOLI,
  salvaImpostazioni, salvaVendite, trovaUtente, type DatiUtente, type Regione,
} from "@/lib/dominio";
import { campo, giorno, numero, obbligatorio, scelta, spunta, tenta, type Esito } from "@/lib/modulo";
import { richiediRuolo } from "@/lib/sessione";

const REGIONI = ["Calabria", "Campania", "Piemonte"] as const;

function datiUtente(dati: FormData): DatiUtente {
  const regione = campo(dati, "ambitoRegione", 40);
  return {
    nome: campo(dati, "nome", 120),
    email: campo(dati, "email", 200),
    codiceFiscale: campo(dati, "codiceFiscale", 20),
    dataNascita: campo(dati, "dataNascita", 10) ? giorno(dati, "dataNascita", "Data di nascita") : null,
    luogoNascita: campo(dati, "luogoNascita", 120),
    telefono: campo(dati, "telefono", 40),
    ambitoRegione: (REGIONI as readonly string[]).includes(regione) ? (regione as Regione) : null,
    validoFino: campo(dati, "validoFino", 10) ? giorno(dati, "validoFino", "Scadenza") : null,
  };
}

/** Link assoluto per scegliere la password. AULA_URL è l'indirizzo pubblico della piattaforma. */
async function linkInvito(utenteId: string, attore: string): Promise<string> {
  const token = await creaInvito(utenteId, attore, await getDb());
  const base = process.env.AULA_URL || (await headers()).get("origin") || "http://localhost:3000";
  return new URL(`/invito/${token}`, base).toString();
}

export async function nuovoUtente(_precedente: Esito, dati: FormData): Promise<Esito> {
  return tenta(async () => {
    const sessione = await richiediRuolo("amministratore");
    const ruolo = scelta(dati, "ruolo", RUOLI);
    const id = await creaUtente(ruolo, datiUtente(dati), sessione.id, await getDb());
    redirect(`/amministrazione/utenti/${id}?nuovo=1`);
  });
}

export async function modificaUtente(_precedente: Esito, dati: FormData): Promise<Esito> {
  return tenta(async () => {
    const sessione = await richiediRuolo("amministratore");
    await aggiornaUtente(campo(dati, "utenteId", 20), datiUtente(dati), sessione.id, await getDb());
    return { ok: "Dati salvati." };
  });
}

export async function invita(_precedente: Esito, dati: FormData): Promise<Esito> {
  return tenta(async () => {
    const sessione = await richiediRuolo("amministratore");
    const link = await linkInvito(campo(dati, "utenteId", 20), sessione.id);
    return { ok: "Link pronto: vale 72 ore e una volta sola. Mandalo alla persona con un canale sicuro. Non lo rivedrai.", link };
  });
}

export async function invitaPerEmail(_precedente: Esito, dati: FormData): Promise<Esito> {
  return tenta(async () => {
    const sessione = await richiediRuolo("amministratore");
    await mandaInvito(campo(dati, "utenteId", 20), sessione.id, await getDb());
    return { ok: "Link in partenza verso il suo indirizzo: vale 72 ore e una volta sola." };
  });
}

export async function cambiaStato(_precedente: Esito, dati: FormData): Promise<Esito> {
  return tenta(async () => {
    const sessione = await richiediRuolo("amministratore");
    const db = await getDb();
    const utente = await trovaUtente(campo(dati, "utenteId", 20), db);
    if (!utente) throw new ErroreUtente("Utente non trovato.");
    const stato = utente.stato === "attivo" ? "sospeso" : "attivo";
    await cambiaStatoUtente(utente.id, stato, sessione.id, db);
    return { ok: stato === "sospeso" ? "Account sospeso: le sue sessioni sono chiuse." : "Account riattivato." };
  });
}

export async function importa(_precedente: Esito, dati: FormData): Promise<Esito> {
  return tenta(async () => {
    const sessione = await richiediRuolo("amministratore");
    const file = dati.get("file");
    if (!(file instanceof File) || file.size === 0) throw new ErroreUtente("Scegli un file CSV.");
    if (file.size > 800_000) throw new ErroreUtente("File troppo grande: al massimo 800 KB.");
    const byte = await file.arrayBuffer();
    // Excel in italiano salva spesso in Windows-1252.
    let testo: string;
    try {
      testo = new TextDecoder("utf-8", { fatal: true }).decode(byte);
    } catch {
      testo = new TextDecoder("windows-1252").decode(byte);
    }
    let righe: Array<Record<string, string>>;
    try {
      righe = leggiCsv(testo);
    } catch (e) {
      throw new ErroreUtente(e instanceof Error ? e.message : "File non leggibile.");
    }
    if (righe.length === 0 || !("email" in righe[0]!)) throw new ErroreUtente('Nel file manca la colonna "email" o non ci sono righe.');
    const db = await getDb();
    const edizioneId = campo(dati, "edizioneId", 60) || null;
    if (edizioneId && (await db.query("SELECT 1 FROM edizioni WHERE id = $1", [edizioneId])).length === 0) throw new ErroreUtente("Edizione non trovata.");
    const esito = await importaAllievi(righe, edizioneId, sessione.id, db);
    const inviti = spunta(dati, "invita");
    const daInvitare = [...esito.creati, ...esito.ripresi];
    // Un link che non parte non deve fermare gli altri: l'elenco non si può importare due volte.
    const senzaLink: string[] = [];
    if (inviti) {
      for (const id of daInvitare) {
        try {
          await mandaInvito(id, sessione.id, db);
        } catch (e) {
          if (!(e instanceof ErroreUtente)) throw e;
          senzaLink.push(`${id} (${e.message})`);
        }
      }
    }
    const ripresi = esito.ripresi.length === 0 ? "" : ` Si erano registrati da soli senza confermare l'email: ${esito.ripresi.length}. Per entrare serve un nuovo link.`;
    const riepilogo = `Allievi creati: ${esito.creati.length}. Iscrizioni: ${esito.iscritti}.${ripresi}${inviti ? ` Link di accesso in partenza: ${daInvitare.length - senzaLink.length}.` : ""}`;
    const mancati = senzaLink.length === 0 ? "" : `Link non partiti, da mandare dalla pagina dell'utente: ${senzaLink.join(", ")}. `;
    if (esito.errori.length === 0) return mancati ? { ok: riepilogo, errore: mancati.trim() } : { ok: riepilogo };
    const elenco = esito.errori.slice(0, 15).map((e) => `Riga ${e.riga}: ${e.messaggio}`).join(" ");
    return { ok: riepilogo, errore: `${mancati}Righe non importate: ${esito.errori.length}. ${elenco}${esito.errori.length > 15 ? " …" : ""}` };
  });
}

export async function nuovaEdizione(_precedente: Esito, dati: FormData): Promise<Esito> {
  return tenta(async () => {
    const sessione = await richiediRuolo("amministratore");
    const id = await creaEdizione(
      {
        corsoId: obbligatorio(dati, "corsoId", "Corso", 60),
        docenteId: obbligatorio(dati, "docenteId", "Docente", 20),
        dataInizio: giorno(dati, "dataInizio", "Inizio"),
        dataFine: giorno(dati, "dataFine", "Fine"),
        stato: scelta(dati, "stato", ["pianificata", "attiva"]),
      },
      sessione.id,
      await getDb(),
    );
    redirect(`/edizioni/${id}/impostazioni`);
  });
}

export async function salvaEnte(_precedente: Esito, dati: FormData): Promise<Esito> {
  return tenta(async () => {
    const sessione = await richiediRuolo("amministratore");
    await salvaImpostazioni(
      {
        ente: {
          nome: obbligatorio(dati, "nome", "Nome dell'ente", 200), sede: campo(dati, "sede", 200), codiceFiscale: campo(dati, "codiceFiscale", 30),
          legaleRappresentante: campo(dati, "legaleRappresentante", 120), email: campo(dati, "email", 200), telefono: campo(dati, "telefono", 40),
        },
        // I browser inviano gli a capo come CRLF: normalizzati, per non creare una versione nuova senza modifiche.
        privacy: obbligatorio(dati, "privacy", "Informativa", 60_000).replace(/\r\n/g, "\n"),
        condizioni: obbligatorio(dati, "condizioni", "Condizioni", 60_000).replace(/\r\n/g, "\n"),
      },
      sessione.id,
      await getDb(),
    );
    return { ok: "Impostazioni salvate." };
  });
}

export async function salvaCatalogo(_precedente: Esito, dati: FormData): Promise<Esito> {
  return tenta(async () => {
    const sessione = await richiediRuolo("amministratore");
    const iban = campo(dati, "iban", 50).replace(/\s/g, "").toUpperCase();
    if (iban && !ibanValido(iban)) throw new ErroreUtente("IBAN non valido: controlla di averlo copiato per intero.");
    const intestatarioConto = campo(dati, "intestatarioConto", 200);
    if (iban && !intestatarioConto) throw new ErroreUtente("Scrivi a chi è intestato il conto.");
    await salvaVendite(
      {
        registrazioneAperta: spunta(dati, "registrazioneAperta"),
        intestatarioConto,
        iban,
        giorniPagamento: numero(dati, "giorniPagamento", "Giorni per pagare", 1, 60),
        notaPrezzi: campo(dati, "notaPrezzi", 300),
        condizioniVendita: obbligatorio(dati, "condizioniVendita", "Condizioni di vendita", 60_000).replace(/\r\n/g, "\n"),
        recesso: obbligatorio(dati, "recesso", "Informazioni sul recesso", 60_000).replace(/\r\n/g, "\n"),
      },
      sessione.id,
      await getDb(),
    );
    return { ok: "Catalogo e vendite salvati." };
  });
}

export async function avvisoPerTutti(_precedente: Esito, dati: FormData): Promise<Esito> {
  return tenta(async () => {
    const sessione = await richiediRuolo("amministratore");
    const db = await getDb();
    await db.query("INSERT INTO avvisi (titolo, testo, autore_id) VALUES ($1, $2, $3)", [
      obbligatorio(dati, "titolo", "Titolo", 200), obbligatorio(dati, "testo", "Testo"), sessione.id,
    ]);
    await registraAudit(db, sessione.id, "pubblica_avviso", { generale: true });
    return { ok: "Avviso pubblicato sul pannello di tutti." };
  });
}
