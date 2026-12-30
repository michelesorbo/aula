import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { creaDbDemo, type Db } from "../../db/src/client.ts";
import { aggiornaEdizione, annullaIscrizione, creaEdizione, iscrivi } from "../src/didattica/edizioni.ts";
import { autentica, creaUtente, registraAllievo } from "../src/identita/utenti.ts";
import { consensiMancanti, leggiImpostazioni, salvaVendite } from "../src/registro.ts";
import { catalogo, iscrivitiDaSolo, leggiImporto, leggiOfferta, salvaIscrizioneOnline } from "../src/vendite/catalogo.ts";
import {
  annullaOrdine, confermaPagamento, creaOrdine, elencoOrdini, ibanValido, leggiOrdine, rimborsaOrdine, type RichiestaOrdine,
} from "../src/vendite/ordini.ts";

const ADMIN = "AMM-DEMO";
let db: Db;
before(async () => {
  db = await creaDbDemo();
});
after(() => db.chiudi());

const allievo = (n: string) => creaUtente("allievo", { nome: `Prova ${n}`, email: `prova.${n}@example.test` }, ADMIN, db);
const SEDE = { indirizzo: "Via Inventata 1", cap: "00000", comune: "Città Inventata", provincia: "xx", recapito: "" };
const richiesta = (extra: Partial<RichiestaOrdine> = {}): RichiestaOrdine => ({
  metodo: "bonifico", importoVisto: 10_000, condizioniViste: 1,
  intestazione: { tipo: "azienda", nome: "Prova Srl", codiceFiscale: "", partitaIva: "00000000000", ...SEDE }, ...extra,
});
/** Edizione in corso e aperta alle iscrizioni autonome. */
async function edizione(dati: Partial<{ prezzo: number; posti: number; dal: string; al: string; iscrizione: "autonoma" | "segreteria" }> = {}): Promise<string> {
  const id = await creaEdizione({ corsoId: "CRS-DEMO-002", docenteId: "DOC-0002", dataInizio: "2026-01-01", dataFine: "2099-12-31", stato: "attiva" }, ADMIN, db);
  await salvaIscrizioneOnline(
    id,
    { iscrizione: dati.iscrizione ?? "autonoma", prezzo_centesimi: dati.prezzo ?? 10_000, iva: "ordinaria", iscrizioni_dal: dati.dal ?? null, iscrizioni_al: dati.al ?? null, posti_massimi: dati.posti ?? null },
    ADMIN, db,
  );
  return id;
}
const iscritto = async (e: string, a: string) =>
  (await db.query<{ origine: string }>("SELECT origine FROM iscrizioni WHERE edizione_id = $1 AND allievo_id = $2", [e, a]))[0]?.origine ?? null;
const faiScadere = (ordine: string) => db.query("UPDATE ordini SET scade_il = now() - interval '1 minute' WHERE id = $1", [ordine]);

test("importi e IBAN: formati ammessi, niente ambiguità sulle migliaia", () => {
  assert.deepEqual(["", "0", "49", "49,5", "49.50", "€ 1290,00"].map(leggiImporto), [0, 0, 4900, 4950, 4950, 129_000]);
  for (const errato of ["1.290", "1.290,00", "-5", "dieci", "1,234"]) assert.throws(() => leggiImporto(errato), /Prezzo non valido/, errato);
  assert.equal(ibanValido("GB82 WEST 1234 5698 7654 32"), true); // esempio pubblico dello standard
  assert.equal(ibanValido("GB83 WEST 1234 5698 7654 32"), false);
  assert.equal(ibanValido("IT30L0000000000000000000000"), true);
  assert.equal(ibanValido("IT30L00000000000000000000"), false);
});

test("catalogo: solo edizioni autonome, pubblicate e nel periodo", async () => {
  const chiusa = await edizione({ al: "2020-01-31" });
  const futura = await edizione({ dal: "2099-01-01" });
  const segreteria = await edizione({ iscrizione: "segreteria" });
  const [corso] = await catalogo(db, "CRS-DEMO-002");
  const visibili = corso!.offerte.map((o) => o.id);
  assert.ok(visibili.includes("EDZ-DEMO-002-B") && visibili.includes(futura));
  assert.ok(!visibili.includes(chiusa) && !visibili.includes(segreteria) && !visibili.includes("EDZ-DEMO-002-A"));
  assert.equal(corso!.offerte.find((o) => o.id === futura)!.aperta, false);
  const a = await allievo("catalogo");
  for (const e of [chiusa, futura, segreteria, "EDZ-INESISTENTE"]) await assert.rejects(creaOrdine(e, a, richiesta(), db), /non sono aperte/);

  await db.query("UPDATE corsi SET stato = 'bozza' WHERE id = 'CRS-DEMO-003'");
  assert.deepEqual(await catalogo(db, "CRS-DEMO-003"), []);
  await db.query("UPDATE corsi SET stato = 'pubblicato' WHERE id = 'CRS-DEMO-003'");
});

test("edizione gratuita: iscrizione immediata, una volta sola; quella a pagamento no", async () => {
  const a = await allievo("gratis");
  await iscrivitiDaSolo("EDZ-DEMO-003-B", a, db);
  assert.equal(await iscritto("EDZ-DEMO-003-B", a), "autonoma");
  await assert.rejects(iscrivitiDaSolo("EDZ-DEMO-003-B", a, db), /già iscritto/);
  await assert.rejects(iscrivitiDaSolo("EDZ-DEMO-001-B", a, db), /a pagamento/);
  assert.equal(await iscritto("EDZ-DEMO-001-B", a), null);
  await assert.rejects(iscrivitiDaSolo("EDZ-DEMO-003-B", "ALL-0001", db), /già iscritto/, "segue già un'altra edizione dello stesso corso");
});

test("bonifico: il corso si apre solo con la conferma, che ripetuta non ha effetto", async () => {
  const e = await edizione();
  const a = await allievo("bonifico");
  const id = await creaOrdine(e, a, richiesta(), db);
  assert.match(id, /^ORD-\d{4}-\d{6}$/);
  assert.equal(await iscritto(e, a), null);
  assert.equal(await creaOrdine(e, a, richiesta(), db), id, "un secondo invio restituisce lo stesso ordine");
  const ordine = (await leggiOrdine(id, db))!;
  assert.deepEqual([ordine.stato, ordine.importo_centesimi, ordine.dati.condizioni.versione], ["in_attesa", 10_000, 1]);

  // Il prezzo cambiato dopo non tocca l'ordine già fatto.
  await salvaIscrizioneOnline(e, { iscrizione: "autonoma", prezzo_centesimi: 20_000, iva: "ordinaria", iscrizioni_dal: null, iscrizioni_al: null, posti_massimi: null }, ADMIN, db);
  assert.equal(await confermaPagamento(id, { riferimento: "CRO 1", attore: ADMIN }, db), true);
  assert.equal(await confermaPagamento(id, { riferimento: "CRO 1", attore: ADMIN }, db), false);
  assert.equal(await iscritto(e, a), "pagamento");
  const notifiche = await db.query("SELECT 1 FROM notifiche WHERE utente_id = $1 AND titolo LIKE 'Pagamento ricevuto%'", [a]);
  assert.equal(notifiche.length, 1);
  await assert.rejects(annullaOrdine(id, "", a, db), /già pagato/);
  assert.equal((await elencoOrdini({ allievoId: a, stato: "pagato" }, db)).length, 1);
});

test("ordine: prezzo e condizioni visti, importo pagato e intestazione controllati sul server", async () => {
  const e = await edizione();
  const a = await allievo("controlli");
  await assert.rejects(creaOrdine(e, a, richiesta({ importoVisto: 1 }), db), /prezzo è cambiato/);
  await assert.rejects(creaOrdine(e, a, richiesta({ condizioniViste: 99 }), db), /condizioni di vendita sono cambiate/);
  await assert.rejects(creaOrdine(e, a, richiesta({ intestazione: { ...richiesta().intestazione, codiceFiscale: "123" } }), db), /16 caratteri/);
  const id = await creaOrdine(e, a, richiesta({ metodo: "online" }), db);
  await assert.rejects(confermaPagamento(id, { riferimento: "T1", attore: "online", importoCentesimi: 1 }, db), /non corrisponde/);
  assert.equal(await iscritto(e, a), null);
  await confermaPagamento(id, { riferimento: "T1", attore: "online", importoCentesimi: 10_000 }, db);

  const altro = await creaOrdine(await edizione(), await allievo("transazione"), richiesta({ metodo: "online" }), db);
  await assert.rejects(confermaPagamento(altro, { riferimento: "T1", attore: "online", importoCentesimi: 10_000 }, db), /ordini_transazione/, "una transazione paga un solo ordine");
  assert.equal((await leggiOrdine(altro, db))!.stato, "in_attesa");
});

test("posti: l'ordine in attesa ne tiene uno, quello scaduto lo libera", async () => {
  const e = await edizione({ posti: 1 });
  const [a, b] = [await allievo("primo"), await allievo("secondo")];
  const primo = await creaOrdine(e, a, richiesta(), db);
  assert.equal((await leggiOfferta(e, db))!.posti_liberi, 0);
  await assert.rejects(creaOrdine(e, b, richiesta(), db), /esauriti/);
  await faiScadere(primo);
  assert.equal((await leggiOrdine(primo, db))!.stato, "scaduto");
  const secondo = await creaOrdine(e, b, richiesta(), db);
  await assert.rejects(confermaPagamento(primo, { riferimento: "", attore: ADMIN }, db), /posti sono finiti/);
  await annullaOrdine(secondo, "Ho cambiato idea", b, db);
  assert.equal(await confermaPagamento(primo, { riferimento: "in ritardo", attore: ADMIN }, db), true, "bonifico in ritardo, ma il posto c'è");
  assert.equal(await iscritto(e, a), "pagamento");
});

test("posti: due richieste insieme per l'ultimo posto, ne passa una", async () => {
  const e = await edizione({ posti: 1, prezzo: 0 });
  const esiti = await Promise.allSettled([await allievo("gara1"), await allievo("gara2")].map((a) => iscrivitiDaSolo(e, a, db)));
  assert.deepEqual(esiti.map((r) => r.status).sort(), ["fulfilled", "rejected"]);
});

test("un solo ordine aperto per corso; edizione conclusa: niente incasso", async () => {
  const [e1, e2, a] = [await edizione(), await edizione(), await allievo("doppio")];
  const id = await creaOrdine(e1, a, richiesta(), db);
  await assert.rejects(creaOrdine(e2, a, richiesta(), db), /Hai già un ordine/);
  await aggiornaEdizione(e1, { corsoId: "CRS-DEMO-002", docenteId: "DOC-0002", dataInizio: "2026-01-01", dataFine: "2099-12-31", stato: "conclusa" }, ADMIN, db);
  await assert.rejects(confermaPagamento(id, { riferimento: "", attore: ADMIN }, db), /conclusa/);
});

test("rimborso: toglie l'iscrizione, ma non se l'allievo ha già studiato", async () => {
  const e = await edizione();
  const paga = async (a: string) => {
    const id = await creaOrdine(e, a, richiesta(), db);
    await confermaPagamento(id, { riferimento: "", attore: ADMIN }, db);
    return id;
  };
  const [a, b] = [await allievo("recesso"), await allievo("studia")];
  const [oa, ob] = [await paga(a), await paga(b)];
  await assert.rejects(annullaIscrizione(e, a, ADMIN, db), /registra lì il rimborso/);
  await assert.rejects(rimborsaOrdine(oa, " ", ADMIN, db), /motivo/);
  assert.deepEqual(await rimborsaOrdine(oa, "Recesso", ADMIN, db), { iscrizioneTolta: true });
  assert.equal(await iscritto(e, a), null);
  await assert.rejects(rimborsaOrdine(oa, "Di nuovo", ADMIN, db), /solo un ordine pagato/);

  await db.query("INSERT INTO eventi_fruizione (allievo_id, edizione_id, tipo) VALUES ($1, $2, 'avvio_lezione')", [b, e]);
  assert.deepEqual(await rimborsaOrdine(ob, "Accordo", ADMIN, db), { iscrizioneTolta: false });
  assert.equal(await iscritto(e, b), "pagamento");
});

test("la segreteria iscrive chi ha un ordine aperto: l'incasso non crea doppioni", async () => {
  const [e, a] = [await edizione(), await allievo("segreteria")];
  const id = await creaOrdine(e, a, richiesta(), db);
  await iscrivi(e, [a], ADMIN, db);
  assert.equal(await confermaPagamento(id, { riferimento: "", attore: ADMIN }, db), true);
  assert.equal(await iscritto(e, a), "segreteria");
});

test("gli ordini non si cancellano e non compaiono nel registro dell'ispettore", async () => {
  await assert.rejects(db.query("DELETE FROM ordini"), /non consentito/);
  const importi = await db.query("SELECT 1 FROM audit_log WHERE dettagli ? 'importoCentesimi' AND dettagli ? 'edizioneId'");
  assert.equal(importi.length, 0);
});

test("registrazione: crea solo account nuovi e poi si entra con la password", async () => {
  const dati = { nome: "Nico Nuovo", email: "Nico.Nuovo@example.test", password: "una frase lunga" };
  const utente = await registraAllievo(dati, "10.1.0.1", db);
  assert.equal(utente.ruolo, "allievo");
  assert.equal((await autentica("nico.nuovo@example.test", dati.password, "10.1.0.1", db)).id, utente.id);
  assert.deepEqual(await consensiMancanti(utente.id, db), ["privacy", "condizioni"]);
  await assert.rejects(registraAllievo({ ...dati, password: "un'altra frase lunga" }, "10.1.0.1", db), /Esiste già/);
  await assert.rejects(registraAllievo({ ...dati, email: "segreteria@example.test" }, "10.1.0.1", db), /Esiste già/);
  await assert.rejects(registraAllievo({ ...dati, email: "corta@example.test", password: "corta" }, "10.1.0.1", db), /almeno 12/);
  assert.equal((await autentica("nico.nuovo@example.test", dati.password, "10.1.0.1", db)).id, utente.id, "la password di prima vale ancora");

  await db.query("INSERT INTO tentativi_accesso (email, indirizzo, riuscito) SELECT '(registrazione)', '10.1.0.2', true FROM generate_series(1, 30)");
  await assert.rejects(registraAllievo({ ...dati, email: "altro@example.test" }, "10.1.0.2", db), /Troppe registrazioni/);
});

test("impostazioni di vendita: condizioni con versione, cambio di IBAN nel registro", async () => {
  const { vendite, condizioniVendita, recesso } = await leggiImpostazioni(db);
  await salvaVendite({ ...vendite, condizioniVendita: condizioniVendita.testo, recesso: recesso.testo }, ADMIN, db);
  assert.equal((await leggiImpostazioni(db)).condizioniVendita.versione, 1);
  await salvaVendite({ ...vendite, iban: "", condizioniVendita: "Nuove condizioni", recesso: recesso.testo }, ADMIN, db);
  assert.equal((await leggiImpostazioni(db)).condizioniVendita.versione, 2);
  const [audit] = await db.query<{ dettagli: { ibanCambiato: boolean } }>("SELECT dettagli FROM audit_log WHERE azione = 'modifica_vendite' ORDER BY id DESC LIMIT 1");
  assert.equal(audit!.dettagli.ibanCambiato, true);
  const [e, a] = [await edizione(), await allievo("senza-iban")];
  await assert.rejects(creaOrdine(e, a, richiesta({ condizioniViste: 2 }), db), /bonifico non è disponibile/);
});
