// Stripe è sostituito da una risposta finta: nessun test esce dalla macchina.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { creaDbDemo, type Db } from "../../db/src/client.ts";
import { creaEdizione } from "../src/didattica/edizioni.ts";
import { creaUtente } from "../src/identita/utenti.ts";
import { salvaIscrizioneOnline } from "../src/vendite/catalogo.ts";
import { annullaOrdine, creaOrdine, leggiOrdine } from "../src/vendite/ordini.ts";
import {
  apriPagamento, chiudiPagamento, chiudiProblema, controllaPagamento, firmaStripeValida, gestisciEventoStripe, leggiConfigStripe, type ConfigStripe, type SessioneStripe,
} from "../src/vendite/stripe.ts";

const ADMIN = "AMM-DEMO";
const BASE = "https://aula.example.test/";
// Valori finti, composti qui per non somigliare a chiavi vere nei controlli sui segreti.
const chiaveFinta = (tipo: "test" | "live") => ["sk", tipo, "finta"].join("_");
const SEGRETO = ["whsec", "finto"].join("_");
const config: ConfigStripe = { chiave: chiaveFinta("test"), segretoWebhook: SEGRETO, prova: true };

let db: Db;
before(async () => {
  db = await creaDbDemo();
});
after(() => db.chiudi());

/** Uno Stripe in miniatura: crea, legge e chiude le sessioni, con le chiavi di idempotenza. */
function stripeFinto() {
  const sessioni = new Map<string, SessioneStripe>();
  const perChiave = new Map<string, string>();
  const richieste: { metodo: string; percorso: string; corpo: URLSearchParams; intestazioni: Headers }[] = [];
  const codice = Math.random().toString(36).slice(2);
  const scarica = (async (url: string | URL | Request, opzioni?: RequestInit) => {
    const percorso = new URL(String(url)).pathname.replace("/v1", "");
    const intestazioni = new Headers(opzioni?.headers);
    const corpo = new URLSearchParams(String(opzioni?.body ?? ""));
    richieste.push({ metodo: opzioni?.method ?? "GET", percorso, corpo, intestazioni });
    if (percorso === "/checkout/sessions") {
      const chiave = intestazioni.get("idempotency-key")!;
      const id = perChiave.get(chiave) ?? `cs_${codice}_${sessioni.size + 1}`;
      perChiave.set(chiave, id);
      if (!sessioni.has(id)) {
        sessioni.set(id, {
          id, status: "open", payment_status: "unpaid", payment_intent: null,
          amount_total: Number(corpo.get("line_items[0][price_data][unit_amount]")), currency: corpo.get("line_items[0][price_data][currency]"), url: `https://checkout.stripe.com/c/pay/${id}`,
        });
      }
      return Response.json(sessioni.get(id));
    }
    const sessione = sessioni.get(percorso.split("/")[3]!)!;
    if (percorso.endsWith("/expire")) {
      if (sessione.status !== "open") return Response.json({ error: { type: "invalid_request_error" } }, { status: 400 });
      Object.assign(sessione, { status: "expired", url: null });
    }
    return Response.json(sessione);
  }) as typeof fetch;
  const paga = (id: string) => Object.assign(sessioni.get(id)!, { status: "complete", payment_status: "paid", payment_intent: `pi_${id}`, url: null });
  return { scarica, sessioni, richieste, paga };
}

async function edizione(posti: number | null = null): Promise<string> {
  const id = await creaEdizione({ corsoId: "CRS-DEMO-002", docenteId: "DOC-0002", dataInizio: "2026-01-01", dataFine: "2099-12-31", stato: "attiva" }, ADMIN, db);
  await salvaIscrizioneOnline(id, { iscrizione: "autonoma", prezzo_centesimi: 10_000, iva: "ordinaria", iscrizioni_dal: null, iscrizioni_al: null, posti_massimi: posti }, ADMIN, db);
  return id;
}
const ordina = async (nome: string, e?: string) => {
  const edizioneId = e ?? (await edizione());
  const allievoId = await creaUtente("allievo", { nome: `Stripe ${nome}`, email: `stripe.${nome}@example.test` }, ADMIN, db);
  const intestazione = { tipo: "azienda" as const, nome: "Prova Srl", codiceFiscale: "00000000000", indirizzo: "Via Inventata 1", cap: "00000", comune: "Città Inventata", provincia: "XX", recapito: "" };
  return { edizioneId, allievoId, id: await creaOrdine(edizioneId, allievoId, { metodo: "online", importoVisto: 10_000, condizioniViste: 1, intestazione }, db) };
};
const iscritto = async (o: { edizioneId: string; allievoId: string }) =>
  (await db.query("SELECT 1 FROM iscrizioni WHERE edizione_id = $1 AND allievo_id = $2", [o.edizioneId, o.allievoId])).length === 1;
const completata = (oggetto: unknown) => ({ type: "checkout.session.completed", data: { object: oggetto } });
const avvisi = async (id: string) => (await db.query("SELECT 1 FROM notifiche WHERE titolo = 'Pagamento da controllare' AND link = $1 AND utente_id = $2", [`/ordini/${id}`, ADMIN])).length;

test("chiavi: di prova solo nella demo, reali solo con un database vero", () => {
  const env = (tipo: "test" | "live", altro = {}) => ({ STRIPE_SECRET_KEY: chiaveFinta(tipo), STRIPE_WEBHOOK_SECRET: SEGRETO, ...altro });
  assert.equal(leggiConfigStripe(env("test"), true).config?.prova, true);
  assert.equal(leggiConfigStripe(env("test"), false).config, null);
  assert.equal(leggiConfigStripe(env("live", { DATABASE_URL: "postgres://localhost/x" }), false).config?.prova, false);
  assert.equal(leggiConfigStripe(env("live"), false).config, null);
  assert.equal(leggiConfigStripe(env("live", { DATABASE_URL: "postgres://localhost/x" }), true).config, null);
  assert.equal(leggiConfigStripe({}, true).config, null);
  assert.match(leggiConfigStripe({ STRIPE_SECRET_KEY: chiaveFinta("test") }, true).stato, /WEBHOOK/);
  assert.match(leggiConfigStripe({ STRIPE_SECRET_KEY: "pk_test_pubblica", STRIPE_WEBHOOK_SECRET: SEGRETO }, true).stato, /non è una chiave segreta/);
  assert.ok(!leggiConfigStripe(env("test"), false).stato.includes(chiaveFinta("test")), "la chiave non compare nei messaggi");
});

test("firma: valida solo con il segreto giusto, il corpo intatto e un istante recente", () => {
  const adesso = 1_800_000_000_000;
  const t = adesso / 1000;
  const firma = (corpo: string, istante = t, segreto = SEGRETO) => createHmac("sha256", segreto).update(`${istante}.${corpo}`).digest("hex");
  const valida = (intestazione: string | null, corpo = "{}") => firmaStripeValida(corpo, intestazione, SEGRETO, adesso);
  assert.equal(valida(`t=${t},v1=${firma("{}")}`), true);
  assert.equal(valida(`t=${t},v1=${"0".repeat(64)},v1=${firma("{}")},v0=abc`), true, "più firme durante il cambio del segreto");
  assert.equal(valida(`t=${t},v1=${firma("{}")}`, "{ }"), false);
  assert.equal(valida(`t=${t},v1=${firma("{}", t, "altro")}`), false);
  assert.equal(valida(`t=${t},v0=${firma("{}")}`), false, "v0 non vale");
  assert.equal(valida(`t=${t - 301},v1=${firma("{}", t - 301)}`), false, "troppo vecchia");
  for (const rotta of [null, "", "t=,v1=", `v1=${firma("{}")}`, `t=${t},v1=corta`]) assert.equal(valida(rotta), false);
});

test("pagina di pagamento: importo dell'ordine, scadenza insieme, una sola anche con due clic", async () => {
  const s = stripeFinto();
  const o = await ordina("apre");
  const [a, b] = await Promise.all([apriPagamento(o.id, BASE, config, db, s.scarica), apriPagamento(o.id, BASE, config, db, s.scarica)]);
  assert.equal(a, b);
  assert.equal(s.sessioni.size, 1);
  assert.equal(await apriPagamento(o.id, BASE, config, db, s.scarica), a, "riaprendo si ritrova la stessa pagina");

  const { corpo, intestazioni } = s.richieste[0]!;
  const ordine = (await leggiOrdine(o.id, db))!;
  assert.equal(corpo.get("line_items[0][price_data][unit_amount]"), "10000");
  assert.equal(corpo.get("line_items[0][price_data][currency]"), "eur");
  assert.equal(corpo.get("expires_at"), String(Math.floor(ordine.scade_il.getTime() / 1000)));
  assert.equal(corpo.get("success_url"), `https://aula.example.test/ordini/${o.id}/ritorno`);
  assert.equal(corpo.get("allowed_payment_method_types[0]"), "card");
  assert.equal(corpo.has("payment_method_types[0]"), false, "parametro rifiutato dalla versione fissata");
  assert.match(intestazioni.get("stripe-version")!, /^\d{4}-\d{2}-\d{2}\./);
  assert.equal(await iscritto(o), false);
});

test("pagina di pagamento: se restano pochi minuti l'ordine arriva al minimo di Stripe", async () => {
  const s = stripeFinto();
  const o = await ordina("tardi");
  await db.query("UPDATE ordini SET scade_il = now() + interval '5 minutes' WHERE id = $1", [o.id]);
  await apriPagamento(o.id, BASE, config, db, s.scarica);
  assert.ok(Number(s.richieste[0]!.corpo.get("expires_at")) - Date.now() / 1000 > 30 * 60);
});

test("conferma: iscrive una volta sola, anche se l'evento si ripete o arriva dopo il ritorno", async () => {
  const s = stripeFinto();
  const o = await ordina("paga");
  await apriPagamento(o.id, BASE, config, db, s.scarica);
  assert.equal(await controllaPagamento(o.id, config, db, s.scarica), "non_pagato", "tornare sulla pagina non basta");
  const id = (await leggiOrdine(o.id, db))!.sessione_stripe!;
  assert.equal(await gestisciEventoStripe(completata(s.sessioni.get(id)), db), "non_pagato");
  assert.equal(await iscritto(o), false);

  s.paga(id);
  assert.equal(await controllaPagamento(o.id, config, db, s.scarica), "pagato");
  assert.equal(await gestisciEventoStripe(completata(s.sessioni.get(id)), db), "gia");
  const ordine = (await leggiOrdine(o.id, db))!;
  assert.deepEqual([ordine.stato, ordine.riferimento, await iscritto(o)], ["pagato", `pi_${id}`, true]);
});

test("eventi estranei: ignorati", async () => {
  assert.equal(await gestisciEventoStripe(completata({ id: "cs_di_un_altro_sito", payment_status: "paid", amount_total: 1, currency: "eur" }), db), "ignoto");
  for (const evento of [null, {}, { type: "customer.created", data: { object: {} } }, { type: "charge.refunded", data: { object: { refunded: true, payment_intent: "pi_altro" } } }]) {
    assert.equal(await gestisciEventoStripe(evento, db), "ignoto");
  }
});

test("importo o valuta diversi: nessuna iscrizione, la segreteria riceve un solo avviso", async () => {
  for (const [nome, errato] of [["poco", { amount_total: 1 }], ["valuta", { currency: "usd" }]] as const) {
    const s = stripeFinto();
    const o = await ordina(nome);
    await apriPagamento(o.id, BASE, config, db, s.scarica);
    const pagata = { ...s.paga((await leggiOrdine(o.id, db))!.sessione_stripe!), ...errato };
    assert.equal(await gestisciEventoStripe(completata(pagata), db), "problema");
    await gestisciEventoStripe(completata(pagata), db);
    assert.deepEqual([await iscritto(o), await avvisi(o.id)], [false, 1]);
  }
});

test("rimborso su Stripe: totale chiude l'ordine e toglie l'iscrizione, parziale no", async () => {
  const s = stripeFinto();
  const o = await ordina("rimborso");
  await apriPagamento(o.id, BASE, config, db, s.scarica);
  const pagata = s.paga((await leggiOrdine(o.id, db))!.sessione_stripe!);
  await gestisciEventoStripe(completata(pagata), db);
  const rimborso = (refunded: boolean) => ({ type: "charge.refunded", data: { object: { refunded, payment_intent: pagata.payment_intent } } });
  assert.equal(await gestisciEventoStripe(rimborso(false), db), "ignoto");
  assert.equal(await iscritto(o), true);
  assert.equal(await gestisciEventoStripe(rimborso(true), db), "rimborsato");
  assert.deepEqual([(await leggiOrdine(o.id, db))!.stato, await iscritto(o)], ["rimborsato", false]);
  assert.equal(await gestisciEventoStripe(rimborso(true), db), "gia");
  assert.equal(await gestisciEventoStripe(completata(pagata), db), "gia", "una conferma ripetuta dopo il rimborso non riapre nulla");
  assert.deepEqual([await iscritto(o), await avvisi(o.id)], [false, 0]);
});

test("annullare: prima si chiude la pagina; se il pagamento è già arrivato vince lui", async () => {
  const s = stripeFinto();
  const [o, p] = [await ordina("annulla"), await ordina("annulla.tardi")];
  for (const x of [o, p]) await apriPagamento(x.id, BASE, config, db, s.scarica);
  const id = (await leggiOrdine(o.id, db))!.sessione_stripe!;
  await assert.rejects(chiudiPagamento(o.id, null, db), /ancora aperta/);
  await chiudiPagamento(o.id, config, db, s.scarica);
  assert.equal(s.sessioni.get(id)!.status, "expired");
  await annullaOrdine(o.id, "", o.allievoId, db);

  s.paga((await leggiOrdine(p.id, db))!.sessione_stripe!);
  await assert.rejects(chiudiPagamento(p.id, config, db, s.scarica), /già arrivato/);
  assert.deepEqual([(await leggiOrdine(p.id, db))!.stato, await iscritto(p)], ["pagato", true]);
});

test("ordine annullato mentre Stripe risponde: la pagina non resta pagabile", async () => {
  const s = stripeFinto();
  const o = await ordina("corsa");
  const lenta = (async (url, opzioni) => {
    const risposta = await s.scarica(url, opzioni);
    if (new URL(String(url)).pathname === "/v1/checkout/sessions") await annullaOrdine(o.id, "", o.allievoId, db);
    return risposta;
  }) as typeof fetch;
  await assert.rejects(apriPagamento(o.id, BASE, config, db, lenta), /cambiato nel frattempo/);
  assert.deepEqual([...s.sessioni.values()].map((x) => x.status), ["expired"]);
});

test("pagato a posti finiti: si segnala, poi si iscrive facendo posto o si chiude restituendo", async () => {
  const s = stripeFinto();
  const e = await edizione(1);
  const o = await ordina("senza.posto", e);
  await apriPagamento(o.id, BASE, config, db, s.scarica);
  await db.query("UPDATE ordini SET scade_il = now() - interval '1 minute' WHERE id = $1", [o.id]);
  await ordina("ultimo.posto", e);
  s.paga((await leggiOrdine(o.id, db))!.sessione_stripe!);
  assert.equal(await controllaPagamento(o.id, config, db, s.scarica), "problema");
  assert.match((await leggiOrdine(o.id, db))!.problema_pagamento!, /posti sono finiti/);
  assert.deepEqual([await iscritto(o), await avvisi(o.id)], [false, 1]);

  await db.query("UPDATE edizioni SET posti_massimi = 5 WHERE id = $1", [e]);
  assert.equal(await controllaPagamento(o.id, config, db, s.scarica), "pagato");
  assert.deepEqual([(await leggiOrdine(o.id, db))!.problema_pagamento, await iscritto(o)], [null, true]);
  assert.equal(await chiudiProblema(o.id, ADMIN, db), false, "un ordine pagato non si chiude così");
});

test("Stripe non risponde o rifiuta: messaggio chiaro, l'ordine resta aperto", async () => {
  const o = await ordina("guasto");
  const silenzio = console.error;
  console.error = () => {};
  try {
    await assert.rejects(apriPagamento(o.id, BASE, config, db, (() => Promise.reject(new Error("rete"))) as typeof fetch), /non risponde/);
    await assert.rejects(apriPagamento(o.id, BASE, config, db, (async () => Response.json({ error: { type: "api_error" } }, { status: 500 })) as typeof fetch), /non è disponibile/);
  } finally {
    console.error = silenzio;
  }
  assert.equal((await leggiOrdine(o.id, db))!.stato, "in_attesa");
});
