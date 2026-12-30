import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { creaDbDemo, type Db } from "../../db/src/client.ts";
import { radiceProgetto } from "../../db/src/percorsi.ts";
import { regoleRegione } from "../src/regioni/index.ts";
import { analizzaManifest } from "../src/scorm/manifest.ts";
import { impostazioniVerifica, registraVerificaPresenza, secondiSenzaConferma, verificaAperta } from "../src/scorm/verifica-presenza.ts";

const ADA = "ALL-0001";
// Tentativo di Ada sul pacchetto del corso calabrese, creato come fa la pagina del contenuto.
let tentativo: string;
// Tentativo di Ada sul pacchetto piemontese (dati demo): niente pop-up.
const PIEMONTE = "7a1c0000-0000-4000-8000-000000000001";

let db: Db;
before(async () => {
  db = await creaDbDemo();
  const [riga] = await db.query<{ id: string }>(
    `INSERT INTO tentativi_scorm (pacchetto_id, allievo_id, edizione_id)
     VALUES ('PKG-DEMO-003', $1, 'EDZ-DEMO-003-A') RETURNING id`,
    [ADA],
  );
  tentativo = riga!.id;
});
after(() => db.chiudi());

const conta = async (tipo: string) =>
  (await db.query<{ n: number }>("SELECT count(*)::int AS n FROM eventi_fruizione WHERE tentativo_id = $1 AND tipo = $2", [tentativo, tipo]))[0]!.n;

/** Pop-up comparso `secondiFa` secondi fa: simula il tempo che passa senza aspettarlo. */
async function popupComparso(secondiFa: number): Promise<string> {
  const [riga] = await db.query<{ id: string }>(
    `INSERT INTO eventi_fruizione (allievo_id, edizione_id, tentativo_id, tipo, avvenuto_il, dettagli)
     VALUES ($1, 'EDZ-DEMO-003-A', $2, 'verifica_presenza_mostrata', now() - make_interval(secs => $3),
             '{"ogniSecondi": 900, "rispostaEntroSecondi": 120}')
     RETURNING id::text AS id`,
    [ADA, tentativo, secondiFa],
  );
  return riga!.id;
}

test("regola: pop-up solo in Calabria, ogni 15 minuti con 2 minuti per rispondere", () => {
  assert.deepEqual(impostazioniVerifica(regoleRegione("Calabria"), undefined), { ogniSecondi: 900, rispostaEntroSecondi: 120 });
  assert.equal(impostazioniVerifica(regoleRegione("Campania"), undefined), null);
  assert.equal(impostazioniVerifica(regoleRegione("Piemonte"), "30"), null);
});

test("AULA_VERIFICA_PRESENZA_SECONDI accorcia l'intervallo per le prove, non lo allunga", () => {
  const calabria = regoleRegione("Calabria");
  assert.deepEqual(impostazioniVerifica(calabria, "30"), { ogniSecondi: 30, rispostaEntroSecondi: 120 });
  for (const valore of ["", "5", "900", "3600", "-30", "30.5", "trenta"]) {
    assert.equal(impostazioniVerifica(calabria, valore)!.ogniSecondi, 900, valore);
  }
  assert.deepEqual(calabria.verificaPresenzaPopup, { ogniMinuti: 15, rispostaEntroMinuti: 2 }, "la regola non cambia");
});

test("nuovi tipi di evento ammessi, gli altri rifiutati", async () => {
  await assert.rejects(
    db.query(
      "INSERT INTO eventi_fruizione (allievo_id, edizione_id, tentativo_id, tipo) VALUES ($1, 'EDZ-DEMO-003-A', $2, 'verifica_inventata')",
      [ADA, tentativo],
    ),
    /eventi_fruizione_tipo_check/,
  );
  await assert.rejects(db.query("UPDATE eventi_fruizione SET dettagli = '{}'"), /sola aggiunta/);
});

test("pacchetto demo del corso calabrese: manifest valido", async () => {
  const xml = await readFile(path.join(radiceProgetto(), "fixtures", "scorm", "demo-contabilita", "imsmanifest.xml"), "utf8");
  assert.deepEqual(analizzaManifest(xml), {
    versione: "1.2",
    titolo: "Il bilancio in breve",
    sco: [{ id: "RES-1", titolo: "Il bilancio in breve", href: "index.html" }],
  });
});

test("tentativo di un altro allievo o di una regione senza pop-up", async () => {
  assert.deepEqual(await registraVerificaPresenza(tentativo, "ALL-0004", "mostrata", db), { esito: "non_trovato" });
  assert.deepEqual(await registraVerificaPresenza("7a1c0000-0000-4000-8000-0000000000ff", ADA, "mostrata", db), {
    esito: "non_trovato",
  });
  assert.deepEqual(await registraVerificaPresenza(PIEMONTE, ADA, "mostrata", db), { esito: "non_prevista" });
  assert.equal(await conta("verifica_presenza_mostrata"), 0);
});

test("pop-up confermato in tempo: un solo pop-up aperto alla volta, nessuna mancata risposta", async () => {
  const mostrata = await registraVerificaPresenza(tentativo, ADA, "mostrata", db);
  assert.equal(mostrata.esito, "mostrata");
  assert.equal(mostrata.esito === "mostrata" && mostrata.secondiRimanenti, 120);
  // Una seconda scheda non apre un altro pop-up: riceve lo stesso.
  const ancora = await registraVerificaPresenza(tentativo, ADA, "mostrata", db);
  assert.equal(ancora.esito === "mostrata" && ancora.id, mostrata.esito === "mostrata" && mostrata.id);
  assert.equal(await conta("verifica_presenza_mostrata"), 1);

  // La mancata risposta prima della scadenza non si registra.
  const presto = await registraVerificaPresenza(tentativo, ADA, "mancata", db);
  assert.equal(presto.esito, "non_scaduta");

  assert.deepEqual(await registraVerificaPresenza(tentativo, ADA, "confermata", db), { esito: "confermata", inRitardo: false });
  assert.equal(await verificaAperta(tentativo, db), null);
  assert.deepEqual(await registraVerificaPresenza(tentativo, ADA, "confermata", db), { esito: "nessuna_aperta" });
  assert.deepEqual(await registraVerificaPresenza(tentativo, ADA, "mancata", db), { esito: "nessuna_aperta" });
  assert.equal(await conta("verifica_presenza_confermata"), 1);
  assert.equal(await conta("verifica_presenza_mancata"), 0);
});

test("nessuna risposta: il browser segnala la scadenza, il pop-up resta aperto fino al clic", async () => {
  const id = await popupComparso(150);
  const aperta = await verificaAperta(tentativo, db);
  assert.equal(aperta?.id, id);
  assert.ok(aperta!.secondiRimanenti < 0 && !aperta!.mancataRegistrata);

  assert.deepEqual(await registraVerificaPresenza(tentativo, ADA, "mancata", db), { esito: "mancata" });
  assert.deepEqual(await registraVerificaPresenza(tentativo, ADA, "mancata", db), { esito: "mancata" }, "idempotente");
  assert.equal(await conta("verifica_presenza_mancata"), 1);
  assert.equal((await verificaAperta(tentativo, db))?.mancataRegistrata, true, "dopo la ricarica il pop-up ricompare");
  // Dopo la scadenza non si apre un nuovo pop-up: resta quello senza risposta.
  const mostrata = await registraVerificaPresenza(tentativo, ADA, "mostrata", db);
  assert.equal(mostrata.esito === "mostrata" && mostrata.id, id);

  assert.deepEqual(await registraVerificaPresenza(tentativo, ADA, "confermata", db), { esito: "confermata", inRitardo: true });
  assert.equal(await conta("verifica_presenza_mancata"), 1, "nessuna seconda mancata risposta");
  const [conferma] = await db.query<{ dettagli: { mostrataId: string; inRitardo: boolean; secondiAttesa: number } }>(
    "SELECT dettagli FROM eventi_fruizione WHERE tentativo_id = $1 AND tipo = 'verifica_presenza_confermata' ORDER BY id DESC LIMIT 1",
    [tentativo],
  );
  assert.equal(conferma!.dettagli.mostrataId, id);
  assert.equal(conferma!.dettagli.inRitardo, true);
  assert.ok(conferma!.dettagli.secondiAttesa >= 150);
});

test("conferma in ritardo senza segnalazione dal browser: la mancata risposta la registra il server", async () => {
  const id = await popupComparso(600); // per esempio scheda chiusa e riaperta dopo 10 minuti
  assert.deepEqual(await registraVerificaPresenza(tentativo, ADA, "confermata", db), { esito: "confermata", inRitardo: true });
  const [mancata] = await db.query<{ dettagli: { mostrataId: string; rilevataDa: string } }>(
    "SELECT dettagli FROM eventi_fruizione WHERE tentativo_id = $1 AND tipo = 'verifica_presenza_mancata' ORDER BY id DESC LIMIT 1",
    [tentativo],
  );
  assert.deepEqual(mancata!.dettagli, { mostrataId: id, rilevataDa: "server" });
});

test("secondi dall'ultima conferma: si sommano tra una visita e l'altra", async () => {
  const [altro] = await db.query<{ id: string }>("INSERT INTO tentativi_scorm (pacchetto_id, allievo_id, edizione_id) VALUES ('PKG-DEMO-003', 'ALL-0004', 'EDZ-DEMO-003-A') RETURNING id");
  const evento = (tipo: string, minutiFa: number) =>
    db.query("INSERT INTO eventi_fruizione (allievo_id, edizione_id, tentativo_id, tipo, avvenuto_il) VALUES ('ALL-0004', 'EDZ-DEMO-003-A', $1, $2, now() - make_interval(mins => $3))", [altro!.id, tipo, minutiFa]);
  const minuti = async () => Math.round((await secondiSenzaConferma({ tentativoId: altro!.id }, db)) / 60);
  assert.equal(await minuti(), 0);
  await evento("avvio_sco", 200);
  await evento("commit_scorm", 190); // prima visita: 10 minuti
  await evento("avvio_sco", 5); // seconda visita, da 5 minuti
  assert.equal(await minuti(), 15);
  await evento("verifica_presenza_mostrata", 4);
  await evento("verifica_presenza_confermata", 3);
  assert.equal(await minuti(), 3);
});
