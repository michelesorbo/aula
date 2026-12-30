// Posta in uscita: coda, messaggi, link monouso, tentativi. Nessun messaggio
// esce davvero: il servizio di posta è finto.
import { after, before, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import {
  aggiornaUtente, cambiaPassword, cambiaStatoUtente, chiediNuovaPassword, confermaEmail, creaInvito, creaUtente, leggiInvito, mandaConfermaEmail, mandaInvito, registraAllievo, usaInvito,
} from "../../../packages/core/src/identita/utenti.ts";
import { indirizzoDimostrativo, leggiConfigPosta, riepilogoPosta } from "../../../packages/core/src/posta/coda.ts";
import type { Messaggio } from "../../../packages/core/src/posta/messaggi.ts";
import { sollecitaAllievo } from "../../../packages/core/src/posta/solleciti.ts";
import { notifica } from "../../../packages/core/src/registro.ts";
import { confermaPagamento, creaOrdine } from "../../../packages/core/src/vendite/ordini.ts";
import { recediOrdine } from "../../../packages/core/src/vendite/recesso.ts";
import { creaDbDemo, type Db } from "../../../packages/db/src/client.ts";
import { destinatarioRifiutato, ErroreInvio, inviaPosta, trasportoSmtp, type Trasporto } from "../src/jobs/invia-posta.ts";

const PASSWORD = "una frase lunga di prova";
let db: Db;
let spediti: Messaggio[] = [];
let guasto: ErroreInvio | null = null;
const finto = (locale = true): Trasporto => ({
  locale,
  async invia(messaggio) {
    if (guasto) throw guasto;
    spediti.push(messaggio);
  },
});
const spedisci = (locale = true) => inviaPosta({}, db, finto(locale));
const token = (m: Messaggio) => m.testo.match(/\/(?:invito|conferma-email)\/([\w-]+)/)![1]!;
const verificata = async (id: string) => (await db.query<{ v: boolean }>("SELECT email_verificata_il IS NOT NULL AS v FROM utenti WHERE id = $1", [id]))[0]!.v;
const accendi = () => {
  process.env.AULA_POSTA_MITTENTE = "aula@ente.example";
  process.env.AULA_URL = "http://localhost:3000";
};
const spegni = () => {
  delete process.env.AULA_POSTA_MITTENTE;
  delete process.env.AULA_URL;
};

before(async () => {
  db = await creaDbDemo();
});
beforeEach(async () => {
  accendi();
  spediti = [];
  guasto = null;
  await db.query("DELETE FROM posta_in_uscita");
});
after(async () => {
  spegni();
  await db.chiudi();
});

test("configurazione: spenta se manca qualcosa, https fuori da questo computer", () => {
  assert.match(leggiConfigPosta({}).stato, /AULA_POSTA_MITTENTE/);
  assert.match(leggiConfigPosta({ AULA_POSTA_MITTENTE: "a@b.it" }).stato, /AULA_URL/);
  assert.equal(leggiConfigPosta({ AULA_POSTA_MITTENTE: "a@b.it", AULA_URL: "http://aula.ente.it" }).config, null);
  assert.equal(leggiConfigPosta({ AULA_POSTA_MITTENTE: "non un indirizzo", AULA_URL: "https://aula.ente.it" }).config, null);
  assert.deepEqual(leggiConfigPosta({ AULA_POSTA_MITTENTE: "a@b.it", AULA_URL: "https://aula.ente.it/x" }).config, { mittente: "a@b.it", base: "https://aula.ente.it" });
  assert.deepEqual(["ada@example.test", "x@sotto.example.com", "x@ente.invalid", "ada@ente.it", "x@test.it"].map(indirizzoDimostrativo), [true, true, true, false, false]);
  assert.throws(() => trasportoSmtp("https://ente.it"), /smtp/);
  assert.throws(() => trasportoSmtp("password-segreta"), (e: Error) => !e.message.includes("password-segreta"));
});

test("posta spenta: non si accoda nulla e il job non fa nulla", async () => {
  spegni();
  await notifica(db, ["ALL-0001"], { titolo: "Prova" });
  await assert.rejects(mandaInvito("ALL-0001", "AMM-DEMO", db), /non è attivo/);
  await assert.rejects(chiediNuovaPassword("a@b.it", "10.0.0.1", db), /segreteria/);
  assert.equal((await db.query("SELECT 1 FROM posta_in_uscita")).length, 0);
  assert.deepEqual(await spedisci(), { inviate: 0, scartate: 0, rimandate: 0 });
});

test("invito: il link nasce alla spedizione, funziona una volta e conferma l'indirizzo", async () => {
  const id = await creaUtente("allievo", { nome: "Nuova Allieva", email: "nuova@example.test" }, "AMM-DEMO", db);
  await mandaInvito(id, "AMM-DEMO", db);
  await assert.rejects(mandaInvito(id, "AMM-DEMO", db), /già partito/);
  assert.equal((await db.query("SELECT 1 FROM inviti WHERE utente_id = $1", [id])).length, 0);
  assert.deepEqual(await spedisci(), { inviate: 1, scartate: 0, rimandate: 0 });
  assert.equal(spediti[0]!.a.email, "nuova@example.test");
  assert.equal(spediti[0]!.oggetto, "Il tuo accesso ad Aula");
  const t = token(spediti[0]!);
  // Nella coda e nel registro delle operazioni il link non c'è.
  assert.ok(!JSON.stringify(await db.query("SELECT * FROM posta_in_uscita")).includes(t));
  assert.ok(!JSON.stringify(await db.query("SELECT * FROM audit_log")).includes(t));
  assert.equal(await verificata(id), false);
  assert.equal(await usaInvito(t, PASSWORD, db), id);
  assert.equal(await verificata(id), true);
  await assert.rejects(usaInvito(t, PASSWORD, db), /non è più valido/);
  // Un indirizzo cambiato va confermato di nuovo.
  await aggiornaUtente(id, { nome: "Nuova Allieva", email: "altra@example.test" }, "AMM-DEMO", db);
  assert.equal(await verificata(id), false);
  // Un link copiato a mano non dimostra niente.
  await usaInvito(await creaInvito(id, "AMM-DEMO", db), PASSWORD, db);
  assert.equal(await verificata(id), false);
});

test("registrazione: parte la conferma; il link serve solo a quello e solo per quell'indirizzo", async () => {
  const { id } = await registraAllievo({ nome: "Rita Prova", email: "rita@example.test", password: PASSWORD }, "10.0.0.2", db);
  await assert.rejects(mandaConfermaEmail(id, db), /appena scritto/);
  await spedisci();
  const t = token(spediti[0]!);
  assert.equal(await leggiInvito(t, db), null);
  await assert.rejects(usaInvito(t, PASSWORD, db), /non è più valido/);
  await assert.rejects(confermaEmail("inventato", id, db), /non è più valido/);
  // L'indirizzo cambia tra la spedizione e il clic: il link non vale più.
  await aggiornaUtente(id, { nome: "Rita Prova", email: "rita.nuova@example.test" }, "AMM-DEMO", db);
  await assert.rejects(confermaEmail(t, id, db), /non è più valido/);
  assert.equal(await verificata(id), false);

  await db.query("DELETE FROM posta_in_uscita");
  await mandaConfermaEmail(id, db);
  await spedisci();
  // Chi riceve la posta ma non è entrato non conferma: la password potrebbe averla scelta un altro.
  await assert.rejects(confermaEmail(token(spediti[1]!), null, db), /Prima entra in Aula/);
  await assert.rejects(confermaEmail(token(spediti[1]!), "ALL-0001", db), /Prima entra in Aula/);
  assert.equal(await verificata(id), false);
  await confermaEmail(token(spediti[1]!), id, db);
  assert.equal(await verificata(id), true);
});

test("link spedito a un indirizzo sbagliato: corretta l'email non serve più a entrare", async () => {
  const id = await creaUtente("docente", { nome: "Doria Sbaglio", email: "sbagliato@example.test" }, "AMM-DEMO", db);
  await mandaInvito(id, "AMM-DEMO", db);
  await spedisci();
  const t = token(spediti[0]!);
  assert.ok(await leggiInvito(t, db));
  await aggiornaUtente(id, { nome: "Doria Sbaglio", email: "giusto@example.test" }, "AMM-DEMO", db);
  assert.equal(await leggiInvito(t, db), null);
  await assert.rejects(usaInvito(t, PASSWORD, db), /non è più valido/);
  // Anche cambiare la password annulla i link in sospeso.
  await usaInvito(await creaInvito(id, "AMM-DEMO", db), PASSWORD, db);
  const altro = await creaInvito(id, id, db);
  await cambiaPassword(id, PASSWORD, "un'altra frase lunga di prova", db);
  assert.equal(await leggiInvito(altro, db), null);
});

test("chi conosce solo l'email non annulla i link della segreteria e non riempie la casella", async () => {
  const id = await creaUtente("allievo", { nome: "Lia Bersaglio", email: "bersaglio@example.test" }, "AMM-DEMO", db);
  const dellaSegreteria = await creaInvito(id, "AMM-DEMO", db);
  let partite = 0;
  for (let i = 0; i < 24; i++) {
    await chiediNuovaPassword("bersaglio@example.test", `10.1.0.${i}`, db);
    partite += (await spedisci()).inviate;
    await db.query("UPDATE posta_in_uscita SET creata_il = creata_il - interval '10 minutes'");
  }
  assert.equal(partite, 5);
  assert.ok(await leggiInvito(dellaSegreteria, db));
  // La segreteria può sempre rimandarlo, e il suo link annulla gli altri.
  await mandaInvito(id, "AMM-DEMO", db);
  await spedisci();
  assert.equal(await leggiInvito(dellaSegreteria, db), null);
  assert.equal(await leggiInvito(token(spediti[0]!), db), null);
  assert.ok(await leggiInvito(token(spediti.at(-1)!), db));
});

test("il nome scelto da chi si registra non entra nei messaggi a un indirizzo non confermato", async () => {
  for (const nome of ["Premio su https://banca.example", "Vai su www.banca.example"]) {
    await assert.rejects(creaUtente("allievo", { nome, email: "a1@example.test" }, "registrazione", db), /solo nome e cognome/);
  }
  const { id } = await registraAllievo({ nome: "Rimborso di 480 euro in attesa", email: "vittima@example.test", password: PASSWORD }, "10.0.0.9", db);
  await spedisci();
  assert.match(spediti[0]!.testo, /^Ciao,\n/);
  assert.ok(!JSON.stringify(spediti[0]).includes("Rimborso"));
  await db.query("UPDATE utenti SET email_verificata_il = now() WHERE id = $1", [id]);
  await mandaInvito(id, "AMM-DEMO", db);
  await spedisci();
  assert.match(spediti[1]!.testo, /^Ciao Rimborso/);
});

test("errori SMTP: si scarta solo se il destinatario non esiste", () => {
  assert.equal(destinatarioRifiutato({ code: "EENVELOPE", command: "RCPT TO", responseCode: 550, response: "550 5.1.1 User unknown" }), true);
  for (const errore of [
    { code: "EENVELOPE", command: "MAIL FROM", responseCode: 530, response: "530 5.7.0 Authentication required" },
    { code: "EENVELOPE", command: "MAIL FROM", responseCode: 553, response: "553 Sender not allowed" },
    { code: "EENVELOPE", command: "RCPT TO", responseCode: 554, response: "554 5.7.1 Relay access denied" },
    { code: "EENVELOPE", command: "RCPT TO", responseCode: 450, response: "450 4.2.1 Try later" },
    { code: "EAUTH", command: "AUTH PLAIN", responseCode: 535 },
    { code: "ECONNECTION" },
  ]) assert.equal(destinatarioRifiutato(errore), false, JSON.stringify(errore));
});

test("password dimenticata: stessa risposta per chi non esiste, limite alle richieste", async () => {
  await chiediNuovaPassword("nessuno@example.test", "10.0.0.3", db);
  assert.equal((await db.query("SELECT 1 FROM posta_in_uscita")).length, 0);
  await chiediNuovaPassword(" RITA.nuova@example.test ", "10.0.0.3", db);
  await chiediNuovaPassword("rita.nuova@example.test", "10.0.0.3", db);
  assert.equal((await db.query("SELECT 1 FROM posta_in_uscita")).length, 1);
  await spedisci();
  assert.equal(spediti[0]!.oggetto, "Scegli una nuova password per Aula");
  for (let i = 0; i < 27; i++) await chiediNuovaPassword("nessuno@example.test", "10.0.0.3", db);
  await assert.rejects(chiediNuovaPassword("nessuno@example.test", "10.0.0.3", db), /Troppe richieste/);
});

test("notifiche per email: solo a indirizzi confermati e a chi le vuole", async () => {
  await db.query("UPDATE utenti SET email_verificata_il = now() WHERE id IN ('ALL-0001', 'ALL-0002')");
  await db.query("UPDATE utenti SET email_notifiche = false WHERE id = 'ALL-0002'");
  await notifica(db, ["ALL-0001", "ALL-0002", "ALL-0003"], { titolo: "Nuova lezione\r\nBcc: altri@ente.it", testo: "Domani", link: "/agenda" });
  assert.deepEqual(await spedisci(), { inviate: 1, scartate: 0, rimandate: 0 });
  assert.equal(spediti[0]!.oggetto, "Nuova lezione Bcc: altri@ente.it");
  assert.match(spediti[0]!.testo, /Apri in Aula: http:\/\/localhost:3000\/agenda/);
  // Chi le spegne o viene sospeso dopo l'accodamento non la riceve.
  await notifica(db, ["ALL-0001"], { titolo: "Seconda" });
  await db.query("UPDATE utenti SET email_notifiche = false WHERE id = 'ALL-0001'");
  assert.deepEqual(await spedisci(), { inviate: 0, scartate: 1, rimandate: 0 });
  assert.equal((await db.query("SELECT 1 FROM notifiche WHERE titolo = 'Seconda'")).length, 1);
});

test("promemoria: notifica in Aula ed email, con il link d'accesso a chi non è mai entrato", async () => {
  await assert.rejects(sollecitaAllievo("EDZ-DEMO-002-A", "ALL-0001", "DOC-0001", db), /non è iscritto/);
  assert.equal(await sollecitaAllievo("EDZ-DEMO-001-A", "ALL-0001", "DOC-0001", db), true);
  await assert.rejects(sollecitaAllievo("EDZ-DEMO-001-A", "ALL-0001", "DOC-0001", db), /già partito/);
  await spedisci();
  assert.equal(spediti.length, 1);
  assert.match(spediti[0]!.testo, /Sicurezza informatica di base/);
  assert.ok(await leggiInvito(token(spediti[0]!), db));
  assert.equal((await db.query("SELECT 1 FROM audit_log WHERE azione = 'manda_promemoria'")).length, 1);
});

test("servizio che non risponde: si riprova più tardi, senza bruciare il link precedente", async () => {
  const precedente = await creaInvito("ALL-0003", "AMM-DEMO", db);
  await mandaInvito("ALL-0003", "AMM-DEMO", db);
  guasto = new ErroreInvio("ECONNECTION", false);
  assert.deepEqual(await spedisci(), { inviate: 0, scartate: 0, rimandate: 1 });
  assert.ok(await leggiInvito(precedente, db));
  // Il tentativo successivo aspetta.
  guasto = null;
  assert.deepEqual(await spedisci(), { inviate: 0, scartate: 0, rimandate: 0 });
  await db.query("UPDATE posta_in_uscita SET prossimo_tentativo = now()");
  assert.deepEqual(await spedisci(), { inviate: 1, scartate: 0, rimandate: 0 });
  assert.equal(await leggiInvito(precedente, db), null);

  await mandaInvito("ALL-0004", "AMM-DEMO", db);
  guasto = new ErroreInvio("EENVELOPE 550", true);
  assert.deepEqual(await spedisci(), { inviate: 0, scartate: 1, rimandate: 0 });
  const { inCoda, scartate } = await riepilogoPosta(db);
  assert.equal(inCoda, 0);
  assert.match(scartate[0]!.motivo, /indirizzo rifiutato/);
});

test("scarta indirizzi demo su un servizio vero, utenti sospesi e messaggi vecchi", async () => {
  await mandaInvito("DOC-0001", "AMM-DEMO", db);
  assert.deepEqual(await spedisci(false), { inviate: 0, scartate: 1, rimandate: 0 });
  await mandaInvito("DOC-0002", "AMM-DEMO", db);
  await cambiaStatoUtente("DOC-0002", "sospeso", "AMM-DEMO", db);
  assert.deepEqual(await spedisci(), { inviate: 0, scartate: 1, rimandate: 0 });
  await db.query("INSERT INTO posta_in_uscita (utente_id, tipo, richiesta_da, creata_il) VALUES ('DOC-0001', 'invito', 'AMM-DEMO', now() - interval '3 days')");
  assert.deepEqual(await spedisci(), { inviate: 0, scartate: 1, rimandate: 0 });
  assert.equal(spediti.length, 0);
});

test("conferma d'ordine e ricevuta del recesso: partono anche con le notifiche spente", async () => {
  const id = await creaUtente("allievo", { nome: "Rita Recede", email: "rita@example.test" }, "AMM-DEMO", db);
  await db.query("UPDATE utenti SET email_notifiche = false, email_verificata_il = now() WHERE id = $1", [id]);
  const ordineId = await creaOrdine(
    "EDZ-DEMO-001-B",
    id,
    {
      metodo: "online", importoVisto: 4_900, condizioniViste: 1, recessoVisto: 1, avvioAnticipato: true,
      intestazione: { tipo: "persona", nome: "Rita Recede", codiceFiscale: "RCDRTI00A00Z000X", indirizzo: "Via Inventata 1", cap: "00000", comune: "Città Inventata", provincia: "XX", recapito: "" },
    },
    db,
  );
  await confermaPagamento(ordineId, { riferimento: "PROVA-1", attore: "prova", importoCentesimi: 4_900 }, db);
  await spedisci();
  assert.equal(spediti.length, 1, "la notifica del pagamento non parte, la conferma dell'ordine sì");
  const conferma = spediti[0]!;
  assert.match(conferma.oggetto, new RegExp(`Conferma dell'ordine ${ordineId}`));
  for (const atteso of [/49,00\s€ \(IVA inclusa\)/, /Pagato il/, /prima dei 14 giorni/, new RegExp(`http://localhost:3000/ordini/${ordineId}/recesso`), /MODULO DI RECESSO TIPO/, /CONDIZIONI DI VENDITA \(versione 1\)/, /Vende: Ente di formazione Esempio/]) {
    assert.match(conferma.testo, atteso);
  }
  assert.doesNotMatch(conferma.testo, /RCDRTI00A00Z000X/, "niente codice fiscale per email");

  spediti = [];
  await recediOrdine(ordineId, { nome: "Rita Recede", canale: "online" }, id, db);
  await spedisci();
  const ricevuta = spediti.find((m) => m.a.email === "rita@example.test")!;
  assert.match(ricevuta.oggetto, new RegExp(`Ricevuta del recesso dall'ordine ${ordineId}`));
  for (const atteso of [/Rita Recede recede dal contratto/, /Trasmessa il .*\d{2}:\d{2}:\d{2}/, /rimborso arriva entro il/]) assert.match(ricevuta.testo, atteso);
});
