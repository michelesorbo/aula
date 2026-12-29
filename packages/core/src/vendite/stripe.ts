// Pagamento online con Stripe Checkout: la carta si scrive sulla pagina di Stripe,
// mai in Aula. Qui si apre la pagina, si chiede a Stripe com'è andata e si leggono
// le sue conferme firmate (webhook).
//
// Un ordine si conferma solo con dati che arrivano da Stripe: evento con firma
// valida, o risposta alla nostra chiamata. Mai perché qualcuno apre la pagina di ritorno.
// I rimborsi si fanno su Stripe: Aula li registra quando riceve `charge.refunded`.
//
// https://docs.stripe.com/api/checkout/sessions e https://docs.stripe.com/webhooks
import { createHmac, timingSafeEqual } from "node:crypto";
import type { Db } from "../../../db/src/client.ts";
import { ErroreUtente } from "../identita/utenti.ts";
import { notifica, registraAudit } from "../registro.ts";
import { confermaPagamento, leggiOrdine, rimborsaOrdine, type Ordine } from "./ordini.ts";

/** Fissata: i nomi dei parametri cambiano da una versione all'altra. */
const VERSIONE_API = "2026-11-18.endive";
const API = "https://api.stripe.com/v1";
/** Stripe accetta scadenze da 30 minuti in su: un margine per gli orologi non allineati. */
const MINUTI_MINIMI = 32;
const TOLLERANZA_SECONDI = 300;

// --- Configurazione --------------------------------------------------------------------

export type ConfigStripe = { chiave: string; segretoWebhook: string; prova: boolean };

/**
 * Legge le chiavi e controlla che siano adatte all'installazione:
 * - di prova solo con l'accesso demo: altrove chiunque pagherebbe con una carta finta;
 * - reali solo con un database vero e senza accesso demo.
 * `stato` spiega alla segreteria perché il pagamento è attivo o no.
 */
export function leggiConfigStripe(env: Record<string, string | undefined>, demo: boolean): { config: ConfigStripe | null; stato: string } {
  const chiave = env.STRIPE_SECRET_KEY?.trim() ?? "";
  const segretoWebhook = env.STRIPE_WEBHOOK_SECRET?.trim() ?? "";
  if (!chiave && !segretoWebhook) return { config: null, stato: "Stripe non è collegato." };
  const tipo = /^(?:sk|rk)_(test|live)_\w+$/.exec(chiave)?.[1];
  if (!tipo) return { config: null, stato: "Stripe non è attivo: STRIPE_SECRET_KEY manca o non è una chiave segreta." };
  if (!segretoWebhook.startsWith("whsec_")) return { config: null, stato: "Stripe non è attivo: STRIPE_WEBHOOK_SECRET manca o non è valido." };
  if (tipo === "test" && !demo) return { config: null, stato: "Stripe non è attivo: la chiave è di prova e qui servono incassi veri." };
  if (tipo === "live" && (demo || !env.DATABASE_URL)) return { config: null, stato: "Stripe non è attivo: la chiave è reale e questa è un'installazione di prova." };
  return { config: { chiave, segretoWebhook, prova: tipo === "test" }, stato: tipo === "test" ? "Stripe è attivo in prova: nessun addebito." : "Stripe è attivo." };
}

// --- Chiamate --------------------------------------------------------------------------

/** Solo i campi usati da Aula. */
export type SessioneStripe = {
  id: string;
  status: "open" | "complete" | "expired" | null;
  payment_status: "paid" | "unpaid" | "no_payment_required";
  payment_intent: string | null;
  amount_total: number | null;
  currency: string | null;
  url: string | null;
};

type Chiamata = { parametri?: Record<string, string>; idempotenza?: string };

async function chiama(config: ConfigStripe, metodo: "GET" | "POST", percorso: string, { parametri, idempotenza }: Chiamata, scarica: typeof fetch): Promise<SessioneStripe> {
  let risposta: Response;
  try {
    risposta = await scarica(`${API}${percorso}`, {
      method: metodo,
      headers: {
        Authorization: `Bearer ${config.chiave}`,
        "Stripe-Version": VERSIONE_API,
        ...(idempotenza && { "Idempotency-Key": idempotenza }),
      },
      ...(parametri && { body: new URLSearchParams(parametri) }),
      signal: AbortSignal.timeout(15_000),
    });
  } catch (errore) {
    console.error("[stripe] nessuna risposta:", errore instanceof Error ? errore.message : "errore di rete");
    throw new ErroreUtente("Il servizio di pagamento non risponde: riprova tra qualche minuto.");
  }
  if (!risposta.ok) {
    // Il messaggio di Stripe resta nei log: può citare parti della richiesta.
    const corpo = (await risposta.json().catch(() => null)) as { error?: { type?: string; code?: string; message?: string } } | null;
    console.error(`[stripe] ${metodo} ${percorso}: HTTP ${risposta.status}`, risposta.headers.get("request-id") ?? "", corpo?.error?.type ?? "", corpo?.error?.code ?? "", corpo?.error?.message ?? "");
    throw new ErroreUtente("Il pagamento online non è disponibile in questo momento: riprova più tardi o scrivi alla segreteria.");
  }
  return (await risposta.json()) as SessioneStripe;
}

const leggiSessione = (id: string, config: ConfigStripe, scarica: typeof fetch) => chiama(config, "GET", `/checkout/sessions/${encodeURIComponent(id)}`, {}, scarica);
const chiudiSessione = (id: string, config: ConfigStripe, scarica: typeof fetch) => chiama(config, "POST", `/checkout/sessions/${encodeURIComponent(id)}/expire`, {}, scarica);

// --- Pagamento di un ordine --------------------------------------------------------------

async function ordineOnline(ordineId: string, db: Db): Promise<Ordine> {
  const ordine = await leggiOrdine(ordineId, db);
  if (!ordine) throw new ErroreUtente("Ordine non trovato.");
  if (ordine.metodo !== "online") throw new ErroreUtente("Questo ordine si paga con bonifico.");
  return ordine;
}

/**
 * Indirizzo della pagina di pagamento. Ogni ordine ne ha una sola, riusata finché è
 * aperta e chiusa insieme al termine dell'ordine: così non si paga due volte.
 * Nullo se nel frattempo risulta già pagata.
 */
export async function apriPagamento(ordineId: string, base: string, config: ConfigStripe, db: Db, scarica: typeof fetch = fetch): Promise<string | null> {
  let ordine = await ordineOnline(ordineId, db);
  if (ordine.stato !== "in_attesa") throw new ErroreUtente(ordine.stato === "scaduto" ? "Il tempo per pagare è scaduto: fai un nuovo ordine." : `L'ordine è già ${ordine.stato}.`);

  if (ordine.sessione_stripe) {
    const sessione = await leggiSessione(ordine.sessione_stripe, config, scarica);
    if (sessione.status === "open" && sessione.url) return sessione.url;
    if (sessione.status === "complete") {
      await applicaSessione(sessione, db);
      return null;
    }
    throw new ErroreUtente("La pagina di pagamento è scaduta: annulla l'ordine e fanne uno nuovo.");
  }

  // Se Stripe non rispondeva quando è nato l'ordine, può mancare il tempo minimo.
  await db.query(
    `UPDATE ordini SET scade_il = now() + make_interval(mins => $2)
      WHERE id = $1 AND stato = 'in_attesa' AND sessione_stripe IS NULL AND scade_il BETWEEN now() AND now() + make_interval(mins => $3)`,
    [ordineId, MINUTI_MINIMI + 3, MINUTI_MINIMI],
  );
  ordine = await ordineOnline(ordineId, db);
  const scadenza = Math.floor(ordine.scade_il.getTime() / 1000);
  const pagina = `${base.replace(/\/+$/, "")}/ordini/${ordine.id}`;
  const sessione = await chiama(
    config,
    "POST",
    "/checkout/sessions",
    {
      // Due clic insieme inviano la stessa richiesta e ricevono la stessa pagina.
      idempotenza: `aula-${ordine.id}-${scadenza}`,
      parametri: {
        mode: "payment",
        locale: "it",
        // Solo carte: la conferma è immediata. Altri metodi arrivano dopo giorni, a posto già liberato.
        "allowed_payment_method_types[0]": "card",
        "line_items[0][quantity]": "1",
        "line_items[0][price_data][currency]": "eur",
        "line_items[0][price_data][unit_amount]": String(ordine.importo_centesimi),
        "line_items[0][price_data][product_data][name]": ordine.dati.corso.slice(0, 250),
        client_reference_id: ordine.id,
        "metadata[ordine]": ordine.id,
        "payment_intent_data[description]": `Aula, ordine ${ordine.id}`,
        "payment_intent_data[metadata][ordine]": ordine.id,
        customer_email: ordine.email,
        expires_at: String(scadenza),
        success_url: `${pagina}/ritorno`,
        cancel_url: pagina,
      },
    },
    scarica,
  );
  const salvata = await db.query(
    "UPDATE ordini SET sessione_stripe = $2 WHERE id = $1 AND stato = 'in_attesa' AND (sessione_stripe IS NULL OR sessione_stripe = $2) RETURNING id",
    [ordine.id, sessione.id],
  );
  if (salvata.length === 0 || !sessione.url) {
    // Ordine chiuso mentre Stripe rispondeva: la pagina non deve restare pagabile.
    if (sessione.status === "open") await chiudiSessione(sessione.id, config, scarica);
    throw new ErroreUtente("L'ordine è cambiato nel frattempo: ricarica la pagina.");
  }
  return sessione.url;
}

/** `gia`: niente da fare. `problema`: soldi arrivati su un ordine che non si può confermare. */
export type EsitoPagamento = "pagato" | "rimborsato" | "gia" | "non_pagato" | "problema" | "ignoto";

/** Chiede a Stripe se l'ordine è stato pagato e lo registra. */
export async function controllaPagamento(ordineId: string, config: ConfigStripe, db: Db, scarica: typeof fetch = fetch): Promise<EsitoPagamento> {
  const { sessione_stripe } = await ordineOnline(ordineId, db);
  return sessione_stripe ? applicaSessione(await leggiSessione(sessione_stripe, config, scarica), db) : "non_pagato";
}

/**
 * Da chiamare prima di annullare un ordine: chiude la pagina di pagamento. Se i soldi
 * sono già arrivati conferma l'ordine e lo dice, invece di lasciarlo annullare.
 */
export async function chiudiPagamento(ordineId: string, config: ConfigStripe | null, db: Db, scarica: typeof fetch = fetch): Promise<void> {
  const ordine = await leggiOrdine(ordineId, db);
  if (!ordine?.sessione_stripe || (ordine.stato !== "in_attesa" && ordine.stato !== "scaduto")) return;
  if (!config) {
    if (ordine.stato === "scaduto") return;
    throw new ErroreUtente("La pagina di pagamento è ancora aperta e Stripe non è collegato: aspetta che l'ordine scada.");
  }
  let sessione = await leggiSessione(ordine.sessione_stripe, config, scarica);
  if (sessione.status === "open") {
    try {
      sessione = await chiudiSessione(sessione.id, config, scarica);
    } catch {
      // Pagata proprio adesso? Decide la lettura qui sotto.
      sessione = await leggiSessione(sessione.id, config, scarica);
    }
  }
  if (sessione.status === "expired") return;
  if (sessione.status === "complete" && (await applicaSessione(sessione, db)) === "problema") return;
  throw new ErroreUtente(sessione.payment_status === "paid" ? "Il pagamento è già arrivato: l'ordine risulta pagato." : "Il pagamento è in corso: riprova tra qualche minuto.");
}

// --- Conferme --------------------------------------------------------------------------

async function applicaSessione(sessione: SessioneStripe, db: Db): Promise<EsitoPagamento> {
  const [riga] = await db.query<{ id: string }>("SELECT id FROM ordini WHERE sessione_stripe = $1", [sessione.id]);
  const ordine = riga && (await leggiOrdine(riga.id, db));
  // Lo stesso conto Stripe può servire altri siti: gli altri pagamenti non ci riguardano.
  if (!ordine) return "ignoto";
  if (sessione.payment_status !== "paid") return "non_pagato";
  const riferimento = sessione.payment_intent ?? sessione.id;
  // Stripe ripete gli eventi, anche dopo un rimborso.
  if (ordine.riferimento === riferimento && ordine.stato !== "in_attesa" && ordine.stato !== "scaduto") return "gia";
  if (sessione.currency !== "eur" || sessione.amount_total === null) {
    await segnalaProblema(ordine, riferimento, "L'importo pagato non corrisponde a quello dell'ordine.", db);
    return "problema";
  }
  try {
    return (await confermaPagamento(ordine.id, { riferimento, attore: "stripe", importoCentesimi: sessione.amount_total }, db)) ? "pagato" : "gia";
  } catch (errore) {
    if (!(errore instanceof ErroreUtente)) throw errore;
    await segnalaProblema(ordine, riferimento, errore.message, db);
    return "problema";
  }
}

async function segnalaProblema(ordine: Ordine, riferimento: string, motivo: string, db: Db): Promise<void> {
  await db.transazione(async (tx) => {
    const nuovo = await tx.query(
      "UPDATE ordini SET problema_pagamento = $2, riferimento = $3 WHERE id = $1 AND problema_pagamento IS DISTINCT FROM $2 RETURNING id",
      [ordine.id, motivo, riferimento],
    );
    if (nuovo.length === 0) return;
    const segreteria = await tx.query<{ id: string }>("SELECT id FROM utenti WHERE ruolo = 'amministratore' AND stato = 'attivo'");
    await notifica(tx, segreteria.map((u) => u.id), { titolo: "Pagamento da controllare", testo: `${ordine.id}: ${motivo}`, link: `/ordini/${ordine.id}` });
    await registraAudit(tx, "stripe", "problema_pagamento", { ordineId: ordine.id, riferimento, motivo });
  });
}

/** Somma restituita su un ordine mai confermato: l'ordine si chiude e non c'è più nulla da controllare. */
export async function chiudiProblema(ordineId: string, attore: string, db: Db): Promise<boolean> {
  return db.transazione(async (tx) => {
    const chiuso = await tx.query(
      `UPDATE ordini SET problema_pagamento = NULL, stato = 'annullato', chiuso_il = coalesce(chiuso_il, now()),
              motivo_chiusura = coalesce(motivo_chiusura, 'Pagamento restituito')
        WHERE id = $1 AND problema_pagamento IS NOT NULL AND stato IN ('in_attesa', 'annullato') RETURNING id`,
      [ordineId],
    );
    if (chiuso.length > 0) await registraAudit(tx, attore, "pagamento_restituito", { ordineId });
    return chiuso.length > 0;
  });
}

async function applicaRimborso(pagamento: string, db: Db): Promise<EsitoPagamento> {
  const [ordine] = await db.query<{ id: string; stato: string }>("SELECT id, stato FROM ordini WHERE metodo = 'online' AND riferimento = $1", [pagamento]);
  if (!ordine) return "ignoto";
  if (ordine.stato !== "pagato") {
    await chiudiProblema(ordine.id, "stripe", db);
    return "gia";
  }
  try {
    await rimborsaOrdine(ordine.id, "Rimborso eseguito su Stripe", "stripe", db);
    return "rimborsato";
  } catch (errore) {
    if (errore instanceof ErroreUtente) return "gia";
    throw errore;
  }
}

/** Controlla `Stripe-Signature`: HMAC-SHA256 di "istante.corpo", recente. Il corpo va passato com'è arrivato. */
export function firmaStripeValida(corpo: string, intestazione: string | null, segreto: string, adesso = Date.now()): boolean {
  const parti = (intestazione ?? "").split(",").map((p) => p.trim().split("=", 2) as [string, string?]);
  const istante = parti.find(([nome]) => nome === "t")?.[1] ?? "";
  if (!/^\d{1,12}$/.test(istante) || Math.abs(adesso / 1000 - Number(istante)) > TOLLERANZA_SECONDI) return false;
  const attesa = createHmac("sha256", segreto).update(`${istante}.${corpo}`).digest();
  // Durante il cambio del segreto Stripe manda più firme v1: ne basta una.
  return parti.some(([nome, valore]) => {
    if (nome !== "v1" || !/^[0-9a-f]{64}$/.test(valore ?? "")) return false;
    return timingSafeEqual(Buffer.from(valore!, "hex"), attesa);
  });
}

/** Evento già verificato con `firmaStripeValida`. Ripeterlo non ha effetto. */
export async function gestisciEventoStripe(evento: unknown, db: Db): Promise<EsitoPagamento> {
  const { type, data } = (evento ?? {}) as { type?: unknown; data?: { object?: Record<string, unknown> } };
  const oggetto = data?.object;
  if (!oggetto) return "ignoto";
  if (type === "checkout.session.completed" || type === "checkout.session.async_payment_succeeded") return applicaSessione(oggetto as SessioneStripe, db);
  // Arriva anche per i rimborsi parziali: quelli non chiudono l'ordine.
  if (type === "charge.refunded" && oggetto.refunded === true && typeof oggetto.payment_intent === "string") return applicaRimborso(oggetto.payment_intent, db);
  return "ignoto";
}
