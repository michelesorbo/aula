// Recesso, IVA e documenti fiscali degli ordini (docs/VENDITE.md).
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { creaDbDemo, type Db } from "../../db/src/client.ts";
import { requisitiAttestato } from "../src/attestati/attestati.ts";
import { creaEdizione, iscrivi } from "../src/didattica/edizioni.ts";
import { allieviInattivi } from "../src/formazione/consultazioni.ts";
import { creaUtente } from "../src/identita/utenti.ts";
import { iscrittiEdizione, leggiImpostazioni, salvaVendite } from "../src/registro.ts";
import { leggiOfferta, salvaIscrizioneOnline } from "../src/vendite/catalogo.ts";
import { calcolaIva, consumatore, normaEsenzione, ripulisciIntestazione, serveBollo, type RegimeIva } from "../src/vendite/fattura.ts";
import { confermaPagamento, creaOrdine, elencoOrdini, leggiOrdine, registraDocumento, rimborsaOrdine, type RichiestaOrdine } from "../src/vendite/ordini.ts";
import { puoRecedere, recediOrdine, respingiRecesso } from "../src/vendite/recesso.ts";
import { iniziaPrimaDelTermine, termineFattura, termineRecesso, termineRimborso } from "../src/vendite/termini.ts";
import { compilaTesto, mancanzeVendita } from "../src/vendite/testi.ts";

const ADMIN = "AMM-DEMO";
let db: Db;
before(async () => {
  db = await creaDbDemo();
});
after(() => db.chiudi());

const PERSONA = { tipo: "persona" as const, nome: "Ugo Prova", codiceFiscale: "prvguo00a00z000x", indirizzo: "Via Inventata 1", cap: "00000", comune: "Città Inventata", provincia: "xx", recapito: "" };
const AZIENDA = { ...PERSONA, tipo: "azienda" as const, nome: "Prova Srl", codiceFiscale: "", partitaIva: "IT00000000000" };
const richiesta = (extra: Partial<RichiestaOrdine> = {}): RichiestaOrdine => ({
  metodo: "bonifico", importoVisto: 12_200, condizioniViste: 1, recessoVisto: 1, avvioAnticipato: true, intestazione: PERSONA, ...extra,
});
const allievo = (n: string) => creaUtente("allievo", { nome: `Recesso ${n}`, email: `recesso.${n}@example.test` }, ADMIN, db);
async function edizione(d: { iva?: RegimeIva; dal?: string; stato?: "attiva" | "pianificata"; posti?: number } = {}): Promise<string> {
  const id = await creaEdizione({ corsoId: "CRS-DEMO-002", docenteId: "DOC-0002", dataInizio: d.dal ?? "2026-01-01", dataFine: "2099-12-31", stato: d.stato ?? "attiva" }, ADMIN, db);
  await salvaIscrizioneOnline(id, { iscrizione: "autonoma", prezzo_centesimi: 12_200, iva: d.iva ?? "ordinaria", iscrizioni_dal: null, iscrizioni_al: null, posti_massimi: d.posti ?? null }, ADMIN, db);
  return id;
}
async function pagato(nome: string, e: string, extra: Partial<RichiestaOrdine> = {}) {
  const a = await allievo(nome);
  const id = await creaOrdine(e, a, richiesta(extra), db);
  await confermaPagamento(id, { riferimento: "", attore: ADMIN }, db);
  return { a, id };
}
const iscrizione = async (e: string, a: string) =>
  (await db.query<{ chiusa: boolean }>("SELECT chiusa_il IS NOT NULL AS chiusa FROM iscrizioni WHERE edizione_id = $1 AND allievo_id = $2", [e, a]))[0] ?? null;
const studia = (e: string, a: string) => db.query("INSERT INTO eventi_fruizione (allievo_id, edizione_id, tipo) VALUES ($1, $2, 'avvio_lezione')", [a, e]);
const online = { nome: "Ugo Prova", canale: "online" as const };
const giorniFa = (ordine: string, giorni: number) => db.query("UPDATE ordini SET creato_il = now() - make_interval(days => $2) WHERE id = $1", [ordine, giorni]);

test("termini: 14 giorni senza contare quello dell'ordine, poi il primo giorno lavorativo", () => {
  assert.equal(termineRecesso(new Date("2027-03-01T10:00:00Z")), "2027-03-15"); // lunedì
  assert.equal(termineRecesso(new Date("2027-03-05T10:00:00Z")), "2027-03-19"); // venerdì
  assert.equal(termineRecesso(new Date("2027-03-06T10:00:00Z")), "2027-03-22", "di sabato passa al lunedì");
  assert.equal(termineRecesso(new Date("2026-12-11T10:00:00Z")), "2026-12-28", "Natale, Santo Stefano di sabato, domenica");
  assert.equal(termineRecesso(new Date("2027-03-15T10:00:00Z")), "2027-03-30", "Pasquetta 2027 è il 29 marzo");
  assert.equal(termineRecesso(new Date("2027-02-28T23:30:00Z")), "2027-03-15", "conta il giorno italiano, qui già il 1° marzo");
  assert.equal(termineRimborso(new Date("2027-03-01T10:00:00Z")), "2027-03-15");
  assert.equal(termineFattura(new Date("2026-12-24T10:00:00Z")), "2027-01-05");
  const adesso = new Date("2027-03-01T10:00:00Z");
  assert.deepEqual(
    [["pianificata", "2027-03-15"], ["pianificata", "2027-03-16"], ["attiva", "2027-06-01"]].map(([stato, data_inizio]) => iniziaPrimaDelTermine({ stato: stato!, data_inizio: data_inizio! }, adesso)),
    [true, false, true],
  );
});

test("IVA: scorporo dal prezzo, esenzione con la norma giusta, bollo oltre 77,47 euro", () => {
  assert.deepEqual(calcolaIva(12_200, "ordinaria"), { regime: "ordinaria", aliquota: 22, imponibile_centesimi: 10_000, imposta_centesimi: 2_200 });
  assert.deepEqual(calcolaIva(4_900, "ordinaria"), { regime: "ordinaria", aliquota: 22, imponibile_centesimi: 4_016, imposta_centesimi: 884 });
  assert.deepEqual(calcolaIva(29_000, "esente"), { regime: "esente", aliquota: 0, imponibile_centesimi: 29_000, imposta_centesimi: 0 });
  assert.deepEqual([calcolaIva(7_747, "esente"), calcolaIva(7_748, "esente"), calcolaIva(100_000, "ordinaria")].map(serveBollo), [false, true, false]);
  assert.match(normaEsenzione("2026-12-31"), /633\/1972/);
  assert.match(normaEsenzione("2027-01-01"), /art\. 37.*10\/2026/);
});

test("dati del cliente: forma controllata, ordini vecchi ancora leggibili", () => {
  assert.deepEqual([ripulisciIntestazione(PERSONA).codiceFiscale, ripulisciIntestazione(PERSONA).provincia, ripulisciIntestazione(AZIENDA).partitaIva], ["PRVGUO00A00Z000X", "XX", "00000000000"]);
  const errati: Array<[object, RegExp]> = [
    [{ ...PERSONA, codiceFiscale: "00000000000" }, /16 caratteri/], [{ ...AZIENDA, partitaIva: "" }, /partita IVA/], [{ ...AZIENDA, partitaIva: "123" }, /11 cifre/],
    [{ ...PERSONA, cap: "SW1A" }, /CAP/], [{ ...PERSONA, comune: "" }, /comune/], [{ ...PERSONA, provincia: "Torino" }, /2 lettere/], [{ ...AZIENDA, recapito: "ABC" }, /destinatario/],
  ];
  for (const [dati, motivo] of errati) assert.throws(() => ripulisciIntestazione(dati as typeof PERSONA), motivo);
  assert.equal(ripulisciIntestazione({ ...AZIENDA, recapito: "abc1234" }).recapito, "abc1234");
  const vecchio = { nome: "A", indirizzo: "Via Inventata 1, 00000 Città Inventata", recapito: "" };
  assert.deepEqual([consumatore({ ...vecchio, codiceFiscale: "FNTDAA00A00Z000X" }), consumatore({ ...vecchio, codiceFiscale: "00000000000" })], [true, false]);
});

test("prima di vendere: IVA scelta, dati di chi vende e testi veri", async () => {
  await assert.rejects(edizione({ iva: "da_decidere" }), /trattamento IVA/);
  const e = await edizione();
  await db.query("UPDATE edizioni SET iva = 'da_decidere' WHERE id = $1", [e]);
  await assert.rejects(creaOrdine(e, await allievo("iva"), richiesta(), db), /non è ancora pronta/);

  const imp = await leggiImpostazioni(db);
  assert.equal(mancanzeVendita(imp).length, 1, "nella demo le condizioni sono di esempio");
  const pronte = { ...imp, condizioniVendita: { versione: 2, testo: "Condizioni dell'ente." } };
  assert.deepEqual(mancanzeVendita(pronte), []);
  assert.match(mancanzeVendita({ ...pronte, ente: { ...imp.ente, sede: "", telefono: " " } }).join(), /sede, telefono/);
  assert.equal(mancanzeVendita({ ...pronte, condizioniVendita: { versione: 2, testo: "Foro: [DA COMPLETARE]" } }).length, 1);
  const testo = compilaTesto(imp.recesso.testo, imp.ente);
  assert.match(testo, /Destinatario: Ente di formazione Esempio, Città Inventata/);
  assert.doesNotMatch(testo, /\{ente\}/);
});

test("ordine di una persona: informazioni sul recesso e richiesta di iniziare subito", async () => {
  const [e, a] = [await edizione(), await allievo("consensi")];
  await assert.rejects(creaOrdine(e, a, richiesta({ recessoVisto: 9 }), db), /recesso sono cambiate/);
  await assert.rejects(creaOrdine(e, a, richiesta({ avvioAnticipato: false }), db), /chiedere di iniziare subito/);
  const ordine = (await leggiOrdine(await creaOrdine(e, a, richiesta(), db), db))!;
  assert.deepEqual([ordine.dati.avvioAnticipato, ordine.dati.recesso?.versione, ordine.dati.iva?.imposta_centesimi], [true, 1, 2_200]);
  assert.match(ordine.dati.recesso!.testo, /Ente di formazione Esempio/, "resta il testo letto, con i dati dell'ente di allora");

  // Corso lontano: nessuna richiesta da fare, e non se ne salva una mai chiesta.
  const lontano = await edizione({ stato: "pianificata", dal: "2098-01-01" });
  const secondo = (await leggiOrdine(await creaOrdine(lontano, await allievo("lontano"), richiesta({ avvioAnticipato: false }), db), db))!;
  assert.equal(secondo.dati.avvioAnticipato, false);

  // Un'azienda non recede e non deve chiedere nulla.
  const impresa = (await leggiOrdine(await creaOrdine(e, await allievo("impresa"), richiesta({ intestazione: AZIENDA, avvioAnticipato: false, recessoVisto: 0 }), db), db))!;
  assert.deepEqual([impresa.dati.recesso, impresa.dati.avvioAnticipato, puoRecedere(impresa)], [undefined, undefined, false]);
  await assert.rejects(recediOrdine(impresa.id, online, impresa.allievo_id, db), /come persona/);
});

test("recesso senza frequenza: iscrizione tolta, posto libero, segreteria avvisata", async () => {
  const e = await edizione({ posti: 1 });
  const { a, id } = await pagato("subito", e);
  assert.equal(puoRecedere((await leggiOrdine(id, db))!), true);
  assert.equal((await leggiOfferta(e, db))!.posti_liberi, 0);
  await assert.rejects(recediOrdine(id, { ...online, nome: " " }, a, db), /nome e cognome/);
  assert.deepEqual(await recediOrdine(id, online, a, db), { daRimborsare: true });
  const o = (await leggiOrdine(id, db))!;
  assert.deepEqual([o.stato, o.recesso!.canale, o.recesso!.frequentato, o.recesso!.fuori_termine, o.recesso!.nome], ["pagato", "online", false, false, "Ugo Prova"]);
  assert.ok(Math.abs(o.recesso_il!.getTime() - Date.now()) < 60_000);
  assert.equal(await iscrizione(e, a), null);
  assert.equal((await leggiOfferta(e, db))!.posti_liberi, 1);
  assert.equal((await db.query("SELECT 1 FROM notifiche WHERE utente_id = $1 AND link = $2 AND titolo LIKE 'Recesso%'", [ADMIN, `/ordini/${id}`])).length, 1);
  await assert.rejects(recediOrdine(id, online, a, db), /già registrato/);
  assert.ok((await elencoOrdini({ daFare: "recesso" }, db)).some((x) => x.id === id));

  await rimborsaOrdine(id, "Recesso", ADMIN, db);
  assert.deepEqual([(await leggiOrdine(id, db))!.stato, (await leggiOrdine(id, db))!.rimborso_centesimi], ["rimborsato", 12_200]);
  assert.ok(!(await elencoOrdini({ daFare: "recesso" }, db)).some((x) => x.id === id));
});

test("recesso a corso iniziato: l'accesso si chiude, il registro resta, il rimborso può essere parziale", async () => {
  const e = await edizione();
  const { a, id } = await pagato("iniziato", e);
  await studia(e, a);
  await recediOrdine(id, online, a, db);
  assert.equal((await iscrizione(e, a))!.chiusa, true);
  assert.equal((await leggiOrdine(id, db))!.recesso!.frequentato, true);
  assert.ok(!(await iscrittiEdizione(db, e)).includes(a), "niente avvisi del corso");
  assert.ok(!(await allieviInattivi({ edizioneId: e }, db)).some((x) => x.allievoId === a), "non è un allievo da sentire");
  assert.ok((await requisitiAttestato(e, a, db)).some((r) => r.nome === "Iscrizione" && r.bloccante && !r.soddisfatto), "niente attestato");

  await assert.rejects(rimborsaOrdine(id, "Recesso", ADMIN, db, 0), /da un centesimo/);
  await assert.rejects(rimborsaOrdine(id, "Recesso", ADMIN, db, 12_201), /al totale/);
  await rimborsaOrdine(id, "Recesso", ADMIN, db, 9_000);
  assert.equal((await leggiOrdine(id, db))!.rimborso_centesimi, 9_000);
  assert.equal((await iscrizione(e, a))!.chiusa, true);

  // Può ricomprare lo stesso corso: riprende la stessa iscrizione.
  const nuovo = await creaOrdine(e, a, richiesta(), db);
  await confermaPagamento(nuovo, { riferimento: "", attore: ADMIN }, db);
  assert.equal((await iscrizione(e, a))!.chiusa, false);
});

test("rimborso parziale solo con un recesso e con la richiesta di iniziare subito", async () => {
  const e = await edizione();
  const { id } = await pagato("parziale", e);
  await assert.rejects(rimborsaOrdine(id, "Accordo", ADMIN, db, 5_000), /Senza un recesso/);
  const { a, id: senza } = await pagato("senza-richiesta", e);
  await db.query("UPDATE ordini SET dati = dati - 'avvioAnticipato' WHERE id = $1", [senza]);
  await recediOrdine(senza, online, a, db);
  await assert.rejects(rimborsaOrdine(senza, "Recesso", ADMIN, db, 5_000), /va restituito il totale/);
});

test("ordine non pagato: il recesso lo annulla", async () => {
  const [e, a] = [await edizione(), await allievo("non-pagato")];
  const id = await creaOrdine(e, a, richiesta(), db);
  assert.deepEqual(await recediOrdine(id, online, a, db), { daRimborsare: false });
  const o = (await leggiOrdine(id, db))!;
  assert.deepEqual([o.stato, o.motivo_chiusura, o.recesso_il !== null], ["annullato", "Recesso", true]);
  await assert.rejects(confermaPagamento(id, { riferimento: "", attore: ADMIN }, db), /annullato/);
});

test("oltre i 14 giorni recede solo la segreteria, che può registrare la data in cui è stato spedito", async () => {
  const e = await edizione();
  const { a, id } = await pagato("tardi", e);
  await giorniFa(id, 30);
  assert.equal(puoRecedere((await leggiOrdine(id, db))!), false);
  await assert.rejects(recediOrdine(id, online, a, db), /14 giorni per recedere sono passati/);
  const carta = { nome: "Ugo Prova", canale: "segreteria" as const };
  await assert.rejects(recediOrdine(id, { ...carta, ricevutoIl: new Date(Date.now() + 86_400_000) }, ADMIN, db), /data del recesso/);
  await assert.rejects(recediOrdine(id, { ...carta, ricevutoIl: new Date(Date.now() - 40 * 86_400_000) }, ADMIN, db), /data del recesso/);
  await recediOrdine(id, { ...carta, ricevutoIl: new Date(Date.now() - 25 * 86_400_000) }, ADMIN, db);
  assert.deepEqual([(await leggiOrdine(id, db))!.recesso!.fuori_termine, (await leggiOrdine(id, db))!.recesso!.canale], [false, "segreteria"]);

  const { id: dopo } = await pagato("dopo", e);
  await giorniFa(dopo, 30);
  await recediOrdine(dopo, carta, ADMIN, db);
  assert.equal((await leggiOrdine(dopo, db))!.recesso!.fuori_termine, true);
});

test("recesso non accolto: il corso si riapre e la dichiarazione resta scritta", async () => {
  const e = await edizione();
  const [primo, secondo] = [await pagato("ripensa", e), await pagato("completa", e)];
  await studia(e, secondo.a);
  for (const { a, id } of [primo, secondo]) {
    await recediOrdine(id, online, a, db);
    await assert.rejects(respingiRecesso(id, " ", ADMIN, db), /motivo/);
    await respingiRecesso(id, "L'allievo ha cambiato idea", ADMIN, db);
    assert.equal((await iscrizione(e, a))!.chiusa, false);
    const o = (await leggiOrdine(id, db))!;
    assert.deepEqual([o.stato, o.recesso!.respinto!.motivo, o.recesso_il !== null], ["pagato", "L'allievo ha cambiato idea", true]);
    await assert.rejects(respingiRecesso(id, "Ancora", ADMIN, db), /Non c'è un recesso/);
  }
  assert.equal(puoRecedere((await leggiOrdine(primo.id, db))!), true, "dentro il termine può cambiare idea di nuovo");
});

test("dopo un recesso la segreteria può iscrivere di nuovo la persona", async () => {
  const e = await edizione();
  const { a, id } = await pagato("ritorna", e);
  await studia(e, a);
  await recediOrdine(id, online, a, db);
  assert.equal(await iscrivi(e, [a], ADMIN, db), 1);
  assert.equal((await iscrizione(e, a))!.chiusa, false);
  assert.equal(await iscrivi(e, [a], ADMIN, db), 0);
});

test("fattura e nota di credito: estremi annotati, lavori da fare che si svuotano", async () => {
  const e = await edizione({ iva: "esente" });
  const a = await allievo("fattura");
  const id = await creaOrdine(e, a, richiesta(), db);
  const daFare = async (cosa: "fattura" | "nota_credito") => (await elencoOrdini({ daFare: cosa }, db)).some((o) => o.id === id);
  await assert.rejects(registraDocumento(id, "fattura", { numero: "1", data: "2026-12-01" }, ADMIN, db), /non è ancora pagato/);
  assert.equal(await daFare("fattura"), false);
  await confermaPagamento(id, { riferimento: "", attore: ADMIN }, db);
  assert.equal(await daFare("fattura"), true);
  await assert.rejects(registraDocumento(id, "fattura", { numero: "1", data: "2099-01-01" }, ADMIN, db), /futuro/);
  await assert.rejects(registraDocumento(id, "fattura", { numero: "1", data: "ieri" }, ADMIN, db), /data del documento/);
  await assert.rejects(registraDocumento(id, "fattura", { esclusa: " " }, ADMIN, db), /perché non serve/);
  await assert.rejects(registraDocumento(id, "nota_credito", { numero: "2", data: "2026-12-01" }, ADMIN, db), /ordine rimborsato/);
  await registraDocumento(id, "fattura", { numero: "12/2026", data: "2026-12-02" }, ADMIN, db);
  assert.deepEqual([(await leggiOrdine(id, db))!.fattura, await daFare("fattura")], [{ numero: "12/2026", data: "2026-12-02" }, false]);
  await rimborsaOrdine(id, "Accordo", ADMIN, db);
  assert.equal(await daFare("nota_credito"), true);
  await registraDocumento(id, "nota_credito", { numero: "13/2026", data: "2026-12-03" }, ADMIN, db);
  assert.equal(await daFare("nota_credito"), false);
});

test("un testo sul recesso cambiato prende una nuova versione; gli ordini tengono quello letto", async () => {
  const { vendite, condizioniVendita, recesso } = await leggiImpostazioni(db);
  const [e, a] = [await edizione(), await allievo("versione")];
  const id = await creaOrdine(e, a, richiesta(), db);
  await salvaVendite({ ...vendite, condizioniVendita: condizioniVendita.testo, recesso: "Nuovo testo per {ente}" }, ADMIN, db);
  const dopo = await leggiImpostazioni(db);
  assert.deepEqual([dopo.recesso.versione, dopo.condizioniVendita.versione], [recesso.versione + 1, condizioniVendita.versione]);
  assert.match((await leggiOrdine(id, db))!.dati.recesso!.testo, /DIRITTO DI RECESSO/);
});
