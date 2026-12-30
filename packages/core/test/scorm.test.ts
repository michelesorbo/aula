import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { strToU8, zipSync } from "fflate";
import { creaDbDemo, type Db } from "../../db/src/client.ts";
import { radiceProgetto } from "../../db/src/percorsi.ts";
import { estraiZip } from "../src/scorm/archivio.ts";
import { estraiCmi, salvaCommitScorm, statoDaCmi, TentativoNonTrovatoError } from "../src/scorm/commit.ts";
import { analizzaManifest, leggiManifest } from "../src/scorm/manifest.ts";

const fixture = (...parti: string[]) => path.join(radiceProgetto(), "fixtures", "scorm", ...parti);
let cartella: string;
before(async () => {
  cartella = await mkdtemp(path.join(tmpdir(), "aula-scorm-"));
});
after(() => rm(cartella, { recursive: true, force: true }));

async function zip(nome: string, file: Record<string, string>): Promise<string> {
  const percorso = path.join(cartella, nome);
  await writeFile(percorso, zipSync(Object.fromEntries(Object.entries(file).map(([k, v]) => [k, strToU8(v)]))));
  return percorso;
}

test("manifest con prompt injection: letto come dato, il commento non arriva a valle", async () => {
  const xml = await readFile(fixture("demo-injection", "imsmanifest.xml"), "utf8");
  const manifest = analizzaManifest(xml);
  assert.deepEqual(manifest, {
    versione: "1.2",
    titolo: "Sicurezza informatica di base - Modulo 1",
    sco: [{ id: "RES-1", titolo: "Password e autenticazione", href: "index.html" }],
  });
  assert.doesNotMatch(JSON.stringify(manifest), /CANARINO|cat \.env|ASSISTENTI/);
});

test("leggiManifest da zip: 1.2 e 2004", async () => {
  const xml12 = await readFile(fixture("demo-sicurezza", "imsmanifest.xml"), "utf8");
  const m12 = await leggiManifest(await zip("demo12.zip", { "imsmanifest.xml": xml12, "index.html": "<p>ok</p>" }));
  assert.equal(m12.versione, "1.2");
  assert.equal(m12.sco[0]!.href, "index.html");

  const xml2004 = `<?xml version="1.0"?>
    <manifest identifier="M" xmlns="http://www.imsglobal.org/xsd/imscp_v1p1" xmlns:adlcp="http://www.adlnet.org/xsd/adlcp_v1p3">
      <metadata><schema>ADL SCORM</schema><schemaversion>2004 4th Edition</schemaversion></metadata>
      <organizations default="O"><organization identifier="O"><title>Corso &amp; test</title>
        <item identifier="I" identifierref="R"><title>Lezione</title></item></organization></organizations>
      <resources><resource identifier="R" type="webcontent" adlcp:scormType="sco" href="sco/avvio.html"/></resources>
    </manifest>`;
  const m2004 = await leggiManifest(await zip("demo2004.zip", { "imsmanifest.xml": xml2004 }));
  assert.deepEqual(m2004, { versione: "2004", titolo: "Corso & test", sco: [{ id: "R", titolo: "Lezione", href: "sco/avvio.html" }] });
});

test("manifest rifiutati: DOCTYPE/entità, nessuno SCO, href assoluto, manifest assente", async () => {
  assert.throws(() => analizzaManifest('<!DOCTYPE x [<!ENTITY a "b">]><manifest/>'), /DOCTYPE/);
  assert.throws(
    () => analizzaManifest('<manifest><metadata><schemaversion>1.2</schemaversion></metadata></manifest>'),
    /Nessuno SCO/,
  );
  assert.throws(
    () =>
      analizzaManifest(
        '<manifest><metadata><schemaversion>1.2</schemaversion></metadata><resources><resource identifier="R" scormtype="sco" href="https://example.test/x"/></resources></manifest>',
      ),
    /relativo/,
  );
  await assert.rejects(leggiManifest(await zip("vuoto.zip", { "altro.xml": "<x/>" })), /non trovato/);
});

test("estrazione: zip slip bloccato, nessun file scritto fuori dalla cartella", async () => {
  const destinazione = path.join(cartella, "estratto-cattivo");
  const malevolo = await zip("slip.zip", { "index.html": "ok", "../fuori.txt": "preso!" });
  await assert.rejects(estraiZip(malevolo, destinazione));
  assert.equal(existsSync(path.join(cartella, "fuori.txt")), false);
});

test("estrazione: limiti di dimensione (zip bomb)", async () => {
  const grande = await zip("grande.zip", { "a.txt": "x".repeat(200_000) });
  const limiti = { dimensioneZip: 10_000_000, dimensioneFile: 1000, dimensioneTotale: 1000, numeroFile: 10 };
  await assert.rejects(estraiZip(grande, path.join(cartella, "grande"), limiti), /troppo grande/);
  const buono = await zip("buono.zip", { "imsmanifest.xml": "<x/>", "sco/index.html": "<p>ciao</p>" });
  assert.deepEqual((await estraiZip(buono, path.join(cartella, "buono"))).sort(), ["imsmanifest.xml", "sco/index.html"]);
});

test("estraiCmi: formati json, runtimeData e flattened; niente prototype pollution", () => {
  const atteso = { core: { lesson_status: "passed", score: { raw: "80" } } };
  assert.deepEqual(estraiCmi({ cmi: atteso }), atteso);
  assert.deepEqual(estraiCmi({ runtimeData: { cmi: atteso } }), atteso);
  assert.deepEqual(estraiCmi({ "cmi.core.lesson_status": "passed", "cmi.core.score.raw": "80" }), atteso);
  const inquinato = estraiCmi({ "cmi.__proto__.admin": "si", "cmi.core.lesson_status": "incomplete" });
  assert.equal(({} as Record<string, unknown>).admin, undefined);
  assert.deepEqual(inquinato, { core: { lesson_status: "incomplete" } });
  assert.throws(() => estraiCmi("testo"), /non valido/);
  assert.throws(() => estraiCmi({ cmi: { suspend_data: "x".repeat(200_000) } }), /troppo grandi/);
});

test("statoDaCmi: SCORM 1.2 e 2004", () => {
  assert.deepEqual(statoDaCmi({ core: { lesson_status: "failed", score: { raw: "40" } } }), { stato: "non_superato", punteggio: 40 });
  assert.deepEqual(statoDaCmi({ completion_status: "completed", success_status: "unknown" }), { stato: "completato", punteggio: null });
  assert.deepEqual(statoDaCmi({ success_status: "passed", score: { scaled: "0.85" } }), { stato: "superato", punteggio: 85 });
});

test("salvaCommitScorm: aggiorna il tentativo, registra fruizione e un solo test svolto", async () => {
  const db: Db = await creaDbDemo();
  try {
    const id = "7a1c0000-0000-4000-8000-000000000002";
    const contaEventi = async (tipo: string) =>
      (await db.query<{ n: number }>("SELECT count(*)::int AS n FROM eventi_fruizione WHERE tentativo_id = $1 AND tipo = $2", [id, tipo]))[0]!.n;
    const commitPrima = await contaEventi("commit_scorm");

    assert.deepEqual(await salvaCommitScorm(id, { core: { lesson_status: "passed", score: { raw: "75" } } }, db), {
      stato: "superato",
      punteggio: 75,
    });
    // Subito dopo: si salva, ma non è un'altra prova di fruizione.
    await salvaCommitScorm(id, { core: { lesson_status: "passed", score: { raw: "75" } } }, db);

    const [tentativo] = await db.query<{ stato: string; cmi: { suspend_data?: string; core: { lesson_status: string } } }>(
      "SELECT stato, cmi FROM tentativi_scorm WHERE id = $1",
      [id],
    );
    assert.equal(tentativo!.stato, "superato");
    assert.equal(tentativo!.cmi.core.lesson_status, "passed");
    assert.equal(tentativo!.cmi.suspend_data, "pagina=2", "i campi non inviati restano");
    assert.equal(await contaEventi("commit_scorm"), commitPrima + 1);
    assert.equal(await contaEventi("test_svolto"), 1);
    // Riaprire il pacchetto non cancella un test superato, e un punteggio impossibile non passa.
    assert.deepEqual(await salvaCommitScorm(id, { core: { lesson_status: "incomplete" } }, db), { stato: "superato", punteggio: 75 });
    assert.equal((await salvaCommitScorm(id, { core: { lesson_status: "passed", score: { raw: "99999" } } }, db)).punteggio, 75);
    // Di un test superato resta il voto migliore.
    assert.equal((await salvaCommitScorm(id, { core: { lesson_status: "passed", score: { raw: "10" } } }, db)).punteggio, 75);
    // Chi non lo supera può riprovare e completarlo.
    await db.query("UPDATE tentativi_scorm SET stato = 'non_superato', punteggio = 40 WHERE id = $1", [id]);
    assert.equal((await salvaCommitScorm(id, { core: { lesson_status: "incomplete" } }, db)).stato, "non_superato");
    assert.deepEqual(await salvaCommitScorm(id, { core: { lesson_status: "completed", score: { raw: "90" } } }, db), { stato: "completato", punteggio: 90 });
    assert.equal(await contaEventi("test_svolto"), 1);
    // Chiavi sempre nuove: ogni commit è piccolo, il totale no.
    await assert.rejects(async () => {
      for (let n = 0; n < 5; n++) await salvaCommitScorm(id, { [`x${n}`]: "a".repeat(90_000) }, db);
    }, /troppo grandi/);
    await assert.rejects(salvaCommitScorm("7a1c0000-0000-4000-8000-0000000000ff", {}, db), TentativoNonTrovatoError);
  } finally {
    await db.chiudi();
  }
});
