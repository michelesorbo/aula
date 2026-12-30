import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { verbaleVerifica } from "../../../packages/core/src/didattica/verifica-finale.ts";
import { creaDbDemo, type Db } from "../../../packages/db/src/client.ts";
import { creaPdfVerbale, nomeFileVerbale } from "../lib/pdf-verbale.ts";
import { testoPdf } from "./testo-pdf.ts";

let db: Db;
before(async () => {
  db = await creaDbDemo();
});
after(() => db.chiudi());

test("verbale della verifica finale in PDF: prova, iscritti, esiti e spazi per le firme", async () => {
  const verbale = await verbaleVerifica("EDZ-DEMO-001-A", db);
  assert.ok(verbale);
  const testo = testoPdf(await creaPdfVerbale(verbale, new Date("2026-12-18T16:00:00Z")));
  for (const atteso of ["Verbale della verifica finale", "Sicurezza informatica di base", "Ente di formazione Esempio", "Ada Finta", "Bruno Prova", "FNTDAA00A00Z000X", "Non svolta", "si supera con 70 su 100", "Firma del docente", "pagina 1 di 1"]) {
    assert.ok(testo.includes(atteso), `nel PDF manca "${atteso}"\n${testo}`);
  }
  assert.equal(nomeFileVerbale(verbale), "verbale-verifica-finale-EDZ-DEMO-001-A.pdf");
});

test("verbale di un corso sulla sicurezza: gli elementi del punto 5 dell'Accordo", async () => {
  await db.query(
    `UPDATE corsi SET sicurezza_lavoro = true, verifica_con_frequenza = true, presa_visione = true, riferimento_normativo = 'Accordo 59/CSR', progetto = '{"responsabile": "Rita Inventata"}'
      WHERE id IN ('CRS-DEMO-001', 'CRS-DEMO-002')`,
  );
  const pdf = async (edizione: string) => testoPdf(await creaPdfVerbale((await verbaleVerifica(edizione, db))!, new Date("2026-12-18T16:00:00Z")));

  const online = await pdf("EDZ-DEMO-001-0");
  for (const atteso of [
    "Soggetto formatore: Ente di formazione Esempio, Città Inventata, codice fiscale 00000000000", "Accordo 59/CSR · 24 ore", "Riconoscere le minacce (25 min)",
    "Ammessi alla verifica: 1 su 1 iscritti", "Superata", "Data della verifica: 15 ott 2026", "Luogo della verifica: ____", "Firma del responsabile del progetto formativo", "Rita Inventata",
  ]) {
    assert.ok(online.includes(atteso), `nel PDF manca "${atteso}"\n${online}`);
  }
  assert.match(await pdf("EDZ-DEMO-001-A"), /Non ammessi, frequenza sotto il 90%: .*Bruno Prova \(\d+%\)/s);

  const aMano = await pdf("EDZ-DEMO-002-A");
  for (const atteso of ["Colloquio, simulazione o prova pratica", "Data della verifica: ____", "Argomenti trattati e annotazioni"]) assert.ok(aMano.includes(atteso), `nel PDF manca "${atteso}"\n${aMano}`);
});
