"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  annullaOrdine, apriPagamento, chiudiPagamento, chiudiProblema, confermaPagamento, controllaPagamento, creaOrdine, ErroreUtente, getDb, leggiImpostazioni, leggiOrdine, notifica, rimborsaOrdine,
  type Ordine,
} from "@/lib/dominio";
import { euro } from "@/lib/formato";
import { campo, numero, scelta, spunta, tenta, type Esito } from "@/lib/modulo";
import { richiediRuolo, type Sessione } from "@/lib/sessione";
import { configStripe, indirizzoPubblico, metodiPagamento, pagamentoSimulato } from "@/lib/vendite";

// --- Allievo -------------------------------------------------------------------------

export async function ordina(_precedente: Esito, dati: FormData): Promise<Esito> {
  return tenta(async () => {
    const sessione = await richiediRuolo("allievo");
    if (!spunta(dati, "accetto")) throw new ErroreUtente("Per ordinare devi accettare le condizioni di vendita.");
    const db = await getDb();
    const metodo = scelta(dati, "metodo", metodiPagamento((await leggiImpostazioni(db)).vendite));
    const id = await creaOrdine(
      campo(dati, "edizioneId", 60),
      sessione.id,
      {
        metodo,
        intestazione: {
          nome: campo(dati, "intestatario", 200), codiceFiscale: campo(dati, "codiceFiscale", 20), indirizzo: campo(dati, "indirizzo", 300), recapito: campo(dati, "recapito", 200),
        },
        importoVisto: numero(dati, "importoVisto", "Prezzo", 1, 9_999_999),
        condizioniViste: numero(dati, "condizioniViste", "Condizioni", 1, 1_000_000),
      },
      db,
    );
    // Anche il menu: con il primo ordine compare "I miei ordini".
    revalidatePath("/", "layout");
    redirect((metodo === "online" && (await paginaStripe(id))) || `/ordini/${id}`);
  });
}

/** Pagina di pagamento del nuovo ordine. Se Stripe non risponde l'ordine resta, con il pulsante per riprovare. */
async function paginaStripe(ordineId: string): Promise<string | null> {
  const stripe = configStripe();
  if (!stripe) return null;
  try {
    return await apriPagamento(ordineId, await indirizzoPubblico(), stripe, await getDb());
  } catch (errore) {
    if (errore instanceof ErroreUtente) return null;
    throw errore;
  }
}

async function ordineProprio(dati: FormData): Promise<{ sessione: Sessione; ordine: Ordine }> {
  const sessione = await richiediRuolo("allievo");
  const ordine = await leggiOrdine(campo(dati, "ordineId", 30), await getDb());
  if (!ordine || ordine.allievo_id !== sessione.id) throw new ErroreUtente("Ordine non trovato.");
  return { sessione, ordine };
}

export async function annullaMio(_precedente: Esito, dati: FormData): Promise<Esito> {
  return tenta(async () => {
    const { sessione, ordine } = await ordineProprio(dati);
    await chiudiPagamento(ordine.id, configStripe(), await getDb());
    await annullaOrdine(ordine.id, "Annullato dall'allievo", sessione.id, await getDb());
    return { ok: "Ordine annullato." };
  });
}

/** Apre la pagina di Stripe. */
export async function paga(_precedente: Esito, dati: FormData): Promise<Esito> {
  return tenta(async () => {
    const { ordine } = await ordineProprio(dati);
    const stripe = configStripe();
    if (!stripe) throw new ErroreUtente("Il pagamento online non è attivo: scrivi alla segreteria.");
    const pagina = await apriPagamento(ordine.id, await indirizzoPubblico(), stripe, await getDb());
    if (pagina) redirect(pagina);
    return { ok: "Il pagamento è già arrivato." };
  });
}

/** Pagamento simulato: nessun dato di pagamento, nessun addebito. Spento in produzione insieme all'accesso demo. */
export async function pagaSimulato(_precedente: Esito, dati: FormData): Promise<Esito> {
  return tenta(async () => {
    if (!pagamentoSimulato()) throw new ErroreUtente("Il pagamento simulato non è attivo.");
    const { ordine } = await ordineProprio(dati);
    if (ordine.metodo !== "online") throw new ErroreUtente("Questo ordine si paga con bonifico.");
    if (ordine.stato === "scaduto") throw new ErroreUtente("Il tempo per pagare è scaduto: fai un nuovo ordine.");
    if (campo(dati, "esito", 20) === "rifiutato") throw new ErroreUtente("Pagamento rifiutato (simulazione). L'ordine resta aperto: puoi riprovare.");
    await confermaPagamento(ordine.id, { riferimento: `SIMULATO-${randomUUID()}`, attore: "pagamento-simulato", importoCentesimi: ordine.importo_centesimi }, await getDb());
    return { ok: "Pagamento riuscito." };
  });
}

/** Avvisa la segreteria che il bonifico è partito. Non conferma nulla. */
export async function segnalaBonifico(_precedente: Esito, dati: FormData): Promise<Esito> {
  return tenta(async () => {
    const { sessione, ordine } = await ordineProprio(dati);
    if (ordine.metodo !== "bonifico" || ordine.stato !== "in_attesa") throw new ErroreUtente("Questo ordine non aspetta un bonifico.");
    const db = await getDb();
    const link = `/ordini/${ordine.id}`;
    const gia = await db.query("SELECT 1 FROM notifiche WHERE link = $1 AND titolo = 'Bonifico in arrivo' LIMIT 1", [link]);
    if (gia.length === 0) {
      const segreteria = await db.query<{ id: string }>("SELECT id FROM utenti WHERE ruolo = 'amministratore' AND stato = 'attivo'");
      await notifica(db, segreteria.map((u) => u.id), { titolo: "Bonifico in arrivo", testo: `${sessione.nome}: ${ordine.id}, ${euro(ordine.importo_centesimi)}`, link });
    }
    return { ok: "Segreteria avvisata. Riceverai una notifica appena il corso si apre." };
  });
}

// --- Amministratore --------------------------------------------------------------------

export async function registraIncasso(_precedente: Esito, dati: FormData): Promise<Esito> {
  return tenta(async () => {
    const sessione = await richiediRuolo("amministratore");
    const db = await getDb();
    const ordineId = campo(dati, "ordineId", 30);
    // Con la pagina di Stripe aperta l'allievo potrebbe pagare una seconda volta.
    if ((await leggiOrdine(ordineId, db))?.sessione_stripe) throw new ErroreUtente("Questo ordine si paga con Stripe: usa \"Controlla su Stripe\".");
    const nuovo = await confermaPagamento(ordineId, { riferimento: campo(dati, "riferimento", 200), attore: sessione.id }, db);
    return { ok: nuovo ? "Incasso registrato: l'allievo è iscritto e riceve una notifica." : "L'incasso era già registrato." };
  });
}

/** Chiede l'esito a Stripe: serve se la conferma non è arrivata, o dopo aver fatto posto nell'edizione. */
export async function controllaStripe(_precedente: Esito, dati: FormData): Promise<Esito> {
  return tenta(async () => {
    await richiediRuolo("amministratore");
    const stripe = configStripe();
    if (!stripe) throw new ErroreUtente("Stripe non è collegato.");
    const esito = await controllaPagamento(campo(dati, "ordineId", 30), stripe, await getDb());
    if (esito === "problema") throw new ErroreUtente("Il pagamento c'è, ma l'ordine non si può ancora confermare.");
    return { ok: esito === "non_pagato" ? "Su Stripe non risulta nessun pagamento." : "Pagamento registrato." };
  });
}

/** La segreteria ha restituito una somma arrivata su un ordine chiuso. */
export async function segnaRestituito(_precedente: Esito, dati: FormData): Promise<Esito> {
  return tenta(async () => {
    const sessione = await richiediRuolo("amministratore");
    if (!(await chiudiProblema(campo(dati, "ordineId", 30), sessione.id, await getDb()))) throw new ErroreUtente("Non c'è nulla da restituire per questo ordine.");
    return { ok: "Segnato come restituito." };
  });
}

export async function annulla(_precedente: Esito, dati: FormData): Promise<Esito> {
  return tenta(async () => {
    const sessione = await richiediRuolo("amministratore");
    const db = await getDb();
    const ordineId = campo(dati, "ordineId", 30);
    await chiudiPagamento(ordineId, configStripe(), db);
    await annullaOrdine(ordineId, campo(dati, "motivo", 500), sessione.id, db);
    return { ok: "Ordine annullato: l'allievo riceve una notifica." };
  });
}

export async function rimborsa(_precedente: Esito, dati: FormData): Promise<Esito> {
  return tenta(async () => {
    const sessione = await richiediRuolo("amministratore");
    const { iscrizioneTolta } = await rimborsaOrdine(campo(dati, "ordineId", 30), campo(dati, "motivo", 500), sessione.id, await getDb());
    return { ok: iscrizioneTolta ? "Rimborso registrato e iscrizione annullata." : "Rimborso registrato. L'iscrizione resta: l'allievo ha già frequentato e fa parte del registro." };
  });
}
