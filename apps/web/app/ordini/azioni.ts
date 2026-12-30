"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  annullaOrdine, apriPagamento, chiudiPagamento, chiudiProblema, confermaPagamento, controllaPagamento, creaOrdine, ErroreUtente, getDb, leggiImpostazioni, leggiImporto, leggiOrdine, notifica, recediOrdine, recessoValido, registraDocumento,
  respingiRecesso, rimborsaOrdine,
  type Ordine, type TipoCliente,
} from "@/lib/dominio";
import { dataIso, euro, istanteItaliano } from "@/lib/formato";
import { campo, giorno, numero, obbligatorio, scelta, spunta, tenta, type Esito } from "@/lib/modulo";
import { richiediRuolo, type Sessione } from "@/lib/sessione";
import { configStripe, indirizzoPubblico, metodiPagamento, pagamentoSimulato } from "@/lib/vendite";

// --- Allievo -------------------------------------------------------------------------

export async function ordina(_precedente: Esito, dati: FormData): Promise<Esito> {
  return tenta(async () => {
    const sessione = await richiediRuolo("allievo");
    if (!spunta(dati, "accetto")) throw new ErroreUtente("Per ordinare devi accettare le condizioni di vendita.");
    const db = await getDb();
    const metodo = scelta(dati, "metodo", metodiPagamento(await leggiImpostazioni(db)));
    const id = await creaOrdine(
      campo(dati, "edizioneId", 60),
      sessione.id,
      {
        metodo,
        intestazione: {
          tipo: scelta<TipoCliente>(dati, "tipoCliente", ["persona", "azienda"]),
          nome: campo(dati, "intestatario", 200), codiceFiscale: campo(dati, "codiceFiscale", 20), partitaIva: campo(dati, "partitaIva", 20),
          indirizzo: campo(dati, "indirizzo", 200), cap: campo(dati, "cap", 10), comune: campo(dati, "comune", 100), provincia: campo(dati, "provincia", 5),
          recapito: campo(dati, "recapito", 200),
        },
        importoVisto: numero(dati, "importoVisto", "Prezzo", 1, 9_999_999),
        condizioniViste: numero(dati, "condizioniViste", "Condizioni", 1, 1_000_000),
        recessoVisto: numero(dati, "recessoVisto", "Recesso", 1, 1_000_000),
        avvioAnticipato: spunta(dati, "avvioAnticipato"),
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

/** "Conferma recesso": secondo passo della funzione online. La ricevuta è nella pagina dell'ordine e, se la posta è attiva, per email. */
export async function recedi(_precedente: Esito, dati: FormData): Promise<Esito> {
  return tenta(async () => {
    const { sessione, ordine } = await ordineProprio(dati);
    const db = await getDb();
    // Una pagina di pagamento rimasta aperta non deve incassare dopo il recesso.
    if (ordine.stato !== "pagato") await chiudiPagamento(ordine.id, configStripe(), db);
    await recediOrdine(ordine.id, { nome: obbligatorio(dati, "nome", "Nome e cognome", 200), canale: "online" }, sessione.id, db);
    revalidatePath("/", "layout");
    redirect(`/ordini/${ordine.id}`);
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
    const db = await getDb();
    const ordineId = campo(dati, "ordineId", 30);
    const ordine = await leggiOrdine(ordineId, db);
    const somma = campo(dati, "somma", 20);
    const { iscrizioneTolta } = await rimborsaOrdine(ordineId, campo(dati, "motivo", 500), sessione.id, db, somma ? leggiImporto(somma) : undefined);
    if (ordine && recessoValido(ordine)) return { ok: "Rimborso registrato: l'allievo riceve una notifica." };
    return { ok: iscrizioneTolta ? "Rimborso registrato e iscrizione annullata." : "Rimborso registrato. L'iscrizione resta: l'allievo ha già frequentato e fa parte del registro." };
  });
}

/** Recesso arrivato alla segreteria per email, lettera o a voce: vale come quello online. */
export async function registraRecesso(_precedente: Esito, dati: FormData): Promise<Esito> {
  return tenta(async () => {
    const sessione = await richiediRuolo("amministratore");
    const db = await getDb();
    const ordineId = campo(dati, "ordineId", 30);
    const ricevuto = giorno(dati, "ricevutoIl", "Ricevuto il");
    const adesso = new Date();
    const ordine = await leggiOrdine(ordineId, db);
    if (ordine && ordine.stato !== "pagato") await chiudiPagamento(ordineId, configStripe(), db);
    // Di un giorno passato l'ora non si conosce: conta fino a mezzanotte.
    const quando = ricevuto === dataIso(adesso) ? adesso : istanteItaliano(ricevuto, "23:59");
    const { daRimborsare } = await recediOrdine(ordineId, { nome: obbligatorio(dati, "nome", "Nome e cognome", 200), canale: "segreteria", ricevutoIl: quando }, sessione.id, db);
    return { ok: daRimborsare ? "Recesso registrato: il corso è chiuso, ora va restituita la somma." : "Recesso registrato: l'ordine è annullato." };
  });
}

export async function respingi(_precedente: Esito, dati: FormData): Promise<Esito> {
  return tenta(async () => {
    const sessione = await richiediRuolo("amministratore");
    await respingiRecesso(campo(dati, "ordineId", 30), campo(dati, "motivo", 500), sessione.id, await getDb());
    return { ok: "Recesso non accolto: il corso è di nuovo aperto e l'allievo riceve una notifica." };
  });
}

/** Estremi della fattura o della nota di credito, emesse con il programma di fatturazione. */
export async function annotaDocumento(_precedente: Esito, dati: FormData): Promise<Esito> {
  return tenta(async () => {
    const sessione = await richiediRuolo("amministratore");
    const tipo = scelta(dati, "tipo", ["fattura", "nota_credito"]);
    const documento = campo(dati, "numero", 50);
    const estremi = documento ? { numero: documento, data: giorno(dati, "data", "Data") } : { esclusa: campo(dati, "esclusa", 300) };
    await registraDocumento(campo(dati, "ordineId", 30), tipo, estremi, sessione.id, await getDb());
    return { ok: "Salvato." };
  });
}
